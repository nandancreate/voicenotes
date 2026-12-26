import type { Exam, Note, Streak, SubjectColor } from '@voicenotes/shared';

export interface WeekDayColumn {
  dateNumber: number;
  dayName: string;
  isToday?: boolean;
  isoDate: string;
}

export const SUBJECT_COLOR_MAP: Record<string, SubjectColor> = {
  DBMS: 'blue',
  'Operating systems': 'coral',
  Networks: 'lime',
};

export const SAMPLE_STREAK: Streak = {
  current: 5,
  best: 12,
  activeToday: true,
};

export const SAMPLE_EXAMS: Exam[] = [
  {
    id: 'exam-dbms',
    subject: 'DBMS',
    subjectId: null,
    date: '2026-12-28',
  },
  {
    id: 'exam-os',
    subject: 'Operating systems',
    subjectId: null,
    date: '2027-01-06',
  },
];

export const SAMPLE_WEEK_DAYS: WeekDayColumn[] = [
  { dateNumber: 21, dayName: 'Monday', isoDate: '2026-12-21' },
  { dateNumber: 22, dayName: 'Tuesday', isoDate: '2026-12-22' },
  { dateNumber: 23, dayName: 'Wednesday', isoDate: '2026-12-23' },
  { dateNumber: 24, dayName: 'Thursday', isoDate: '2026-12-24' },
  { dateNumber: 25, dayName: 'Friday, today', isToday: true, isoDate: '2026-12-25' },
];

export const SAMPLE_NOTES: (Note & { sizeHint?: 'compact' | 'medium' | 'tall' })[] = [
  {
    id: 'note-transactions',
    title: 'Transactions',
    subject: 'DBMS',
    subjectId: null,
    body: 'ACID properties: Atomicity, Consistency, Isolation, Durability.',
    createdAt: '2026-12-21T09:30:00.000Z',
    updatedAt: '2026-12-21T10:00:00.000Z',
    sizeHint: 'compact',
  },
  {
    id: 'note-cpu-scheduling',
    title: 'CPU scheduling',
    subject: 'Operating systems',
    subjectId: null,
    body: 'Round robin uses a fixed time quantum to share CPU fairly.',
    createdAt: '2026-12-21T14:00:00.000Z',
    updatedAt: '2026-12-21T14:30:00.000Z',
    sizeHint: 'medium',
  },
  {
    id: 'note-deadlocks',
    title: 'Deadlocks',
    subject: 'Operating systems',
    subjectId: null,
    body: 'Four Coffman conditions: mutual exclusion, hold and wait, no preemption, circular wait.',
    createdAt: '2026-12-22T11:00:00.000Z',
    updatedAt: '2026-12-22T11:30:00.000Z',
    sizeHint: 'tall',
  },
  {
    id: 'note-tcp-handshake',
    title: 'TCP handshake',
    subject: 'Networks',
    subjectId: null,
    body: 'Three-way handshake: SYN, SYN-ACK, ACK.',
    createdAt: '2026-12-23T09:00:00.000Z',
    updatedAt: '2026-12-23T09:20:00.000Z',
    sizeHint: 'medium',
  },
  {
    id: 'note-indexing',
    title: 'Indexing',
    subject: 'DBMS',
    subjectId: null,
    body: 'B+ trees keep all records in leaf nodes linked sequentially.',
    createdAt: '2026-12-23T15:00:00.000Z',
    updatedAt: '2026-12-23T15:30:00.000Z',
    sizeHint: 'compact',
  },
  {
    id: 'note-normal-forms',
    title: 'Normal forms',
    subject: 'DBMS',
    subjectId: null,
    body: '1NF atomic values, 2NF no partial dependency, 3NF no transitive dependency, BCNF every determinant is a candidate key.',
    createdAt: '2026-12-24T10:30:00.000Z',
    updatedAt: '2026-12-24T11:00:00.000Z',
    sizeHint: 'tall',
  },
  {
    id: 'note-processes-threads',
    title: 'Processes and threads',
    subject: 'Operating systems',
    subjectId: null,
    body: 'A process is a program in execution, with its own memory space. It moves between new, ready, running, waiting and terminated.\n\nA thread is a lighter unit inside a process. Threads share code and data, so switching between them is cheaper.',
    createdAt: '2026-12-25T10:00:00.000Z',
    updatedAt: '2026-12-25T10:30:00.000Z',
    sizeHint: 'medium',
  },
];
