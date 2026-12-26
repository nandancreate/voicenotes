'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { Note, Subject, SubjectColor } from '@voicenotes/shared';
import { SUBJECT_COLOR_MAP } from '@/data/sampleData';
import { ApiError, createNote, getNotes, getSubjects } from '@/lib/api';
import styles from './HomeWeekView.module.css';

const DAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

function isoDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function dateFromIsoDay(iso: string): Date {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1);
}

interface WeekColumn {
  isoDate: string;
  dateNumber: number;
  dayName: string;
  isToday: boolean;
}

function buildWeekColumns(notes: Note[]): WeekColumn[] {
  const today = new Date();
  const todayIso = isoDay(today);
  const monday = new Date(today);
  monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));

  const columns = new Map<string, WeekColumn>();
  for (let i = 0; i < 5; i += 1) {
    const date = new Date(monday);
    date.setDate(monday.getDate() + i);
    const iso = isoDay(date);
    columns.set(iso, {
      isoDate: iso,
      dateNumber: date.getDate(),
      dayName: DAY_NAMES[date.getDay()] ?? '',
      isToday: iso === todayIso,
    });
  }
  // Any other day that has notes (weekends, older notes) gets a column too.
  for (const note of notes) {
    const iso = note.createdAt.slice(0, 10);
    if (!columns.has(iso)) {
      const date = dateFromIsoDay(iso);
      columns.set(iso, {
        isoDate: iso,
        dateNumber: date.getDate(),
        dayName: DAY_NAMES[date.getDay()] ?? '',
        isToday: iso === todayIso,
      });
    }
  }
  return [...columns.values()].sort((a, b) =>
    a.isoDate.localeCompare(b.isoDate),
  );
}

function getSubjectColorClass(
  subjectId: string | null,
  subjectsById: Map<string, Subject>,
  subjectName: string,
): string {
  const color: SubjectColor =
    (subjectId ? subjectsById.get(subjectId)?.color : undefined) ??
    SUBJECT_COLOR_MAP[subjectName] ??
    'blue';
  if (color === 'coral') return styles.cardCoral ?? '';
  if (color === 'lime') return styles.cardLime ?? '';
  return styles.cardBlue ?? '';
}

interface HomeWeekViewProps {
  initialEmpty?: boolean;
}

