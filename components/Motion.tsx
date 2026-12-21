import { useSoftUI } from '@/design/softUI';
import { useIsDesktopWeb } from '@/hooks/useIsDesktopWeb';
import React from 'react';
import {
  AccessibilityInfo, Animated, Easing, Modal as NativeModal, Platform,
  Pressable, StyleSheet, TouchableOpacity, View, type ViewStyle, type StyleProp,
} from 'react-native';
import Reanimated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { theme } from './theme';
import { radius } from '@/design/tokens';

const ReducedMotion = React.createContext(false);
const preference = Platform.OS === 'web' && typeof window !== 'undefined'
  ? window.matchMedia?.('(prefers-reduced-motion: reduce)') : undefined;

export function MotionProvider({ children }: React.PropsWithChildren) {
  const [reduced, setReduced] = React.useState(preference?.matches ?? false);
  React.useEffect(() => {
    if (preference) {
      const update = () => setReduced(preference.matches);
      preference.addEventListener('change', update);
      return () => preference.removeEventListener('change', update);
    }
    let current = true;
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', value => {
      current = false;
      setReduced(value);
    });
    void AccessibilityInfo.isReduceMotionEnabled().then(value => {
      if (current) setReduced(value);
    }).catch(() => { /* Keep the default if the preference is unavailable. */ });
    return () => { current = false; subscription.remove(); };
  }, []);
  return <ReducedMotion.Provider value={reduced}>{children}</ReducedMotion.Provider>;
}

export const useReducedMotion = () => React.useContext(ReducedMotion);
const easeOut = Easing.out(Easing.cubic);
const timing = (value: Animated.Value, toValue: number, duration: number, delay = 0) =>
  Animated.timing(value, { toValue, duration, delay, easing: easeOut, useNativeDriver: Platform.OS !== 'web' });

export function selectionHaptic() {
  if (Platform.OS === 'ios') void Haptics.selectionAsync().catch(() => { /* Unavailable on simulator. */ });
}

const SpringPressable = Reanimated.createAnimatedComponent(Pressable);
const pressSpring = { damping: 20, stiffness: 420 };
type ButtonProps = React.ComponentProps<typeof TouchableOpacity>;

export function MotionButton(props: ButtonProps) {
  const desktop = useIsDesktopWeb();
  return desktop ? <DesktopButton {...props} /> : <MobileButton {...props} />;
}

function MobileButton({ onPressIn, onPressOut, style, activeOpacity: _opacity, ...props }: ButtonProps) {
  const reduced = useReducedMotion();
  const scale = useSharedValue(1);
  const motion = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <SpringPressable
      {...props}
      style={[style, !reduced && motion]}
      onPressIn={event => {
        if (!reduced) scale.set(withSpring(0.97, pressSpring));
        onPressIn?.(event);
      }}
      onPressOut={event => {
        scale.set(reduced ? 1 : withSpring(1, pressSpring));
        onPressOut?.(event);
      }}
    />
  );
}

const AnimatedTouch = Animated.createAnimatedComponent(TouchableOpacity);

function DesktopButton({ onPressIn, onPressOut, style, ...props }: React.ComponentProps<typeof TouchableOpacity>) {
  const reduced = useReducedMotion();
  const [scale] = React.useState(() => new Animated.Value(1));
  return (
    <AnimatedTouch
      {...props}
      style={[style, !reduced && { transform: [{ scale }] }]}
      onPressIn={event => {
        if (!reduced) timing(scale, 0.97, 150).start();
        onPressIn?.(event);
      }}
      onPressOut={event => {
        if (!reduced) timing(scale, 1, 120).start();
        onPressOut?.(event);
      }}
    />
  );
}

export function MotionModal({ animationType, ...props }: React.ComponentProps<typeof NativeModal>) {
  const reduced = useReducedMotion();
  // On web the outgoing native slide retains its focus trap while the next
  // dialog is already accepting input. Release it immediately on dismissal.
  if (Platform.OS === 'web') {
    const { visible = true, children, ...rest } = props;
    return (
      <NativeModal {...rest} visible={visible} animationType="none">
        {visible && <Reveal style={styles.fill} vertical={animationType === 'slide' ? 24 : 0}>{children}</Reveal>}
      </NativeModal>
    );
  }
  return <NativeModal {...props} animationType={reduced ? 'none' : animationType} />;
}

