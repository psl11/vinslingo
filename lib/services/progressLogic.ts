// Lógica pura de progreso (racha y nivel de dominio), sin dependencias de
// Supabase/expo-sqlite/expo-network. Separada para poder testearla de forma
// aislada y para evitar la duplicación que existía entre progressService.ts
// y database/queries.ts.

export interface StreakUpdateInput {
  sessionsToday: number;
  lastSessionBeforeToday: Date | null;
  currentStreak: number;
  longestStreak: number;
  now: Date;
}

export interface StreakUpdateResult {
  newStreak: number;
  newLongest: number;
}

// Es la parte que ya ha tenido bugs reales dos veces (fechas/husos horarios),
// aislarla permite cubrir los casos límite con tests unitarios directos.
export function computeStreakUpdate(input: StreakUpdateInput): StreakUpdateResult {
  const { sessionsToday, lastSessionBeforeToday, currentStreak, longestStreak, now } = input;

  const today = new Date(now);
  today.setHours(0, 0, 0, 0);

  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);

  let newStreak: number;

  if (sessionsToday > 1) {
    // Ya había estudiado hoy - mantener racha
    newStreak = Math.max(1, currentStreak);
  } else if (lastSessionBeforeToday && lastSessionBeforeToday >= yesterday) {
    // Estudió ayer - incrementar racha
    newStreak = currentStreak + 1;
  } else {
    // Primera sesión, o más de un día sin estudiar - racha empieza en 1
    newStreak = 1;
  }

  const newLongest = Math.max(newStreak, longestStreak);

  return { newStreak, newLongest };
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
// mientras el resto de la app (computeStreakUpdate, progressService) usa la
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
