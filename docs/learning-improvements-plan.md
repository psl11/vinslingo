# Plan de mejoras de aprendizaje — VinsLingo

Hoja de ruta de mejoras pedagógicas, ordenadas por relación impacto/esfuerzo.
El estado refleja lo integrado en el branch.

## ✅ Hecho

### 1. Auto-pronunciación de flashcards
Al mostrar la cara frontal de una flashcard se reproduce la palabra (TTS nativo
vía `expo-speech`), respetando `autoPlayAudio` y `soundEnabled`. La doble
codificación (ver + oír) mejora la retención y la pronunciación.
- `components/cards/FlashCard.tsx`, `lib/services/audioService.ts`.

### 2. Repaso de "Palabras difíciles" (leeches)
Sección en *Repasar* que drillea las palabras que el usuario falla más de lo que
acierta (`times_incorrect > times_correct`), en modo tarjetas o escritura, con
badge de conteo. Concentrar esfuerzo en los puntos débiles es la mayor palanca
de retención de un SRS.
- `vocabularyService.ts`, `app/study/[id].tsx` (ruta `difficult`), `app/(tabs)/review.tsx`.

### 3. Sesiones mixtas (interleaving)
`getSmartSession` combina ~70% repasos due + 30% palabras nuevas, barajados
(Fisher-Yates). La práctica espaciada mezclada supera a estudiar bloques puros.
Botón "⚡ Sesión Inteligente" en *Inicio*, ruta `/study/smart`.
- `vocabularyService.ts`, `app/study/[id].tsx`, `app/(tabs)/index.tsx`.

### 4. Modo escucha (listening)
`ListeningCard` reproduce la palabra (TTS) y el usuario escribe lo que oye
(dictado, con fuzzy match). Entrena comprensión auditiva y ortografía.
Accesible desde *Repasar* → "🎧 Escuchar".
- `components/cards/ListeningCard.tsx`, `app/study/[id].tsx`, `app/(tabs)/review.tsx`.

### 5. Recuerdo por contexto (cloze de ejemplos)
`ClozeCard` muestra la frase de ejemplo con la palabra en hueco y la traducción
como pista. Recordar en contexto produce memoria más robusta y transferible.
Accesible desde *Repasar* → "📄 Contexto"; cae a modo escritura si la palabra
no tiene frase de ejemplo.
- `components/cards/ClozeCard.tsx`, `app/study/[id].tsx`, `app/(tabs)/review.tsx`.

### 6. Meta de palabras nuevas/día + recordatorio
Ajuste `newCardsPerDay` (5/10/20/∞, por defecto 10) que limita cuánto material
nuevo entra en la Sesión Inteligente; los repasos **nunca** se limitan, porque
saltarse repasos due es lo que de verdad daña la retención. Recordatorio diario
local a la hora elegida (08:00/14:00/18:00/21:00) vía `expo-notifications`,
sincronizado al arrancar para que sobreviva a reinicios.
- `stores/useSettingsStore.ts`, `lib/database/queries.ts` (`countNewCardsToday`),
  `lib/services/vocabularyService.ts`, `lib/services/notificationService.ts`,
  `lib/utils/time.ts`, `app/_layout.tsx`, `app/(tabs)/profile.tsx`.

### 7. Panel de progreso por palabra
El navegador de vocabulario ahora muestra, al expandir cada palabra: precisión
(%), aciertos/fallos, **próximo repaso** en lenguaje natural ("en 3 días") e
intervalo SRS actual. Añadido filtro por nivel de dominio
(Todas / Aprendiendo / Repasando / Dominadas).
- `lib/services/vocabularyService.ts` (columnas SRS), `app/search.tsx`.

### 8. Racha con protecciones (streak freeze)
Un día perdido consume una "protección" (🛡️, 2 por semana, recarga semanal) en
vez de romper la racha; dos o más días seguidos la rompen igualmente, y nunca se
gasta una protección en una racha ya irrecuperable. Visible en Inicio.
- `lib/utils/streak.ts` (lógica pura, 11 tests), `stores/useUserStore.ts`,
  `app/(tabs)/index.tsx`.

---

## 🔜 Propuestas pendientes

### 9. Modos escucha/contexto también en lecciones nuevas — **impacto bajo**
Hoy están en *Repasar*. Ofrecerlos también al aprender palabras nuevas desde
*Aprender* ampliaría su uso (cuidando no saturar la UI de botones).

### 10. Auditoría del contenido de Supabase — **pendiente de ejecutar**
Las frases de ejemplo y las canciones viven solo en Supabase. Herramientas ya
listas: `npm run export:db` + `npm run validate:content` (acepta JSON o CSV).
Mayor riesgo detectado a priori: letras de canciones posiblemente inventadas o
mal atribuidas si se generaron con IA — el script las vuelca para verificación
manual, porque la autenticidad no es automatizable.

---

## Deuda técnica (hecha)
- TTS por `expo-speech` en vez de endpoint no oficial: ✅
- `AuthProvider` único en vez de `useAuth` por componente: ✅
- Integridad de `user_vocabulary` (UNIQUE + dedup) y paginación de sync: ✅
- Limpieza de código muerto (`createUserVocabulary`, `getUnsyncedRecords`,
  `markAsSynced`, `checkNeedsResync`): ✅

## Notas
- Las pantallas y el audio nativo no se pueden ejecutar en el entorno de
  desarrollo remoto (sin device ni claves Supabase); todo está verificado por
  tipos y sigue las APIs oficiales de SDK 54. Conviene una prueba en
  dispositivo/EAS antes de publicar.
