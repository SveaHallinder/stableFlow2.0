import { useSoftScreen } from '@/design/softUI';
import React from 'react';
import {
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Feather } from '@expo/vector-icons';
import { useRouter, type Href } from 'expo-router';
import { theme } from '@/components/theme';
import { ScreenHeader } from '@/components/ScreenHeader';
import { Card, HeaderIconButton } from '@/components/Primitives';
import { useFeedbackOptional } from '@/components/FeedbackModal';
import { radius } from '@/design/tokens';
import { useIsDesktopWeb } from '@/hooks/useIsDesktopWeb';
import { PRIVACY_POLICY_URL, SUPPORT_URL } from '@/lib/legalLinks';

const palette = theme.colors;

type SettingsItem = {
  id: string;
  title: string;
  subtitle: string;
  icon: keyof typeof Feather.glyphMap;
  route?: string;
  url?: string;
  action?: 'feedback';
};

const settingsItems: SettingsItem[] = [
  {
    id: 'account',
    title: 'Konto',
    subtitle: 'Profil, e-post och logga ut',
    icon: 'user',
    route: '/settings/account',
  },
  {
    id: 'notifications',
    title: 'Notiser',
    subtitle: 'Push och påminnelser',
    icon: 'bell',
    route: '/settings/notifications',
  },
  {
    id: 'feedback',
    title: 'Skicka feedback',
    subtitle: 'Buggar, förbättringar och önskemål',
    icon: 'message-circle',
    action: 'feedback',
  },
];

const infoItems: SettingsItem[] = [
  {
    id: 'privacy',
    title: 'Integritetspolicy',
    subtitle: 'Hur vi hanterar dina uppgifter',
    icon: 'shield',
    url: PRIVACY_POLICY_URL,
  },
  {
    id: 'support',
    title: 'Support',
    subtitle: 'Hjälp och kontakt',
    icon: 'help-circle',
    url: SUPPORT_URL,
  },
];

export default function SettingsScreen() {
  const { styles, palette, soft } = useSoftScreen(baseStyles);
  const router = useRouter();
  const feedback = useFeedbackOptional();
  const handleBack = React.useCallback(() => {
    if (router.canGoBack()) { router.back(); return; }
    router.replace('/profile');
  }, [router]);
  const isDesktopWeb = useIsDesktopWeb();

  const renderItem = (item: SettingsItem) => (
    <TouchableOpacity
      key={item.id}
      style={styles.row}
      onPress={() => {
        if (item.action === 'feedback') {
          feedback?.open();
          return;
        }
        if (item.url) { void Linking.openURL(item.url); return; }
        if (item.route) router.push(item.route as Href);
      }}
      activeOpacity={0.85}
      accessibilityRole={item.url ? 'link' : 'button'}
      accessibilityLabel={item.title}
    >
      <View style={styles.rowLeft}>
        <View style={styles.iconBubble}>
          <Feather name={item.icon} size={16} color={palette.primaryText} />
        </View>
        <View style={styles.rowTextBlock}>
          <Text style={styles.rowTitle}>{item.title}</Text>
          <Text style={styles.rowSubtitle}>{item.subtitle}</Text>
        </View>
      </View>
      <Feather name={item.url ? 'external-link' : 'chevron-right'} size={16} color={palette.secondaryText} />
    </TouchableOpacity>
  );

  return (
    <LinearGradient colors={isDesktopWeb ? theme.gradients.background : soft.background} locations={isDesktopWeb ? undefined : [0, 0.1, 0.24, 1]} style={styles.background}>
      <SafeAreaView style={[styles.safeArea, !isDesktopWeb && { backgroundColor: 'transparent' }]}>
        <ScreenHeader
          style={[styles.pageHeader, isDesktopWeb && styles.pageHeaderDesktop]}
          title="Inställningar"
          showSearch={false}
          left={
            <HeaderIconButton accessibilityLabel="Tillbaka" onPress={handleBack}>
              <Feather name={isDesktopWeb ? 'chevron-left' : 'arrow-left'} size={18} color={palette.primaryText} />
            </HeaderIconButton>
          }
        />
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[styles.scrollContent, isDesktopWeb && styles.scrollContentDesktop]}
          showsVerticalScrollIndicator={false}
        >
          <Card tone="muted" style={styles.card}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Allmänt</Text>
            </View>
            <View style={styles.list}>{settingsItems.map(renderItem)}</View>
          </Card>
          <Card tone="muted" style={[styles.card, styles.infoCard]}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Information</Text>
            </View>
            <View style={styles.list}>{infoItems.map(renderItem)}</View>
          </Card>
        </ScrollView>
      </SafeAreaView>
    </LinearGradient>
  );
}

const baseStyles = StyleSheet.create({
  background: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
  },
  pageHeader: {
    marginBottom: 0,
  },
  pageHeaderDesktop: {
    maxWidth: 920,
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: 28,
    marginBottom: 12,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingBottom: 32,
  },
  scrollContentDesktop: {
    maxWidth: 920,
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: 28,
  },
  infoCard: {
    marginTop: 16,
  },
  card: {
    paddingHorizontal: 20,
    paddingVertical: 18,
    borderRadius: radius.lg,
    borderWidth: 0,
    backgroundColor: palette.surfaceTint,
    gap: 12,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '500',
    color: palette.primaryText,
  },
  list: {
    gap: 12,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
  rowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  iconBubble: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
  },
  rowTextBlock: {
    flex: 1,
    gap: 2,
  },
  rowTitle: {
    fontSize: 14,
    fontWeight: '500',
    color: palette.primaryText,
  },
  rowSubtitle: {
    fontSize: 12,
    color: palette.secondaryText,
  },
});
