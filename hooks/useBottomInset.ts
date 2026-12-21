import { layout, space } from '@/design/tokens';
import { useIsDesktopWeb } from '@/hooks/useIsDesktopWeb';

/** Fixed tab bar content height (excludes device safe-area inset). */
export const TAB_BAR_HEIGHT = layout.tabBarHeight;

/** Leave room below the last mobile action and the floating dock. */
export function useBottomInset() {
  return useIsDesktopWeb() ? space.section + space.default : 100;
}
