'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import type { Exam, Subject } from '@voicenotes/shared';
import {
  createExam,
  createSubject,
  deleteExam,
  getExams,
  getSubjects,
} from '@/lib/api';
import styles from './ExamsView.module.css';

const NEW_SUBJECT_OPTION = '__new__';

const REMINDER_KEYS = [
  { key: '7d', label: '7 days before' },
  { key: '3d', label: '3 days before' },
  { key: '1d', label: '1 day before' },
  { key: 'morning', label: 'Exam morning' },
] as const;

type ReminderKey = (typeof REMINDER_KEYS)[number]['key'];

function formatExamDate(isoDate: string): string {
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
  });
}

function formatNoteCount(count: number): string {
  if (count === 0) return 'No notes yet';
  if (count === 1) return '1 linked note';
  return `${count} linked notes`;
}

function daysUntil(isoDate: string): number {
  const target = new Date(`${isoDate.slice(0, 10)}T00:00:00`);
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - todayStart.getTime()) / 86_400_000);
}

interface ExamsViewProps {
  initialEmpty?: boolean;
}

export function ExamsView({ initialEmpty = false }: ExamsViewProps) {
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [exams, setExams] = useState<Exam[]>([]);
  const [loading, setLoading] = useState(!initialEmpty);
  const [isAdding, setIsAdding] = useState(false);
  const [selectedSubject, setSelectedSubject] = useState<string>(NEW_SUBJECT_OPTION);
  const [customSubject, setCustomSubject] = useState('');
  const [date, setDate] = useState('');
  const [formError, setFormError] = useState('');
  const [reminders, setReminders] = useState<
    Record<string, Record<ReminderKey, boolean>>
  >({});

  useEffect(() => {
    let cancelled = false;
    if (initialEmpty) return;
    Promise.all([getSubjects(), getExams()])
      .then(([fetchedSubjects, fetchedExams]) => {
        if (cancelled) return;
        setSubjects(fetchedSubjects);
        if (fetchedSubjects[0]) {
          setSelectedSubject(fetchedSubjects[0].id);
        }
        setExams(fetchedExams);
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [initialEmpty]);

  const sortedExams = useMemo(
    () => [...exams].sort((a, b) => a.date.localeCompare(b.date)),
    [exams],
  );

  function toggleReminder(examId: string, key: ReminderKey) {
    setReminders((prev) => {
      const current = prev[examId] ?? {
        '7d': true,
        '3d': true,
        '1d': true,
        morning: false,
      };
      return {
        ...prev,
        [examId]: {
          ...current,
          [key]: !current[key],
        },
      };
    });
  }

  function handleAddExam(e: FormEvent) {
    e.preventDefault();
    setFormError('');
    const resolvedSubject =
      selectedSubject === NEW_SUBJECT_OPTION
        ? customSubject.trim()
        : selectedSubject;
    if (!resolvedSubject || !date) return;

    if (selectedSubject === NEW_SUBJECT_OPTION) {
      createSubject({ name: resolvedSubject })
        .then((subject) => {
          setSubjects((prev) => [...prev, subject]);
          return createExam({ subjectId: subject.id, date });
        })
        .then((exam) => {
          setExams((prev) => [...prev, exam]);
          setCustomSubject('');
          setDate('');
          setIsAdding(false);
        })
        .catch(() => setFormError('That exam could not be created.'));
      return;
    }

    createExam({ subjectId: selectedSubject, date })
      .then((exam) => {
        setExams((prev) => [...prev, exam]);
        setCustomSubject('');
        setDate('');
        setIsAdding(false);
      })
      .catch(() => {
        setFormError('That exam could not be created.');
      });
  }

  function handleDelete(id: string) {
    deleteExam(id)
      .then(() => setExams((prev) => prev.filter((exam) => exam.id !== id)))
      .catch(() => setFormError('That exam could not be deleted.'));
  }

  return (
    <div className={styles.page}>
      <Link href="/" className={styles.backLink}>
        ← This week
      </Link>

      <header className={styles.header}>
        <div className={styles.headerLeft}>
          <span className="micro-label">Schedule</span>
          <h1 className={styles.heading}>Exam Reminders</h1>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => setIsAdding((prev) => !prev)}
        >
          {isAdding ? 'Close' : '+ Exam'}
        </button>
      </header>

      {isAdding && (
        <form className={styles.addForm} onSubmit={handleAddExam}>
          <div className={styles.field}>
            <label htmlFor="exam-subject-select" className={styles.fieldLabel}>
              Subject
            </label>
            <select
              id="exam-subject-select"
              className="input"
              value={selectedSubject}
              onChange={(e) => setSelectedSubject(e.target.value)}
            >
              {subjects.map((sub) => (
                <option key={sub.id} value={sub.id}>
                  {sub.name}
                </option>
              ))}
              <option value={NEW_SUBJECT_OPTION}>+ New subject</option>
            </select>
          </div>

          {selectedSubject === NEW_SUBJECT_OPTION && (
            <div className={styles.field}>
              <label htmlFor="exam-subject-custom" className={styles.fieldLabel}>
                New subject name
              </label>
              <input
                id="exam-subject-custom"
                type="text"
                className="input"
                placeholder="e.g. Algorithms"
                value={customSubject}
                onChange={(e) => setCustomSubject(e.target.value)}
                required
              />
            </div>
          )}

          <div className={styles.field}>
            <label htmlFor="exam-date" className={styles.fieldLabel}>
              Exam date
            </label>
            <input
              id="exam-date"
              type="date"
              className="input"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </div>

          <div className={styles.formActions}>
            <button type="submit" className="btn btn-primary">
              Save exam
            </button>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => setIsAdding(false)}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {formError && (
        <p className={styles.errorText} role="alert">
          {formError}
        </p>
      )}

      {loading ? (
        <div className={styles.stateCard}>Loading exams…</div>
      ) : sortedExams.length === 0 ? (
        <div className={styles.stateCard}>
          No exams yet. Add a date and we&apos;ll remind you to revise.
        </div>
      ) : (
        <div className={styles.examList}>
          {sortedExams.map((exam, idx) => {
            const delta = daysUntil(exam.date);
            const dBadge = delta >= 0 ? `D-${delta}` : 'Past';
            const state = reminders[exam.id] ?? {
              '7d': true,
              '3d': true,
              '1d': true,
              morning: false,
            };

            return (
              <article key={exam.id} className={styles.examCard}>
                <div className={styles.examTop}>
                  <div>
                    <h2 className={styles.examTitle}>{exam.subject}</h2>
                    <p className={styles.examMeta}>
                      {formatExamDate(exam.date)} ·{' '}
                      {formatNoteCount(exam.noteCount ?? 0)}
                    </p>
                  </div>
                  <div className={styles.examBadges}>
                    <span
                      className={`pill ${idx === 0 && delta >= 0 ? 'pill-vermilion' : ''}`}
                    >
                      {dBadge}
                    </span>
                  </div>
                </div>

                <div className={styles.togglesGrid}>
                  {REMINDER_KEYS.map(({ key, label }) => {
                    const active = state[key];
                    return (
                      <button
                        key={key}
                        type="button"
                        role="switch"
                        aria-checked={active}
                        className={styles.toggleRow}
                        onClick={() => toggleReminder(exam.id, key)}
                      >
                        <span className={styles.toggleLabel}>{label}</span>
                        <span
                          className={`${styles.toggleTrack} ${
                            active ? styles.toggleTrackOn : ''
                          }`}
                        >
                          <span className={styles.toggleThumb} />
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className={styles.examFooter}>
                  <button
                    type="button"
                    className={styles.deleteBtn}
                    onClick={() => handleDelete(exam.id)}
                  >
                    Remove exam
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
