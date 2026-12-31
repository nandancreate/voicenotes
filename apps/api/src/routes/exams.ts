import { Router, type Response } from 'express';
import {
  CreateExamSchema,
  UpdateExamSchema,
  type Exam,
  type ExamReminders,
} from '@voicenotes/shared';
import { ExamModel, type ExamDocument } from '../models/Exam.js';
import { NoteModel } from '../models/Note.js';
import { SubjectModel } from '../models/Subject.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';

export const examsRouter = Router();

examsRouter.use(requireAuth);

const OBJECT_ID_RE = /^[0-9a-fA-F]{24}$/;

const DEFAULT_REMINDERS: ExamReminders = {
  '7d': true,
  '3d': true,
  '1d': true,
  morning: false,
};

function normalizeReminders(
  reminders?: Partial<ExamReminders> | null,
): ExamReminders {
  return {
    '7d': reminders?.['7d'] ?? DEFAULT_REMINDERS['7d'],
    '3d': reminders?.['3d'] ?? DEFAULT_REMINDERS['3d'],
    '1d': reminders?.['1d'] ?? DEFAULT_REMINDERS['1d'],
    morning: reminders?.morning ?? DEFAULT_REMINDERS.morning,
  };
}
function requireUserId(req: AuthenticatedRequest, res: Response): string | null {
  if (!req.userId) {
    res.status(401).json({ error: 'Authentication required' });
    return null;
  }
  return req.userId;
}

async function serializeExams(
  userId: string,
  exams: ExamDocument[],
): Promise<Exam[]> {
  const subjectIds = [...new Set(exams.map((exam) => String(exam.subjectId)))];
  const subjects =
    subjectIds.length === 0
      ? []
      : await SubjectModel.find({ _id: { $in: subjectIds }, userId }).lean();
  const subjectsById = new Map(subjects.map((s) => [String(s._id), s]));

  const notes =
    subjectIds.length === 0
      ? []
      : await NoteModel.find({
          userId,
          subjectId: { $in: subjectIds },
        })
          .select('subjectId')
          .lean();
  const counts = new Map<string, number>();
  for (const note of notes) {
    if (note.subjectId) {
      const key = String(note.subjectId);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }

  return exams.map((exam) => {
    const subjectId = String(exam.subjectId);
    const subject = subjectsById.get(subjectId);
    return {
      id: String(exam._id),
      subject: subject?.name ?? '',
      subjectId,
      ...(subject ? { color: subject.color } : {}),
      date: exam.date,
      noteCount: counts.get(subjectId) ?? 0,
      reminders: normalizeReminders(exam.reminders),
    };
  });
}

examsRouter.get('/', async (req: AuthenticatedRequest, res: Response) => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const exams = await ExamModel.find({ userId }).sort({ date: 1 }).lean();
  res.json({ exams: await serializeExams(userId, exams) });
});

examsRouter.post('/', async (req: AuthenticatedRequest, res: Response) => {
  const userId = requireUserId(req, res);
  if (!userId) return;

  const parsed = CreateExamSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? 'Invalid exam data',
    });
    return;
  }

  const subject = await SubjectModel.findOne({
    _id: parsed.data.subjectId,
    userId,
  }).lean();
  if (!subject) {
    res.status(404).json({ error: 'Subject not found' });
    return;
  }

  const exam = await ExamModel.create({
    userId,
    subjectId: parsed.data.subjectId,
    date: parsed.data.date,
  });
  const [serialized] = await serializeExams(userId, [exam]);
  res.status(201).json({ exam: serialized });
});

examsRouter.patch('/:id', async (req: AuthenticatedRequest, res: Response) => {
  const userId = requireUserId(req, res);
  if (!userId) return;

  const id: unknown = req.params.id;
  if (typeof id !== 'string' || !OBJECT_ID_RE.test(id)) {
    res.status(404).json({ error: 'Exam not found' });
    return;
  }

  const parsed = UpdateExamSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? 'Invalid exam update',
    });
    return;
  }

  const exam = await ExamModel.findOne({ _id: id, userId });
  if (!exam) {
    res.status(404).json({ error: 'Exam not found' });
    return;
  }

  exam.reminders = {
    ...normalizeReminders(exam.reminders),
    ...parsed.data.reminders,
  };
  await exam.save();
  const [serialized] = await serializeExams(userId, [exam]);
  res.json({ exam: serialized });
});

examsRouter.delete('/:id', async (req: AuthenticatedRequest, res: Response) => {
  const userId = requireUserId(req, res);
  if (!userId) return;

  const id: unknown = req.params.id;
  if (typeof id !== 'string' || !OBJECT_ID_RE.test(id)) {
    res.status(404).json({ error: 'Exam not found' });
    return;
  }

  const deleted = await ExamModel.deleteOne({ _id: id, userId });
  if (deleted.deletedCount === 0) {
    res.status(404).json({ error: 'Exam not found' });
    return;
  }
  res.status(204).send();
});
