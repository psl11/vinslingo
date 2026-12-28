import { supabase } from '../supabase';
import { runQuery, runStatement } from '../database/client';
import { getStudyStats, StudyStats, addToSyncQueue } from '../database/queries';
import * as Network from 'expo-network';
import { computeStreakUpdate, calculateMasteryLevel } from './progressLogic';
import { useUserStore } from '../../stores/useUserStore';
import { resolveServerStreak } from './lastStudyService';
import { fetchAllPages } from '../utils/fetchAllPages';
import type { PersistedFsrsState } from '../srs/fsrs';

export { computeStreakUpdate, calculateMasteryLevel };
export type { StreakUpdateInput, StreakUpdateResult } from './progressLogic';

async function isOnline(): Promise<boolean> {
  try {
    const state = await Network.getNetworkStateAsync();
    return !!(state.isConnected && state.isInternetReachable);
  } catch {
    return false;
  }
}

export interface UserProgress {
  totalXp: number;
  wordsStudied: number;
  wordsLearning: number;
  wordsMastered: number;
  currentStreak: number;
  longestStreak: number;
  accuracy: number;
  todayXp: number;
  todayCards: number;
}

// Sync a single vocabulary progress to Supabase (estado FSRS)
export async function syncVocabularyProgress(
  vocabularyId: string,
  data: {
    state: PersistedFsrsState;
    isCorrect: boolean;
  }
): Promise<void> {
  const { state, isCorrect } = data;
  const dueISO = new Date(state.due).toISOString();
  const lastReviewISO = state.last_review ? new Date(state.last_review).toISOString() : null;
  const masteryLevel = calculateMasteryLevel(state.reps, state.stability);

  // Columnas FSRS + columnas de compat (next_review_at = due, repetitions =
  // reps) para que las consultas por next_review_at sigan funcionando.
  const fsrsCols = {
    stability: state.stability,
    difficulty: state.difficulty,
    elapsed_days: state.elapsed_days,
    scheduled_days: state.scheduled_days,
    learning_steps: state.learning_steps,
    reps: state.reps,
    lapses: state.lapses,
    fsrs_state: state.state,
    due: dueISO,
    last_review: lastReviewISO,
    repetitions: state.reps,
    next_review_at: dueISO,
    mastery_level: masteryLevel,
  };

  // Encolar para más tarde. Se usa tanto en el atajo de "sin red" como en el
  // catch: el repaso ya está guardado en local, esto solo es la subida.
  const queueForLater = async () => {
    try {
      await addToSyncQueue('user_vocabulary', vocabularyId, 'UPDATE', {
        vocabulary_id: vocabularyId,
        ...fsrsCols,
        last_reviewed_at: new Date().toISOString(),
        times_correct_delta: isCorrect ? 1 : 0,
        times_incorrect_delta: isCorrect ? 0 : 1,
      });
      console.log('📥 Queued vocabulary progress for later sync');
    } catch (queueError) {
      console.error('❌ Failed to queue sync:', queueError);
    }
  };

  // Atajo sin red: ni lo intentamos. Importa porque `supabase.auth.getUser()`
  // hace petición de RED (valida el token contra el servidor), y en una wifi de
  // avión o un portal cautivo no falla rápido: se queda colgada hasta el timeout.
  if (!(await isOnline())) {
    await queueForLater();
    return;
  }

  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      console.log('⚠️ No authenticated user, skipping Supabase sync');
      await queueForLater();
      return;
    }

    // Check if record exists in Supabase
    const { data: existing } = await supabase
      .from('user_vocabulary')
      .select('id, times_correct, times_incorrect')
      .eq('user_id', user.id)
      .eq('vocabulary_id', vocabularyId)
      .single();

    const now = new Date().toISOString();

    if (existing) {
      const { error } = await supabase
        .from('user_vocabulary')
        .update({
          ...fsrsCols,
          last_reviewed_at: now,
          times_correct: existing.times_correct + (isCorrect ? 1 : 0),
          times_incorrect: existing.times_incorrect + (isCorrect ? 0 : 1),
          updated_at: now,
        })
        .eq('id', existing.id);

      if (error) throw error;
      console.log('☁️ Updated vocabulary progress in Supabase');
    } else {
      const { error } = await supabase
        .from('user_vocabulary')
        .insert({
          user_id: user.id,
          vocabulary_id: vocabularyId,
          ...fsrsCols,
          last_reviewed_at: now,
          times_correct: isCorrect ? 1 : 0,
          times_incorrect: isCorrect ? 0 : 1,
        });

      if (error) throw error;
      console.log('☁️ Inserted vocabulary progress in Supabase');
    }
  } catch (error) {
    console.error('❌ Error syncing to Supabase, queuing for later:', error);
    await queueForLater();
  }
}

