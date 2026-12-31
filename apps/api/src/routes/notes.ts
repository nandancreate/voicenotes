import { randomBytes } from 'node:crypto';
import { Router, type Response } from 'express';
import mongoose from 'mongoose';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import {
  CreateNoteSchema,
  NoteQuerySchema,
  UpdateNoteSchema,
  type Note,
} from '@voicenotes/shared';
import { NoteModel, type NoteDocument } from '../models/Note.js';
import { SubjectModel } from '../models/Subject.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import {
  AiNotConfiguredError,
  AiUpstreamError,
  cleanupNoteText,
  quizQuestionText,
  synthesizeNoteSpeech,
} from '../lib/ai.js';

export const notesRouter = Router();

notesRouter.use(requireAuth);

const OBJECT_ID_RE = /^[0-9a-fA-F]{24}$/;
const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function serialize(note: NoteDocument, subjectNames: Map<string, string>): Note {
  const subjectId = note.subjectId ? String(note.subjectId) : null;
  return {
    id: String(note._id),
    title: note.title,
    subject: subjectId ? (subjectNames.get(subjectId) ?? '') : '',
    subjectId,
    body: note.body ?? '',
    createdAt: note.createdAt.toISOString(),
    updatedAt: note.updatedAt.toISOString(),
    shareToken: note.shareToken ?? null,
  };
}

/** Map of subject id -> name for the given ids, scoped to the user. */
async function subjectNamesFor(
  userId: string,
  subjectIds: string[],
): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  if (subjectIds.length === 0) return names;
  const subjects = await SubjectModel.find({
    _id: { $in: subjectIds },
    userId,
  }).lean();
  for (const subject of subjects) {
    names.set(String(subject._id), subject.name);
  }
  return names;
}

async function serializeWithSubjects(
  userId: string,
  notes: NoteDocument[],
): Promise<Note[]> {
  const ids = notes.flatMap((note) =>
    note.subjectId ? [String(note.subjectId)] : [],
  );
  const names = await subjectNamesFor(userId, ids);
  return notes.map((note) => serialize(note, names));
}

function requireUserId(req: AuthenticatedRequest, res: Response): string | null {
  if (!req.userId) {
    res.status(401).json({ error: 'Authentication required' });
    return null;
  }
  return req.userId;
}

function notFound(res: Response): void {
  res.status(404).json({ error: 'Note not found' });
}

function noteIdParam(req: AuthenticatedRequest): string | null {
  const id: unknown = req.params.id;
  return typeof id === 'string' && OBJECT_ID_RE.test(id) ? id : null;
}

/** True when subjectId is null/undefined or belongs to this user. */
async function subjectBelongsToUser(
  userId: string,
  subjectId: string | null | undefined,
): Promise<boolean> {
  if (!subjectId) return true;
  const subject = await SubjectModel.findOne({ _id: subjectId, userId }).lean();
  return subject !== null;
}

interface DateBounds {
  $gte?: Date;
  $lte?: Date;
  $lt?: Date;
}

interface NoteListFilter {
  userId: string;
  subjectId?: string | { $in: string[] };
  createdAt?: DateBounds;
  $or?: Array<
    | { title: RegExp }
    | { body: RegExp }
    | { subjectId: { $in: string[] } }
  >;
}

/**
 * Parses ?from=/?to= into createdAt bounds. A date-only `to` includes the
 * whole day; a date-time `to` is inclusive. Returns null on invalid input.
 */
function parseDateBounds(
  from: string | undefined,
  to: string | undefined,
): DateBounds | null {
  const bounds: DateBounds = {};
  let fromDate: Date | undefined;
  let toExclusive: Date | undefined;

  if (from) {
    const parsed = DATE_ONLY_RE.test(from)
      ? new Date(`${from}T00:00:00.000Z`)
      : new Date(from);
    if (Number.isNaN(parsed.getTime())) return null;
    fromDate = parsed;
    bounds.$gte = parsed;
  }
  if (to) {
    if (DATE_ONLY_RE.test(to)) {
      const parsed = new Date(`${to}T00:00:00.000Z`);
      if (Number.isNaN(parsed.getTime())) return null;
      toExclusive = new Date(parsed.getTime() + 24 * 60 * 60 * 1000);
      bounds.$lt = toExclusive;
    } else {
      const parsed = new Date(to);
      if (Number.isNaN(parsed.getTime())) return null;
      // Inclusive bound, expressed as an exclusive one 1ms later.
      toExclusive = new Date(parsed.getTime() + 1);
      bounds.$lt = toExclusive;
    }
  }
  if (fromDate && toExclusive && fromDate >= toExclusive) return null;
  return bounds;
}

