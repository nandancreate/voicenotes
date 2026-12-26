import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { NoteModel } from '../src/models/Note.js';
import { SubjectModel } from '../src/models/Subject.js';
import { ExamModel } from '../src/models/Exam.js';
import { ActivityModel } from '../src/models/Activity.js';
import { UserModel } from '../src/models/User.js';
import { computeStreak } from '../src/lib/streak.js';
import {
  resetAuthRateLimitForTest,
  resetLoginAttemptsForTest,
} from '../src/routes/auth.js';

let mongod: MongoMemoryServer | undefined;
const app = createApp();

interface NoteShape {
  id: string;
  title: string;
  subject: string;
  subjectId: string | null;
  body: string;
}
interface SubjectShape {
  id: string;
  name: string;
}
interface ExamShape {
  id: string;
  subject: string;
  subjectId: string | null;
  date: string;
  noteCount?: number;
}

type Agent = ReturnType<typeof request.agent>;

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = 'vitest-secret-key';
  delete process.env.AI_API_KEY;
  delete process.env.AI_MODEL;
  delete process.env.AI_BASE_URL;
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
}, 300_000);

beforeEach(async () => {
  await NoteModel.deleteMany({});
  await SubjectModel.deleteMany({});
  await ExamModel.deleteMany({});
  await ActivityModel.deleteMany({});
  await UserModel.deleteMany({});
  resetAuthRateLimitForTest();
  resetLoginAttemptsForTest();
  vi.unstubAllGlobals();
  delete process.env.AI_API_KEY;
  delete process.env.AI_MODEL;
  delete process.env.CLEANUP_RATE_LIMIT;
  delete process.env.QUIZ_RATE_LIMIT;
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

async function registerAgent(email: string): Promise<Agent> {
  const agent = request.agent(app);
  const res = await agent
    .post('/api/auth/register')
    .send({ email, password: 'password123' });
  expect(res.status).toBe(201);
  return agent;
}

async function createSubject(agent: Agent, name: string): Promise<SubjectShape> {
  const res = await agent.post('/api/subjects').send({ name });
  expect(res.status).toBe(201);
  return res.body.subject as SubjectShape;
}

async function createNote(
  agent: Agent,
  note: { title: string; subjectId?: string; body: string },
): Promise<NoteShape> {
  const res = await agent.post('/api/notes').send(note);
  expect(res.status).toBe(201);
  return res.body.note as NoteShape;
}

function stubAiFetch(content: string) {
  const fetchMock = vi.fn(async () =>
    new Response(
      JSON.stringify({ choices: [{ message: { content } }] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    ),
  );
  vi.stubGlobal('fetch', fetchMock);
  process.env.AI_API_KEY = 'test-key';
  process.env.AI_MODEL = 'test-model';
  return fetchMock;
}

describe('computeStreak (pure)', () => {
  const today = '2026-12-25'; // Friday

  it('is zero with no activity', () => {
    expect(computeStreak([], today)).toEqual({
      current: 0,
      best: 0,
      activeToday: false,
    });
  });

  it('counts consecutive days including today', () => {
    expect(computeStreak(['2026-12-23', '2026-12-24', '2026-12-25'], today)).toEqual({
      current: 3,
      best: 3,
      activeToday: true,
    });
  });

  it('stays alive when today is not yet active', () => {
    expect(computeStreak(['2026-12-23', '2026-12-24'], today)).toEqual({
      current: 2,
      best: 2,
      activeToday: false,
    });
  });

  it('forgives one missed day in the week', () => {
    expect(
      computeStreak(['2026-12-21', '2026-12-22', '2026-12-24', '2026-12-25'], today),
    ).toEqual({ current: 5, best: 5, activeToday: true });
  });

  it('does not forgive a second missed day in the same week', () => {
    expect(
      computeStreak(['2026-12-21', '2026-12-23', '2026-12-25'], today),
    ).toEqual({ current: 1, best: 3, activeToday: true });
  });

  it('breaks on two missed days in a row', () => {
    expect(computeStreak(['2026-12-21', '2026-12-24', '2026-12-25'], today)).toEqual({
      current: 2,
      best: 2,
      activeToday: true,
    });
  });

  it('forgives one missed day in each of two different weeks', () => {
    expect(
      computeStreak(
        ['2026-12-11', '2026-12-13', '2026-12-14', '2026-12-16'],
        '2026-12-16',
      ),
    ).toEqual({ current: 6, best: 6, activeToday: true });
  });

  it('dies after more than the forgiven gap', () => {
    expect(computeStreak(['2026-12-20'], today).current).toBe(0);
    expect(computeStreak(['2026-12-20'], today).best).toBe(1);
  });
});

describe('Activity and streak API', () => {
  it('records a day once and reports the streak in the given time zone day', async () => {
    const agent = await registerAgent('streak@college.edu');
    const today = '2026-12-25';

    expect((await request(app).post('/api/activity').send({ day: today })).status).toBe(401);

    const bad = await agent.post('/api/activity').send({ day: '2026-02-30' });
    expect(bad.status).toBe(400);

    for (const day of ['2026-12-23', '2026-12-24', '2026-12-25', '2026-12-25']) {
      const res = await agent.post('/api/activity').send({ day });
      expect(res.status).toBe(201);
    }
    expect(await ActivityModel.countDocuments({ day: '2026-12-25' })).toBe(1);

    const streakRes = await agent.get(`/api/streak?today=${today}`);
    expect(streakRes.status).toBe(200);
    expect(streakRes.body.streak).toEqual({
      current: 3,
      best: 3,
      activeToday: true,
    });

    const badToday = await agent.get('/api/streak?today=nope');
    expect(badToday.status).toBe(400);
  });
});

describe('Exams API', () => {
  it('creates, lists with note counts, and deletes exams scoped per user', async () => {
    const agentA = await registerAgent('exam-a@college.edu');
    const agentB = await registerAgent('exam-b@college.edu');
    const dbms = await createSubject(agentA, 'DBMS');
    const maths = await createSubject(agentA, 'Maths');
    await createNote(agentA, { title: 'N1', subjectId: dbms.id, body: 'x' });
    await createNote(agentA, { title: 'N2', subjectId: dbms.id, body: 'y' });

    const badDate = await agentA
      .post('/api/exams')
      .send({ subjectId: dbms.id, date: '2026-13-01' });
    expect(badDate.status).toBe(400);

    const created = await agentA
      .post('/api/exams')
      .send({ subjectId: dbms.id, date: '2026-12-28' });
    expect(created.status).toBe(201);
    const exam = created.body.exam as ExamShape;
    expect(exam.subject).toBe('DBMS');
    expect(exam.noteCount).toBe(2);

    const emptyExam = await agentA
      .post('/api/exams')
      .send({ subjectId: maths.id, date: '2027-01-06' });
    expect((emptyExam.body.exam as ExamShape).noteCount).toBe(0);

    // B cannot delete A's exam, and cannot create one for A's subject.
    const delB = await agentB.delete(`/api/exams/${exam.id}`);
    expect(delB.status).toBe(404);
    const createB = await agentB
      .post('/api/exams')
      .send({ subjectId: dbms.id, date: '2026-12-28' });
    expect(createB.status).toBe(404);

    const listA = await agentA.get('/api/exams');
    expect((listA.body.exams as ExamShape[]).map((e) => e.id)).toEqual([
      exam.id,
      (emptyExam.body.exam as ExamShape).id,
    ]);
    const listB = await agentB.get('/api/exams');
    expect(listB.body.exams as ExamShape[]).toEqual([]);

    const delA = await agentA.delete(`/api/exams/${exam.id}`);
    expect(delA.status).toBe(204);
  });
});

describe('Share API', () => {
  it('creates a public read-only link and revokes it with 404 afterwards', async () => {
    const agentA = await registerAgent('share-a@college.edu');
    const agentB = await registerAgent('share-b@college.edu');
    const note = await createNote(agentA, {
      title: 'Shared lecture',
      body: 'public body',
    });

    // No link yet: a random token is 404.
    expect((await request(app).get('/api/shared/aaaaaaaaaaaaaaaaaaaaaa')).status).toBe(404);

    const created = await agentA.post(`/api/notes/${note.id}/share`);
    expect(created.status).toBe(201);
    const { shareToken, sharePath } = created.body as {
      shareToken: string;
      sharePath: string;
    };
    expect(sharePath).toBe(`/shared/${shareToken}`);

    const pub = await request(app).get(`/api/shared/${shareToken}`);
    expect(pub.status).toBe(200);
    expect(pub.body.note.title).toBe('Shared lecture');
    expect(pub.body.note.body).toBe('public body');
    expect(JSON.stringify(pub.body)).not.toContain('userId');
    expect(JSON.stringify(pub.body)).not.toContain('shareToken');

    // B cannot stop sharing A's note, and the link keeps working.
    expect((await agentB.delete(`/api/notes/${note.id}/share`)).status).toBe(404);
    expect((await request(app).get(`/api/shared/${shareToken}`)).status).toBe(200);

    const stopped = await agentA.delete(`/api/notes/${note.id}/share`);
    expect(stopped.status).toBe(200);
    expect((await request(app).get(`/api/shared/${shareToken}`)).status).toBe(404);
  });
});

describe('AI clean-up API', () => {
  const messy = 'um so a process, uh, is a program. four, no, five states.';

  it('returns 503 when AI is not configured and never touches the note', async () => {
    const agent = await registerAgent('clean503@college.edu');
    const note = await createNote(agent, { title: 'Messy', body: messy });
    const res = await agent.post(`/api/notes/${note.id}/cleanup`);
    expect(res.status).toBe(503);
    const read = await agent.get(`/api/notes/${note.id}`);
    expect((read.body.note as NoteShape).body).toBe(messy);
  });

  it('sends only the note body with no-added-facts rules and returns cleaned text', async () => {
    const fetchMock = stubAiFetch('A process is a program with five states.');
    const agent = await registerAgent('cleanok@college.edu');
    const note = await createNote(agent, { title: 'Messy', body: messy });

    const res = await agent.post(`/api/notes/${note.id}/cleanup`);
    expect(res.status).toBe(200);
    expect(res.body.cleanedBody).toBe('A process is a program with five states.');

    const call = fetchMock.mock.calls[0] as unknown[] | undefined;
    const init = call?.[1] as RequestInit | undefined;
    const payload = JSON.parse(String(init?.body)) as {
      model: string;
      messages: Array<{ role: string; content: string }>;
    };
    expect(payload.model).toBe('test-model');
    expect(payload.messages[0]?.content).toContain('Never add new facts');
    expect(payload.messages[1]?.content).toBe(messy);

    // Original is unchanged until the student explicitly replaces it.
    const read = await agent.get(`/api/notes/${note.id}`);
    expect((read.body.note as NoteShape).body).toBe(messy);
  });

  it("returns 404 for another user's note without calling the AI", async () => {
    const fetchMock = stubAiFetch('cleaned');
    const agentA = await registerAgent('clean-a@college.edu');
    const agentB = await registerAgent('clean-b@college.edu');
    const note = await createNote(agentA, { title: 'Messy', body: messy });
    const res = await agentB.post(`/api/notes/${note.id}/cleanup`);
    expect(res.status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects empty notes and rate-limits per user', async () => {
    stubAiFetch('cleaned');
    const agentEmpty = await registerAgent('cleanrl-empty@college.edu');
    const empty = await createNote(agentEmpty, { title: 'Empty', body: '' });
    expect((await agentEmpty.post(`/api/notes/${empty.id}/cleanup`)).status).toBe(400);

    const agent = await registerAgent('cleanrl@college.edu');
    const note = await createNote(agent, { title: 'Messy', body: messy });
    process.env.CLEANUP_RATE_LIMIT = '1';
    expect((await agent.post(`/api/notes/${note.id}/cleanup`)).status).toBe(200);
    expect((await agent.post(`/api/notes/${note.id}/cleanup`)).status).toBe(429);
  });
});

describe('Quiz API', () => {
  const factual =
    'A process is a program in execution with its own memory space. It moves between five states: new, ready, running, waiting and terminated.';

  it('rejects too-short notes', async () => {
    const agent = await registerAgent('quizshort@college.edu');
    const note = await createNote(agent, { title: 'Tiny', body: 'short' });
    expect((await agent.post(`/api/notes/${note.id}/quiz`)).status).toBe(400);
  });

  it('returns questions traced to the note, prompting with note content only', async () => {
    const fetchMock = stubAiFetch(
      JSON.stringify({
        questions: [
          { question: 'How many states?', answer: 'Five states.' },
          { question: 'What is a process?', answer: 'A program in execution.' },
        ],
      }),
    );
    const agent = await registerAgent('quizok@college.edu');
    const note = await createNote(agent, { title: 'Processes', body: factual });

    const res = await agent.post(`/api/notes/${note.id}/quiz`);
    expect(res.status).toBe(200);
    expect(res.body.questions).toHaveLength(2);

    const call = fetchMock.mock.calls[0] as unknown[] | undefined;
    const init = call?.[1] as RequestInit | undefined;
    const payload = JSON.parse(String(init?.body)) as {
      messages: Array<{ role: string; content: string }>;
    };
    expect(payload.messages[0]?.content).toContain('ONLY content present in the note');
    expect(payload.messages[1]?.content).toBe(factual);
  });

  it('returns 502 on malformed AI output', async () => {
    stubAiFetch('not json at all');
    const agent = await registerAgent('quizbad@college.edu');
    const note = await createNote(agent, { title: 'Processes', body: factual });
    expect((await agent.post(`/api/notes/${note.id}/quiz`)).status).toBe(502);
  });

  it("returns 404 for another user's note", async () => {
    stubAiFetch('{}');
    const agentA = await registerAgent('quiz-a@college.edu');
    const agentB = await registerAgent('quiz-b@college.edu');
    const note = await createNote(agentA, { title: 'Processes', body: factual });
    expect((await agentB.post(`/api/notes/${note.id}/quiz`)).status).toBe(404);
  });
});

describe('Account deletion and hardening', () => {
  it('DELETE /api/auth/me removes the account and all its data', async () => {
    const agent = await registerAgent('delete-me@college.edu');
    const subject = await createSubject(agent, 'DBMS');
    const note = await createNote(agent, {
      title: 'Data',
      subjectId: subject.id,
      body: 'x',
    });
    await agent.post('/api/exams').send({ subjectId: subject.id, date: '2026-12-28' });
    await agent.post('/api/activity').send({ day: '2026-12-25' });

    const res = await agent.delete('/api/auth/me');
    expect(res.status).toBe(204);
    expect((await agent.get('/api/auth/me')).status).toBe(401);
    expect(await NoteModel.countDocuments({})).toBe(0);
    expect(await SubjectModel.countDocuments({})).toBe(0);
    expect(await ExamModel.countDocuments({})).toBe(0);
    expect(await ActivityModel.countDocuments({})).toBe(0);
    expect(await UserModel.countDocuments({})).toBe(0);
    expect(note.id).toBeTruthy();
  });

  it('sets security headers and rejects oversized bodies', async () => {
    const health = await request(app).get('/api/health');
    expect(health.headers['x-content-type-options']).toBe('nosniff');
    expect(health.headers['x-frame-options']).toBe('DENY');
    expect(health.headers['cache-control']).toBe('no-store');

    const big = await request(app)
      .post('/api/auth/login')
      .send({ email: 'a@college.edu', password: 'x'.repeat(300_000) });
    expect(big.status).toBe(413);
  });
});
