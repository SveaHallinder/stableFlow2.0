import React from 'react';
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { Card, HeaderIconButton } from '@/components/Primitives';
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
import { color, radius } from '@/design/tokens';
import { getResponsibleUsersForHorse, getHorseResponsibility } from '@/lib/horseAccess';
import { toISODate } from '@/lib/schedule';
import { generateId } from '@/lib/ids';
import { getHorseAge } from '@/lib/horseAge';
import { confirmAction } from '@/lib/confirm';
import { feedSlotLabels } from '@/lib/today';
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
  const router = useRouter();
  const isDesktopWeb = useIsDesktopWeb();
  const { state, derived, actions } = useAppData();
  const { user: authUser } = useAuth();
  const toast = useToast();
  const { id: rawId, from: rawFrom } = useLocalSearchParams<{ id?: string; from?: string }>();
  const horseId = Array.isArray(rawId) ? rawId[0] : rawId;
  const openedFrom = Array.isArray(rawFrom) ? rawFrom[0] : rawFrom;
  const horse = horseId ? state.horses.find((item) => item.id === horseId) : undefined;
  const horseAge = horse ? getHorseAge(horse) : undefined;
  const [section, setSection] = React.useState<'overview' | 'feed' | 'riding' | 'care'>('overview');
  const sectionBlurredRef = React.useRef(false);
  // Tab stacks keep this screen mounted; reopen from the horse list should land on overview.
  useFocusEffect(
    React.useCallback(() => {
      if (sectionBlurredRef.current) {
        setSection('overview');
        sectionBlurredRef.current = false;
      }
      return () => {
        sectionBlurredRef.current = true;
      };
    }, [horseId]),
  );
  const sectionProps = (id: typeof section) => ({
    testID: `horse-section-${id}`,
    style: section === id ? styles.profilePanel : styles.hiddenPanel,
    accessibilityElementsHidden: section !== id,
    importantForAccessibility: section === id ? 'auto' as const : 'no-hide-descendants' as const,
  });
  const todayIso = toISODate(new Date());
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
        .filter((log) => log.stableId === stableId && log.horseId === horse.id)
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
        .sort((a, b) => (b.checkedAt ?? '').localeCompare(a.checkedAt ?? ''))
        .slice(0, 6)
    : [];
  const isOwner = Boolean(horse) && horse?.ownerUserId === state.currentUserId;
  const canEditDefaults = derived.permissions.canManageHorses;
  const canEditOverrides = canEditDefaults || isOwner;
  const canCheckFeed = derived.permissions.canUpdateHorseStatus || isOwner;

  const handleBack = React.useCallback(() => {
    // Cross-tab opens (Schema → horse) do not share the Idag stack history.
    if (openedFrom === 'calendar') {
      router.replace('/calendar');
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
      <LinearGradient colors={theme.gradients.background} style={styles.background}>
        <SafeAreaView style={styles.safeArea}>
          <ScreenHeader
            title="Hästar"
            showSearch={false}
            left={
              <HeaderIconButton accessibilityLabel="Tillbaka" onPress={handleBack}>
                <Ionicons name="arrow-back" size={18} color={palette.primaryText} />
              </HeaderIconButton>
            }
          />
          <View style={styles.centerEmpty}>
            <Card style={styles.emptyCard}>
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

  return (
    <LinearGradient colors={theme.gradients.background} style={styles.background}>
      <SafeAreaView style={styles.safeArea}>
        <ScreenHeader
          style={[styles.pageHeader, isDesktopWeb && styles.pageHeaderDesktop]}
          title={horse.name}
          subtitle={stable?.name}
          showSearch={false}
          left={
            <HeaderIconButton accessibilityLabel="Tillbaka" onPress={handleBack}>
              <Ionicons name="arrow-back" size={18} color={palette.primaryText} />
            </HeaderIconButton>
          }
          primaryAction={
            <HeaderIconButton accessibilityLabel="Öppna hästlistan" onPress={() => router.replace('/stable-horses')}>
              <Ionicons name="list-outline" size={18} color={palette.primaryText} />
            </HeaderIconButton>
          }
        />
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[
            styles.scrollContent,
            isDesktopWeb && styles.scrollContentDesktop,
          ]}
          showsVerticalScrollIndicator={false}
        >
          <DataSyncStatus />
          <Card style={styles.heroCard}>
            <View style={styles.heroTop}>
              <View style={styles.heroIcon}>
                <HorseIcon />
              </View>
              <View style={styles.heroText}>
                <Text style={styles.heroTitle}>{horse.name}</Text>
                <Text style={styles.heroMeta}>
                  {[horse.boxNumber ? `Box ${horse.boxNumber}` : null, paddockLabel,
                    horse.birthYear !== undefined ? `Född ${horse.birthYear}` : null,
                    horseAge !== undefined ? `${horseAge} år` : null]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </View>
            </View>
            {horse.note ? <Text style={styles.heroNote}>{horse.note}</Text> : null}
          </Card>

          <View accessibilityRole="tablist" style={styles.profileTabs}>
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
                onPress={() => setSection(tab.id)}
                style={[styles.profileTab, section === tab.id && styles.profileTabActive]}
              >
                <Text style={[styles.profileTabText, section === tab.id && styles.profileTabTextActive]}>{tab.label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <View {...sectionProps('overview')}>
            <SectionCard title="Dagens status" icon="checkmark-circle-outline">
              {horse ? (
                <DailyStatusEditor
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
            <View style={styles.overviewActions}>
              <TouchableOpacity accessibilityRole="button" onPress={() => router.push('/paddocks')} style={styles.outlineAction}>
                <Ionicons name="map-outline" size={16} color={palette.primaryText} />
                <Text style={styles.primaryButtonText}>Hagar</Text>
              </TouchableOpacity>
              {canEditDefaults ? (
                <TouchableOpacity accessibilityRole="button" onPress={() => router.push('/stables?section=horses')} style={styles.outlineAction}>
                  <Ionicons name="create-outline" size={16} color={palette.primaryText} />
                  <Text style={styles.primaryButtonText}>Hantera hästar</Text>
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
                      checked: true,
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
                        {`${check.date} · ${feedSlotLabels[check.slot]}`}
                      </Text>
                      <Text style={styles.feedHistoryValue}>
                        {check.checkedAt ? 'Klart' : 'Ej klart'}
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
  return (
    <Card style={[styles.sectionCard, inGrid ? styles.sectionCardInGrid : null]}>
      <View style={styles.sectionHeader}>
        <View style={styles.sectionIcon}>
          <Ionicons name={icon} size={16} color={palette.primary} />
        </View>
        <Text style={styles.sectionTitle}>{title}</Text>
      </View>
      <View style={styles.sectionBody}>{children}</View>
    </Card>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

type DailyStatusEditorProps = {
  status?: HorseDayStatus;
  canEdit: boolean;
  onUpdate: (updates: Partial<Pick<HorseDayStatus, 'dayStatus' | 'nightStatus' | 'checked' | 'water' | 'hay'>>) => Promise<boolean>;
};

function DailyStatusEditor({ status, canEdit, onUpdate }: DailyStatusEditorProps) {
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
      <View style={styles.statusEditorButtons}>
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
                !canEdit && styles.statusEditorButtonDisabled,
              ]}
            >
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
    <View style={styles.statusEditorRow}>
      <Text style={styles.statusEditorLabel}>{label}</Text>
      <TouchableOpacity
        disabled={!canEdit || saving}
        onPress={() => update({ [field]: !value })}
        accessibilityRole="checkbox"
        accessibilityLabel={label}
        accessibilityState={{ checked: Boolean(value), disabled: !canEdit || saving }}
        aria-checked={Boolean(value)}
        activeOpacity={0.85}
        style={[
          styles.statusEditorButton,
          value && styles.statusEditorButtonActive,
          !canEdit && styles.statusEditorButtonDisabled,
        ]}
      >
        <Ionicons
          name={value ? 'checkmark-circle-outline' : 'ellipse-outline'}
          size={14}
          color={palette.primaryText}
        />
        <Text
          style={[
            styles.statusEditorButtonText,
            value && styles.statusEditorButtonTextActive,
          ]}
        >
          {value ? 'Klart' : 'Markera'}
        </Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <View style={{ gap: 8 }}>
      {renderInOutToggle('Dag', status?.dayStatus, 'dayStatus')}
      {renderInOutToggle('Natt', status?.nightStatus, 'nightStatus')}
      {renderToggle('Hö', status?.hay, 'hay')}
      {renderToggle('Vatten', status?.water, 'water')}
      {renderToggle('Kollad', status?.checked, 'checked')}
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

        return (
          <View key={slot} style={styles.feedSlotBlock}>
            <View style={styles.feedSlotHeader}>
              <Text style={styles.feedSlotTitle}>{feedSlotLabels[slot]}</Text>
              {check?.checkedAt ? (
                <View style={styles.feedSlotPillSuccess}>
                  <Text style={styles.feedSlotPillText}>Klart idag</Text>
                </View>
              ) : null}
            </View>
            {active ? (
              <View style={styles.feedSlotBody}>
                <Text style={styles.feedSlotLabel}>{active.label}</Text>
                {active.amount ? <Text style={styles.feedSlotMeta}>{active.amount}</Text> : null}
                {active.note ? <Text style={styles.feedSlotMeta}>{active.note}</Text> : null}
                <Text style={styles.feedSlotKind}>
                  {override ? 'Egen plan för hästen' : 'Stallets standardplan'}
                </Text>
              </View>
            ) : (
              <Text style={styles.feedSlotEmpty}>Ingen foderplan satt för {feedSlotLabels[slot].toLowerCase()}.</Text>
            )}

            <View style={styles.feedSlotActions}>
              {canCheck ? (
                <TouchableOpacity
                  style={[
                    styles.feedActionButton,
                    check?.checkedAt ? styles.feedActionButtonMuted : styles.feedActionButtonPrimary,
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
                  style={[styles.feedActionButton, styles.feedActionButtonSecondary]}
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
              {canEditOverrides ? (
                <TouchableOpacity
                  style={[styles.feedActionButton, styles.feedActionButtonSecondary]}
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
              {canEditDefaults ? (
                <TouchableOpacity
                  style={[styles.feedActionButton, styles.feedActionButtonSecondary]}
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
              {canEditDefaults && fallback ? (
                <TouchableOpacity
                  style={[styles.feedActionButton, styles.feedActionButtonDanger]}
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
              {canEditOverrides && override ? (
                <TouchableOpacity
                  style={[styles.feedActionButton, styles.feedActionButtonDanger]}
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

            {canEditDefaults && fallback ? (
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
                    disabled={savingSlot !== null}
                    accessibilityRole="button"
                    onPress={async () => {
                      if (await handleCheck(slot, deviationText.trim() || undefined)) {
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
    <View style={{ gap: 10 }}>
      {sortedRides.length ? (
        sortedRides.map((ride) => {
          const rideType = rideTypes.find((item) => item.id === ride.rideTypeId);
          const isCompleting = completing?.id === ride.id;
          const savedLog = logs.find((log) => log.id === (ride.completedRideLogId ?? ride.id));
          return (
            <View key={ride.id} style={styles.plannedRideCard}>
              <View style={styles.plannedRideHeader}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.plannedRideTitle}>
                    {`${ride.date}${ride.time ? ` · ${ride.time}` : ''}`}
                  </Text>
                  <Text style={styles.plannedRideMeta}>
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
                  {canComplete ? <TouchableOpacity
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
                  <TouchableOpacity
                    style={[styles.feedActionButton, styles.feedActionButtonSecondary]}
                    disabled={isBusy}
                    onPress={() => handleRideWrite(() => onUpdate({ id: ride.id, updates: { status: 'cancelled' } }), ride.id)}
                    activeOpacity={0.85}
                  >
                    <Text style={styles.feedActionButtonTextSecondary}>Avboka</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.feedActionButton, styles.feedActionButtonDanger]}
                    disabled={isBusy}
                    onPress={() => handleRideWrite(() => onDelete(ride.id), ride.id, true)}
                    activeOpacity={0.85}
                  >
                    <Ionicons name="trash-outline" size={14} color={palette.error} />
                    <Text style={[styles.feedActionButtonText, { color: palette.error }]}>Ta bort</Text>
                  </TouchableOpacity>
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
          <View style={styles.feedFormBlock}>
            <Text style={styles.feedFormLabel}>Nytt ridpass</Text>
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
            {rideTypes.length ? (
              <View style={styles.rideTypeRow}>
                {rideTypes.map((type) => {
                  const active = draft.rideTypeId === type.id;
                  return (
                    <TouchableOpacity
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
            <TextInput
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
            <View style={styles.feedFormActions}>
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
                style={[styles.feedActionButton, styles.feedActionButtonPrimary]}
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
                <Text style={styles.feedActionButtonText}>{rideSaving && !rideSaving.id ? 'Sparar ridpass…' : 'Lägg till'}</Text>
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
  const [completeNote, setCompleteNote] = React.useState('');
  const [draft, setDraft] = React.useState<{
    type: CareEventType;
    title: string;
    date: string;
    time: string;
    contactId: string;
    note: string;
  }>(() => ({ type: 'farrier', title: '', date: '', time: '', contactId: '', note: '' }));
  const upcoming = events
    .filter((event) => event.status === 'planned')
    .sort((a, b) => `${a.date} ${a.time ?? ''}`.localeCompare(`${b.date} ${b.time ?? ''}`));
  const history = events
    .filter((event) => event.status !== 'planned')
    .sort((a, b) =>
      (b.completedAt ?? b.date).localeCompare(a.completedAt ?? a.date),
    );
  const renderEvent = (event: CareEvent) => {
    const contact = contacts.find((entry) => entry.id === event.contactId);
    const isCompleting = completingId === event.id;
    return (
      <View key={event.id} style={styles.plannedRideCard}>
        <View style={styles.plannedRideHeader}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.plannedRideTitle}>
              {`${event.date}${event.time ? ` · ${event.time}` : ''} · ${careEventTypeLabels[event.type]}`}
            </Text>
            <Text style={styles.plannedRideMeta}>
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
            <TouchableOpacity
              disabled={saving !== null}
              accessibilityRole="button"
              style={[styles.feedActionButton, styles.feedActionButtonPrimary]}
              onPress={() => {
                if (isCompleting) {
                  setCompletingId(null);
                  setCompleteNote('');
                } else {
                  setCompletingId(event.id);
                  setCompleteNote(event.note ?? '');
                }
              }}
              activeOpacity={0.85}
            >
              <Ionicons name="checkmark" size={14} color={palette.primaryText} />
              <Text style={styles.feedActionButtonText}>Slutför vård</Text>
            </TouchableOpacity>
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
              style={[styles.feedActionButton, styles.feedActionButtonDanger]}
              onPress={() => handleWrite(() => onDelete(event.id), event.id, true)}
              activeOpacity={0.85}
            >
              <Ionicons name="trash-outline" size={14} color={palette.error} />
              <Text style={[styles.feedActionButtonText, { color: palette.error }]}>Ta bort</Text>
            </TouchableOpacity>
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
    <View style={{ gap: 10 }}>
      {upcoming.length || history.length ? (
        <>
          {upcoming.length ? (
            <View style={{ gap: 10 }}>
              <Text style={styles.feedHistoryTitle}>Kommande vård</Text>
              {upcoming.map(renderEvent)}
            </View>
          ) : null}
          {history.length ? (
            <View style={{ gap: 10 }}>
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
          <View style={styles.feedFormBlock}>
            <Text style={styles.feedFormLabel}>Ny vårdhändelse</Text>
            <View style={styles.rideTypeRow}>
              {careEventTypeOrder.map((type) => {
                const active = draft.type === type;
                return (
                  <TouchableOpacity
                    disabled={saving !== null}
                    accessibilityRole="button"
                    key={type}
                    onPress={() => setDraft((prev) => ({ ...prev, type }))}
                    style={[
                      styles.feedActionButton,
                      active ? styles.feedActionButtonPrimary : styles.feedActionButtonSecondary,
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
            <TextInput
              editable={saving === null}
              value={draft.title}
              onChangeText={(text) => setDraft((prev) => ({ ...prev, title: text }))}
              placeholder="Titel, t.ex. Skoning"
              placeholderTextColor={palette.secondaryText}
              style={styles.feedFormInput}
            />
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
            {contacts.length ? (
              <View style={styles.rideTypeRow}>
                <TouchableOpacity
                  disabled={saving !== null}
                  accessibilityRole="button"
                  onPress={() => setDraft((prev) => ({ ...prev, contactId: '' }))}
                  style={[
                    styles.feedActionButton,
                    !draft.contactId
                      ? styles.feedActionButtonPrimary
                      : styles.feedActionButtonSecondary,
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
            <TextInput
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
            <View style={styles.feedFormActions}>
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
                style={[styles.feedActionButton, styles.feedActionButtonPrimary]}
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
                <Text style={styles.feedActionButtonText}>{saving && !saving.id ? 'Sparar vårdhändelse…' : 'Skapa vårdhändelse'}</Text>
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

const styles = StyleSheet.create({
  profilePanel: { gap: 18 },
  hiddenPanel: { display: 'none' },
  profileTabs: { flexDirection: 'row', padding: 4, borderRadius: 16, backgroundColor: palette.surfaceMuted },
  profileTab: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12 },
  profileTabActive: { backgroundColor: palette.surface },
  profileTabText: { fontSize: 14, fontFamily: theme.fonts.medium, color: palette.secondaryText },
  profileTabTextActive: { fontFamily: theme.fonts.semibold, color: palette.primaryText },
  overviewActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  outlineAction: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 44, paddingHorizontal: 16, borderWidth: 1, borderColor: palette.border, borderRadius: 14, backgroundColor: palette.surface },
  background: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
    backgroundColor: color.bg,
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
  scrollContent: {
    paddingHorizontal: 21,
    paddingTop: 24,
    paddingBottom: 120,
    gap: 20,
  },
  scrollContentDesktop: {
    maxWidth: 1100,
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: 36,
    paddingTop: 0,
    paddingBottom: 40,
  },
  heroCard: {
    padding: 22,
    gap: 14,
    borderRadius: radius.xl,
    backgroundColor: palette.surface,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  heroIcon: {
    width: 52,
    height: 52,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.surfaceTint,
  },
  heroText: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  heroTitle: {
    fontSize: 25,
    fontFamily: theme.fonts.semibold,
    fontWeight: '600',
    color: palette.primaryText,
  },
  heroMeta: {
    fontSize: 12,
    fontFamily: theme.fonts.regular,
    lineHeight: 18,
    color: palette.secondaryText,
  },
  heroNote: {
    fontSize: 15,
    fontFamily: theme.fonts.regular,
    lineHeight: 22,
    color: palette.primaryText,
  },
  sectionGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
  },
  sectionCard: {
    padding: 20,
    gap: 12,
    borderRadius: radius.xl,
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
    width: 20,
    height: 20,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitle: {
    fontSize: 18,
    fontFamily: theme.fonts.semibold,
    fontWeight: '600',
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
    padding: 24,
    gap: 12,
    borderRadius: radius.xl,
  },
  emptyTitle: {
    fontSize: 17,
    fontFamily: theme.fonts.regular,
    fontWeight: '400',
    color: palette.primaryText,
    textAlign: 'center',
  },
  primaryButton: {
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.surface,
    borderWidth: 1,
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
    minHeight: 44,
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
  feedFormLabel: {
    fontSize: 12,
    fontFamily: theme.fonts.medium,
    fontWeight: '500',
    color: palette.secondaryText,
    textTransform: 'uppercase',
  },
  feedFormInput: {
    minHeight: 44,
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
  statusEditorButtons: {
    flexDirection: 'row',
    gap: 8,
  },
  statusEditorButton: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.full,
    backgroundColor: palette.surfaceTint,
  },
  statusEditorButtonActive: {
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.primaryText,
  },
  statusEditorButtonDisabled: {
    opacity: 0.5,
  },
  statusEditorButtonText: {
    fontSize: 12,
    fontFamily: theme.fonts.medium,
    fontWeight: '500',
    color: palette.primaryText,
  },
  statusEditorButtonTextActive: {
    color: palette.primaryText,
  },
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
