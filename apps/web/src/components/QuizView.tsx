'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import type { Note } from '@voicenotes/shared';
import { ApiError, getNote, getQuiz } from '@/lib/api';
import styles from './QuizView.module.css';

interface QuizQuestion {
  question: string;
  answer: string;
}

interface QuizViewProps {
  noteId: string;
}

export function QuizView({ noteId }: QuizViewProps) {
  const [note, setNote] = useState<Note | null>(null);
  const [questions, setQuestions] = useState<QuizQuestion[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [index, setIndex] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);

  const loadQuestions = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const fetchedNote = await getNote(noteId);
      setNote(fetchedNote);
      const fetched = await getQuiz(noteId);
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
  }, [noteId]);

  useEffect(() => {
    void loadQuestions();
  }, [loadQuestions]);

  const current = questions ? questions[index] : undefined;
  const isLast = questions ? index === questions.length - 1 : false;

  return (
    <div className={styles.page}>
      <Link href={`/notes/${noteId}`} className={styles.backLink}>
        ← Back to note
      </Link>

      <main className={styles.content}>
        <span className="pill">{note?.subject || 'General'}</span>
        <h1 className={styles.heading}>
          Quiz: {note?.title || 'Loading…'}
        </h1>
        {questions && questions.length > 0 ? (
          <p className={styles.progress}>
            Question {index + 1} of {questions.length} · Based only on this note
          </p>
        ) : null}

        {loading ? <p className={styles.progress}>Loading quiz…</p> : null}
        {error ? (
          <p className={styles.progress} role="alert" style={{ color: 'var(--vermilion)' }}>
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

      <footer className={styles.footer}>
        {!loading && !error && questions && current ? (
          !showAnswer ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setShowAnswer(true)}
            >
              Show answer
            </button>
          ) : !isLast ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setIndex((prev) => prev + 1);
                setShowAnswer(false);
              }}
            >
              Next question
            </button>
          ) : (
            <Link href={`/notes/${noteId}`} className="btn btn-primary">
              Done reviewing
            </Link>
          )
        ) : null}
      </footer>
    </div>
  );
}
