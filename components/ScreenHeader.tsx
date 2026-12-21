import { useSoftScreen } from '@/design/softUI';
import React from 'react';
import type { ReactNode } from 'react';
import { StyleSheet, Text, TouchableOpacity, useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';
import { useGlobalSearchParams, usePathname, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import WhiteLogo from '@/assets/images/figma/logo-white.svg';
import Logo from '@/assets/images/figma/logo.svg';
import { HeaderActionButton, HeaderIconButton } from '@/components/Primitives';
import { Avatar } from '@/components/Avatar';
import { systemFonts, systemPalette } from '@/design/system';
import { space } from '@/design/tokens';
import { useAppData } from '@/context/AppDataContext';
import { useMoreMenuOptional } from '@/components/MoreMenu';
import { useIsDesktopWeb } from '@/hooks/useIsDesktopWeb';

type ScreenHeaderProps = {
  title: string;
  compact?: boolean;
  inverse?: boolean;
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
  const { styles, soft } = useSoftScreen(baseStyles);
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
      style={[styles.accountButton, { borderRadius: 22 }]}
      activeOpacity={0.8}
    >
      {user?.avatar ? <Avatar source={user.avatar} style={styles.avatar} /> : (
        <Text style={styles.initials}>{user?.name?.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toLocaleUpperCase('sv-SE') || '·'}</Text>
      )}
      <View style={[styles.accountIndicator, { backgroundColor: soft.control }]}>
        <Ionicons name="chevron-down" size={14} color={soft.text} />
      </View>
    </TouchableOpacity>
  );
}

export const ScreenHeader = ({
  title, compact: compactProp, inverse = false, style, left, right, children, showSearch = true, onPressSearch,
  showLogo = true, subtitle, meta, primaryActionLabel, onPressPrimaryAction,
  primaryAction, primaryActionDisabled,
}: ScreenHeaderProps) => {
  const { styles, soft } = useSoftScreen(baseStyles);
  const router = useRouter();
  const pathname = usePathname();
  const params = useGlobalSearchParams();
  const isDesktopWeb = useIsDesktopWeb();
  const compact = compactProp ?? !isDesktopWeb;
  const { width } = useWindowDimensions();
  const isNarrow = width < 360;
  const mobileTab = !isDesktopWeb && primaryPaths.has(pathname);
  const fromOnboarding = Array.isArray(params.fromOnboarding) ? params.fromOnboarding[0] : params.fromOnboarding;
  // Mer is mobile-only; desktop already exposes secondary destinations in DesktopNav.
  const showAccount = mobileTab && fromOnboarding !== '1';
  const Mark = inverse ? WhiteLogo : Logo;
  const resolvedLeft = left !== undefined ? left : showLogo && !isDesktopWeb ? (
    <View style={[styles.logo, soft.selected, { borderRadius: 14 }, mobileTab && isNarrow && { width: 36, height: 36 }]}><Mark width={24} height={27} /></View>
  ) : null;
  const resolvedRight = right !== undefined ? right : primaryAction ?? (primaryActionLabel ? (
    <HeaderActionButton compact={compact} label={primaryActionLabel} style={isNarrow && styles.narrowAction} onPress={onPressPrimaryAction} disabled={primaryActionDisabled} />
  ) : showSearch ? (
    <HeaderIconButton compact={compact} accessibilityLabel="Sök" onPress={onPressSearch ?? (() => {
      if (pathname === '/feed' || pathname === '/calendar') {
        router.push({ pathname: '/search', params: { from: pathname.slice(1) } });
      } else {
        router.push('/search');
      }
    })}>
      <Ionicons name="search-outline" size={compact ? 18 : 21} color={isDesktopWeb ? systemPalette.textPrimary : soft.text} />
    </HeaderIconButton>
  ) : null);

  return (
    <View style={[styles.header, isDesktopWeb && styles.desktopHeader, style, isNarrow && styles.headerNarrow, compact && styles.compactHeader, compact && isNarrow && { minHeight: 44, paddingHorizontal: 16, paddingVertical: 0 }, !isDesktopWeb && { minHeight: 48, paddingHorizontal: 16, paddingVertical: 0, marginTop: isNarrow ? 12 : 16 }]}>
      <View style={[styles.leading, isNarrow && styles.leadingNarrow, mobileTab && { gap: isNarrow ? 8 : 12 }]}>
        {resolvedLeft}
        <View style={[styles.titleStack, mobileTab && { gap: 4 }]}>
          {children ?? <>
            <Text accessibilityRole="header" numberOfLines={1} style={[styles.title, isDesktopWeb && styles.titleDesktop, isNarrow && styles.titleNarrow, compact && styles.compactTitle, inverse && styles.inverseTitle]}>{title}</Text>
            {subtitle ? <Text style={[styles.subtitle, inverse && styles.inverseSubtitle]}>{subtitle}</Text> : null}
            {typeof meta === 'string' ? <Text style={[styles.subtitle, inverse && styles.inverseSubtitle]}>{meta}</Text> : meta}
          </>}
        </View>
      </View>
      <View style={[styles.actions, mobileTab && isNarrow && { gap: 4 }]}>{resolvedRight}{showAccount ? <AccountShortcut /> : null}</View>
    </View>
  );
};

export default ScreenHeader;

const baseStyles = StyleSheet.create({
  inverseTitle: { color: systemPalette.textInverse },
  inverseSubtitle: { color: systemPalette.textInverse },
  header: {
    minHeight: 60,
    paddingVertical: 8,
    paddingHorizontal: space.screenMargin,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.tight,
  },
  leading: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: space.tight },
  logo: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  titleStack: { flex: 1, minWidth: 0, gap: 1 },
  title: {
    fontFamily: systemFonts.medium,
    fontSize: 23,
    lineHeight: 28,
    letterSpacing: -0.7,
    color: systemPalette.textPrimary,
  },
  subtitle: {
    fontFamily: systemFonts.regular,
    fontSize: 13,
    lineHeight: 20,
    color: systemPalette.textSecondary,
  },
  desktopHeader: { minHeight: 80, paddingVertical: 16, paddingHorizontal: space.micro },
  titleDesktop: { fontSize: 30, lineHeight: 38, letterSpacing: -0.9 },
  compactHeader: { minHeight: 48, paddingHorizontal: 20, paddingVertical: 2 },
  compactTitle: { fontSize: 20, lineHeight: 24, letterSpacing: -0.4 },
  headerNarrow: { paddingHorizontal: 14, gap: space.micro },
  narrowAction: { paddingHorizontal: space.tight },
  leadingNarrow: { gap: 8 },
  titleNarrow: { fontSize: 21, lineHeight: 26 },
  actions: { flexShrink: 0, flexDirection: 'row', alignItems: 'center', gap: 8 },
  accountButton: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  avatar: { width: 36, height: 36, borderRadius: 18 },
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
    fontSize: 12,
  },
  accountIndicator: { position: 'absolute', right: 0, bottom: 1, backgroundColor: systemPalette.surface, width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
});
