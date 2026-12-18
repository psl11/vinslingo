// Pure breakpoint maths for the adaptive layout, split out from the hook so it
// can be unit-tested at specific viewport sizes without a device.

export type SizeClass = 'compact' | 'medium' | 'expanded';

export interface LayoutMetrics {
  width: number;
  height: number;
  sizeClass: SizeClass;
  isCompact: boolean;
  isWide: boolean;
  isShort: boolean;
  contentMaxWidth: number;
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
    columns: sizeClass === 'expanded' ? 3 : sizeClass === 'medium' ? 2 : 1,
    gutter: isCompact ? 20 : 28,
    // A cover display is short: don't spend 60px of it on empty space.
    headerTop: isShort ? 16 : 60,
  };
}
