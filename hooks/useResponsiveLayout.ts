import { Platform, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { computeLayout, type LayoutMetrics, type SizeClass } from '../lib/utils/layout';

export type { LayoutMetrics, SizeClass };

/**
 * Adaptive layout metrics driven by the LIVE window size.
 *
 * Uses useWindowDimensions (not Dimensions.get) on purpose: it re-renders when
 * the window resizes, which is exactly what happens when a foldable is opened
 * or closed, when the app is resized in split view, or on rotation. A one-off
 * Dimensions.get() snapshot would leave the UI laid out for the previous screen
 * after a fold.
 *
 * Breakpoints are generic tiers, not any specific device's dimensions, so this
 * adapts to a narrow cover display, an unfolded inner display, a tablet and an
 * ordinary phone alike.
 */
export function useResponsiveLayout(): LayoutMetrics {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // iOS tab screens let UIKit inset their ScrollView below the status bar and
  // above the tab bar (contentInsetAdjustmentBehavior="automatic").
  return computeLayout(width, height, insets, { systemInsetsTop: Platform.OS === 'ios' });
}
