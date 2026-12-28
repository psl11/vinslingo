// Punto único por el que pasa TODO estudio: guardar un repaso y cerrar una sesión.
// Las pantallas (fichas, entrenamiento, ejercicios Cambridge) solo deciden la
// nota; antes cada una repetía esta lógica y cada una se dejaba algo distinto.
//
// Imports estáticos a propósito: si esto fuera un chunk perezoso y no se pudiera
// descargar (sin red, o tras un deploy con la app abierta), se perdería el repaso.
import { getUserVocabulary, updateUserVocabularyAfterReview } from '../database/queries';
import { cardFromRow, cardToState, logToRow, schedule, type SimpleQuality } from '../srs/fsrs';
import { useUserStore } from '../../stores/useUserStore';
import { saveStudySession, syncPendingReviewLogs, syncVocabularyProgress } from './progressService';
import { sessionSeconds } from './progressLogic';

/**
 * Guarda un repaso: programa la ficha con FSRS, la escribe en SQLite y la sube en
 * segundo plano (la red nunca frena el estudio; si falla, queda encolada).
 *
 * Parte SIEMPRE del estado guardado en la BD, no del que traiga la tarjeta: los
 * listados por fallos, partícula o canción no lo incluían, y la ficha se
 * programaba como nueva, borrando meses de historial.
 */
export async function reviewWord(
  vocabularyId: string,
  quality: SimpleQuality,
  responseTimeMs: number
): Promise<void> {
  const now = new Date();
  const row = await getUserVocabulary(vocabularyId);
  const current = cardFromRow(row ? { ...row, state: row.fsrs_state } : {}, now);
  const { card, log } = schedule(current, quality, now);
  const state = cardToState(card);
  // De la etiqueta, NO del número de grado: en FSRS Hard=2 y es un acierto.
  const isCorrect = quality !== 'again';

  await updateUserVocabularyAfterReview(vocabularyId, {
    state,
    isCorrect,
    log: logToRow(log, responseTimeMs),
  });

  void syncVocabularyProgress(vocabularyId, { state, isCorrect })
    .then(() => syncPendingReviewLogs())
    .catch((e) => console.log('Subida del repaso diferida:', e));
}

export interface StudySessionSummary {
  type: 'lesson' | 'review' | 'practice';
  studied: number;
  correct: number;
  /** Respuestas dadas, contando repeticiones: limita el tiempo contabilizado. */
  answers: number;
  xp: number;
  startedAt: number;
}

/**
 * Cierra una sesión: racha, XP, minutos y tarjetas de hoy, y la guarda en el
 * servidor en segundo plano. Vale también para sesiones a medias: lo estudiado
 * cuenta aunque se abandone. Sin respuestas no hace nada.
 */
export function recordStudySession(s: StudySessionSummary): void {
  if (s.answers === 0 || s.studied === 0) return;
  const seconds = sessionSeconds(s.startedAt, Date.now(), s.answers);
  const store = useUserStore.getState();
  // La racha ANTES que addXp, que marca hoy como último día estudiado.
  store.checkAndUpdateStreak();
  store.addXp(s.xp);
  store.addStudyTime(Math.max(1, Math.round(seconds / 60)));
  store.addCardsStudied(s.studied);

  void saveStudySession(s.type, s.studied, s.correct, seconds, s.xp).catch((e) =>
    console.log('Subida de la sesión diferida:', e)
  );
}
