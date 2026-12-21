import { useSoftScreen } from '@/design/softUI';
import { SegmentTrack } from '@/components/Motion';
import React from 'react';
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { Card, HeaderIconButton, ItemActions, mobileUI } from '@/components/Primitives';
import { PrivateImage } from '@/components/PrivateImage';
import { ScreenHeader } from '@/components/ScreenHeader';
import { DataSyncStatus } from '@/components/DataSyncStatus';
import { theme } from '@/components/theme';
import {
  useAppData,
  type ActionResult,
  type CareEvent,
  type CareEventType,
  type ExternalContact,
  type FeedPlanItem,
  type FeedSlot,
  type HorseDayStatus,
  type PlannedRide,
  type RideLogEntry,
  type Stable,
} from '@/context/AppDataContext';
import { radius } from '@/design/tokens';
import { getResponsibleUsersForHorse, getHorseResponsibility } from '@/lib/horseAccess';
import { stockholmScheduleNow } from '@/lib/seasonSchedule';
import { generateId } from '@/lib/ids';
import { getHorseAge } from '@/lib/horseAge';
import { confirmAction } from '@/lib/confirm';
import { mobileDate } from '@/lib/mobileDate';
import { deriveFeedFocus, feedSlotLabels } from '@/lib/today';
import { getHorsePaddocks, hasUnconfirmedPaddockLinks } from '@/lib/paddockLinks';
import { useToast } from '@/components/ToastProvider';
import { useIsDesktopWeb } from '@/hooks/useIsDesktopWeb';
import { DateTimeField } from '@/components/DateTimeField';
import { CareReminder } from '@/components/CareReminder';
import { useAuth } from '@/context/AuthContext';
import HorseIcon from '@/assets/images/figma/profile-horse.svg';

const FEED_SLOTS: FeedSlot[] = ['morning', 'lunch', 'evening'];

const palette = theme.colors;

