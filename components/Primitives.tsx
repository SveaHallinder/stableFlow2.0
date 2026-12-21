import { useIsDesktopWeb } from '@/hooks/useIsDesktopWeb';
import { Feather } from '@expo/vector-icons';
import { MotionButton } from '@/components/Motion';
import React from 'react';
import type { PropsWithChildren } from 'react';
import {
  ActivityIndicator,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
  type ViewProps,
} from 'react-native';
import { useSoftScreen, useSoftUI } from '@/design/softUI';
import { shadow, color, radius, space, typeScale } from '../design/tokens';
import { systemFonts, systemPalette, systemTypography } from '../design/system';

/** Keep infrequent actions beside their item without shrinking the touch target. */
export function ItemActions({ label, children, placement = 'inline' }: PropsWithChildren<{
  label: string;
  placement?: 'inline' | 'corner';
}>) {
  const desktop = useIsDesktopWeb();
  const soft = useSoftUI();
  const [expanded, setExpanded] = React.useState(false);
  if (desktop) return <>{children}</>;
  return (
    <>
      <MotionButton accessibilityRole="button" accessibilityLabel={label}
        accessibilityState={{ expanded }} aria-expanded={expanded} onPress={() => setExpanded(value => !value)}
        style={[itemStyles.trigger, placement === 'corner' && itemStyles.corner]}>
        <Feather name={expanded ? 'chevron-up' : 'more-horizontal'} size={19} color={soft.text} />
      </MotionButton>
      {expanded && (placement === 'corner' ? children : <View style={itemStyles.actions}>{children}</View>)}
    </>
  );
}

