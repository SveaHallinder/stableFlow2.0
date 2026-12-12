import React from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Chip } from '@/components/Primitives';
import { color, space } from '@/design/tokens';
import { systemFonts, systemPalette } from '@/design/system';

export type SegmentOption<T extends string> = {
  value: T;
  label: string;
  accessibilityLabel?: string;
};

type SegmentedControlProps<T extends string> = {
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
};

/** Compact top segmented control (e.g. Hästar | Hagar). */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  accessibilityLabel,
  style,
}: SegmentedControlProps<T>) {
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
      style={[styles.row, style]}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <Chip
            key={option.value}
            label={option.label}
            active={active}
            accessibilityRole="tab"
            accessibilityLabel={option.accessibilityLabel ?? option.label}
            accessibilityState={{ selected: active }}
            {...(Platform.OS === 'web' ? { 'aria-selected': active } : {})}
            onPress={() => onChange(option.value)}
            style={[styles.chip, active && styles.chipActive]}
            textStyle={[styles.label, active && styles.labelActive]}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: space.tight,
    padding: 0,
    borderRadius: 0,
    backgroundColor: 'transparent',
  },
  chip: {
    flex: 1,
    minHeight: space.touchTarget,
    borderWidth: 0,
    backgroundColor: color.cardGlass,
  },
  chipActive: {
    backgroundColor: color.ink,
    borderWidth: 0,
  },
  label: {
    fontFamily: systemFonts.medium,
    fontSize: 14,
    fontWeight: '500',
    color: systemPalette.textSecondary,
    textAlign: 'center',
  },
  labelActive: {
    color: systemPalette.textInverse,
    fontFamily: systemFonts.semibold,
    fontWeight: '600',
  },
});
