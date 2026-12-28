// Lógica pura de progreso (racha y nivel de dominio), sin dependencias de
// Supabase/expo-sqlite/expo-network. Separada para poder testearla de forma
// aislada y para evitar la duplicación que existía entre progressService.ts
// y database/queries.ts.

// Racha a partir de los días realmente estudiados: días de calendario LOCAL
// seguidos hasta hoy, o hasta ayer si hoy aún no ha estudiado.
//
// Se recalcula desde las sesiones en vez de sumar 1 a la anterior: así los días
// estudiados sin conexión cuentan cuando se suben, aunque lleguen tarde.
export function streakFromDates(studied: Date[], now: Date = new Date()): number {
  const days = new Set(studied.map((d) => localDateString(d)));
  let cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const previousDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1);
  if (!days.has(localDateString(cursor))) cursor = previousDay(cursor);
  let streak = 0;
  while (days.has(localDateString(cursor))) {
    streak++;
    cursor = previousDay(cursor);
  }
  return streak;
}

// Tiempo de estudio de una sesión, con un tope por respuesta: si se deja la app
// abierta en segundo plano, esas horas no cuentan para la meta diaria.
const MAX_SECONDS_PER_ANSWER = 120;
export function sessionSeconds(startedAt: number, endedAt: number, answers: number): number {
  const elapsed = Math.max(0, Math.round((endedAt - startedAt) / 1000));
  return Math.min(elapsed, answers * MAX_SECONDS_PER_ANSWER);
}

// 0 = nueva, 1 = aprendiendo, 2 = repasando, 3 = dominada
// Términos FSRS: `stability` es la fuerza de memoria en días (tiempo hasta que
// la probabilidad de recuerdo cae a ~90%), el análogo directo del antiguo
// interval de SM-2, así que se mantienen los mismos umbrales (7/30 días).
export function calculateMasteryLevel(reps: number, stability: number): number {
  if (reps === 0) return 0;
  if (stability < 7) return 1;
  if (stability < 30) return 2;
  return 3;
}

// Fecha de calendario LOCAL "YYYY-MM-DD". No usar toISOString().split('T')[0]:
// eso da la fecha en UTC, y en España lo estudiado entre medianoche y la 1-2h
// contaría para el día anterior (racha y estadísticas de hoy desplazadas),
// mientras el resto de la app (streakFromDates, progressService) usa la
// medianoche local.
export function localDateString(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// Fecha local del día anterior a `d` (respeta cambios de horario de verano).
export function localYesterdayString(d: Date = new Date()): string {
  const y = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1);
  return localDateString(y);
}

export interface ReviewDates {
  last_review: number | null;
  last_reviewed_at: number | null;
}

// Al descargar, ¿manda la fila del servidor sobre la local? Sí, salvo que el
// último repaso local sea posterior (todavía sin subir). En empate manda el
// servidor, que acumula los aciertos y fallos de todos los dispositivos.
export function remoteProgressWins(local: ReviewDates, remote: ReviewDates): boolean {
  const when = (r: ReviewDates) => r.last_review ?? r.last_reviewed_at ?? 0;
  return when(remote) >= when(local);
}

// La más reciente de dos fechas "YYYY-MM-DD" (se ordenan alfabéticamente).
export function latestDateString(a: string | null, b: string | null): string | null {
  if (!a || !b) return a ?? b;
  return a > b ? a : b;
}

// Racha que hay que ENSEÑAR. El servidor solo recalcula current_streak al
// estudiar, así que tras días sin estudiar sigue guardando la antigua.
export function visibleStreak(
  streak: number,
  lastStudyDate: string | null,
  now: Date = new Date()
): number {
  return lastStudyDate && lastStudyDate >= localYesterdayString(now) ? streak : 0;
}

// Último instante de hoy (epoch ms). FSRS programa por días enteros, así que una
// ficha que vence esta noche ya toca durante todo el día de hoy.
export function endOfToday(now: Date = new Date()): number {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).getTime();
}
