'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { Note } from '@voicenotes/shared';
import styles from './CleanupPreview.module.css';

interface CleanupPreviewProps {
  note: Note;
}

export function CleanupPreview({ note }: CleanupPreviewProps) {
  const router = useRouter();

  return (
    <div className={styles.page}>
      <main className={styles.content}>
        <h1 className={styles.heading}>Check the cleaned note</h1>
        <p className={styles.subtitle}>
          Your original stays until you replace it.
        </p>

        <section className={styles.section} aria-label="Original transcript">
          <h2 className={styles.sectionLabel}>Original</h2>
          <p className={styles.originalBody}>
            So um a <mark className={styles.highlight}>process</mark> is
            basically like a program in execution with its own memory space,
            and it moves between four, no, five states: new, ready, running,
            waiting and terminated. Oh and pass the charger. A{' '}
            <mark className={styles.highlight}>thread</mark> is a lighter unit
            inside a process, and threads share code and data so switching
            between them is cheaper.
          </p>
        </section>

        <section className={styles.section} aria-label="Cleaned note">
          <h2 className={styles.sectionLabel}>Cleaned</h2>
          <div className={styles.body}>
            <h3 className={styles.noteSubheading}>Processes</h3>
            <ul className={styles.bulletList}>
              <li>
                A <mark className={styles.highlight}>process</mark> is a program
                in execution with its own memory space.
              </li>
              <li>
                Moves between five states: new, ready, running, waiting, and
                terminated.
              </li>
            </ul>

            <h3 className={styles.noteSubheading}>Threads</h3>
            <ul className={styles.bulletList}>
              <li>
                A <mark className={styles.highlight}>thread</mark> is a lighter
                unit inside a process.
              </li>
              <li>
                Threads share code and data, so switching between them is
                cheaper.
              </li>
            </ul>
          </div>
        </section>
      </main>

      <footer className={styles.actions}>
        <button
          type="button"
          className={styles.primaryButton}
          onClick={() => router.push(`/notes/${note.id}`)}
        >
          Replace note
        </button>
        <Link href={`/notes/${note.id}`} className={styles.secondaryButton}>
          Keep original
        </Link>
      </footer>
    </div>
  );
}
