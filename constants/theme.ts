// Sistema de diseño de VinsLingo — fuente única de verdad para espaciado,
// radios, colores y tipografía. Ver docs/design-system.md.
import { Platform } from 'react-native';

// react-native-web pinta un recuadro azul de foco en los <input>. `outlineStyle`
// no existe en RN nativo, así que se aplica solo en web (casteado). Añadir a la
// prop `style` de cualquier TextInput: style={[styles.input, webInputReset]}.
export const webInputReset = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null;
//
// Regla: en los StyleSheet usar SIEMPRE estos tokens en lugar de números o
// hex sueltos. Cada token conserva exactamente el valor que ya se usaba, así
// migrar no cambia ni un píxel; a partir de aquí, un cambio de marca o de
// escala se hace en un único sitio.

// Escala de espaciado (base 4pt). xxs es el micro-ajuste (badges, interlínea).
export const spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  huge: 40,
} as const;

// Radios de esquina.
export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  full: 999,
} as const;

// Paleta semántica (los hex son los que ya existían en la app).
export const colors = {
  // Marca
  primary: '#4F46E5',
  primaryLight: '#6366F1',
  primarySurface: '#EEF2FF', // fondo índigo claro (chips/botones suaves)
  primaryDisabled: '#A5B4FC',
  accentPurple: '#6D28D9', // partículas de phrasal verbs
  accentPurpleSurface: '#F5F3FF',
  accentPurpleBorder: '#DDD6FE', // borde suave púrpura (tarjeta "tu música")

  // Texto
  textPrimary: '#1F2937',
  textStrong: '#374151',
  textSecondary: '#6B7280',
  // El gris claro original (#9CA3AF) daba 2,5:1 sobre blanco; este llega al 4,5:1
  // mínimo de legibilidad (WCAG AA). Se usa en etiquetas pequeñas y ayudas.
  textTertiary: '#6B7280',
  onPrimary: '#FFFFFF',

  // Superficies y bordes
  screen: '#F9FAFB',
  card: '#FFFFFF',
  surfaceSubtle: '#F3F4F6',
  border: '#E5E7EB',
  borderStrong: '#D1D5DB',

  // Peligro / error
  danger: '#DC2626',
  dangerSurface: '#FEE2E2',
  dangerSurfaceSoft: '#FEF2F2',
  closeSurface: '#FEFCE8', // respuesta casi correcta
  dangerBorder: '#FECACA',

  // Éxito
  success: '#16A34A',
  successSurface: '#F0FDF4',
  successText: '#15803D', // texto sobre successSurface (opción correcta del drill)

  // Aviso / ancla de canción (ámbar)
  warning: '#F59E0B',
  warningSurface: '#FEF3C7',
  warningBorder: '#FDE68A', // borde ámbar suave (tarjeta "palabras guardadas")
  warningText: '#92400E',
  warningTextSoft: '#B45309',

  // Info (azul)
  info: '#3B82F6',
  infoSurface: '#DBEAFE',
} as const;

// Tamaños de fuente.
export const fontSize = {
  xxs: 11,
  xs: 12,
  sm: 13,
  base: 14,
  md: 16,
  lg: 18,
  xl: 20,
  xxl: 24,
  display: 28,
  displayLg: 32,
  hero: 56,
} as const;

// Pesos de fuente (tipados como los literales que espera React Native).
export const fontWeight = {
  regular: '400',
  medium: '500',
  semibold: '600',
  bold: '700',
  extrabold: '800',
} as const;

// Maquetación adaptable (plegables, iPhone Duo, tablets). Ver lib/utils/layout.ts
// y la sección "Pantallas anchas y plegables" de docs/design-system.md.
export const layout = {
  // Por debajo de este ancho la pantalla es "compacta" (una columna, como un
  // móvil normal o el Duo cerrado); desde aquí, "ancha" (Duo abierto, tablet).
  wideMinWidth: 600,
  // Ancho máximo del contenido en pantallas anchas: una columna de texto
  // estirada a 800pt se lee mal; mejor centrarla con márgenes.
  contentMaxWidth: 720,
  // Ancho mínimo de cada tarjeta en la rejilla de dos columnas.
  gridItemMinWidth: 280,
  // Tope de las tarjetas de ejercicio (estudio, huecos, drill): así siguen
  // pareciendo una tarjeta y no una franja en pantallas anchas.
  studyMaxWidth: 680,
  // Por debajo de este alto la pantalla es "baja" (iPhone Duo, SE): las tarjetas de
  // estudio aprovechan todo el hueco y se oculta lo secundario.
  shortMaxHeight: 700,
  // Barra de pestañas: alto de la zona de contenido con la etiqueta debajo del
  // icono (compacta) y al lado (ancha). Menos de 56 recorta emoji + etiqueta.
  tabBarContentStacked: 56,
  tabBarContentInline: 44,
  // Relleno inferior mínimo, y cuánto puede meterse la barra en el margen seguro
  // de abajo (la línea de inicio de iOS solo ocupa los ~13pt últimos de 34).
  tabBarMinBottom: 14,
  tabBarInsetOverlap: 12,
} as const;
