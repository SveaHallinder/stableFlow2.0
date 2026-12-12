import React from 'react';
import type { PropsWithChildren } from 'react';
import {
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { color, layout, radius, shadow, space } from '@/design/tokens';
import { systemFonts, systemPalette } from '@/design/system';
import { TAB_BAR_HEIGHT } from '@/hooks/useBottomInset';
import { useIsDesktopWeb } from '@/hooks/useIsDesktopWeb';

type FABProps = PropsWithChildren<{
  label: string;
  onPress: () => void;
  accessibilityLabel?: string;
  disabled?: boolean;
  /** Hide on desktop web (header actions cover create). Default true. */
  hideOnDesktop?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}>;

const FAB_SIZE = 56;

/**
 * Primary create FAB — bottom-right, above the tab bar / safe area.
 */
export function FAB({
  label,
  onPress,
  accessibilityLabel,
  disabled,
  hideOnDesktop = true,
  style,
  testID,
  children,
}: FABProps) {
  const insets = useSafeAreaInsets();
  const isDesktopWeb = useIsDesktopWeb();

  if (hideOnDesktop && isDesktopWeb) {
    return null;
  }

  const bottom = isDesktopWeb
    ? space.section
    : TAB_BAR_HEIGHT + insets.bottom + space.default;

  return (
    <View pointerEvents="box-none" style={[styles.host, { bottom, right: layout.screenMargin }, style]}>
      <TouchableOpacity
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityState={{ disabled: Boolean(disabled) }}
        disabled={disabled}
        onPress={onPress}
        activeOpacity={0.88}
        style={[styles.button, disabled && styles.disabled]}
      >
        {children ?? (
          <>
            <Ionicons name="add" size={22} color={systemPalette.textPrimary} />
            <Text numberOfLines={1} style={styles.label}>
              {label}
            </Text>
          </>
        )}
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  host: {
    position: 'absolute',
    zIndex: 20,
    elevation: 20,
  },
  button: {
    minHeight: FAB_SIZE,
    minWidth: FAB_SIZE,
    maxWidth: 220,
    paddingHorizontal: space.default,
    borderRadius: radius.full,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.tight,
    backgroundColor: color.card,
    borderWidth: 1,
    borderColor: color.divider,
    ...(Platform.OS === 'android'
      ? { elevation: shadow.android.medium }
      : Platform.OS === 'ios'
        ? shadow.ios.medium
        : shadow.ios.small),
  },
  disabled: {
    opacity: 0.5,
  },
  label: {
    fontFamily: systemFonts.semibold,
    fontSize: 14,
    fontWeight: '600',
    color: systemPalette.textPrimary,
    letterSpacing: -0.2,
  },
});
