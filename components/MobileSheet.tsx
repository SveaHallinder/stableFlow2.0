import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { MotionModal } from '@/components/Motion';
import { theme } from '@/components/theme';
import { useSoftUI } from '@/design/softUI';

type SheetProps = React.PropsWithChildren<{ title: string; onClose: () => void; busy?: boolean }>;

export function MobileSheet({ title, onClose, busy, children }: SheetProps) {
  const soft = useSoftUI();
  const insets = useSafeAreaInsets();
  const close = () => { if (!busy) onClose(); };
  return (
    <MotionModal visible transparent animationType="slide" onRequestClose={close}>
      <View style={styles.overlay}>
        <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={close} />
        <View accessibilityViewIsModal style={[styles.sheet, { backgroundColor: soft.surface, paddingBottom: insets.bottom + 16 }]}>
          <View style={styles.header}>
            <Text accessibilityRole="header" style={[styles.title, { color: soft.text }]}>{title}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Stäng" disabled={busy} onPress={close} style={styles.close}>
              <Feather name="x" size={20} color={soft.text} />
            </Pressable>
          </View>
          <ScrollView style={{ flexGrow: 0 }}>{children}</ScrollView>
        </View>
      </View>
    </MotionModal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,10,26,0.38)', justifyContent: 'flex-end' },
  sheet: { maxHeight: '85%', paddingHorizontal: 20, paddingTop: 12, borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  title: { flex: 1, fontSize: 19, fontFamily: theme.fonts.medium },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
