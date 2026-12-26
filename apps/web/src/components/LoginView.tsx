'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { login, register } from '@/lib/api';
import styles from './LoginView.module.css';

interface LoginViewProps {
  initialMode?: 'login' | 'register';
}

export function LoginView({ initialMode = 'login' }: LoginViewProps) {
  const router = useRouter();
  const [mode, setMode] = useState<'login' | 'register'>(
    initialMode === 'register' ? 'register' : 'login',
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }
    if (mode === 'register' && password.length < 8) {
      setError('Enter a valid email and a password of at least 8 characters.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(email.trim(), password);
      } else {
        await register(email.trim(), password);
      }
      router.push('/');
      router.refresh();
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message || 'Something went wrong. Try again.'
          : 'Something went wrong. Try again.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className={styles.shell}>
      {/* Left Column (Laptop) */}
      <aside className={styles.leftPane} aria-label="About VoiceNotes">
        <Link href="/" className={styles.brandMark}>
          <img
            src="/favicon.svg"
            alt=""
            width={22}
            height={22}
            style={{ display: 'block', flexShrink: 0 }}
          />
          <span>VoiceNotes</span>
        </Link>

        <div className={styles.heroBlock}>
          <h1 className={styles.heroHeadline}>
            Speak your lectures. Keep the clarity.
          </h1>
          <p className={styles.heroSubcopy}>
            Dictate after class or during revision. VoiceNotes turns raw spoken
            thoughts into calm, structured study pages.
          </p>
        </div>

        <article className={styles.specimenCard} aria-label="Sample cleaned note">
          <div className={styles.specimenHeader}>
            <span className="micro-label">Operating Systems · 4m</span>
            <span className="pill pill-sage">Cleaned</span>
          </div>
          <h2 className={styles.specimenTitle}>Processes and threads</h2>
          <ul className={styles.specimenList}>
            <li>A process owns its own isolated memory space.</li>
            <li>Threads inside a process share code and data.</li>
          </ul>
        </article>
      </aside>

      {/* Right Column (Laptop) / Single Column (Phone) */}
      <main className={styles.rightPane}>
        <div className={styles.authBox}>
          <div className={styles.mobileLogoWrap}>
            <span className={styles.logoCircle} aria-hidden="true">
              <span className={styles.logoDot} />
            </span>
          </div>

          <div className={styles.authHeader}>
            <h1 className={styles.authHeading}>
              {mode === 'login' ? 'Sign in' : 'Create account'}
            </h1>
            <p className={styles.authSubtitle}>
              Speak your lectures. Keep the clarity.
            </p>
          </div>

          <div className={styles.ssoStack}>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() =>
                setError('Use your email and password below to continue.')
              }
            >
              Continue with Google
            </button>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() =>
                setError('Use your email and password below to continue.')
              }
            >
              Continue with Apple
            </button>
          </div>

          <div className={styles.divider} aria-hidden="true">
            <span className={styles.dividerLine} />
            <span className="micro-label">or email</span>
            <span className={styles.dividerLine} />
          </div>

          <form className={styles.form} onSubmit={handleSubmit} noValidate>
            <div className={styles.field}>
              <label htmlFor="auth-email" className={styles.label}>
                Email
              </label>
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                className={`input ${styles.paperInput}`}
                placeholder="ananya@college.edu"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div className={styles.field}>
              <label htmlFor="auth-password" className={styles.label}>
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                autoComplete={
                  mode === 'login' ? 'current-password' : 'new-password'
                }
                className={`input ${styles.paperInput}`}
                placeholder={
                  mode === 'register' ? 'At least 8 characters' : 'Your password'
                }
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>

            {error && (
              <p className={styles.errorText} role="alert">
                {error}
              </p>
            )}

            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting}
            >
              {submitting
                ? mode === 'login'
                  ? 'Signing in…'
                  : 'Creating account…'
                : mode === 'login'
                  ? 'Sign in'
                  : 'Create account'}
            </button>
          </form>

          <div className={styles.switchRow}>
            <span>
              {mode === 'login'
                ? 'New to VoiceNotes?'
                : 'Already have an account?'}
            </span>
            <button
              type="button"
              className={styles.switchBtn}
              onClick={() => {
                setMode((prev) => (prev === 'login' ? 'register' : 'login'));
                setError('');
              }}
            >
              {mode === 'login' ? 'Create an account' : 'Sign in'}
            </button>
          </div>

          <p className={styles.privacyNote}>
            Your notes stay private until you choose to share a link.
          </p>
        </div>
      </main>
    </div>
  );
}
