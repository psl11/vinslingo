import { supabase } from '../supabase';
import { runQuery, runStatement, withTransaction } from '../database/client';
import { getPendingSyncItems } from '../database/queries';
import { fetchAllPages } from '../utils/fetchAllPages';
import { syncPendingReviewLogs, updateStreak } from './progressService';
import { remoteProgressWins, type ReviewDates } from './progressLogic';

interface SyncResult {
  uploaded: number;
  downloaded: number;
  errors: string[];
}

let inFlight: Promise<void> | null = null;

/**
 * Sube lo pendiente (repasos, sesiones y XP hechos sin conexión). Se llama al
 * arrancar, al volver a primer plano y al recuperar la red, que pueden coincidir:
 * si ya hay una subida en marcha se devuelve esa misma, porque dos a la vez
 * enviarían dos veces los mismos aciertos y el mismo XP.
 */
export function syncPendingChanges(): Promise<void> {
  inFlight ??= (async () => {
    await syncPendingReviewLogs();
    const pending = await getPendingSyncItems();
    if (pending.length > 0) await syncUserProgress();
  })().finally(() => {
    inFlight = null;
  });
  return inFlight;
}

async function syncUserProgress(): Promise<SyncResult> {
  const result: SyncResult = {
    uploaded: 0,
    downloaded: 0,
    errors: [],
  };

  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      result.errors.push('No authenticated user');
      return result;
    }

    // 1. Upload local changes to Supabase
    const pendingItems = await getPendingSyncItems();
    let sessionsUploaded = false;

    for (const item of pendingItems) {
      try {
        const payload = item.payload ? JSON.parse(item.payload) : {};
        
        if (item.table_name === 'user_vocabulary') {
          // Handle vocabulary progress with delta-based correct/incorrect counts
          await syncQueuedVocabularyProgress(user.id, payload);
        } else if (item.table_name === 'study_sessions' && item.action === 'INSERT') {
          // Handle queued study sessions
          const { error } = await supabase
            .from('study_sessions')
            .insert({ ...payload, user_id: user.id });
          if (error) throw error;
          sessionsUploaded = true;
        } else if (item.table_name === 'profiles' && payload.xp_delta) {
          // Handle queued XP updates: RPC atómico con fallback leer-luego-escribir
          // (ver supabase/migrations/001_increment_xp.sql)
          const { error: rpcError } = await supabase.rpc('increment_xp', { amount: payload.xp_delta });
          if (rpcError) {
            const { data: profile } = await supabase
              .from('profiles')
              .select('total_xp')
              .eq('id', user.id)
              .single();
            const currentXp = profile?.total_xp || 0;
            const { error } = await supabase
              .from('profiles')
              .update({ total_xp: currentXp + payload.xp_delta, updated_at: new Date().toISOString() })
              .eq('id', user.id);
            if (error) throw error;
          }
        } else if (item.action === 'INSERT' || item.action === 'UPDATE') {
          const { error } = await supabase
            .from(item.table_name)
            .upsert({ ...payload, user_id: user.id });
          if (error) throw error;
        } else if (item.action === 'DELETE') {
          const { error } = await supabase
            .from(item.table_name)
            .delete()
            .eq('id', item.record_id);
          if (error) throw error;
        }
        
        // Mark as synced
        await runStatement(
          'UPDATE sync_queue SET synced_at = ? WHERE id = ?',
          [Date.now(), item.id]
        );
        
        result.uploaded++;
      } catch (err) {
        // 23503 = la palabra ya no existe en el servidor. Reintentar no lo arregla.
        if ((err as { code?: string })?.code === '23503') {
          await runStatement('DELETE FROM sync_queue WHERE id = ?', [item.id]);
          continue;
        }
        const message = (err as { message?: string })?.message ?? 'Unknown error';
        result.errors.push(`Failed to sync ${item.table_name}: ${message}`);
        // Increment retry count
        await runStatement(
          'UPDATE sync_queue SET retry_count = retry_count + 1, last_error = ? WHERE id = ?',
          [message, item.id]
        );
      }
    }

    // Lo ya subido no se vuelve a leer: se borra pasado un mes.
    await runStatement('DELETE FROM sync_queue WHERE synced_at < ?', [
      Date.now() - 30 * 24 * 60 * 60 * 1000,
    ]);

    // Los días estudiados sin conexión cuentan para la racha al subirse.
    if (sessionsUploaded) await updateStreak();

    // 2. Download user progress from Supabase
    result.downloaded += await downloadUserVocabulary(user.id);

    // Update last sync time
    await runStatement(
      `INSERT OR REPLACE INTO sync_metadata (key, value, updated_at) 
       VALUES ('last_full_sync', ?, ?)`,
      [Date.now().toString(), Date.now()]
    );

    console.log(`✅ Sync complete: ${result.uploaded} up, ${result.downloaded} down`);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Sync failed';
    result.errors.push(message);
    console.error('Sync error:', err);
  }

  return result;
}

