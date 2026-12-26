'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import type { Note, SubjectColor } from '@voicenotes/shared';
import { SUBJECT_COLOR_MAP } from '@/data/sampleData';
import { ApiError, getQuiz } from '@/lib/api';
import styles from './QuizView.module.css';

interface QuizQuestion {
  question: string;
  answer: string;
}

interface QuizViewProps {
  note: Note;
}

function getBadgeClass(subject: string): string {
  const color: SubjectColor =
    (SUBJECT_COLOR_MAP as Record<string, SubjectColor>)[subject] ?? 'blue';
  if (color === 'blue') return styles.badgeBlue ?? '';
  if (color === 'lime') return styles.badgeLime ?? '';
  return '';
}

export function QuizView({ note }: QuizViewProps) {
  const [questions, setQuestions] = useState<QuizQuestion[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [index, setIndex] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);

  const loadQuestions = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const fetched = await getQuiz(note.id);
      setQuestions(fetched);
      setIndex(0);
      setShowAnswer(false);
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 401) {
        window.location.assign('/login');
        return;
      }
      setError(
        err instanceof ApiError
          ? err.message
          : 'Could not load the quiz. The note may be too short.',
      );
    } finally {
      setLoading(false);
    }
  }, [note.id]);

  useEffect(() => {
    void loadQuestions();
  }, [loadQuestions]);

  const current = questions ? questions[index] : undefined;
  const isLast = questions ? index === questions.length - 1 : false;

  return (
    <div className={styles.page}>
      <header className={styles.topBar}>
        <Link href={`/notes/${note.id}`} className={styles.backButton}>
          Back to note
        </Link>
      </header>

      <main className={styles.content}>
        <span className={`${styles.badge} ${getBadgeClass(note.subject)}`}>
          {note.subject}
        </span>
        <h1 className={styles.heading}>Quiz: {note.title}</h1>
        {questions && questions.length > 0 ? (
          <p className={styles.progress}>
            Question {index + 1} of {questions.length} — based only on
            this note
          </p>
        ) : null}

        {loading ? (
          <p className={styles.progress}>Loading quiz…</p>
        ) : null}
        {error ? (
          <p className={styles.progress} role="alert">
            {error}
          </p>
        ) : null}

        {!loading && questions && current && (
          <section className={styles.questionCard}>
            <h2 className={styles.questionText}>{current.question}</h2>
            {showAnswer && (
              <div className={styles.answerBox}>{current.answer}</div>
            )}
          </section>
        )}
      </main>

      <footer className={styles.actions}>
        {!loading && !error && questions && current ? (
          !showAnswer ? (
            <button
              type="button"
              className={styles.primaryButton}
              onClick={() => setShowAnswer(true)}
            >
              Show answer
            </button>
          ) : !isLast ? (
            <button
              type="button"
              className={styles.primaryButton}
              onClick={() => {
                setIndex((prev) => prev + 1);
                setShowAnswer(false);
              }}
            >
              Next question
            </button>
          ) : (
            <Link href={`/notes/${note.id}`} className={styles.primaryButton}>
              Done reviewing
            </Link>
          )
        ) : null}
      </footer>
    </div>
  );
}
