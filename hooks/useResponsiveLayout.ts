import { useMemo } from 'react';
import { useWindowDimensions, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { computeLayout, type LayoutMetrics } from '../lib/utils/layout';

export interface ResponsiveLayout extends LayoutMetrics {
  /** Estilo listo para el contentContainerStyle de una pantalla de pestañas:
   *  márgenes seguros + contenido centrado con ancho máximo. */
  screenContent: ViewStyle;
  /** Columna centrada con ancho máximo para envolver el contenido de las
   *  pantallas apiladas (música, búsqueda, listados…). */
  screenColumn: ViewStyle;
}

/**
 * Métricas de maquetación ligadas al tamaño REAL y en vivo de la ventana.
 *
 * useWindowDimensions (y no Dimensions.get) a propósito: vuelve a renderizar
 * cuando la ventana cambia de tamaño, que es justo lo que pasa al abrir o cerrar
 * un plegable como el iPhone Duo, al girar o al redimensionar el navegador.
 */
export function useResponsiveLayout(): ResponsiveLayout {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  return useMemo(() => {
    const metrics = computeLayout(width, height, insets);
    return {
      ...metrics,
      screenContent: {
        width: '100%',
        maxWidth: metrics.contentMaxWidth,
        alignSelf: 'center',
        paddingTop: metrics.headerTop,
        paddingLeft: metrics.padLeft,
        paddingRight: metrics.padRight,
      },
      screenColumn: {
        flex: 1,
        width: '100%',
        maxWidth: metrics.contentMaxWidth,
        alignSelf: 'center',
      },
    };
  }, [width, height, insets]);
}
