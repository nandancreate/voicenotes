import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { UserModel } from '../models/User.js';

export const AUTH_COOKIE_NAME = 'voicenotes_token';

export interface AuthenticatedRequest extends Request {
  userId?: string;
}

interface TokenPayload {
  sub: string;
}

export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (secret && secret.length > 0) {
    return secret;
  }
  if (process.env.NODE_ENV === 'test') {
    return 'test-jwt-secret-only-for-vitest';
  }
  throw new Error('JWT_SECRET environment variable is required');
}

export function signAuthToken(userId: string): string {
  return jwt.sign({ sub: userId }, getJwtSecret(), { expiresIn: '7d' });
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const token = req.cookies?.[AUTH_COOKIE_NAME] as string | undefined;
  if (!token) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  try {
    const decoded = jwt.verify(token, getJwtSecret()) as TokenPayload;
    if (!decoded.sub) {
      res.status(401).json({ error: 'Invalid session' });
      return;
    }
    const exists = await UserModel.exists({ _id: decoded.sub });
    if (!exists) {
      res.status(401).json({ error: 'Session no longer valid' });
      return;
    }
    req.userId = decoded.sub;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired session' });
  }
}
