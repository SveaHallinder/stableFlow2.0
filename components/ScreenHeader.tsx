import React from 'react';
import type { ReactNode } from 'react';
import { StyleSheet, Text, TouchableOpacity, useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';
import { useGlobalSearchParams, usePathname, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Logo from '@/assets/images/figma/logo.svg';
import { HeaderActionButton, HeaderIconButton } from '@/components/Primitives';
import { Avatar } from '@/components/Avatar';
import { systemFonts, systemPalette } from '@/design/system';
import { space, typeScale } from '@/design/tokens';
import { useAppData } from '@/context/AppDataContext';
import { useMoreMenuOptional } from '@/components/MoreMenu';
import { useIsDesktopWeb } from '@/hooks/useIsDesktopWeb';

type ScreenHeaderProps = {
  title: string;
  style?: StyleProp<ViewStyle>;
  left?: ReactNode;
  right?: ReactNode;
  children?: ReactNode;
  showSearch?: boolean;
  onPressSearch?: () => void;
  showLogo?: boolean;
  subtitle?: string;
  meta?: ReactNode | string;
  primaryActionLabel?: string;
  onPressPrimaryAction?: () => void;
  primaryAction?: ReactNode;
  primaryActionDisabled?: boolean;
};

const primaryPaths = new Set(['/', '/stable-horses', '/calendar', '/feed', '/messages']);

function AccountShortcut() {
  const router = useRouter();
  const moreMenu = useMoreMenuOptional();
  const { state } = useAppData();
  const user = state.users[state.currentUserId];
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel="Öppna mer"
      onPress={() => {
        if (moreMenu) {
          moreMenu.open();
          return;
        }
        router.push('/menu');
      }}
      style={styles.accountButton}
      activeOpacity={0.8}
    >
      {user?.avatar ? <Avatar source={user.avatar} style={styles.avatar} /> : (
        <Text style={styles.initials}>{user?.name?.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toLocaleUpperCase('sv-SE') || '·'}</Text>
      )}
      <Text style={styles.accountLabel}>Mer</Text>
    </TouchableOpacity>
  );
}

export const ScreenHeader = ({
  title, style, left, right, children, showSearch = true, onPressSearch,
  showLogo = true, subtitle, meta, primaryActionLabel, onPressPrimaryAction,
  primaryAction, primaryActionDisabled,
}: ScreenHeaderProps) => {
  const router = useRouter();
  const pathname = usePathname();
  const params = useGlobalSearchParams();
  const isDesktopWeb = useIsDesktopWeb();
  const { width } = useWindowDimensions();
  const isNarrow = width < 360;
  const fromOnboarding = Array.isArray(params.fromOnboarding) ? params.fromOnboarding[0] : params.fromOnboarding;
  // Mer is mobile-only; desktop already exposes secondary destinations in DesktopNav.
  const showAccount = !isDesktopWeb && primaryPaths.has(pathname) && fromOnboarding !== '1';
  const resolvedLeft = left !== undefined ? left : showLogo && !isDesktopWeb ? (
    <View style={styles.logo}><Logo width={28} height={31} /></View>
  ) : null;
  const resolvedRight = right !== undefined ? right : primaryAction ?? (primaryActionLabel ? (
    <HeaderActionButton label={primaryActionLabel} onPress={onPressPrimaryAction} disabled={primaryActionDisabled} />
  ) : showSearch ? (
    <HeaderIconButton accessibilityLabel="Sök" onPress={onPressSearch ?? (() => router.push('/search'))}>
      <Ionicons name="search-outline" size={21} color={systemPalette.textPrimary} />
    </HeaderIconButton>
  ) : null);

  return (
    <View style={[styles.header, isDesktopWeb && styles.desktopHeader, style, isNarrow && styles.headerNarrow]}>
      <View style={[styles.leading, isNarrow && styles.leadingNarrow]}>
        {resolvedLeft}
        <View style={styles.titleStack}>
          {children ?? <>
            <Text accessibilityRole="header" numberOfLines={1} style={[styles.title, isDesktopWeb && styles.titleDesktop, isNarrow && styles.titleNarrow]}>{title}</Text>
            {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
            {typeof meta === 'string' ? <Text style={styles.subtitle}>{meta}</Text> : meta}
          </>}
        </View>
      </View>
      <View style={styles.actions}>{resolvedRight}{showAccount ? <AccountShortcut /> : null}</View>
    </View>
  );
};

export default ScreenHeader;

const styles = StyleSheet.create({
  header: {
    minHeight: 76,
    paddingVertical: space.default,
    paddingHorizontal: space.screenMargin,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.tight,
  },
  leading: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: space.tight },
  logo: { width: 28, height: 31, alignItems: 'center', justifyContent: 'center' },
  titleStack: { flex: 1, minWidth: 0, gap: space.micro },
  title: {
    fontFamily: systemFonts.semibold,
    fontSize: typeScale.xl,
    lineHeight: 30,
    letterSpacing: -0.7,
    color: systemPalette.textPrimary,
  },
  subtitle: {
    fontFamily: systemFonts.regular,
    fontSize: typeScale.sm,
    lineHeight: 20,
    color: systemPalette.textSecondary,
  },
  desktopHeader: { minHeight: 94, paddingVertical: space.section, paddingHorizontal: space.micro },
  titleDesktop: { fontSize: 30, lineHeight: 38, letterSpacing: -0.9 },
  headerNarrow: { paddingHorizontal: space.screenMargin, gap: space.tight },
  leadingNarrow: { gap: 6 },
  titleNarrow: { fontSize: 22, lineHeight: 28 },
  actions: { flexShrink: 0, flexDirection: 'row', alignItems: 'center', gap: space.tight },
  accountButton: {
    minWidth: space.touchTarget,
    minHeight: space.touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.micro,
  },
  avatar: { width: 28, height: 28, borderRadius: 14 },
  initials: {
    width: 28,
    height: 28,
    lineHeight: 28,
    textAlign: 'center',
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: systemPalette.surfaceAlt,
    color: systemPalette.textPrimary,
    fontFamily: systemFonts.medium,
    fontSize: typeScale.xs,
  },
  accountLabel: {
    fontFamily: systemFonts.medium,
    fontSize: typeScale.xs,
    lineHeight: 16,
    color: systemPalette.textPrimary,
  },
});
