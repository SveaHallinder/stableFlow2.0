import { useSoftScreen } from '@/design/softUI';
import React from 'react';
import { ActivityIndicator, Animated, Platform, StatusBar, StyleSheet, Text, View } from 'react-native';
import Logo from '@/assets/images/figma/logo.svg';
import { theme } from './theme';
import { useReducedMotion } from './Motion';

export function BrandSplash({ label }: { label?: string }) {
  const { styles, soft } = useSoftScreen(baseStyles);
  return (
    <View style={styles.splash} accessibilityRole="progressbar" accessibilityLabel={label ?? 'StableFlow'}>
      <StatusBar barStyle={soft.dark ? 'light-content' : 'dark-content'} />
      <Logo width={88} height={96} />
      {label && <View style={styles.caption}>
        <ActivityIndicator color={theme.colors.primary} />
        <Text style={styles.label}>{label}</Text>
      </View>}
    </View>
  );
}

export function LoadingOverlay({ visible, children }: React.PropsWithChildren<{ visible: boolean }>) {
  const { styles } = useSoftScreen(baseStyles);
  const reduced = useReducedMotion();
  const [present, setPresent] = React.useState(visible);
  const [opacity] = React.useState(() => new Animated.Value(1));
  React.useLayoutEffect(() => {
    if (visible) { opacity.setValue(1); setPresent(true); return; }
    if (!present) return;
    if (reduced) { setPresent(false); return; }
    const fade = Animated.timing(opacity, { toValue: 0, duration: 160, useNativeDriver: Platform.OS !== 'web' });
    fade.start(({ finished }) => { if (finished) setPresent(false); });
    return () => fade.stop();
  }, [opacity, present, reduced, visible]);
  if (!visible && !present) return null;
  return (
    <Animated.View pointerEvents={visible ? 'auto' : 'none'} aria-hidden={!visible}
      style={[StyleSheet.absoluteFill, styles.overlay, { opacity }]}>
      <LoadingRows />
      {children}
    </Animated.View>
  );
}

export function LoadingRows() {
  const { styles } = useSoftScreen(baseStyles);
  const reduced = useReducedMotion();
  const [opacity] = React.useState(() => new Animated.Value(1));
  React.useEffect(() => {
    if (reduced) { opacity.setValue(1); return; }
    const pulse = Animated.loop(Animated.sequence([0.55, 1].map(toValue =>
      Animated.timing(opacity, { toValue, duration: 720, useNativeDriver: Platform.OS !== 'web', isInteraction: false }))));
    pulse.start();
    return () => pulse.stop();
  }, [opacity, reduced]);
  return (
    <Animated.View style={[styles.rows, { opacity }]} accessibilityRole="progressbar" accessibilityLabel="Laddar...">
      {[0, 1, 2].map(index => (
        <View key={index} style={styles.row}>
          <View style={styles.avatar} />
          <View style={styles.copy}>
            <View style={styles.title} />
            <View style={styles.line} />
          </View>
        </View>
      ))}
    </Animated.View>
  );
}

const baseStyles = StyleSheet.create({
  overlay: { backgroundColor: theme.colors.background, alignItems: 'center', justifyContent: 'center', gap: 16 },
  splash: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.background },
  caption: { position: 'absolute', top: '65%', gap: 16 },
  label: { color: theme.colors.secondaryText, fontSize: 14 },
  rows: { width: '100%', maxWidth: 640, gap: 16, padding: 16 },
  row: { padding: 16, backgroundColor: theme.colors.surface, borderRadius: 16, flexDirection: 'row', gap: 16 },
  avatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: theme.colors.surfaceTint },
  copy: { flex: 1, justifyContent: 'center', gap: 8 },
  title: { width: '48%', height: 16, borderRadius: 8, backgroundColor: theme.colors.surfaceTint },
  line: { width: '88%', height: 12, borderRadius: 8, backgroundColor: theme.colors.surfaceTint },
});
