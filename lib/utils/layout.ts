// Pure breakpoint maths for the adaptive layout, split out from the hook so it
// can be unit-tested at specific viewport sizes without a device.
//
// Reference viewports (iPhone Duo, Sept 2026; point sizes from developer
// reports, not Apple docs): outer display 466x678 pt; inner display 669x951 pt
// (some estimates say 626x890), 951x669 when rotated. Breakpoints are chosen so
// both inner estimates land in the 'medium' tier and the outer one in 'compact'.

export type SizeClass = 'compact' | 'medium' | 'expanded';

export interface LayoutMetrics {
  width: number;
  height: number;
  sizeClass: SizeClass;
  isCompact: boolean;
  isWide: boolean;
  isShort: boolean;
  contentMaxWidth: number;
  /** Cap for study cards: narrower than text content so a card keeps a card
   *  shape on wide/landscape screens instead of becoming a band. */
  cardMaxWidth: number;
  columns: number;
  gutter: number;
  headerTop: number;
}

const COMPACT_MAX = 600;
const EXPANDED_MIN = 900;
const SHORT_MAX = 620;

export function computeLayout(width: number, height: number): LayoutMetrics {
  const sizeClass: SizeClass =
    width >= EXPANDED_MIN ? 'expanded' : width >= COMPACT_MAX ? 'medium' : 'compact';

  const isCompact = sizeClass === 'compact';
  const isShort = height < SHORT_MAX;

  return {
    width,
    height,
    sizeClass,
    isCompact,
    isWide: !isCompact,
    isShort,
    // Long measures are hard to read; cap and centre rather than stretching a
    // single column across an unfolded display.
    contentMaxWidth: sizeClass === 'expanded' ? 760 : sizeClass === 'medium' ? 620 : width,
    cardMaxWidth: Math.min(width, 560),
    columns: sizeClass === 'expanded' ? 3 : sizeClass === 'medium' ? 2 : 1,
    gutter: isCompact ? 20 : 28,
    // A cover display is short: don't spend 60px of it on empty space.
    headerTop: isShort ? 16 : 60,
  };
}
