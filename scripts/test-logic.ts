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
