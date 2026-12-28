// Regresiones del flujo de estudio, contra SQLite real.
import { createTestDb } from '../../testUtils/sqlite';

const mockDb: { current: ReturnType<typeof createTestDb> } = { current: null as any };
jest.mock('../../database/client', () => ({
  runQuery: (...a: any[]) => (mockDb.current.client.runQuery as any)(...a),
  getOne: (...a: any[]) => (mockDb.current.client.getOne as any)(...a),
  runStatement: (...a: any[]) => (mockDb.current.client.runStatement as any)(...a),
}));
jest.mock('../../supabase', () => ({ supabase: {} }));
jest.mock('expo-network', () => ({ getNetworkStateAsync: async () => ({ isConnected: false }) }));
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

import { reviewWord, recordStudySession } from '../studyService';
import { getReviewStats } from '../progressService';
import { attachProgressState, getDueVocabulary, getMostFailedVocabulary } from '../vocabularyService';
import { getGapFillMistakeCount, updateGapFillProgress } from '../../database/queries';
import { useUserStore } from '../../../stores/useUserStore';

const DAY = 86_400_000;
const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1'];
const mature = () => ({
  stability: 60, difficulty: 5, reps: 10, lapses: 1, fsrs_state: 2,
  elapsed_days: 30, scheduled_days: 60,
  last_review: Date.now() - 30 * DAY, due: Date.now() + 20 * DAY,
  times_correct: 9, times_incorrect: 2, mastery_level: 3,
});
const queued = () => mockDb.current.all('SELECT table_name, payload FROM sync_queue ORDER BY id');

beforeEach(() => {
  mockDb.current = createTestDb();
  jest.spyOn(console, 'log').mockImplementation(() => {});
});

describe('reviewWord', () => {
  it('conserva el historial de una ficha ya dominada (antes la reiniciaba)', async () => {
    mockDb.current.addWord('w');
    mockDb.current.addProgress('w', mature());
    await reviewWord('w', 'good', 1000);
    const [row] = mockDb.current.all('SELECT * FROM user_vocabulary');
    expect(row.reps).toBe(11);
    expect(row.stability).toBeGreaterThan(60);
    expect(row.mastery_level).toBe(3);
    expect(row.times_correct).toBe(10);
  });

  it('una palabra nueva crea su fila y registra el repaso', async () => {
    mockDb.current.addWord('w');
    await reviewWord('w', 'again', 1000);
    expect(mockDb.current.all('SELECT reps, times_incorrect FROM user_vocabulary')).toEqual([
      { reps: 1, times_incorrect: 1 },
    ]);
    expect(mockDb.current.all('SELECT rating FROM review_log')).toEqual([{ rating: 1 }]);
  });
});

it('los listados sin estado FSRS lo recuperan con attachProgressState', async () => {
  mockDb.current.addWord('w');
  mockDb.current.addWord('nueva');
  mockDb.current.addProgress('w', mature());
  const [card] = await attachProgressState(await getMostFailedVocabulary());
  expect(card).toMatchObject({ id: 'w', stability: 60, reps: 10, state: 2 });
  expect(await attachProgressState([{ id: 'nueva' }])).toEqual([{ id: 'nueva' }]);
});

describe('Repasar cuenta exactamente lo que sirve la sesión', () => {
  const endOfDay = new Date().setHours(23, 59, 0, 0);

  it('incluye lo que vence esta noche y respeta niveles y categorías', async () => {
    const db = mockDb.current;
    const add = (id: string, due: number, category = 'ngsl', cefr = 'A1') => {
      db.addWord(id, category, cefr);
      db.addProgress(id, { due });
    };
    add('atrasada', Date.now() - 3 * DAY);
    add('esta-noche', endOfDay);
    add('mañana', Date.now() + DAY);
    add('idiom', Date.now() - DAY, 'idiom');
    add('nivel-oculto', Date.now() - DAY, 'ngsl', 'B2');
    db.addProgress('palabra-borrada', { due: 1 });

    const { dueByCategory } = await getReviewStats(['A1']);
    expect(dueByCategory).toEqual({
      ngsl: { due: 2, overdue: 1 },
      idiom: { due: 1, overdue: 1 },
    });
    const cards = await getDueVocabulary(100, ['A1']);
    expect(cards.map((c) => c.id).sort()).toEqual(['atrasada', 'esta-noche', 'idiom']);
  });

  it('una ficha recién repasada no vuelve a salir hoy', async () => {
    mockDb.current.addWord('w');
    mockDb.current.addProgress('w', { ...mature(), due: Date.now() - 1 });
    await reviewWord('w', 'again', 1000);
    expect(await getDueVocabulary(100, LEVELS)).toEqual([]);
  });
});

describe('recordStudySession', () => {
  const profile = { id: 'u', totalXp: 100, currentStreak: 0, longestStreak: 0 } as any;
  const session = { type: 'practice' as const, studied: 4, correct: 3, answers: 5, xp: 30 };

  it('suma lo de hoy y encola sesión y XP si no hay red', async () => {
    useUserStore.setState({ profile, todayXp: 0, todayMinutes: 0, todayCardsStudied: 0, lastStudyDate: null, remoteLastStudyDate: null });
    recordStudySession({ ...session, startedAt: Date.now() - 120_000 });
    await new Promise((r) => setTimeout(r, 20));
    const s = useUserStore.getState();
    expect(s).toMatchObject({ todayXp: 30, todayMinutes: 2, todayCardsStudied: 4 });
    expect(s.profile).toMatchObject({ totalXp: 130, currentStreak: 1 });
    expect(queued().map((q) => q.table_name)).toEqual(['study_sessions', 'profiles']);
    expect(JSON.parse(queued()[1].payload)).toEqual({ xp_delta: 30 });
  });

  it('en un día nuevo no arrastra los minutos ni las tarjetas de ayer', () => {
    useUserStore.setState({ profile, todayXp: 500, todayMinutes: 40, todayCardsStudied: 60, lastStudyDate: '2020-01-01', remoteLastStudyDate: null });
    recordStudySession({ ...session, startedAt: Date.now() - 60_000 });
    expect(useUserStore.getState()).toMatchObject({ todayXp: 30, todayMinutes: 1, todayCardsStudied: 4 });
  });

  it('salir sin responder nada no cuenta como estudio', () => {
    useUserStore.setState({ profile, todayXp: 0, lastStudyDate: null });
    recordStudySession({ ...session, studied: 0, answers: 0, startedAt: 0 });
    expect(useUserStore.getState().lastStudyDate).toBeNull();
    expect(queued()).toEqual([]);
  });
});

it('un error Cambridge deja de estar pendiente al acertarlo', async () => {
  mockDb.current.raw.exec(`INSERT INTO gap_fill_exercises
    (id, sentence, answer, explanation, explanation_es, cefr_level, category)
    VALUES ('e', 's', 'a', 'x', 'x', 'B1', 'open_cloze')`);
  await updateGapFillProgress('e', true);
  await updateGapFillProgress('e', false);
  expect(await getGapFillMistakeCount()).toBe(1);
  await updateGapFillProgress('e', true);
  expect(await getGapFillMistakeCount()).toBe(0);
});