// Sube a Supabase los repasos de review_log pendientes (needs_sync=1).
// Idempotente: usa el id local como PK con ignoreDuplicates, así un reintento
// tras un fallo a mitad no duplica repasos. Pensada para llamarse tras cada
// repaso (barata: normalmente 1 fila) — si estuvo offline, arrastra el backlog.
export async function syncPendingReviewLogs(): Promise<number> {
  // Sin red no se intenta: las filas ya están con needs_sync=1 y se reintentan
  // solas en el próximo repaso con conexión. Ver el comentario de `queueForLater`
  // sobre por qué `getUser()` sin red es caro y no barato.
  if (!(await isOnline())) return 0;
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return 0;

    const pending = await runQuery<{
      id: string;
      vocabulary_id: string;
      rating: number;
      state: number;
      due: number | null;
      stability: number | null;
      difficulty: number | null;
      elapsed_days: number | null;
      scheduled_days: number | null;
      review: number;
      review_duration_ms: number | null;
    }>('SELECT * FROM review_log WHERE needs_sync = 1 ORDER BY review ASC LIMIT 200');

    if (pending.length === 0) return 0;

    const rows = pending.map((r) => ({
      id: r.id,
      user_id: user.id,
      vocabulary_id: r.vocabulary_id,
      rating: r.rating,
      state: r.state,
      due: r.due != null ? new Date(r.due).toISOString() : null,
      stability: r.stability,
      difficulty: r.difficulty,
      elapsed_days: r.elapsed_days,
      scheduled_days: r.scheduled_days,
      review: new Date(r.review).toISOString(),
      review_duration_ms: r.review_duration_ms,
    }));

    const { error } = await supabase
      .from('review_log')
      .upsert(rows, { onConflict: 'id', ignoreDuplicates: true });
    if (error) throw error;

    const placeholders = pending.map(() => '?').join(', ');
    await runStatement(
      `UPDATE review_log SET needs_sync = 0 WHERE id IN (${placeholders})`,
      pending.map((r) => r.id)
    );
    console.log(`☁️ Synced ${pending.length} review log(s)`);
    return pending.length;
  } catch (error) {
    // Sin cola aparte: las filas siguen con needs_sync=1 y se reintentan en el
    // próximo repaso con conexión.
    console.log('⚠️ review_log sync deferred:', error);
    return 0;
  }
}

// Update user XP in Supabase profiles
export async function addUserXp(xpAmount: number): Promise<void> {
  // Sin red: el XP ya está sumado en el store local (que se persiste) y
  // `saveStudySession` lo encola para subirlo. Aquí solo evitamos la llamada.
  if (!(await isOnline())) return;
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    // Intento 1: RPC atómico (ver supabase/migrations/001_increment_xp.sql).
    // Evita la carrera del patrón leer-luego-escribir si hay dos sesiones a la vez.
    const { error: rpcError } = await supabase.rpc('increment_xp', { amount: xpAmount });
    if (!rpcError) {
      console.log(`☁️ Updated XP atomically (+${xpAmount})`);
      return;
    }

    // Fallback si el RPC no está desplegado aún: leer-luego-escribir.
    const { data: profile } = await supabase
      .from('profiles')
      .select('total_xp')
      .eq('id', user.id)
      .single();

    const currentXp = profile?.total_xp || 0;
    const newXp = currentXp + xpAmount;

    // Update XP
    const { error } = await supabase
      .from('profiles')
      .update({
        total_xp: newXp,
        updated_at: new Date().toISOString(),
      })
      .eq('id', user.id);

    if (error) throw error;
    console.log(`☁️ Updated XP: ${currentXp} → ${newXp} (+${xpAmount})`);
  } catch (error) {
    console.error('❌ Error updating XP:', error);
  }
}

// Get complete user progress (offline-first: tries Supabase, falls back to local SQLite)
export async function getUserProgress(): Promise<UserProgress | null> {
  try {
    const online = await isOnline();

    if (online) {
      try {
        return await getUserProgressFromSupabase();
      } catch (err) {
        console.log('📊 Supabase failed, falling back to local:', err);
      }
    }

    // Offline or Supabase failed — read from local SQLite
    return await getUserProgressFromLocal();
  } catch (error) {
    console.error('❌ Error getting user progress:', error);
    return null;
  }
}

