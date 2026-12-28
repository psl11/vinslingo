import { runQuery, runStatement, getOne } from './client';
import { generateUUID } from '../utils/uuid';
import { calculateMasteryLevel } from '../services/progressLogic';
import type { PersistedFsrsState, ReviewLogRow } from '../srs/fsrs';

// ============================================
// VOCABULARY QUERIES
// ============================================

export interface VocabularyItem {
  id: string;
  word: string;
  translation: string;
  pronunciation?: string;
  pronunciation_es?: string;
  audio_url?: string;
  part_of_speech?: string;
  cefr_level: string;
  category?: string;
  frequency_rank?: number;
  example_sentence?: string;
  example_translation?: string;
  example_sentence_2?: string;
  example_translation_2?: string;
  song_lyric?: string;
  song_lyric_translation?: string;
  song_title?: string;
  song_artist?: string;
  anchor_type?: string;
  anchor_year?: number;
  formal_synonym?: string;
  separability?: string;
}

// ============================================
// USER VOCABULARY QUERIES
// ============================================

export interface UserVocabulary {
  id: string;
  vocabulary_id: string;
  // Columnas SM-2 (vestigiales durante la migración; ver docs/fsrs-migration.md)
  ease_factor: number;
  interval_days: number;
  repetitions: number;
  next_review_at?: number;
  last_reviewed_at?: number;
  times_correct: number;
  times_incorrect: number;
  mastery_level: number;
  needs_sync: number;
  // Estado FSRS
  stability?: number;
  difficulty?: number;
  elapsed_days?: number;
  scheduled_days?: number;
  learning_steps?: number;
  reps?: number;
  lapses?: number;
  fsrs_state?: number;
  due?: number;
  last_review?: number;
}

export async function getUserVocabulary(vocabularyId: string): Promise<UserVocabulary | null> {
  return getOne<UserVocabulary>(
    'SELECT * FROM user_vocabulary WHERE vocabulary_id = ?',
    [vocabularyId]
  );
}

