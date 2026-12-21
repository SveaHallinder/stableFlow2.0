import React from 'react';
import { Platform, View } from 'react-native';
import { useNavigationState, useRoute } from 'expo-router/react-navigation';
import { useSoftUI } from '@/design/softUI';
import { useIsDesktopWeb } from '@/hooks/useIsDesktopWeb';
import { useReducedMotion } from './Motion';

// Expo Router's native stack already handles the iOS edge swipe. On web the
// stack only toggles display, so reveal the active route without remounting it.
function WebStackFrame({ children }: React.PropsWithChildren) {
  const { key } = useRoute();
  const index = useNavigationState(state => state.index);
  const focused = useNavigationState(state => state.routes[state.index]?.key === key);
  const reduced = useReducedMotion();
  const previous = React.useRef(0);
  const frame = React.useRef<View>(null);
  React.useLayoutEffect(() => {
    const delta = index - previous.current;
    previous.current = index;
    const node = frame.current;
    if (reduced || !focused || !delta || !(node instanceof HTMLElement)) return;
    const transition = node.animate?.([
      { transform: `translateX(${delta > 0 ? 32 : -24}px)` },
      { transform: 'translateX(0)' },
    ], { duration: delta > 0 ? 200 : 160, easing: 'ease-out' });
    return () => transition?.cancel();
  }, [index, focused, reduced]);
  return (
    <View style={{ flex: 1, overflow: 'hidden' }}>
      <View ref={frame} style={{ flex: 1 }}>{children}</View>
    </View>
  );
}

export const stackLayout = Platform.OS === 'web'
  ? ({ children }: React.PropsWithChildren) => <WebStackFrame>{children}</WebStackFrame>
  : undefined;

export function useStackOptions() {
  const reduced = useReducedMotion();
  const soft = useSoftUI();
  const desktop = useIsDesktopWeb();
  return {
    headerShown: false,
    gestureEnabled: true,
    ...(!desktop && { contentStyle: { backgroundColor: soft.canvas } }),
    animation: reduced ? 'none' as const : Platform.OS === 'ios' ? 'default' as const : 'slide_from_right' as const,
    ...(Platform.OS !== 'ios' && { animationDuration: 220, fullScreenGestureEnabled: true }),
  };
}
