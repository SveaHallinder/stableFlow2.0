import { space } from '@/design/tokens';
import React from 'react';
import { Tabs, useGlobalSearchParams, usePathname } from 'expo-router';
import { BottomTabBar } from 'expo-router/js-tabs';
import { PlatformPressable } from 'expo-router/react-navigation';
import { Easing, StatusBar, Text, View, StyleSheet, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReducedMotion } from '@/components/Motion';
import { BrandSplash } from '@/components/Loading';
import { theme } from '@/components/theme';
import { DesktopNav } from '@/components/DesktopNav';
import HomeIcon from '@/assets/images/figma/tab-feed.svg';
import HorseIcon from '@/assets/images/figma/horse-filled.svg';
import CalendarIcon from '@/assets/images/figma/tab-calendar.svg';
import FeedIcon from '@/assets/images/figma/tab-posts.svg';
import ChatIcon from '@/assets/images/figma/tab-chat.svg';
import { useAppData } from '@/context/AppDataContext';
import { unreadChatBadge } from '@/lib/chatReadReceipts';
import { useAuth } from '@/context/AuthContext';
import { useIsDesktopWeb } from '@/hooks/useIsDesktopWeb';
import { useSoftUI } from '@/design/softUI';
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
          : route,
      ),
    },
  });
}

export default function TabLayout() {
  const { session, loading } = useAuth();
  const isDesktopWeb = useIsDesktopWeb();
  const insets = useSafeAreaInsets();
  const path = usePathname();
  const soft = useSoftUI();
  const { width } = useWindowDimensions();
  const small = width <= 360;
  const reduced = useReducedMotion();
  const { state: appState } = useAppData();
  const searchParams = useGlobalSearchParams();
  const fromOnboardingRaw = searchParams.fromOnboarding;
  const fromOnboarding = Array.isArray(fromOnboardingRaw) ? fromOnboardingRaw[0] : fromOnboardingRaw;
  const from = searchParams.from;
  const origin = path.startsWith('/horses/') ? 'stable-horses'
    : from === 'stable-horses' || from === 'calendar' || from === 'feed' || from === 'messages'
    ? from : undefined;
  const hideTabs = fromOnboarding === '1';

  if (loading || !session) {
    return <BrandSplash />;
  }

  const tabs = (
    <Tabs
      backBehavior="history"
      tabBar={(props) => {
        // Horse profiles belong to Hästar. Other shared details retain their source tab.
        const { state } = props;
        const index = state.routes[state.index].name === '(today)' && origin
          ? state.routes.findIndex((route) => route.name === origin) : -1;
        return (
          <View style={{ backgroundColor: soft.canvas }}>
            <BottomTabBar {...props} state={index < 0 ? state : { ...state, index }} />
          </View>
        );
      }}
      screenListeners={({ navigation, route }) => ({
        tabPress: (event) => {
          // A visually selected tab normally ignores taps. Return to its list.
          const state = navigation.getState();
          if (route.name === origin && state.routes[state.index].name === '(today)') {
            event.preventDefault();
            navigation.navigate(route.name);
          }
        },
      })}
      safeAreaInsets={{ bottom: 0 }}
      screenOptions={{
        headerShown: false,
        animation: reduced ? 'none' : 'fade',
        transitionSpec: reduced ? undefined : { animation: 'timing', config: { duration: 150, easing: Easing.out(Easing.cubic) } },
        sceneStyle: { backgroundColor: isDesktopWeb ? '#F6F8FB' : soft.canvas },
        tabBarStyle: hideTabs || isDesktopWeb
          ? styles.tabBarHidden
          : [styles.tabBar, soft.dock, {
              height: 56, borderRadius: 28, marginBottom: Math.max(small ? 6 : 10, insets.bottom),
              paddingTop: 3, paddingBottom: 3,
            }],
        tabBarActiveTintColor: soft.dark ? soft.link : palette.primary,
        tabBarInactiveTintColor: soft.muted,
        tabBarActiveBackgroundColor: 'transparent',
        tabBarItemStyle: styles.tabBarItem,
        tabBarButton: ({ children, ...props }) => (
          <PlatformPressable {...props}>
            {props['aria-selected'] && (
              <View pointerEvents="none" testID="active-tab-circle" style={[soft.sunken, styles.tabCircle]} />
            )}
            {children}
          </PlatformPressable>
        ),
        tabBarLabelPosition: 'below-icon',
        tabBarLabel: ({ focused, color, children }) => (
          <Text style={[styles.tabBarLabel, { color, fontFamily: focused ? theme.fonts.medium : theme.fonts.regular }]}>{children}</Text>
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
          tabBarIcon: ({ color }) => <HomeIcon width={22} height={22} color={color} preserveAspectRatio="xMidYMid meet" />,
        }}
      />
      <Tabs.Screen name="stable-horses" options={{ title: 'Hästar', tabBarAccessibilityLabel: 'Hästar', tabBarIcon: ({ color }) => <HorseIcon width={22} height={22} color={color} preserveAspectRatio="xMidYMid meet" /> }} />
      <Tabs.Screen name="calendar" options={{ title: 'Schema', tabBarAccessibilityLabel: 'Schema', tabBarIcon: ({ color }) => <CalendarIcon width={22} height={22} color={color} preserveAspectRatio="xMidYMid meet" /> }} />
      <Tabs.Screen name="feed" options={{ title: 'Flöde', tabBarAccessibilityLabel: 'Flöde', tabBarIcon: ({ color }) => <FeedIcon width={22} height={22} color={color} preserveAspectRatio="xMidYMid meet" /> }} />
      <Tabs.Screen name="messages" options={{
        title: 'Chatt',
        tabBarAccessibilityLabel: 'Chatt',
        tabBarBadge: unreadChatBadge(appState),
        tabBarBadgeStyle: styles.chatBadge,
        tabBarIcon: ({ color }) => <ChatIcon width={22} height={22} color={color} preserveAspectRatio="xMidYMid meet" />,
      }} />
      <Tabs.Screen name="profile" options={{ title: 'Profil', href: null }} />
    </Tabs>
  );

  if (!isDesktopWeb || hideTabs) return (
    <>
      <StatusBar barStyle={soft.dark ? "light-content" : "dark-content"} />
      {tabs}
    </>
  );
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
    marginHorizontal: 12, marginTop: 0, borderTopWidth: 0, paddingHorizontal: 6, elevation: 0,
  },
  // The highlight stays circular while each tab keeps its full pressable width.
  tabCircle: { position: 'absolute', width: 52, height: 52, borderRadius: 26, top: '50%', left: '50%', marginTop: -26, marginLeft: -26 },
  tabBarItem: { minHeight: 44, minWidth: 48, paddingVertical: 0, justifyContent: 'center' },
  chatBadge: { backgroundColor: palette.primary, color: palette.inverseText, fontSize: 12, top: -2, end: -11, minWidth: 16, height: 16, lineHeight: 16, borderRadius: 8, maxWidth: 29, paddingHorizontal: 2 },
  tabBarLabel: { fontFamily: theme.fonts.regular, fontSize: 12, letterSpacing: -0.25, marginTop: 0 },
  tabBarHidden: { display: 'none' },
  desktopShell: { flex: 1, flexDirection: 'row', backgroundColor: palette.background },
  desktopSidebar: {
    width: 240, paddingHorizontal: space.screenMargin, paddingTop: 32, paddingBottom: 24,
    backgroundColor: palette.surface,
  },
  desktopMain: { flex: 1, minWidth: 0, backgroundColor: palette.background },
});