export async function updateUserVocabularyAfterReview(
  vocabularyId: string,
  data: {
    state: PersistedFsrsState; // nuevo estado FSRS de la tarjeta
    isCorrect: boolean; // derivado de la etiqueta (quality !== 'again'), no del número
    log: ReviewLogRow; // repaso a registrar en review_log
  }
): Promise<void> {
  const now = Date.now();
  const { state, isCorrect, log } = data;
  const masteryLevel = calculateMasteryLevel(state.reps, state.stability);
  const userVocab = await getUserVocabulary(vocabularyId);

  // next_review_at = due y repetitions = reps se mantienen sincronizados para
  // que el filtro/orden de getDueVocabulary (por next_review_at) siga
  // funcionando hasta el paso 6. Ver docs/fsrs-migration.md.
  if (!userVocab) {
    const id = generateUUID();
    // OR REPLACE: si entre la lectura y este insert la descarga ha creado la fila
    // (hay una por palabra), manda el repaso recién hecho en vez de dar error.
    await runStatement(
      `INSERT OR REPLACE INTO user_vocabulary (
        id, vocabulary_id,
        stability, difficulty, elapsed_days, scheduled_days, learning_steps,
        reps, lapses, fsrs_state, due, last_review,
        repetitions, next_review_at, last_reviewed_at,
        times_correct, times_incorrect, mastery_level, updated_at, needs_sync
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      [
        id, vocabularyId,
        state.stability, state.difficulty, state.elapsed_days, state.scheduled_days, state.learning_steps,
        state.reps, state.lapses, state.state, state.due, state.last_review,
        state.reps, state.due, state.last_review,
        isCorrect ? 1 : 0, isCorrect ? 0 : 1, masteryLevel, now,
      ]
    );
  } else {
    const timesCorrect = userVocab.times_correct + (isCorrect ? 1 : 0);
    const timesIncorrect = userVocab.times_incorrect + (isCorrect ? 0 : 1);
    await runStatement(
      `UPDATE user_vocabulary SET
        stability = ?, difficulty = ?, elapsed_days = ?, scheduled_days = ?, learning_steps = ?,
        reps = ?, lapses = ?, fsrs_state = ?, due = ?, last_review = ?,
        repetitions = ?, next_review_at = ?, last_reviewed_at = ?,
        times_correct = ?, times_incorrect = ?, mastery_level = ?, updated_at = ?, needs_sync = 1
      WHERE vocabulary_id = ?`,
      [
        state.stability, state.difficulty, state.elapsed_days, state.scheduled_days, state.learning_steps,
        state.reps, state.lapses, state.state, state.due, state.last_review,
        state.reps, state.due, state.last_review,
        timesCorrect, timesIncorrect, masteryLevel, now, vocabularyId,
      ]
    );
  }

  // Log del repaso (append-only), base para optimizar parámetros FSRS a futuro.
  await runStatement(
    `INSERT INTO review_log (
      id, vocabulary_id, rating, state, due, stability, difficulty,
      elapsed_days, scheduled_days, review, review_duration_ms, needs_sync
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
    [
      generateUUID(), vocabularyId, log.rating, log.state, log.due, log.stability, log.difficulty,
      log.elapsed_days, log.scheduled_days, log.review, log.review_duration_ms,
    ]
  );
}

// ============================================
// SYNC QUERIES
// ============================================

export async function addToSyncQueue(
  tableName: string,
  recordId: string,
  action: 'INSERT' | 'UPDATE' | 'DELETE',
  payload?: object
): Promise<void> {
  await runStatement(
    `INSERT INTO sync_queue (table_name, record_id, action, payload) VALUES (?, ?, ?, ?)`,
    [tableName, recordId, action, payload ? JSON.stringify(payload) : null]
  );
}

// ============================================
// GAP-FILL EXERCISE QUERIES
// ============================================

export interface GapFillExercise {
  id: string;
  sentence: string;
  answer: string;
  options: string; // JSON array
  explanation: string;
  explanation_es: string;
  cefr_level: string;
  category: string;
  difficulty: number;
  source: string;
  base_word?: string;
  context_sentence?: string;
  is_official?: number;
  answer_es?: string;
}

export async function getGapFillExercises(
  category: string,
  limit: number = 15,
  cefrLevels?: string[],
  sourceFilter: 'all' | 'official' | 'custom' = 'all'
): Promise<GapFillExercise[]> {
  // Build source condition
  const sourceCondition =
    sourceFilter === 'official' ? ' AND g.is_official = 1' :
    sourceFilter === 'custom'   ? ' AND (g.is_official = 0 OR g.is_official IS NULL)' :
    '';

  if (cefrLevels && cefrLevels.length > 0) {
    const placeholders = cefrLevels.map(() => '?').join(', ');
    return runQuery<GapFillExercise>(
      `SELECT g.* FROM gap_fill_exercises g
       LEFT JOIN user_gap_fill ug ON g.id = ug.exercise_id
       WHERE g.category = ? AND g.cefr_level IN (${placeholders})${sourceCondition}
       ORDER BY COALESCE(ug.times_correct, 0) ASC, RANDOM()
       LIMIT ?`,
      [category, ...cefrLevels, limit]
    );
  }
  return runQuery<GapFillExercise>(
    `SELECT g.* FROM gap_fill_exercises g
     LEFT JOIN user_gap_fill ug ON g.id = ug.exercise_id
     WHERE g.category = ?${sourceCondition}
     ORDER BY COALESCE(ug.times_correct, 0) ASC, RANDOM()
     LIMIT ?`,
    [category, limit]
  );
}

export async function updateGapFillProgress(
  exerciseId: string,
  isCorrect: boolean
): Promise<void> {
  const now = Date.now();
  const existing = await getOne<{ id: string }>(
    'SELECT id FROM user_gap_fill WHERE exercise_id = ?',
    [exerciseId]
  );
  if (existing) {
    const field = isCorrect ? 'times_correct' : 'times_incorrect';
    await runStatement(
      `UPDATE user_gap_fill SET ${field} = ${field} + 1, last_attempted_at = ?, last_correct = ? WHERE exercise_id = ?`,
      [now, isCorrect ? 1 : 0, exerciseId]
    );
  } else {
    const id = generateUUID();
    await runStatement(
      `INSERT INTO user_gap_fill (id, exercise_id, times_correct, times_incorrect, last_attempted_at, last_correct)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, exerciseId, isCorrect ? 1 : 0, isCorrect ? 0 : 1, now, isCorrect ? 1 : 0]
    );
  }
}

// Error pendiente = el ÚLTIMO intento fue un fallo; al acertarlo deja de estarlo.
// (Antes contaba cualquier fallo de la historia y la lista no se vaciaba nunca.)
// last_correct es NULL en lo respondido antes de existir la columna: ahí decide
// si pesan más los fallos que los aciertos.
const PENDING_MISTAKE =
  '(CASE WHEN ug.last_correct IS NULL THEN ug.times_incorrect > ug.times_correct ELSE ug.last_correct = 0 END)';

export async function getGapFillMistakes(
  limit: number = 20
): Promise<GapFillExercise[]> {
  return runQuery<GapFillExercise>(
    `SELECT g.* FROM gap_fill_exercises g
     INNER JOIN user_gap_fill ug ON g.id = ug.exercise_id
     WHERE ${PENDING_MISTAKE}
     ORDER BY (ug.times_incorrect - ug.times_correct) DESC, ug.last_attempted_at DESC
     LIMIT ?`,
    [limit]
  );
}

export async function getGapFillMistakeCount(): Promise<number> {
  const result = await getOne<{ count: number }>(
    `SELECT COUNT(DISTINCT ug.exercise_id) as count
     FROM user_gap_fill ug
     INNER JOIN gap_fill_exercises g ON g.id = ug.exercise_id
     WHERE ${PENDING_MISTAKE}`,
    []
  );
  return result?.count ?? 0;
}

export async function getPendingSyncItems(): Promise<any[]> {
  return runQuery(
    'SELECT * FROM sync_queue WHERE synced_at IS NULL ORDER BY created_at ASC',
    []
  );
}
