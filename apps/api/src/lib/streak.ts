import type { Streak } from '@voicenotes/shared';

const DAY_MS = 24 * 60 * 60 * 1000;

function dayToOrdinal(day: string): number {
  const [year, month, date] = day.split('-').map(Number);
  return Math.floor(
    Date.UTC(year ?? 1970, (month ?? 1) - 1, date ?? 1) / DAY_MS,
  );
}

/** Ordinal of the Monday of the week containing the given day ordinal. */
function mondayOfWeekOrdinal(ordinal: number): number {
  const utcDay = new Date(ordinal * DAY_MS).getUTCDay();
  return ordinal - ((utcDay + 6) % 7);
}

/**
 * Streak from activity days ('YYYY-MM-DD'). One missed day per calendar
 * week (Monday-Sunday) is forgiven inside a run. `today` is supplied by
 * the caller in the student's own time zone.
 */
export function computeStreak(days: string[], today: string): Streak {
  const todayOrdinal = dayToOrdinal(today);
  const ordinals = [...new Set(days.map(dayToOrdinal))]
    .filter((ordinal) => ordinal <= todayOrdinal)
    .sort((a, b) => a - b);

  if (ordinals.length === 0) {
    return { current: 0, best: 0, activeToday: false };
  }

  let best = 0;
  let runStart = ordinals[0] ?? todayOrdinal;
  let previous = ordinals[0] ?? todayOrdinal;
  let forgivenWeeks = new Set<number>();
  let runLength = 1;
  best = Math.max(best, runLength);

  for (let i = 1; i < ordinals.length; i += 1) {
    const current = ordinals[i] ?? previous;
    const missed = current - previous - 1;
    if (missed === 0) {
      runLength = current - runStart + 1;
    } else if (
      missed === 1 &&
      !forgivenWeeks.has(mondayOfWeekOrdinal(previous + 1))
    ) {
      forgivenWeeks.add(mondayOfWeekOrdinal(previous + 1));
      runLength = current - runStart + 1;
    } else {
      runStart = current;
      forgivenWeeks = new Set<number>();
      runLength = 1;
    }
    previous = current;
    best = Math.max(best, runLength);
  }

  const last = ordinals[ordinals.length - 1] ?? todayOrdinal;
  const sinceLast = todayOrdinal - last;
  let current = 0;
  if (sinceLast === 0 || sinceLast === 1) {
    current = runLength;
  } else if (
    sinceLast === 2 &&
    !forgivenWeeks.has(mondayOfWeekOrdinal(last + 1))
  ) {
    current = runLength;
  }

  return { current, best, activeToday: sinceLast === 0 };
}