const itemStyles = StyleSheet.create({
  corner: { position: 'absolute', top: 10, right: 0 },
  trigger: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', marginLeft: 'auto' },
  actions: { flexBasis: '100%', flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
});

export const mobileUI = StyleSheet.create({
  canvas: { backgroundColor: '#F3F6FA' },
  primary: { backgroundColor: color.accent, alignItems: 'center', borderWidth: 0, borderRadius: radius.full, minHeight: 48, paddingVertical: 12, justifyContent: 'center' },
  primaryLabel: { color: '#FFFFFF', fontFamily: systemFonts.medium, fontSize: 15 },
  choice: { minHeight: 44, minWidth: 44, justifyContent: 'center', backgroundColor: '#EDF1F6', borderWidth: 0, borderRadius: 16 },
  choiceSelected: { backgroundColor: '#DAEDFF', borderWidth: 0, borderColor: color.accent },
  field: { minWidth: 0, borderWidth: 0, borderRadius: 16, backgroundColor: '#EAF0F6', color: color.text, minHeight: 48, paddingHorizontal: 16, fontSize: 16 },
  heading: { fontFamily: systemFonts.medium, fontSize: 23, lineHeight: 29, letterSpacing: -0.5 },
  panel: { paddingHorizontal: 16, paddingVertical: 16, borderRadius: 20, gap: 12, borderWidth: 0, backgroundColor: '#FFFFFF',
    boxShadow: '0px 4px 12px rgba(15,23,42,0.05)' },
});

type CardProps = PropsWithChildren<
  ViewProps & {
    elevated?: boolean;
    tone?: 'default' | 'muted';
    /** Pass false to let the caller control padding on each axis. */
    padded?: boolean;
    style?: StyleProp<ViewStyle>;
  }
>;

const getCardShadow = (elevated?: boolean) =>
  Platform.OS === 'android'
    ? { elevation: elevated ? shadow.android.medium : shadow.android.small }
    : elevated
      ? shadow.ios.small
      : shadow.ios.micro;

export const Card = ({
  style,
  children,
  elevated = false,
  tone = 'default',
  padded = true,
  ...props
}: CardProps) => {
  const soft = useSoftUI();
  const desktop = useIsDesktopWeb();
  return (
    <View
      style={[
        {
          ...(desktop ? {
            backgroundColor: tone === 'muted' ? color.cardGlass : color.card,
            borderRadius: radius.md,
            ...getCardShadow(elevated || tone === 'default'),
          } : soft.card),
          ...(padded && { padding: space.cardPadding }),
        },
        style,
      ]}
      {...props}
    >
      {children}
    </View>
  );
};

type PillProps = PropsWithChildren<
  ViewProps & {
    active?: boolean;
    style?: StyleProp<ViewStyle>;
  }
>;

export const Pill = ({ active, style, children, ...props }: PillProps) => {
  const soft = useSoftUI();
  const desktop = useIsDesktopWeb();
  return (
    <View
      style={[
        {
          paddingHorizontal: space.default,
          paddingVertical: space.tight,
          borderRadius: radius.full,
          backgroundColor: active ? color.cardGlass : color.card,
          borderWidth: active ? 1 : 0,
          borderColor: active ? color.text : color.divider,
        },
        !desktop && { backgroundColor: active ? soft.control : soft.surface, borderWidth: 0 },
        style,
      ]}
      {...props}
    >
      {children}
    </View>
  );
};

type ButtonVariant = 'primary' | 'secondary' | 'text';

type ButtonProps = PropsWithChildren<
  Omit<React.ComponentProps<typeof TouchableOpacity>, 'children'> & {
    label?: string;
    variant?: ButtonVariant;
    loading?: boolean;
    textStyle?: StyleProp<TextStyle>;
    style?: StyleProp<ViewStyle>;
  }
>;

export const Button = ({
  label,
  variant = 'primary',
  loading = false,
  disabled,
  children,
  style,
  textStyle,
  ...props
}: ButtonProps) => {
  const { styles: buttonStyles } = useSoftScreen(baseButtonStyles);
  const mobile = !useIsDesktopWeb();
  const isDisabled = disabled || loading;
  return (
    <MotionButton
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      activeOpacity={0.85}
      style={[
        buttonStyles.base,
        variant === 'primary' && buttonStyles.primary,
        variant === 'secondary' && buttonStyles.secondary,
        variant === 'text' && buttonStyles.text,
        mobile && buttonStyles.mobile,
        isDisabled && buttonStyles.disabled,
        style,
      ]}
      {...props}
    >
      {loading ? (
        <ActivityIndicator
          color={variant === 'text' ? systemPalette.primary : systemPalette.textPrimary}
        />
      ) : (
        children ?? (
          <Text
            numberOfLines={1}
            style={[
              buttonStyles.label,
              variant === 'text' && buttonStyles.labelText,
              textStyle,
            ]}
          >
            {label}
          </Text>
        )
      )}
    </MotionButton>
  );
};

const baseButtonStyles = StyleSheet.create({
  mobile: { minHeight: 48, borderRadius: radius.full },
  base: {
    minHeight: 56,
    paddingHorizontal: space.default,
    borderRadius: radius.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.tight,
  },
  primary: {
    backgroundColor: systemPalette.surface,
    borderWidth: 1,
    borderColor: systemPalette.border,
  },
  secondary: {
    backgroundColor: systemPalette.surfaceAlt,
    borderWidth: 0,
  },
  text: {
    backgroundColor: 'transparent',
    borderWidth: 0,
    paddingHorizontal: space.tight,
  },
  disabled: {
    opacity: 0.5,
  },
  label: {
    fontFamily: systemFonts.medium,
    fontSize: typeScale.sm,
    fontWeight: '500',
    color: systemPalette.textPrimary,
    textAlign: 'center',
  },
  labelText: {
    color: systemPalette.primary,
    fontFamily: systemFonts.medium,
  },
});

/** Adjacent buttons should sit with an 8 px gap. */
export const buttonRowGap = space.tight;

type ChipProps = PropsWithChildren<
  Omit<React.ComponentProps<typeof TouchableOpacity>, 'children'> & {
    label?: string;
    active?: boolean;
    textStyle?: StyleProp<TextStyle>;
    style?: StyleProp<ViewStyle>;
  }
>;

export const Chip = ({
  label,
  active = false,
  children,
  style,
  textStyle,
  ...props
}: ChipProps) => {
  const { styles: chipStyles } = useSoftScreen(baseChipStyles);
  return (
    <MotionButton
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active, disabled: props.disabled }}
      // Web e2e and switchers assert aria-pressed for toggle chips.
      {...(Platform.OS === 'web' ? { 'aria-pressed': active } : {})}
      activeOpacity={0.85}
      style={[chipStyles.base, active && chipStyles.active, style]}
      {...props}
    >
      {children ?? (
        <Text style={[chipStyles.label, active && chipStyles.labelActive, textStyle]} numberOfLines={1}>
          {label}
        </Text>
      )}
    </MotionButton>
  );
};