async function getUserProgressFromSupabase(): Promise<UserProgress | null> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: profile } = await supabase
    .from('profiles')
    .select('total_xp, current_streak, longest_streak')
    .eq('id', user.id)
    .single();

  // Paginado: sin esto las estadísticas se quedaban en 1000 palabras. Si falla,
  // getUserProgress cae a los datos locales en vez de enseñar ceros.
  const stats = await fetchAllPages<{
    mastery_level: number;
    times_correct: number;
    times_incorrect: number;
  }>((from, to) =>
    supabase
      .from('user_vocabulary')
      .select('mastery_level, times_correct, times_incorrect')
      .eq('user_id', user.id)
      .order('id', { ascending: true })
      .range(from, to)
  );
  const totalWords = stats.length;
  const wordsLearning = stats.filter(v => v.mastery_level === 1).length;
  const wordsMastered = stats.filter(v => v.mastery_level >= 3).length;

  const totalCorrect = stats.reduce((sum, v) => sum + (v.times_correct || 0), 0);
  const totalAttempts = stats.reduce((sum, v) => sum + (v.times_correct || 0) + (v.times_incorrect || 0), 0);
  const accuracy = totalAttempts > 0 ? Math.round((totalCorrect / totalAttempts) * 100) : 0;

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const { data: todayStats } = await supabase
    .from('user_vocabulary')
    .select('id')
    .eq('user_id', user.id)
    .gte('last_reviewed_at', today.toISOString());

  return {
    totalXp: profile?.total_xp || 0,
    wordsStudied: totalWords,
    wordsLearning,
    wordsMastered,
    currentStreak: await resolveServerStreak(user.id, profile?.current_streak || 0),
    longestStreak: profile?.longest_streak || 0,
    accuracy,
    todayXp: 0,
    todayCards: todayStats?.length || 0,
  };
}

async function getUserProgressFromLocal(): Promise<UserProgress> {
  const [totalResult] = await runQuery<{ count: number }>(
    'SELECT COUNT(*) as count FROM user_vocabulary'
  );
  const [learningResult] = await runQuery<{ count: number }>(
    'SELECT COUNT(*) as count FROM user_vocabulary WHERE mastery_level = 1'
  );
  const [masteredResult] = await runQuery<{ count: number }>(
    'SELECT COUNT(*) as count FROM user_vocabulary WHERE mastery_level >= 3'
  );
  const [accuracyResult] = await runQuery<{ total_correct: number; total_attempts: number }>(
    `SELECT 
      COALESCE(SUM(times_correct), 0) as total_correct, 
      COALESCE(SUM(times_correct + times_incorrect), 0) as total_attempts 
     FROM user_vocabulary`
  );

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);

  const [todayResult] = await runQuery<{ count: number }>(
    'SELECT COUNT(*) as count FROM user_vocabulary WHERE last_reviewed_at >= ?',
    [todayStart.getTime()]
  );

  const totalAttempts = accuracyResult?.total_attempts ?? 0;
  const totalCorrect = accuracyResult?.total_correct ?? 0;

  // XP, racha y XP de hoy no viven en SQLite, sino en el perfil de Supabase.
  // Sin red se usan los últimos valores conocidos, que zustand persiste en
  // AsyncStorage. Antes se devolvían ceros: offline la pantalla de perfil
  // enseñaba XP 0 y racha 0, que parece pérdida de datos y no lo es.
  const store = useUserStore.getState();

  return {
    totalXp: store.profile?.totalXp ?? 0,
    wordsStudied: totalResult?.count ?? 0,
    wordsLearning: learningResult?.count ?? 0,
    wordsMastered: masteredResult?.count ?? 0,
    currentStreak: store.profile?.currentStreak ?? 0,
    longestStreak: store.profile?.longestStreak ?? 0,
    accuracy: totalAttempts > 0 ? Math.round((totalCorrect / totalAttempts) * 100) : 0,
    todayXp: store.todayXp ?? 0,
    todayCards: todayResult?.count ?? 0,
  };
}

