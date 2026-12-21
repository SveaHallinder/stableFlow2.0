import React from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { usePathname, useRouter, type Href } from 'expo-router';
import { AppIcon, type AppIconName } from '@/components/AppIcon';
import Logo from '@/assets/images/figma/logo.svg';
import { theme } from '@/components/theme';
import { useAppData } from '@/context/AppDataContext';
import { Avatar } from '@/components/Avatar';
import { radius } from '@/design/tokens';
import { unreadChatBadge } from '@/lib/chatReadReceipts';
import { roleLabels } from '@/lib/roleLabels';
import { requestTodayHome, sourceTab } from '@/lib/todayNavigation';

const palette = theme.colors;

type NavItem = {
  label: string;
  route: string;
  icon: AppIconName;
  adminOnly?: boolean;
};

type NavGroup = {
  title?: string;
  items: NavItem[];
};

const navGroups: NavGroup[] = [
  { items: [
    { label: 'Idag', route: '/', icon: 'home' },
    { label: 'Hästar', route: '/stable-horses', icon: 'horse' },
    { label: 'Schema', route: '/calendar', icon: 'calendar' },
    { label: 'Flöde', route: '/feed', icon: 'feed' },
    { label: 'Chatt', route: '/messages', icon: 'chat' },
  ] },
  { items: [
    { label: 'Mitt stall', route: '/admin', icon: 'stable', adminOnly: true },
    { label: 'Medlemmar', route: '/members', icon: 'members' },
    { label: 'Kontakter', route: '/contacts', icon: 'contacts' },
    { label: 'Hagar', route: '/paddocks', icon: 'paddocks' },
  ] },
];

type DesktopNavProps = {
  style?: StyleProp<ViewStyle>;
  variant?: 'inline' | 'sidebar';
  showHeader?: boolean;
};