notesRouter.get('/', async (req: AuthenticatedRequest, res: Response) => {
  const userId = requireUserId(req, res);
  if (!userId) return;

  const parsed = NoteQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? 'Invalid query',
    });
    return;
  }

  const bounds = parseDateBounds(parsed.data.from, parsed.data.to);
  if (!bounds) {
    res.status(400).json({ error: 'Invalid from/to date' });
    return;
  }

  const filter: NoteListFilter = { userId };
  if (parsed.data.from || parsed.data.to) {
    filter.createdAt = bounds;
  }

  const { q, subject } = parsed.data;

  if (subject) {
    if (OBJECT_ID_RE.test(subject)) {
      filter.subjectId = subject;
    } else {
      const found = await SubjectModel.findOne({
        userId,
        name: new RegExp(`^${escapeRegExp(subject)}$`, 'i'),
      }).lean();
      if (!found) {
        res.json({ notes: [] });
        return;
      }
      filter.subjectId = String(found._id);
    }
  }

  if (q) {
    const pattern = new RegExp(escapeRegExp(q), 'i');
    const matchingSubjects = await SubjectModel.find({
      userId,
      name: pattern,
    }).lean();
    const orConditions: NonNullable<NoteListFilter['$or']> = [
      { title: pattern },
      { body: pattern },
    ];
    if (matchingSubjects.length > 0) {
      orConditions.push({
        subjectId: { $in: matchingSubjects.map((s) => String(s._id)) },
      });
    }
    filter.$or = orConditions;
  }

  const query = NoteModel.find(filter).sort({ updatedAt: -1 });
  if (parsed.data.summary) {
    query.select('-body');
  }
  const notes = await query.lean();
  res.json({ notes: await serializeWithSubjects(userId, notes) });
});

notesRouter.post('/', async (req: AuthenticatedRequest, res: Response) => {
  const userId = requireUserId(req, res);
  if (!userId) return;

  const parsed = CreateNoteSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? 'Invalid note data',
    });
    return;
  }

  const { subjectId } = parsed.data;
  if (!(await subjectBelongsToUser(userId, subjectId))) {
    res.status(404).json({ error: 'Subject not found' });
    return;
  }

  const note = await NoteModel.create({
    userId,
    title: parsed.data.title,
    body: parsed.data.body,
    ...(subjectId ? { subjectId } : {}),
  });
  const [serialized] = await serializeWithSubjects(userId, [note]);
  res.status(201).json({ note: serialized });
});

notesRouter.get('/:id', async (req: AuthenticatedRequest, res: Response) => {
  const userId = requireUserId(req, res);
  if (!userId) return;

  const id = noteIdParam(req);
  if (!id) {
    notFound(res);
    return;
  }

  const note = await NoteModel.findOne({ _id: id, userId }).lean();
  if (!note) {
    notFound(res);
    return;
  }
  const [serialized] = await serializeWithSubjects(userId, [note]);
  res.json({ note: serialized });
});

notesRouter.patch('/:id', async (req: AuthenticatedRequest, res: Response) => {
  const userId = requireUserId(req, res);
  if (!userId) return;

  const id = noteIdParam(req);
  if (!id) {
    notFound(res);
    return;
  }

  const parsed = UpdateNoteSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? 'Invalid note data',
    });
    return;
  }

  if (
    parsed.data.subjectId !== undefined &&
    !(await subjectBelongsToUser(userId, parsed.data.subjectId))
  ) {
    res.status(404).json({ error: 'Subject not found' });
    return;
  }

  const note = await NoteModel.findOne({ _id: id, userId });
  if (!note) {
    notFound(res);
    return;
  }

  if (parsed.data.title !== undefined) note.title = parsed.data.title;
  if (parsed.data.body !== undefined) note.body = parsed.data.body;
  if (parsed.data.subjectId !== undefined) {
    note.subjectId = parsed.data.subjectId
      ? new mongoose.Types.ObjectId(parsed.data.subjectId)
      : undefined;
  }
  await note.save();
  const [serialized] = await serializeWithSubjects(userId, [note]);
  res.json({ note: serialized });
});

notesRouter.delete('/:id', async (req: AuthenticatedRequest, res: Response) => {
  const userId = requireUserId(req, res);
  if (!userId) return;

  const id = noteIdParam(req);
  if (!id) {
    notFound(res);
    return;
  }

  const deleted = await NoteModel.deleteOne({
    _id: new mongoose.Types.ObjectId(id),
    userId,
  });
  if (deleted.deletedCount === 0) {
    notFound(res);
    return;
  }
  res.status(204).send();
});

const MAX_AI_NOTE_CHARS = 20_000;
const MIN_QUIZ_NOTE_CHARS = 50;

function aiRateLimiter(envName: string, defaultLimit: number) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: () => Number(process.env[envName] ?? defaultLimit),
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => process.env.DISABLE_RATE_LIMIT === 'true',
    keyGenerator: (req, _res) => {
      const userId = (req as AuthenticatedRequest).userId;
      if (userId) return userId;
      return ipKeyGenerator(req.ip ?? 'unknown');
    },
    message: {
      error: 'Too many AI requests. Try again later.',
    },
  });
}

const cleanupRateLimiter = aiRateLimiter('CLEANUP_RATE_LIMIT', 20);
const quizRateLimiter = aiRateLimiter('QUIZ_RATE_LIMIT', 20);
const speakRateLimiter = aiRateLimiter('SPEAK_RATE_LIMIT', 30);

