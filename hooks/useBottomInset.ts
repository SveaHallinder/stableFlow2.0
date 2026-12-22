import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { layout, space } from '@/design/tokens';
import { useIsDesktopWeb } from '@/hooks/useIsDesktopWeb';

/** Fixed tab bar content height (excludes device safe-area inset). */
export const TAB_BAR_HEIGHT = layout.tabBarHeight;

/** Leave room below the last mobile action and the docked tab bar. */
export function useBottomInset() {
  const insets = useSafeAreaInsets();
  return useIsDesktopWeb() ? space.section + space.default : TAB_BAR_HEIGHT + insets.bottom + space.default;
}
