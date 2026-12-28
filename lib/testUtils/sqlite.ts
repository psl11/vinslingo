// SQLite de verdad (el que trae Node) con el esquema de la app, para probar las
// consultas en Jest. Tiene la misma forma que lib/database/client.
import { LOCAL_SCHEMA } from '../database/schema';

export function createTestDb() {
  const { DatabaseSync } = (process as any).getBuiltinModule('node:sqlite');
  const raw = new DatabaseSync(':memory:');
  raw.exec('PRAGMA foreign_keys = OFF');
  raw.exec(LOCAL_SCHEMA);
  // Filas como objetos normales (node:sqlite las da sin prototipo).
  const all = (sql: string, params: any[] = []): any[] =>
    raw.prepare(sql).all(...params).map((r: any) => ({ ...r }));

  return {
    raw,
    all,
    client: {
      runQuery: async (sql: string, params: any[] = []) => all(sql, params),
      getOne: async (sql: string, params: any[] = []) => all(sql, params)[0] ?? null,
      runStatement: async (sql: string, params: any[] = []) => raw.prepare(sql).run(...params),
    },
    addWord: (id: string, category = 'ngsl', cefr = 'A1') =>
      raw
        .prepare('INSERT INTO vocabulary (id, word, translation, cefr_level, category) VALUES (?, ?, ?, ?, ?)')
        .run(id, id, id, cefr, category),
    addProgress: (vocabId: string, cols: Record<string, number | null>) => {
      const names = Object.keys(cols);
      raw
        .prepare(
          `INSERT INTO user_vocabulary (id, vocabulary_id, ${names.join(', ')})
           VALUES (?, ?, ${names.map(() => '?').join(', ')})`
        )
        .run(`uv-${vocabId}`, vocabId, ...Object.values(cols));
    },
  };
}
