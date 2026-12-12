import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { layout, space } from '@/design/tokens';
import { useIsDesktopWeb } from '@/hooks/useIsDesktopWeb';

/** Fixed tab bar content height (excludes device safe-area inset). */
export const TAB_BAR_HEIGHT = layout.tabBarHeight;

/**
 * Bottom padding for scroll/content under the absolute tab bar.
 * Mobile: tab bar height + 24 px gap + safe-area bottom.
 * Desktop (no tab bar): section + default spacing.
 */
export function useBottomInset() {
  const insets = useSafeAreaInsets();
  const isDesktopWeb = useIsDesktopWeb();

  if (isDesktopWeb) {
    return space.section + space.default;
  }

  return TAB_BAR_HEIGHT + space.section + insets.bottom;
}
