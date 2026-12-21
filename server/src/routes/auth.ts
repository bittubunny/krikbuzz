import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import type { Repository } from '../db/types.js';
import type { AuthenticatedRequest } from '../auth/middleware.js';
import { hashPassword, signJwt, verifyPassword } from '../auth/security.js';

const signupSchema = z.object({
  email: z.string().email().max(180),
  password: z.string().min(6).max(128),
  name: z.string().trim().min(1).max(80),
});

const loginSchema = z.object({
  email: z.string().email().max(180),
  password: z.string().min(1).max(128),
});

export function createAuthRouter(
  repo: Repository,
  requireAuth: (req: AuthenticatedRequest, res: any, next: any) => void,
) {
  const router = Router();

  // POST /api/auth/signup — ALWAYS assigns role 'fan' on the server (never trusts client role)
  router.post('/signup', async (req, res, next) => {
    try {
      const parsed = signupSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid signup details', details: parsed.error.flatten().fieldErrors });
        return;
      }
      const email = parsed.data.email.toLowerCase().trim();
      const existing = await repo.getUserByEmail(email);
      if (existing) {
        res.status(409).json({ error: 'An account with this email already exists' });
        return;
      }

      const passwordHash = hashPassword(parsed.data.password);
      const user = await repo.createUser({
        id: crypto.randomUUID(),
        email,
        name: parsed.data.name,
        role: 'fan',
        passwordHash,
      });

      const token = signJwt(
        { sub: user.id, email: user.email, name: user.name, role: user.role },
        config.jwtSecret,
        config.jwtExpiresInSec,
      );

      res.status(201).json({ token, user });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/auth/login
  router.post('/login', async (req, res, next) => {
    try {
      const parsed = loginSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Email and password are required' });
        return;
      }
      const user = await repo.getUserByEmail(parsed.data.email.toLowerCase().trim());
      if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
        res.status(401).json({ error: 'Invalid email or password' });
        return;
      }

      const safeUser = {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        createdAt: user.createdAt,
      };
      const token = signJwt(
        { sub: safeUser.id, email: safeUser.email, name: safeUser.name, role: safeUser.role },
        config.jwtSecret,
        config.jwtExpiresInSec,
      );

      res.json({ token, user: safeUser });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/auth/me
  router.get('/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.user });
  });

  return router;
}
