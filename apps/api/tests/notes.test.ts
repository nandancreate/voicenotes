import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { NoteModel } from '../src/models/Note.js';
import { SubjectModel } from '../src/models/Subject.js';
import { UserModel } from '../src/models/User.js';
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
  createdAt: string;
  updatedAt: string;
  shareToken: string | null;
}

interface SubjectShape {
  id: string;
  name: string;
  color: string;
  createdAt: string;
  updatedAt: string;
}

type Agent = ReturnType<typeof request.agent>;

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = 'vitest-secret-key';
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
}, 300_000);

beforeEach(async () => {
  await NoteModel.deleteMany({});
  await SubjectModel.deleteMany({});
  await UserModel.deleteMany({});
  resetAuthRateLimitForTest();
  resetLoginAttemptsForTest();
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongod) {
    await mongod.stop();
  }
});

async function registerAgent(email: string): Promise<Agent> {
  const agent = request.agent(app);
  const res = await agent
    .post('/api/auth/register')
    .send({ email, password: 'password123' });
  expect(res.status).toBe(201);
  return agent;
}

async function createSubject(
  agent: Agent,
  name: string,
  color?: string,
): Promise<SubjectShape> {
  const res = await agent.post('/api/subjects').send({ name, color });
  expect(res.status).toBe(201);
  return res.body.subject as SubjectShape;
}

async function createNote(
  agent: Agent,
  note: { title: string; subjectId?: string | null; body: string },
): Promise<NoteShape> {
  const res = await agent.post('/api/notes').send(note);
  expect(res.status).toBe(201);
  return res.body.note as NoteShape;
}

describe('Subjects API', () => {
  it('rejects logged-out users', async () => {
    expect((await request(app).get('/api/subjects')).status).toBe(401);
    expect(
      (await request(app).post('/api/subjects').send({ name: 'DBMS' })).status,
    ).toBe(401);
  });

  it('creates and lists own subjects, defaulting colour to blue', async () => {
    const agent = await registerAgent('subjects@college.edu');

    const dbms = await createSubject(agent, 'DBMS');
    expect(dbms.color).toBe('blue');
    const networks = await createSubject(agent, 'Networks', 'lime');
    expect(networks.color).toBe('lime');

    const list = await agent.get('/api/subjects');
    expect(list.status).toBe(200);
    expect((list.body.subjects as SubjectShape[]).map((s) => s.name)).toEqual([
      'DBMS',
      'Networks',
    ]);
  });

  it('validates input and rejects duplicate names ignoring case', async () => {
    const agent = await registerAgent('dupes@college.edu');
    await createSubject(agent, 'DBMS');

    const dupe = await agent.post('/api/subjects').send({ name: 'dbms' });
    expect(dupe.status).toBe(409);

    const blank = await agent.post('/api/subjects').send({ name: '   ' });
    expect(blank.status).toBe(400);

    const badColor = await agent
      .post('/api/subjects')
      .send({ name: 'Maths', color: 'purple' });
    expect(badColor.status).toBe(400);
  });

  it("scopes subjects per user: B cannot see A's, but may reuse a name", async () => {
    const agentA = await registerAgent('sa@college.edu');
    const agentB = await registerAgent('sb@college.edu');
    await createSubject(agentA, 'DBMS');

    const listB = await agentB.get('/api/subjects');
    expect(listB.body.subjects as SubjectShape[]).toEqual([]);

    const own = await createSubject(agentB, 'DBMS', 'coral');
    expect(own.name).toBe('DBMS');
  });
});

