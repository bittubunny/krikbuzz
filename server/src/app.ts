import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import { config } from './config.js';
import { createAuthMiddleware } from './auth/middleware.js';
import { hashPassword } from './auth/security.js';
import { buildSeedMatches } from './cricket/roster.js';
import { MatchSimulator } from './cricket/simulator.js';
import { createRepository, type Repository } from './db/index.js';
import { createPubSub, RedisPubSub, type PubSubBroker } from './pubsub/index.js';
import { WebPushService } from './push/webpush.js';
import { SlidingWindowRateLimiter } from './ratelimit/sliding.js';
import { createAdminRouter } from './routes/admin.js';
import { createAskRouter } from './routes/ask.js';
import { createAuthRouter } from './routes/auth.js';
import { createChatRouter } from './routes/chat.js';
import { createMatchesRouter } from './routes/matches.js';
import { createPushRouter } from './routes/push.js';
import { createPredictionsRouter } from './routes/predictions.js';
import { WebSocketHub } from './ws/hub.js';

export interface ServerBundle {
  app: express.Express;
  httpServer: http.Server;
  repo: Repository;
  pubsub: PubSubBroker;
  simulator: MatchSimulator;
  wsHub: WebSocketHub;
  webPush: WebPushService;
  rateLimiter: SlidingWindowRateLimiter;
  close(): Promise<void>;
}

export async function createKrikbuzzServer(overrides?: {
  repo?: Repository;
  pubsub?: PubSubBroker;
  instanceId?: string;
  simulatorEnabled?: boolean;
  demoIntervalMs?: number;
  seedInitialBalls?: number;
}): Promise<ServerBundle> {
  const instanceId = overrides?.instanceId ?? config.instanceId;
  const repo =
    overrides?.repo ?? (await createRepository({ databaseUrl: config.databaseUrl, sqlitePath: config.sqlitePath }));
  const pubsub = overrides?.pubsub ?? createPubSub(config.redisUrl || undefined);

  // Seed admin user & default matches idempotently
  const existingAdmin = await repo.getUserByEmail(config.adminEmail);
  if (!existingAdmin) {
    await repo.createUser({
      id: crypto.randomUUID(),
      email: config.adminEmail,
      name: config.adminName,
      role: 'admin',
      passwordHash: hashPassword(config.adminPassword),
    });
    console.log(`[Seed] Created admin account (${config.adminEmail})`);
  }

  const seedMatches = buildSeedMatches();
  for (const m of seedMatches) {
    const existing = await repo.getMatch(m.id);
    if (!existing) {
      await repo.upsertMatch(m);
    }
  }

  const redisClient = pubsub instanceof RedisPubSub ? pubsub.getPublisherClient() : undefined;
  const rateLimiter = new SlidingWindowRateLimiter(5, 10_000, redisClient);
  const webPush = new WebPushService(repo);
  const simulator = new MatchSimulator(repo, pubsub, webPush, instanceId);

  // Seed a lively starting state if demo match is brand new
  const seedBallsCount = overrides?.seedInitialBalls ?? 8;
  const demoMaxSeq = await repo.getMaxSeq('demo');
  if (demoMaxSeq === 0 && seedBallsCount > 0) {
    for (let i = 0; i < seedBallsCount; i++) {
      await simulator.bowlOneBall('demo');
    }
  }

  const app = express();
  app.disable('x-powered-by');
  app.use(
    cors({
      origin: config.corsOrigin === '*' ? true : config.corsOrigin.split(',').map((s) => s.trim()),
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '1mb' }));

  const { requireAuth, optionalAuth, requireAdmin } = createAuthMiddleware(repo);
  const httpServer = http.createServer(app);
  const wsHub = new WebSocketHub(httpServer, repo, pubsub, instanceId);

  // Required contract: GET /api/health -> { "status": "ok", ... }
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      instanceId,
      db: repo.driver,
      pubsub: pubsub.mode,
      llmProvider: config.llm.provider,
      llmModel: config.llm.model,
      wsClients: wsHub.getConnectedCount(),
      uptimeSec: Math.round(process.uptime()),
    });
  });

  // API routes
  app.use('/api/auth', createAuthRouter(repo, requireAuth));
  app.use('/api/matches', createMatchesRouter(repo));
  app.use('/api/matches', createPredictionsRouter(repo, requireAuth));
  app.use('/api/matches', createChatRouter(repo, pubsub, rateLimiter, instanceId, requireAuth));
  app.use('/api/matches', createAskRouter(repo));
  app.use('/api/matches', createAdminRouter(repo, simulator, requireAdmin));
  app.use('/api/push', createPushRouter(repo, webPush, optionalAuth));

  // Unknown API route -> JSON 404
  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  // Serve built React PWA client in production when present
  if (fs.existsSync(config.clientDistDir)) {
    app.use(express.static(config.clientDistDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/ws')) return next();
      res.sendFile(path.join(config.clientDistDir, 'index.html'));
    });
  }

  // Centralized error handler
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[Server Error]', err);
    if (res.headersSent) return;
    res.status(500).json({ error: 'Internal server error' });
  });

  // Start always-live demo match simulator (1 ball every <= 3s, looping forever)
  const simEnabled = overrides?.simulatorEnabled ?? config.simulatorEnabled;
  if (simEnabled) {
    simulator.startLoop('demo', overrides?.demoIntervalMs ?? config.demoIntervalMs);
  }

  const close = async () => {
    simulator.stopAll();
    await wsHub.close();
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    if (!overrides?.pubsub) await pubsub.close();
    if (!overrides?.repo) await repo.close();
  };

  return {
    app,
    httpServer,
    repo,
    pubsub,
    simulator,
    wsHub,
    webPush,
    rateLimiter,
    close,
  };
}
