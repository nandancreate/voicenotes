'use client';

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import styles from './MicButton3D.module.css';

const MicButton3DCanvas = dynamic(() => import('./MicButton3DCanvas'), {
  ssr: false,
  loading: () => (
    <span className={styles.fallbackCircle} aria-hidden="true">
      <span className={styles.fallbackDot} />
    </span>
  ),
});

interface MicButton3DProps {
  label: string;
  isListening?: boolean;
  pulseSignal?: number;
  size?: 'md' | 'lg';
  disabled?: boolean;
  onClick: () => void;
}

function hasWebGLSupport(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      canvas.getContext('webgl2') || canvas.getContext('webgl'),
    );
  } catch {
    return false;
  }
}

export function MicButton3D({
  label,
  isListening = false,
  pulseSignal = 0,
  size = 'md',
  disabled = false,
  onClick,
}: MicButton3DProps) {
  const [use3D, setUse3D] = useState(false);

  useEffect(() => {
    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => {
      setUse3D(!motionQuery.matches && hasWebGLSupport());
    };
    update();
    motionQuery.addEventListener('change', update);
    return () => motionQuery.removeEventListener('change', update);
  }, []);

  return (
    <button
      type="button"
      className={`${styles.button} ${size === 'lg' ? styles.sizeLg : styles.sizeMd}`}
      aria-label={label}
      aria-pressed={isListening}
      disabled={disabled}
      onClick={onClick}
    >
      {use3D ? (
        <MicButton3DCanvas
          isListening={isListening}
          pulseSignal={pulseSignal}
        />
      ) : (
        <span className={styles.fallbackCircle} aria-hidden="true">
          <span
            className={
              isListening ? styles.fallbackSquare : styles.fallbackDot
            }
          />
        </span>
      )}
    </button>
  );
}
