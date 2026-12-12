import React from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppIcon } from '@/components/AppIcon';
import { Avatar } from '@/components/Avatar';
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
  { title: 'Medlemmar', description: 'Hitta personer, kontaktuppgifter och privat chatt', route: '/members', icon: 'people-outline' },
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
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const feedback = useFeedbackOptional();
  const { state, derived } = useAppData();
  const user = state.users[state.currentUserId];
  const stable = state.stables.find((item) => item.id === state.currentStableId);

  const navigate = React.useCallback((route: Href) => {
    onClose();
    requestAnimationFrame(() => {
      router.push(route);
    });
  }, [onClose, router]);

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
      style={styles.row}
      activeOpacity={0.8}
    >
      <View style={styles.icon}>
        {item.horse ? <AppIcon name="horse" size={22} /> : <Ionicons name={item.icon} size={21} color={palette.primaryText} />}
      </View>
      <View style={styles.rowText}>
        <Text style={styles.rowTitle}>{item.title}</Text>
        <Text style={styles.description}>{item.description}</Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color={palette.secondaryText} />
    </TouchableOpacity>
  );

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Stäng mer-menyn"
          style={styles.backdrop}
          onPress={onClose}
        />
        <View style={[styles.sheet, { paddingBottom: Math.max(20, insets.bottom + 8) }]}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <Text accessibilityRole="header" style={styles.title}>Mer</Text>
            <Text style={styles.subtitle}>Sekundära sidor och konto</Text>
          </View>
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.content}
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
              <Avatar source={user?.avatar} style={styles.avatar} />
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
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(15, 23, 42, 0.35)' },
  sheet: {
    maxHeight: '88%',
    backgroundColor: palette.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
    paddingTop: 10,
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
    marginBottom: 10,
  },
  header: { paddingHorizontal: 20, paddingBottom: 12, gap: 4 },
  title: { fontFamily: theme.fonts.semibold, fontSize: 22, lineHeight: 28, letterSpacing: -0.4, color: palette.primaryText },
  subtitle: { fontFamily: theme.fonts.regular, fontSize: 13, lineHeight: 19, color: palette.secondaryText },
  scroll: { flexGrow: 0 },
  content: { paddingHorizontal: 20, paddingBottom: 12, gap: 22 },
  profile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 72,
    padding: 14,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 18,
    backgroundColor: palette.surfaceTint,
  },
  avatar: { width: 40, height: 40, borderRadius: 20 },
  section: { gap: 10 },
  sectionTitle: { fontFamily: theme.fonts.semibold, fontSize: 15, lineHeight: 22, color: palette.primaryText },
  list: {
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 18,
    paddingHorizontal: 14,
    backgroundColor: palette.surface,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 68,
    paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: palette.border,
  },
  icon: { width: 28, alignItems: 'center' },
  rowText: { flex: 1, minWidth: 0, gap: 3 },
  rowTitle: { fontFamily: theme.fonts.semibold, fontSize: 15, lineHeight: 21, color: palette.primaryText },
  description: { fontFamily: theme.fonts.regular, fontSize: 12, lineHeight: 17, color: palette.secondaryText },
});
