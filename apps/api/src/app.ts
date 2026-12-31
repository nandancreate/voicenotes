import express, {
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import cookieParser from 'cookie-parser';
import { checkWriteOrigin } from './middleware/origin.js';
import { authRouter } from './routes/auth.js';
import { notesRouter } from './routes/notes.js';
import { subjectsRouter } from './routes/subjects.js';
import { examsRouter } from './routes/exams.js';
import { activityRouter } from './routes/activity.js';
import { sharedRouter } from './routes/shared.js';

function errorStatus(err: unknown): number {
  if (typeof err === 'object' && err !== null && 'status' in err) {
    const status = (err as { status?: unknown }).status;
    if (typeof status === 'number' && status >= 400 && status < 500) {
      return status;
    }
  }
  return 500;
}

export function createApp() {
  const app = express();

  // Behind reverse proxy (e.g. Next.js rewrites -> Render, or Vercel -> Render).
  // Set TRUST_PROXY=0 if exposed without a proxy, or TRUST_PROXY=2 for two hops.
  const trustProxyEnv = process.env.TRUST_PROXY;
  let trustProxy: boolean | number = 1;
  if (trustProxyEnv !== undefined) {
    if (trustProxyEnv === '0' || trustProxyEnv === 'false') {
      trustProxy = false;
    } else if (trustProxyEnv === 'true') {
      trustProxy = true;
    } else {
      const parsed = Number(trustProxyEnv);
      if (Number.isInteger(parsed) && parsed > 0) {
        trustProxy = parsed;
      }
    }
  }
  app.set('trust proxy', trustProxy);

  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; frame-ancestors 'none'",
    );
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.use(express.json({ limit: '256kb' }));
  app.use(cookieParser());
  app.use(checkWriteOrigin);

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'voicenotes-api' });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/notes', notesRouter);
  app.use('/api/subjects', subjectsRouter);
  app.use('/api/exams', examsRouter);
  app.use('/api', activityRouter);
  app.use('/api/shared', sharedRouter);

  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    const status = errorStatus(err);
    // Log method, path, status and error name only — never bodies or note text.
    const name = err instanceof Error ? err.name : 'UnknownError';
    console.error(`API ${req.method} ${req.path} ${status} ${name}`);
    res.status(status).json({
      error: status < 500 ? 'Invalid request' : 'Something went wrong',
    });
  });

  return app;
}
