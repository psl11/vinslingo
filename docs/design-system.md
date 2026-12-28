# Sistema de diseño (UI)

Fuente única de verdad para la apariencia de VinsLingo:
[`constants/theme.ts`](../constants/theme.ts). **Regla:** en cualquier
`StyleSheet` usar SIEMPRE estos tokens, nunca hex ni números sueltos. Si falta
un color, se añade al theme antes que meter un hex a mano. Así un cambio de
marca o de escala se hace en un solo sitio y es imposible colar un valor suelto
sin que se note (además el `typecheck` falla si el token no existe).

## Tokens

- **`spacing`** — escala base 4pt: `xxs 2 · xs 4 · sm 8 · md 12 · lg 16 · xl 20 ·
  xxl 24 · xxxl 32 · huge 40`. `xxs` es el micro-ajuste (badges, interlínea).
- **`radius`** — `sm 8 · md 12 · lg 16 · xl 20 · full 999`. Chips/botones/inputs
  usan `md` (12); tarjetas grandes `lg` (16); píldoras y círculos `full`.
- **`colors`** — paleta semántica (los hex son los históricos de la app):
  - Marca: `primary`, `primaryLight`, `primarySurface`, `primaryDisabled`,
    `accentPurple`, `accentPurpleSurface`.
  - Texto: `textPrimary`, `textStrong`, `textSecondary`, `textTertiary`,
    `onPrimary`.
  - Superficies/bordes: `screen`, `card`, `surfaceSubtle`, `border`,
    `borderStrong`.
  - Semánticos: `danger`/`dangerSurface`/`dangerSurfaceSoft`/`dangerBorder`,
    `success`/`successSurface`, `warning`/`warningSurface`/`warningText`/
    `warningTextSoft`, `info`/`infoSurface`.
- **`fontSize`** — `xxs 11 · xs 12 · sm 13 · base 14 · md 16 · lg 18 · xl 20 ·
  xxl 24 · display 28 · displayLg 32 · hero 56`.
- **`fontWeight`** — `regular 400 · medium 500 · semibold 600 · bold 700 ·
  extrabold 800` (tipados como los literales que espera React Native).

- **`layout`** — maquetación adaptable: `wideMinWidth 600` (umbral de pantalla
  ancha), `contentMaxWidth 720` (tope de la columna de contenido),
  `gridItemMinWidth 280` (ancho mínimo de tarjeta en rejilla), `studyMaxWidth
  680` (tope de las tarjetas de ejercicio).

## Principios de espaciado ("que respire", estilo Duolingo)

1. **Aire arriba**: el primer elemento no se pega al borde superior (cabeceras
   con `paddingTop` ≥ `spacing.xl`).
2. **Ritmo entre grupos**: separación generosa y CONSTANTE (`xl`–`xxl`) entre
   bloques distintos (p.ej. selector → CTA → listado).
3. **Acoplamiento label→control estrecho** (`sm`–`md`): una etiqueta pega con su
   control; el grupo entero separa más del siguiente, así se leen como bloques.
4. **Simetría**: padding vertical simétrico (mismo aire arriba que abajo) en
   cabeceras, tarjetas y secciones.
5. **Tarjetas que respiran**: padding interno ≥ `lg`, separación entre tarjetas
   ≥ `md`, radios suaves, gap entre badges ≥ `sm`.

Referencia canónica de estos principios: [`app/failed-words.tsx`](../app/failed-words.tsx)
y [`components/vocabulary/VocabResultCard.tsx`](../components/vocabulary/VocabResultCard.tsx).

## Helper `webInputReset`

React Native Web pinta un recuadro azul de foco en los `<input>`. Todos los
`TextInput` deben incluirlo en su prop `style` para quitarlo (en nativo es
`null`, no aplica):

```tsx
import { webInputReset } from '../../constants/theme';
<TextInput style={[styles.input, webInputReset]} ... />
```

## Estado de la migración

Ya usan tokens: los componentes compartidos (`Card`, `Button`, `ProgressBar`),
`VocabResultCard`, y todas las pantallas principales (`index`, `learn`,
`review`, `profile`, `search`, `failed-words`, `study/[id]`). Las pantallas de
`app/(auth)/` y las tarjetas de ejercicio (`FlashCard`, `TypingCard`,
`GapFillCard`, `KeyWordTransformCard`, `WordFormationCard`) tienen ya el
`webInputReset` aplicado pero su `StyleSheet` está pendiente de migrar por
completo a tokens (mismo patrón). Quedan además unos pocos colores de la cola
larga sin token (verdes/rojos de texto sobre superficie, el emerald del
acierto): añadirlos al theme al tocarlos.

## Pantallas anchas y plegables (iPhone Duo)

La maquetación sale del tamaño **real y en vivo** de la ventana y de los márgenes
seguros, nunca de un modelo de móvil concreto. La lógica pura está en
[`lib/utils/layout.ts`](../lib/utils/layout.ts) (con tests) y se usa a través de
[`hooks/useResponsiveLayout.ts`](../hooks/useResponsiveLayout.ts), que se
recalcula al abrir/cerrar un plegable, girar o redimensionar el navegador sin
perder el estado de la pantalla.

- **Pantallas de pestañas** (`index`, `learn`, `review`, `profile`):
  `contentContainerStyle={[styles.content, screenContent]}`. `screenContent`
  pone el `paddingTop` (margen seguro superior + `spacing.xl`), los laterales
  (con su margen seguro) y centra el contenido con tope `layout.contentMaxWidth`.
  **No usar un `paddingTop` fijo**: el antiguo `60` dejaba un hueco vacío en la
  PWA (iOS ya excluye la barra de estado) y en el Duo, cuya barra de estado va en
  una columna en el borde derecho.
- **Pantallas apiladas** (música, canción, artista, búsqueda, listados): envolver
  el contenido del `SafeAreaView` en `<View style={screenColumn}>`.
- **Rejilla**: en pantalla ancha (`isWide`), las tarjetas de Aprender fluyen en
  dos columnas (`styles.grid` + `styles.gridItem`).
- **Ejercicios**: las tarjetas de estudio se limitan a `layout.studyMaxWidth`.
- **Tarjetas de ejercicio**: usar siempre
  [`CardShell`](../components/cards/CardShell.tsx). El contenido hace scroll si no
  cabe y el botón de seguir va en `footer`, siempre visible. En el reverso de
  `FlashCard` la letra se encoge como mucho al 85 %; más denso, scroll.
- **Pantallas bajas** (`isShort`, menos de `layout.shortMaxHeight`): las tarjetas
  ocupan todo el alto y se ocultan los contadores de sesión.
- **Barra de pestañas**: `computeTabBar(insets.bottom, isWide)`. El margen seguro
  inferior y el relleno propio **no se suman** (dejaban ~60 pt en blanco bajo las
  etiquetas). En la PWA `insets.bottom` **no es 0**: en el Duo son ~34 pt. En
  pantalla ancha la etiqueta va al lado del icono y la barra es más baja.

Medidas de referencia tomadas en un iPhone Duo real con la PWA (dic 2026):
exterior ~380 pt de ancho útil (compacta, una columna); interior en horizontal
~810 x 626 pt (ancha, dos columnas). En ambas la barra de estado va a la derecha
y queda fuera del área de la web.

## Accesibilidad

- `PressableScale` y `ActionButton` ya se anuncian como botón. Si solo contienen un
  icono, `accessibilityLabel` es obligatorio. En chips y opciones, pasar `selected`.
- Texto pequeño: al menos 4,5:1 de contraste. `textTertiary` se oscureció por esto.
