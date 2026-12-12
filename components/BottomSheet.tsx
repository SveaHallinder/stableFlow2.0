import React from 'react';
import type { PropsWithChildren, ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { color, layout, radius, space } from '@/design/tokens';
import { systemFonts, systemPalette, systemTypography } from '@/design/system';
import { Button } from '@/components/Primitives';

type BottomSheetProps = PropsWithChildren<{
  visible: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  /** Disable backdrop/hardware close (e.g. while saving). */
  dismissible?: boolean;
  /** Scroll long form content. Default true. */
  scrollable?: boolean;
  primaryLabel?: string;
  primaryDisabled?: boolean;
  onPrimary?: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
  headerRight?: ReactNode;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  testID?: string;
  accessibilityLabel?: string;
}>;

/**
 * Shared mobile bottom sheet — rounded top, drag handle, backdrop dismiss,
 * safe-area padding, and keyboard avoidance. Uses design tokens only.
 */
export function BottomSheet({
  visible,
  onClose,
  title,
  description,
  dismissible = true,
  scrollable = true,
  primaryLabel,
  primaryDisabled,
  onPrimary,
  secondaryLabel,
  onSecondary,
  headerRight,
  style,
  contentStyle,
  testID,
  accessibilityLabel,
  children,
}: BottomSheetProps) {
  const insets = useSafeAreaInsets();
  const hasActions = Boolean(primaryLabel || secondaryLabel);
  const handleClose = React.useCallback(() => {
    if (dismissible) onClose();
  }, [dismissible, onClose]);

  const body = (
    <>
      {(title || description || headerRight) ? (
        <View style={styles.header}>
          <View style={styles.headerText}>
            {title ? (
              <Text accessibilityRole="header" style={styles.title}>
                {title}
              </Text>
            ) : null}
            {description ? <Text style={styles.description}>{description}</Text> : null}
          </View>
          {headerRight}
        </View>
      ) : null}
      {scrollable ? (
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[styles.content, contentStyle]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.content, contentStyle]}>{children}</View>
      )}
      {hasActions ? (
        <View style={styles.actions}>
          {secondaryLabel ? (
            <Button
              variant="secondary"
              label={secondaryLabel}
              onPress={onSecondary}
              disabled={!dismissible}
              style={styles.actionButton}
            />
          ) : null}
          {primaryLabel ? (
            <Button
              variant="primary"
              label={primaryLabel}
              onPress={() => {
                if (!primaryDisabled) onPrimary?.();
              }}
              disabled={primaryDisabled || !dismissible}
              style={styles.actionButton}
            />
          ) : null}
        </View>
      ) : null}
    </>
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={handleClose}
      statusBarTranslucent
    >
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            accessibilityLabel
              ? `Stäng ${accessibilityLabel.toLowerCase()}`
              : title
                ? `Stäng ${title.toLowerCase()}`
                : 'Stäng'
          }
          style={styles.backdrop}
          onPress={handleClose}
          disabled={!dismissible}
        />
        <View
          testID={testID}
          accessibilityViewIsModal
          accessibilityLabel={accessibilityLabel ?? title}
          style={[
            styles.sheet,
            { paddingBottom: Math.max(space.default, insets.bottom + space.tight) },
            style,
          ]}
        >
          <View style={styles.handle} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
          {body}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: systemPalette.overlay,
  },
  sheet: {
    maxHeight: '92%',
    backgroundColor: color.card,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingTop: space.tight,
    ...Platform.select({
      ios: {
        shadowColor: '#0F1626',
        shadowOpacity: 0.14,
        shadowRadius: 24,
        shadowOffset: { width: 0, height: -8 },
      },
      android: { elevation: 16 },
      default: {},
    }),
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: radius.full,
    backgroundColor: color.divider,
    marginBottom: space.tight,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.tight,
    paddingHorizontal: layout.screenMargin,
    paddingBottom: space.tight,
  },
  headerText: {
    flex: 1,
    minWidth: 0,
    gap: space.micro,
  },
  title: {
    fontFamily: systemFonts.semibold,
    fontSize: 20,
    lineHeight: 26,
    letterSpacing: -0.3,
    color: systemPalette.textPrimary,
  },
  description: {
    ...systemTypography.bodySm,
  },
  scroll: {
    flexGrow: 0,
  },
  content: {
    paddingHorizontal: layout.screenMargin,
    paddingBottom: space.default,
    gap: space.default,
  },
  actions: {
    flexDirection: 'row',
    gap: space.tight,
    paddingHorizontal: layout.screenMargin,
    paddingTop: space.tight,
  },
  actionButton: {
    flex: 1,
  },
});
