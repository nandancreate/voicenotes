'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { Exam, Note, Streak } from '@voicenotes/shared';
import {
  ApiError,
  createNote,
  getActivityDays,
  getCurrentUser,
  getExams,
  getNotes,
  getStreak,
  logout,
} from '@/lib/api';
import { MicButton3D } from './MicButton3D';
import { ThemeToggle } from './ThemeToggle';
import styles from './HomeWeekView.module.css';

const WEEK_DAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

function isoDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function formatHeaderDate(date: Date): string {
  return date.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });
}

function daysUntil(isoDate: string): number {
  const target = new Date(`${isoDate.slice(0, 10)}T00:00:00`);
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - todayStart.getTime()) / 86_400_000);
}

function formatDurationEstimate(body: string): string {
  const words = body.trim() ? body.trim().split(/\s+/).length : 0;
  const mins = Math.max(1, Math.round(words / 110));
  return `${mins}m`;
}

function initialsFromEmail(email: string): string {
  const local = email.split('@')[0]?.trim() ?? '';
  if (!local) return 'VN';
  const parts = local.split(/[._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
  }
  return local.slice(0, 2).toUpperCase();
}

interface HomeWeekViewProps {
  initialEmpty?: boolean;
}

export function HomeWeekView({ initialEmpty = false }: HomeWeekViewProps) {
  const router = useRouter();
  const searchRef = useRef<HTMLInputElement | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [exams, setExams] = useState<Exam[]>([]);
  const [streak, setStreak] = useState<Streak>({
    current: 0,
    best: 0,
    activeToday: false,
  });
  const [activityDays, setActivityDays] = useState<string[]>([]);
  const [userEmail, setUserEmail] = useState('');
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [loading, setLoading] = useState(!initialEmpty);
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchRef.current?.focus();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (initialEmpty) return;
    let cancelled = false;
    setLoading(true);
    setLoadError('');
    const today = isoDay(new Date());
    Promise.all([
      getNotes(),
      getExams().catch(() => [] as Exam[]),
      getCurrentUser().catch(() => null),
      getStreak(today).catch(() => null),
      getActivityDays().catch(() => [] as string[]),
    ])
      .then(
        ([
          fetchedNotes,
          fetchedExams,
          currentUser,
          fetchedStreak,
          fetchedActivityDays,
        ]) => {
          if (cancelled) return;
          setNotes(fetchedNotes);
          setExams(fetchedExams);
          if (currentUser) setUserEmail(currentUser.email);
          if (fetchedStreak) setStreak(fetchedStreak);
          setActivityDays(fetchedActivityDays);
          setLoading(false);
        },
      )
      .catch((err: unknown) => {
        if (cancelled) return;
        setLoading(false);
        setLoadError(
          err instanceof ApiError && err.status === 401
            ? 'Authentication required. Please log in.'
            : 'Your notes could not be loaded.',
        );
      });
    return () => {
      cancelled = true;
    };
  }, [initialEmpty, reloadKey]);

  const filteredNotes = useMemo(() => {
    if (initialEmpty) return [];
    const normalized = query.trim().toLowerCase();
    return notes.filter((note) => {
      if (!normalized) return true;
      return (
        note.title.toLowerCase().includes(normalized) ||
        note.body.toLowerCase().includes(normalized) ||
        (note.subject ?? '').toLowerCase().includes(normalized)
      );
    });
  }, [initialEmpty, notes, query]);

  const weekActivity = useMemo(() => {
    const today = new Date();
    const todayIso = isoDay(today);
    const monday = new Date(today);
    monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
    const activeDates = new Set<string>(activityDays);
    for (const note of notes) {
      const created = new Date(note.createdAt);
      if (!Number.isNaN(created.getTime())) {
        activeDates.add(isoDay(created));
      }
    }

    return WEEK_DAY_LETTERS.map((letter, idx) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + idx);
      const iso = isoDay(d);
      return {
        iso,
        letter,
        isToday: iso === todayIso,
        completed: activeDates.has(iso),
      };
    });
  }, [activityDays, notes]);

  const streakCount = streak.current;

  const upcomingExams = useMemo(() => {
    return [...exams]
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, 3);
  }, [exams]);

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

  const hasActiveFilter = query.trim() !== '';
  const todayLabel = useMemo(() => formatHeaderDate(new Date()), []);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerLeft}>
          <span className={styles.dateLabel}>{todayLabel}</span>
          <h1 className={styles.greeting}>Your week</h1>
        </div>

        <div className={styles.headerRight}>
          <nav className={styles.desktopNav} aria-label="Main navigation">
            <Link href="/exams" className="btn btn-outline">
              Exams
            </Link>
            <MicButton3D
              label="Record a note"
              size="md"
              disabled={creating}
              onClick={() => {
                void handleNewNote();
              }}
            />
          </nav>
          <ThemeToggle />
          <div className={styles.avatarWrap}>
            <button
              type="button"
              className={styles.avatar}
              aria-label={
                userEmail ? `Account: ${userEmail}` : 'Account menu'
              }
              aria-expanded={accountMenuOpen}
              onClick={() => setAccountMenuOpen((prev) => !prev)}
            >
              {userEmail ? initialsFromEmail(userEmail) : 'VN'}
            </button>
            {accountMenuOpen && (
              <div className={styles.accountMenu} role="dialog" aria-label="Account">
                <span className={styles.accountEmail}>
                  {userEmail || 'Signed in'}
                </span>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => {
                    void logout().finally(() => {
                      router.push('/login');
                      router.refresh();
                    });
                  }}
                >
                  Sign out
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <div className={styles.searchRow}>
        <div className={styles.searchWrap}>
          <label htmlFor="home-search-notes" className="sr-only">
            Search notes
          </label>
          <input
            ref={searchRef}
            id="home-search-notes"
            type="search"
            className={`input ${styles.searchInput}`}
            placeholder="Search notes"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <span className={styles.shortcutHint} aria-hidden="true">
            ⌘K
          </span>
        </div>
      </div>

      {/* Streak Module */}
      <section className={styles.streakCard} aria-label="Study streak">
        <div className={styles.streakTop}>
          <span className={styles.streakCount}>
            {streakCount} day study streak
          </span>
          <span className={`pill ${streakCount > 0 ? 'pill-sage' : ''}`}>
            {streakCount > 0 ? 'On track' : 'Start today'}
          </span>
        </div>

        <div className={styles.streakGrid}>
          {weekActivity.map((day) => (
            <div key={day.iso} className={styles.streakDay}>
              <span className={styles.streakDayLetter}>{day.letter}</span>
              <span
                className={`${styles.streakCell} ${
                  day.completed
                    ? styles.streakCellCompleted
                    : day.isToday
                      ? styles.streakCellToday
                      : ''
                }`}
                aria-label={`${day.iso}: ${day.completed ? 'completed' : 'not yet'}`}
              >
                {day.completed ? '✓' : ''}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Upcoming Exams */}
      {upcomingExams.length > 0 && (
        <section className={styles.section} aria-label="Upcoming exams">
          <div className={styles.sectionHeader}>
            <h2 className="micro-label">Upcoming exams</h2>
            <Link href="/exams" className={styles.sectionLink}>
              Manage
            </Link>
          </div>
          <div className={styles.examsStack}>
            {upcomingExams.map((exam, idx) => {
              const delta = daysUntil(exam.date);
              const dLabel = delta >= 0 ? `D-${delta}` : 'Past';
              return (
                <article key={exam.id} className={styles.examCard}>
                  <div className={styles.examInfo}>
                    <span className={styles.examCourse}>{exam.subject}</span>
                    <span className={styles.examTitle}>
                      {exam.noteCount === 1
                        ? '1 note to review'
                        : `${exam.noteCount ?? 0} notes to review`}
                    </span>
                  </div>
                  <span
                    className={`pill ${idx === 0 && delta >= 0 ? 'pill-vermilion' : ''}`}
                  >
                    {dLabel}
                  </span>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Recent Notes */}
      <section className={styles.section} aria-label="Recent notes">
        <div className={styles.sectionHeader}>
          <h2 className="micro-label">Recent notes</h2>
          {notes.length > 0 && (
            <span className="micro-label">{notes.length} total</span>
          )}
        </div>

        {loading ? (
          <div className={styles.stateCard}>
            <p className={styles.stateText}>Loading your notes…</p>
          </div>
        ) : loadError ? (
          <div className={styles.stateCard}>
            <p role="alert" className={styles.errorText}>
              {loadError}
            </p>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => setReloadKey((key) => key + 1)}
            >
              Try again
            </button>
          </div>
        ) : filteredNotes.length === 0 ? (
          <div className={styles.stateCard}>
            <p className={styles.stateText}>
              {hasActiveFilter
                ? 'No notes match your search.'
                : 'No notes yet. Tap Record to capture your first lecture.'}
            </p>
          </div>
        ) : (
          <div className={styles.notesContainer}>
            {filteredNotes.map((note) => (
              <Link
                key={note.id}
                href={`/notes/${note.id}`}
                className={styles.noteRow}
              >
                <div className={styles.noteMain}>
                  <span className={styles.noteTitle}>{note.title}</span>
                  <span className={styles.noteSummary}>
                    {note.body.trim() || 'Empty note — tap to start speaking'}
                  </span>
                </div>
                <div className={styles.noteMeta}>
                  <span className="pill">{note.subject || 'General'}</span>
                  <span className={styles.noteDuration}>
                    {formatDurationEstimate(note.body)}{' '}
                    <span className={styles.noteArrow} aria-hidden="true">
                      ↗
                    </span>
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}

        {createError && (
          <p role="alert" className={styles.errorText}>
            {createError}
          </p>
        )}
      </section>

      {/* Mobile 3-item Bottom Nav */}
      <nav className={styles.bottomNav} aria-label="Mobile navigation">
        <Link
          href="/"
          className={`${styles.bottomNavItem} ${styles.bottomNavItemActive}`}
        >
          Home
        </Link>
        <MicButton3D
          label="Record a note"
          size="md"
          disabled={creating}
          onClick={() => {
            void handleNewNote();
          }}
        />
        <Link href="/exams" className={styles.bottomNavItem}>
          Exams
        </Link>
      </nav>
    </div>
  );
}
