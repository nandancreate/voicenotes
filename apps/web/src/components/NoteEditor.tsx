'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { Subject } from '@voicenotes/shared';
import { ApiError, deleteNote, getNote, getSubjects, updateNote } from '@/lib/api';
import { appendDictatedText } from '@/lib/dictationText';
import {
  DICTATION_LANGUAGES,
  useDictation,
  type DictationLanguage,
} from '@/hooks/useDictation';
import styles from './NoteEditor.module.css';

interface NoteEditorProps {
  noteId: string;
  initialDictating?: boolean;
  initialShare?: boolean;
}

const KEY_TERMS = ['process', 'thread'];

function getBadgeClass(color: string | undefined): string {
  if (color === 'coral') return styles.badgeCoral ?? '';
  if (color === 'lime') return styles.badgeLime ?? '';
  return styles.badgeBlue ?? '';
}

function renderParagraphWithHighlights(
  text: string,
  seenTerms: Set<string>,
): ReactNode[] {
  const pattern = new RegExp(`\\b(${KEY_TERMS.join('|')})\\b`, 'g');
  const parts: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null = pattern.exec(text);

  while (match !== null) {
    const term = match[0];
    if (!seenTerms.has(term)) {
      if (match.index > lastIndex) {
        parts.push(text.slice(lastIndex, match.index));
      }
      parts.push(
        <mark key={`${match.index}-${term}`} className={styles.highlight}>
          {term}
        </mark>,
      );
      lastIndex = match.index + term.length;
    }
    match = pattern.exec(text);
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts;
}

interface EditableValues {
  title: string;
  body: string;
  subjectId: string;
}

function sameValues(a: EditableValues, b: EditableValues): boolean {
  return a.title === b.title && a.body === b.body && a.subjectId === b.subjectId;
}

type SaveStatus = 'saved' | 'saving' | 'not-saved';

export function NoteEditor({
  noteId,
  initialDictating = false,
  initialShare = false,
}: NoteEditorProps) {
  const router = useRouter();
  const [loaded, setLoaded] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [isEditingBody, setIsEditingBody] = useState(false);
  const [dictationLanguage, setDictationLanguage] =
    useState<DictationLanguage>('en-IN');
  const appendFinal = useCallback((text: string) => {
    setBody((prev) => appendDictatedText(prev, text));
  }, []);
  const dictation = useDictation({
    lang: dictationLanguage,
    onFinalText: appendFinal,
  });
  const isDictating = dictation.state === 'listening';
  const showUnsupported =
    !dictation.checkingSupport && !dictation.supported;

  useEffect(() => {
    if (initialDictating) dictation.start();
  }, []);
  const [isShareOpen, setIsShareOpen] = useState(initialShare);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const shareButtonRef = useRef<HTMLButtonElement | null>(null);
  const currentRef = useRef<EditableValues>({ title: '', body: '', subjectId: '' });
  const savedRef = useRef<EditableValues | null>(null);
  const savingRef = useRef(false);

  useEffect(() => {
    currentRef.current = { title, body, subjectId };
  }, [title, body, subjectId]);

  const handleLoadError = useCallback(
    (err: unknown) => {
      if (err instanceof ApiError && err.status === 401) {
        router.replace('/login');
        return;
      }
      if (err instanceof ApiError && err.status === 404) {
        setNotFound(true);
        return;
      }
      setLoadError(
        err instanceof ApiError ? err.message : 'This note could not be loaded.',
      );
    },
    [router],
  );

  useEffect(() => {
    let cancelled = false;
    setLoaded(false);
    setNotFound(false);
    setLoadError('');
    Promise.all([getNote(noteId), getSubjects()])
      .then(([note, fetchedSubjects]) => {
        if (cancelled) return;
        const values: EditableValues = {
          title: note.title,
          body: note.body,
          subjectId: note.subjectId ?? '',
        };
        setTitle(values.title);
        setBody(values.body);
        setSubjectId(values.subjectId);
        setSubjects(fetchedSubjects);
        savedRef.current = values;
        currentRef.current = values;
        setSaveStatus('saved');
        setLoaded(true);
      })
      .catch((err: unknown) => {
        if (!cancelled) handleLoadError(err);
      });
    return () => {
      cancelled = true;
    };
  }, [noteId, reloadKey, handleLoadError]);

  const persist = useCallback(async () => {
    const snapshot = savedRef.current;
    if (!snapshot || savingRef.current) return;
    const current = currentRef.current;
    if (sameValues(current, snapshot)) {
      setSaveStatus('saved');
      return;
    }
    if (current.title.trim() === '') {
      setSaveStatus('not-saved');
      return;
    }
    savingRef.current = true;
    setSaveStatus('saving');
    const sent: EditableValues = { ...current };
    try {
      await updateNote(noteId, {
        title: sent.title,
        body: sent.body,
        subjectId: sent.subjectId === '' ? null : sent.subjectId,
      });
      savedRef.current = sent;
      savingRef.current = false;
      if (!sameValues(currentRef.current, sent)) {
        void persist();
      } else {
        setSaveStatus('saved');
      }
    } catch (err: unknown) {
      savingRef.current = false;
      if (err instanceof ApiError && err.status === 401) {
        router.replace('/login');
        return;
      }
      if (!sameValues(currentRef.current, sent)) {
        void persist();
      } else {
        // Local title/body/subjectId state is untouched, so no text is lost.
        setSaveStatus('not-saved');
      }
    }
  }, [noteId, router]);

  useEffect(() => {
    if (!loaded) return;
    const snapshot = savedRef.current;
    if (!snapshot) return;
    const current: EditableValues = { title, body, subjectId };
    if (sameValues(current, snapshot)) {
      setSaveStatus('saved');
      return;
    }
    if (title.trim() === '') {
      setSaveStatus('not-saved');
      return;
    }
    setSaveStatus('saving');
    const timer = window.setTimeout(() => {
      void persist();
    }, 700);
    return () => window.clearTimeout(timer);
  }, [loaded, title, body, subjectId, persist]);

  useEffect(() => {
    if (!isShareOpen) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setIsShareOpen(false);
        requestAnimationFrame(() => shareButtonRef.current?.focus());
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isShareOpen]);

  function closeShareDialog() {
    setIsShareOpen(false);
    requestAnimationFrame(() => shareButtonRef.current?.focus());
  }

  async function handleDelete() {
    if (deleting) return;
    setDeleting(true);
    setDeleteError('');
    try {
      await deleteNote(noteId);
      router.push('/');
      router.refresh();
    } catch (err: unknown) {
      setDeleting(false);
      if (err instanceof ApiError && err.status === 401) {
        router.replace('/login');
        return;
      }
      setDeleteError(
        err instanceof ApiError
          ? err.message
          : 'This note could not be deleted.',
      );
    }
  }

  const selectedSubject = subjects.find((subject) => subject.id === subjectId);

  if (!loaded) {
    return (
      <div className={styles.page}>
        <header className={styles.topBar}>
          <Link href="/" className={styles.backButton}>
            This week
          </Link>
        </header>
        <main className={styles.editorWrap}>
          {notFound ? (
            <>
              <h1 className={styles.titleInput}>Note not found</h1>
              <p>This note does not exist or is not yours.</p>
            </>
          ) : loadError ? (
            <>
              <p role="alert">{loadError}</p>
              <button
                type="button"
                className={styles.outlineButton}
                onClick={() => setReloadKey((key) => key + 1)}
              >
                Try again
              </button>
            </>
          ) : (
            <p>Loading note…</p>
          )}
        </main>
      </div>
    );
  }

  const paragraphs = body.split(/\n\n+/);
  const seenTerms = new Set<string>();

  return (
    <div className={styles.page}>
      <header className={styles.topBar}>
        <Link href="/" className={styles.backButton}>
          This week
        </Link>

        {!isDictating && (
          <div className={styles.actions}>
            <button
              ref={shareButtonRef}
              type="button"
              className={styles.outlineButton}
              onClick={() => {
                setIsShareOpen(true);
                setCopied(false);
              }}
            >
              Share note
            </button>
            <Link href={`/notes/${noteId}/quiz`} className={styles.outlineButton}>
              Quiz me
            </Link>
            <Link href={`/notes/${noteId}/cleanup`} className={styles.solidButton}>
              Clean up
            </Link>
            <button
              type="button"
              className={styles.dangerButton}
              onClick={() => {
                setConfirmingDelete(true);
                setDeleteError('');
              }}
            >
              Delete note
            </button>
          </div>
        )}
      </header>

      <main className={styles.editorWrap}>
        <div className={styles.saveStatusRow}>
          <p className={styles.saveStatus} role="status">
            {saveStatus === 'saving'
              ? 'Saving…'
              : saveStatus === 'saved'
                ? 'Saved'
                : title.trim() === ''
                  ? 'Not saved — add a title to save'
                  : 'Not saved — your text is kept on this page'}
          </p>
          {saveStatus === 'not-saved' && title.trim() !== '' && (
            <button
              type="button"
              className={styles.retryButton}
              onClick={() => {
                void persist();
              }}
            >
              Retry save
            </button>
          )}
        </div>

        <div className={styles.subjectRow}>
          {selectedSubject && (
            <span
              className={`${styles.subjectBadge} ${getBadgeClass(selectedSubject.color)}`}
            >
              {selectedSubject.name}
            </span>
          )}
          <label htmlFor="note-subject" className={styles.subjectLabel}>
            Subject
          </label>
          <select
            id="note-subject"
            className={styles.subjectSelect}
            value={subjectId}
            onChange={(e) => setSubjectId(e.target.value)}
          >
            <option value="">No subject</option>
            {subjects.map((subject) => (
              <option key={subject.id} value={subject.id}>
                {subject.name}
              </option>
            ))}
          </select>
        </div>

        {confirmingDelete && (
          <div className={styles.deleteConfirm} role="alertdialog" aria-label="Delete this note">
            <p>Delete this note? This cannot be undone.</p>
            {deleteError && (
              <p role="alert" className={styles.deleteErrorText}>
                {deleteError}
              </p>
            )}
            <div className={styles.deleteActions}>
              <button
                type="button"
                className={styles.dangerButton}
                onClick={handleDelete}
                disabled={deleting}
              >
                {deleting ? 'Deleting…' : 'Delete'}
              </button>
              <button
                type="button"
                className={styles.outlineButton}
                onClick={() => setConfirmingDelete(false)}
                disabled={deleting}
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {isEditingTitle ? (
          <>
            <label htmlFor="note-title" className={styles.srOnly}>
              Note title
            </label>
            <input
              id="note-title"
              type="text"
              className={styles.titleInput}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={() => setIsEditingTitle(false)}
              autoFocus
            />
          </>
        ) : (
          <h1
            role="textbox"
            tabIndex={0}
            aria-label="Note title"
            className={styles.titleInput}
            onClick={() => setIsEditingTitle(true)}
            onFocus={() => setIsEditingTitle(true)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setIsEditingTitle(true);
              }
            }}
          >
            {title || 'Untitled note'}
          </h1>
        )}

        {isEditingBody ? (
          <>
            <label htmlFor="note-body" className={styles.srOnly}>
              Note body
            </label>
            <textarea
              id="note-body"
              className={styles.bodyTextarea}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              onBlur={() => setIsEditingBody(false)}
              autoFocus
            />
          </>
        ) : (
          <div
            role="textbox"
            tabIndex={0}
            aria-label="Note body"
            className={styles.bodyDisplay}
            onClick={() => setIsEditingBody(true)}
            onFocus={() => setIsEditingBody(true)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setIsEditingBody(true);
              }
            }}
          >
            {paragraphs.map((p, idx) => (
              <p key={idx}>{renderParagraphWithHighlights(p, seenTerms)}</p>
            ))}
            {dictation.interimText && (
              <p className={styles.interimText}>{dictation.interimText}</p>
            )}
            {body.trim() === '' && !dictation.interimText && (
              <p className={styles.interimText}>Tap here to write this note.</p>
            )}
          </div>
        )}
      </main>

      {(dictation.errorMessage || showUnsupported) && (
        <p className={styles.dictationError} role="alert">
          {dictation.errorMessage ||
            "Speech recognition isn't supported in this browser. You can type your note instead — try Chrome or Edge for dictation."}
        </p>
      )}

      <footer className={styles.recordBar}>
        <button
          type="button"
          className={
            isDictating ? styles.recordButtonListening : styles.recordButton
          }
          aria-label={isDictating ? 'Stop dictating' : 'Start dictating'}
          aria-pressed={isDictating}
          onClick={() => (isDictating ? dictation.stop() : dictation.start())}
        >
          {isDictating && (
            <span className={styles.recordButtonListeningInner} />
          )}
        </button>
        <div className={styles.recordCopy}>
          <span className={styles.recordTitle}>
            {isDictating ? 'Stop dictating' : 'Start dictating'}
          </span>
          <span className={styles.recordSubtitle}>
            {isDictating
              ? dictation.interimText
                ? `Listening: ${dictation.interimText}`
                : 'Listening… say “new point” for a bullet.'
              : 'Say “new point” for a bullet.'}
          </span>
          <label htmlFor="dictation-language" className={styles.srOnly}>
            Dictation language
          </label>
          <select
            id="dictation-language"
            className={styles.dictationLangSelect}
            value={dictationLanguage}
            onChange={(e) =>
              setDictationLanguage(e.target.value as DictationLanguage)
            }
          >
            {DICTATION_LANGUAGES.map((language) => (
              <option key={language.value} value={language.value}>
                {language.label}
              </option>
            ))}
          </select>
        </div>
      </footer>
      {isShareOpen && (
        <div
          className={styles.shareOverlay}
          role="dialog"
          aria-modal="true"
          aria-labelledby="share-dialog-title"
        >
          <div className={styles.shareDialog}>
            <div className={styles.shareHeader}>
              <h2 id="share-dialog-title" className={styles.shareTitle}>
                Share note
              </h2>
              <button
                type="button"
                className={styles.shareClose}
                onClick={closeShareDialog}
              >
                Close
              </button>
            </div>

            {shareUrl ? (
              <>
                <p className={styles.shareDescription}>
                  Anyone with the link can read this note.
                </p>
                <label htmlFor="share-link-input" className={styles.srOnly}>
                  Read-only share link
                </label>
                <input
                  id="share-link-input"
                  type="text"
                  readOnly
                  className={styles.shareInput}
                  value={shareUrl}
                />
                <div className={styles.shareActions}>
                  <button
                    type="button"
                    className={styles.sharePrimary}
                    onClick={() => {
                      navigator.clipboard?.writeText(shareUrl).catch(() => {});
                      setCopied(true);
                    }}
                  >
                    {copied ? 'Link copied' : 'Copy link'}
                  </button>
                  <button
                    type="button"
                    className={styles.shareDanger}
                    onClick={() => {
                      setShareUrl(null);
                      setCopied(false);
                    }}
                  >
                    Stop sharing
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className={styles.shareDescription}>
                  This note is private. Create a read-only link to share it
                  with friends.
                </p>
                <button
                  type="button"
                  className={styles.sharePrimary}
                  onClick={() =>
                    setShareUrl('https://voicenotes.app/shared/vn_9a4k2m8x')
                  }
                >
                  Create link
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