export function HomeWeekView({ initialEmpty = false }: HomeWeekViewProps) {
  const router = useRouter();
  const [notes, setNotes] = useState<Note[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [loading, setLoading] = useState(!initialEmpty);
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [query, setQuery] = useState('');
  const [selectedSubjectId, setSelectedSubjectId] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');

  const subjectsById = useMemo(
    () => new Map(subjects.map((subject) => [subject.id, subject])),
    [subjects],
  );

  const handleError = useCallback(
    (err: unknown) => {
      if (err instanceof ApiError && err.status === 401) {
        router.replace('/login');
        return;
      }
      setLoadError(
        err instanceof ApiError
          ? err.message
          : 'Your notes could not be loaded.',
      );
    },
    [router],
  );

  useEffect(() => {
    if (initialEmpty) return;
    let cancelled = false;
    setLoading(true);
    setLoadError('');
    Promise.all([getNotes(), getSubjects()])
      .then(([fetchedNotes, fetchedSubjects]) => {
        if (cancelled) return;
        setNotes(fetchedNotes);
        setSubjects(fetchedSubjects);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setLoading(false);
        handleError(err);
      });
    return () => {
      cancelled = true;
    };
  }, [initialEmpty, reloadKey, handleError]);

  const filteredNotes = useMemo(() => {
    if (initialEmpty) return [];
    const normalized = query.trim().toLowerCase();
    return notes.filter((note) => {
      const matchesSubject =
        selectedSubjectId === '' || note.subjectId === selectedSubjectId;
      if (!matchesSubject) return false;
      if (!normalized) return true;
      return (
        note.title.toLowerCase().includes(normalized) ||
        note.subject.toLowerCase().includes(normalized) ||
        note.body.toLowerCase().includes(normalized)
      );
    });
  }, [initialEmpty, notes, query, selectedSubjectId]);

  const weekColumns = useMemo(
    () => buildWeekColumns(filteredNotes),
    [filteredNotes],
  );

  const notesByDay = useMemo(() => {
    const map = new Map<string, Note[]>();
    for (const note of filteredNotes) {
      const dayKey = note.createdAt.slice(0, 10);
      const list = map.get(dayKey) ?? [];
      list.push(note);
      map.set(dayKey, list);
    }
    return map;
  }, [filteredNotes]);

  async function handleNewNote() {
    if (creating) return;
    setCreating(true);
    setCreateError('');
    try {
      const note = await createNote({ title: 'Untitled note', body: '' });
      router.push(`/notes/${note.id}`);
    } catch (err: unknown) {
      setCreating(false);
      if (err instanceof ApiError && err.status === 401) {
        router.replace('/login');
        return;
      }
      setCreateError(
        err instanceof ApiError
          ? err.message
          : 'A new note could not be created.',
      );
    }
  }

  const hasActiveFilter = query.trim() !== '' || selectedSubjectId !== '';

  return (
    <div className={styles.page}>
      <header className={styles.topBar}>
        <Link href="/" className={styles.brand}>
          VoiceNotes
        </Link>

        <nav className={styles.topNav} aria-label="Main navigation">
          <Link href="/exams" className={styles.navLink}>
            Exams
          </Link>
          <div className={styles.searchWrap}>
            <label htmlFor="home-subject-filter">Subject</label>
            <select
              id="home-subject-filter"
              className={styles.subjectSelect}
              value={selectedSubjectId}
              onChange={(e) => setSelectedSubjectId(e.target.value)}
            >
              <option value="">All subjects</option>
              {subjects.map((subject) => (
                <option key={subject.id} value={subject.id}>
                  {subject.name}
                </option>
              ))}
            </select>
          </div>
          <div className={styles.searchWrap}>
            <label htmlFor="home-search-notes" className={styles.srOnly}>
              Search notes
            </label>
            <input
              id="home-search-notes"
              type="search"
              className={styles.searchInput}
              placeholder="Search notes"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </nav>
      </header>

      <section className={styles.hero} aria-label="This week">
        <h1 className={styles.headline}>Your week</h1>

        <div className={styles.heroMeta}>
          <p className={styles.streakText}>
            {initialEmpty || (!loading && notes.length === 0)
              ? 'Record your first note to start a streak.'
              : `${notes.length} saved note${notes.length === 1 ? '' : 's'}. Tap a note to keep editing.`}
          </p>
        </div>
      </section>

      {loading ? (
        <p className={styles.emptyState}>Loading your notes…</p>
      ) : loadError ? (
        <div className={styles.emptyState}>
          <p role="alert">{loadError}</p>
          <button
            type="button"
            className={styles.retryButton}
            onClick={() => setReloadKey((key) => key + 1)}
          >
            Try again
          </button>
        </div>
      ) : filteredNotes.length === 0 ? (
        <p className={styles.emptyState}>
          {hasActiveFilter
            ? 'No notes match your search.'
            : 'No notes yet. Tap the red button below to record your first lecture note.'}
        </p>
      ) : (
        <main className={styles.weekGrid} aria-label="This week notes">
          {weekColumns.map((day) => {
            const dayNotes = notesByDay.get(day.isoDate) ?? [];
            return (
              <section
                key={day.isoDate}
                className={
                  day.isToday ? styles.dayColumnToday : styles.dayColumn
                }
                aria-label={`${day.dayName} ${day.dateNumber}`}
              >
                <div className={styles.dayNumber}>{day.dateNumber}</div>
                <div className={styles.dayLabel}>{day.dayName}</div>

                <div className={styles.cardsStack}>
                  {dayNotes.map((note) => (
                    <Link
                      key={note.id}
                      href={`/notes/${note.id}`}
                      className={`${styles.noteCard} ${getSubjectColorClass(note.subjectId, subjectsById, note.subject)} ${styles.noteCardMedium ?? ''}`}
                    >
                      <span className={styles.noteTitle}>{note.title}</span>
                      <span className={styles.noteSubject}>
                        {note.subject || 'No subject'}
                      </span>
                    </Link>
                  ))}
                </div>
              </section>
            );
          })}
        </main>
      )}

      {createError && (
        <p className={styles.errorText} role="alert">
          {createError}
        </p>
      )}

      <footer className={styles.recordBar}>
        <button
          type="button"
          className={styles.recordButton}
          aria-label="New note"
          onClick={handleNewNote}
          disabled={creating}
        />
        <div className={styles.recordCopy}>
          <span className={styles.recordTitle}>
            {creating ? 'Creating note…' : 'New note'}
          </span>
          <span className={styles.recordSubtitle}>
            Speak and it types for you
          </span>
        </div>
      </footer>
    </div>
  );
}
