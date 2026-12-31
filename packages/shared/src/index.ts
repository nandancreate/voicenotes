import { z } from 'zod';

export const SubjectColorSchema = z.enum(['coral', 'blue', 'lime']);
export type SubjectColor = z.infer<typeof SubjectColorSchema>;

const ObjectIdString = z
  .string()
  .regex(/^[0-9a-fA-F]{24}$/, 'Invalid id');

export const SubjectSchema = z.object({
  id: z.string(),
  name: z.string().min(1),
  color: SubjectColorSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Subject = z.infer<typeof SubjectSchema>;

export const CreateSubjectSchema = z.object({
  name: z.string().trim().min(1, 'Subject name is required').max(60),
  color: SubjectColorSchema.optional(),
});
export type CreateSubjectInput = z.infer<typeof CreateSubjectSchema>;

export const NoteSchema = z.object({
  id: z.string(),
  title: z.string().min(1),
  // Display name of the note's subject (empty when the note has none);
  // the stored reference is subjectId.
  subject: z.string(),
  subjectId: z.string().nullable(),
  body: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  shareToken: z.string().nullable().optional(),
});
export type Note = z.infer<typeof NoteSchema>;

export const ExamRemindersSchema = z.object({
  '7d': z.boolean(),
  '3d': z.boolean(),
  '1d': z.boolean(),
  morning: z.boolean(),
});
export type ExamReminders = z.infer<typeof ExamRemindersSchema>;

export const ExamSchema = z.object({
  id: z.string(),
  subject: z.string(),
  subjectId: z.string().nullable(),
  color: SubjectColorSchema.optional(),
  date: z.string(),
  noteCount: z.number().int().nonnegative().optional(),
  reminders: ExamRemindersSchema.optional(),
});
export type Exam = z.infer<typeof ExamSchema>;

export const UpdateExamSchema = z.object({
  reminders: ExamRemindersSchema.partial().refine(
    (value) => Object.keys(value).length > 0,
    { message: 'At least one reminder setting is required' },
  ),
});
export type UpdateExamInput = z.infer<typeof UpdateExamSchema>;

function isValidDayString(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export const DayStringSchema = z
  .string()
  .refine(isValidDayString, 'Invalid date');
export type DayString = z.infer<typeof DayStringSchema>;

export const CreateExamSchema = z.object({
  subjectId: ObjectIdString,
  date: DayStringSchema,
});
export type CreateExamInput = z.infer<typeof CreateExamSchema>;

export const RecordActivitySchema = z.object({
  day: DayStringSchema,
});
export type RecordActivityInput = z.infer<typeof RecordActivitySchema>;

export const ActivitySchema = z.object({
  day: z.string(),
});
export type Activity = z.infer<typeof ActivitySchema>;

export const CleanupResponseSchema = z.object({
  cleanedBody: z.string().min(1),
});
export type CleanupResponse = z.infer<typeof CleanupResponseSchema>;

export const SharedNoteSchema = z.object({
  title: z.string(),
  subject: z.string(),
  body: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type SharedNote = z.infer<typeof SharedNoteSchema>;

export const ShareResponseSchema = z.object({
  shareToken: z.string().min(1),
  sharePath: z.string().min(1),
});
export type ShareResponse = z.infer<typeof ShareResponseSchema>;

export const QuizQuestionSchema = z.object({
  question: z.string().min(1),
  answer: z.string().min(1),
});
export type QuizQuestion = z.infer<typeof QuizQuestionSchema>;

export const QuizResponseSchema = z.object({
  questions: z.array(QuizQuestionSchema).min(1),
});
export type QuizResponse = z.infer<typeof QuizResponseSchema>;

export const StreakSchema = z.object({
  current: z.number().int().nonnegative(),
  best: z.number().int().nonnegative(),
  activeToday: z.boolean(),
});
export type Streak = z.infer<typeof StreakSchema>;

export const RegisterSchema = z.object({
  email: z.string().trim().email('Enter a valid email address').toLowerCase(),
  password: z.string().min(8, 'Password must be at least 8 characters'),
});
export type RegisterInput = z.infer<typeof RegisterSchema>;

export const LoginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address').toLowerCase(),
  password: z.string().min(1, 'Password is required'),
});
export type LoginInput = z.infer<typeof LoginSchema>;

export const AuthUserSchema = z.object({
  id: z.string(),
  email: z.string().email(),
  createdAt: z.string(),
});
export type AuthUser = z.infer<typeof AuthUserSchema>;

export const CreateNoteSchema = z.object({
  title: z.string().trim().min(1, 'Title is required'),
  subjectId: ObjectIdString.nullable().optional(),
  body: z.string().default(''),
});
export type CreateNoteInput = z.infer<typeof CreateNoteSchema>;

export const UpdateNoteSchema = z
  .object({
    title: z.string().trim().min(1, 'Title is required'),
    subjectId: ObjectIdString.nullable(),
    body: z.string(),
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'At least one field is required',
  });
export type UpdateNoteInput = z.infer<typeof UpdateNoteSchema>;

export const NoteQuerySchema = z.object({
  q: z.string().trim().optional(),
  // Either a subject id or a subject name (matched within the user's subjects).
  subject: z.string().trim().optional(),
  from: z.string().trim().optional(),
  to: z.string().trim().optional(),
  summary: z.enum(['true', '1']).optional(),
});
export type NoteQueryInput = z.infer<typeof NoteQuerySchema>;
