# Arquitectura: estudio y sincronización

Resumen de por dónde pasa cada cosa y las reglas que evitan fallos ya vistos.

## Un solo camino para estudiar

[`lib/services/studyService.ts`](../lib/services/studyService.ts) es el único sitio
que guarda estudio. Fichas (`study/[id]`), entrenamiento (`study/drill`) y ejercicios
Cambridge (`study/gap-fill`) solo deciden la nota y lo llaman:

- `reviewWord(id, nota, ms)` — programa con FSRS, escribe en SQLite y sube en segundo
  plano. **Lee el estado de la BD**, no de la tarjeta: los listados por fallos,
  partícula o canción no lo traían, y la ficha se reprogramaba como nueva.
- `recordStudySession(...)` — racha, XP, minutos y tarjetas de hoy, más la sesión en
  Supabase. Se llama al completar **y** al desmontar la pantalla (una sola vez), así
  que abandonar no pierde lo hecho. El tiempo tiene tope por respuesta.

Un modo de estudio nuevo debe usar estas dos funciones y nada más.

## Qué toca repasar

FSRS programa por días, así que toca repasar todo lo que vence **hasta el final de
hoy** (`endOfToday`). `getDueVocabulary` (la sesión) y `getReviewStats` (las cifras de
Repasar) comparten criterio y filtro de niveles; si divergen, la pantalla promete
tarjetas que luego no salen. Hay un test que lo comprueba.

## Sincronización

- `syncPendingChanges` sube lo pendiente al arrancar, al volver a primer plano y al
  recuperar la red. Solo hay una subida a la vez: dos simultáneas contarían doble.
- La racha del servidor se **recalcula** desde las sesiones (`streakFromDates`), no se
  incrementa: así cuentan los días sin conexión subidos después.
- Si falla la carga del perfil se conserva el último conocido. `supabase-js` no lanza
  sin red: devuelve `error`, y hay que mirarlo.
- Restauración en dispositivo nuevo, una fila por palabra y racha entre
  dispositivos: ver [`offline.md`](offline.md).

## Errores de pintado

`app/_layout.tsx` exporta `ErrorBoundary` (`ErrorScreen`): sin él, un fallo en
cualquier pantalla deja la PWA en blanco y sin botón de recargar.

## Tests

`lib/testUtils/sqlite.ts` da un SQLite real con el esquema de la app. Las consultas
se prueban contra él, no con mocks (`lib/services/__tests__/studyFlow.test.ts`).

## Pendiente conocido

- El esquema base de Supabase (`profiles`, `vocabulary`, `user_vocabulary`,
  `study_sessions`…) no está en `supabase/migrations/`, solo descrito en
  [`project-plan.md`](project-plan.md): no se puede reconstruir el proyecto desde el repo.
- El progreso local no está separado por cuenta: si dos personas usan el mismo
  dispositivo, comparten progreso.
