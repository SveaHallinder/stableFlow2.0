import React from 'react';
import { Tabs, useGlobalSearchParams } from 'expo-router';
import { ActivityIndicator, Text, View, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { theme } from '@/components/theme';
import { DesktopNav } from '@/components/DesktopNav';
import { AppIcon } from '@/components/AppIcon';
import { useAuth } from '@/context/AuthContext';
import { useAppData } from '@/context/AppDataContext';
import { useIsDesktopWeb } from '@/hooks/useIsDesktopWeb';
import { TAB_BAR_HEIGHT } from '@/hooks/useBottomInset';
import { space, typeScale } from '@/design/tokens';
import { registerTodayHomeReset } from '@/lib/todayNavigation';

const palette = theme.colors;

type TabRoute = {
  name?: string;
  params?: unknown;
  state?: { key?: string; index?: number; routes?: { name?: string }[] };
};

type TabNavigation = {
  getState: () => { index: number; routes: TabRoute[] };
  dispatch: (action: unknown) => void;
};

function todayStackNeedsReset(navigation: TabNavigation) {
  const state = navigation.getState();
  const todayIndex = state.routes.findIndex((route) => route.name === '(today)');
  const todayRoute = todayIndex >= 0 ? state.routes[todayIndex] : undefined;
  const nestedIndex = todayRoute?.state?.index ?? 0;
  if (nestedIndex > 0) return true;
  // Lazy tab state can omit nested index while the browser URL is still a
  // today-stack screen (horse/paddock/etc.).
  if (typeof window !== 'undefined') {
    const path = window.location.pathname;
    if (/^\/(horses\/|paddocks|members\/|contacts|search)/.test(path)) return true;
    if (path === '/members' || path === '/contacts' || path === '/paddocks' || path === '/search') return true;
  }
  return false;
}

function resetTodayStack(navigation: TabNavigation) {
  const state = navigation.getState();
  const todayIndex = state.routes.findIndex((route) => route.name === '(today)');
  navigation.dispatch({
    type: 'RESET',
    payload: {
      index: todayIndex >= 0 ? todayIndex : 0,
      routes: state.routes.map((route) =>
        route.name === '(today)'
          ? { name: '(today)', state: { routes: [{ name: 'index' }], index: 0 } }
          : { name: route.name, params: route.params, state: route.state },
      ),
    },
  });
}

export default function TabLayout() {
  const { session, loading } = useAuth();
  const { state } = useAppData();
  const isDesktopWeb = useIsDesktopWeb();
  const insets = useSafeAreaInsets();
  const searchParams = useGlobalSearchParams();
  const messagesUnreadTotal = React.useMemo(
    () =>
      state.messages
        .filter(
          (item) => !item.stableId || item.stableId === state.currentStableId,
        )
        .reduce((sum, item) => sum + (item.unreadCount ?? 0), 0),
    [state.currentStableId, state.messages],
  );
  const fromOnboardingRaw = searchParams.fromOnboarding;
  const fromOnboarding = Array.isArray(fromOnboardingRaw) ? fromOnboardingRaw[0] : fromOnboardingRaw;
  const hideTabs = fromOnboarding === '1';

  if (loading || !session) {
    return <View style={styles.loading}><ActivityIndicator color={palette.primary} /></View>;
  }

  const tabs = (
    <Tabs
      safeAreaInsets={{ bottom: 0 }}
      screenOptions={{
        headerShown: false,
        tabBarStyle: hideTabs || isDesktopWeb
          ? styles.tabBarHidden
          : [styles.tabBar, { height: TAB_BAR_HEIGHT + insets.bottom, paddingBottom: Math.max(space.tight, insets.bottom) }],
        tabBarActiveTintColor: palette.primaryText,
        tabBarInactiveTintColor: palette.secondaryText,
        tabBarActiveBackgroundColor: 'transparent',
        tabBarItemStyle: styles.tabBarItem,
        tabBarLabelPosition: 'below-icon',
        tabBarLabel: ({ focused, color, children }) => (
          <Text style={[styles.tabBarLabel, { color, fontFamily: focused ? theme.fonts.semibold : theme.fonts.regular }]}>{children}</Text>
        ),
      }}>
      <Tabs.Screen
        name="(today)"
        listeners={({ navigation }) => {
          registerTodayHomeReset(() => resetTodayStack(navigation as TabNavigation));
          return {
            tabPress: (event) => {
              const nav = navigation as TabNavigation;
              const state = nav.getState();
              const todayIndex = state.routes.findIndex((route) => route.name === '(today)');
              const alreadyOnTodayHome = state.index === todayIndex && !todayStackNeedsReset(nav);
              // Skip when Idag home is already focused — a RESET here re-fires
              // tabPress on web and loops ("Maximum update depth exceeded").
              if (alreadyOnTodayHome) return;
              event.preventDefault();
              resetTodayStack(nav);
            },
          };
        }}
        options={{
          title: 'Idag',
          tabBarAccessibilityLabel: 'Idag',
          popToTopOnBlur: true,
          tabBarIcon: ({ focused, color }) => <AppIcon name="home" focused={focused} color={color} />,
        }}
      />
      <Tabs.Screen name="stable-horses" options={{ title: 'Hästar', tabBarAccessibilityLabel: 'Hästar', tabBarIcon: ({ focused, color }) => <AppIcon name="horse" focused={focused} color={color} /> }} />
      <Tabs.Screen name="calendar" options={{ title: 'Schema', tabBarAccessibilityLabel: 'Schema', tabBarIcon: ({ focused, color }) => <AppIcon name="calendar" focused={focused} color={color} /> }} />
      <Tabs.Screen name="feed" options={{ title: 'Flöde', tabBarAccessibilityLabel: 'Flöde', tabBarIcon: ({ focused, color }) => <AppIcon name="feed" focused={focused} color={color} /> }} />
      <Tabs.Screen
        name="messages"
        options={{
          title: 'Chatt',
          tabBarAccessibilityLabel: 'Chatt',
          tabBarIcon: ({ focused, color }) => <AppIcon name="chat" focused={focused} color={color} />,
          tabBarBadge: messagesUnreadTotal > 0 ? messagesUnreadTotal : undefined,
          tabBarBadgeStyle: { backgroundColor: palette.primary },
        }}
      />
      <Tabs.Screen name="profile" options={{ title: 'Profil', href: null }} />
    </Tabs>
  );

  if (!isDesktopWeb || hideTabs) return tabs;
  return (
    <View style={styles.desktopShell}>
      <View style={styles.desktopSidebar}><DesktopNav variant="sidebar" /></View>
      <View style={styles.desktopMain}>{tabs}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: palette.background },
  tabBar: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    backgroundColor: palette.surface, borderTopWidth: 1, borderTopColor: palette.border,
    paddingTop: 9, paddingHorizontal: 8, elevation: 0,
  },
  tabBarItem: { minHeight: 48, minWidth: 44, paddingVertical: 2, justifyContent: 'center' },
  tabBarLabel: { fontFamily: theme.fonts.regular, fontSize: typeScale.xs, marginTop: space.micro },
  tabBarHidden: { display: 'none' },
  desktopShell: { flex: 1, flexDirection: 'row', backgroundColor: palette.background },
  desktopSidebar: {
    width: 238, paddingHorizontal: space.screenMargin, paddingTop: 28, paddingBottom: 24,
    borderRightWidth: 1, borderRightColor: palette.border, backgroundColor: palette.surface,
  },
  desktopMain: { flex: 1, minWidth: 0, backgroundColor: palette.background },
});
