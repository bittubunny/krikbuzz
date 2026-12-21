import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, '../..');
dotenv.config({ path: path.join(ROOT_DIR, '.env') });

function loadOrCreateJwtSecret(): string {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length >= 16) {
    return process.env.JWT_SECRET.trim();
  }
  const secretPath = path.join(ROOT_DIR, 'data', 'jwt.secret');
  try {
    if (fs.existsSync(secretPath)) {
      const existing = fs.readFileSync(secretPath, 'utf8').trim();
      if (existing.length >= 32) return existing;
    }
    fs.mkdirSync(path.dirname(secretPath), { recursive: true });
    const generated = crypto.randomBytes(48).toString('hex');
    fs.writeFileSync(secretPath, generated, { mode: 0o600 });
    return generated;
  } catch {
    return crypto.randomBytes(48).toString('hex');
  }
}

export type LLMProviderName = 'gemini' | 'groq' | 'openrouter' | 'openai' | 'grounded-fallback';

function detectLlmProvider(): {
  provider: LLMProviderName;
  apiKey?: string;
  model: string;
  baseUrl?: string;
} {
  if (process.env.GEMINI_API_KEY) {
    return {
      provider: 'gemini',
      apiKey: process.env.GEMINI_API_KEY.trim(),
      model: process.env.GEMINI_MODEL?.trim() || 'gemini-2.0-flash',
    };
  }
  if (process.env.GROQ_API_KEY) {
    return {
      provider: 'groq',
      apiKey: process.env.GROQ_API_KEY.trim(),
      model: process.env.GROQ_MODEL?.trim() || 'llama-3.1-8b-instant',
      baseUrl: 'https://api.groq.com/openai/v1',
    };
  }
  if (process.env.OPENROUTER_API_KEY) {
    return {
      provider: 'openrouter',
      apiKey: process.env.OPENROUTER_API_KEY.trim(),
      model: process.env.OPENROUTER_MODEL?.trim() || 'google/gemini-2.0-flash-001',
      baseUrl: 'https://openrouter.ai/api/v1',
    };
  }
  if (process.env.OPENAI_API_KEY) {
    return {
      provider: 'openai',
      apiKey: process.env.OPENAI_API_KEY.trim(),
      model: process.env.OPENAI_MODEL?.trim() || 'gpt-4o-mini',
      baseUrl: (process.env.OPENAI_BASE_URL?.trim() || 'https://api.openai.com/v1').replace(/\/$/, ''),
    };
  }
  return {
    provider: 'grounded-fallback',
    model: 'deterministic-facts-v1',
  };
}

export const config = {
  port: Number(process.env.PORT || 4000),
  host: process.env.HOST || '0.0.0.0',
  nodeEnv: process.env.NODE_ENV || 'development',
  instanceId: process.env.INSTANCE_ID || `api-${process.pid}`,
  simulatorEnabled: (process.env.SIMULATOR_ENABLED ?? 'true').toLowerCase() !== 'false',
  demoIntervalMs: Math.max(500, Number(process.env.DEMO_INTERVAL_MS || 2500)),
  jwtSecret: loadOrCreateJwtSecret(),
  jwtExpiresInSec: 60 * 60 * 24 * 7, // 7 days
  adminEmail: (process.env.ADMIN_EMAIL || 'admin@krikbuzz.live').toLowerCase(),
  adminPassword: process.env.ADMIN_PASSWORD || 'AdminPass123!',
  adminName: process.env.ADMIN_NAME || 'Match Admin',
  databaseUrl: process.env.DATABASE_URL?.trim() || '',
  sqlitePath: process.env.SQLITE_PATH
    ? path.resolve(ROOT_DIR, process.env.SQLITE_PATH)
    : path.join(ROOT_DIR, 'data', 'krikbuzz.sqlite'),
  redisUrl: process.env.REDIS_URL?.trim() || '',
  corsOrigin: process.env.CORS_ORIGIN || '*',
  vapidSubject: process.env.VAPID_SUBJECT || 'mailto:admin@krikbuzz.live',
  vapidPublicKey: process.env.VAPID_PUBLIC_KEY?.trim() || '',
  vapidPrivateKey: process.env.VAPID_PRIVATE_KEY?.trim() || '',
  llm: detectLlmProvider(),
  clientDistDir: path.join(ROOT_DIR, 'client', 'dist'),
};

export function refreshLlmConfig(): void {
  config.llm = detectLlmProvider();
}