export function Reveal({ children, index = 0, offset = 0, vertical = 0, style }: React.PropsWithChildren<{
  index?: number; offset?: number; vertical?: number; style?: StyleProp<ViewStyle>;
}>) {
  const reduced = useReducedMotion();
  const [progress] = React.useState(() => new Animated.Value(reduced ? 1 : 0));
  const element = React.useRef<View>(null);
  const [delay] = React.useState(() => Math.min(index, 4) * 30);
  React.useLayoutEffect(() => {
    if (reduced) { progress.setValue(1); return; }
    // Use the browser's animation timeline, independent of changes to the
    // wall clock. Without Web Animations the content is immediately visible.
    if (Platform.OS === 'web') {
      const node = element.current;
      if (!(node instanceof HTMLElement)) return;
      const entrance = node.animate?.([
        { opacity: 0, transform: `translate(${offset}px, ${vertical}px)` },
        { opacity: 1, transform: 'translate(0, 0)' },
      ], { duration: 200, delay, easing: 'ease-out', fill: 'backwards' });
      return () => entrance?.cancel();
    }
    const animation = timing(progress, 1, 200, delay);
    animation.start();
    return () => animation.stop();
  }, [progress, reduced, delay, offset, vertical]);
  if (Platform.OS === 'web') return <View ref={element} style={style}>{children}</View>;
  return (
    <Animated.View style={[style, {
      opacity: progress,
      transform: [
        { translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [offset, 0] }) },
        { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [vertical, 0] }) },
      ],
    }]}>
      {children}
    </Animated.View>
  );
}

// Both edges follow the same selection, with a slight stretch while travelling.
export function SegmentTrack({ index, count, children, style, accessibilityRole, underline, pill }: React.PropsWithChildren<{
  index: number; count: number; style: StyleProp<ViewStyle>; accessibilityRole?: 'tablist'; underline?: boolean; pill?: boolean;
}>) {
  const reduced = useReducedMotion();
  const soft = useSoftUI();
  const mobile = !useIsDesktopWeb();
  const [width, setWidth] = React.useState(0);
  const [position] = React.useState(() => new Animated.Value(index));
  const [stretch] = React.useState(() => new Animated.Value(1));
  const previous = React.useRef(index);
  React.useEffect(() => {
    const unchanged = previous.current === index;
    previous.current = index;
    if (reduced || unchanged) { position.setValue(index); stretch.setValue(1); return; }
    const animation = Animated.parallel([
      timing(position, index, 200),
      Animated.sequence([timing(stretch, 1.08, 80), timing(stretch, 1, 120)]),
    ]);
    animation.start();
    return () => animation.stop();
  }, [position, stretch, reduced, index]);
  return (
    <View accessibilityRole={accessibilityRole} style={[styles.track, style, mobile && !underline && (pill ? { backgroundColor: 'transparent' } : soft.field), pill && styles.pill]} onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}>
      <Animated.View pointerEvents="none" style={[styles.thumb, underline && styles.underline, mobile && !underline && soft.tab, !mobile && pill && styles.pill, {
        width: Math.max(0, width / count - 8),
        transform: [{ translateX: Animated.multiply(position, width / count) }, { scaleX: stretch }],
      }]} />
      {children}
    </View>
  );
}

export function useFieldShake() {
  const reduced = useReducedMotion();
  const [translateX] = React.useState(() => new Animated.Value(0));
  const shake = React.useCallback(() => {
    if (reduced) return;
    translateX.stopAnimation();
    Animated.sequence([6, -4, 2, -1, 0].map(x => timing(translateX, x, 48))).start();
  }, [reduced, translateX]);
  return { shake, style: { transform: [{ translateX }] } };
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  pill: { borderRadius: radius.full },
  track: { flexDirection: 'row', overflow: 'hidden', borderRadius: 24 },
  underline: { top: 'auto', bottom: 0, height: 2, backgroundColor: theme.brand.tint },
  thumb: { position: 'absolute', top: 4, bottom: 4, left: 4, borderRadius: 20, backgroundColor: theme.colors.surface },
});
