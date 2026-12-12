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
import { shadow, color, radius, space, typeScale } from '../design/tokens';
import { systemFonts, systemPalette, systemTypography } from '../design/system';

type CardProps = PropsWithChildren<
  ViewProps & {
    elevated?: boolean;
    tone?: 'default' | 'muted';
    /** Override default card padding (defaults to 16). Pass 0 for flush layouts. */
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
}: CardProps) => (
  <View
    style={[
      {
        backgroundColor: tone === 'muted' ? color.cardGlass : color.card,
        borderRadius: radius.lg,
        borderWidth: 0,
        padding: padded ? space.cardPadding : 0,
        ...getCardShadow(elevated),
      },
      style,
    ]}
    {...props}
  >
    {children}
  </View>
);

type PillProps = PropsWithChildren<
  ViewProps & {
    active?: boolean;
    style?: StyleProp<ViewStyle>;
  }
>;

export const Pill = ({ active, style, children, ...props }: PillProps) => (
  <View
    style={[
      {
        paddingHorizontal: space.default,
        paddingVertical: space.tight,
        borderRadius: radius.full,
        backgroundColor: active ? color.ink : color.cardGlass,
        borderWidth: 0,
      },
      style,
    ]}
    {...props}
  >
    {children}
  </View>
);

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
  const isDisabled = disabled || loading;
  return (
    <TouchableOpacity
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
        isDisabled && buttonStyles.disabled,
        style,
      ]}
      {...props}
    >
      {loading ? (
        <ActivityIndicator
          color={
            variant === 'primary'
              ? systemPalette.textInverse
              : variant === 'text'
                ? systemPalette.primary
                : systemPalette.textPrimary
          }
        />
      ) : (
        children ?? (
          <Text
            numberOfLines={1}
            style={[
              buttonStyles.label,
              variant === 'primary' && buttonStyles.labelPrimary,
              variant === 'text' && buttonStyles.labelText,
              textStyle,
            ]}
          >
            {label}
          </Text>
        )
      )}
    </TouchableOpacity>
  );
};

const buttonStyles = StyleSheet.create({
  base: {
    minHeight: space.touchTarget,
    paddingHorizontal: space.default,
    borderRadius: radius.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.tight,
  },
  primary: {
    backgroundColor: color.ink,
    borderWidth: 0,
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
    fontFamily: systemFonts.semibold,
    fontSize: typeScale.sm,
    fontWeight: '600',
    color: systemPalette.textPrimary,
    textAlign: 'center',
  },
  labelPrimary: {
    color: systemPalette.textInverse,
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
  accessibilityLabel,
  accessibilityRole = 'button',
  accessibilityState,
  ...props
}: ChipProps) => (
  <TouchableOpacity
    accessibilityRole={accessibilityRole}
    accessibilityLabel={accessibilityLabel ?? label}
    accessibilityState={accessibilityState ?? { selected: active, disabled: props.disabled }}
    // Web e2e and switchers assert aria-pressed for toggle chips.
    {...(Platform.OS === 'web'
      ? {
          'aria-pressed': active,
          // Explicit aria-label so Playwright getByLabel sees overrides (RN Web can
          // otherwise keep the visible chip text as the accessible name).
          'aria-label': accessibilityLabel ?? label,
        }
      : {})}
    activeOpacity={0.85}
    style={[chipStyles.base, active && chipStyles.active, style]}
    {...props}
  >
    {children ?? (
      <Text style={[chipStyles.label, active && chipStyles.labelActive, textStyle]} numberOfLines={1}>
        {label}
      </Text>
    )}
  </TouchableOpacity>
);

const chipStyles = StyleSheet.create({
  base: {
    minHeight: space.touchTarget,
    paddingHorizontal: space.default,
    borderRadius: radius.full,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.tight,
    backgroundColor: color.cardGlass,
    borderWidth: 0,
  },
  active: {
    backgroundColor: color.ink,
  },
  label: {
    fontFamily: systemFonts.regular,
    fontSize: typeScale.sm,
    fontWeight: '400',
    color: systemPalette.textPrimary,
  },
  labelActive: {
    fontFamily: systemFonts.semibold,
    fontWeight: '600',
    color: systemPalette.textInverse,
  },
});

type SectionHeaderProps = {
  title: string;
  action?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  titleStyle?: StyleProp<TextStyle>;
};

export const SectionHeader = ({ title, action, style, titleStyle }: SectionHeaderProps) => (
  <View style={[sectionHeaderStyles.row, style]}>
    <Text accessibilityRole="header" style={[sectionHeaderStyles.title, titleStyle]}>
      {title}
    </Text>
    {action}
  </View>
);

const sectionHeaderStyles = StyleSheet.create({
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
  if (onPress) {
    return (
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        testID={testID}
        disabled={disabled}
        onPress={onPress}
        activeOpacity={0.85}
        style={[listRowStyles.row, style]}
      >
        {children}
      </TouchableOpacity>
    );
  }
  return (
    <View style={[listRowStyles.row, style]} testID={testID} accessibilityLabel={accessibilityLabel}>
      {children}
    </View>
  );
};

const listRowStyles = StyleSheet.create({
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

export const SearchBar = ({ style, ...props }: SearchBarProps) => (
  <View
    style={[
      {
        backgroundColor: color.card,
        borderRadius: radius.md,
        paddingVertical: space.default,
        paddingHorizontal: space.default,
        borderWidth: 1,
        borderColor: color.divider,
        minHeight: space.touchTarget,
        justifyContent: 'center',
      },
      style,
    ]}
  >
    <TextInput
      placeholderTextColor={color.textMuted}
      style={{
        fontFamily: systemFonts.regular,
        fontSize: typeScale.md,
        color: color.text,
        padding: 0,
        margin: 0,
      }}
      {...props}
    />
  </View>
);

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
  iconButton: {
    width: space.touchTarget,
    height: space.touchTarget,
    minWidth: space.touchTarget,
    minHeight: space.touchTarget,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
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
    minWidth: space.touchTarget,
    minHeight: space.touchTarget,
    borderRadius: radius.md,
    paddingHorizontal: space.default,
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
    fontWeight: '600',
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
    style?: StyleProp<ViewStyle>;
  }
>;

export const HeaderIconButton = ({ style, ...props }: HeaderIconButtonProps) => (
  <TouchableOpacity
    accessibilityRole="button"
    style={[headerStyles.iconButton, style]}
    activeOpacity={0.85}
    {...props}
  />
);

type HeaderActionButtonProps = PropsWithChildren<
  React.ComponentProps<typeof TouchableOpacity> & {
    label?: string;
    style?: StyleProp<ViewStyle>;
    textStyle?: StyleProp<TextStyle>;
  }
>;

export const HeaderActionButton = ({ label, children, style, textStyle, ...props }: HeaderActionButtonProps) => (
  <TouchableOpacity
    accessibilityRole="button"
    accessibilityLabel={label}
    style={[headerStyles.actionButton, style]}
    activeOpacity={0.85}
    {...props}
  >
    {children ?? (
      <Text
        numberOfLines={1}
        ellipsizeMode="tail"
        adjustsFontSizeToFit
        minimumFontScale={0.8}
        style={[headerStyles.actionLabel, textStyle]}
      >
        {label}
      </Text>
    )}
  </TouchableOpacity>
);

export { headerStyles, buttonStyles, chipStyles };
