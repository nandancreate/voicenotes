import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { UserModel } from '../src/models/User.js';
import { getJwtSecret } from '../src/middleware/auth.js';
import {
  resetAuthRateLimitForTest,
  resetLoginAttemptsForTest,
} from '../src/routes/auth.js';

let mongod: MongoMemoryServer | undefined;
const app = createApp();

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = 'vitest-secret-key';
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
}, 300_000);

beforeEach(async () => {
  await UserModel.deleteMany({});
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongod) {
    await mongod.stop();
  }
});

describe('Auth API', () => {
  it('rejects logged-out users on /api/auth/me', async () => {
    const res = await request(app).get('/api/auth/me');
    expect(res.status).toBe(401);
  });

  it('registers a new user with lowercase email and httpOnly cookie', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: 'Ananya@College.EDU', password: 'password123' });

    expect(res.status).toBe(201);
    expect(res.body.user.email).toBe('ananya@college.edu');
    expect(res.body.user.passwordHash).toBeUndefined();

    const setCookie = res.headers['set-cookie'] as unknown as string[] | undefined;
    expect(setCookie).toBeDefined();
    expect(setCookie?.[0]).toContain('voicenotes_token=');
    expect(setCookie?.[0]).toContain('HttpOnly');
  });

  it('rejects duplicate email and short passwords on register', async () => {
    await request(app)
      .post('/api/auth/register')
      .send({ email: 'student@college.edu', password: 'password123' });

    const dup = await request(app)
      .post('/api/auth/register')
      .send({ email: 'student@college.edu', password: 'password123' });
    expect(dup.status).toBe(409);

    const shortPw = await request(app)
      .post('/api/auth/register')
      .send({ email: 'other@college.edu', password: '123' });
    expect(shortPw.status).toBe(400);
  });

  it('allows /api/auth/me when logged in and clears session on logout', async () => {
    const agent = request.agent(app);

    const reg = await agent
      .post('/api/auth/register')
      .send({ email: 'riya@college.edu', password: 'password123' });
    expect(reg.status).toBe(201);

    const me = await agent.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe('riya@college.edu');

    const logout = await agent.post('/api/auth/logout');
    expect(logout.status).toBe(200);

    const meAfter = await agent.get('/api/auth/me');
    expect(meAfter.status).toBe(401);
  });

  it('never returns passwordHash on register, login, or me', async () => {
    const agent = request.agent(app);

    const reg = await agent
      .post('/api/auth/register')
      .send({ email: 'hashcheck@college.edu', password: 'password123' });
    expect(reg.status).toBe(201);
    expect(reg.body.user.passwordHash).toBeUndefined();
    expect(JSON.stringify(reg.body)).not.toContain('passwordHash');

    const login = await agent
      .post('/api/auth/login')
      .send({ email: 'hashcheck@college.edu', password: 'password123' });
    expect(login.status).toBe(200);
    expect(login.body.user.passwordHash).toBeUndefined();
    expect(JSON.stringify(login.body)).not.toContain('passwordHash');

    const me = await agent.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.user.passwordHash).toBeUndefined();
    expect(JSON.stringify(me.body)).not.toContain('passwordHash');
  });

  it('rate-limits register with a 429', async () => {
    resetAuthRateLimitForTest();
    process.env.AUTH_RATE_LIMIT = '2';
    try {
      const first = await request(app)
        .post('/api/auth/register')
        .send({ email: 'ratelimited@college.edu', password: 'password123' });
      expect(first.status).toBe(201);

      const second = await request(app)
        .post('/api/auth/register')
        .send({ email: 'ratelimited2@college.edu', password: 'password123' });
      expect(second.status).toBe(201);

      const blocked = await request(app)
        .post('/api/auth/register')
        .send({ email: 'ratelimited3@college.edu', password: 'password123' });
      expect(blocked.status).toBe(429);
    } finally {
      delete process.env.AUTH_RATE_LIMIT;
    }
  });

  it('locks out failed logins keyed on email + IP together', async () => {
    resetLoginAttemptsForTest();
    process.env.LOGIN_EMAIL_LIMIT = '3';
    process.env.LOGIN_IP_LIMIT = '1000';
    try {
      await request(app)
        .post('/api/auth/register')
        .send({ email: 'lockout@college.edu', password: 'password123' });

      const ipA = '10.0.0.1';
      const ipB = '10.0.0.2';

      // Three failed attempts from IP A -> 401 each time.
      for (let i = 0; i < 3; i += 1) {
        const attempt = await request(app)
          .post('/api/auth/login')
          .set('X-Forwarded-For', ipA)
          .send({ email: 'lockout@college.edu', password: 'wrong' });
        expect(attempt.status).toBe(401);
      }

      // Fourth attempt from IP A is blocked for that email + IP.
      const blocked = await request(app)
        .post('/api/auth/login')
        .set('X-Forwarded-For', ipA)
        .send({ email: 'lockout@college.edu', password: 'password123' });
      expect(blocked.status).toBe(429);

      // Same email from a DIFFERENT IP is NOT blocked (email + IP keying).
      const fromB = await request(app)
        .post('/api/auth/login')
        .set('X-Forwarded-For', ipB)
        .send({ email: 'lockout@college.edu', password: 'password123' });
      expect(fromB.status).toBe(200);

      // A different email from the same IP A is not blocked either.
      await request(app)
        .post('/api/auth/register')
        .send({ email: 'otherlock@college.edu', password: 'password123' });
      const other = await request(app)
        .post('/api/auth/login')
        .set('X-Forwarded-For', ipA)
        .send({ email: 'otherlock@college.edu', password: 'password123' });
      expect(other.status).toBe(200);

      // A successful login clears that email + IP's failed counter.
      const badThenGood = await request(app)
        .post('/api/auth/login')
        .set('X-Forwarded-For', ipA)
        .send({ email: 'otherlock@college.edu', password: 'wrong' });
      expect(badThenGood.status).toBe(401);
      const retry = await request(app)
        .post('/api/auth/login')
        .set('X-Forwarded-For', ipA)
        .send({ email: 'otherlock@college.edu', password: 'password123' });
      expect(retry.status).toBe(200);
    } finally {
      delete process.env.LOGIN_EMAIL_LIMIT;
      delete process.env.LOGIN_IP_LIMIT;
      resetLoginAttemptsForTest();
    }
  });

  it('fails to start without JWT_SECRET outside tests', () => {
    const originalEnv = process.env.NODE_ENV;
    const originalSecret = process.env.JWT_SECRET;
    process.env.NODE_ENV = 'production';
    delete process.env.JWT_SECRET;
    try {
      expect(() => getJwtSecret()).toThrow(/JWT_SECRET/);
    } finally {
      if (originalEnv === undefined) {
        delete process.env.NODE_ENV;
      } else {
        process.env.NODE_ENV = originalEnv;
      }
      if (originalSecret === undefined) {
        delete process.env.JWT_SECRET;
      } else {
        process.env.JWT_SECRET = originalSecret;
      }
    }
  });

  it('logs in with valid credentials and rejects wrong password', async () => {
    await request(app)
      .post('/api/auth/register')
      .send({ email: 'kabir@college.edu', password: 'password123' });

    const bad = await request(app)
      .post('/api/auth/login')
      .send({ email: 'kabir@college.edu', password: 'wrongpassword' });
    expect(bad.status).toBe(401);

    const ok = await request(app)
      .post('/api/auth/login')
      .send({ email: 'kabir@college.edu', password: 'password123' });
    expect(ok.status).toBe(200);
    expect(ok.body.user.email).toBe('kabir@college.edu');
  });

  it('rejects state-changing requests from disallowed origins', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .set('Origin', 'https://evil.example.com')
      .send({ email: 'kabir@college.edu', password: 'password123' });
    expect(res.status).toBe(403);
  });
});
