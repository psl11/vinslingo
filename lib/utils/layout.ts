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
  /** Top padding for tab screens: safe-area top inset + breathing room. */
  headerTop: number;
  /** Page side padding, including the safe-area insets on that side. */
  padLeft: number;
  padRight: number;
  /** Tabs render as a side rail (it then owns the left inset). */
  railVisible: boolean;
}

export interface SafeInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

const NO_INSETS: SafeInsets = { top: 0, right: 0, bottom: 0, left: 0 };

const COMPACT_MAX = 600;
const EXPANDED_MIN = 900;
const SHORT_MAX = 620;

export function computeLayout(
  width: number,
  height: number,
  insets: SafeInsets = NO_INSETS
): LayoutMetrics {
  const sizeClass: SizeClass =
    width >= EXPANDED_MIN ? 'expanded' : width >= COMPACT_MAX ? 'medium' : 'compact';

  const isCompact = sizeClass === 'compact';
  const isShort = height < SHORT_MAX;
  const gutter = isCompact ? 20 : 28;
  // On wide windows the tabs become a side rail, which absorbs the left inset.
  const railVisible = !isCompact;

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
    gutter,
    // Derived from the real safe area instead of a hardcoded 60: Apple's iPhone
    // Duo guidance warns against device assumptions, and with the iOS 27.1 SDK
    // the outer display's status bar sits on the RIGHT edge, so a fixed top
    // gap would both waste space and leave the right edge unprotected.
    headerTop: insets.top + (isShort ? 8 : 16),
    padLeft: gutter + (railVisible ? 0 : insets.left),
    padRight: gutter + insets.right,
    railVisible,
  };
}
