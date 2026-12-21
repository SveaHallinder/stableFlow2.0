import { layout, space } from '@/design/tokens';
import { useIsDesktopWeb } from '@/hooks/useIsDesktopWeb';

/** Fixed tab bar content height (excludes device safe-area inset). */
export const TAB_BAR_HEIGHT = layout.tabBarHeight;

/** The in-flow tab bar owns the safe area. Lists only need their trailing gap. */
export function useBottomInset() {
  return useIsDesktopWeb() ? space.section + space.default : space.section;
}
