import { computeLayout } from '../layout';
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
