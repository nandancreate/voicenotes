import type { NextFunction, Request, Response } from 'express';

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function getAllowedOrigins(): Set<string> {
  const configured = process.env.WEB_ORIGIN || 'http://localhost:3000';
  const origins = new Set(
    configured
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  );
  origins.add('http://localhost:3000');
  origins.add('http://127.0.0.1:3000');
  return origins;
}

export function checkWriteOrigin(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (!WRITE_METHODS.has(req.method)) {
    next();
    return;
  }

  const allowed = getAllowedOrigins();
  const originHeader = req.get('origin');
  const refererHeader = req.get('referer');

  if (originHeader) {
    if (!allowed.has(originHeader)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    next();
    return;
  }

  if (refererHeader) {
    try {
      const refOrigin = new URL(refererHeader).origin;
      if (!allowed.has(refOrigin)) {
        res.status(403).json({ error: 'Forbidden origin' });
        return;
      }
      next();
      return;
    } catch {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
  }

  if (process.env.NODE_ENV === 'production') {
    res.status(403).json({ error: 'Origin header required' });
    return;
  }

  next();
}
