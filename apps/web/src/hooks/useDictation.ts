import { useCallback, useEffect, useRef, useState } from 'react';
import { processFinalText } from '@/lib/dictationText';

export const DICTATION_LANGUAGES = [
  { value: 'en-IN', label: 'English (India)' },
  { value: 'en-US', label: 'English (US)' },
  { value: 'hi-IN', label: 'Hindi (India)' },
  { value: 'kn-IN', label: 'Kannada (India)' },
] as const;

export type DictationLanguage =
  (typeof DICTATION_LANGUAGES)[number]['value'];

interface SpeechAlternativeLike {
  transcript: string;
}

interface SpeechResultLike {
  isFinal: boolean;
  0?: SpeechAlternativeLike;
}

interface SpeechResultListLike {
  length: number;
  item: (index: number) => SpeechResultLike | undefined;
  [index: number]: SpeechResultLike | undefined;
}

interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: SpeechResultListLike;
}

interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
}

interface SpeechRecognitionLike extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

function getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | undefined {
  const scope = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition;
}

export type DictationState = 'idle' | 'listening' | 'error';

export interface UseDictationOptions {
  lang: string;
  onFinalText: (text: string) => void;
}

export interface UseDictation {
  supported: boolean;
  checkingSupport: boolean;
  state: DictationState;
  interimText: string;
  errorMessage: string;
  start: () => void;
  stop: () => void;
}

const UNSUPPORTED_MESSAGE =
  "Speech recognition isn't supported in this browser. You can type your note instead — try Chrome or Edge for dictation.";

function messageForError(code: string): string {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Microphone access was blocked. Allow microphone permission for this site in your browser settings, then try again.';
    case 'audio-capture':
      return 'No microphone was found. Connect a microphone and try again.';
    case 'network':
      return 'Speech recognition needs an internet connection (your browser sends the audio to its speech service). Check your connection and try again.';
    case 'language-not-supported':
      return "This language isn't supported by your browser's speech recognition. Try English (India) instead.";
    default:
      return `Speech recognition stopped (${code}). Tap the record button to try again.`;
  }
}

export function useDictation({ lang, onFinalText }: UseDictationOptions): UseDictation {
  const [supported, setSupported] = useState(false);
  const [checkingSupport, setCheckingSupport] = useState(true);
  const [state, setState] = useState<DictationState>('idle');
  const [interimText, setInterimText] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const wantListeningRef = useRef(false);
  const langRef = useRef(lang);
  const onFinalTextRef = useRef(onFinalText);
  const restartTimerRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    onFinalTextRef.current = onFinalText;
  }, [onFinalText]);

  useEffect(() => {
    setSupported(getSpeechRecognitionConstructor() !== undefined);
    setCheckingSupport(false);
  }, []);

  const clearRestartTimer = useCallback(() => {
    if (restartTimerRef.current !== undefined) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = undefined;
    }
  }, []);

  const start = useCallback(() => {
    const Constructor = getSpeechRecognitionConstructor();
    if (!Constructor) {
      setErrorMessage(UNSUPPORTED_MESSAGE);
      setState('error');
      return;
    }
    if (wantListeningRef.current && recognitionRef.current) return;
    wantListeningRef.current = true;
    setErrorMessage('');
    setState('listening');

    let recognition = recognitionRef.current;
    if (!recognition) {
      recognition = new Constructor();
      recognition.continuous = true;
      recognition.interimResults = true;

      recognition.onresult = (event) => {
        let interim = '';
        let finalText = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i] ?? event.results.item(i);
          const transcript = result?.[0]?.transcript ?? '';
          if (result?.isFinal) {
            finalText += transcript;
          } else {
            interim += transcript;
          }
        }
        setInterimText(interim);
        if (finalText) {
          const processed = processFinalText(finalText, langRef.current);
          if (processed.trim() !== '') {
            onFinalTextRef.current(processed);
          }
        }
      };

      recognition.onerror = (event) => {
        if (event.error === 'no-speech' || event.error === 'aborted') {
          // Not fatal: onend decides whether to restart.
          return;
        }
        wantListeningRef.current = false;
        setInterimText('');
        setState('error');
        setErrorMessage(messageForError(event.error));
      };

      recognition.onend = () => {
        setInterimText('');
        if (!wantListeningRef.current) {
          setState((prev) => (prev === 'listening' ? 'idle' : prev));
          return;
        }
        // Chrome ends the session after silence; restart it.
        clearRestartTimer();
        restartTimerRef.current = window.setTimeout(() => {
          restartTimerRef.current = undefined;
          if (wantListeningRef.current) {
            if (recognitionRef.current) {
              recognitionRef.current.lang = langRef.current;
            }
            try {
              recognitionRef.current?.start();
              setState('listening');
            } catch {
              wantListeningRef.current = false;
              setState('idle');
            }
          }
        }, 250);
      };

      recognitionRef.current = recognition;
    }

    recognition.lang = langRef.current;
    try {
      recognition.start();
    } catch {
      // Already running (e.g. rapid double tap); nothing to do.
    }
  }, [clearRestartTimer]);

  const stop = useCallback(() => {
    wantListeningRef.current = false;
    clearRestartTimer();
    setInterimText('');
    setState('idle');
    try {
      recognitionRef.current?.stop();
    } catch {
      // Recognition may already be stopped.
    }
  }, [clearRestartTimer]);

  // Language change: keep the new language for the next start, and restart
  // a running session so it switches immediately.
  useEffect(() => {
    const previous = langRef.current;
    langRef.current = lang;
    if (previous !== lang && wantListeningRef.current) {
      try {
        recognitionRef.current?.abort();
      } catch {
        // Nothing running to abort.
      }
      // onend (want still true) restarts with the new language.
    }
  }, [lang]);

  useEffect(() => {
    return () => {
      wantListeningRef.current = false;
      clearRestartTimer();
      try {
        recognitionRef.current?.abort();
      } catch {
        // Already stopped.
      }
      recognitionRef.current = null;
    };
  }, [clearRestartTimer]);

  return {
    supported,
    checkingSupport,
    state,
    interimText,
    errorMessage,
    start,
    stop,
  };
}