const baseChipStyles = StyleSheet.create({
  base: {
    minHeight: space.touchTarget,
    paddingHorizontal: space.default,
    borderRadius: radius.full,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.tight,
    backgroundColor: systemPalette.surface,
    borderWidth: 1,
    borderColor: systemPalette.border,
  },
  active: {
    backgroundColor: systemPalette.surfaceAlt,
    borderColor: systemPalette.textPrimary,
  },
  label: {
    fontFamily: systemFonts.regular,
    fontSize: typeScale.sm,
    fontWeight: '400',
    color: systemPalette.textPrimary,
  },
  labelActive: {
    fontFamily: systemFonts.medium,
    fontWeight: '500',
  },
});

type SectionHeaderProps = {
  title: string;
  action?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  titleStyle?: StyleProp<TextStyle>;
};

export const SectionHeader = ({ title, action, style, titleStyle }: SectionHeaderProps) => {
  const { styles: sectionHeaderStyles } = useSoftScreen(baseSectionHeaderStyles);
  return (
    <View style={[sectionHeaderStyles.row, style]}>
      <Text accessibilityRole="header" style={[sectionHeaderStyles.title, titleStyle]}>
        {title}
      </Text>
      {action}
    </View>
  );
};

const baseSectionHeaderStyles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.tight,
    minHeight: space.touchTarget,
  },
  title: {
    ...systemTypography.sectionTitle,
    flex: 1,
    flexShrink: 1,
  },
});

type ListRowProps = PropsWithChildren<{
  onPress?: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  accessibilityLabel?: string;
}>;

export const ListRow = ({
  children,
  onPress,
  disabled,
  style,
  testID,
  accessibilityLabel,
}: ListRowProps) => {
  const { styles: listRowStyles } = useSoftScreen(baseListRowStyles);
  if (onPress) {
    return (
      <MotionButton
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        testID={testID}
        disabled={disabled}
        onPress={onPress}
        activeOpacity={0.85}
        style={[listRowStyles.row, style]}
      >
        {children}
      </MotionButton>
    );
  }
  return (
    <View style={[listRowStyles.row, style]} testID={testID} accessibilityLabel={accessibilityLabel}>
      {children}
    </View>
  );
};

const baseListRowStyles = StyleSheet.create({
  row: {
    minHeight: space.touchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.tight,
    paddingVertical: space.tight,
  },
});

type SearchBarProps = React.ComponentProps<typeof TextInput> & {
  style?: StyleProp<ViewStyle>;
};

export const SearchBar = ({ style, ...props }: SearchBarProps) => {
  const desktop = useIsDesktopWeb();
  const soft = useSoftUI();
  return (
    <View
      style={[
        {
          backgroundColor: color.card,
          borderRadius: radius.md,
          paddingVertical: space.default,
          paddingHorizontal: space.default,
          borderWidth: 1,
          borderColor: color.divider,
          minHeight: 56,
          justifyContent: 'center',
        },
        style,
        !desktop && { backgroundColor: soft.control, borderWidth: 0, paddingVertical: 0 },
      ]}
    >
      <TextInput
        placeholderTextColor={desktop ? color.textMuted : soft.muted}
        style={{
          fontFamily: systemFonts.regular,
          fontSize: typeScale.md,
          color: desktop ? color.text : soft.text,
          minHeight: desktop ? undefined : 44,
          padding: 0,
          margin: 0,
        }}
        {...props}
      />
    </View>
  );
};

