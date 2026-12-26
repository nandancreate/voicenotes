import { Router, type Request, type Response } from 'express';
import { NoteModel } from '../models/Note.js';
import { SubjectModel } from '../models/Subject.js';

export const sharedRouter = Router();

const TOKEN_RE = /^[A-Za-z0-9_-]{20,}$/;

sharedRouter.get('/:token', async (req: Request, res: Response) => {
  const token: unknown = req.params.token;
  if (typeof token !== 'string' || !TOKEN_RE.test(token)) {
    res.status(404).json({ error: 'Shared note not found' });
    return;
  }

  const note = await NoteModel.findOne({ shareToken: token }).lean();
  if (!note) {
    res.status(404).json({ error: 'Shared note not found' });
    return;
  }

  let subjectName = '';
  if (note.subjectId) {
    const subject = await SubjectModel.findById(note.subjectId).lean();
    subjectName = subject?.name ?? '';
  }

  // Public, read-only view: title, subject and body only.
  res.json({
    note: {
      title: note.title,
      subject: subjectName,
      body: note.body,
      createdAt: note.createdAt.toISOString(),
      updatedAt: note.updatedAt.toISOString(),
    },
  });
});
