#!/usr/bin/env npx tsx
/**
 * Unit tests for the pure learning logic: spaced repetition, answer matching
 * and cloze generation. These modules carry the pedagogy, so a regression here
 * silently degrades every exercise.
 *
 * Uses Node's built-in test runner — no extra dependencies.
 *   npm test
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { calculateSM2, getEstimatedIntervals, formatInterval, QUALITY_MAP } from '../lib/srs/sm2';
import { matchAnswer, normalizeForCompare } from '../lib/utils/fuzzyMatch';
import { canCloze, splitForCloze } from '../lib/utils/cloze';
import { generateUUID } from '../lib/utils/uuid';
import {
  MAX_STREAK_FREEZES,
  daysBetween,
  refillFreezes,
  resolveStreakOnOpen,
  streakAfterStudy,
  toLocalDateString,
  weekKey,
  addDaysToDateString,
} from '../lib/utils/streak';
import { parseReminderTime } from '../lib/utils/time';
import { rolledOver, type DailyCounters } from '../lib/utils/dailyStats';
import { computeLayout } from '../lib/utils/layout';

// ─── SM-2 ────────────────────────────────────────────────────────────
test('SM2: a failed answer resets repetitions and reviews again tomorrow', () => {
  const r = calculateSM2({ easeFactor: 2.5, interval: 30, repetitions: 5 }, 1);
  assert.equal(r.repetitions, 0);
  assert.equal(r.interval, 1);
});

test('SM2: first three correct answers follow 1 -> 6 -> interval*EF', () => {
  const first = calculateSM2({ repetitions: 0, interval: 0 }, 4);
  assert.equal(first.interval, 1);
  assert.equal(first.repetitions, 1);

  const second = calculateSM2({ repetitions: 1, interval: 1, easeFactor: 2.5 }, 4);
  assert.equal(second.interval, 6);
  assert.equal(second.repetitions, 2);

  const third = calculateSM2({ repetitions: 2, interval: 6, easeFactor: 2.5 }, 4);
  assert.equal(third.interval, Math.round(6 * 2.5));
  assert.equal(third.repetitions, 3);
});

test('SM2: ease factor never drops below 1.3', () => {
  let ef = 2.5;
  for (let i = 0; i < 20; i++) ef = calculateSM2({ easeFactor: ef, repetitions: 1, interval: 1 }, 0).easeFactor;
  assert.ok(ef >= 1.3, `ease factor fell to ${ef}`);
});

test('SM2: a harder answer never schedules further out than an easier one', () => {
  const card = { easeFactor: 2.5, interval: 10, repetitions: 3 };
  const hard = calculateSM2(card, QUALITY_MAP.hard).interval;
  const good = calculateSM2(card, QUALITY_MAP.good).interval;
  const easy = calculateSM2(card, QUALITY_MAP.easy).interval;
  assert.ok(hard <= good && good <= easy, `expected hard<=good<=easy, got ${hard},${good},${easy}`);
});

test('SM2: interval is floored at 1 day even with corrupt stored data', () => {
  // interval 0 with repetitions >= 2 would otherwise yield 0 -> "due now" forever
  const r = calculateSM2({ easeFactor: 2.5, interval: 0, repetitions: 5 }, 5);
  assert.ok(r.interval >= 1, `interval was ${r.interval}`);
});

test('SM2: nextReviewAt is interval days in the future', () => {
  const r = calculateSM2({ repetitions: 1, interval: 1, easeFactor: 2.5 }, 4);
  const days = Math.round((r.nextReviewAt.getTime() - Date.now()) / 86_400_000);
  assert.equal(days, r.interval);
});

test('SM2: estimated intervals are shown for every answer button', () => {
  const est = getEstimatedIntervals({ easeFactor: 2.5, interval: 6, repetitions: 2 });
  for (const k of ['again', 'hard', 'good', 'easy'] as const) {
    assert.ok(Number.isFinite(est[k]) && est[k] >= 1, `${k} -> ${est[k]}`);
  }
});

test('formatInterval renders human units', () => {
  assert.equal(formatInterval(0), 'ahora');
  assert.equal(formatInterval(1), '1d');
  assert.equal(formatInterval(3), '3d');
  assert.equal(formatInterval(14), '2sem');
  assert.equal(formatInterval(60), '2m');
  assert.equal(formatInterval(365), '1a');
});

// ─── Answer matching ─────────────────────────────────────────────────
test('normalizeForCompare folds iOS smart apostrophes to ASCII', () => {
  // Regression: this regex was accidentally written with two ASCII apostrophes,
  // making it a no-op, so iOS answers were marked wrong.
  assert.equal(normalizeForCompare('haven’t'), "haven't");
  assert.equal(normalizeForCompare('‘quoted’'), "'quoted'");
  assert.equal(normalizeForCompare('“double”'), '"double"');
});

test('normalizeForCompare lowercases, trims and collapses whitespace', () => {
  assert.equal(normalizeForCompare('  Make   A   Decision '), 'make a decision');
});

test('matchAnswer: an iOS-typed apostrophe still counts as exact', () => {
  assert.equal(matchAnswer('haven’t', "haven't").result, 'exact');
});

test('matchAnswer: exact, close (typo) and wrong', () => {
  assert.equal(matchAnswer('abandon', 'abandon').result, 'exact');
  assert.equal(matchAnswer('abandom', 'abandon').result, 'close');
  assert.equal(matchAnswer('elephant', 'abandon').result, 'wrong');
});

test('matchAnswer: short answers tolerate fewer typos than long ones', () => {
  assert.equal(matchAnswer('cas', 'cat').result, 'close');  // len 3, 1 edit
  assert.equal(matchAnswer('dgs', 'cat').result, 'wrong');  // 2+ edits on a short word
});

test('matchAnswer: accepts any of several slash-separated answers', () => {
  assert.equal(matchAnswer('realizar', 'hacer / realizar').result, 'exact');
  assert.equal(matchAnswer('hacer', 'hacer / realizar').result, 'exact');
});

test('matchAnswer: parenthetical clarifications are not required', () => {
  assert.equal(matchAnswer('en realidad', 'en realidad (NO actualmente)').result, 'exact');
});

test('matchAnswer: casing and padding are ignored', () => {
  assert.equal(matchAnswer('  ABANDON  ', 'abandon').result, 'exact');
});

// ─── Cloze ───────────────────────────────────────────────────────────
test('canCloze requires the word to appear as a whole word', () => {
  assert.equal(canCloze('abandon', 'They had to abandon the ship.'), true);
  assert.equal(canCloze('Abandon', 'they abandon it'), true, 'should be case-insensitive');
  assert.equal(canCloze('cat', 'The category was wrong.'), false, 'must respect word boundaries');
  assert.equal(canCloze('go', 'She went home early.'), false, 'irregular form -> fall back');
  assert.equal(canCloze('get up', 'I get up at six.'), true, 'multi-word entry');
});

test('canCloze is safe with empty or missing input', () => {
  assert.equal(canCloze('', 'a sentence'), false);
  assert.equal(canCloze('word', null), false);
  assert.equal(canCloze('word', undefined), false);
});

test('splitForCloze blanks every occurrence so the answer is not revealed', () => {
  const { before, after } = splitForCloze('I run every morning and run fast.', 'run');
  assert.equal(before, 'I ');
  assert.ok(!/\brun\b/i.test(before + after), 'the word leaked into the visible text');
});

test('splitForCloze keeps the surrounding text intact', () => {
  const { before, after } = splitForCloze('They had to abandon the ship.', 'abandon');
  assert.equal(before, 'They had to ');
  assert.equal(after, ' the ship.');
});

// ─── UUID ────────────────────────────────────────────────────────────
test('generateUUID returns distinct, well-formed v4 ids', () => {
  const ids = new Set(Array.from({ length: 500 }, generateUUID));
  assert.equal(ids.size, 500, 'collision in 500 ids');
  for (const id of ids) {
    assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  }
});

// ─── Streaks ─────────────────────────────────────────────────────────
test('toLocalDateString uses the local calendar date, not UTC', () => {
  // 00:30 local on the 5th must be the 5th, even though it may be the 4th UTC.
  const d = new Date(2026, 11, 5, 0, 30);
  assert.equal(toLocalDateString(d), '2026-12-05');
});

test('daysBetween counts whole days and survives month/year ends', () => {
  assert.equal(daysBetween('2026-12-05', '2026-12-05'), 0);
  assert.equal(daysBetween('2026-12-05', '2026-12-06'), 1);
  assert.equal(daysBetween('2026-11-30', '2026-12-01'), 1);
  assert.equal(daysBetween('2026-12-31', '2027-01-01'), 1);
  assert.equal(daysBetween('2026-12-06', '2026-12-05'), -1);
});

test('daysBetween is unaffected by DST shifts', () => {
  // Spain springs forward on 2026-03-29; the gap is still one day.
  assert.equal(daysBetween('2026-03-28', '2026-03-29'), 1);
  assert.equal(daysBetween('2026-03-29', '2026-03-30'), 1);
});

test('streak survives when you studied today or yesterday', () => {
  const intact = resolveStreakOnOpen({ currentStreak: 7, lastStudyDate: '2026-12-04', freezes: 2 }, '2026-12-05');
  assert.equal(intact.currentStreak, 7);
  assert.equal(intact.usedFreeze, false);
  assert.equal(intact.freezes, 2, 'no freeze should be spent');
});

test('one missed day spends a freeze and keeps the streak', () => {
  const r = resolveStreakOnOpen({ currentStreak: 10, lastStudyDate: '2026-12-03', freezes: 2 }, '2026-12-05');
  assert.equal(r.currentStreak, 10);
  assert.equal(r.usedFreeze, true);
  assert.equal(r.freezes, 1);
  assert.equal(r.broken, false);
});

test('one missed day with no freezes left breaks the streak', () => {
  const r = resolveStreakOnOpen({ currentStreak: 10, lastStudyDate: '2026-12-03', freezes: 0 }, '2026-12-05');
  assert.equal(r.currentStreak, 0);
  assert.equal(r.broken, true);
});

test('two or more missed days always break the streak, freezes or not', () => {
  const r = resolveStreakOnOpen({ currentStreak: 30, lastStudyDate: '2026-12-01', freezes: 2 }, '2026-12-05');
  assert.equal(r.currentStreak, 0);
  assert.equal(r.broken, true);
  assert.equal(r.freezes, 2, 'a freeze should not be wasted on an unsalvageable streak');
});

test('resolveStreakOnOpen is a no-op without history', () => {
  const r = resolveStreakOnOpen({ currentStreak: 0, lastStudyDate: null, freezes: 2 }, '2026-12-05');
  assert.equal(r.currentStreak, 0);
  assert.equal(r.broken, false);
});

test('streakAfterStudy increments only once per day', () => {
  assert.equal(streakAfterStudy(4, '2026-12-04', '2026-12-05'), 5, 'studied yesterday -> +1');
  assert.equal(streakAfterStudy(5, '2026-12-05', '2026-12-05'), 5, 'already studied today -> unchanged');
  assert.equal(streakAfterStudy(9, '2026-12-01', '2026-12-05'), 1, 'chain broken -> restart at 1');
  assert.equal(streakAfterStudy(0, null, '2026-12-05'), 1, 'first ever session');
});

test('freezes refill once per week and not within the same week', () => {
  const monday = new Date(2026, 11, 7);
  const friday = new Date(2026, 11, 11);
  const nextWeek = new Date(2026, 11, 14);

  const wk = weekKey(monday);
  assert.equal(weekKey(friday), wk, 'same ISO week');
  assert.notEqual(weekKey(nextWeek), wk, 'new ISO week');

  const spent = refillFreezes(wk, 0, friday);
  assert.equal(spent.freezes, 0, 'must not refill mid-week');

  const refilled = refillFreezes(wk, 0, nextWeek);
  assert.equal(refilled.freezes, MAX_STREAK_FREEZES);
  assert.equal(refilled.week, weekKey(nextWeek));
});

// ─── Reminder time parsing ───────────────────────────────────────────
test('parseReminderTime accepts valid HH:MM', () => {
  assert.deepEqual(parseReminderTime('08:00'), { hour: 8, minute: 0 });
  assert.deepEqual(parseReminderTime('21:30'), { hour: 21, minute: 30 });
  assert.deepEqual(parseReminderTime('9:05'), { hour: 9, minute: 5 });
  assert.deepEqual(parseReminderTime(' 18:15 '), { hour: 18, minute: 15 });
});

test('parseReminderTime falls back to 09:00 on invalid input', () => {
  for (const bad of ['', 'abc', '25:00', '12:99', '7', '7:5', '12-30', null as any, undefined as any]) {
    assert.deepEqual(parseReminderTime(bad), { hour: 9, minute: 0 }, `input: ${JSON.stringify(bad)}`);
  }
});

// ─── Streak freezes: full open -> study sequence ─────────────────────
// Regression: resolveStreakOnOpen spent a freeze but left lastStudyDate two
// days back, so the following streakAfterStudy saw a 2-day gap and reset the
// streak to 1. The freeze was consumed for nothing.
test('spending a freeze lets the next session CONTINUE the streak', () => {
  const today = '2026-12-06';
  const open = resolveStreakOnOpen({ currentStreak: 10, lastStudyDate: '2026-12-04', freezes: 2 }, today);
  assert.equal(open.usedFreeze, true);
  assert.equal(open.lastStudyDate, '2026-12-05', 'must be shifted to yesterday');

  const after = streakAfterStudy(open.currentStreak, open.lastStudyDate, today);
  assert.equal(after, 11, 'the streak must continue, not restart');
});

test('an intact streak keeps lastStudyDate untouched', () => {
  const r = resolveStreakOnOpen({ currentStreak: 7, lastStudyDate: '2026-12-05', freezes: 2 }, '2026-12-06');
  assert.equal(r.lastStudyDate, '2026-12-05');
  assert.equal(r.usedFreeze, false);
});

test('a broken streak keeps lastStudyDate untouched and restarts at 1 on study', () => {
  const today = '2026-12-06';
  const r = resolveStreakOnOpen({ currentStreak: 30, lastStudyDate: '2026-12-01', freezes: 0 }, today);
  assert.equal(r.broken, true);
  assert.equal(r.lastStudyDate, '2026-12-01');
  assert.equal(streakAfterStudy(r.currentStreak, r.lastStudyDate, today), 1);
});

test('addDaysToDateString handles month and year boundaries', () => {
  assert.equal(addDaysToDateString('2026-12-01', -1), '2026-11-30');
  assert.equal(addDaysToDateString('2027-01-01', -1), '2026-12-31');
  assert.equal(addDaysToDateString('2026-03-01', -1), '2026-02-28');
  assert.equal(addDaysToDateString('2026-12-06', 1), '2026-12-07');
});

test('addDaysToDateString is correct across a DST spring-forward', () => {
  // Spain: 2026-03-29 loses an hour. Naive ms arithmetic would land on the 28th.
  assert.equal(addDaysToDateString('2026-03-29', -1), '2026-03-28');
  assert.equal(addDaysToDateString('2026-03-28', 1), '2026-03-29');
});

// ─── Daily counter rollover ──────────────────────────────────────────
// Regression: the rollover used lastStudyDate, which addXp stamps before
// addStudyTime/addCardsStudied run — so those two saw "same day" and added
// onto YESTERDAY's totals on the first session of a new day.
const counters = (over: Partial<DailyCounters> = {}): DailyCounters => ({
  statsDate: '2026-12-05', todayXp: 50, todayMinutes: 12, todayCardsStudied: 20, ...over,
});

test('counters carry over within the same day', () => {
  const r = rolledOver(counters(), '2026-12-05');
  assert.deepEqual(r, { statsDate: '2026-12-05', todayXp: 50, todayMinutes: 12, todayCardsStudied: 20 });
});

test('counters all reset on a new day', () => {
  const r = rolledOver(counters(), '2026-12-06');
  assert.deepEqual(r, { statsDate: '2026-12-06', todayXp: 0, todayMinutes: 0, todayCardsStudied: 0 });
});

test('counters reset when no day was ever stored', () => {
  const r = rolledOver(counters({ statsDate: null }), '2026-12-06');
  assert.equal(r.todayXp, 0);
  assert.equal(r.statsDate, '2026-12-06');
});

test('three sequential writes on a new day accumulate from zero, not from yesterday', () => {
  const today = '2026-12-06';
  let state = counters(); // yesterday: 50 XP, 12 min, 20 cards

  // addXp(30)
  let base = rolledOver(state, today);
  state = { ...base, todayXp: base.todayXp + 30 };
  // addStudyTime(5)
  base = rolledOver(state, today);
  state = { ...base, todayMinutes: base.todayMinutes + 5 };
  // addCardsStudied(8)
  base = rolledOver(state, today);
  state = { ...base, todayCardsStudied: base.todayCardsStudied + 8 };

  assert.deepEqual(state, {
    statsDate: today, todayXp: 30, todayMinutes: 5, todayCardsStudied: 8,
  }, "yesterday's totals leaked into today");
});

// ─── Adaptive layout ─────────────────────────────────────────────────
// Representative viewports. These are generic tiers, not any one device: the
// point is that a narrow/short screen stays single-column and compact, and a
// wide one caps and centres the content instead of stretching it.
test('a narrow, short cover-style screen stays compact and tightens the header', () => {
  const l = computeLayout(360, 480);
  assert.equal(l.sizeClass, 'compact');
  assert.equal(l.columns, 1);
  assert.equal(l.isShort, true);
  assert.equal(l.headerTop, 8, 'a short screen with no inset gets a tight header');
  assert.equal(l.contentMaxWidth, 360, 'compact uses the full width');
});

test('an ordinary phone is compact but not short', () => {
  const l = computeLayout(390, 844);
  assert.equal(l.sizeClass, 'compact');
  assert.equal(l.isWide, false);
  assert.equal(l.isShort, false);
  assert.equal(l.headerTop, 16);
  assert.equal(l.contentMaxWidth, 390);
});

test('an unfolded / tablet-width screen caps and centres the content', () => {
  const l = computeLayout(820, 1180);
  assert.equal(l.sizeClass, 'medium');
  assert.equal(l.isWide, true);
  assert.ok(l.contentMaxWidth < 820, 'content must be capped, not stretched');
  assert.equal(l.columns, 2);
});

test('a very wide screen goes to three columns', () => {
  const l = computeLayout(1024, 1366);
  assert.equal(l.sizeClass, 'expanded');
  assert.equal(l.columns, 3);
  assert.equal(l.contentMaxWidth, 760);
});

test('content is never capped below the viewport width', () => {
  for (const w of [320, 360, 390, 430, 599, 600, 768, 900, 1024, 1280]) {
    const l = computeLayout(w, 900);
    assert.ok(l.contentMaxWidth <= Math.max(w, 760), `width ${w}`);
    assert.ok(l.contentMaxWidth > 0, `width ${w}`);
  }
});

test('breakpoint edges are stable', () => {
  assert.equal(computeLayout(599, 900).sizeClass, 'compact');
  assert.equal(computeLayout(600, 900).sizeClass, 'medium');
  assert.equal(computeLayout(899, 900).sizeClass, 'medium');
  assert.equal(computeLayout(900, 900).sizeClass, 'expanded');
});

test('a landscape phone is wide enough to cap but short enough to tighten', () => {
  const l = computeLayout(844, 390);
  assert.equal(l.isWide, true);
  assert.equal(l.isShort, true);
  assert.equal(l.headerTop, 8);
});

// ─── iPhone Duo reference viewports ──────────────────────────────────
// Developer-reported point sizes (not Apple-documented): outer 466x678,
// inner 669x951 (alt. estimate 626x890), inner rotated 951x669.
test('Duo outer display: phone-like single column', () => {
  const l = computeLayout(466, 678);
  assert.equal(l.sizeClass, 'compact');
  assert.equal(l.columns, 1);
  assert.equal(l.isShort, false);
  assert.equal(l.cardMaxWidth, 466);
});

test('Duo inner display (both reported sizes) is medium: capped, two columns', () => {
  for (const [w, h] of [[669, 951], [626, 890]]) {
    const l = computeLayout(w, h);
    assert.equal(l.sizeClass, 'medium', `${w}x${h}`);
    assert.equal(l.columns, 2, `${w}x${h}`);
    assert.ok(l.contentMaxWidth <= w, `${w}x${h}`);
  }
});

test('Duo inner rotated: wide but cards keep a card shape', () => {
  const l = computeLayout(951, 669);
  assert.equal(l.sizeClass, 'expanded');
  assert.equal(l.isShort, false);
  assert.equal(l.cardMaxWidth, 560, 'a 760pt-wide flashcard would read as a banner');
});

// ─── Safe-area driven padding ────────────────────────────────────────
test('header clears the real top inset (Dynamic Island) with breathing room', () => {
  const l = computeLayout(393, 852, { top: 59, right: 0, bottom: 34, left: 0 });
  assert.equal(l.headerTop, 75, 'old hardcoded 60 cleared a 59pt inset by just 1pt');
});

test('a right-edge status bar (Duo outer, iOS 27.1 SDK) pads the right side', () => {
  const l = computeLayout(466, 678, { top: 0, right: 44, bottom: 20, left: 0 });
  assert.equal(l.headerTop, 16, 'no top inset -> no wasted top gap');
  assert.equal(l.padRight, l.gutter + 44);
  assert.equal(l.padLeft, l.gutter);
});

test('iOS tab screens: the system insets the top, so it is not added twice', () => {
  const insets = { top: 59, right: 0, bottom: 34, left: 0 };
  assert.equal(computeLayout(393, 852, insets, { systemInsetsTop: true }).headerTop, 16);
  assert.equal(computeLayout(393, 852, insets).headerTop, 75, 'Android still pads it');
});

test('Duo inner display with the system rail on the trailing edge pads the right', () => {
  // Expo: with the iOS 27.1 SDK the vertical bar needs an 84pt trailing inset.
  const l = computeLayout(669, 951, { top: 0, right: 84, bottom: 20, left: 0 }, { systemInsetsTop: true });
  assert.equal(l.padRight, l.gutter + 84);
  assert.equal(l.padLeft, l.gutter);
  assert.equal(l.headerTop, 16);
});

test('a left inset (landscape notch) is always padded', () => {
  const l = computeLayout(951, 669, { top: 0, right: 0, bottom: 21, left: 59 });
  assert.equal(l.padLeft, l.gutter + 59);
});
