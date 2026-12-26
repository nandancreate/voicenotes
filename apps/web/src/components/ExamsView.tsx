'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import type { Exam, Subject } from '@voicenotes/shared';
import { getExams, getSubjects, createExam, deleteExam } from '@/lib/api';
import styles from './ExamsView.module.css';
import type { Exam, Subject } from '@voicenotes/shared';

const NEW_SUBJECT_OPTION = '__new__';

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
  if (count === 1) return '1 note to review';
  return `${count} notes to review`;
}

function getColorClass(color: string | undefined): string {
  if (color === 'coral') return styles.cardCoral ?? '';
  if (color === 'blue') return styles.cardBlue ?? '';
  return styles.cardLime ?? '';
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

  useEffect(() => {
    let cancelled = false;
    if (initialEmpty) return;
    Promise.all([getSubjects(), getExams()])
      .then(([fetchedSubjects, fetchedExams]) => {
        if (cancelled) return;
        setSubjects(fetchedSubjects);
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

  function handleAddExam(e: FormEvent) {
    e.preventDefault();
    const resolvedSubject =
      selectedSubject === NEW_SUBJECT_OPTION
        ? customSubject.trim()
        : selectedSubject;
    if (!resolvedSubject || !date) return;
    if (selectedSubject === NEW_SUBJECT_OPTION) {
      // Create the new subject first, then the exam.
      createSubject({ name: resolvedSubject })
        .then((subject) =>
          createExam({ subjectId: subject.id, date }),
        )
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

  const subjectById = useMemo(
    () => new Map(subjects.map((subject) => [subject.id, subject])),
    [subjects],
  );

  if (loading) {
    return (
      <div className={styles.page}>
        <header className={styles.topBar}>
          <Link href="/" className={styles.backButton}>
            This week
          </Link>
        </header>
        <main className={styles.content}>
          <p className={styles.streakReminder}>Loading exams…</p>
        </main>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <header className={styles.topBar}>
        <Link href="/" className={styles.backButton}>
          This week
        </Link>
      </header>

      <main className={styles.content}>
        <h1 className={styles.heading}>Exams</h1>

        {exams.length === 0 ? (
          <p className={styles.streakReminder}>
            No exams yet. Add a date and we&apos;ll remind you to revise.
          </p>
        ) : (
          <div className={styles.examList}>
            {exams.map((exam) => (
              <article
                key={exam.id}
                className={`${styles.examCard} ${getColorClass(exam.color)}`}
              >
                <h2 className={styles.examSubject}>{exam.subject}</h2>
                <p className={styles.examMeta}>
                  {formatExamDate(exam.date)}, {formatNoteCount(exam.noteCount ?? 0)}
                </p>
                <button
                  type="button"
                  className={styles.deleteExamButton}
                  onClick={() => handleDelete(exam.id)}
                >
                  Delete
                </button>
              </article>
            ))}
          </div>
        )}

        {formError && (
          <p className={styles.errorText} role="alert">
            {formError}
          </p>
        )}

        {isAdding && (
          <form className={styles.addForm} onSubmit={handleAddExam}>
            <div className={styles.field}>
              <label htmlFor="exam-subject-select" className={styles.fieldLabel}>
                Subject
              </label>
              <select
                id="exam-subject-select"
                className={styles.input}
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
                  className={styles.input}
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
                className={styles.input}
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
              />
            </div>

            <div className={styles.formActions}>
              <button type="submit" className={styles.primaryButton}>
                Save exam
              </button>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setIsAdding(false)}
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </main>

      {!isAdding && (
        <footer className={styles.footer}>
          <button
            type="button"
            className={styles.primaryButton}
            onClick={() => setIsAdding(true)}
          >
            Add exam
          </button>
        </footer>
      )}
    </div>
  );
}