describe('Notes API', () => {
  it('rejects logged-out users', async () => {
    const list = await request(app).get('/api/notes');
    expect(list.status).toBe(401);

    const create = await request(app)
      .post('/api/notes')
      .send({ title: 'T', body: 'B' });
    expect(create.status).toBe(401);
  });

  it('creates, reads, lists and updates own notes with a subject', async () => {
    const agent = await registerAgent('owner@college.edu');
    const networks = await createSubject(agent, 'Networks', 'lime');

    const created = await createNote(agent, {
      title: 'TCP handshake',
      subjectId: networks.id,
      body: 'SYN, SYN-ACK, ACK',
    });
    expect(created.subject).toBe('Networks');
    expect(created.subjectId).toBe(networks.id);
    expect(created.shareToken).toBeNull();

    const read = await agent.get(`/api/notes/${created.id}`);
    expect(read.status).toBe(200);
    expect((read.body.note as NoteShape).body).toBe('SYN, SYN-ACK, ACK');

    const list = await agent.get('/api/notes');
    expect(list.status).toBe(200);
    expect((list.body.notes as NoteShape[]).map((n) => n.id)).toEqual([
      created.id,
    ]);

    const updated = await agent
      .patch(`/api/notes/${created.id}`)
      .send({ title: 'TCP handshake (revised)', body: 'Three-way handshake' });
    expect(updated.status).toBe(200);
    expect((updated.body.note as NoteShape).title).toBe('TCP handshake (revised)');
    expect((updated.body.note as NoteShape).subjectId).toBe(networks.id);
  });

  it('allows notes without a subject and clearing a subject', async () => {
    const agent = await registerAgent('nosubject@college.edu');
    const dbms = await createSubject(agent, 'DBMS');

    const bare = await createNote(agent, { title: 'Bare', body: 'no subject' });
    expect(bare.subjectId).toBeNull();
    expect(bare.subject).toBe('');

    const note = await createNote(agent, {
      title: 'With subject',
      subjectId: dbms.id,
      body: 'x',
    });
    const cleared = await agent
      .patch(`/api/notes/${note.id}`)
      .send({ subjectId: null });
    expect(cleared.status).toBe(200);
    expect((cleared.body.note as NoteShape).subjectId).toBeNull();
    expect((cleared.body.note as NoteShape).subject).toBe('');
  });

  it('validates create and update requests with the shared schemas', async () => {
    const agent = await registerAgent('valid@college.edu');

    const noTitle = await agent.post('/api/notes').send({ body: 'x' });
    expect(noTitle.status).toBe(400);

    const blankTitle = await agent
      .post('/api/notes')
      .send({ title: '   ', body: 'x' });
    expect(blankTitle.status).toBe(400);

    const malformedSubject = await agent
      .post('/api/notes')
      .send({ title: 'T', subjectId: 'not-an-id', body: 'x' });
    expect(malformedSubject.status).toBe(400);

    const unknownSubject = await agent
      .post('/api/notes')
      .send({ title: 'T', subjectId: '507f1f77bcf86cd799439011', body: 'x' });
    expect(unknownSubject.status).toBe(404);

    const note = await createNote(agent, {
      title: 'Valid',
      body: 'body',
    });

    const emptyPatch = await agent.patch(`/api/notes/${note.id}`).send({});
    expect(emptyPatch.status).toBe(400);

    const badPatch = await agent
      .patch(`/api/notes/${note.id}`)
      .send({ title: '' });
    expect(badPatch.status).toBe(400);
  });

  it('searches by q and subject (id or name), escaping regex input', async () => {
    const agent = await registerAgent('search@college.edu');
    const dbms = await createSubject(agent, 'DBMS');
    await createNote(agent, {
      title: 'Normalization',
      subjectId: dbms.id,
      body: 'Third normal form removes transitive dependencies',
    });
    await createNote(agent, {
      title: 'C++ pointers',
      body: 'The expression a+b is addition',
    });

    const byBody = await agent.get('/api/notes?q=transitive');
    expect((byBody.body.notes as NoteShape[]).map((n) => n.title)).toEqual([
      'Normalization',
    ]);

    const bySubjectNameInQ = await agent.get('/api/notes?q=dbms');
    expect((bySubjectNameInQ.body.notes as NoteShape[]).map((n) => n.title)).toEqual([
      'Normalization',
    ]);

    const bySubjectName = await agent.get('/api/notes?subject=dbms');
    expect((bySubjectName.body.notes as NoteShape[]).map((n) => n.title)).toEqual([
      'Normalization',
    ]);

    const bySubjectId = await agent.get(`/api/notes?subject=${dbms.id}`);
    expect((bySubjectId.body.notes as NoteShape[]).map((n) => n.title)).toEqual([
      'Normalization',
    ]);

    const unknownSubject = await agent.get('/api/notes?subject=Astrology');
    expect(unknownSubject.body.notes as NoteShape[]).toEqual([]);

    const literalPlus = await agent.get('/api/notes?q=a%2Bb');
    expect((literalPlus.body.notes as NoteShape[]).map((n) => n.title)).toEqual([
      'C++ pointers',
    ]);

    const dotStar = await agent.get('/api/notes?q=.*');
    expect(dotStar.status).toBe(200);
    expect(dotStar.body.notes as NoteShape[]).toEqual([]);
  });

  it('filters by from/to dates on createdAt', async () => {
    const agent = await registerAgent('dates@college.edu');
    const note = await createNote(agent, {
      title: 'Dated',
      body: 'today',
    });
    const day = note.createdAt.slice(0, 10);

    const covering = await agent.get(
      `/api/notes?from=2000-01-01&to=${day}`,
    );
    expect((covering.body.notes as NoteShape[]).map((n) => n.id)).toEqual([
      note.id,
    ]);

    const futureOnly = await agent.get('/api/notes?from=2999-01-01');
    expect(futureOnly.body.notes as NoteShape[]).toEqual([]);

    const pastOnly = await agent.get('/api/notes?to=2000-01-01');
    expect(pastOnly.body.notes as NoteShape[]).toEqual([]);

    const invalid = await agent.get('/api/notes?from=not-a-date');
    expect(invalid.status).toBe(400);

    const reversed = await agent.get('/api/notes?from=2999-01-01&to=2000-01-01');
    expect(reversed.status).toBe(400);
  });

  it('deletes own notes', async () => {
    const agent = await registerAgent('deleter@college.edu');
    const note = await createNote(agent, {
      title: 'To delete',
      body: 'gone soon',
    });

    const del = await agent.delete(`/api/notes/${note.id}`);
    expect(del.status).toBe(204);

    const read = await agent.get(`/api/notes/${note.id}`);
    expect(read.status).toBe(404);
  });

  it('returns 404 for a malformed note id', async () => {
    const agent = await registerAgent('malformed@college.edu');
    const res = await agent.get('/api/notes/not-an-id');
    expect(res.status).toBe(404);
  });

  it("prevents user B from listing, searching, reading, editing or deleting user A's data", async () => {
    const agentA = await registerAgent('a@college.edu');
    const agentB = await registerAgent('b@college.edu');

    const subjectA = await createSubject(agentA, 'Networks', 'lime');
    const noteA = await createNote(agentA, {
      title: 'Secret lecture',
      subjectId: subjectA.id,
      body: 'A only content about routing',
    });
    const noteB = await createNote(agentB, {
      title: 'B own note',
      body: 'B content',
    });

    const listB = await agentB.get('/api/notes');
    expect((listB.body.notes as NoteShape[]).map((n) => n.id)).toEqual([
      noteB.id,
    ]);

    const searchB = await agentB.get('/api/notes?q=Secret');
    expect(searchB.body.notes as NoteShape[]).toEqual([]);
    const searchBodyB = await agentB.get('/api/notes?q=routing');
    expect(searchBodyB.body.notes as NoteShape[]).toEqual([]);
    const searchSubjectB = await agentB.get('/api/notes?subject=Networks');
    expect(searchSubjectB.body.notes as NoteShape[]).toEqual([]);
    const searchSubjectIdB = await agentB.get(
      `/api/notes?subject=${subjectA.id}`,
    );
    expect(searchSubjectIdB.body.notes as NoteShape[]).toEqual([]);

    const readB = await agentB.get(`/api/notes/${noteA.id}`);
    expect(readB.status).toBe(404);

    const patchB = await agentB
      .patch(`/api/notes/${noteA.id}`)
      .send({ title: 'Hijacked' });
    expect(patchB.status).toBe(404);

    // B also cannot attach A's subject to B's own note.
    const attachB = await agentB
      .patch(`/api/notes/${noteB.id}`)
      .send({ subjectId: subjectA.id });
    expect(attachB.status).toBe(404);
    const createWithAsubject = await agentB.post('/api/notes').send({
      title: 'Sneaky',
      subjectId: subjectA.id,
      body: 'x',
    });
    expect(createWithAsubject.status).toBe(404);

    const deleteB = await agentB.delete(`/api/notes/${noteA.id}`);
    expect(deleteB.status).toBe(404);

    const readA = await agentA.get(`/api/notes/${noteA.id}`);
    expect(readA.status).toBe(200);
    expect((readA.body.note as NoteShape).title).toBe('Secret lecture');
    expect((readA.body.note as NoteShape).body).toBe(
      'A only content about routing',
    );
    expect((readA.body.note as NoteShape).subjectId).toBe(subjectA.id);
  });
});
