'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ApiError, getSharedNote } from '@/lib/api';

interface SharedNoteData {
  title: string;
  subject: string;
  body: string;
  createdAt: string;
  updatedAt: string;
}

export function SharedNoteView({ token }: { token: string }) {
  const [note, setNote] = useState<SharedNoteData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    getSharedNote(token)
      .then((data) => {
        if (!cancelled) {
          setNote(data);
          setLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(
            err instanceof ApiError && err.status === 404
              ? 'This shared note link is no longer active.'
              : 'Could not load this shared note.',
          );
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  return (
    <div
      style={{
        minHeight: '100vh',
        maxWidth: '720px',
        margin: '0 auto',
        padding: '32px 20px 64px',
        display: 'flex',
        flexDirection: 'column',
        gap: '20px',
      }}
    >
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderBottom: '1px solid var(--hairline)',
          paddingBottom: '14px',
        }}
      >
        <Link
          href="/"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            fontFamily: 'var(--font-display)',
            fontSize: '22px',
            color: 'var(--ink)',
          }}
        >
          <img
            src="/favicon.svg"
            alt=""
            width={20}
            height={20}
            style={{ display: 'block', flexShrink: 0 }}
          />
          <span>VoiceNotes</span>
        </Link>
        <span className="pill">Read-only share</span>
      </header>

      {loading ? (
        <p style={{ color: 'var(--muted)' }}>Loading shared note…</p>
      ) : error || !note ? (
        <div className="surface-card" style={{ padding: '24px' }}>
          <h1
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: '30px',
              marginBottom: '8px',
            }}
          >
            Note unavailable
          </h1>
          <p style={{ color: 'var(--muted)' }}>
            {error || 'This shared note link is no longer active.'}
          </p>
        </div>
      ) : (
        <article
          className="surface-card"
          style={{
            padding: '28px 24px',
            display: 'flex',
            flexDirection: 'column',
            gap: '16px',
          }}
        >
          <span className="pill" style={{ alignSelf: 'flex-start' }}>
            {note.subject || 'General'}
          </span>
          <h1
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: 'clamp(30px, 4.5vw, 42px)',
              lineHeight: 1.08,
            }}
          >
            {note.title}
          </h1>
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '12px',
              fontSize: '16px',
              lineHeight: 1.7,
            }}
          >
            {note.body
              .split(/\n+/)
              .filter(Boolean)
              .map((p, idx) => (
                <p key={idx}>{p}</p>
              ))}
          </div>
        </article>
      )}
    </div>
  );
}
