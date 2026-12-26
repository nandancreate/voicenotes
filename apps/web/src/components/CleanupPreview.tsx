'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { Note } from '@voicenotes/shared';
import { ApiError, getCleanup, getNote, updateNote } from '@/lib/api';
import styles from './CleanupPreview.module.css';

interface CleanupPreviewProps {
  noteId: string;
}

type CleanupMode = 'outline' | 'concise' | 'qa';

export function CleanupPreview({ noteId }: CleanupPreviewProps) {
  const router = useRouter();
  const [note, setNote] = useState<Note | null>(null);
  const [cleanedByMode, setCleanedByMode] = useState<
    Partial<Record<CleanupMode, string>>
  >({});
  const [loadingNote, setLoadingNote] = useState(true);
  const [loadingMode, setLoadingMode] = useState<CleanupMode | null>('outline');
  const [error, setError] = useState('');
  const [applying, setApplying] = useState(false);
  const [savedConfirmed, setSavedConfirmed] = useState(false);
  const [mode, setMode] = useState<CleanupMode>('outline');

  useEffect(() => {
    let cancelled = false;
    setLoadingNote(true);
    setLoadingMode('outline');
    setError('');
    getNote(noteId)
      .then(async (fetchedNote) => {
        if (cancelled) return;
        setNote(fetchedNote);
        setLoadingNote(false);
        try {
          const cleaned = await getCleanup(noteId, 'outline');
          if (!cancelled) {
            setCleanedByMode((prev) => ({ ...prev, outline: cleaned }));
          }
        } catch (err: unknown) {
          if (!cancelled) {
            setError(
              err instanceof ApiError
                ? err.message
                : 'Could not clean up this note right now.',
            );
          }
        } finally {
          if (!cancelled) setLoadingMode(null);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) {
          router.replace('/login');
          return;
        }
        setError(
          err instanceof ApiError ? err.message : 'Note could not be loaded.',
        );
        setLoadingNote(false);
        setLoadingMode(null);
      });
    return () => {
      cancelled = true;
    };
  }, [noteId, router]);

  async function handleSelectMode(nextMode: CleanupMode) {
    setMode(nextMode);
    setError('');
    if (cleanedByMode[nextMode] || !note) return;
    setLoadingMode(nextMode);
    try {
      const cleaned = await getCleanup(noteId, nextMode);
      setCleanedByMode((prev) => ({ ...prev, [nextMode]: cleaned }));
    } catch (err: unknown) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Could not clean up this note right now.',
      );
    } finally {
      setLoadingMode(null);
    }
  }

  const activeCleaned = cleanedByMode[mode] ?? '';
  const cleanedLines = useMemo(
    () =>
      activeCleaned
        .split(/\n+/)
        .map((line) => line.trim())
        .filter(Boolean),
    [activeCleaned],
  );

  async function handleApply() {
    if (!note || !activeCleaned || applying || savedConfirmed) return;
    setApplying(true);
    try {
      await updateNote(note.id, { body: activeCleaned });
      setApplying(false);
      setSavedConfirmed(true);
      window.setTimeout(() => {
        router.push(`/notes/${note.id}`);
      }, 450);
    } catch (err: unknown) {
      setApplying(false);
      setError(
        err instanceof ApiError
          ? err.message
          : 'Could not save the cleaned note.',
      );
    }
  }

  const noiseReductionPct = useMemo(() => {
    const rawWords = note?.body.trim()
      ? note.body.trim().split(/\s+/).length
      : 0;
    const cleanWords = activeCleaned.trim()
      ? activeCleaned.trim().split(/\s+/).length
      : 0;
    if (rawWords <= 0 || cleanWords <= 0 || cleanWords >= rawWords) return 0;
    return Math.round(((rawWords - cleanWords) / rawWords) * 100);
  }, [note?.body, activeCleaned]);

  const isBusy = loadingNote || loadingMode === mode;

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <Link href={`/notes/${noteId}`} className={styles.backLink}>
          ← Back
        </Link>
        {activeCleaned && (
          <span className="pill pill-sage">
            {noiseReductionPct > 0 ? `−${noiseReductionPct}% noise` : 'Cleaned'}
          </span>
        )}
      </header>

      <div className={styles.titleRow}>
        <h1 className={styles.heading}>Clean Up Preview</h1>
      </div>

      <div className={styles.modeWrap}>
        <div
          className={`segmented-control ${styles.modeControl}`}
          role="tablist"
          aria-label="Clean up mode"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'outline'}
            className={`segmented-button ${mode === 'outline' ? 'active' : ''}`}
            onClick={() => {
              void handleSelectMode('outline');
            }}
          >
            Outline
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'concise'}
            className={`segmented-button ${mode === 'concise' ? 'active' : ''}`}
            onClick={() => {
              void handleSelectMode('concise');
            }}
          >
            Concise
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'qa'}
            className={`segmented-button ${mode === 'qa' ? 'active' : ''}`}
            onClick={() => {
              void handleSelectMode('qa');
            }}
          >
            Study Q&amp;A
          </button>
        </div>
      </div>

      {loadingNote ? (
        <div className={styles.cleanedCard}>
          <p className={styles.rawText}>Loading note…</p>
        </div>
      ) : (
        <>
          <section className={styles.rawCard} aria-label="Original transcript">
            <span className="micro-label">Original dictation</span>
            <p className={styles.rawText}>
              {note?.body.trim() || 'This note has no text yet.'}
            </p>
          </section>

          <div className={styles.dividerRow} aria-hidden="true">
            <span className={styles.dividerLine} />
            <span className="micro-label">↓ structured note</span>
            <span className={styles.dividerLine} />
          </div>

          <section className={styles.cleanedCard} aria-label="Cleaned output">
            <div className={styles.cleanedHeader}>
              <span className="pill pill-sage">
                {mode === 'outline'
                  ? 'Outline'
                  : mode === 'concise'
                    ? 'Concise'
                    : 'Study Q&A'}
              </span>
              <span className="micro-label">Original kept until applied</span>
            </div>

            {isBusy ? (
              <p className={styles.rawText}>Cleaning up your note…</p>
            ) : error ? (
              <p
                className={styles.rawText}
                role="alert"
                style={{ color: 'var(--vermilion)' }}
              >
                {error}
              </p>
            ) : cleanedLines.length > 0 ? (
              <div className={styles.cleanedBody}>
                {cleanedLines.map((line, idx) => {
                  if (line.startsWith('#')) {
                    return (
                      <h2 key={idx} className={styles.groupTitle}>
                        {line.replace(/^#+\s*/, '')}
                      </h2>
                    );
                  }
                  if (/^[•*-]\s+/.test(line)) {
                    return (
                      <ul key={idx} className={styles.bulletList}>
                        <li>{line.replace(/^[•*-]\s+/, '')}</li>
                      </ul>
                    );
                  }
                  return (
                    <p
                      key={idx}
                      className={styles.rawText}
                      style={{ color: 'var(--ink)' }}
                    >
                      {line}
                    </p>
                  );
                })}
              </div>
            ) : (
              <p className={styles.rawText}>No cleaned output available.</p>
            )}
          </section>
        </>
      )}

      <footer className={styles.footer}>
        <Link href={`/notes/${noteId}`} className="btn btn-outline">
          Keep Raw
        </Link>
        <button
          type="button"
          className="btn btn-primary"
          style={
            savedConfirmed
              ? {
                  backgroundColor: 'var(--sage)',
                  borderColor: 'var(--sage)',
                  color: '#FFFFFF',
                  animation: 'statusFadeIn 160ms var(--ease-tactile)',
                }
              : undefined
          }
          disabled={!activeCleaned || applying || isBusy || savedConfirmed}
          onClick={() => {
            void handleApply();
          }}
        >
          {savedConfirmed
            ? '✓ Saved to Notes'
            : applying
              ? 'Saving…'
              : 'Apply Clean Up'}
        </button>
      </footer>
    </div>
  );
}