// Update user streak when they study.
// El último día de estudio se deriva de study_sessions (fuente fiable) en vez
// de profiles.updated_at, que cualquier otra actualización del perfil pisa.
// Debe llamarse DESPUÉS de insertar la sesión de estudio actual.
export async function updateStreak(): Promise<void> {
  // La racha se calcula contra las sesiones de Supabase, así que sin red no hay
  // nada que hacer aquí: se recalcula sola en el próximo estudio con conexión.
  if (!(await isOnline())) return;
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    // Get current profile
    const { data: profile } = await supabase
      .from('profiles')
      .select('current_streak, longest_streak')
      .eq('id', user.id)
      .single();

    if (!profile) return;

    const now = new Date();
    const today = new Date(now);
    today.setHours(0, 0, 0, 0);

    // ¿Cuántas sesiones lleva hoy? (la actual ya está insertada)
    const { count: sessionsToday } = await supabase
      .from('study_sessions')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .gte('ended_at', today.toISOString());

    // Última sesión ANTES de hoy
    const { data: lastBefore } = await supabase
      .from('study_sessions')
      .select('ended_at')
      .eq('user_id', user.id)
      .lt('ended_at', today.toISOString())
      .order('ended_at', { ascending: false })
      .limit(1);

    const { newStreak, newLongest } = computeStreakUpdate({
      sessionsToday: sessionsToday ?? 0,
      lastSessionBeforeToday: lastBefore?.[0] ? new Date(lastBefore[0].ended_at) : null,
      currentStreak: profile.current_streak,
      longestStreak: profile.longest_streak,
      now,
    });

    await supabase
      .from('profiles')
      .update({
        current_streak: newStreak,
        longest_streak: newLongest,
        updated_at: new Date().toISOString(),
      })
      .eq('id', user.id);

    console.log(`🔥 Streak updated: ${profile.current_streak} → ${newStreak}`);
  } catch (error) {
    console.error('❌ Error updating streak:', error);
  }
}

// Save study session to Supabase
export async function saveStudySession(
  sessionType: 'lesson' | 'review' | 'practice',
  cardsStudied: number,
  cardsCorrect: number,
  durationSeconds: number,
  xpEarned: number
): Promise<void> {
  // Encolar la sesión + el XP para subirlos cuando vuelva la conexión.
  const queueForLater = async () => {
    try {
      const sessionId = `offline_${Date.now()}`;
      await addToSyncQueue('study_sessions', sessionId, 'INSERT', {
        session_type: sessionType,
        cards_studied: cardsStudied,
        cards_correct: cardsCorrect,
        duration_seconds: durationSeconds,
        xp_earned: xpEarned,
        ended_at: new Date().toISOString(),
      });
      // Also queue XP update
      await addToSyncQueue('profiles', 'xp_update', 'UPDATE', {
        xp_delta: xpEarned,
      });
      console.log('📥 Queued study session for later sync');
    } catch (queueError) {
      console.error('❌ Failed to queue session sync:', queueError);
    }
  };

  // Atajo sin red: directo a la cola, sin esperar a que falle una petición.
  if (!(await isOnline())) {
    await queueForLater();
    return;
  }

  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      await queueForLater();
      return;
    }

    const { error } = await supabase
      .from('study_sessions')
      .insert({
        user_id: user.id,
        session_type: sessionType,
        cards_studied: cardsStudied,
        cards_correct: cardsCorrect,
        duration_seconds: durationSeconds,
        xp_earned: xpEarned,
        ended_at: new Date().toISOString(),
      });

    if (error) throw error;
    console.log('☁️ Study session saved to Supabase');

    // updateStreak debe correr después del insert de la sesión (cuenta las
    // sesiones de hoy, incluida la actual, para decidir si incrementa).
    await updateStreak();

    // Update user's total XP
    await addUserXp(xpEarned);
  } catch (error) {
    console.error('❌ Error saving study session, queuing for later:', error);
    await queueForLater();
  }
}

// Get review stats for Review screen (offline-first: reads from local SQLite)
export async function getReviewStats(): Promise<{
  dueToday: number;
  overdue: number;
  newToday: number;
  learned: number;
}> {
  try {
    const now = Date.now();
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);

    // Read from local SQLite (works offline)
    const [learnedResult] = await runQuery<{ count: number }>(
      'SELECT COUNT(*) as count FROM user_vocabulary'
    );

    const [dueTodayResult] = await runQuery<{ count: number }>(
      'SELECT COUNT(*) as count FROM user_vocabulary WHERE next_review_at IS NOT NULL AND next_review_at <= ?',
      [todayEnd.getTime()]
    );

    const [overdueResult] = await runQuery<{ count: number }>(
      'SELECT COUNT(*) as count FROM user_vocabulary WHERE next_review_at IS NOT NULL AND next_review_at < ?',
      [todayStart.getTime()]
    );

    const [newTodayResult] = await runQuery<{ count: number }>(
      'SELECT COUNT(*) as count FROM user_vocabulary WHERE last_reviewed_at IS NOT NULL AND last_reviewed_at >= ? AND mastery_level <= 1',
      [todayStart.getTime()]
    );

    return {
      dueToday: dueTodayResult?.count ?? 0,
      overdue: overdueResult?.count ?? 0,
      newToday: newTodayResult?.count ?? 0,
      learned: learnedResult?.count ?? 0,
    };
  } catch (error) {
    console.error('Error getting review stats:', error);
    return { dueToday: 0, overdue: 0, newToday: 0, learned: 0 };
  }
}

