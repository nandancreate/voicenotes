import { Router, type Response } from 'express';
import { CreateSubjectSchema, type Subject } from '@voicenotes/shared';
import { SubjectModel, type SubjectDocument } from '../models/Subject.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';

export const subjectsRouter = Router();

subjectsRouter.use(requireAuth);

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function serialize(subject: SubjectDocument): Subject {
  return {
    id: String(subject._id),
    name: subject.name,
    color: subject.color,
    createdAt: subject.createdAt.toISOString(),
    updatedAt: subject.updatedAt.toISOString(),
  };
}

subjectsRouter.get('/', async (req: AuthenticatedRequest, res: Response) => {
  if (!req.userId) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const subjects = await SubjectModel.find({ userId: req.userId })
    .sort({ name: 1 })
    .lean();
  res.json({ subjects: subjects.map(serialize) });
});

subjectsRouter.post('/', async (req: AuthenticatedRequest, res: Response) => {
  if (!req.userId) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  const parsed = CreateSubjectSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? 'Invalid subject data',
    });
    return;
  }

  const { name, color } = parsed.data;
  const existing = await SubjectModel.findOne({
    userId: req.userId,
    name: new RegExp(`^${escapeRegExp(name)}$`, 'i'),
  }).lean();
  if (existing) {
    res.status(409).json({ error: 'A subject with this name already exists' });
    return;
  }

  try {
    const subject = await SubjectModel.create({
      userId: req.userId,
      name,
      color: color ?? 'blue',
    });
    res.status(201).json({ subject: serialize(subject) });
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? (err as { code?: unknown }).code
        : undefined;
    if (code === 11000) {
      res.status(409).json({ error: 'A subject with this name already exists' });
      return;
    }
    throw err;
  }
});
