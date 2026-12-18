# VinsLingo

App móvil para aprender inglés con **repetición espaciada (SM-2)** y ejercicios
estilo Cambridge. Offline-first: el estudio funciona sin conexión y sincroniza
con Supabase cuando la hay.

Expo (SDK 58) · React Native 0.88 · TypeScript 6 · expo-router · SQLite local · Supabase · Zustand

---

## Puesta en marcha

Requisitos: **Node 18+** (probado con 22) y la app **Expo Go** en el móvil, o un
simulador de iOS/Android.

```bash
npm install

# Credenciales de Supabase
cp .env.example .env
#   rellena EXPO_PUBLIC_SUPABASE_ANON_KEY  (Supabase → Project Settings → API → anon public)
#   y verifica que EXPO_PUBLIC_SUPABASE_URL sea la de tu proyecto

npm start          # pulsa 'i' (iOS), 'a' (Android) o escanea el QR
```

`.env` está en `.gitignore`. Si faltan las variables, la app falla al arrancar
con un mensaje que indica exactamente qué falta — tras editar `.env`, reinicia
limpiando caché: `npx expo start -c`.

## Scripts

| Comando | Qué hace |
|---|---|
| `npm start` | Servidor de desarrollo de Expo |
| `npm test` | Tests de la lógica núcleo (SRS, matching de respuestas, cloze) |
| `npm run typecheck` | `tsc --noEmit` (app y scripts) |
| `npm run validate:seeds` | Valida los 440 ejercicios tipo Cambridge (estructura, duplicados, huecos, opciones) |
| `npm run export:db` | Exporta las tablas de Supabase a `data/*.json` |
| `npm run validate:content` | Audita la calidad del contenido: frases ↔ traducciones y canciones |

También existe `scripts/validate-grammar.ts` (gramática inglesa vía LanguageTool);
requiere red hacia su API.

## Estructura

```
app/              Pantallas (expo-router)
  (auth)/         Login, registro, recuperar contraseña
  (tabs)/         Inicio, Aprender, Repasar, Perfil
  study/[id].tsx  Sesión de estudio (review | difficult | smart | categoría)
  study/gap-fill  Ejercicios tipo Cambridge
components/cards  Flashcard, escritura, escucha, cloze, gap-fill…
lib/srs/sm2.ts    Algoritmo de repetición espaciada
lib/database/     Esquema SQLite, migraciones, queries y seeds de ejercicios
lib/services/     Sincronización, progreso, vocabulario, audio
stores/           Estado global (Zustand, persistido en AsyncStorage)
```

## Modos de estudio

- **Tarjetas** — flashcard clásica con auto-pronunciación.
- **Escribir** — produces la palabra en inglés (con pistas progresivas).
- **🎧 Escuchar** — dictado: oyes la palabra y la escribes.
- **📄 Contexto** — cloze: completas la palabra dentro de su frase de ejemplo.
- **⚡ Sesión Inteligente** — mezcla repasos pendientes + palabras nuevas (interleaving).
- **🎯 Palabras difíciles** — las que fallas más de lo que aciertas.

## Datos

- **SQLite local** (`vinslingo.db`): vocabulario cacheado, progreso del usuario y
  ejercicios. Las migraciones corren al abrir la app y son idempotentes.
- **Supabase**: fuente del vocabulario (incluidas frases de ejemplo y canciones)
  y destino del progreso. La escritura es offline-first: se guarda en local y se
  encola si no hay red.

El contenido didáctico (frases y canciones) vive solo en Supabase; usa
`npm run export:db` + `npm run validate:content` para auditarlo.

## iPhone Duo y plegables

- Las pestañas son las **nativas del sistema** (`expo-router/native-tabs`): en el
  iPhone Duo, compilando con el **SDK de iOS 27.1 (Xcode 27.1)**, iOS las mueve
  a la barra vertical del borde derecho; en iPhone normal quedan abajo y en
  Android se usa la navegación Material.
- Los márgenes salen del *safe area* real (nada de alturas fijas). En iOS el
  sistema añade arriba/abajo el hueco de la barra de estado y de las pestañas;
  los laterales (los 84 pt del raíl del Duo) los añade `lib/utils/layout.ts`.
- El diseño se recalcula con el tamaño de ventana en vivo, así que abrir o
  cerrar el Duo en mitad de una sesión reorganiza la pantalla sin perder estado.
- Con el SDK de iOS 26 o anterior, Apple muestra la app centrada con bordes
  vacíos en la pantalla interior. Para probar: simulador iPhone Duo de Xcode 27.1
  (solo macOS) o un *development build* en el dispositivo.

## Hoja de ruta

Mejoras pedagógicas pendientes y priorizadas en
[`docs/learning-improvements-plan.md`](docs/learning-improvements-plan.md).
