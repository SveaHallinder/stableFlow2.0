import { useSoftScreen } from '@/design/softUI';
import { ModeSwitch } from '@/components/SoftControls';
import { MotionModal, useReducedMotion } from '@/components/Motion';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import React from 'react';
import {
  Modal as NativeModal,
  useWindowDimensions,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { usePathname, useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppIcon } from '@/components/AppIcon';
import { Avatar } from '@/components/Avatar';
import ProfileIcon from '@/assets/images/figma/tab-profile.svg';
import { useIsDesktopWeb } from '@/hooks/useIsDesktopWeb';
import { useFeedbackOptional } from '@/components/FeedbackModal';
import { theme } from '@/components/theme';
import { useAppData } from '@/context/AppDataContext';

const palette = theme.colors;

type MoreItem = {
  title: string;
  description: string;
  route?: Href;
  action?: 'feedback';
  icon: keyof typeof Ionicons.glyphMap;
  horse?: boolean;
};

const stableItems: MoreItem[] = [
  { title: 'Medlemmar', description: 'Kontaktuppgifter och privat chatt', route: '/members', icon: 'people-outline' },
  { title: 'Hagar', description: 'Se vilka hästar som går tillsammans', route: '/paddocks', icon: 'map-outline' },
  { title: 'Kontakter', description: 'Veterinär, hovslagare och andra kontakter', route: '/contacts', icon: 'call-outline' },
];

const accountItems: MoreItem[] = [
  { title: 'Mina fasta pass', description: 'Dina återkommande veckodagar', route: '/season-schedule', icon: 'repeat-outline' },
  { title: 'Kontoinställningar', description: 'Redigera profil, lösenord och logga ut', route: '/settings/account', icon: 'settings-outline' },
  { title: 'Notiser', description: 'Push och påminnelser', route: '/settings/notifications', icon: 'notifications-outline' },
  { title: 'Skicka feedback', description: 'Rapportera buggar, förbättringar och önskemål', action: 'feedback', icon: 'chatbubble-ellipses-outline' },
  { title: 'Gå med i ett annat stall', description: 'Använd en inbjudan eller stallkod', route: '/(onboarding)/join', icon: 'enter-outline' },
];

type MoreMenuContextValue = {
  open: () => void;
  close: () => void;
};

const MoreMenuContext = React.createContext<MoreMenuContextValue | undefined>(undefined);

export function MoreMenuProvider({ children }: { children: React.ReactNode }) {
  const [visible, setVisible] = React.useState(false);
  const value = React.useMemo<MoreMenuContextValue>(() => ({
    open: () => setVisible(true),
    close: () => setVisible(false),
  }), []);

  return (
    <MoreMenuContext.Provider value={value}>
      {children}
      <MoreSheet visible={visible} onClose={() => setVisible(false)} />
    </MoreMenuContext.Provider>
  );
}

export function useMoreMenu() {
  const context = React.useContext(MoreMenuContext);
  if (!context) {
    throw new Error('useMoreMenu must be used within MoreMenuProvider');
  }
  return context;
}

export function useMoreMenuOptional() {
  return React.useContext(MoreMenuContext);
}

function MoreSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { styles, palette } = useSoftScreen(baseStyles);
  const isDesktopWeb = useIsDesktopWeb();
  const Modal = isDesktopWeb ? MotionModal : NativeModal;
  const reduced = useReducedMotion();
  const { height } = useWindowDimensions();
  const offset = useSharedValue(height);
  const fade = useSharedValue(0);
  const instant = reduced || isDesktopWeb;
  React.useLayoutEffect(() => {
    if (!visible) {
      offset.set(height);
      fade.set(0);
      return;
    }
    offset.set(instant ? 0 : withSpring(0, { damping: 26, stiffness: 280 }));
    fade.set(instant ? 1 : withTiming(1, { duration: 200 }));
  }, [visible, instant, height, offset, fade]);
  const sheetMotion = useAnimatedStyle(() => ({ transform: [{ translateY: offset.get() }] }));
  const backdropMotion = useAnimatedStyle(() => ({ opacity: fade.get() }));
  const dismiss = () => {
    'worklet';
    if (instant) {
      scheduleOnRN(onClose);
      return;
    }
    fade.set(withTiming(0, { duration: 200 }));
    offset.set(withTiming(height, { duration: 200 }, finished => {
      if (finished) scheduleOnRN(onClose);
    }));
  };
  // Only the header owns the gesture. Rows can scroll freely to the last action.
  const pan = Gesture.Pan().enabled(!isDesktopWeb).activeOffsetY(8)
    .onUpdate(event => {
      offset.set(Math.max(0, event.translationY));
    })
    .onFinalize((event, success) => {
      if (success && (event.translationY > 88 || event.velocityY > 850)) dismiss();
      else offset.set(reduced ? 0 : withSpring(0, { damping: 26, stiffness: 280 }));
    });
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const feedback = useFeedbackOptional();
  const { state, derived } = useAppData();
  const user = state.users[state.currentUserId];
  const stable = state.stables.find((item) => item.id === state.currentStableId);

  const navigate = React.useCallback((route: Href) => {
    onClose();
    requestAnimationFrame(() => {
      if (pathname !== '/' && (route === '/members' || route === '/contacts' || route === '/paddocks')) {
        router.push({ pathname: route, params: { from: pathname.slice(1) } });
      } else {
        router.push(route);
      }
    });
  }, [onClose, pathname, router]);

  const openFeedback = React.useCallback(() => {
    onClose();
    requestAnimationFrame(() => {
      feedback?.open();
    });
  }, [feedback, onClose]);

  const renderItem = (item: MoreItem) => (
    <TouchableOpacity
      key={item.title}
      accessibilityRole="button"
      accessibilityLabel={item.title}
      onPress={() => {
        if (item.action === 'feedback') {
          openFeedback();
          return;
        }
        if (item.route) navigate(item.route);
      }}
      style={[styles.row, !isDesktopWeb && { paddingVertical: 12 }]}
      activeOpacity={0.8}
    >
      <View style={styles.icon}>
        {item.horse ? <AppIcon name="horse" color={palette.primaryText} size={22} /> : <Ionicons name={item.icon} size={21} color={palette.primaryText} />}
      </View>
      <View style={styles.rowText}>
        <Text style={styles.rowTitle}>{item.title}</Text>
        <Text style={styles.description}>{item.description}</Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color={palette.secondaryText} />
    </TouchableOpacity>
  );

  if (!visible) return null;
  return (
    <Modal visible={visible} transparent animationType={isDesktopWeb ? 'slide' : 'none'} onRequestClose={onClose}>
      <GestureHandlerRootView style={styles.overlay}>
        <Animated.View pointerEvents="none" style={[styles.backdrop, !isDesktopWeb && backdropMotion]} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Stäng mer-menyn"
          style={StyleSheet.absoluteFill}
          onPress={instant ? onClose : dismiss}
        />
        <Animated.View style={[styles.sheet, isDesktopWeb ? { paddingBottom: Math.max(20, insets.bottom + 8) } : sheetMotion]}>
          <GestureDetector gesture={pan}>
            <View collapsable={false}>
              <View style={styles.handle} />
              <View style={[styles.header, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, !isDesktopWeb && { paddingHorizontal: 16 }]}>
                <Text accessibilityRole="header" style={styles.title}>Mer</Text>
                <ModeSwitch />
              </View>
            </View>
          </GestureDetector>
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={[styles.content, !isDesktopWeb && { paddingHorizontal: 16, paddingBottom: Math.max(insets.bottom, 24) + 16 }]}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Min profil"
              onPress={() => navigate('/profile')}
              style={styles.profile}
              activeOpacity={0.8}
            >
              {user?.avatar || isDesktopWeb ? (
                <Avatar source={user?.avatar} style={styles.avatar} />
              ) : (
                <View style={[styles.avatar, { alignItems: 'center', justifyContent: 'center' }]}>
                  <ProfileIcon width={22} height={22} color={palette.primaryText} preserveAspectRatio="xMidYMid meet" />
                </View>
              )}
              <View style={styles.rowText}>
                <Text style={styles.rowTitle}>Min profil</Text>
                <Text style={styles.description}>{user?.name || 'Ditt konto'}</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={palette.secondaryText} />
            </TouchableOpacity>

            <View style={styles.section}>
              <Text accessibilityRole="header" style={styles.sectionTitle}>{stable?.name || 'Stallet'}</Text>
              <View style={styles.list}>{stableItems.map(renderItem)}</View>
            </View>

            {derived.permissions.canManageOnboarding ? (
              <View style={styles.section}>
                <Text accessibilityRole="header" style={styles.sectionTitle}>För dig som stallägare</Text>
                <View style={styles.list}>
                  {renderItem({
                    title: 'Mitt stall',
                    description: 'Bjud in, hantera medlemmar och ställ in stallet',
                    route: '/admin',
                    icon: 'business-outline',
                  })}
                </View>
              </View>
            ) : null}

            <View style={styles.section}>
              <Text accessibilityRole="header" style={styles.sectionTitle}>Ditt konto</Text>
              <View style={styles.list}>{accountItems.map(renderItem)}</View>
            </View>
          </ScrollView>
        </Animated.View>
      </GestureHandlerRootView>
    </Modal>
  );
}

