import { dedupeUserVocabulary, type MigrationDb } from '../dedupeUserVocabulary';
import { LOCAL_SCHEMA } from '../schema';

// SQLite de verdad (el que trae Node), con el esquema real de la app.
const { DatabaseSync } = (process as any).getBuiltinModule('node:sqlite');

function open() {
  const raw = new DatabaseSync(':memory:');
  raw.exec('PRAGMA foreign_keys = OFF');
  raw.exec(LOCAL_SCHEMA);
  const db: MigrationDb = {
    execAsync: async (sql) => raw.exec(sql),
    getFirstAsync: async (sql) => raw.prepare(sql).get() ?? null,
    withTransactionAsync: async (task) => {
      raw.exec('BEGIN');
      try {
        await task();
        raw.exec('COMMIT');
      } catch (e) {
        raw.exec('ROLLBACK');
        throw e;
      }
    },
  };
  const add = (id: string, vocab: string, last: number | null, ok = 0, ko = 0, reps = 1) =>
    raw
      .prepare(
        `INSERT INTO user_vocabulary (id, vocabulary_id, last_review, times_correct, times_incorrect, reps)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(id, vocab, last, ok, ko, reps);
  const rows = (table = 'user_vocabulary') =>
    raw.prepare(`SELECT id, vocabulary_id, times_correct, times_incorrect FROM ${table} ORDER BY id`).all()
      .map((r: any) => ({ ...r }));
  return { raw, db, add, rows };
}

describe('dedupeUserVocabulary', () => {
  it('conserva el repaso más reciente, con los contadores más altos', async () => {
    const { db, add, rows } = open();
    add('local', 'v1', 200, 3, 1);
    add('servidor', 'v1', 100, 2, 4);
    add('unica', 'v2', 50, 1, 0);
    expect(await dedupeUserVocabulary(db)).toBe(1);
    expect(rows()).toEqual([
      { id: 'local', vocabulary_id: 'v1', times_correct: 3, times_incorrect: 4 },
      { id: 'unica', vocabulary_id: 'v2', times_correct: 1, times_incorrect: 0 },
    ]);
  });

  it('guarda copia intacta de lo que retira', async () => {
    const { db, add, rows } = open();
    add('a', 'v1', 1, 7, 7);
    add('b', 'v1', 2, 1, 1);
    add('c', 'v1', 3, 2, 2);
    expect(await dedupeUserVocabulary(db)).toBe(2);
    expect(rows('user_vocabulary_dup_backup')).toEqual([
      { id: 'a', vocabulary_id: 'v1', times_correct: 7, times_incorrect: 7 },
      { id: 'b', vocabulary_id: 'v1', times_correct: 1, times_incorrect: 1 },
    ]);
  });

  it('una fila sin fecha (era SM-2) pierde frente a una con repaso', async () => {
    const { db, add, rows } = open();
    add('sin', 'v1', null, 0, 0, 9);
    add('con', 'v1', 1);
    await dedupeUserVocabulary(db);
    expect(rows().map((r: any) => r.id)).toEqual(['con']);
  });

  it('sin duplicados no toca nada ni crea copia; repetirla es inocuo', async () => {
    const { raw, db, add, rows } = open();
    add('a', 'v1', 1);
    add('b', 'v2', 1);
    expect(await dedupeUserVocabulary(db)).toBe(0);
    expect(await dedupeUserVocabulary(db)).toBe(0);
    expect(rows()).toHaveLength(2);
    expect(raw.prepare("SELECT 1 FROM sqlite_master WHERE name = 'user_vocabulary_dup_backup'").get()).toBeUndefined();
  });

  it('después, la BD ya no admite duplicados', async () => {
    const { db, add } = open();
    add('a', 'v1', 1);
    await dedupeUserVocabulary(db);
    expect(() => add('b', 'v1', 2)).toThrow(/UNIQUE/);
  });

  it('si falla a mitad, no cambia nada', async () => {
    const { db, add, rows } = open();
    add('a', 'v1', 1);
    add('b', 'v1', 2);
    const failing = { ...db, execAsync: async (sql: string) => {
      if (sql.includes('CREATE UNIQUE INDEX')) throw new Error('corte');
      return db.execAsync(sql);
    } };
    await expect(dedupeUserVocabulary(failing)).rejects.toThrow('corte');
    expect(rows()).toHaveLength(2);
    expect(await dedupeUserVocabulary(db)).toBe(1); // y el reintento funciona
  });
});
