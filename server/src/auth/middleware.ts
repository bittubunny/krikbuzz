import type { NextFunction, Request, Response } from 'express';
import { config } from '../config.js';
import type { Repository, User } from '../db/types.js';
import { verifyJwt } from './security.js';

export interface AuthenticatedRequest extends Request {
  user?: User;
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header) return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

export function createAuthMiddleware(repo: Repository) {
  const resolveUser = async (req: Request): Promise<User | null> => {
    const token = extractBearerToken(req);
    if (!token) return null;
    const payload = verifyJwt(token, config.jwtSecret);
    if (!payload) return null;
    const user = await repo.getUserById(payload.sub);
    return user ?? null;
  };

  const requireAuth = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const user = await resolveUser(req);
      if (!user) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }
      req.user = user;
      next();
    } catch (err) {
      next(err);
    }
  };

  const optionalAuth = async (req: AuthenticatedRequest, _res: Response, next: NextFunction) => {
    try {
      const user = await resolveUser(req);
      if (user) req.user = user;
      next();
    } catch {
      next();
    }
  };

  const requireAdmin = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const user = await resolveUser(req);
      if (!user) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }
      if (user.role !== 'admin') {
        res.status(403).json({ error: 'Admin role required' });
        return;
      }
      req.user = user;
      next();
    } catch (err) {
      next(err);
    }
  };

  return { requireAuth, optionalAuth, requireAdmin };
}