export function DesktopNav({ style, variant = 'inline', showHeader = true }: DesktopNavProps) {
  const router = useRouter();
  const path = usePathname();
  const pathname = path.startsWith('/horses/') ? '/stable-horses' : path;
  const isSidebar = variant === 'sidebar';
  const { state, actions, derived } = useAppData();
  const { stables, currentStableId } = state;
  const unread = unreadChatBadge(state);
  const currentStable = stables.find((stable) => stable.id === currentStableId);
  const currentFarm = state.farms.find((farm) => farm.id === currentStable?.farmId);
  const currentUser = state.users[state.currentUserId];
  const canManageOnboarding = derived.permissions.canManageOnboarding;
  const memberStableIds = currentUser?.membership?.map((entry) => entry.stableId) ?? [];
  const visibleStables = stables.filter((stable) => memberStableIds.includes(stable.id));
  const stablesToShow = visibleStables.length ? visibleStables : stables;
  const membership = currentUser?.membership?.find((item) => item.stableId === currentStableId);
  const roleLabel =
    membership?.access === 'owner'
      ? 'Ägare'
      : membership?.customRole?.trim() || roleLabels[membership?.role ?? 'guest'];
  const accessLabel =
    membership?.access === 'edit'
      ? 'Redigera'
      : membership?.access === 'view'
        ? 'Läsa'
        : '';
  const metaLabel = accessLabel ? `${roleLabel} · ${accessLabel}` : roleLabel;
  const showSidebarHeader = isSidebar && showHeader;

  const goTo = (route: string) => {
    // Idag must clear nested `(today)` screens (horse/paddock) instead of
    // pushing another `/` entry that restores the stale stack on web.
    if (route === '/') {
      if (requestTodayHome()) return;
      router.replace('/');
      return;
    }
    const from = path.slice(1);
    if (sourceTab(from) && (route === '/members' || route === '/contacts' || route === '/paddocks')) {
      router.push({ pathname: route, params: { from } });
      return;
    }
    router.push(route as Href);
  };

  // Flatten for inline variant
  const allItems = [...navGroups.flatMap((group) => group.items), { label: 'Min profil', route: '/profile', icon: 'profile' as const, adminOnly: false }];

  if (!isSidebar) {
    return (
      <View style={[styles.container, style]}>
        {allItems
          .filter((item) => !item.adminOnly || canManageOnboarding)
          .map((item) => {
            const isActive = item.route === '/' ? pathname === '/' : pathname.startsWith(item.route);
            return (
              <TouchableOpacity
                key={item.route}
                accessibilityRole="button"
                accessibilityLabel={item.label}
                accessibilityState={{ selected: isActive }}
                {...(Platform.OS === 'web' ? { 'aria-current': isActive ? 'page' : undefined } : {})}
                onPress={() => goTo(item.route)}
                activeOpacity={0.85}
                style={[styles.item, isActive && styles.itemActive]}
              >
                <Text style={[styles.label, isActive && styles.labelActive]}>
                  {item.label}
                </Text>
              </TouchableOpacity>
            );
          })}
      </View>
    );
  }

  return (
    <View style={[styles.containerSidebar, style]}>
      {showSidebarHeader ? (
        <View style={styles.sidebarHeader}>
          <View style={styles.brandRow}>
            <Logo />
            <View style={styles.brandTextCol}>
              <Text style={styles.brandTitle}>StableFlow</Text>
              {currentFarm?.name ? (
                <Text style={styles.brandMeta} numberOfLines={1}>{currentFarm.name}</Text>
              ) : null}
            </View>
          </View>

          {stablesToShow.length > 0 ? (
            <View style={styles.stableSwitcher}>
              <Text style={styles.sectionLabel}>STALL</Text>
              <View style={styles.stableChips}>
                {stablesToShow.map((stable) => {
                  const active = stable.id === currentStableId;
                  return (
                    <TouchableOpacity
                      key={stable.id}
                      accessibilityRole="button"
                      accessibilityLabel={`Byt till ${stable.name}`}
                      accessibilityState={{ selected: active }}
                      style={[styles.stableChip, active && styles.stableChipActive]}
                      onPress={() => actions.setCurrentStable(stable.id)}
                      activeOpacity={0.85}
                    >
                      <Text style={[styles.stableChipText, active && styles.stableChipTextActive]} numberOfLines={1}>
                        {stable.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          ) : null}
        </View>
      ) : null}

      <View style={styles.navBody}>
        {navGroups.map((group, groupIndex) => {
          const filteredItems = group.items.filter(
            (item) => !item.adminOnly || canManageOnboarding,
          );
          if (filteredItems.length === 0) return null;

          return (
            <View key={groupIndex} style={styles.navGroup}>
              {group.title ? (
                <Text style={styles.sectionLabel}>{group.title.toUpperCase()}</Text>
              ) : null}
              {filteredItems.map((item) => {
                const isActive = item.route === '/' ? pathname === '/' : pathname.startsWith(item.route);
                return (
                  <TouchableOpacity
                    key={item.route}
                    accessibilityRole="button"
                    accessibilityLabel={item.label}
                    accessibilityState={{ selected: isActive }}
                    {...(Platform.OS === 'web' ? { 'aria-current': isActive ? 'page' : undefined } : {})}
                    onPress={() => goTo(item.route)}
                    activeOpacity={0.7}
                    style={[
                      styles.navItem,
                      isActive && styles.navItemActive,
                    ]}
                  >
                    <AppIcon
                      name={item.icon}
                      focused={isActive}
                      size={19}
                      color={isActive ? palette.primaryText : palette.secondaryText}
                    />
                    <Text
                      style={[
                        styles.navLabel,
                        isActive && styles.navLabelActive,
                      ]}
                    >
                      {item.label}
                    </Text>
                    {item.icon === 'chat' && unread ? <Text style={styles.chatBadge}>{unread}</Text> : null}
                  </TouchableOpacity>
                );
              })}
            </View>
          );
        })}
      </View>

      {showSidebarHeader ? (
        <TouchableOpacity
          style={styles.profileRow}
          accessibilityRole="button"
          accessibilityLabel="Öppna profil"
          onPress={() => router.push('/profile')}
          activeOpacity={0.85}
        >
          <Avatar
            source={currentUser?.avatar}
            style={styles.profileAvatar}
            accessibilityLabel={`${currentUser?.name ?? 'Användare'} profilbild`}
          />
          <View style={styles.profileText}>
            <Text style={styles.profileName} numberOfLines={1}>{currentUser?.name ?? 'Okänd'}</Text>
            <Text style={styles.profileMeta} numberOfLines={1}>Min profil · {metaLabel}</Text>
          </View>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // Inline variant (horizontal, unchanged)
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
    paddingHorizontal: 28,
    paddingTop: 6,
    paddingBottom: 12,
    maxWidth: 1400,
    width: '100%',
    alignSelf: 'center',
  },
  item: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.full,
    backgroundColor: palette.surfaceTint,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
  },
  itemActive: {
    backgroundColor: palette.surface,
    borderColor: palette.primaryText,
  },
  label: {
    fontSize: 13,
    fontWeight: '500',
    color: palette.primaryText,
  },
  labelActive: {
    color: palette.primaryText,
  },

  // Sidebar variant
  containerSidebar: {
    flex: 1,
    justifyContent: 'flex-start',
  },
  sidebarHeader: {
    gap: 16,
    paddingBottom: 16,
    marginBottom: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: palette.border,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  brandTextCol: {
    flex: 1,
    minWidth: 0,
  },
  brandTitle: {
    fontFamily: theme.fonts.medium,
    fontSize: 23,
    fontWeight: '500',
    color: palette.primaryText,
    letterSpacing: -0.3,
  },
  brandMeta: {
    fontSize: 12,
    color: palette.secondaryText,
    marginTop: 1,
  },
  sectionLabel: {
    fontSize: 10,
    fontWeight: '500',
    letterSpacing: 1,
    color: palette.secondaryText,
    opacity: 0.7,
    marginBottom: 2,
  },
  stableSwitcher: {
    gap: 6,
  },
  stableChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  stableChip: {
    paddingHorizontal: 10,
    paddingVertical: 10,
    minHeight: 44,
    justifyContent: 'center',
    borderRadius: 12,
    backgroundColor: palette.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
  },
  stableChipActive: {
    backgroundColor: palette.surface,
    borderColor: palette.primaryText,
  },
  stableChipText: {
    fontSize: 13,
    fontWeight: '500',
    color: palette.primaryText,
  },
  stableChipTextActive: {
    color: palette.primaryText,
  },

  // Navigation body
  navBody: {
    flex: 1,
    gap: 16,
    paddingTop: 16,
  },
  navGroup: {
    gap: 8,
  },
  navItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 8,
    paddingVertical: 8,
    minHeight: 48,
    borderRadius: 8,
  },
  navItemActive: {
    backgroundColor: 'transparent',
  },
  chatBadge: {
    marginLeft: 'auto', minWidth: 20, paddingHorizontal: 5, borderRadius: radius.full,
    backgroundColor: palette.primary, color: palette.inverseText, overflow: 'hidden',
    fontFamily: theme.fonts.medium, textAlign: 'center', fontSize: 11, lineHeight: 20,
  },
  navLabel: {
    fontSize: 15,
    fontWeight: '500',
    color: palette.secondaryText,
    letterSpacing: -0.1,
  },
  navLabelActive: {
    color: palette.primaryText,
    fontWeight: '500',
  },

  // Profile footer
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 12,
    marginTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: palette.border,
  },
  profileAvatar: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
  },
  profileText: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  profileName: {
    fontSize: 13,
    fontWeight: '500',
    color: palette.primaryText,
  },
  profileMeta: {
    fontSize: 11,
    color: palette.secondaryText,
  },
});