function handleAiError(err: unknown, res: Response): void {
  if (err instanceof AiNotConfiguredError) {
    res.status(503).json({ error: 'AI features are not configured yet.' });
    return;
  }
  if (err instanceof AiUpstreamError) {
    res.status(502).json({ error: 'The AI service failed. Try again.' });
    return;
  }
  throw err;
}

async function findOwnNote(
  req: AuthenticatedRequest,
  res: Response,
): Promise<{ userId: string; note: NoteDocument } | null> {
  const userId = requireUserId(req, res);
  if (!userId) return null;
  const id = noteIdParam(req);
  if (!id) {
    notFound(res);
    return null;
  }
  const note = await NoteModel.findOne({ _id: id, userId });
  if (!note) {
    notFound(res);
    return null;
  }
  return { userId, note };
}

const CleanupBodySchema = z
  .object({
    mode: z.enum(['outline', 'concise', 'qa']).optional(),
  })
  .optional();

notesRouter.post(
  '/:id/cleanup',
  cleanupRateLimiter,
  async (req: AuthenticatedRequest, res: Response) => {
    const found = await findOwnNote(req, res);
    if (!found) return;

    const parsedBody = CleanupBodySchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({
        error: parsedBody.error.issues[0]?.message ?? 'Invalid cleanup mode',
      });
      return;
    }
    const mode = parsedBody.data?.mode ?? 'outline';

    const { body } = found.note;
    if (body.trim() === '') {
      res.status(400).json({ error: 'This note is empty.' });
      return;
    }
    if (body.length > MAX_AI_NOTE_CHARS) {
      res.status(413).json({ error: 'This note is too long to clean up.' });
      return;
    }

    try {
      const cleanedBody = await cleanupNoteText(body, mode);
      if (cleanedBody === '') {
        res.status(502).json({ error: 'The AI service failed. Try again.' });
        return;
      }
      res.json({ cleanedBody });
    } catch (err: unknown) {
      handleAiError(err, res);
    }
  },
);

notesRouter.post(
  '/:id/quiz',
  quizRateLimiter,
  async (req: AuthenticatedRequest, res: Response) => {
    const found = await findOwnNote(req, res);
    if (!found) return;

    const { body } = found.note;
    if (body.trim().length < MIN_QUIZ_NOTE_CHARS) {
      res.status(400).json({
        error: 'This note is too short to quiz on. Add a little more first.',
      });
      return;
    }
    if (body.length > MAX_AI_NOTE_CHARS) {
      res.status(413).json({ error: 'This note is too long to quiz on.' });
      return;
    }

    try {
      const questions = await quizQuestionText(body);
      if (questions.length === 0) {
        res.status(502).json({ error: 'The AI service failed. Try again.' });
        return;
      }
      res.json({ questions });
    } catch (err: unknown) {
      handleAiError(err, res);
    }
  },
);

const SpeakBodySchema = z
  .object({
    lang: z.enum(['en-IN', 'en-US', 'hi-IN', 'kn-IN']).optional(),
  })
  .optional();

notesRouter.post(
  '/:id/speak',
  speakRateLimiter,
  async (req: AuthenticatedRequest, res: Response) => {
    const found = await findOwnNote(req, res);
    if (!found) return;

    const parsedBody = SpeakBodySchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({
        error: parsedBody.error.issues[0]?.message ?? 'Invalid language',
      });
      return;
    }
    const lang = parsedBody.data?.lang;

    const text = [found.note.title.trim(), found.note.body.trim()]
      .filter(Boolean)
      .join('. ');
    if (text === '') {
      res.status(400).json({ error: 'This note is empty.' });
      return;
    }
    if (text.length > MAX_AI_NOTE_CHARS) {
      res.status(413).json({ error: 'This note is too long to read aloud.' });
      return;
    }

    try {
      const { audio, contentType } = await synthesizeNoteSpeech(text, lang);
      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Length', String(audio.length));
      res.send(audio);
    } catch (err: unknown) {
      handleAiError(err, res);
    }
  },
);

notesRouter.post('/:id/share', async (req: AuthenticatedRequest, res: Response) => {
  const found = await findOwnNote(req, res);
  if (!found) return;

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const shareToken = randomBytes(24).toString('base64url');
    found.note.shareToken = shareToken;
    try {
      await found.note.save();
      res.status(201).json({
        shareToken,
        sharePath: `/shared/${shareToken}`,
      });
      return;
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? (err as { code?: unknown }).code
          : undefined;
      if (code !== 11000) throw err;
    }
  }
  res.status(500).json({ error: 'Could not create a share link.' });
});

notesRouter.delete(
  '/:id/share',
  async (req: AuthenticatedRequest, res: Response) => {
    const found = await findOwnNote(req, res);
    if (!found) return;
    found.note.shareToken = undefined;
    await found.note.save();
    res.json({ ok: true });
  },
);
