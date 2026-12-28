import { computeLayout, computeTabBar } from '../layout';
import { layout, spacing } from '../../../constants/theme';

describe('computeLayout', () => {
  it('Duo cerrado (PWA, ~380pt): una columna a todo el ancho', () => {
    const l = computeLayout(380, 678);
    expect(l.isWide).toBe(false);
    expect(l.contentMaxWidth).toBe(380);
    expect(l.padLeft).toBe(spacing.xl);
  });

  it('Duo abierto en horizontal (PWA, ~810pt): ancha y con tope de ancho', () => {
    const l = computeLayout(810, 626);
    expect(l.isWide).toBe(true);
    expect(l.contentMaxWidth).toBe(layout.contentMaxWidth);
    expect(l.padLeft).toBe(spacing.xxl);
  });

  it('el umbral de "ancha" está en layout.wideMinWidth', () => {
    expect(computeLayout(layout.wideMinWidth - 1, 900).isWide).toBe(false);
    expect(computeLayout(layout.wideMinWidth, 900).isWide).toBe(true);
  });

  it('sin margen seguro arriba (PWA, Duo) no deja el hueco fijo de 60', () => {
    expect(computeLayout(380, 678).headerTop).toBe(spacing.xl);
  });

  it('en nativo libra el Dynamic Island con aire (el 60 fijo lo libraba por 1pt)', () => {
    const l = computeLayout(393, 852, { top: 59, right: 0, bottom: 34, left: 0 });
    expect(l.headerTop).toBe(59 + spacing.xl);
  });

  it('una barra de estado en el borde derecho suma su margen a ese lado', () => {
    const l = computeLayout(466, 678, { top: 0, right: 84, bottom: 20, left: 0 });
    expect(l.padRight).toBe(spacing.xl + 84);
    expect(l.padLeft).toBe(spacing.xl);
    expect(l.headerTop).toBe(spacing.xl);
  });
});

describe('isShort', () => {
  it('las dos pantallas del Duo son bajas; un iPhone normal no', () => {
    expect(computeLayout(380, 678).isShort).toBe(true);
    expect(computeLayout(810, 626).isShort).toBe(true);
    expect(computeLayout(393, 793).isShort).toBe(false);
  });
});

describe('computeTabBar', () => {
  it('sin margen seguro mantiene el alto de siempre (78) y su relleno', () => {
    expect(computeTabBar(0, false)).toEqual({ height: 78, paddingTop: 8, paddingBottom: 14 });
  });

  it('con la línea de inicio de iOS (34) no suma los dos huecos (antes 112)', () => {
    const t = computeTabBar(34, false);
    expect(t.paddingBottom).toBe(22);
    expect(t.height).toBe(86);
  });

  it('nunca recorta la zona de contenido ni pisa la línea de inicio (~13pt)', () => {
    for (const inset of [0, 10, 20, 21, 34, 48]) {
      for (const wide of [false, true]) {
        const t = computeTabBar(inset, wide);
        const content = wide ? layout.tabBarContentInline : layout.tabBarContentStacked;
        expect(t.height - t.paddingTop - t.paddingBottom).toBe(content);
        expect(t.paddingBottom).toBeGreaterThanOrEqual(14);
      }
    }
  });

  it('abierta (etiqueta al lado del icono) la barra es más baja', () => {
    expect(computeTabBar(34, true).height).toBeLessThan(computeTabBar(34, false).height);
  });
});