export default function HorseProfileScreen() {
  const { styles, soft, palette } = useSoftScreen(baseStyles);
  const router = useRouter();
  const scroll = React.useRef<ScrollView>(null);
  const isDesktopWeb = useIsDesktopWeb();
  const { state, derived, actions } = useAppData();
  const { user: authUser } = useAuth();
  const toast = useToast();
  const { id: rawId, from: rawFrom, section: initialSection, eventId } = useLocalSearchParams<{ id?: string; from?: string; section?: string; eventId?: string }>();
  const horseId = Array.isArray(rawId) ? rawId[0] : rawId;
  const openedFrom = Array.isArray(rawFrom) ? rawFrom[0] : rawFrom;
  const horse = horseId ? state.horses.find((item) => item.id === horseId) : undefined;
  const horseAge = horse ? getHorseAge(horse) : undefined;
  const initialTab = initialSection === 'care' || initialSection === 'riding' ? initialSection : 'overview';
  const [section, setSection] = React.useState<'overview' | 'feed' | 'riding' | 'care'>(initialTab);
  const sectionBlurredRef = React.useRef(false);
  // Tab stacks keep this screen mounted; reopen from the horse list should land on overview.
  useFocusEffect(
    React.useCallback(() => {
      if (sectionBlurredRef.current) {
        setSection(initialTab);
        sectionBlurredRef.current = false;
      }
      return () => {
        sectionBlurredRef.current = true;
      };
    }, [initialTab]),
  );
  const sectionProps = (id: typeof section) => ({
    testID: `horse-section-${id}`,
    style: section === id ? [styles.profilePanel, !isDesktopWeb && { gap: 12 }] : styles.hiddenPanel,
    accessibilityElementsHidden: section !== id,
    importantForAccessibility: section === id ? 'auto' as const : 'no-hide-descendants' as const,
  });
  const todayIso = stockholmScheduleNow().slice(0, 10);
  const stableId = horse?.stableId ?? state.currentStableId;
  const dateTimeScope = JSON.stringify([authUser?.id, state.sessionUserId, state.currentUserId, state.currentStableId, stableId, horseId]);
  const stable = state.stables.find((item) => item.id === stableId);
  const wrongStable = Boolean(horse && stableId !== state.currentStableId);
  const canSwitchToHorseStable = Boolean(stable &&
    state.users[state.currentUserId]?.membership.some((item) => item.stableId === stableId));
  const stablePaddocks = state.paddocks.filter((item) => item.stableId === stableId);
  const horsePaddocks = horse ? getHorsePaddocks(horse, stablePaddocks) : [];
  const paddockLinksUnconfirmed = state.paddockLinksReady !== true ||
    hasUnconfirmedPaddockLinks(stablePaddocks, state.horses);
  const paddockLabel = horsePaddocks.length
    ? horsePaddocks.map((paddock) => paddock.name).join(', ')
    : paddockLinksUnconfirmed ? 'Hage ej bekräftad' : 'Ingen hage satt';
  const status = horse
    ? state.horseDayStatuses.find(
        (item) => item.stableId === stableId && item.horseId === horse.id && item.date === todayIso,
      )
    : undefined;
  const rideLogs = horse
    ? state.rideLogs
        .filter((log) => log.stableId === stableId && log.horseId === horse.id && log.date <= todayIso)
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 5)
    : [];
  const owner = horse?.ownerUserId ? state.users[horse.ownerUserId] : undefined;
  const responsibleUsers = horse ? getResponsibleUsersForHorse(state, horse.id) : [];
  const stableFeedPlans = state.feedPlans.filter(
    (plan) => plan.stableId === stableId && plan.active,
  );
  const feedChecks = horse
    ? state.feedChecks
        .filter((check) => check.stableId === stableId && check.horseId === horse.id)
        .sort((a, b) => b.date.localeCompare(a.date) || (b.checkedAt ?? '').localeCompare(a.checkedAt ?? ''))
        .slice(0, 6)
    : [];
  const isOwner = Boolean(horse) && horse?.ownerUserId === state.currentUserId;
  const canEditDefaults = derived.permissions.canManageHorses;
  const canEditOverrides = canEditDefaults || isOwner;
  const canCheckFeed = derived.permissions.canUpdateHorseStatus || isOwner;

  const handleBack = React.useCallback(() => {
    // Cross-tab opens (Schema → horse) do not share the Idag stack history.
    if (openedFrom === 'calendar' || openedFrom === 'stable-horses') {
      router.replace(openedFrom === 'calendar' ? '/calendar' : '/stable-horses');
      return;
    }
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace('/stable-horses');
  }, [openedFrom, router]);

  if (!horse || wrongStable) {
    return (
      <LinearGradient colors={isDesktopWeb ? theme.gradients.dashboard : soft.profile} locations={isDesktopWeb ? [0, 0.18, 1] : [0, 0.18, 0.38, 1]} style={styles.background}>
        <SafeAreaView style={styles.safeArea}>
          <ScreenHeader
            title="Hästar"
            showSearch={false}
            left={
              <HeaderIconButton compact={!isDesktopWeb} accessibilityLabel="Tillbaka" onPress={handleBack}>
                <Ionicons name="arrow-back" size={18} color={palette.primaryText} />
              </HeaderIconButton>
            }
          />
          <View style={styles.centerEmpty}>
            <Card style={[styles.emptyCard, soft.dark && soft.card]}>
              <Ionicons name="alert-circle-outline" size={22} color={palette.primary} />
              <Text style={styles.emptyTitle}>
                {wrongStable ? `Hästen tillhör ${stable?.name ?? 'ett annat stall'}.` : 'Hästen hittades inte.'}
              </Text>
              {wrongStable && canSwitchToHorseStable ? (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={`Byt till ${stable?.name}`}
                  style={styles.primaryButton}
                  onPress={() => actions.setCurrentStable(stableId)}
                >
                  <Text style={styles.primaryButtonText}>{`Byt till ${stable?.name}`}</Text>
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity style={styles.primaryButton} onPress={() => router.replace('/stable-horses')}>
                <Text style={styles.primaryButtonText}>Till Hästar</Text>
              </TouchableOpacity>
            </Card>
          </View>
        </SafeAreaView>
      </LinearGradient>
    );
  }

  const openSection = (tab: typeof section) => {
    setSection(tab);
    scroll.current?.scrollTo({ y: 0, animated: false });
  };
  const nextCare = !isDesktopWeb && state.careEvents
    .filter(event => event.stableId === stableId && event.horseIds.includes(horse.id) && event.status === 'planned' && event.date >= todayIso)
    .sort((a, b) => `${a.date} ${a.time ?? ''}`.localeCompare(`${b.date} ${b.time ?? ''}`))[0];
  const meals = isDesktopWeb ? [] : FEED_SLOTS.map(slot =>
    deriveFeedFocus({ state, currentStableId: stableId, todayIso, slot, horseIds: [horse.id] }),
  ).filter(meal => meal.plannedCount);
  const nextMeal = meals.find(meal => !meal.checkedCount);
  const overview: { label: string; value: string; icon: keyof typeof Ionicons.glyphMap; target: typeof section | 'paddocks' }[] = [
    { label: 'Senaste ridpass', value: rideLogs[0] ? mobileDate(rideLogs[0].date) : 'Ej loggat',
      icon: 'fitness-outline', target: 'riding' },
    { label: 'Nästa vård', value: nextCare ? mobileDate(nextCare.date) : 'Ej planerad',
      icon: 'medkit-outline', target: 'care' },
    { label: nextMeal ? 'Kvar att fodra' : 'Dagens foder', value: nextMeal?.label ?? (meals.length ? 'Allt fodrat' : 'Ingen plan'),
      icon: 'leaf-outline', target: 'feed' },
    { label: 'Hage dagtid', value: status?.dayStatus === 'out' ? 'Ute' : status?.dayStatus === 'in' ? 'Inne' : 'Ej angivet',
      icon: 'map-outline', target: 'paddocks' },
  ];

  return (
    <LinearGradient colors={isDesktopWeb ? theme.gradients.dashboard : soft.profile} locations={isDesktopWeb ? [0, 0.18, 1] : [0, 0.18, 0.38, 1]} style={styles.background}>
      <SafeAreaView style={styles.safeArea}>
        <ScreenHeader
          compact={!isDesktopWeb}
          style={[styles.pageHeader, isDesktopWeb && styles.pageHeaderDesktop]}
          title="Hästprofil"
          subtitle={isDesktopWeb ? stable?.name : undefined}
          showSearch={false}
          left={
            <HeaderIconButton compact={!isDesktopWeb} accessibilityLabel="Tillbaka" onPress={handleBack}>
              <Ionicons name="arrow-back" size={18} color={palette.primaryText} />
            </HeaderIconButton>
          }
          primaryAction={
            <HeaderIconButton compact={!isDesktopWeb} accessibilityLabel="Öppna hästlistan" onPress={() => router.replace('/stable-horses')}>
              <Ionicons name="list-outline" size={18} color={palette.primaryText} />
            </HeaderIconButton>
          }
        >
          {!isDesktopWeb && stable?.name ? <Text numberOfLines={2} style={styles.stableName}>{stable.name}</Text> : null}
        </ScreenHeader>
        <ScrollView
          ref={scroll}
          style={styles.scroll}
          contentContainerStyle={[
            styles.scrollContent,
            isDesktopWeb ? styles.scrollContentDesktop : styles.mobileContent,
          ]}
          showsVerticalScrollIndicator={false}
        >
          <DataSyncStatus />
          <Card style={styles.heroCard}>
            <View style={styles.heroTop}>
              <View style={isDesktopWeb ? styles.heroIcon : [styles.mobilePhoto, soft.field, { borderRadius: 45 }]}>
                {horse.image ? (
                  <PrivateImage compact source={horse.image} style={isDesktopWeb ? styles.heroIcon : styles.mobileImage} resizeMode="cover" accessibilityLabel={`Foto av ${horse.name}`} />
                ) : <HorseIcon color={soft.dark ? '#CBD5E1' : undefined} />}
              </View>
              <View style={styles.heroText}>
                <Text accessibilityRole="header" style={[styles.heroTitle, !isDesktopWeb && styles.mobileName]}>{horse.name}</Text>
                <Text style={[styles.heroMeta, !isDesktopWeb && styles.centerMeta]}>
                  {[horse.boxNumber ? `Box ${horse.boxNumber}` : null, paddockLabel,
                    horse.birthYear !== undefined ? `Född ${horse.birthYear}` : null,
                    horseAge !== undefined ? `${horseAge} år` : null]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </View>
            </View>
            {horse.note ? <Text style={[styles.heroNote, !isDesktopWeb && { fontSize: 13 }]}>{horse.note}</Text> : null}
          </Card>

          <SegmentTrack underline={isDesktopWeb} accessibilityRole="tablist" style={isDesktopWeb ? styles.profileTabs : styles.mobileTabs}
            index={['overview', 'feed', 'riding', 'care'].indexOf(section)} count={4}>
            {([
              { id: 'overview', label: 'Översikt' },
              { id: 'feed', label: 'Foder' },
              { id: 'riding', label: 'Ridning' },
              { id: 'care', label: 'Vård' },
            ] as const).map((tab) => (
              <TouchableOpacity
                key={tab.id}
                accessibilityRole="tab"
                accessibilityLabel={tab.label}
                accessibilityState={{ selected: section === tab.id }}
                aria-selected={isDesktopWeb ? undefined : section === tab.id}
                onPress={() => setSection(tab.id)}
                style={styles.profileTab}
              >
                <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.profileTabText, section === tab.id && styles.profileTabTextActive]}>{tab.label}</Text>
              </TouchableOpacity>
            ))}
          </SegmentTrack>

          <View {...sectionProps('overview')}>
            <SectionCard title="Dagens status" icon="checkmark-circle-outline">
              {horse ? (
                <DailyStatusEditor
                  mobile={!isDesktopWeb}
                  status={status}
                  canEdit={derived.permissions.canUpdateHorseStatus}
                  onUpdate={async (updates) => {
                    const result = await actions.updateHorseDayStatus({
                      horseId: horse.id,
                      date: todayIso,
                      stableId,
                      updates,
                    });
                    if (!result.success) {
                      toast.showToast(result.reason, 'error');
                    } else {
                      toast.showToast('Status uppdaterad.', 'success');
                    }
                    return result.success;
                  }}
                />
              ) : null}
            </SectionCard>

            {!isDesktopWeb && <View style={styles.overviewGrid}>
              {overview.map(item => (
                <TouchableOpacity key={item.label} accessibilityRole="button" onPress={() => item.target === 'paddocks' ? router.push('/paddocks') : openSection(item.target)}
                  accessibilityLabel={`${item.label}, ${item.value}`} style={styles.overviewTile} activeOpacity={0.75}>
                  <View style={styles.overviewIcon}><Ionicons name={item.icon} color={palette.primary} size={18} /></View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.overviewValue}>{item.value}</Text>
                    <Text style={styles.overviewLabel}>{item.label}</Text>
                  </View>
                </TouchableOpacity>
              ))}
            </View>}
            <SectionCard title="Ägare/ansvariga" icon="people-outline">
              <InfoRow label="Ägare" value={owner?.name ?? 'Ingen ägare satt'} />
              {responsibleUsers.length ? (
                responsibleUsers.map((user) => {
                  const responsibility = getHorseResponsibility(state, horse.id, user.id);
                  return (
                    <InfoRow
                      key={user.id}
                      label={responsibility?.kind ?? 'Ansvar'}
                      value={user.name}
                    />
                  );
                })
              ) : (
                <Text style={styles.emptyText}>Inga ansvariga är kopplade ännu.</Text>
              )}
            </SectionCard>
            <View style={[styles.overviewActions, !isDesktopWeb && styles.mobileActions]}>
              <TouchableOpacity accessibilityRole="button" onPress={() => router.push('/paddocks')} style={[styles.outlineAction, !isDesktopWeb && styles.mobileAction]}>
                <Ionicons name="map-outline" size={16} color={palette.primaryText} />
                <Text style={styles.primaryButtonText}>Hagar</Text>
                {!isDesktopWeb && <Ionicons name="chevron-forward" size={17} color={palette.secondaryText} style={{ marginLeft: 'auto' }} />}
              </TouchableOpacity>
              {canEditDefaults ? (
                <TouchableOpacity accessibilityRole="button" onPress={() => router.push('/stables?section=horses')} style={[styles.outlineAction, !isDesktopWeb && styles.mobileAction]}>
                  <Ionicons name="create-outline" size={16} color={palette.primaryText} />
                  <Text style={styles.primaryButtonText}>Hantera hästar</Text>
                  {!isDesktopWeb && <Ionicons name="chevron-forward" size={17} color={palette.secondaryText} style={{ marginLeft: 'auto' }} />}
                </TouchableOpacity>
              ) : null}
            </View>
          </View>
          <View {...sectionProps('feed')}>
            <SectionCard title="Foderplan" icon="clipboard-outline">
              {horse ? (
                <FeedPlanList
                  horseId={horse.id}
                  stableId={stableId}
                  plans={stableFeedPlans}
                  canEditDefaults={canEditDefaults}
                  canEditOverrides={canEditOverrides}
                  onSave={async (input) => {
                    const result = await actions.upsertFeedPlan(input);
                    if (result.success) toast.showToast('Foderplan sparad.', 'success');
                    return result;
                  }}
                  onDelete={async (id) => {
                    const result = await actions.deleteFeedPlan(id);
                    if (result.success) toast.showToast('Foderplan borttagen.', 'success');
                    return result;
                  }}
                  onCheck={async (slot, deviationNote) => {
                    if (!canCheckFeed) {
                      toast.showToast('Du saknar behörighet att markera foder.', 'error');
                      return false;
                    }
                    const result = await actions.upsertFeedCheck({
                      stableId,
                      horseId: horse.id,
                      date: todayIso,
                      slot,
                      checked: deviationNote ? undefined : true,
                      deviationNote,
                    });
                    if (!result.success) toast.showToast(result.reason, 'error');
                    else toast.showToast('Foderkoll registrerad.', 'success');
                    return result.success;
                  }}
                  todayIso={todayIso}
                  feedChecks={state.feedChecks.filter(
                    (check) =>
                      check.stableId === stableId &&
                      check.horseId === horse.id &&
                      check.date === todayIso,
                  )}
                  canCheck={canCheckFeed}
                />
              ) : (
                <Text style={styles.emptyText}>Ingen häst vald.</Text>
              )}
              {feedChecks.length ? (
                <View style={styles.feedHistoryBlock}>
                  <Text style={styles.feedHistoryTitle}>Senaste foderkollar</Text>
                  {feedChecks.map((check) => (
                    <View key={check.id} style={styles.feedHistoryRow}>
                      <Text style={styles.feedHistoryLabel}>
                        {`${isDesktopWeb ? check.date : mobileDate(check.date)} · ${feedSlotLabels[check.slot]}`}
                      </Text>
                      <Text style={styles.feedHistoryValue}>
                        {check.checkedAt ? 'Klart' : check.deviationNote ? 'Avvikelse' : 'Ej klart'}
                        {check.deviationNote ? ` · ${check.deviationNote}` : ''}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </SectionCard>
          </View>
          <View {...sectionProps('riding')}>
            <SectionCard title="Ridning/träning" icon="calendar-outline">
              {horse ? (
                <PlannedRidesEditor
                  scopeKey={dateTimeScope}
                  stableId={stableId}
                  horseId={horse.id}
                  stable={stable}
                  rides={state.plannedRides.filter(
                    (ride) =>
                      ride.stableId === stableId &&
                      ride.horseId === horse.id &&
                      ride.status !== 'cancelled',
                  )}
                  canEdit={derived.permissions.canManageRideLogs || isOwner}
                  canComplete={derived.permissions.canManageRideLogs}
                  logs={state.rideLogs.filter((log) => log.stableId === stableId && log.horseId === horse.id)}
                  onCreate={async (input) => {
                    const result = await actions.createPlannedRide(input);
                    if (result.success) toast.showToast('Ridpass planerat.', 'success');
                    return result;
                  }}
                  onUpdate={async (input) => {
                    const result = await actions.updatePlannedRide(input);
                    if (result.success) toast.showToast('Ridpass uppdaterat.', 'success');
                    return result;
                  }}
                  onDelete={async (id) => {
                    const result = await actions.deletePlannedRide(id);
                    if (result.success) toast.showToast('Ridpass borttaget.', 'success');
                    return result;
                  }}
                  onComplete={async (input) => {
                    const result = await actions.completePlannedRide(input);
                    if (result.success) toast.showToast('Ridpass loggat.', 'success');
                    return result;
                  }}
                />
              ) : null}
              <View style={styles.rideHistoryBlock}>
                <Text style={styles.feedHistoryTitle}>Senaste loggade pass</Text>
                {rideLogs.length ? (
                  <View style={styles.rideList}>
                    {rideLogs.map((log) => {
                      const rideType = stable?.rideTypes?.find((item) => item.id === log.rideTypeId);
                      return (
                        <View key={log.id} style={styles.rideRow}>
                          <View style={styles.rideDot} />
                          <View style={styles.rideBody}>
                            <Text style={styles.rideTitle}>{rideType?.label ?? 'Ridpass'}</Text>
                            <Text style={styles.rideMeta}>
                              {[log.date, log.length, log.note].filter(Boolean).join(' · ')}
                            </Text>
                          </View>
                        </View>
                      );
                    })}
                  </View>
                ) : (
                  <Text style={styles.emptyText}>Ingen ridning eller träning loggad ännu.</Text>
                )}
              </View>
            </SectionCard>

          </View>
          <View {...sectionProps('care')}>
            <SectionCard title="Vård" icon="heart-outline">
              {horse ? (
                <CareEventsEditor
                  focusEventId={eventId}
                  scopeKey={dateTimeScope}
                  stableId={stableId}
                  horseId={horse.id}
                  horseName={horse.name}
                  events={state.careEvents.filter((event) => event.stableId === stableId && event.horseIds.includes(horse.id))}
                  contacts={state.externalContacts.filter((contact) => contact.stableId === stableId)}
                  canEdit={derived.permissions.canManageCareEvents}
                  onCreate={async (input) => {
                    const result = await actions.createCareEvent(input);
                    if (result.success) toast.showToast('Vårdhändelse skapad.', 'success');
                    return result;
                  }}
                  onComplete={async (input) => {
                    const result = await actions.completeCareEvent(input);
                    if (result.success) toast.showToast('Vårdhändelse markerad klar.', 'success');
                    return result;
                  }}
                  onCancel={async (id) => {
                    const result = await actions.updateCareEvent({ id, updates: { status: 'cancelled' } });
                    if (result.success) toast.showToast('Vårdhändelse avbokad.', 'success');
                    return result;
                  }}
                  onDelete={async (id) => {
                    const result = await actions.deleteCareEvent(id);
                    if (result.success) toast.showToast('Vårdhändelse borttagen.', 'success');
                    return result;
                  }}
                />
              ) : null}
            </SectionCard>

          </View>
        </ScrollView>
      </SafeAreaView>
    </LinearGradient>
  );
}

function SectionCard({
  title,
  icon,
  children,
  inGrid,
}: {
  title: string;
  icon: keyof typeof Ionicons.glyphMap;
  children: React.ReactNode;
  inGrid?: boolean;
}) {
  const { styles, soft, palette } = useSoftScreen(baseStyles);
  const isDesktopWeb = useIsDesktopWeb();
  return (
    <Card style={[styles.sectionCard, inGrid ? styles.sectionCardInGrid : null, !isDesktopWeb && [styles.mobileSection, soft.card]]}>
      <View style={styles.sectionHeader}>
        <View style={[styles.sectionIcon, !isDesktopWeb && styles.mobileSectionIcon]}>
          <Ionicons name={icon} size={16} color={palette.primary} />
        </View>
        <Text style={[styles.sectionTitle, !isDesktopWeb && { fontSize: 16, lineHeight: 21 }]}>{title}</Text>
      </View>
      <View style={styles.sectionBody}>{children}</View>
    </Card>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  const { styles } = useSoftScreen(baseStyles);
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

type DailyStatusEditorProps = {
  mobile?: boolean;
  status?: HorseDayStatus;
  canEdit: boolean;
  onUpdate: (updates: Partial<Pick<HorseDayStatus, 'dayStatus' | 'nightStatus' | 'checked' | 'water' | 'hay'>>) => Promise<boolean>;
};

function DailyStatusEditor({ status, canEdit, onUpdate, mobile }: DailyStatusEditorProps) {
  const { styles, soft, palette } = useSoftScreen(baseStyles);
  const savingRef = React.useRef(false);
  const [saving, setSaving] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const update = async (updates: Parameters<DailyStatusEditorProps['onUpdate']>[0]) => {
    if (!canEdit || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setFailed(false);
    try {
      setFailed(!(await onUpdate(updates)));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };
  const renderInOutToggle = (
    label: string,
    value: HorseDayStatus['dayStatus'] | undefined,
    field: 'dayStatus' | 'nightStatus',
  ) => (
    <View style={styles.statusEditorRow}>
      <Text style={styles.statusEditorLabel}>{label}</Text>
      <View style={[styles.statusEditorButtons, mobile && styles.clear]}>
        {mobile && <View pointerEvents="none" style={[styles.mobileTrack, soft.field]} />}
        {(['in', 'out'] as const).map((option) => {
          const active = value === option;
          return (
            <TouchableOpacity
              key={option}
              disabled={!canEdit || saving}
              onPress={() => update({ [field]: active ? undefined : option })}
              accessibilityRole="button"
              accessibilityLabel={`${label}: ${option === 'in' ? 'Inne' : 'Ute'}`}
              accessibilityState={{ selected: active, disabled: !canEdit || saving }}
              aria-pressed={active}
              activeOpacity={0.85}
              style={[
                styles.statusEditorButton,
                active && styles.statusEditorButtonActive,
                mobile && styles.clear,
                !canEdit && styles.statusEditorButtonDisabled,
              ]}
            >
              {mobile && active && <View testID="selected-surface" pointerEvents="none" style={[styles.mobileChoice, soft.selected]} />}
              <Text
                style={[
                  styles.statusEditorButtonText,
                  active && styles.statusEditorButtonTextActive,
                ]}
              >
                {option === 'in' ? 'Inne' : 'Ute'}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );

  const renderToggle = (
    label: string,
    value: boolean | undefined,
    field: 'hay' | 'water' | 'checked',
  ) => (
    <TouchableOpacity
      disabled={!canEdit || saving}
      onPress={() => update({ [field]: !value })}
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked: Boolean(value), disabled: !canEdit || saving }}
      aria-checked={Boolean(value)}
      activeOpacity={0.85}
      style={[
        styles.statusCheck,
        !mobile && value && styles.statusEditorDone,
        mobile && styles.mobileCheck,
        !canEdit && styles.statusEditorButtonDisabled,
      ]}
    >
      {mobile && <View pointerEvents="none" style={[styles.checkSurface, value && styles.statusEditorDone]} />}
      <Ionicons
        name={value ? 'checkmark-circle-outline' : 'ellipse-outline'}
        size={mobile ? 16 : 18}
        color={value ? palette.success : palette.secondaryText}
      />
      <Text
        style={[
          styles.statusEditorButtonText,
          value && styles.statusEditorDoneText,
        ]}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );

  return (
    <View style={{ gap: mobile ? 8 : 6 }}>
      {renderInOutToggle('Dag', status?.dayStatus, 'dayStatus')}
      {renderInOutToggle('Natt', status?.nightStatus, 'nightStatus')}
      <View style={[styles.statusChecks, mobile && { gap: 12, paddingTop: 4 }]}>
        {renderToggle('Hö', status?.hay, 'hay')}
        {renderToggle('Vatten', status?.water, 'water')}
        {renderToggle('Kollad', status?.checked, 'checked')}
      </View>
      {saving ? <Text accessibilityLiveRegion="polite" style={styles.emptyText}>Sparar status…</Text> : null}
      {failed ? (
        <Text style={{ color: palette.error }}>Häststatus kunde inte sparas. Försök igen.</Text>
      ) : null}
      {!canEdit ? (
        <Text style={styles.emptyText}>Du kan läsa detta, men inte ändra.</Text>
      ) : null}
    </View>
  );
}

type FeedPlanListProps = {
  horseId: string;
  stableId: string;
  plans: FeedPlanItem[];
  canEditDefaults: boolean;
  canEditOverrides: boolean;
  canCheck: boolean;
  todayIso: string;
  feedChecks: import('@/context/AppDataContext').FeedCheck[];
  onSave: (input: import('@/context/AppDataContext').UpsertFeedPlanInput) => Promise<ActionResult<FeedPlanItem>>;
  onDelete: (id: string) => Promise<ActionResult>;
  onCheck: (slot: FeedSlot, deviationNote?: string) => Promise<boolean>;
};

function FeedPlanList({
  horseId,
  stableId,
  plans,
  canEditDefaults,
  canEditOverrides,
  canCheck,
  todayIso: _todayIso,
  feedChecks,
  onSave,
  onDelete,
  onCheck,
}: FeedPlanListProps) {
  const { styles, palette } = useSoftScreen(baseStyles);
  const mobile = !useIsDesktopWeb();
  const [managedSlot, setManagedSlot] = React.useState<FeedSlot | null>(null);
  const [editing, setEditing] = React.useState<{ slot: FeedSlot; mode: 'override' | 'default' } | null>(null);
  const planWritePending = React.useRef(false);
  const [planPending, setPlanPending] = React.useState<{ slot: FeedSlot; action: 'save' | 'delete'; mode: 'override' | 'default' } | null>(null);
  const [planError, setPlanError] = React.useState<{ slot: FeedSlot; reason: string } | null>(null);
  const handlePlanWrite = async (
    slot: FeedSlot,
    action: 'save' | 'delete',
    operation: () => Promise<ActionResult<unknown>>,
    mode: 'override' | 'default' = 'override',
  ) => {
    if (planWritePending.current) return;
    planWritePending.current = true;
    setPlanPending({ slot, action, mode });
    setPlanError(null);
    try {
      const result = await operation();
      if (result.success) {
        setEditing((current) => action === 'save' || (current?.slot === slot && current.mode === mode) ? null : current);
      } else {
        setPlanError({ slot, reason: result.reason });
      }
    } catch (error) {
      console.warn('[feed plan form] Kunde inte spara ändringen', error);
      setPlanError({
        slot,
        reason: action === 'delete'
          ? 'Foderplanen kunde inte tas bort. Försök igen.'
          : 'Foderplanen kunde inte sparas. Försök igen.',
      });
    } finally {
      planWritePending.current = false;
      setPlanPending(null);
    }
  };
  const [deviationFor, setDeviationFor] = React.useState<FeedSlot | null>(null);
  const [deviationText, setDeviationText] = React.useState('');
  const savePending = React.useRef(false);
  const [savingSlot, setSavingSlot] = React.useState<FeedSlot | null>(null);
  const [failedSlot, setFailedSlot] = React.useState<FeedSlot | null>(null);
  const handleCheck = async (slot: FeedSlot, note?: string) => {
    if (savePending.current) return false;
    savePending.current = true;
    setSavingSlot(slot);
    setFailedSlot(null);
    try {
      const saved = await onCheck(slot, note);
      if (!saved) setFailedSlot(slot);
      return saved;
    } finally {
      savePending.current = false;
      setSavingSlot(null);
    }
  };

  return (
    <View style={styles.feedList}>
      {FEED_SLOTS.map((slot) => {
        const fallback = plans.find(
          (plan) => plan.isStableDefault && !plan.horseId && plan.slot === slot,
        );
        const override = plans.find(
          (plan) => !plan.isStableDefault && plan.horseId === horseId && plan.slot === slot,
        );
        const active = override ?? fallback;
        const check = feedChecks.find((entry) => entry.slot === slot);
        const isEditingOverride = editing?.slot === slot && editing.mode === 'override';
        const isEditingDefault = editing?.slot === slot && editing.mode === 'default';
        const showDeviation = deviationFor === slot;
        const showManagement = !mobile || managedSlot === slot;

        return (
          <View key={slot} style={styles.feedSlotBlock}>
            <View style={[styles.feedSlotHeader, mobile && styles.mealHeader]}>
              <Text style={[styles.feedSlotTitle, mobile && { flexShrink: 1 }]}>{feedSlotLabels[slot]}</Text>
              {active && check?.checkedAt ? (
                <View style={[styles.feedSlotPillSuccess, mobile && styles.checkedPill]}>
                  <Text style={[styles.feedSlotPillText, mobile && { color: '#23644A' }]}>Klart idag</Text>
                </View>
              ) : null}
              {mobile && (canEditDefaults || canEditOverrides) && (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={`Hantera ${feedSlotLabels[slot].toLowerCase()}`}
                  accessibilityState={{ expanded: showManagement, disabled: !!planPending }}
                  aria-expanded={showManagement}
                  disabled={!!planPending}
                  style={styles.manageFeed}
                  onPress={() => setManagedSlot(showManagement ? null : slot)}
                >
                  <Text style={styles.manageFeedLabel}>Hantera</Text>
                  <Ionicons name={showManagement ? 'chevron-up' : 'chevron-down'} size={14} color={palette.primary} />
                </TouchableOpacity>
              )}
            </View>
            {active ? (
              <View style={styles.feedSlotBody}>
                {(!mobile || active.label.trim() !== feedSlotLabels[slot]) && <Text style={styles.feedSlotLabel}>{active.label}</Text>}
                {active.amount ? <Text style={styles.feedSlotMeta}>{active.amount}</Text> : null}
                {active.note ? <Text style={styles.feedSlotMeta}>{active.note}</Text> : null}
                <Text style={[styles.feedSlotKind, mobile && styles.mealOrigin]}>
                  {override ? 'Egen plan för hästen' : 'Stallets standardplan'}
                </Text>
              </View>
            ) : (
              <Text style={styles.feedSlotEmpty}>Ingen foderplan satt för {feedSlotLabels[slot].toLowerCase()}.</Text>
            )}

            {!active && check?.checkedAt ? <Text style={styles.feedSlotMeta}>Avprickat utan aktuell plan</Text> : null}
            {check?.deviationNote ? <Text style={styles.feedSlotMeta}>Avvikelse · {check.deviationNote}</Text> : null}
            <View style={styles.feedSlotActions}>
              {canCheck && active ? (
                <TouchableOpacity
                  style={[
                    styles.feedActionButton,
                    check?.checkedAt ? styles.feedActionButtonMuted : styles.feedActionButtonPrimary,
                    mobile && styles.mealCheck,
                  ]}
                  onPress={() => handleCheck(slot)}
                  disabled={savingSlot !== null}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: savingSlot !== null, busy: savingSlot === slot }}
                  activeOpacity={0.85}
                >
                  <Ionicons
                    name={check?.checkedAt ? 'checkmark-circle-outline' : 'checkmark'}
                    size={14}
                    color={check?.checkedAt ? palette.secondaryText : palette.primaryText}
                  />
                  <Text
                    style={
                      check?.checkedAt ? styles.feedActionButtonTextMuted : styles.feedActionButtonText
                    }
                  >
                    {savingSlot === slot ? 'Sparar…' : check?.checkedAt ? 'Markera om' : 'Markera klart'}
                  </Text>
                </TouchableOpacity>
              ) : null}
              {canCheck ? (
                <TouchableOpacity
                  accessibilityRole="button"
                  style={[styles.feedActionButton, styles.feedActionButtonSecondary, mobile && styles.mealTool]}
                  disabled={savingSlot !== null}
                  onPress={() => {
                    setDeviationFor(showDeviation ? null : slot);
                    setDeviationText(check?.deviationNote ?? '');
                  }}
                  activeOpacity={0.85}
                >
                  <Ionicons name="alert-circle-outline" size={14} color={palette.primaryText} />
                  <Text style={styles.feedActionButtonTextSecondary}>Avvikelse</Text>
                </TouchableOpacity>
              ) : null}
              {showManagement && canEditOverrides ? (
                <TouchableOpacity
                  style={[styles.feedActionButton, styles.feedActionButtonSecondary, mobile && styles.mealTool]}
                  disabled={planPending !== null}
                  accessibilityRole="button"
                  onPress={() =>
                    setEditing(
                      isEditingOverride
                        ? null
                        : { slot, mode: 'override' },
                    )
                  }
                  activeOpacity={0.85}
                >
                  <Ionicons name="create-outline" size={14} color={palette.primaryText} />
                  <Text style={styles.feedActionButtonTextSecondary}>
                    {override ? 'Ändra hästplan' : 'Lägg till hästplan'}
                  </Text>
                </TouchableOpacity>
              ) : null}
              {showManagement && canEditDefaults ? (
                <TouchableOpacity
                  style={[styles.feedActionButton, styles.feedActionButtonSecondary, mobile && styles.mealTool]}
                  disabled={planPending !== null}
                  accessibilityRole="button"
                  onPress={() =>
                    setEditing(
                      isEditingDefault
                        ? null
                        : { slot, mode: 'default' },
                    )
                  }
                  activeOpacity={0.85}
                >
                  <Ionicons name="layers-outline" size={14} color={palette.primaryText} />
                  <Text style={styles.feedActionButtonTextSecondary}>
                    {fallback ? 'Ändra stallplan' : 'Lägg till stallplan'}
                  </Text>
                </TouchableOpacity>
              ) : null}
              {showManagement && canEditDefaults && fallback ? (
                <TouchableOpacity
                  style={[styles.feedActionButton, styles.feedActionButtonDanger, mobile && styles.mealTool]}
                  disabled={planPending !== null}
                  accessibilityRole="button"
                  accessibilityLabel={planPending?.slot === slot && planPending.action === 'delete' && planPending.mode === 'default' ? 'Tar bort stallplan…' : 'Ta bort stallplan'}
                  accessibilityState={{ disabled: planPending !== null, busy: planPending?.slot === slot && planPending.action === 'delete' && planPending.mode === 'default' }}
                  onPress={async () => {
                    const confirmed = await confirmAction({
                      title: 'Ta bort stallplan?',
                      message: `Detta tar bort standarden för ${feedSlotLabels[slot].toLowerCase()} för alla hästar utan egen plan.`,
                      confirmLabel: 'Ta bort stallplan',
                      destructive: true,
                    });
                    if (confirmed) await handlePlanWrite(slot, 'delete', () => onDelete(fallback.id), 'default');
                  }}
                  activeOpacity={0.85}
                >
                  <Ionicons name="trash-outline" size={14} color={palette.error} />
                  <Text style={styles.feedActionButtonText}>
                    {planPending?.slot === slot && planPending.action === 'delete' && planPending.mode === 'default' ? 'Tar bort stallplan…' : 'Ta bort stallplan'}
                  </Text>
                </TouchableOpacity>
              ) : null}
              {showManagement && canEditOverrides && override ? (
                <TouchableOpacity
                  style={[styles.feedActionButton, styles.feedActionButtonDanger, mobile && styles.mealTool]}
                  disabled={planPending !== null}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: planPending !== null, busy: planPending?.slot === slot && planPending.action === 'delete' && planPending.mode === 'override' }}
                  onPress={() => handlePlanWrite(slot, 'delete', () => onDelete(override.id))}
                  activeOpacity={0.85}
                >
                  <Ionicons name="trash-outline" size={14} color={palette.error} />
                  <Text style={styles.feedActionButtonText}>
                    {planPending?.slot === slot && planPending.action === 'delete' && planPending.mode === 'override' ? 'Tar bort hästplan…' : 'Ta bort hästplan'}
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>

            {showManagement && canEditDefaults && fallback ? (
              <Text style={styles.feedSlotMeta}>Stallplanen gäller alla hästar utan egen plan.</Text>
            ) : null}
            {planError?.slot === slot ? (
              <Text accessibilityRole="alert" style={{ color: palette.error, fontSize: 14 }}>
                {planError.reason}
              </Text>
            ) : null}
            {failedSlot === slot ? (
              <Text style={{ color: palette.error, fontSize: 14 }}>
                Foderkollen kunde inte sparas. Försök igen.
              </Text>
            ) : null}
            {showDeviation ? (
              <View style={styles.feedFormBlock}>
                <Text style={styles.feedFormLabel}>Avvikelseanteckning</Text>
                <TextInput
                  value={deviationText}
                  editable={savingSlot === null}
                  onChangeText={setDeviationText}
                  placeholder="Ex. Hösilage tog slut – ersatt med torrhö."
                  placeholderTextColor={palette.secondaryText}
                  style={styles.feedFormInput}
                />
                <View style={styles.feedFormActions}>
                  <TouchableOpacity
                    style={[styles.feedActionButton, styles.feedActionButtonSecondary]}
                    disabled={savingSlot !== null}
                    onPress={() => {
                      setDeviationFor(null);
                      setDeviationText('');
                    }}
                    activeOpacity={0.85}
                  >
                    <Text style={styles.feedActionButtonTextSecondary}>Avbryt</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.feedActionButton, styles.feedActionButtonPrimary]}
                    disabled={savingSlot !== null || !deviationText.trim()}
                    accessibilityRole="button"
                    onPress={async () => {
                      if (await handleCheck(slot, deviationText.trim())) {
                        setDeviationFor(null);
                        setDeviationText('');
                      }
                    }}
                    activeOpacity={0.85}
                  >
                    <Text style={styles.feedActionButtonText}>
                      {savingSlot === slot ? 'Sparar…' : 'Spara avvikelse'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : null}

            {editing?.slot === slot ? (
              <FeedPlanForm
                key={`${slot}-${editing.mode}`}
                stableId={stableId}
                horseId={horseId}
                slot={slot}
                isStableDefault={editing.mode === 'default'}
                existing={editing.mode === 'default' ? fallback : override}
                saving={planPending !== null}
                onCancel={() => setEditing(null)}
                onSubmit={(input) => handlePlanWrite(slot, 'save', () => onSave(input))}
              />
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

type FeedPlanFormProps = {
  stableId: string;
  horseId: string;
  slot: FeedSlot;
  isStableDefault: boolean;
  existing?: FeedPlanItem;
  saving: boolean;
  onCancel: () => void;
  onSubmit: (input: import('@/context/AppDataContext').UpsertFeedPlanInput) => Promise<void>;
};

function FeedPlanForm({
  stableId,
  horseId,
  slot,
  isStableDefault,
  existing,
  saving,
  onCancel,
  onSubmit,
}: FeedPlanFormProps) {
  const { styles, palette } = useSoftScreen(baseStyles);
  const [planId] = React.useState(() => existing?.id ?? generateId());
  const [label, setLabel] = React.useState(existing?.label ?? '');
  const [amount, setAmount] = React.useState(existing?.amount ?? '');
  const [note, setNote] = React.useState(existing?.note ?? '');

  return (
    <View style={styles.feedFormBlock}>
      <Text style={styles.feedFormLabel}>
        {isStableDefault ? 'Stallets standard' : 'Plan för denna häst'}
      </Text>
      <TextInput
        value={label}
        editable={!saving}
        onChangeText={setLabel}
        placeholder="Titel, t.ex. Morgonfoder"
        placeholderTextColor={palette.secondaryText}
        style={styles.feedFormInput}
      />
      <TextInput
        value={amount}
        editable={!saving}
        onChangeText={setAmount}
        placeholder="Mängd, t.ex. 2 kg hösilage"
        placeholderTextColor={palette.secondaryText}
        style={styles.feedFormInput}
      />
      <TextInput
        value={note}
        editable={!saving}
        onChangeText={setNote}
        placeholder="Notering (frivillig)"
        placeholderTextColor={palette.secondaryText}
        style={styles.feedFormInput}
      />
      <View style={styles.feedFormActions}>
        <TouchableOpacity
          style={[styles.feedActionButton, styles.feedActionButtonSecondary]}
          disabled={saving}
          accessibilityRole="button"
          onPress={onCancel}
          activeOpacity={0.85}
        >
          <Text style={styles.feedActionButtonTextSecondary}>Avbryt</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.feedActionButton, styles.feedActionButtonPrimary]}
          disabled={saving}
          accessibilityRole="button"
          accessibilityState={{ disabled: saving, busy: saving }}
          onPress={() =>
            onSubmit({
              id: planId,
              stableId,
              horseId: isStableDefault ? null : horseId,
              slot,
              label,
              amount,
              note,
              isStableDefault,
              active: true,
            })
          }
          activeOpacity={0.85}
        >
          <Text style={styles.feedActionButtonText}>{saving ? 'Sparar foderplan…' : 'Spara'}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

type PlannedRidesEditorProps = {
  scopeKey: string;
  stableId: string;
  horseId: string;
  stable?: Stable;
  rides: PlannedRide[];
  canEdit: boolean;
  canComplete: boolean;
  logs: RideLogEntry[];
  onCreate: (input: import('@/context/AppDataContext').CreatePlannedRideInput) => Promise<ActionResult<unknown>>;
  onUpdate: (input: import('@/context/AppDataContext').UpdatePlannedRideInput) => Promise<ActionResult<unknown>>;
  onDelete: (id: string) => Promise<ActionResult>;
  onComplete: (input: import('@/context/AppDataContext').CompletePlannedRideInput) => Promise<ActionResult<unknown>>;
};

function PlannedRidesEditor({
  scopeKey,
  stableId,
  horseId,
  stable,
  rides,
  canEdit,
  canComplete,
  logs,
  onCreate,
  onUpdate,
  onDelete,
  onComplete,
}: PlannedRidesEditorProps) {
  const { styles, palette } = useSoftScreen(baseStyles);
  const [creating, setCreating] = React.useState(false);
  const [draft, setDraft] = React.useState({ date: '', time: '', rideTypeId: '', note: '' });
  const [completing, setCompleting] = React.useState<{ id: string; length: string; note: string } | null>(null);
  const newRideId = React.useRef<string | undefined>(undefined);
  const rideWritePending = React.useRef(false);
  const [rideSaving, setRideSaving] = React.useState<{ id?: string; deleting: boolean } | null>(null);
  const [rideError, setRideError] = React.useState<{ id?: string; reason: string } | null>(null);
  const handleRideWrite = async (operation: () => Promise<ActionResult<unknown>>, id?: string, deleting = false) => {
    if (rideWritePending.current || completionPending.current) return false;
    rideWritePending.current = true;
    setRideSaving({ id, deleting });
    setRideError(null);
    try {
      const result = await operation();
      if (!result.success) setRideError({ id, reason: result.reason });
      return result.success;
    } catch (error) {
      console.warn('[planned ride form] Kunde inte spara ridpass', error);
      setRideError({ id, reason: 'Ridpasset kunde inte sparas. Försök igen.' });
      return false;
    } finally {
      rideWritePending.current = false;
      setRideSaving(null);
    }
  };
  const completionPending = React.useRef(false);
  const [completionSaving, setCompletionSaving] = React.useState(false);
  const [completionError, setCompletionError] = React.useState<string | null>(null);
  const handleComplete = async () => {
    if (!completing || completionPending.current || rideWritePending.current) return;
    completionPending.current = true;
    setCompletionSaving(true);
    setCompletionError(null);
    try {
      const result = await onComplete(completing);
      if (result.success) setCompleting(null);
      else setCompletionError(result.reason);
    } catch (error) {
      console.warn('[planned ride form] Kunde inte logga ridpass', error);
      setCompletionError('Ridpasset kunde inte loggas. Försök igen.');
    } finally {
      completionPending.current = false;
      setCompletionSaving(false);
    }
  };
  const isBusy = completionSaving || rideSaving !== null;
  const mobile = !useIsDesktopWeb();
  const today = stockholmScheduleNow().slice(0, 10);
  const sortedRides = React.useMemo(
    () =>
      [...rides].sort((a, b) => {
        if (a.status !== b.status) {
          return a.status === 'planned' ? -1 : 1;
        }
        return `${a.date} ${a.time ?? ''}`.localeCompare(`${b.date} ${b.time ?? ''}`);
      }),
    [rides],
  );
  const rideTypes = stable?.rideTypes ?? [];

  return (
    <View style={{ gap: mobile ? 12 : 10 }}>
      {sortedRides.length ? (
        sortedRides.map((ride) => {
          const rideType = rideTypes.find((item) => item.id === ride.rideTypeId);
          const isCompleting = completing?.id === ride.id;
          const savedLog = logs.find((log) => log.id === (ride.completedRideLogId ?? ride.id));
          return (
            <View key={ride.id} style={[styles.plannedRideCard, mobile && styles.mobileEvent]}>
              <View style={styles.plannedRideHeader}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[styles.plannedRideTitle, mobile && { fontSize: 16, lineHeight: 23 }]}>
                    {`${mobile ? mobileDate(ride.date) : ride.date}${ride.time ? ` · ${ride.time}` : ''}`}
                  </Text>
                  <Text style={[styles.plannedRideMeta, mobile && styles.mobileEventMeta]}>
                    {[rideType?.label ?? 'Ridpass', ride.note]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </View>
                <View
                  style={[
                    styles.plannedRideStatusPill,
                    ride.status === 'done' && styles.plannedRideStatusDone,
                  ]}
                >
                  <Text style={styles.plannedRideStatusText}>
                    {ride.status === 'done' ? 'Klart' : 'Planerat'}
                  </Text>
                </View>
              </View>
              {canEdit && ride.status !== 'done' ? (
                <View style={styles.plannedRideActions}>
                  {canComplete && ride.date > today ? <Text style={[styles.plannedRideMeta, mobile && styles.mobileEventMeta]}>Kan slutföras på passdagen.</Text> : null}
                  {canComplete && ride.date <= today ? <TouchableOpacity
                    style={[styles.feedActionButton, styles.feedActionButtonPrimary]}
                    disabled={isBusy}
                    onPress={() => {
                      setCompletionError(null);
                      setCompleting(isCompleting ? null : {
                        id: ride.id, length: savedLog?.length ?? '', note: savedLog?.note ?? ride.note ?? '',
                      });
                    }}
                    activeOpacity={0.85}
                  >
                    <Ionicons name="checkmark" size={14} color={palette.primaryText} />
                    <Text style={styles.feedActionButtonText}>Slutför ridpass</Text>
                  </TouchableOpacity> : null}
                  <ItemActions label={`Hantera ridpass ${ride.date}`}>
                    <TouchableOpacity
                      style={[styles.feedActionButton, styles.feedActionButtonSecondary]}
                      disabled={isBusy}
                      onPress={() => handleRideWrite(() => onUpdate({ id: ride.id, updates: { status: 'cancelled' } }), ride.id)}
                      activeOpacity={0.85}
                    >
                      <Text style={styles.feedActionButtonTextSecondary}>Avboka</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.feedActionButton, styles.feedActionButtonDanger, mobile && styles.mealTool]}
                      disabled={isBusy}
                      onPress={() => handleRideWrite(() => onDelete(ride.id), ride.id, true)}
                      activeOpacity={0.85}
                    >
                      <Ionicons name="trash-outline" size={14} color={palette.error} />
                      <Text style={[styles.feedActionButtonText, { color: palette.error }]}>Ta bort</Text>
                    </TouchableOpacity>
                  </ItemActions>
                </View>
              ) : null}
              {rideSaving?.id === ride.id ? (
                <Text>{rideSaving.deleting ? 'Tar bort ridpass…' : 'Sparar ridpass…'}</Text>
              ) : null}
              {rideError?.id === ride.id ? (
                <Text accessibilityRole="alert" style={{ color: palette.error, fontSize: 14 }}>{rideError.reason}</Text>
              ) : null}
              {isCompleting && canComplete ? (
                <View style={styles.feedFormBlock}>
                  <Text style={styles.feedFormLabel}>Logga ridpasset</Text>
                  {savedLog ? <Text>Ridloggen är redan sparad. Markera det planerade passet som klart.</Text> : null}
                  <TextInput
                    value={completing?.length ?? ''}
                    editable={!isBusy && !savedLog}
                    onChangeText={(text) =>
                      setCompleting((prev) => (prev ? { ...prev, length: text } : prev))
                    }
                    placeholder="Längd, t.ex. 45 min"
                    placeholderTextColor={palette.secondaryText}
                    style={styles.feedFormInput}
                  />
                  <TextInput
                    value={completing?.note ?? ''}
                    editable={!isBusy && !savedLog}
                    onChangeText={(text) =>
                      setCompleting((prev) => (prev ? { ...prev, note: text } : prev))
                    }
                    placeholder="Notering"
                    placeholderTextColor={palette.secondaryText}
                    style={styles.feedFormInput}
                  />
                  {completionError ? (
                    <Text accessibilityRole="alert" style={{ color: palette.error, fontSize: 14 }}>{completionError}</Text>
                  ) : null}
                  <View style={styles.feedFormActions}>
                    <TouchableOpacity
                      style={[styles.feedActionButton, styles.feedActionButtonSecondary]}
                      disabled={isBusy}
                      onPress={() => { setCompleting(null); setCompletionError(null); }}
                      activeOpacity={0.85}
                    >
                      <Text style={styles.feedActionButtonTextSecondary}>Avbryt</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.feedActionButton, styles.feedActionButtonPrimary]}
                      disabled={isBusy}
                      accessibilityRole="button"
                      accessibilityState={{ disabled: completionSaving, busy: completionSaving }}
                      onPress={handleComplete}
                      activeOpacity={0.85}
                    >
                      <Text style={styles.feedActionButtonText}>{completionSaving ? 'Loggar ridpass…' : savedLog ? 'Markera passet klart' : 'Logga ridpass klart'}</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : null}
            </View>
          );
        })
      ) : (
        <Text style={styles.emptyText}>Inga planerade ridpass.</Text>
      )}

      {canEdit ? (
        creating ? (
          <View style={[styles.feedFormBlock, mobile && styles.mobileForm]}>
            <Text style={mobile ? styles.mobileFormTitle : styles.feedFormLabel}>Nytt ridpass</Text>
            {mobile && <Text style={styles.mobileFieldLabel}>Datum</Text>}
            <DateTimeField
              mode="date"
              label="Planerat ridpass: datum"
              scopeKey={scopeKey}
              value={draft.date}
              editable={!isBusy}
              onChangeText={(text) => setDraft((prev) => ({ ...prev, date: text }))}
              placeholder="Datum (YYYY-MM-DD)"
              placeholderTextColor={palette.secondaryText}
              style={styles.feedFormInput}
            />
            {mobile && <Text style={styles.mobileFieldLabel}>Tid (valfritt)</Text>}
            <DateTimeField
              mode="time"
              label="Planerat ridpass: tid"
              scopeKey={scopeKey}
              allowClear
              value={draft.time}
              editable={!isBusy}
              onChangeText={(text) => setDraft((prev) => ({ ...prev, time: text }))}
              placeholder="Tid (HH:MM, frivillig)"
              placeholderTextColor={palette.secondaryText}
              style={styles.feedFormInput}
            />
            {mobile && rideTypes.length > 0 && <Text style={styles.mobileFieldLabel}>Ridtyp</Text>}
            {rideTypes.length ? (
              <View style={styles.rideTypeRow}>
                {rideTypes.map((type) => {
                  const active = draft.rideTypeId === type.id;
                  return (
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      key={type.id}
                      disabled={isBusy}
                      onPress={() =>
                        setDraft((prev) => ({
                          ...prev,
                          rideTypeId: active ? '' : type.id,
                        }))
                      }
                      style={[
                        styles.feedActionButton,
                        active ? styles.feedActionButtonPrimary : styles.feedActionButtonSecondary,
                        mobile && (active ? styles.mobileFormChoiceActive : styles.mobileFormChoice),
                      ]}
                      activeOpacity={0.85}
                    >
                      <Text
                        style={
                          active ? styles.feedActionButtonText : styles.feedActionButtonTextSecondary
                        }
                      >
                        {type.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ) : null}
            {mobile && <Text style={styles.mobileFieldLabel}>Notering (valfritt)</Text>}
            <TextInput
              accessibilityLabel="Notering (valfritt)"
              value={draft.note}
              editable={!isBusy}
              onChangeText={(text) => setDraft((prev) => ({ ...prev, note: text }))}
              placeholder="Notering (frivillig)"
              placeholderTextColor={palette.secondaryText}
              style={styles.feedFormInput}
            />
            {rideError && !rideError.id ? (
              <Text accessibilityRole="alert" style={{ color: palette.error, fontSize: 14 }}>{rideError.reason}</Text>
            ) : null}
            <View style={[styles.feedFormActions, mobile && { flexWrap: 'wrap' }]}>
              <TouchableOpacity
                style={[styles.feedActionButton, styles.feedActionButtonSecondary]}
                disabled={isBusy}
                onPress={() => {
                  setCreating(false);
                  setRideError(null);
                  setDraft({ date: '', time: '', rideTypeId: '', note: '' });
                }}
                activeOpacity={0.85}
              >
                <Text style={styles.feedActionButtonTextSecondary}>Avbryt</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.feedActionButton, styles.feedActionButtonPrimary, mobile && mobileUI.primary]}
                disabled={isBusy}
                accessibilityRole="button"
                onPress={async () => {
                  const ok = await handleRideWrite(() => onCreate({
                    requestId: newRideId.current,
                    stableId,
                    horseId,
                    date: draft.date.trim(),
                    time: draft.time.trim() || undefined,
                    rideTypeId: draft.rideTypeId || undefined,
                    note: draft.note.trim() || undefined,
                  }));
                  if (ok) {
                    setCreating(false);
                    setDraft({ date: '', time: '', rideTypeId: '', note: '' });
                  }
                }}
                activeOpacity={0.85}
              >
                <Text style={[styles.feedActionButtonText, mobile && mobileUI.primaryLabel]}>{rideSaving && !rideSaving.id ? 'Sparar ridpass…' : 'Lägg till'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <TouchableOpacity
            style={[styles.feedActionButton, styles.feedActionButtonSecondary]}
            disabled={isBusy}
            onPress={() => { newRideId.current = generateId(); setRideError(null); setCreating(true); }}
            activeOpacity={0.85}
          >
            <Ionicons name="add" size={14} color={palette.primaryText} />
            <Text style={styles.feedActionButtonTextSecondary}>Planera ridpass</Text>
          </TouchableOpacity>
        )
      ) : null}
    </View>
  );
}

const careEventTypeLabels: Record<CareEventType, string> = {
  farrier: 'Hovslagare',
  vet: 'Veterinär',
  vaccination: 'Vaccination',
  dental: 'Tandvård',
  treatment: 'Behandling',
  other: 'Annat',
};

const careEventTypeOrder: CareEventType[] = [
  'farrier',
  'vet',
  'vaccination',
  'dental',
  'treatment',
  'other',
];

type CareEventsEditorProps = {
  focusEventId?: string;
  scopeKey: string;
  stableId: string;
  horseId: string;
  horseName: string;
  events: CareEvent[];
  contacts: ExternalContact[];
  canEdit: boolean;
  onCreate: (input: import('@/context/AppDataContext').CreateCareEventInput) => Promise<ActionResult<unknown>>;
  onComplete: (input: import('@/context/AppDataContext').CompleteCareEventInput) => Promise<ActionResult<unknown>>;
  onCancel: (id: string) => Promise<ActionResult<unknown>>;
  onDelete: (id: string) => Promise<ActionResult>;
};

function CareEventsEditor({
  focusEventId,
  scopeKey,
  stableId,
  horseId,
  horseName,
  events,
  contacts,
  canEdit,
  onCreate,
  onComplete,
  onCancel,
  onDelete,
}: CareEventsEditorProps) {
  const { styles, palette } = useSoftScreen(baseStyles);
  const [creating, setCreating] = React.useState(false);
  const newEventId = React.useRef<string | undefined>(undefined);
  const writePending = React.useRef(false);
  const [saving, setSaving] = React.useState<{ id?: string; deleting: boolean } | null>(null);
  const [saveError, setSaveError] = React.useState<{ id?: string; reason: string } | null>(null);
  const handleWrite = async (operation: () => Promise<ActionResult<unknown>>, id?: string, deleting = false) => {
    if (writePending.current) return false;
    writePending.current = true;
    setSaving({ id, deleting });
    setSaveError(null);
    try {
      const result = await operation();
      if (!result.success) setSaveError({ id, reason: result.reason });
      return result.success;
    } catch (error) {
      console.warn('[care event form] Kunde inte spara vårdhändelse', error);
      setSaveError({ id, reason: 'Vårdhändelsen kunde inte sparas. Försök igen.' });
      return false;
    } finally {
      writePending.current = false;
      setSaving(null);
    }
  };
  const [completingId, setCompletingId] = React.useState<string | null>(null);
  const mobile = !useIsDesktopWeb();
  const today = stockholmScheduleNow().slice(0, 10);
  const [performedDate, setPerformedDate] = React.useState('');
  const [completeNote, setCompleteNote] = React.useState('');
  const [draft, setDraft] = React.useState<{
    type: CareEventType;
    title: string;
    date: string;
    time: string;
    contactId: string;
    note: string;
  }>(() => ({ type: 'farrier', title: '', date: '', time: '', contactId: '', note: '' }));
  const focused = events.find((event) => event.id === focusEventId);
  const upcoming = events
    .filter((event) => event !== focused && event.status === 'planned')
    .sort((a, b) => `${a.date} ${a.time ?? ''}`.localeCompare(`${b.date} ${b.time ?? ''}`));
  const history = events
    .filter((event) => event !== focused && event.status !== 'planned')
    .sort((a, b) =>
      b.date.localeCompare(a.date) || (b.completedAt ?? '').localeCompare(a.completedAt ?? ''),
    );
  const renderEvent = (event: CareEvent) => {
    const contact = contacts.find((entry) => entry.id === event.contactId);
    const isCompleting = completingId === event.id;
    return (
      <View key={event.id} style={[styles.plannedRideCard, mobile && styles.mobileEvent]}>
        <View style={styles.plannedRideHeader}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[styles.plannedRideTitle, mobile && { fontSize: 16, lineHeight: 23 }]}>
              {`${mobile ? mobileDate(event.date) : event.date}${event.time ? ` · ${event.time}` : ''} · ${careEventTypeLabels[event.type]}`}
            </Text>
            <Text style={[styles.plannedRideMeta, mobile && styles.mobileEventMeta]}>
              {[event.title, contact?.name, event.note].filter(Boolean).join(' · ')}
            </Text>
          </View>
          <View
            style={[
              styles.plannedRideStatusPill,
              event.status === 'done' && styles.plannedRideStatusDone,
            ]}
          >
            <Text style={styles.plannedRideStatusText}>
              {event.status === 'done'
                ? 'Klart'
                : event.status === 'cancelled'
                  ? 'Avbokat'
                  : 'Planerat'}
            </Text>
          </View>
        </View>
        {canEdit && event.status === 'planned' ? (
          <View style={styles.plannedRideActions}>
            {event.date > today ? (
              <Text style={[styles.plannedRideMeta, mobile && styles.mobileEventMeta]}>Kan slutföras från {mobile ? mobileDate(event.date) : event.date}.</Text>
            ) : <TouchableOpacity
              disabled={saving !== null}
              accessibilityRole="button"
              style={[styles.feedActionButton, styles.feedActionButtonPrimary]}
              onPress={() => {
                if (isCompleting) {
                  setCompletingId(null);
                  setCompleteNote('');
                } else {
                  setCompletingId(event.id);
                  setPerformedDate(event.date);
                  setCompleteNote(event.note ?? '');
                }
              }}
              activeOpacity={0.85}
            >
              <Ionicons name="checkmark" size={14} color={palette.primaryText} />
              <Text style={styles.feedActionButtonText}>Slutför vård</Text>
            </TouchableOpacity>}
            <ItemActions label={`Hantera vård ${event.date}`}>
              <TouchableOpacity
                disabled={saving !== null}
                accessibilityRole="button"
                style={[styles.feedActionButton, styles.feedActionButtonSecondary]}
                onPress={() => handleWrite(() => onCancel(event.id), event.id)}
                activeOpacity={0.85}
              >
                <Text style={styles.feedActionButtonTextSecondary}>Avboka</Text>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={saving !== null}
                accessibilityRole="button"
                style={[styles.feedActionButton, styles.feedActionButtonDanger, mobile && styles.mealTool]}
                onPress={() => handleWrite(() => onDelete(event.id), event.id, true)}
                activeOpacity={0.85}
              >
                <Ionicons name="trash-outline" size={14} color={palette.error} />
                <Text style={[styles.feedActionButtonText, { color: palette.error }]}>Ta bort</Text>
              </TouchableOpacity>
            </ItemActions>
          </View>
        ) : null}
        <CareReminder event={event} horseId={horseId} horseName={horseName} />
        {saving?.id === event.id ? (
          <Text>{saving.deleting ? 'Tar bort vårdhändelse…' : 'Sparar vårdhändelse…'}</Text>
        ) : null}
        {saveError?.id === event.id ? (
          <Text accessibilityRole="alert" style={{ color: palette.error, fontSize: 14 }}>{saveError.reason}</Text>
        ) : null}
        {isCompleting ? (
          <View style={styles.feedFormBlock}>
            <Text style={styles.feedFormLabel}>Utförandedatum</Text>
            <DateTimeField
              mode="date"
              label="Utförandedatum"
              scopeKey={scopeKey}
              editable={saving === null}
              value={performedDate}
              onChangeText={setPerformedDate}
              placeholder="ÅÅÅÅ-MM-DD"
              placeholderTextColor={palette.secondaryText}
              style={styles.feedFormInput}
            />
            <Text style={styles.feedFormLabel}>Slutkommentar</Text>
            <TextInput
              editable={saving === null}
              value={completeNote}
              onChangeText={setCompleteNote}
              placeholder="Notering, t.ex. nya skor, dosering, datum för uppföljning"
              placeholderTextColor={palette.secondaryText}
              style={styles.feedFormInput}
            />
            <View style={styles.feedFormActions}>
              <TouchableOpacity
                disabled={saving !== null}
                accessibilityRole="button"
                style={[styles.feedActionButton, styles.feedActionButtonSecondary]}
                onPress={() => {
                  setCompletingId(null);
                  setCompleteNote('');
                }}
                activeOpacity={0.85}
              >
                <Text style={styles.feedActionButtonTextSecondary}>Avbryt</Text>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={saving !== null}
                accessibilityRole="button"
                style={[styles.feedActionButton, styles.feedActionButtonPrimary]}
                onPress={async () => {
                  if (await handleWrite(() => onComplete({
                    id: event.id,
                    performedDate,
                    note: completeNote.trim() || undefined,
                  }), event.id)) {
                    setCompletingId(null);
                    setCompleteNote('');
                  }
                }}
                activeOpacity={0.85}
              >
                <Text style={styles.feedActionButtonText}>Spara vårdlogg</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <View style={{ gap: mobile ? 12 : 10 }}>
      {focused || upcoming.length || history.length ? (
        <>
          {focused ? (
            <View style={{ gap: mobile ? 12 : 10 }}>
              <Text style={styles.feedHistoryTitle}>Vald vårdhändelse</Text>
              {renderEvent(focused)}
            </View>
          ) : null}
          {upcoming.length ? (
            <View style={{ gap: mobile ? 12 : 10 }}>
              <Text style={styles.feedHistoryTitle}>Kommande vård</Text>
              {upcoming.map(renderEvent)}
            </View>
          ) : null}
          {history.length ? (
            <View style={{ gap: mobile ? 12 : 10 }}>
              <Text style={styles.feedHistoryTitle}>Vårdhistorik</Text>
              {history.map(renderEvent)}
            </View>
          ) : null}
        </>
      ) : (
        <Text style={styles.emptyText}>Ingen vårdhistorik ännu.</Text>
      )}

      {canEdit ? (
        creating ? (
          <View style={[styles.feedFormBlock, mobile && styles.mobileForm]}>
            <Text style={mobile ? styles.mobileFormTitle : styles.feedFormLabel}>Ny vårdhändelse</Text>
            <View style={styles.rideTypeRow}>
              {careEventTypeOrder.map((type) => {
                const active = draft.type === type;
                return (
                  <TouchableOpacity
                    disabled={saving !== null}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    key={type}
                    onPress={() => setDraft((prev) => ({ ...prev, type }))}
                    style={[
                      styles.feedActionButton,
                      active ? styles.feedActionButtonPrimary : styles.feedActionButtonSecondary,
                      mobile && (active ? styles.mobileFormChoiceActive : styles.mobileFormChoice),
                    ]}
                    activeOpacity={0.85}
                  >
                    <Text
                      style={
                        active ? styles.feedActionButtonText : styles.feedActionButtonTextSecondary
                      }
                    >
                      {careEventTypeLabels[type]}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            {mobile && <Text style={styles.mobileFieldLabel}>Titel</Text>}
            <TextInput
              accessibilityLabel="Titel"
              editable={saving === null}
              value={draft.title}
              onChangeText={(text) => setDraft((prev) => ({ ...prev, title: text }))}
              placeholder="Titel, t.ex. Skoning"
              placeholderTextColor={palette.secondaryText}
              style={styles.feedFormInput}
            />
            {mobile && <Text style={styles.mobileFieldLabel}>Datum</Text>}
            <DateTimeField
              mode="date"
              label="Vårdhändelse: datum"
              scopeKey={scopeKey}
              editable={saving === null}
              value={draft.date}
              onChangeText={(text) => setDraft((prev) => ({ ...prev, date: text }))}
              placeholder="Datum (YYYY-MM-DD)"
              placeholderTextColor={palette.secondaryText}
              style={styles.feedFormInput}
            />
            {mobile && <Text style={styles.mobileFieldLabel}>Tid (valfritt)</Text>}
            <DateTimeField
              mode="time"
              label="Vårdhändelse: tid"
              scopeKey={scopeKey}
              allowClear
              editable={saving === null}
              value={draft.time}
              onChangeText={(text) => setDraft((prev) => ({ ...prev, time: text }))}
              placeholder="Tid (HH:MM, frivillig)"
              placeholderTextColor={palette.secondaryText}
              style={styles.feedFormInput}
            />
            {mobile && contacts.length > 0 && <Text style={styles.mobileFieldLabel}>Kontakt</Text>}
            {contacts.length ? (
              <View style={styles.rideTypeRow}>
                <TouchableOpacity
                  disabled={saving !== null}
                  accessibilityRole="button"
                  accessibilityState={{ selected: !draft.contactId }}
                  onPress={() => setDraft((prev) => ({ ...prev, contactId: '' }))}
                  style={[
                    styles.feedActionButton,
                    !draft.contactId ? styles.feedActionButtonPrimary : styles.feedActionButtonSecondary,
                    mobile && (!draft.contactId ? styles.mobileFormChoiceActive : styles.mobileFormChoice),
                  ]}
                  activeOpacity={0.85}
                >
                  <Text
                    style={
                      !draft.contactId
                        ? styles.feedActionButtonText
                        : styles.feedActionButtonTextSecondary
                    }
                  >
                    Ingen kontakt
                  </Text>
                </TouchableOpacity>
                {contacts.map((contact) => {
                  const active = draft.contactId === contact.id;
                  return (
                    <TouchableOpacity
                      disabled={saving !== null}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      key={contact.id}
                      onPress={() =>
                        setDraft((prev) => ({
                          ...prev,
                          contactId: active ? '' : contact.id,
                        }))
                      }
                      style={[
                        styles.feedActionButton,
                        active ? styles.feedActionButtonPrimary : styles.feedActionButtonSecondary,
                        mobile && (active ? styles.mobileFormChoiceActive : styles.mobileFormChoice),
                      ]}
                      activeOpacity={0.85}
                    >
                      <Text
                        style={
                          active ? styles.feedActionButtonText : styles.feedActionButtonTextSecondary
                        }
                      >
                        {contact.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ) : null}
            {mobile && <Text style={styles.mobileFieldLabel}>Notering (valfritt)</Text>}
            <TextInput
              accessibilityLabel="Notering (valfritt)"
              editable={saving === null}
              value={draft.note}
              onChangeText={(text) => setDraft((prev) => ({ ...prev, note: text }))}
              placeholder="Notering (frivillig)"
              placeholderTextColor={palette.secondaryText}
              style={styles.feedFormInput}
            />
            {saveError && !saveError.id ? (
              <Text accessibilityRole="alert" style={{ color: palette.error, fontSize: 14 }}>{saveError.reason}</Text>
            ) : null}
            <View style={[styles.feedFormActions, mobile && { flexWrap: 'wrap' }]}>
              <TouchableOpacity
                disabled={saving !== null}
                accessibilityRole="button"
                style={[styles.feedActionButton, styles.feedActionButtonSecondary]}
                onPress={() => {
                  setCreating(false);
                  setDraft({ type: 'farrier', title: '', date: '', time: '', contactId: '', note: '' });
                }}
                activeOpacity={0.85}
              >
                <Text style={styles.feedActionButtonTextSecondary}>Avbryt</Text>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={saving !== null}
                accessibilityRole="button"
                style={[styles.feedActionButton, styles.feedActionButtonPrimary, mobile && mobileUI.primary]}
                onPress={async () => {
                  const ok = await handleWrite(() => onCreate({
                    requestId: newEventId.current,
                    stableId,
                    horseIds: [horseId],
                    type: draft.type,
                    title: draft.title.trim(),
                    date: draft.date.trim(),
                    time: draft.time.trim() || undefined,
                    contactId: draft.contactId || undefined,
                    note: draft.note.trim() || undefined,
                  }));
                  if (ok) {
                    setCreating(false);
                    setDraft({ type: 'farrier', title: '', date: '', time: '', contactId: '', note: '' });
                  }
                }}
                activeOpacity={0.85}
              >
                <Text style={[styles.feedActionButtonText, mobile && mobileUI.primaryLabel]}>{saving && !saving.id ? 'Sparar vårdhändelse…' : 'Skapa vårdhändelse'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <TouchableOpacity
            disabled={saving !== null}
            accessibilityRole="button"
            style={[styles.feedActionButton, styles.feedActionButtonSecondary]}
            onPress={() => { newEventId.current = generateId(); setSaveError(null); setCreating(true); }}
            activeOpacity={0.85}
          >
            <Ionicons name="add" size={14} color={palette.primaryText} />
            <Text style={styles.feedActionButtonTextSecondary}>Lägg till vårdhändelse</Text>
          </TouchableOpacity>
        )
      ) : null}
    </View>
  );
}

const baseStyles = StyleSheet.create({
  mobileEvent: { backgroundColor: '#F6F8FB', padding: 14, gap: 12, borderRadius: 16 },
  mobileEventMeta: { fontSize: 14, lineHeight: 20 },
  overviewGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  overviewTile: { flexBasis: '45%', flexGrow: 1, backgroundColor: palette.surface, borderRadius: 18, padding: 12, gap: 8, minHeight: 76, flexDirection: 'row', alignItems: 'center' },
  overviewIcon: { width: 24, height: 24, borderRadius: 12, backgroundColor: '#E9F4FF', alignItems: 'center', justifyContent: 'center' },
  overviewValue: { fontFamily: theme.fonts.medium, fontSize: 16, lineHeight: 22, color: palette.primaryText },
  overviewLabel: { fontFamily: theme.fonts.regular, fontSize: 12, lineHeight: 16, color: palette.secondaryText },
  mealHeader: { flexWrap: 'wrap', justifyContent: 'flex-start', columnGap: 10, rowGap: 4 },
  manageFeed: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 4 },
  manageFeedLabel: { fontFamily: theme.fonts.medium, fontSize: 13, color: palette.primary },
  checkedPill: { backgroundColor: '#E4F6EE' },
  mealOrigin: { fontSize: 13, textTransform: 'none', color: palette.secondaryText, fontFamily: theme.fonts.regular },
  mealTool: { minHeight: 44, paddingHorizontal: 6, backgroundColor: 'transparent', borderWidth: 0 },
  mealCheck: { minHeight: 44, backgroundColor: '#E8F4FF', borderWidth: 0 },
  stableName: { textAlign: 'center', fontFamily: theme.fonts.medium, fontSize: 14, color: palette.secondaryText },
  mobileContent: { paddingHorizontal: 16, gap: 12, paddingBottom: 100 },
  mobilePhoto: { width: 90, height: 90, padding: 7, alignItems: 'center', justifyContent: 'center', borderRadius: 46, overflow: 'hidden', backgroundColor: palette.surfaceTint },
  mobileImage: { width: '100%', height: '100%', borderRadius: 46 },
  mobileName: { fontSize: 20, lineHeight: 24, letterSpacing: -0.35 },
  clear: { backgroundColor: 'transparent', borderWidth: 0 },
  mobileTrack: { position: 'absolute', left: 0, right: 0, top: 5, bottom: 5, backgroundColor: '#F1F4F8', borderRadius: 20 },
  mobileChoice: { position: 'absolute', left: 2, right: 2, top: 8, bottom: 8, backgroundColor: palette.surface, borderRadius: 16 },
  mobileCheck: { minHeight: 44, backgroundColor: 'transparent', gap: 3 },
  checkSurface: { position: 'absolute', left: 0, right: 0, top: 4, bottom: 4, backgroundColor: '#F5F7FA', borderRadius: 18 },
  centerMeta: { textAlign: 'center', fontSize: 12, lineHeight: 16 },
  mobileTabs: { marginTop: 6, backgroundColor: '#ECF1F6', borderRadius: 24 },
  mobileSection: { paddingVertical: 14, paddingHorizontal: 16, gap: 12 },
  mobileSectionIcon: { width: 28, height: 28, borderRadius: 14 },
  mobileActions: { flexDirection: 'column', flexWrap: 'nowrap', gap: 0, borderRadius: 18, overflow: 'hidden', paddingHorizontal: 14, backgroundColor: palette.surface },
  mobileAction: { paddingHorizontal: 2, minHeight: 52, borderRadius: 0, borderBottomWidth: 0, justifyContent: 'flex-start', gap: 12 },
  profilePanel: { gap: 18 },
  hiddenPanel: { display: 'none' },
  profileTabs: { flexDirection: 'row', borderRadius: 0, borderBottomWidth: 1, borderBottomColor: palette.border },
  profileTab: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  profileTabText: { fontFamily: theme.fonts.regular, fontSize: 13, color: palette.secondaryText },
  profileTabTextActive: { fontFamily: theme.fonts.medium, color: palette.primaryText },
  overviewActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  outlineAction: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 48, paddingHorizontal: 16, borderWidth: 0, borderColor: palette.border, borderRadius: 14, backgroundColor: palette.surface },
  background: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  pageHeader: {
    marginBottom: 0,
  },
  pageHeaderDesktop: {
    maxWidth: 1100,
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: 36,
    marginBottom: 0,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: { paddingHorizontal: 16, paddingTop: 0, paddingBottom: 24, gap: 10 },
  scrollContentDesktop: {
    maxWidth: 1100,
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: 32,
    paddingTop: 0,
    paddingBottom: 40,
  },
  heroCard: { paddingHorizontal: 12, paddingVertical: 0, gap: 6, elevation: 0, shadowOpacity: 0, backgroundColor: 'transparent' },
  heroTop: { alignItems: 'center', gap: 8 },
  heroIcon: {
    width: 88,
    height: 88,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.surfaceTint,
  },
  heroText: { alignItems: 'center', gap: 4 },
  heroTitle: { fontFamily: theme.fonts.medium, fontSize: 24, letterSpacing: -0.65, lineHeight: 29, color: palette.primaryText },
  heroMeta: {
    fontSize: 12,
    fontFamily: theme.fonts.regular,
    lineHeight: 18,
    color: palette.secondaryText,
  },
  heroNote: { fontSize: 14, fontFamily: theme.fonts.regular, lineHeight: 20, color: palette.primaryText, textAlign: 'center' },
  sectionGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
  },
  sectionCard: {
    padding: 16,
    gap: 12,
    elevation: 0,
    shadowOpacity: 0,
    borderRadius: 22,
    backgroundColor: palette.surface,
  },
  sectionCardInGrid: {
    flexGrow: 1,
    flexBasis: 280,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  sectionIcon: {
    width: 34,
    height: 34,
    backgroundColor: '#E5F3FF',
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitle: {
    fontSize: 18,
    fontFamily: theme.fonts.medium,
    fontWeight: '500',
    color: palette.primaryText,
  },
  sectionBody: {
    gap: 9,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 3,
  },
  infoLabel: {
    fontSize: 13,
    fontFamily: theme.fonts.medium,
    fontWeight: '500',
    color: palette.secondaryText,
    textTransform: 'capitalize',
  },
  infoValue: {
    flex: 1,
    fontSize: 14,
    fontFamily: theme.fonts.regular,
    color: palette.primaryText,
    textAlign: 'right',
  },
  rideList: {
    gap: 10,
  },
  rideRow: {
    flexDirection: 'row',
    gap: 10,
  },
  rideDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginTop: 6,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
  },
  rideBody: {
    flex: 1,
    minWidth: 0,
  },
  rideTitle: {
    fontSize: 14,
    fontFamily: theme.fonts.medium,
    fontWeight: '500',
    color: palette.primaryText,
  },
  rideMeta: {
    marginTop: 2,
    fontSize: 13,
    fontFamily: theme.fonts.regular,
    lineHeight: 18,
    color: palette.secondaryText,
  },
  emptyText: {
    fontSize: 14,
    fontFamily: theme.fonts.regular,
    lineHeight: 20,
    color: palette.secondaryText,
  },
  centerEmpty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  emptyCard: {
    width: '100%',
    maxWidth: 420,
    alignItems: 'center',
    padding: 16,
    gap: 16,
    borderRadius: 16,
  },
  emptyTitle: {
    fontSize: 17,
    fontFamily: theme.fonts.regular,
    fontWeight: '400',
    color: palette.primaryText,
    textAlign: 'center',
  },
  primaryButton: {
    minHeight: 48,
    paddingHorizontal: 18,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.surface,
    borderWidth: 0,
    borderColor: palette.border,
  },
  primaryButtonText: {
    fontSize: 13,
    fontFamily: theme.fonts.medium,
    fontWeight: '500',
    color: palette.primaryText,
  },
  feedList: {
    gap: 14,
  },
  feedSlotBlock: {
    gap: 8,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: palette.border,
  },
  feedSlotHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  feedSlotTitle: {
    fontSize: 15,
    fontFamily: theme.fonts.medium,
    fontWeight: '500',
    color: palette.primaryText,
  },
  feedSlotPillSuccess: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.full,
    backgroundColor: palette.surfaceTint,
  },
  feedSlotPillText: {
    fontSize: 11,
    fontFamily: theme.fonts.medium,
    fontWeight: '500',
    color: palette.primary,
  },
  feedSlotBody: {
    gap: 4,
  },
  feedSlotLabel: {
    fontSize: 14,
    fontFamily: theme.fonts.medium,
    fontWeight: '500',
    color: palette.primaryText,
  },
  feedSlotMeta: {
    fontSize: 13,
    fontFamily: theme.fonts.regular,
    lineHeight: 18,
    color: palette.secondaryText,
  },
  feedSlotKind: {
    fontSize: 11,
    fontFamily: theme.fonts.medium,
    fontWeight: '500',
    color: palette.primary,
    textTransform: 'uppercase',
  },
  feedSlotEmpty: {
    fontSize: 13,
    fontFamily: theme.fonts.regular,
    lineHeight: 18,
    color: palette.secondaryText,
  },
  feedSlotActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  feedActionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.full,
  },
  feedActionButtonPrimary: {
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
  },
  feedActionButtonSecondary: {
    backgroundColor: palette.surfaceTint,
  },
  feedActionButtonMuted: {
    backgroundColor: palette.surfaceTint,
  },
  feedActionButtonDanger: {
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.error,
  },
  feedActionButtonText: {
    fontSize: 12,
    fontFamily: theme.fonts.medium,
    fontWeight: '500',
    color: palette.primaryText,
  },
  feedActionButtonTextSecondary: {
    fontSize: 12,
    fontFamily: theme.fonts.medium,
    fontWeight: '500',
    color: palette.primaryText,
  },
  feedActionButtonTextMuted: {
    fontSize: 12,
    fontFamily: theme.fonts.medium,
    fontWeight: '500',
    color: palette.secondaryText,
  },
  feedFormBlock: {
    marginTop: 8,
    padding: 12,
    gap: 8,
    borderRadius: radius.md,
    backgroundColor: palette.surfaceTint,
  },
  mobileForm: { padding: 16, gap: 12, borderRadius: 20 },
  mobileFormTitle: { fontSize: 17, fontFamily: theme.fonts.medium, color: palette.primaryText },
  mobileFieldLabel: { fontSize: 13, fontFamily: theme.fonts.medium, color: palette.secondaryText, marginBottom: -6 },
  mobileFormChoice: { backgroundColor: palette.surface },
  mobileFormChoiceActive: { backgroundColor: '#E4F2FF', borderWidth: 1, borderColor: palette.accent },
  feedFormLabel: {
    fontSize: 12,
    fontFamily: theme.fonts.medium,
    fontWeight: '500',
    color: palette.secondaryText,
    textTransform: 'uppercase',
  },
  feedFormInput: {
    minHeight: 48,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radius.md,
    backgroundColor: palette.surface,
    color: palette.primaryText,
    fontSize: 16,
  },
  feedFormActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  feedHistoryBlock: {
    marginTop: 14,
    gap: 6,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: palette.border,
  },
  feedHistoryTitle: {
    fontSize: 12,
    fontFamily: theme.fonts.medium,
    fontWeight: '500',
    color: palette.secondaryText,
    textTransform: 'uppercase',
  },
  feedHistoryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  feedHistoryLabel: {
    fontSize: 13,
    fontFamily: theme.fonts.regular,
    color: palette.primaryText,
  },
  feedHistoryValue: {
    fontSize: 13,
    fontFamily: theme.fonts.regular,
    color: palette.secondaryText,
    flexShrink: 1,
    textAlign: 'right',
  },
  statusChecks: { flexDirection: 'row', gap: 6, paddingTop: 8 },
  statusCheck: { flex: 1, minHeight: 48, borderRadius: 14, gap: 4, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: '#F5F7FA' },
  statusEditorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  statusEditorLabel: {
    fontSize: 13,
    fontFamily: theme.fonts.medium,
    fontWeight: '500',
    color: palette.primaryText,
  },
  statusEditorButtons: { flexDirection: 'row', paddingHorizontal: 1, borderRadius: 22, backgroundColor: '#F1F4F8' },
  statusEditorButton: { justifyContent: 'center', alignItems: 'center', minWidth: 64, minHeight: 44, borderRadius: 22, borderWidth: 3, borderColor: '#F1F4F8' },
  statusEditorButtonActive: { backgroundColor: palette.surface },
  statusEditorDone: { backgroundColor: '#EBF8F1' },
  statusEditorDoneText: { color: palette.success },
  statusEditorButtonDisabled: {
    opacity: 0.85,
  },
  statusEditorButtonText: {
    fontSize: 12,
    fontFamily: theme.fonts.medium,
    fontWeight: '500',
    color: palette.primaryText,
  },
  statusEditorButtonTextActive: { color: palette.primary },
  rideHistoryBlock: {
    marginTop: 14,
    gap: 8,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: palette.border,
  },
  plannedRideCard: {
    padding: 12,
    borderRadius: radius.md,
    backgroundColor: palette.surfaceTint,
    gap: 8,
  },
  plannedRideHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  plannedRideTitle: {
    fontSize: 14,
    fontFamily: theme.fonts.medium,
    fontWeight: '500',
    color: palette.primaryText,
  },
  plannedRideMeta: {
    fontSize: 13,
    fontFamily: theme.fonts.regular,
    color: palette.secondaryText,
  },
  plannedRideStatusPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.full,
    backgroundColor: palette.surface,
  },
  plannedRideStatusDone: {
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
  },
  plannedRideStatusText: {
    fontSize: 11,
    fontFamily: theme.fonts.medium,
    fontWeight: '500',
    color: palette.primaryText,
  },
  plannedRideActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  rideTypeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
});
