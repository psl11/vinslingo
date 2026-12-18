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
  /** Top padding for tab screens: breathing room, plus the safe-area top
   *  inset unless the platform already insets the scroll content for it. */
  headerTop: number;
  /** Page side padding, including the safe-area insets on that side (e.g. the
   *  iPhone Duo's system rail on the trailing edge). */
  padLeft: number;
  padRight: number;
}

export interface LayoutOptions {
  /** True when the scroll view's content is already inset below the status
   *  bar by the system (iOS tab screens use contentInsetAdjustmentBehavior
   *  "automatic"), so adding insets.top again would double the gap. */
  systemInsetsTop?: boolean;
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
  insets: SafeInsets = NO_INSETS,
  { systemInsetsTop = false }: LayoutOptions = {}
): LayoutMetrics {
  const sizeClass: SizeClass =
    width >= EXPANDED_MIN ? 'expanded' : width >= COMPACT_MAX ? 'medium' : 'compact';

  const isCompact = sizeClass === 'compact';
  const isShort = height < SHORT_MAX;
  const gutter = isCompact ? 20 : 28;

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
    headerTop: (systemInsetsTop ? 0 : insets.top) + (isShort ? 8 : 16),
    // Horizontal insets are never added by the system to a vertical scroll
    // view, so they are always padded here. With the iOS 27.1 SDK the Duo's
    // status bar and tab bar live in a rail on the trailing edge (Expo: an 84pt
    // inset), which is what insets.right carries there.
    padLeft: gutter + insets.left,
    padRight: gutter + insets.right,
  };
}
