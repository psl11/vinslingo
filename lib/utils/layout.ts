// Cálculo puro de la maquetación adaptable, separado del hook para poder
// testearlo con tamaños concretos sin dispositivo.
//
// Referencias medidas en un iPhone Duo real (PWA en modo standalone, dic 2026):
// - Pantalla exterior: ~380pt de ancho útil. La barra de estado va en una
//   columna vertical en el borde DERECHO (no arriba), y iOS la deja fuera del
//   área de la web.
// - Pantalla interior en horizontal: ~810 x 626pt útiles, misma columna a la
//   derecha.
// Nada aquí depende de un modelo concreto: solo del tamaño real de la ventana
// y de los márgenes seguros, así que sirve igual para tablets y otros plegables.
import { layout, spacing } from '../../constants/theme';

export interface SafeInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface LayoutMetrics {
  width: number;
  height: number;
  /** Ventana ancha (Duo abierto, tablet, horizontal): rejilla de 2 columnas. */
  isWide: boolean;
  /** Ventana baja (iPhone Duo, SE): priorizar el alto de la tarjeta de estudio. */
  isShort: boolean;
  /** Margen superior de las pantallas de pestañas: margen seguro + aire. */
  headerTop: number;
  /** Márgenes laterales, incluido el margen seguro de cada lado. */
  padLeft: number;
  padRight: number;
  /** Tope de ancho del contenido (en compacto, el propio ancho). */
  contentMaxWidth: number;
}

const NO_INSETS: SafeInsets = { top: 0, right: 0, bottom: 0, left: 0 };

export function computeLayout(
  width: number,
  height: number,
  insets: SafeInsets = NO_INSETS
): LayoutMetrics {
  const isWide = width >= layout.wideMinWidth;
  const gutter = isWide ? spacing.xxl : spacing.xl;
  return {
    width,
    height,
    isWide,
    isShort: height < layout.shortMaxHeight,
    // Sale del margen seguro real en vez de un 60 fijo: en la PWA iOS ya deja
    // la barra de estado fuera (margen 0) y el 60 era hueco vacío; en nativo
    // el margen superior del Dynamic Island es 59, y el 60 lo libraba por 1pt.
    // En el Duo con la barra de estado a la derecha, el margen superior es ~0.
    headerTop: insets.top + spacing.xl,
    padLeft: gutter + insets.left,
    padRight: gutter + insets.right,
    contentMaxWidth: isWide ? layout.contentMaxWidth : width,
  };
}

export interface TabBarMetrics {
  height: number;
  paddingTop: number;
  paddingBottom: number;
}

/**
 * Alto y relleno de la barra de pestañas. El margen seguro inferior y el relleno
 * propio NO se suman: ya hay aire de sobra en el margen (en la PWA del Duo son
 * ~34pt, no 0), y sumarlos dejaba casi 60pt en blanco bajo las etiquetas.
 */
export function computeTabBar(insetBottom: number, isWide: boolean): TabBarMetrics {
  const paddingTop = spacing.sm;
  const paddingBottom = Math.max(layout.tabBarMinBottom, insetBottom - layout.tabBarInsetOverlap);
  const content = isWide ? layout.tabBarContentInline : layout.tabBarContentStacked;
  return { height: paddingTop + content + paddingBottom, paddingTop, paddingBottom };
}
