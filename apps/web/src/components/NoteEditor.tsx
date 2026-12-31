'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { Note, Subject } from '@voicenotes/shared';
import {
  ApiError,
  createNote,
  createShareLink,
  deleteNote,
  deleteShareLink,
  getNote,
  getNotes,
  getSpeakAudioUrl,
  getSubjects,
  recordActivity,
  updateNote,
} from '@/lib/api';
import { appendDictatedText } from '@/lib/dictationText';
import {
  DICTATION_LANGUAGES,
  useDictation,
  type DictationLanguage,
} from '@/hooks/useDictation';
import { MicButton3D } from './MicButton3D';
import { ThemeToggle } from './ThemeToggle';
import styles from './NoteEditor.module.css';

interface NoteEditorProps {
  noteId: string;
  initialDictating?: boolean;
  initialShare?: boolean;
}

interface EditableValues {
  title: string;
  body: string;
  subjectId: string;
}

function sameValues(a: EditableValues, b: EditableValues): boolean {
  return (
    a.title === b.title &&
    a.body === b.body &&
    a.subjectId === b.subjectId
  );
}

function localIsoDay(date = new Date()): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

type SaveStatus = 'saved' | 'saving' | 'not-saved';

function formatTimer(seconds: number): string {
  const mins = String(Math.floor(seconds / 60)).padStart(2, '0');
  const secs = String(seconds % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

const WAVE_BARS = [
  14, 24, 18, 34, 28, 16, 38, 22, 30, 14, 26, 36, 20, 16, 28, 22,
];

function pickNaturalVoice(lang: string): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis.getVoices();
  if (voices.length === 0) return undefined;
  const langLower = lang.toLowerCase();
  const baseLang = langLower.split('-')[0] ?? langLower;

  const matching = voices.filter(
    (v) =>
      v.lang.toLowerCase() === langLower ||
      v.lang.toLowerCase().startsWith(`${baseLang}-`),
  );
  const pool = matching.length > 0 ? matching : voices;

  const scoreVoice = (v: SpeechSynthesisVoice): number => {
    const name = v.name.toLowerCase();
    let score = 0;
    if (v.lang.toLowerCase() === langLower) score += 10;
    if (name.includes('natural') || name.includes('neural')) score += 40;
    if (name.includes('google')) score += 30;
    if (name.includes('online')) score += 20;
    if (!v.localService) score += 10;
    return score;
  };

  return [...pool].sort((a, b) => scoreVoice(b) - scoreVoice(a))[0];
}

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
  const [sidebarNotes, setSidebarNotes] = useState<Note[]>([]);
  const [sidebarQuery, setSidebarQuery] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');
  const [viewMode, setViewMode] = useState<'cleaned' | 'transcript'>('cleaned');
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [isEditingBody, setIsEditingBody] = useState(false);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [loadingAudio, setLoadingAudio] = useState(false);
  const [playbackProgress, setPlaybackProgress] = useState(0);
  const [playbackElapsed, setPlaybackElapsed] = useState(0);
  const [playbackDuration, setPlaybackDuration] = useState(0);
  const [dictationLanguage, setDictationLanguage] =
    useState<DictationLanguage>('en-IN');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [voiceActive, setVoiceActive] = useState(false);

  const appendFinal = useCallback((text: string) => {
    setBody((prev) => appendDictatedText(prev, text));
  }, []);

  const dictation = useDictation({
    lang: dictationLanguage,
    onFinalText: appendFinal,
  });
  const isDictating = dictation.state === 'listening';
  const showUnsupported = !dictation.checkingSupport && !dictation.supported;

  useEffect(() => {
    if (initialDictating) dictation.start();
  }, []);

  useEffect(() => {
    if (!isDictating) {
      setVoiceActive(false);
      return;
    }
    if (!dictation.interimText && !body) return;
    setVoiceActive(true);
    const id = window.setTimeout(() => setVoiceActive(false), 700);
    return () => window.clearTimeout(id);
  }, [isDictating, dictation.interimText, body]);
  useEffect(() => {
    if (!isDictating) return;
    const id = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [isDictating]);

  const [isShareOpen, setIsShareOpen] = useState(initialShare);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [shareBusy, setShareBusy] = useState(false);
  const [shareError, setShareError] = useState('');
  const [copied, setCopied] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [openMenuNoteId, setOpenMenuNoteId] = useState<string | null>(null);
  const [previewNote, setPreviewNote] = useState<Note | null>(null);
  const shareButtonRef = useRef<HTMLButtonElement | null>(null);
  const sidebarSearchRef = useRef<HTMLInputElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCacheRef = useRef<{ text: string; url: string } | null>(null);
  const ttsCooldownUntilRef = useRef(0);
  const activeNoteIdRef = useRef(noteId);
  const currentRef = useRef<EditableValues>({
    title: '',
    body: '',
    subjectId: '',
  });
  const savedRef = useRef<EditableValues | null>(null);
  const savingRef = useRef(false);
  const inFlightSaveRef = useRef<{
    token: symbol;
    noteId: string;
    promise: Promise<void>;
  } | null>(null);

  useEffect(() => {
    activeNoteIdRef.current = noteId;
  }, [noteId]);

  useEffect(() => {
    currentRef.current = { title, body, subjectId };
  }, [title, body, subjectId]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        sidebarSearchRef.current?.focus();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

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
    setIsShareOpen(initialShare);
    setShareUrl(null);
    setShareError('');
    setCopied(false);
    setConfirmingDelete(false);
    setDeleteError('');
    setOpenMenuNoteId(null);
    setPreviewNote(null);
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsPlayingAudio(false);
    setPlaybackProgress(0);
    setPlaybackElapsed(0);
    setPlaybackDuration(0);
    savedRef.current = null;
    savingRef.current = false;
    Promise.all([
      getNote(noteId),
      getSubjects(),
      getNotes({ summary: true }).catch(() => [] as Note[]),
    ])
      .then(([note, fetchedSubjects, fetchedNotes]) => {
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
        setSidebarNotes(fetchedNotes);
        setShareUrl(
          note.shareToken
            ? `${window.location.origin}/shared/${note.shareToken}`
            : null,
        );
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
  }, [noteId, reloadKey, initialShare, handleLoadError]);

  const persist = useCallback(async (flush = false) => {
    const targetNoteId = noteId;
    const snapshot = savedRef.current;
    if (!snapshot) return;
    const current = currentRef.current;
    if (sameValues(current, snapshot)) {
      if (activeNoteIdRef.current === targetNoteId) {
        setSaveStatus('saved');
      }
      return;
    }
    if (current.title.trim() === '') {
      if (activeNoteIdRef.current === targetNoteId) {
        setSaveStatus('not-saved');
      }
      return;
    }
    if (savingRef.current) {
      if (flush && inFlightSaveRef.current?.noteId === targetNoteId) {
        const sent: EditableValues = { ...current };
        void inFlightSaveRef.current.promise.then(() =>
          updateNote(targetNoteId, {
            title: sent.title,
            body: sent.body,
            subjectId: sent.subjectId === '' ? null : sent.subjectId,
          })
            .then(() => {
              void recordActivity(localIsoDay()).catch(() => {});
            })
            .catch(() => {}),
        );
      }
      return;
    }
    savingRef.current = true;
    if (activeNoteIdRef.current === targetNoteId) {
      setSaveStatus('saving');
    }
    const sent: EditableValues = { ...current };
    const saveToken = Symbol();
    const savePromise = (async () => {
      try {
        await updateNote(targetNoteId, {
          title: sent.title,
          body: sent.body,
          subjectId: sent.subjectId === '' ? null : sent.subjectId,
        });
        void recordActivity(localIsoDay()).catch(() => {});
        if (activeNoteIdRef.current !== targetNoteId) return;
        savedRef.current = sent;
        savingRef.current = false;
        if (!sameValues(currentRef.current, sent)) {
          void persist();
        } else {
          setSaveStatus('saved');
        }
      } catch (err: unknown) {
        if (activeNoteIdRef.current !== targetNoteId) return;
        savingRef.current = false;
        if (err instanceof ApiError && err.status === 401) {
          router.replace('/login');
          return;
        }
        if (!sameValues(currentRef.current, sent)) {
          void persist();
        } else {
          setSaveStatus('not-saved');
        }
      } finally {
        if (inFlightSaveRef.current?.token === saveToken) {
          inFlightSaveRef.current = null;
        }
      }
    })();
    inFlightSaveRef.current = {
      token: saveToken,
      noteId: targetNoteId,
      promise: savePromise,
    };
    await savePromise;
  }, [noteId, router]);

  useEffect(() => {
    return () => {
      void persist(true);
    };
  }, [persist]);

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

  async function handleCreateShare() {
    if (shareBusy) return;
    setShareBusy(true);
    setShareError('');
    try {
      const res = await createShareLink(noteId);
      setShareUrl(`${window.location.origin}${res.sharePath}`);
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 401) {
        router.replace('/login');
        return;
      }
      setShareError(
        err instanceof ApiError
          ? err.message
          : 'Could not create a share link.',
      );
    } finally {
      setShareBusy(false);
    }
  }

  async function handleStopShare() {
    if (shareBusy) return;
    setShareBusy(true);
    setShareError('');
    try {
      await deleteShareLink(noteId);
      setShareUrl(null);
      setCopied(false);
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 401) {
        router.replace('/login');
        return;
      }
      setShareError(
        err instanceof ApiError
          ? err.message
          : 'Could not stop sharing this note.',
      );
    } finally {
      setShareBusy(false);
    }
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

  async function handleSidebarRecord() {
    try {
      const created = await createNote({ title: 'Untitled note', body: '' });
      router.push(`/notes/${created.id}`);
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 401) {
        router.replace('/login');
      }
    }
  }

  useEffect(() => {
    if (!openMenuNoteId && !previewNote) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpenMenuNoteId(null);
        setPreviewNote(null);
      }
    }
    function onPointerDown(e: MouseEvent) {
      const target = e.target as HTMLElement | null;
      if (target && !target.closest('[data-sidebar-menu]')) {
        setOpenMenuNoteId(null);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onPointerDown);
    };
  }, [openMenuNoteId, previewNote]);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      if (audioCacheRef.current) {
        URL.revokeObjectURL(audioCacheRef.current.url);
        audioCacheRef.current = null;
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const estimatedReadSeconds = useMemo(() => {
    const words = [title.trim(), body.trim()]
      .filter(Boolean)
      .join(' ')
      .split(/\s+/)
      .filter(Boolean).length;
    return Math.max(1, Math.round(words / 2.4));
  }, [title, body]);

  function playWithBrowserSpeech(textToRead: string) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return;
    }
    window.speechSynthesis.cancel();
    setPlaybackProgress(0);
    setPlaybackElapsed(0);
    const utterance = new SpeechSynthesisUtterance(textToRead);
    utterance.lang = dictationLanguage;
    utterance.rate = 0.96;
    utterance.pitch = 1;
    const preferredVoice = pickNaturalVoice(dictationLanguage);
    if (preferredVoice) {
      utterance.voice = preferredVoice;
    }
    utterance.onboundary = (event) => {
      if (typeof event.charIndex === 'number' && textToRead.length > 0) {
        setPlaybackProgress(
          Math.min(100, Math.round((event.charIndex / textToRead.length) * 100)),
        );
      }
    };
    utterance.onend = () => {
      setIsPlayingAudio(false);
      setPlaybackProgress(0);
      setPlaybackElapsed(0);
    };
    utterance.onerror = () => {
      setIsPlayingAudio(false);
      setPlaybackProgress(0);
      setPlaybackElapsed(0);
    };
    setIsPlayingAudio(true);
    window.speechSynthesis.speak(utterance);
  }

  function startAudioElement(url: string) {
    if (audioRef.current) {
      audioRef.current.pause();
    }
    const audio = new Audio(url);
    audioRef.current = audio;
    audio.onloadedmetadata = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setPlaybackDuration(Math.round(audio.duration));
      }
    };
    audio.ontimeupdate = () => {
      setPlaybackElapsed(audio.currentTime);
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setPlaybackProgress(
          Math.min(100, (audio.currentTime / audio.duration) * 100),
        );
      }
    };
    audio.onended = () => {
      setIsPlayingAudio(false);
      setPlaybackProgress(0);
      setPlaybackElapsed(0);
    };
    audio.onerror = () => {
      setIsPlayingAudio(false);
      setPlaybackProgress(0);
      setPlaybackElapsed(0);
    };
    setIsPlayingAudio(true);
    void audio.play().catch(() => {
      setIsPlayingAudio(false);
      setPlaybackProgress(0);
      setPlaybackElapsed(0);
    });
  }

  async function handleTogglePlayback() {
    if (loadingAudio) return;
    if (isPlayingAudio) {
      if (audioRef.current) {
        audioRef.current.pause();
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      setIsPlayingAudio(false);
      return;
    }

    const textToRead = [title.trim(), body.trim()].filter(Boolean).join('. ');
    if (!textToRead) return;
    const cacheKey = `${dictationLanguage}|${textToRead}`;

    if (audioRef.current && audioCacheRef.current?.text === cacheKey) {
      setIsPlayingAudio(true);
      void audioRef.current.play().catch(() => {
        setIsPlayingAudio(false);
        setPlaybackProgress(0);
        setPlaybackElapsed(0);
      });
      return;
    }

    if (audioCacheRef.current && audioCacheRef.current.text !== cacheKey) {
      URL.revokeObjectURL(audioCacheRef.current.url);
      audioCacheRef.current = null;
    }

    if (Date.now() < ttsCooldownUntilRef.current) {
      playWithBrowserSpeech(textToRead);
      return;
    }

    setLoadingAudio(true);
    try {
      const url = await getSpeakAudioUrl(noteId, dictationLanguage);
      if (!url) {
        ttsCooldownUntilRef.current = Date.now() + 60_000;
        setLoadingAudio(false);
        playWithBrowserSpeech(textToRead);
        return;
      }
      audioCacheRef.current = { text: cacheKey, url };
      setLoadingAudio(false);
      startAudioElement(url);
    } catch {
      ttsCooldownUntilRef.current = Date.now() + 60_000;
      setLoadingAudio(false);
      playWithBrowserSpeech(textToRead);
    }
  }

  async function handleSidebarDelete(targetId: string) {
    setOpenMenuNoteId(null);
    try {
      await deleteNote(targetId);
      setSidebarNotes((prev) => prev.filter((item) => item.id !== targetId));
      if (previewNote?.id === targetId) {
        setPreviewNote(null);
      }
      if (targetId === noteId) {
        router.push('/');
        router.refresh();
      }
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 401) {
        router.replace('/login');
      }
    }
  }

  const selectedSubject = subjects.find((subject) => subject.id === subjectId);
  const wordCount = useMemo(
    () => (body.trim() ? body.trim().split(/\s+/).length : 0),
    [body],
  );
  const paragraphs = useMemo(
    () =>
      body
        .split(/\n+/)
        .map((line) => line.replace(/^[•*-]\s*/, '').trim())
        .filter(Boolean),
    [body],
  );
  const filteredSidebarNotes = useMemo(() => {
    const q = sidebarQuery.trim().toLowerCase();
    if (!q) return sidebarNotes;
    return sidebarNotes.filter(
      (n) =>
        n.title.toLowerCase().includes(q) ||
        (n.subject ?? '').toLowerCase().includes(q),
    );
  }, [sidebarNotes, sidebarQuery]);

  if (!loaded) {
    return (
      <div className={styles.shell}>
        <main className={styles.main}>
          <header className={styles.toolbar}>
            <Link href="/" className="btn btn-outline">
              This week
            </Link>
          </header>
          <div className={styles.documentWrap}>
            {notFound ? (
              <>
                <h1 className={styles.titleInput}>Note not found</h1>
                <p className={styles.saveStatus}>
                  This note does not exist or is not yours.
                </p>
              </>
            ) : loadError ? (
              <>
                <p role="alert" className={styles.dictationError}>
                  {loadError}
                </p>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setReloadKey((key) => key + 1)}
                >
                  Try again
                </button>
              </>
            ) : (
              <p className={styles.saveStatus}>Loading note…</p>
            )}
          </div>
        </main>
      </div>
    );
  }

  /* Focused Dictating View (active listening state) */
  if (isDictating || initialDictating) {
    const liveWords = `${body} ${dictation.interimText}`.trim();
    const liveWordCount = liveWords ? liveWords.split(/\s+/).length : 0;
    const langLabel =
      DICTATION_LANGUAGES.find((l) => l.value === dictationLanguage)?.label ??
      'English (India)';

    return (
      <div className={styles.dictatingPage}>
        <header className={styles.dictatingTopBar}>
          <button
            type="button"
            className={styles.cancelAction}
            onClick={() => {
              dictation.stop();
              if (initialDictating) {
                router.push(`/notes/${noteId}`);
              }
            }}
          >
            Cancel
          </button>
          <span className="pill pill-vermilion">
            <span className={styles.recordingDot} aria-hidden="true" />
            {isDictating ? 'Recording' : 'Paused'}
          </span>
          <span className="micro-label">
            {selectedSubject?.name ?? 'General'}
          </span>
        </header>

        <section className={styles.timerSection} aria-label="Recording timer">
          <div className={styles.timerValue}>{formatTimer(elapsedSeconds)}</div>
          <p className={styles.timerHelper}>
            Speak naturally. Say &ldquo;new point&rdquo; for a bullet.
          </p>
          <div className={styles.waveform} aria-hidden="true">
            {WAVE_BARS.map((height, idx) => {
              const dynamicHeight = voiceActive
                ? Math.min(44, height + ((idx + dictation.interimText.length) % 4) * 4)
                : Math.max(6, Math.round(height * 0.35));
              return (
                <span
                  key={idx}
                  className={`${styles.waveformBar} ${
                    idx % 5 === 2 ? styles.waveformBarAccent : ''
                  }`}
                  style={{
                    height: `${dynamicHeight}px`,
                    opacity: voiceActive ? 1 : 0.45,
                    animationDelay: `${(idx % 6) * 140}ms`,
                    animationPlayState:
                      isDictating && voiceActive ? 'running' : 'paused',
                  }}
                />
              );
            })}
          </div>
        </section>

        <section className={styles.transcriptCard} aria-label="Live transcript">
          {(dictation.errorMessage || showUnsupported) && (
            <p className={styles.dictationError} role="alert">
              {dictation.errorMessage ||
                "Speech recognition isn't supported in this browser. You can type your note instead — try Chrome or Edge for dictation."}
            </p>
          )}
          <div className={styles.transcriptText}>
            {body || 'Listening for your lecture…'}
            {dictation.interimText && (
              <span className={styles.interimText}>
                {' '}
                {dictation.interimText}
              </span>
            )}
            <span className={styles.caret} aria-hidden="true" />
          </div>
          <div className={styles.transcriptFooter}>
            <span>{langLabel} · Auto-punctuate</span>
            <span>{liveWordCount} words</span>
          </div>
        </section>

        <footer className={styles.dictatingControls}>
          <button
            type="button"
            className={styles.restartBtn}
            onClick={() => setElapsedSeconds(0)}
          >
            Reset
          </button>
          <MicButton3D
            label={isDictating ? 'Pause dictation' : 'Resume dictation'}
            isListening={isDictating}
            pulseSignal={dictation.interimText.length + body.length}
            size="lg"
            onClick={() => (isDictating ? dictation.stop() : dictation.start())}
          />
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              dictation.stop();
              if (initialDictating) {
                router.push(`/notes/${noteId}`);
              }
            }}
          >
            Done →
          </button>
        </footer>
      </div>
    );
  }

  return (
    <div className={styles.shell}>
      {/* Left Sidebar (Desktop) */}
      <aside className={styles.sidebar} aria-label="Recordings sidebar">
        <div className={styles.brandRow}>
          <Link href="/" className={styles.brandLink}>
            <img
              src="/favicon.svg"
              alt=""
              width={20}
              height={20}
              style={{ display: 'block', flexShrink: 0 }}
            />
            <span>VoiceNotes</span>
          </Link>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          onClick={handleSidebarRecord}
        >
          + Record
        </button>

        <div className={styles.sidebarSearchWrap}>
          <label htmlFor="sidebar-search" className="sr-only">
            Search recordings
          </label>
          <input
            ref={sidebarSearchRef}
            id="sidebar-search"
            type="search"
            className={`input ${styles.sidebarSearchInput}`}
            placeholder="Search notes"
            value={sidebarQuery}
            onChange={(e) => setSidebarQuery(e.target.value)}
          />
          <span className={styles.shortcutHint} aria-hidden="true">
            ⌘K
          </span>
        </div>

        <div className={styles.sidebarList}>
          {filteredSidebarNotes.map((item) => {
            const active = item.id === noteId;
            const menuOpen = openMenuNoteId === item.id;
            return (
              <div
                key={item.id}
                data-sidebar-menu
                className={`${styles.sidebarItemWrap} ${
                  active ? styles.sidebarItemActive : ''
                }`}
              >
                <Link href={`/notes/${item.id}`} className={styles.sidebarItemLink}>
                  <span className={styles.sidebarItemTitle}>{item.title}</span>
                  <span className={styles.sidebarItemMeta}>
                    {item.subject || 'General'} · {item.createdAt.slice(0, 10)}
                  </span>
                </Link>
                <button
                  type="button"
                  className={styles.sidebarMenuBtn}
                  aria-label={`Actions for ${item.title}`}
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  onClick={() =>
                    setOpenMenuNoteId((prev) =>
                      prev === item.id ? null : item.id,
                    )
                  }
                >
                  ⋯
                </button>
                {menuOpen && (
                  <div className={styles.sidebarMenu} role="menu">
                    <button
                      type="button"
                      role="menuitem"
                      className={styles.sidebarMenuItem}
                      onClick={() => {
                        setOpenMenuNoteId(null);
                        setPreviewNote(item);
                        if (item.body === '') {
                          void getNote(item.id)
                            .then((full) =>
                              setPreviewNote((prev) =>
                                prev?.id === item.id ? full : prev,
                              ),
                            )
                            .catch((err: unknown) => {
                              if (err instanceof ApiError && err.status === 401) {
                                router.replace('/login');
                              }
                            });
                        }
                      }}
                    >
                      Preview
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className={styles.sidebarMenuItem}
                      onClick={() => {
                        setOpenMenuNoteId(null);
                        if (item.id === noteId) {
                          setIsEditingTitle(true);
                        } else {
                          router.push(`/notes/${item.id}`);
                        }
                      }}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className={`${styles.sidebarMenuItem} ${styles.sidebarMenuItemDanger}`}
                      onClick={() => {
                        void handleSidebarDelete(item.id);
                      }}
                    >
                      Delete
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className={styles.sidebarFooter}>
          <span className="mono">Your week</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <ThemeToggle />
            <Link href="/exams" className={styles.sidebarFooterLink}>
              Exams →
            </Link>
          </div>
        </div>
      </aside>

      {/* Main Editorial Canvas */}
      <main className={styles.main}>
        <header className={styles.toolbar}>
          <div className={styles.toolbarLeft}>
            <Link
              href="/"
              className={`btn btn-outline ${styles.toolbarBtn} ${styles.mobileBack}`}
            >
              ← Back
            </Link>
            <span className={styles.breadcrumb}>
              {selectedSubject?.name ?? 'Notes'} · {wordCount} words
            </span>
            <div className="segmented-control" role="tablist" aria-label="Note view">
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'cleaned'}
                className={`segmented-button ${
                  viewMode === 'cleaned' ? 'active' : ''
                }`}
                onClick={() => setViewMode('cleaned')}
              >
                Cleaned
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'transcript'}
                className={`segmented-button ${
                  viewMode === 'transcript' ? 'active' : ''
                }`}
                onClick={() => setViewMode('transcript')}
              >
                Transcript
              </button>
            </div>
          </div>

          <div className={styles.toolbarRight}>
            <Link
              href={`/notes/${noteId}/cleanup`}
              className={`btn btn-outline ${styles.toolbarBtn}`}
            >
              Clean Up Preview
            </Link>
            <Link
              href={`/notes/${noteId}/quiz`}
              className={`btn btn-outline ${styles.toolbarBtn}`}
            >
              Quiz me
            </Link>
            <button
              ref={shareButtonRef}
              type="button"
              className={`btn btn-outline ${styles.toolbarBtn}`}
              onClick={() => {
                setIsShareOpen(true);
                setCopied(false);
                setShareError('');
              }}
            >
              Share
            </button>
            <button
              type="button"
              className={`btn btn-outline ${styles.toolbarBtn} ${styles.dangerBtn}`}
              onClick={() => {
                setConfirmingDelete(true);
                setDeleteError('');
              }}
            >
              Delete
            </button>
          </div>
        </header>

        <div className={styles.documentWrap}>
          <div className={styles.metaRow}>
            <div className={styles.subjectControl}>
              <label htmlFor="note-subject" className="micro-label">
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

            <div>
              <span className={styles.saveStatus} role="status">
                {saveStatus === 'saving'
                  ? 'Saving…'
                  : saveStatus === 'saved'
                    ? 'Saved'
                    : title.trim() === ''
                      ? 'Not saved — add a title'
                      : 'Not saved — text kept locally'}
              </span>
              {saveStatus === 'not-saved' && title.trim() !== '' && (
                <>
                  {' '}
                  <button
                    type="button"
                    className={styles.retryBtn}
                    onClick={() => {
                      void persist();
                    }}
                  >
                    Retry
                  </button>
                </>
              )}
            </div>
          </div>

          {confirmingDelete && (
            <div
              className={styles.deleteConfirm}
              role="alertdialog"
              aria-label="Delete this note"
            >
              <p>Delete this note? This cannot be undone.</p>
              {deleteError && (
                <p role="alert" className={styles.dictationError}>
                  {deleteError}
                </p>
              )}
              <div className={styles.deleteActions}>
                <button
                  type="button"
                  className={`btn btn-outline ${styles.dangerBtn}`}
                  onClick={handleDelete}
                  disabled={deleting}
                >
                  {deleting ? 'Deleting…' : 'Delete'}
                </button>
                <button
                  type="button"
                  className="btn btn-outline"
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
              <label htmlFor="note-title" className="sr-only">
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

          {/* Minimal inline read-aloud / audio scrubber */}
          <div className={styles.scrubberBar}>
            <button
              type="button"
              className={styles.scrubberPlayBtn}
              aria-label={
                loadingAudio
                  ? 'Generating voice…'
                  : isPlayingAudio
                    ? 'Pause reading aloud'
                    : 'Read note aloud'
              }
              disabled={loadingAudio}
              onClick={() => {
                void handleTogglePlayback();
              }}
            >
              {loadingAudio ? '…' : isPlayingAudio ? '❚❚' : '▶'}
            </button>
            <div className={styles.scrubberTrack} aria-hidden="true">
              <div
                className={styles.scrubberFill}
                style={{ width: `${playbackProgress}%` }}
              />
            </div>
            <span className={styles.scrubberTime}>
              {loadingAudio
                ? 'Loading…'
                : isPlayingAudio
                  ? formatTimer(Math.floor(playbackElapsed))
                  : formatTimer(playbackDuration || estimatedReadSeconds)}
            </span>
          </div>

          {viewMode === 'cleaned' && !isEditingBody && paragraphs.length > 0 ? (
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
              <div className={styles.takeawayBlock}>
                <span className="micro-label">Core takeaway</span>
                <p className={styles.takeawayText}>{paragraphs[0]}</p>
              </div>

              {paragraphs.length > 1 && (
                <div className={styles.studyPoints}>
                  <span className="micro-label">Key study points</span>
                  {paragraphs.slice(1).map((point, idx) => (
                    <div key={idx} className={styles.studyPointRow}>
                      <span className={styles.studyPointIndex}>
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <p className={styles.studyPointText}>{point}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : isEditingBody ? (
            <>
              <label htmlFor="note-body" className="sr-only">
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
                <p key={idx}>{p}</p>
              ))}
              {dictation.interimText && (
                <p className={styles.interimText}>{dictation.interimText}</p>
              )}
              {body.trim() === '' && !dictation.interimText && (
                <p className={styles.interimText}>
                  Tap here to write, or start dictating below.
                </p>
              )}
            </div>
          )}

          {(dictation.errorMessage || showUnsupported) && (
            <p className={styles.dictationError} role="alert">
              {dictation.errorMessage ||
                "Speech recognition isn't supported in this browser. You can type your note instead — try Chrome or Edge for dictation."}
            </p>
          )}

          <div className={styles.dictateDock}>
            <div className={styles.dictateLeft}>
              <MicButton3D
                label="Start dictating"
                isListening={isDictating}
                pulseSignal={dictation.interimText.length + body.length}
                size="md"
                onClick={() => dictation.start()}
              />
              <div>
                <span className={styles.dictateTitle}>Start dictating</span>
                <span className={styles.dictateSub}>
                  Say &ldquo;new point&rdquo; for a bullet.
                </span>
              </div>
            </div>

            <div>
              <label htmlFor="dictation-language" className="sr-only">
                Dictation language
              </label>
              <select
                id="dictation-language"
                className={styles.langSelect}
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
          </div>
        </div>
      </main>

      {previewNote && (
        <div
          className={styles.shareOverlay}
          role="dialog"
          aria-modal="true"
          aria-labelledby="preview-dialog-title"
        >
          <div className={`${styles.shareDialog} ${styles.previewDialog}`}>
            <div className={styles.shareHeader}>
              <div>
                <span className="pill">{previewNote.subject || 'General'}</span>
                <h2 id="preview-dialog-title" className={styles.shareTitle} style={{ marginTop: '8px' }}>
                  {previewNote.title}
                </h2>
              </div>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => setPreviewNote(null)}
              >
                Close
              </button>
            </div>
            <div className={styles.previewBody}>
              {previewNote.body.trim() ? (
                previewNote.body
                  .split(/\n+/)
                  .filter(Boolean)
                  .map((line, idx) => <p key={idx}>{line}</p>)
              ) : (
                <p style={{ color: 'var(--muted)' }}>
                  This note has no text yet.
                </p>
              )}
            </div>
            <div className={styles.previewFooter}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  const id = previewNote.id;
                  setPreviewNote(null);
                  router.push(`/notes/${id}`);
                }}
              >
                Edit note
              </button>
            </div>
          </div>
        </div>
      )}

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
                className="btn btn-outline"
                onClick={closeShareDialog}
              >
                Close
              </button>
            </div>

            {shareError && (
              <p className={styles.dictationError} role="alert">
                {shareError}
              </p>
            )}

            {shareUrl ? (
              <>
                <p className={styles.shareDescription}>
                  Anyone with the link can read this note.
                </p>
                <label htmlFor="share-link-input" className="sr-only">
                  Read-only share link
                </label>
                <input
                  id="share-link-input"
                  type="text"
                  readOnly
                  className="input"
                  value={shareUrl}
                />
                <div className={styles.shareActions}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      navigator.clipboard?.writeText(shareUrl).catch(() => {});
                      setCopied(true);
                    }}
                  >
                    {copied ? 'Link copied' : 'Copy link'}
                  </button>
                  <button
                    type="button"
                    className={`btn btn-outline ${styles.dangerBtn}`}
                    onClick={() => {
                      void handleStopShare();
                    }}
                    disabled={shareBusy}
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
                  className="btn btn-primary"
                  onClick={() => {
                    void handleCreateShare();
                  }}
                  disabled={shareBusy}
                >
                  {shareBusy ? 'Creating…' : 'Create link'}
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
