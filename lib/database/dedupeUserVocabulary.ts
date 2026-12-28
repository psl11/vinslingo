// Una sola fila de progreso por palabra.
//
// El id de user_vocabulary lo generan por separado el dispositivo y Supabase, así
// que la descarga (INSERT OR REPLACE por id) añadía una segunda fila de la misma
// palabra: salía repetida al repasar y contaba doble en las estadísticas. En
// Supabase no pasa (UNIQUE(user_id, vocabulary_id)); esto da lo mismo en local.

/** Lo mínimo que se usa de la BD, para poder testear la migración con SQLite real. */
export interface MigrationDb {
  execAsync(sql: string): Promise<unknown>;
  getFirstAsync<T>(sql: string): Promise<T | null>;
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
}

const INDEX = 'idx_user_vocab_unique';

// Se conserva la fila con el repaso más reciente, que es la programación vigente.
const LOSERS = `
  SELECT id FROM (
    SELECT id, ROW_NUMBER() OVER (
      PARTITION BY vocabulary_id
      ORDER BY COALESCE(last_review, last_reviewed_at, 0) DESC, reps DESC, updated_at DESC, id
    ) AS rn
    FROM user_vocabulary
  ) WHERE rn > 1`;

/**
 * Fusiona las filas repetidas y crea el índice único. Devuelve cuántas retira.
 * Todo en una transacción: o termina entera o no cambia nada. Las filas retiradas
 * se copian antes a `user_vocabulary_dup_backup`.
 *
 * El índice NO puede ir en LOCAL_SCHEMA: ese SQL corre antes, y con duplicados
 * fallaría e impediría arrancar la app.
 */
export async function dedupeUserVocabulary(db: MigrationDb): Promise<number> {
  const done = await db.getFirstAsync(
    `SELECT 1 FROM sqlite_master WHERE type = 'index' AND name = '${INDEX}'`
  );
  if (done) return 0;

  let removed = 0;
  await db.withTransactionAsync(async () => {
    const row = await db.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM (${LOSERS})`);
    removed = row?.n ?? 0;
    if (removed > 0) {
      await db.execAsync(`
        CREATE TABLE user_vocabulary_dup_backup AS
          SELECT * FROM user_vocabulary WHERE id IN (${LOSERS});
        -- Máximo y no suma: son copias de la misma palabra, sumar contaría doble.
        UPDATE user_vocabulary SET
          times_correct = (SELECT MAX(d.times_correct) FROM user_vocabulary d
                           WHERE d.vocabulary_id = user_vocabulary.vocabulary_id),
          times_incorrect = (SELECT MAX(d.times_incorrect) FROM user_vocabulary d
                             WHERE d.vocabulary_id = user_vocabulary.vocabulary_id)
        WHERE vocabulary_id IN (SELECT vocabulary_id FROM user_vocabulary_dup_backup);
        DELETE FROM user_vocabulary WHERE id IN (SELECT id FROM user_vocabulary_dup_backup);
      `);
    }
    await db.execAsync(`CREATE UNIQUE INDEX ${INDEX} ON user_vocabulary(vocabulary_id)`);
  });
  return removed;
}
