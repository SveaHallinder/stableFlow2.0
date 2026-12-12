import React from 'react';
import {
  Linking,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter, type Href } from 'expo-router';
import { AppIcon } from '@/components/AppIcon';
import { Avatar } from '@/components/Avatar';
import { BottomSheet } from '@/components/BottomSheet';
import { theme } from '@/components/theme';
import { useAppData } from '@/context/AppDataContext';
import { layout, radius, space } from '@/design/tokens';
import { PRIVACY_POLICY_URL, SUPPORT_URL } from '@/lib/legalLinks';

const palette = theme.colors;

type MoreItem = {
  title: string;
  description: string;
  route?: Href;
  url?: string;
  icon: keyof typeof Ionicons.glyphMap;
  horse?: boolean;
};

const stableItems: MoreItem[] = [
  { title: 'Kontakter', description: 'Veterinär, hovslagare och andra kontakter', route: '/contacts', icon: 'call-outline' },
  { title: 'Medlemmar', description: 'Hitta personer, kontaktuppgifter och privat chatt', route: '/members', icon: 'people-outline' },
  { title: 'Hagar', description: 'Se vilka hästar som går tillsammans', route: '/paddocks', icon: 'map-outline' },
];

const accountItems: MoreItem[] = [
  { title: 'Mina fasta pass', description: 'Dina återkommande veckodagar', route: '/season-schedule', icon: 'repeat-outline' },
  { title: 'Kontoinställningar', description: 'Redigera profil, lösenord och logga ut', route: '/settings/account', icon: 'settings-outline' },
  { title: 'Notiser', description: 'Push och påminnelser', route: '/settings/notifications', icon: 'notifications-outline' },
  { title: 'Integritetspolicy', description: 'Hur vi hanterar dina uppgifter', url: PRIVACY_POLICY_URL, icon: 'shield-outline' },
  { title: 'Support', description: 'Hjälp och kontakt', url: SUPPORT_URL, icon: 'help-circle-outline' },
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
  const { state, derived } = useAppData();
  const user = state.users[state.currentUserId];
  const stable = state.stables.find((item) => item.id === state.currentStableId);

  const navigate = React.useCallback((route: Href) => {
    onClose();
    requestAnimationFrame(() => {
      router.push(route);
    });
  }, [onClose, router]);

  const openExternal = React.useCallback((url: string) => {
    onClose();
    void Linking.openURL(url);
  }, [onClose]);

  const renderItem = (item: MoreItem) => (
    <TouchableOpacity
      key={item.title}
      accessibilityRole={item.url ? 'link' : 'button'}
      accessibilityLabel={item.title}
      onPress={() => {
        if (item.url) {
          openExternal(item.url);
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
      <Ionicons name={item.url ? 'open-outline' : 'chevron-forward'} size={16} color={palette.secondaryText} />
    </TouchableOpacity>
  );

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title="Mer"
      description="Sekundära sidor och konto"
      scrollable
      accessibilityLabel="Mer"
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
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  profile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.default,
    minHeight: 72,
    padding: space.default,
    borderRadius: radius.lg,
    backgroundColor: palette.surfaceTint,
  },
  avatar: { width: 40, height: 40, borderRadius: 20 },
  section: { gap: space.tight },
  sectionTitle: {
    fontFamily: theme.fonts.semibold,
    fontSize: 15,
    lineHeight: 22,
    color: palette.primaryText,
    paddingHorizontal: space.micro,
  },
  list: {
    borderRadius: radius.lg,
    paddingHorizontal: space.default,
    backgroundColor: palette.surface,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.default,
    minHeight: layout.touchTarget + space.default,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: palette.border,
  },
  icon: { width: 28, alignItems: 'center' },
  rowText: { flex: 1, minWidth: 0, gap: 3 },
  rowTitle: { fontFamily: theme.fonts.semibold, fontSize: 15, lineHeight: 21, color: palette.primaryText },
  description: { fontFamily: theme.fonts.regular, fontSize: 12, lineHeight: 17, color: palette.secondaryText },
});
