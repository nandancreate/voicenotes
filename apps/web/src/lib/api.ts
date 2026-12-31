import { z } from 'zod';
import {
  ExamSchema,
  NoteSchema,
  StreakSchema,
  SubjectSchema,
  type Exam,
  type Note,
  type Streak,
  type Subject,
  type UpdateExamInput,
} from '@voicenotes/shared';

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

const ErrorBodySchema = z.object({ error: z.string().optional() }).strip();

async function parseBody(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

async function request<T>(
  path: string,
  init: RequestInit,
  parse: (data: unknown) => T,
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      credentials: 'same-origin',
      headers: {
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...init.headers,
      },
    });
  } catch {
    throw new ApiError(0, 'Could not reach the server. Check your connection.');
  }

  const data = await parseBody(res);
  if (!res.ok) {
    const parsed = ErrorBodySchema.safeParse(data);
    const message =
      parsed.success && parsed.data.error
        ? parsed.data.error
        : `Request failed (${res.status})`;
    throw new ApiError(res.status, message);
  }
  return parse(data);
}

const NotesResponseSchema = z.object({ notes: z.array(NoteSchema) });
const SubjectsResponseSchema = z.object({ subjects: z.array(SubjectSchema) });
const ExamsResponseSchema = z.object({ exams: z.array(ExamSchema) });
const NoteResponseSchema = z.object({ note: NoteSchema });
const StreakResponseSchema = z.object({ streak: StreakSchema });
const ActivityDaysResponseSchema = z.object({ days: z.array(z.string()) });

export function login(email: string, password: string): Promise<void> {
  return request(
    '/api/auth/login',
    { method: 'POST', body: JSON.stringify({ email, password }) },
    () => undefined,
  );
}

export function register(email: string, password: string): Promise<void> {
  return request(
    '/api/auth/register',
    { method: 'POST', body: JSON.stringify({ email, password }) },
    () => undefined,
  );
}

const AuthMeSchema = z.object({
  user: z.object({
    id: z.string(),
    email: z.string(),
    createdAt: z.string(),
  }),
});

export function getCurrentUser(): Promise<{
  id: string;
  email: string;
  createdAt: string;
}> {
  return request('/api/auth/me', { method: 'GET' }, (data) =>
    AuthMeSchema.parse(data).user,
  );
}

export function logout(): Promise<void> {
  return request('/api/auth/logout', { method: 'POST' }, () => undefined);
}

export function getNotes(options?: { summary?: boolean }): Promise<Note[]> {
  const path = options?.summary ? '/api/notes?summary=true' : '/api/notes';
  return request(path, { method: 'GET' }, (data) =>
    NotesResponseSchema.parse(data).notes,
  );
}

export function getSubjects(): Promise<Subject[]> {
  return request('/api/subjects', { method: 'GET' }, (data) =>
    SubjectsResponseSchema.parse(data).subjects,
  );
}

export function getExams(): Promise<Exam[]> {
  return request('/api/exams', { method: 'GET' }, (data) =>
    ExamsResponseSchema.parse(data).exams,
  );
}

export function updateExam(id: string, input: UpdateExamInput): Promise<Exam> {
  return request(
    `/api/exams/${id}`,
    { method: 'PATCH', body: JSON.stringify(input) },
    (data) => {
      const parsed = z.object({ exam: ExamSchema }).parse(data);
      return parsed.exam;
    },
  );
}

export function getStreak(today?: string): Promise<Streak> {
  const path = today
    ? `/api/streak?today=${encodeURIComponent(today)}`
    : '/api/streak';
  return request(path, { method: 'GET' }, (data) =>
    StreakResponseSchema.parse(data).streak,
  );
}

export function getActivityDays(): Promise<string[]> {
  return request('/api/activity', { method: 'GET' }, (data) =>
    ActivityDaysResponseSchema.parse(data).days,
  );
}

export function recordActivity(day: string): Promise<void> {
  return request(
    '/api/activity',
    { method: 'POST', body: JSON.stringify({ day }) },
    () => undefined,
  );
}

export function createExam(
  input: { subjectId: string; date: string },
): Promise<Exam> {
  return request(
    '/api/exams',
    { method: 'POST', body: JSON.stringify(input) },
    (data) => {
      const parsed = z
        .object({ exam: ExamSchema })
        .parse(data);
      return parsed.exam;
    },
  );
}

export function deleteExam(id: string): Promise<void> {
  return request(`/api/exams/${id}`, { method: 'DELETE' }, () => undefined);
}

export function getNote(id: string): Promise<Note> {
  return request(`/api/notes/${id}`, { method: 'GET' }, (data) =>
    NoteResponseSchema.parse(data).note,
  );
}

export function createSubject(input: {
  name: string;
  color?: 'coral' | 'blue' | 'lime';
}): Promise<Subject> {
  return request(
    '/api/subjects',
    { method: 'POST', body: JSON.stringify(input) },
    (data) => {
      const parsed = z
        .object({ subject: SubjectSchema })
        .parse(data);
      return parsed.subject;
    },
  );
}

export function createNote(input: {
  title: string;
  body?: string;
  subjectId?: string | null;
}): Promise<Note> {
  return request(
    '/api/notes',
    { method: 'POST', body: JSON.stringify(input) },
    (data) => NoteResponseSchema.parse(data).note,
  );
}

export function updateNote(
  id: string,
  input: { title?: string; body?: string; subjectId?: string | null },
): Promise<Note> {
  return request(
    `/api/notes/${id}`,
    { method: 'PATCH', body: JSON.stringify(input) },
    (data) => NoteResponseSchema.parse(data).note,
  );
}

export function deleteNote(id: string): Promise<void> {
  return request(`/api/notes/${id}`, { method: 'DELETE' }, () => undefined);
}

export async function getCleanup(
  id: string,
  mode: 'outline' | 'concise' | 'qa' = 'outline',
): Promise<string> {
  return request(
    `/api/notes/${id}/cleanup`,
    { method: 'POST', body: JSON.stringify({ mode }) },
    (data) => {
      const parsed = z.object({ cleanedBody: z.string() }).parse(data);
      return parsed.cleanedBody;
    },
  );
}

export async function getQuiz(id: string) {
  return request(
    `/api/notes/${id}/quiz`,
    { method: 'POST' },
    (data) => {
      const parsed = z
        .object({
          questions: z.array(
            z.object({ question: z.string(), answer: z.string() }),
          ),
        })
        .parse(data);
      return parsed.questions;
    },
  );
}

export async function getSharedNote(token: string) {
  return request(
    `/api/shared/${token}`,
    { method: 'GET' },
    (data) => {
      const parsed = z
        .object({
          note: z.object({
            title: z.string(),
            subject: z.string(),
            body: z.string(),
            createdAt: z.string(),
            updatedAt: z.string(),
          }),
        })
        .parse(data);
      return parsed.note;
    },
  );
}

export async function createShareLink(id: string) {
  return request(
    `/api/notes/${id}/share`,
    { method: 'POST' },
    (data) => {
      const parsed = z
        .object({ shareToken: z.string(), sharePath: z.string() })
        .parse(data);
      return parsed;
    },
  );
}

export async function deleteShareLink(id: string) {
  return request(
    `/api/notes/${id}/share`,
    { method: 'DELETE' },
    () => undefined,
  );
}

export async function getSpeakAudioUrl(
  id: string,
  lang?: string,
): Promise<string | null> {
  let res: Response;
  try {
    res = await fetch(`/api/notes/${id}/speak`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(lang ? { lang } : {}),
    });
  } catch {
    return null;
  }
  if (res.status === 204 || !res.ok) {
    return null;
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}