// Handle queued vocabulary progress with delta-based counts.
// El payload lo escribe addToSyncQueue en progressService (columnas FSRS +
// espejos next_review_at/repetitions + deltas): se reenvía tal cual, separando
// solo los deltas de aciertos, para no volver a desalinearse con el esquema
// (este replay se quedó en columnas SM-2 tras la migración FSRS — bug).
async function syncQueuedVocabularyProgress(
  userId: string,
  payload: any
): Promise<void> {
  const {
    vocabulary_id: vocabId,
    times_correct_delta,
    times_incorrect_delta,
    ...cols
  } = payload;
  const now = new Date().toISOString();

  // Check if record exists in Supabase
  const { data: existing } = await supabase
    .from('user_vocabulary')
    .select('id, times_correct, times_incorrect')
    .eq('user_id', userId)
    .eq('vocabulary_id', vocabId)
    .single();

  if (existing) {
    const { error } = await supabase
      .from('user_vocabulary')
      .update({
        ...cols,
        last_reviewed_at: cols.last_reviewed_at || now,
        times_correct: existing.times_correct + (times_correct_delta || 0),
        times_incorrect: existing.times_incorrect + (times_incorrect_delta || 0),
        updated_at: now,
      })
      .eq('id', existing.id);
    if (error) throw error;
  } else {
    const { error } = await supabase
      .from('user_vocabulary')
      .insert({
        user_id: userId,
        vocabulary_id: vocabId,
        ...cols,
        last_reviewed_at: cols.last_reviewed_at || now,
        times_correct: times_correct_delta || 0,
        times_incorrect: times_incorrect_delta || 0,
      });
    if (error) throw error;
  }
}

/**
 * Baja todo el progreso del usuario y lo fusiona en SQLite, palabra a palabra.
 * Devuelve las filas escritas.
 *
 * Se empareja por `vocabulary_id`, NO por id: el id de cada fila lo generan por
 * separado el dispositivo y Supabase, y emparejar por él duplicaba las palabras.
 * Si el repaso local es más reciente (p. ej. aún no se ha podido subir) se
 * respeta; ver remoteProgressWins. Se escriben TODAS las columnas de estado.
 */
async function downloadUserVocabulary(userId: string): Promise<number> {
  // Primero se baja todo y luego se escribe: si falla la red no queda a medias.
  const userVocab = await fetchAllPages<any>((from, to) =>
    supabase
      .from('user_vocabulary')
      .select('*')
      .eq('user_id', userId)
      .order('id', { ascending: true })
      .range(from, to)
  );
  if (userVocab.length === 0) return 0;

  const toMs = (v: string | null | undefined) => (v ? new Date(v).getTime() : null);
  let written = 0;
  // Una sola transacción para todo el progreso descargado: escribir fila a
  // fila con runStatement suelto es un round-trip al worker por fila (lento
  // en la PWA cuando el usuario tiene cientos de palabras repasadas).
  await withTransaction(async (db) => {
    const localRows = await db.getAllAsync<{ vocabulary_id: string } & ReviewDates>(
      'SELECT vocabulary_id, last_review, last_reviewed_at FROM user_vocabulary'
    );
    const local = new Map(localRows.map((r) => [r.vocabulary_id, r]));

    for (const item of userVocab) {
      const lastReview = toMs(item.last_review);
      const lastReviewedAt = toMs(item.last_reviewed_at);
      const mine = local.get(item.vocabulary_id);
      if (mine && !remoteProgressWins(mine, { last_review: lastReview, last_reviewed_at: lastReviewedAt })) {
        continue;
      }
      const values = [
        item.ease_factor ?? 2.5,
        item.interval_days ?? 0,
        item.repetitions ?? 0,
        toMs(item.next_review_at),
        lastReviewedAt,
        item.times_correct ?? 0,
        item.times_incorrect ?? 0,
        item.mastery_level ?? 0,
        item.stability ?? 0,
        item.difficulty ?? 0,
        item.elapsed_days ?? 0,
        item.scheduled_days ?? 0,
        item.learning_steps ?? 0,
        item.reps ?? 0,
        item.lapses ?? 0,
        item.fsrs_state ?? 0,
        toMs(item.due),
        lastReview,
        Date.now(),
      ];
      if (mine) {
        await db.runAsync(
          `UPDATE user_vocabulary SET
            ease_factor = ?, interval_days = ?, repetitions = ?,
            next_review_at = ?, last_reviewed_at = ?, times_correct = ?, times_incorrect = ?,
            mastery_level = ?,
            stability = ?, difficulty = ?, elapsed_days = ?, scheduled_days = ?, learning_steps = ?,
            reps = ?, lapses = ?, fsrs_state = ?, due = ?, last_review = ?,
            updated_at = ?, needs_sync = 0
          WHERE vocabulary_id = ?`,
          [...values, item.vocabulary_id]
        );
      } else {
        // OR IGNORE: si el usuario acaba de estudiar esta palabra, manda lo suyo.
        await db.runAsync(
          `INSERT OR IGNORE INTO user_vocabulary (
            ease_factor, interval_days, repetitions,
            next_review_at, last_reviewed_at, times_correct, times_incorrect,
            mastery_level,
            stability, difficulty, elapsed_days, scheduled_days, learning_steps,
            reps, lapses, fsrs_state, due, last_review,
            updated_at, id, vocabulary_id, needs_sync
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
          [...values, item.id, item.vocabulary_id]
        );
      }
      written++;
    }
  });
  return written;
}

/**
 * Dispositivo nuevo (o app reinstalada): recupera el progreso del servidor.
 *
 * la descarga normal solo se lanza si hay cambios pendientes de subir, así que un
 * dispositivo recién estrenado nunca bajaba nada: Repasar salía a 0 y, al
 * estudiar, las fichas empezaban de cero y pisaban en Supabase su programación.
 *
 * Solo actúa si NO hay progreso local, así que no puede machacar nada; y si el
 * usuario se pone a estudiar durante la descarga, se respeta lo que haya hecho.
 */
export async function restoreUserProgressIfEmpty(userId: string): Promise<number> {
  const [row] = await runQuery<{ count: number }>('SELECT COUNT(*) as count FROM user_vocabulary');
  if ((row?.count ?? 0) > 0) return 0;
  return downloadUserVocabulary(userId);
}