const baseStyles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(15, 23, 42, 0.35)' },
  sheet: {
    maxHeight: '88%',
    backgroundColor: palette.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 0,
    borderColor: palette.border,
    paddingTop: 8,
    ...Platform.select({
      ios: {
        shadowColor: '#0F172A',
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
    width: 42,
    height: 4,
    borderRadius: 999,
    backgroundColor: palette.border,
    marginBottom: 8,
  },
  header: { paddingHorizontal: 24, paddingBottom: 16, gap: 8 },
  title: { fontFamily: theme.fonts.medium, fontSize: 22, lineHeight: 28, letterSpacing: -0.4, color: palette.primaryText },
  scroll: { flexGrow: 0 },
  content: { paddingHorizontal: 24, paddingBottom: 16, gap: 24 },
  profile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    minHeight: 72,
    padding: 16,
    borderWidth: 0,
    borderColor: palette.border,
    borderRadius: 16,
    backgroundColor: palette.surfaceTint,
  },
  avatar: { width: 40, height: 40, borderRadius: 20 },
  section: { gap: 8 },
  sectionTitle: { fontFamily: theme.fonts.medium, fontSize: 15, lineHeight: 22, color: palette.primaryText },
  list: {
    borderWidth: 0,
    borderColor: palette.border,
    borderRadius: 18,
    paddingHorizontal: 0,
    backgroundColor: palette.surface,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    minHeight: 68,
    paddingVertical: 16,
    borderBottomWidth: 0,
    borderBottomColor: palette.border,
  },
  icon: { width: 28, alignItems: 'center' },
  rowText: { flex: 1, minWidth: 0, gap: 3 },
  rowTitle: { fontFamily: theme.fonts.medium, fontSize: 15, lineHeight: 21, color: palette.primaryText },
  description: { fontFamily: theme.fonts.regular, fontSize: 12, lineHeight: 17, color: palette.secondaryText },
});
