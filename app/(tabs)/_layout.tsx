import { useSoftScreen } from '@/design/softUI';
import { space } from '@/design/tokens';
import React from 'react';
import { Tabs, useGlobalSearchParams, usePathname } from 'expo-router';
import { BottomTabBar } from 'expo-router/js-tabs';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { selectionHaptic } from '@/components/Motion';
import { Easing, StatusBar, Text, View, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReducedMotion } from '@/components/Motion';
import { BrandSplash } from '@/components/Loading';
import { theme } from '@/components/theme';
import { DesktopNav } from '@/components/DesktopNav';
import HomeIcon from '@/assets/images/figma/tab-feed.svg';
import HorseIcon from '@/assets/images/figma/tab-horse.svg';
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

function TabCapsule({ index }: { index: number }) {
  const { styles } = useSoftScreen(baseStyles);
  const soft = useSoftUI();
  const reduced = useReducedMotion();
  const [width, setWidth] = React.useState(0);
  const tabWidth = (width - 8) / 5;
  const x = useSharedValue(0);
  const last = React.useRef({ index, width });
  React.useEffect(() => {
    const target = Math.max(0, index) * tabWidth;
    const animate = !reduced && last.current.width === width && last.current.index >= 0;
    x.value = animate ? withSpring(target, { damping: 24, stiffness: 320, mass: 0.8 }) : target;
    last.current = { index, width };
  }, [index, reduced, tabWidth, width, x]);
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return (
    <View pointerEvents="none" testID="mobile-tab-bar" style={StyleSheet.absoluteFill}
      onLayout={event => setWidth(event.nativeEvent.layout.width)}>
      {index >= 0 && tabWidth > 0 && (
        <Animated.View testID="active-tab-capsule" style={[styles.capsule, slide, {
          width: tabWidth,
          backgroundColor: soft.dark ? 'rgba(33, 150, 243, 0.18)' : 'rgba(33, 150, 243, 0.12)',
        }]} />
      )}
    </View>
  );
}

export default function TabLayout() {
  const { styles, palette } = useSoftScreen(baseStyles);
  const { session, loading } = useAuth();
  const isDesktopWeb = useIsDesktopWeb();
  const insets = useSafeAreaInsets();
  const path = usePathname();
  const soft = useSoftUI();
  const reduced = useReducedMotion();
  const { state: appState } = useAppData();
  const unread = unreadChatBadge(appState);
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
        const current = index < 0 ? state.index : index;
        return (
          <View style={{ backgroundColor: soft.canvas }}>
            {!isDesktopWeb && !hideTabs && (
              <View pointerEvents="none" style={[styles.barBackground, { bottom: Math.max(8, insets.bottom), backgroundColor: soft.surface }]}>
                <TabCapsule index={current < 5 ? current : -1} />
              </View>
            )}
            <BottomTabBar {...props} state={index < 0 ? state : { ...state, index }} />
          </View>
        );
      }}
      screenListeners={({ navigation, route }) => ({
        tabPress: (event) => {
          if (!isDesktopWeb) selectionHaptic();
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
        animation: !isDesktopWeb || reduced ? 'none' : 'fade',
        transitionSpec: !isDesktopWeb || reduced ? undefined : { animation: 'timing', config: { duration: 150, easing: Easing.out(Easing.cubic) } },
        sceneStyle: { backgroundColor: isDesktopWeb ? '#F6F8FB' : soft.canvas },
        tabBarStyle: hideTabs || isDesktopWeb
          ? styles.tabBarHidden
          : [styles.tabBar, { marginBottom: Math.max(8, insets.bottom) }],
        tabBarActiveTintColor: soft.dark ? soft.link : palette.primary,
        tabBarInactiveTintColor: soft.muted,
        tabBarActiveBackgroundColor: 'transparent',
        tabBarItemStyle: styles.tabBarItem,
        tabBarLabelPosition: 'below-icon',
        tabBarLabel: ({ color, children }) => (
          <Text style={[styles.tabBarLabel, { color, fontFamily: theme.fonts.medium }]}>{children}</Text>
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
        tabBarIcon: ({ color }) => (
          <View style={styles.chatIcon}>
            <ChatIcon width={22} height={22} color={color} preserveAspectRatio="xMidYMid meet" />
            {unread != null && (
              <View style={[styles.badgeRing, { backgroundColor: soft.surface, padding: 2 }]}>
                <Text numberOfLines={1} style={styles.chatBadge}>{unread}</Text>
              </View>
            )}
          </View>
        ),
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

const baseStyles = StyleSheet.create({
  loading: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: palette.background },
  tabBar: {
    marginHorizontal: 16, height: 60, borderRadius: 30, paddingHorizontal: 4, paddingTop: 4, paddingBottom: 4,
    borderTopWidth: 0, elevation: 0, backgroundColor: 'transparent',
  },
  barBackground: { position: 'absolute', height: 60, borderRadius: 30, left: 16, right: 16 },
  capsule: { position: 'absolute', top: 4, left: 4, height: 52, borderRadius: 26 },
  tabBarItem: { minHeight: 44, minWidth: 44, paddingVertical: 0, justifyContent: 'center' },
  chatIcon: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  badgeRing: { position: 'absolute', top: -6, right: -10, borderRadius: 11 },
  chatBadge: { backgroundColor: theme.brand.tint, color: palette.inverseText, fontFamily: theme.fonts.medium, textAlign: 'center',
    fontSize: 11, minWidth: 18, height: 18, lineHeight: 18, borderRadius: 9, overflow: 'hidden', paddingHorizontal: 4 },
  tabBarLabel: { fontFamily: theme.fonts.regular, fontSize: 12, letterSpacing: -0.25, marginTop: 0 },
  tabBarHidden: { display: 'none' },
  desktopShell: { flex: 1, flexDirection: 'row', backgroundColor: palette.background },
  desktopSidebar: {
    width: 240, paddingHorizontal: space.screenMargin, paddingTop: 32, paddingBottom: 24,
    backgroundColor: palette.surface,
  },
  desktopMain: { flex: 1, minWidth: 0, backgroundColor: palette.background },
});
