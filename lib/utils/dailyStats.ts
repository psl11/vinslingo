// Daily-counter rollover, kept pure so it can be unit-tested.

export interface DailyCounters {
  statsDate: string | null;
  todayXp: number;
  todayMinutes: number;
  todayCardsStudied: number;
}

/**
 * Zero the daily counters when the stored day is stale, otherwise keep them.
 *
 * `statsDate` is deliberately separate from `lastStudyDate`: several store
 * actions stamp lastStudyDate, so using it for the rollover meant whichever
 * action ran second saw "same day" and accumulated onto the PREVIOUS day's
 * totals. Routing every counter write through this makes the rollover correct
 * regardless of call order, and even if the app never passed through a screen
 * that calls resetIfNewDay.
 */
export function rolledOver(current: DailyCounters, today: string): DailyCounters {
  const stale = current.statsDate !== today;
  return {
    statsDate: today,
    todayXp: stale ? 0 : current.todayXp,
    todayMinutes: stale ? 0 : current.todayMinutes,
    todayCardsStudied: stale ? 0 : current.todayCardsStudied,
  };
}
