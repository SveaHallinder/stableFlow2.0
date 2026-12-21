import React from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { toggleSoftMode, useSoftUI } from '@/design/softUI';
import { color } from '@/design/tokens';

export function BlueFill({ radius = 30 }: { radius?: number }) {
  return (
    <LinearGradient pointerEvents="none" colors={['#5BB2F8', color.tint, '#147DD9']}
      start={{ x: 0.1, y: 0 }} end={{ x: 0.8, y: 1.35 }} style={[StyleSheet.absoluteFill, { borderRadius: radius }]} />
  );
}

export function ModeSwitch() {
  const soft = useSoftUI();
  return (
    <TouchableOpacity onPress={toggleSoftMode} accessibilityRole="switch" accessibilityLabel="Mörkt läge"
      accessibilityState={{ checked: soft.dark }} aria-checked={soft.dark} style={styles.target}>
      <View style={[soft.sunken, styles.track, soft.dark && { alignItems: 'flex-end' }]}>
        <View style={[soft.dark ? soft.blue : soft.pill, styles.thumb]}>
          <Feather name={soft.dark ? 'moon' : 'sun'} color={soft.dark ? '#FFFFFF' : soft.link} size={15} />
        </View>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  target: { minHeight: 44, justifyContent: 'center' },
  track: { width: 66, padding: 4, alignItems: 'flex-start' },
  thumb: { height: 30, width: 30, alignItems: 'center', justifyContent: 'center' },
});
