// Streak and day-boundary logic, kept pure (no React/RN) so it is unit-testable.
//
// All dates are LOCAL calendar dates (YYYY-MM-DD). Using UTC here would shift
// the day boundary for anyone not on UTC: at UTC+2 everything studied between
// local midnight and 02:00 would land on the previous day.

export const MAX_STREAK_FREEZES = 2;

export function toLocalDateString(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function todayString(): string {
  return toLocalDateString();
}

export function yesterdayString(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return toLocalDateString(d);
}

/** Whole days from `from` to `to` (both YYYY-MM-DD). Negative if `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  const a = Date.UTC(fy, fm - 1, fd);
  const b = Date.UTC(ty, tm - 1, td);
  return Math.round((b - a) / 86_400_000);
}

/** ISO-ish week key used to refill freezes once per week, e.g. "2026-W49". */
export function weekKey(date: Date = new Date()): string {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  // ISO weeks start Monday; shift so Sunday counts as day 7.
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((d.getTime() - yearStart) / 86_400_000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

export interface StreakInput {
  currentStreak: number;
  lastStudyDate: string | null;
  freezes: number;
}

export interface StreakResolution {
  currentStreak: number;
  freezes: number;
  usedFreeze: boolean;
  broken: boolean;
}

/**
 * Resolve the streak when the app is opened on a (possibly) later day, BEFORE
 * any studying happens. A single missed day can be absorbed by a "freeze" so a
 * long streak isn't lost to one busy day — the main reason people abandon
 * habit apps. Missing two or more days always breaks it.
 */
export function resolveStreakOnOpen(input: StreakInput, today = todayString()): StreakResolution {
  const { currentStreak, lastStudyDate, freezes } = input;

  if (!lastStudyDate || currentStreak <= 0) {
    return { currentStreak: Math.max(0, currentStreak), freezes, usedFreeze: false, broken: false };
  }

  const gap = daysBetween(lastStudyDate, today);

  // Studied today or yesterday (or a clock that moved backwards): intact.
  if (gap <= 1) {
    return { currentStreak, freezes, usedFreeze: false, broken: false };
  }

  // Exactly one missed day: spend a freeze if there is one.
  if (gap === 2 && freezes > 0) {
    return { currentStreak, freezes: freezes - 1, usedFreeze: true, broken: false };
  }

  return { currentStreak: 0, freezes, usedFreeze: false, broken: true };
}

/** New streak value after studying today. */
export function streakAfterStudy(currentStreak: number, lastStudyDate: string | null, today = todayString()): number {
  if (lastStudyDate === today) return Math.max(1, currentStreak); // already counted today
  if (lastStudyDate && daysBetween(lastStudyDate, today) === 1) return currentStreak + 1;
  return 1; // first ever, or the chain was broken
}

/** Freezes available this week, refilling once per ISO week. */
export function refillFreezes(
  storedWeek: string | null,
  freezes: number,
  now: Date = new Date()
): { freezes: number; week: string } {
  const week = weekKey(now);
  if (storedWeek !== week) return { freezes: MAX_STREAK_FREEZES, week };
  return { freezes, week };
}
