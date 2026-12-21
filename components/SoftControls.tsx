import React from 'react';
import { StyleSheet, Pressable, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { selectionHaptic, useReducedMotion } from './Motion';
import { Feather } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { toggleSoftMode, useSoftUI } from '@/design/softUI';
import { color } from '@/design/tokens';

export function BlueFill({ radius = 30 }: { radius?: number }) {
  return (
    <LinearGradient pointerEvents="none" colors={['#38A3F6', color.tint]}
      start={{ x: 0.1, y: 0 }} end={{ x: 0.8, y: 1.35 }} style={[StyleSheet.absoluteFill, { borderRadius: radius }]} />
  );
}

export function ModeSwitch() {
  const soft = useSoftUI();
  const reduced = useReducedMotion();
  const x = useSharedValue(soft.dark ? 24 : 0);
  React.useEffect(() => {
    const target = soft.dark ? 24 : 0;
    x.value = reduced ? target : withSpring(target, { damping: 22, stiffness: 360 });
  }, [reduced, soft.dark, x]);
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return (
    <Pressable onPress={() => { selectionHaptic(); toggleSoftMode(); }} accessibilityRole="switch" accessibilityLabel="Mörkt läge"
      accessibilityState={{ checked: soft.dark }} aria-checked={soft.dark} style={styles.target}>
      <View style={[soft.field, styles.track]}>
        <Animated.View style={[soft.dark ? soft.blue : soft.selected, styles.thumb, slide]}>
          <Feather name={soft.dark ? 'moon' : 'sun'} color={soft.dark ? '#FFFFFF' : soft.link} size={15} />
        </Animated.View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  target: { minHeight: 44, justifyContent: 'center' },
  track: { width: 62, padding: 4, alignItems: 'flex-start' },
  thumb: { height: 30, width: 30, alignItems: 'center', justifyContent: 'center' },
});