const headerStyles = StyleSheet.create({
  container: {
    minHeight: 64,
    paddingHorizontal: space.tight,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  side: {
    minWidth: space.touchTarget,
    height: space.touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 0,
  },
  title: {
    fontFamily: systemFonts.regular,
    fontSize: typeScale.md,
    fontWeight: '400',
    color: color.text,
    textAlign: 'center',
    lineHeight: 22,
  },
  // The smaller painted surface keeps the full 44 pt press target.
  clearButton: { backgroundColor: 'transparent', borderWidth: 0 },
  iconSurface: { position: 'absolute', width: 36, height: 36, backgroundColor: systemPalette.surface, borderRadius: 18 },
  actionSurface: { position: 'absolute', top: 4, bottom: 4, left: 0, right: 0, backgroundColor: systemPalette.surface, borderRadius: 20 },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.82)',
  },
  titleStack: {
    alignItems: 'center',
    gap: 2,
  },
  subtitle: {
    fontFamily: systemFonts.regular,
    fontSize: typeScale.sm,
    fontWeight: '500',
    color: color.textMuted,
    letterSpacing: -0.2,
  },
  actionButton: {
    minWidth: 48,
    minHeight: 44,
    borderRadius: radius.full,
    paddingHorizontal: 14,
    paddingVertical: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: systemPalette.surface,
    borderWidth: 1,
    borderColor: systemPalette.border,
  },
  actionLabel: {
    fontFamily: systemFonts.medium,
    fontSize: typeScale.sm,
    fontWeight: '500',
    color: systemPalette.textPrimary,
    letterSpacing: -0.2,
    textAlign: 'center',
  },
});

type PageHeaderProps = {
  title?: string;
  left?: React.ReactNode;
  right?: React.ReactNode;
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
};

export const PageHeader = ({ title, left, right, children, style }: PageHeaderProps) => (
  <View style={[headerStyles.container, style]}>
    <View style={headerStyles.side}>{left}</View>
    <View style={headerStyles.center}>
      {children ?? (
        <Text numberOfLines={1} style={headerStyles.title}>
          {title}
        </Text>
      )}
    </View>
    <View style={headerStyles.side}>{right}</View>
  </View>
);

type HeaderIconButtonProps = PropsWithChildren<
  React.ComponentProps<typeof TouchableOpacity> & {
    compact?: boolean;
    style?: StyleProp<ViewStyle>;
  }
>;

export const HeaderIconButton = ({ compact, children, style, ...props }: HeaderIconButtonProps) => {
  const soft = useSoftUI();
  return (
    <MotionButton
      accessibilityRole="button"
      style={[headerStyles.iconButton, compact && headerStyles.clearButton, style, soft.dark && !compact && { backgroundColor: soft.control }]}
      activeOpacity={0.85}
      {...props}
    >
      {compact && <View pointerEvents="none" style={[headerStyles.iconSurface, soft.pill]} />}
      {children}
    </MotionButton>
  );
};

type HeaderActionButtonProps = PropsWithChildren<
  React.ComponentProps<typeof TouchableOpacity> & {
    compact?: boolean;
    label?: string;
    style?: StyleProp<ViewStyle>;
    textStyle?: StyleProp<TextStyle>;
  }
>;

export const HeaderActionButton = ({ label, children, compact, style, textStyle, ...props }: HeaderActionButtonProps) => {
  const soft = useSoftUI();
  return (
    <MotionButton
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[headerStyles.actionButton, compact && headerStyles.clearButton, style]}
      activeOpacity={0.85}
      {...props}
    >
      {compact && <View pointerEvents="none" style={[headerStyles.actionSurface, soft.pill]} />}
      {children ?? (
        <Text
          numberOfLines={1}
          ellipsizeMode="tail"
          adjustsFontSizeToFit
          minimumFontScale={0.8}
          style={[headerStyles.actionLabel, compact && { color: soft.link }, textStyle]}
        >
          {label}
        </Text>
      )}
    </MotionButton>
  );
};

export { headerStyles, baseButtonStyles as buttonStyles, baseChipStyles as chipStyles };
