import { Router, type Request, type Response, type NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import { rateLimit, MemoryStore } from 'express-rate-limit';
import { LoginSchema, RegisterSchema } from '@voicenotes/shared';
import { UserModel } from '../models/User.js';
import { NoteModel } from '../models/Note.js';
import { SubjectModel } from '../models/Subject.js';
import { ExamModel } from '../models/Exam.js';
import { ActivityModel } from '../models/Activity.js';
import {
  AUTH_COOKIE_NAME,
  requireAuth,
  signAuthToken,
  type AuthenticatedRequest,
} from '../middleware/auth.js';

export const authRouter = Router();

const authRateLimitStore = new MemoryStore();

const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: () => Number(process.env.AUTH_RATE_LIMIT ?? 30),
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.DISABLE_RATE_LIMIT === 'true',
  message: { error: 'Too many authentication attempts. Try again later.' },
  store: authRateLimitStore,
});

export function resetAuthRateLimitForTest(): void {
  void authRateLimitStore.resetAll();
}

/**
 * In-memory counter for login attempt limiting. Keyed by IP (every attempt)
 * or by email (only failed attempts). Entries expire after the window.
 */
class AttemptStore {
  private readonly hits = new Map<string, { count: number; resetAt: number }>();
  private lastSweep = Date.now();

  constructor(private readonly windowMs: number) {}

  private sweep(now: number): void {
    if (now - this.lastSweep < this.windowMs && this.hits.size < 1000) return;
    this.lastSweep = now;
    for (const [key, entry] of this.hits) {
      if (entry.resetAt <= now) {
        this.hits.delete(key);
      }
    }
  }

  isBlocked(key: string, limit: number): boolean {
    const now = Date.now();
    this.sweep(now);
    const entry = this.hits.get(key);
    if (!entry || entry.resetAt <= now) {
      this.hits.delete(key);
      return false;
    }
    return entry.count >= limit;
  }

  record(key: string): void {
    const now = Date.now();
    this.sweep(now);
    const entry = this.hits.get(key);
    if (!entry || entry.resetAt <= now) {
      this.hits.set(key, { count: 1, resetAt: now + this.windowMs });
      return;
    }
    entry.count += 1;
  }

  reset(key: string): void {
    this.hits.delete(key);
  }

  resetAll(): void {
    this.hits.clear();
    this.lastSweep = Date.now();
  }
}

const loginWindowMs = 15 * 60 * 1000;
const ipAttempts = new AttemptStore(loginWindowMs);
const emailAttempts = new AttemptStore(loginWindowMs);

function loginLimiter(req: Request, res: Response, next: NextFunction): void {
  const ip = req.ip ?? 'unknown';
  const ipLimit = Number(process.env.LOGIN_IP_LIMIT ?? 60);

  // Loose per-IP cap: counts every login attempt from a device.
  if (ipAttempts.isBlocked(ip, ipLimit)) {
    res.status(429).json({
      error: 'Too many login attempts. Try again later.',
    });
    return;
  }
  ipAttempts.record(ip);

  // Tighter per-email + IP cap: only failed attempts are recorded (see handler).
  // Keyed on email + IP together so one client cannot lock out another.
  const rawEmail =
    typeof req.body === 'object' && req.body !== null
      ? (req.body as { email?: unknown }).email
      : undefined;
  const email = typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : '';
  const emailKey = `${email}|${ip}`;
  const emailLimit = Number(process.env.LOGIN_EMAIL_LIMIT ?? 5);
  if (email && emailAttempts.isBlocked(emailKey, emailLimit)) {
    res.status(429).json({
      error: 'Too many failed login attempts for this account. Try again later.',
    });
    return;
  }

  next();
}

export function resetLoginAttemptsForTest(): void {
  ipAttempts.resetAll();
  emailAttempts.resetAll();
}

function setAuthCookie(res: Response, token: string): void {
  res.cookie(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

authRouter.post('/register', authRateLimiter, async (req, res) => {
  const parsed = RegisterSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? 'Invalid registration data',
    });
    return;
  }

  const { email, password } = parsed.data;
  const existing = await UserModel.findOne({ email }).lean();
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists' });
    return;
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const user = await UserModel.create({ email, passwordHash });
  const token = signAuthToken(String(user._id));
  setAuthCookie(res, token);

  res.status(201).json({
    user: {
      id: String(user._id),
      email: user.email,
      createdAt: user.createdAt.toISOString(),
    },
  });
});

authRouter.post('/login', loginLimiter, async (req, res) => {
  const parsed = LoginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? 'Invalid login credentials',
    });
    return;
  }

  const { email, password } = parsed.data;
  const emailKey = `${email}|${req.ip ?? 'unknown'}`;
  const user = await UserModel.findOne({ email });
  const legacyPassword = user?.get('password') as unknown;
  const storedHash =
    user?.passwordHash ||
    (typeof legacyPassword === 'string' && legacyPassword.startsWith('$2')
      ? legacyPassword
      : '');
  if (!user || !storedHash) {
    emailAttempts.record(emailKey);
    res.status(401).json({ error: 'Invalid email or password' });
    return;
  }

  const matches = await bcrypt.compare(password, storedHash);
  if (!matches) {
    emailAttempts.record(emailKey);
    res.status(401).json({ error: 'Invalid email or password' });
    return;
  }

  emailAttempts.reset(emailKey);
  const token = signAuthToken(String(user._id));
  setAuthCookie(res, token);

  res.json({
    user: {
      id: String(user._id),
      email: user.email,
      createdAt: user.createdAt.toISOString(),
    },
  });
});

authRouter.post('/logout', (_req, res) => {
  res.clearCookie(AUTH_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
  });
  res.json({ ok: true });
});

authRouter.delete(
  '/me',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    if (!req.userId) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const userId = req.userId;
    await NoteModel.deleteMany({ userId });
    await SubjectModel.deleteMany({ userId });
    await ExamModel.deleteMany({ userId });
    await ActivityModel.deleteMany({ userId });
    await UserModel.deleteOne({ _id: userId });
    res.clearCookie(AUTH_COOKIE_NAME, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
    });
    res.status(204).send();
  },
);

authRouter.get('/me', requireAuth, async (req: AuthenticatedRequest, res) => {
  const user = await UserModel.findById(req.userId).lean();
  if (!user) {
    res.status(401).json({ error: 'Session no longer valid' });
    return;
  }

  res.json({
    user: {
      id: String(user._id),
      email: user.email,
      createdAt: user.createdAt.toISOString(),
    },
  });
});
