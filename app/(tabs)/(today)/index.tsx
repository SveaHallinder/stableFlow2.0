import { useSoftScreen } from '@/design/softUI';
import { WeatherSky } from '@/components/WeatherSky';
import { BlueFill } from '@/components/SoftControls';
import { MotionButton } from '@/components/Motion';
import { MotionModal as Modal } from '@/components/Motion';
import { confirmAction } from '@/lib/confirm';
import { generateId } from '@/lib/ids';
import React from 'react';
import {
  KeyboardAvoidingView,
  ActivityIndicator,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Pasture from '@/assets/images/pasture.svg';
import SkyIcon from '@/assets/images/figma/weather.svg';
import { LinearGradient } from 'expo-linear-gradient';
import { Feather } from '@expo/vector-icons';
import { AppIcon } from '@/components/AppIcon';
import HeartIcon from '@/assets/images/figma/heart.svg';
import SpeechBubbleIcon from '@/assets/images/figma/comment.svg';
import UserGroupsIcon from '@/assets/images/figma/group.svg';
import { theme } from '@/components/theme';
import { Card, HeaderIconButton, Button } from '@/components/Primitives';
import { Avatar } from '@/components/Avatar';
import { PrivateImage } from '@/components/PrivateImage';
import { ScreenHeader } from '@/components/ScreenHeader';
import { DataSyncStatus, useStableRefresh } from '@/components/DataSyncStatus';
import { StableSwitcher } from '@/components/StableSwitcher';
import { color, radius, space } from '@/design/tokens';
import { useAppData } from '@/context/AppDataContext';
import { useToast } from '@/components/ToastProvider';
import { roleLabels } from '@/lib/roleLabels';
import { groupAssignmentsByDay } from '@/lib/schedule';
import { stockholmScheduleNow } from '@/lib/seasonSchedule';
import { deriveFeedFocus, deriveTodayOverview, getCurrentFeedSlot } from '@/lib/today';
import { getPaddockHorses, hasUnconfirmedPaddockLinks } from '@/lib/paddockLinks';
import { formatShortDate, formatTimeAgo } from '@/lib/time';
import { useIsDesktopWeb } from '@/hooks/useIsDesktopWeb';
import { useBottomInset } from '@/hooks/useBottomInset';
import { useAssignmentActions } from '@/hooks/useAssignmentActions';
import { useWeather, type WeatherData } from '@/hooks/useWeather';

const palette = theme.colors;
const radii = theme.radii;

type QuickActionTint = 'primary' | 'accent' | 'warning';
type QuickActionIcon = 'clock' | 'users' | 'alert-triangle' | 'map';
type QuickActionId = 'my-passes' | 'open-passes' | 'events' | 'paddocks';

type QuickAction = {
  id: QuickActionId;
  label: string;
  caption: string;
  icon: QuickActionIcon;
  tint: QuickActionTint;
  disabled?: boolean;
  highlight?: boolean;
};

const tourSteps = [
  {
    title: 'Idag',
    text: 'Se viktiga aviseringar, dagens läge och snabbåtgärder för pass, lediga pass, händelser och hagar.',
  },
  {
    title: 'Schema & standardpass',
    text: 'Kolla dina rid-/stallpass och markera “kan inte” eller “klart”. Välj standarddagar för automatisk tilldelning av passen som admin skapar.',
  },
  {
    title: 'Hagar & kartor',
    text: 'Lägg till hagar med bild/karta och skriv ut listor så alla ser var hästarna går – sommar, vinter eller året runt.',
  },
];

export default function OverviewScreen() {
  const { styles, soft, palette } = useSoftScreen(baseStyles);
  const router = useRouter();
  const { state, derived, actions } = useAppData();
  const {
    assignmentHistory,
    assignments,
    alerts,
    stableAlerts,
    messages: messageItems,
    posts: postItems,
    currentUserId,
    paddocks,
    currentStableId,
    stables,
  } = state;
  const toast = useToast();
  const isDesktopWeb = useIsDesktopWeb();
  const refresh = useStableRefresh();
  const { height, width } = useWindowDimensions();
  const compact = !isDesktopWeb && height < 820;
  const bottomInset = useBottomInset();
  const { tour, alertId } = useLocalSearchParams<{ tour?: string; alertId?: string }>();
  const activeAssignments = React.useMemo(
    () => assignments.filter((assignment) => assignment.stableId === currentStableId),
    [assignments, currentStableId],
  );
  const activePaddocks = React.useMemo(
    () => paddocks.filter((paddock) => paddock.stableId === currentStableId),
    [paddocks, currentStableId],
  );
  const [messagesExpanded, setMessagesExpanded] = React.useState(false);
  const [postsExpanded, setPostsExpanded] = React.useState(false);
  const [feedExpanded, setFeedExpanded] = React.useState(false);
  const [horseStatusExpanded, setHorseStatusExpanded] = React.useState(false);
  const [eventsModalVisible, setEventsModalVisible] = React.useState(false);
  const [eventSaving, setEventSaving] = React.useState(false);
  const eventSavingRef = React.useRef(false);
  const eventIdRef = React.useRef<string | null>(null);
  const [eventSaveError, setEventSaveError] = React.useState<string | null>(null);
  const [resolvingAlertId, setResolvingAlertId] = React.useState<string | null>(null);
  const resolvingAlertRef = React.useRef(false);
  const [alertResolveError, setAlertResolveError] = React.useState<string | null>(null);
  const [eventText, setEventText] = React.useState('');
  const [eventKind, setEventKind] = React.useState<'event' | 'important' | 'urgent'>('event');
  const [tourVisible, setTourVisible] = React.useState(tour === 'intro');
  const [tourStep, setTourStep] = React.useState(0);
  const [detailAssignmentId, setDetailAssignmentId] = React.useState<string | undefined>();
  const assignmentActions = useAssignmentActions();

  React.useEffect(() => {
    if (eventsModalVisible) {
      eventIdRef.current = generateId();
      setEventSaveError(null);
      setEventText('');
      setEventKind('event');
    }
  }, [eventsModalVisible]);

  React.useEffect(() => {
    if (tour === 'intro') {
      setTourVisible(true);
    }
  }, [tour]);

  const { permissions } = derived;
  const canManageDayEvents = permissions.canManageDayEvents;
  const canClaimAssignments = permissions.canClaimAssignments;
  const canCompleteAssignments = permissions.canCompleteAssignments;
  const canResolveStableAlerts =
    permissions.canManageAssignments ||
    permissions.canManageDayEvents ||
    permissions.canManageOnboarding;
  const membership = derived.membership;
  const roleLabel =
    membership?.customRole?.trim() || roleLabels[membership?.role ?? 'guest'];
  const currentStable = stables.find((stable) => stable.id === currentStableId);
  const stableName = currentStable?.name ?? 'stallet';
  const stableLocation = currentStable?.location;
  const isOwner = permissions.canManageOnboarding;
  const onboardingComplete = derived.onboardingComplete;
  const showOnboardingEntry = isOwner && !onboardingComplete;

  const activeMessages = React.useMemo(
    () => messageItems.filter((item) => (!item.stableId || item.stableId === currentStableId) && (item.unreadCount ?? 0) > 0),
    [messageItems, currentStableId],
  );
  const activePosts = React.useMemo(
    () => postItems.filter((post) => !post.stableId || post.stableId === currentStableId),
    [postItems, currentStableId],
  );
  const recentActivities = React.useMemo(() => {
    type AssignmentHistoryEntry = (typeof assignmentHistory)[number];
    if (!assignmentHistory.length) {
      return [];
    }
    const assignmentById = new Map(assignments.map((assignment) => [assignment.id, assignment]));
    const seen = new Map<string, { activity: AssignmentHistoryEntry; count: number }>();
    const ordered: { activity: AssignmentHistoryEntry; count: number }[] = [];

    for (const activity of assignmentHistory) {
      const assignment = assignmentById.get(activity.assignmentId);
      if (!assignment || assignment.stableId !== currentStableId) {
        continue;
      }
      const existing = seen.get(activity.label);
      if (existing) {
        existing.count += 1;
        continue;
      }
      const entry = { activity, count: 1 };
      seen.set(activity.label, entry);
      ordered.push(entry);
    }

    return ordered.slice(0, 3);
  }, [assignmentHistory, assignments, currentStableId]);

  const latestEvent = alerts[0];
  const recentEvents = alerts.slice(0, 3);
  const activeStableAlerts = React.useMemo(() => {
    const severityRank = { urgent: 0, important: 1, info: 2 };
    return stableAlerts
      .filter(
        (alert) =>
          alert.stableId === currentStableId &&
          !alert.resolvedAt &&
          alert.severity !== 'info',
      )
      .sort((a, b) => {
        if (alertId && a.id !== b.id) {
          if (a.id === alertId) return -1;
          if (b.id === alertId) return 1;
        }
        const severityDiff = severityRank[a.severity] - severityRank[b.severity];
        if (severityDiff !== 0) {
          return severityDiff;
        }
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
  }, [alertId, currentStableId, stableAlerts]);

  const closeTour = React.useCallback(() => {
    setTourVisible(false);
    setTourStep(0);
    router.replace('/'); // rensa ev. query
  }, [router]);

  const nextTour = React.useCallback(() => {
    if (tourStep >= tourSteps.length - 1) {
      closeTour();
      return;
    }
    setTourStep((prev) => Math.min(tourSteps.length - 1, prev + 1));
  }, [closeTour, tourStep]);
  const todayIso = stockholmScheduleNow().slice(0, 10);
  const todayDateLabel = new Date().toLocaleDateString('sv-SE', {
    timeZone: 'Europe/Stockholm',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  const groupedDays = React.useMemo(
    () => groupAssignmentsByDay(activeAssignments),
    [activeAssignments],
  );
  const calendarPreviewGroups = React.useMemo(
    () => groupedDays.filter((day) => day.isoDate >= todayIso &&
      day.assignments.some((assignment) => assignment.status === 'open')).slice(0, 7),
    [groupedDays, todayIso],
  );
  const todayDayGroup = React.useMemo(
    () => groupedDays.find((day) => day.isoDate === todayIso),
    [groupedDays, todayIso],
  );
  const todayAgendaAssignments = React.useMemo(
    () => [...(todayDayGroup?.assignments ?? [])].sort((a, b) => a.time.localeCompare(b.time)),
    [todayDayGroup],
  );

  const myAssignedUpcoming = React.useMemo(() => {
    return activeAssignments
      .filter(
        (assignment) =>
          assignment.assigneeId === currentUserId &&
          assignment.status === 'assigned' &&
          assignment.date >= todayIso,
      )
      .sort(
        (a, b) =>
          new Date(`${a.date}T${a.time}`).getTime() - new Date(`${b.date}T${b.time}`).getTime(),
      );
  }, [activeAssignments, currentUserId, todayIso]);

  const myNextAssignment = myAssignedUpcoming[0];
  const tomorrowIso = new Date(Date.parse(todayIso) + 86_400_000).toISOString().slice(0, 10);
  const passDateLabel = (date: string) => date === todayIso ? 'Idag' : date === tomorrowIso ? 'Imorgon'
    : new Date(`${date}T12:00:00`).toLocaleDateString('sv-SE', { day: 'numeric', month: 'short' });
  const myNextAssignmentTimeLabel = React.useMemo(() => {
    if (!myNextAssignment) {
      return undefined;
    }
    const endTime = derived.getAssignmentEndTime(myNextAssignment);
    return endTime ? `${myNextAssignment.time}–${endTime}` : myNextAssignment.time;
  }, [derived, myNextAssignment]);
  const missedAssignments = React.useMemo(
    () => derived.getMissedAssignmentsForStable(currentStableId),
    [derived, currentStableId],
  );
  const missedPreview = React.useMemo(() => missedAssignments.slice(0, 5), [missedAssignments]);
  const openUpcomingCount = React.useMemo(
    () =>
      calendarPreviewGroups.reduce(
        (total, day) =>
          total +
          day.assignments.filter((assignment) => assignment.status === 'open').length,
        0,
      ),
    [calendarPreviewGroups],
  );

  const paddockSummary = React.useMemo(() => {
    const paddockCount = activePaddocks.length;
    const horseCount = new Set(activePaddocks.flatMap((paddock) =>
      getPaddockHorses(paddock, state.horses).map((horse) => horse.id),
    )).size;
    const linksUnconfirmed = state.paddockLinksReady !== true ||
      hasUnconfirmedPaddockLinks(activePaddocks, state.horses);
    return { paddockCount, horseCount, linksUnconfirmed };
  }, [activePaddocks, state.horses, state.paddockLinksReady]);
  const nextOpenDay = calendarPreviewGroups[0] ? passDateLabel(calendarPreviewGroups[0].isoDate) : undefined;
  const quickActions = React.useMemo<QuickAction[]>(() => {
    return [
      {
        id: 'my-passes',
        label: 'Mina pass',
        caption: myNextAssignment
          ? `Nästa: ${myNextAssignment.label} · ${myNextAssignmentTimeLabel ?? myNextAssignment.time}`
          : 'Inga tilldelade pass',
        icon: 'clock',
        tint: 'primary',
        highlight: myAssignedUpcoming.length > 0,
      },
      {
        id: 'open-passes',
        label: 'Lediga pass',
        caption: nextOpenDay
          ? `${openUpcomingCount} ${openUpcomingCount === 1 ? 'ledigt' : 'lediga'} pass\nNästa: ${nextOpenDay}`
          : 'Alla pass är bemannade\nÖppna schema',
        icon: 'users',
        tint: 'accent',
        highlight: openUpcomingCount > 0,
      },
      {
        id: 'events',
        label: 'Händelser',
        caption: canManageDayEvents
          ? latestEvent
            ? 'Lägg till uppdatering'
            : 'Lägg till uppdatering\nSe senaste'
          : 'Se senaste händelser',
        icon: 'alert-triangle',
        tint: 'warning',
        disabled: !canManageDayEvents,
      },
      {
        id: 'paddocks',
        label: 'Hagar',
        caption: paddockSummary.linksUnconfirmed
          ? 'Hästkopplingar ej bekräftade\nÖppna hagar'
          : paddockSummary.paddockCount
            ? `${paddockSummary.paddockCount} ${paddockSummary.paddockCount === 1 ? 'hage' : 'hagar'} · ${paddockSummary.horseCount} ${paddockSummary.horseCount === 1 ? 'häst' : 'hästar'}`
            : 'Lägg in hagar\nSkriv ut haglista',
        icon: 'map',
        tint: 'primary',
        highlight: paddockSummary.paddockCount === 0,
      },
    ];
  }, [
    canManageDayEvents,
    myNextAssignment,
    myNextAssignmentTimeLabel,
    myAssignedUpcoming.length,
    nextOpenDay,
    openUpcomingCount,
    latestEvent,
    paddockSummary,
  ]);

  const startHereSubtitle = isOwner
    ? 'Skapa stall, fyll i resurser, lägg till häst och första pass för att komma igång.'
    : `Du är ${roleLabel} i ${stableName}. Här är snabbaste vägen in.`;
  const isEventValid = eventText.trim().length >= 3;

  const todaySummary = React.useMemo(() => {
    const assignmentsForDay = todayDayGroup?.assignments ?? [];
    const total = assignmentsForDay.length;
    const completed = assignmentsForDay.filter((assignment) => assignment.status === 'completed').length;
    const open = assignmentsForDay.filter((assignment) => assignment.status === 'open').length;
    const mine = assignmentsForDay.filter(
      (assignment) =>
        assignment.assigneeId === currentUserId &&
        (assignment.status === 'assigned' || assignment.status === 'completed'),
    ).length;

    return { total, completed, open, mine };
  }, [todayDayGroup, currentUserId]);

  const summaryStats = React.useMemo(
    () => [
      {
        id: 'completed',
        label: 'Klara idag',
        value: todaySummary.total ? `${todaySummary.completed} / ${todaySummary.total}` : '—',
        meta: todaySummary.total ? 'Markerade som klara' : 'Inga pass idag',
      },
      {
        id: 'open',
        label: 'Saknar ansvarig',
        value: `${todaySummary.open}`,
        meta: todaySummary.open ? 'Behöver täckas' : 'Alla pass täckta',
      },
      {
        id: 'mine',
        label: 'På dig idag',
        value: `${todaySummary.mine}`,
        meta: todaySummary.mine ? 'Dina pass idag' : 'Inget på dig idag',
      },
    ],
    [todaySummary],
  );
  const hasTodayAssignments = todaySummary.total > 0;
  const todayOverview = React.useMemo(
    () =>
      deriveTodayOverview({
        state,
        currentUserId,
        currentStableId,
        todayIso,
        membership,
        permissions,
      }),
    [state, currentUserId, currentStableId, todayIso, membership, permissions],
  );
  const currentFeedSlot = getCurrentFeedSlot(new Date());
  const feedFocusHorseIds = React.useMemo(() => {
    const ownerId = currentUserId;
    const horsesForUser = state.horses.filter(
      (horse) =>
        horse.stableId === currentStableId &&
        (permissions.canManageHorses ||
          horse.ownerUserId === ownerId ||
          (membership?.horseIds ?? []).includes(horse.id)),
    );
    return horsesForUser.map((horse) => horse.id);
  }, [state.horses, currentStableId, currentUserId, membership, permissions]);
  const feedFocus = React.useMemo(
    () =>
      deriveFeedFocus({
        state,
        currentStableId,
        todayIso,
        slot: currentFeedSlot,
        horseIds: feedFocusHorseIds,
      }),
    [state, currentStableId, todayIso, currentFeedSlot, feedFocusHorseIds],
  );
  const feedPreviewCount = Math.min(2, feedFocus.plannedCount || feedFocus.totalCount);
  const [feedDeviation, setFeedDeviation] = React.useState<{ horseId: string; text: string } | null>(null);
  React.useEffect(() => {
    setFeedExpanded(false);
    setFeedDeviation(null);
  }, [currentStableId, currentUserId, todayIso, currentFeedSlot]);
  const feedSavePending = React.useRef(false);
  const [feedSavingHorseId, setFeedSavingHorseId] = React.useState<string | null>(null);
  const [feedSaveError, setFeedSaveError] = React.useState<{ horseId: string; message: string } | null>(null);
  const handleFeedCheck = React.useCallback(
    async (horseId: string, deviationNote?: string) => {
      if (feedSavePending.current) return false;
      feedSavePending.current = true;
      setFeedSavingHorseId(horseId);
      setFeedSaveError(null);
      const result = await actions.upsertFeedCheck({
        stableId: currentStableId,
        horseId,
        date: todayIso,
        slot: currentFeedSlot,
        checked: deviationNote ? undefined : true,
        deviationNote,
      });
      feedSavePending.current = false;
      setFeedSavingHorseId(null);
      if (!result.success) {
        setFeedSaveError({ horseId, message: result.reason });
        toast.showToast(result.reason, 'error');
        return false;
      }
      toast.showToast(
        deviationNote ? 'Avvikelse registrerad.' : 'Foderkoll registrerad.',
        'success',
      );
      return true;
    },
    [actions, currentStableId, todayIso, currentFeedSlot, toast],
  );
  const handleFeedDeviationOpen = React.useCallback(
    (horseId: string, currentNote: string) => {
      setFeedDeviation((prev) =>
        prev?.horseId === horseId ? null : { horseId, text: currentNote },
      );
    },
    [],
  );
  const handleFeedDeviationSave = React.useCallback(async () => {
    if (!feedDeviation?.text.trim()) return;
    const ok = await handleFeedCheck(feedDeviation.horseId, feedDeviation.text.trim());
    if (ok) {
      setFeedDeviation(null);
    }
  }, [feedDeviation, handleFeedCheck]);

  const visibleMessages = messagesExpanded ? activeMessages : activeMessages.slice(0, 1);
  const visiblePosts = postsExpanded ? activePosts : activePosts.slice(0, 1);

  const handleMessagePress = React.useCallback(() => {
    setMessagesExpanded((prev) => !prev);
  }, []);

  const handlePostPress = React.useCallback(() => {
    setPostsExpanded((prev) => !prev);
  }, []);

  const handleQuickActionPress = React.useCallback(
    (action: QuickAction) => {
      if (action.id === 'my-passes') {
        router.push('/calendar?view=mine');
        return;
      }
      if (action.id === 'open-passes') {
        router.push('/calendar?view=open');
        return;
      }
      if (action.id === 'paddocks') {
        router.push('/paddocks');
        return;
      }
      if (action.id === 'events') {
        if (!canManageDayEvents) {
          toast.showToast('Du kan läsa händelser men inte lägga till nya.', 'error');
          return;
        }
        setEventsModalVisible(true);
      }
    },
    [canManageDayEvents, router, toast],
  );

  const handleOpenSearch = React.useCallback(() => {
    router.push('/search');
  }, [router]);
  const handleOpenOnboarding = React.useCallback(() => {
    router.push('/(onboarding)/setup');
    requestAnimationFrame(() => {
      actions.setOnboardingDismissed(false);
    });
  }, [actions, router]);
  const handleOpenAdmin = React.useCallback(() => {
    router.push('/admin');
  }, [router]);
  const handleOpenCalendar = React.useCallback(() => {
    router.push('/calendar?view=all');
  }, [router]);
  const handleOpenAssignment = React.useCallback((assignmentId: string) => {
    const assignment = activeAssignments.find((item) => item.id === assignmentId);
    if (!assignment) return;
    setDetailAssignmentId(assignment.id);
  }, [activeAssignments]);

  const handleCompleteAssignment = React.useCallback((assignmentId: string) => {
    void assignmentActions.completeAssignment(assignmentId);
  }, [assignmentActions]);

  const handleClaimAssignment = React.useCallback((assignmentId: string) => {
    void assignmentActions.claimAssignment(assignmentId);
  }, [assignmentActions]);

  const detailAssignment = React.useMemo(
    () => (detailAssignmentId ? activeAssignments.find((item) => item.id === detailAssignmentId) : undefined),
    [activeAssignments, detailAssignmentId],
  );

  const canCompleteDetail = detailAssignment?.status === 'assigned' &&
    detailAssignment.assigneeId === currentUserId && canCompleteAssignments && detailAssignment.date <= todayIso;

  const handleSubmitEvent = React.useCallback(async () => {
    if (eventSavingRef.current) return;
    if (!canManageDayEvents) {
      toast.showToast('Behörighet saknas för att lägga till händelser.', 'error');
      return;
    }
    const details = eventText.trim();
    if (!details) {
      toast.showToast('Skriv en kort uppdatering.', 'error');
      return;
    }
    eventSavingRef.current = true;
    setEventSaving(true);
    setEventSaveError(null);
    const result =
      eventKind === 'event'
        ? await actions.addEvent(details, 'info', eventIdRef.current ?? undefined)
        : await actions.createStableAlert({
            requestId: eventIdRef.current ?? undefined,
            title: details,
            severity: eventKind,
          });
    eventSavingRef.current = false;
    setEventSaving(false);
    if (result.success) {
      toast.showToast(eventKind === 'event' ? 'Händelsen lades till.' : 'Viktig notis lades till.', 'success');
      setEventsModalVisible(false);
    } else {
      setEventSaveError(result.reason);
      toast.showToast(result.reason, 'error');
    }
  }, [actions, canManageDayEvents, eventKind, eventText, toast]);

  const handleResolveStableAlert = React.useCallback(
    async (alertId: string, title: string) => {
      if (resolvingAlertRef.current) return;
      if (!(await confirmAction({
        title: 'Markera som löst?',
        message: `”${title}” tas bort från aktiva notiser för hela stallet.`,
        confirmLabel: 'Markera som löst',
      }))) return;
      resolvingAlertRef.current = true;
      setResolvingAlertId(alertId);
      setAlertResolveError(null);
      const result = await actions.resolveStableAlert(alertId);
      resolvingAlertRef.current = false;
      setResolvingAlertId(null);
      if (result.success) {
        toast.showToast('Notisen är löst.', 'success');
      } else {
        setAlertResolveError(result.reason);
        toast.showToast(result.reason, 'error');
      }
    },
    [actions, toast],
  );

  const startHereSection = showOnboardingEntry ? (
    <Card
      tone={isDesktopWeb ? 'default' : 'muted'}
      style={[styles.startHereCard, !isDesktopWeb && styles.startHereCardMobile, isDesktopWeb && styles.desktopCardVisible]}
    >
      <View style={styles.startHereHeader}>
        <View style={styles.startHereTitleBlock}>
          <Text style={styles.startHereTitle}>Starta här</Text>
          <Text style={styles.startHereSubtitle}>{startHereSubtitle}</Text>
        </View>
        <View style={styles.startHereBadge}>
          <Text style={styles.startHereBadgeText}>{roleLabel}</Text>
        </View>
      </View>
      <View style={styles.startHereActions}>
        <TouchableOpacity
          style={styles.startHerePrimary}
          onPress={handleOpenOnboarding}
          activeOpacity={0.9}
        >
          <Text style={styles.startHerePrimaryText}>Starta onboarding</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.startHereSecondary} onPress={handleOpenAdmin} activeOpacity={0.9}>
          <Text style={styles.startHereSecondaryText}>Mitt stall</Text>
        </TouchableOpacity>
      </View>
    </Card>
  ) : null;

  const mobileOverview = !isDesktopWeb && todayOverview.mode === 'admin';
  const neutral = soft.dark ? soft.control : '#F3F5F7';
  const prioritySection = (
    <Card
      tone={isDesktopWeb ? 'default' : 'muted'}
      style={[styles.priorityCard, !isDesktopWeb && styles.priorityCardMobile, isDesktopWeb && styles.desktopCardVisible, mobileOverview && { backgroundColor: soft.surface, borderRadius: 16, padding: 16, gap: 16 }]}
    >
      {mobileOverview ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text accessibilityRole="header" style={{ flex: 1, fontSize: 17, fontFamily: theme.fonts.medium, color: soft.text }}>Läget i stallet</Text>
          <Text style={{ fontSize: 12, fontFamily: theme.fonts.regular, color: soft.muted, backgroundColor: neutral, borderRadius: 10, overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 4 }}>Admin</Text>
        </View>
      ) : <View style={styles.priorityHeader}>
        <View style={styles.priorityTitleBlock}>
          <Text style={styles.priorityEyebrow}>Idag</Text>
          <Text style={[styles.priorityTitle, !isDesktopWeb && styles.priorityTitleMobile]}>
            {todayOverview.mode === 'admin' ? 'Läget i stallet' : todayOverview.headline}
          </Text>
          <Text style={styles.prioritySubtitle}>{todayOverview.subheadline}</Text>
        </View>
        <View style={styles.priorityRolePill}>
          <Text style={styles.priorityRoleText}>{roleLabel}</Text>
        </View>
      </View>}

      {todayOverview.noStableData ? (
        <View style={styles.priorityNotice}>
          <Feather name="info" size={15} color={palette.primary} />
          <Text style={styles.priorityNoticeText}>Slutför setup för att se dagens stallstatus.</Text>
        </View>
      ) : null}

      {todayOverview.permissionNote ? (
        <View style={styles.priorityNotice}>
          <Feather name="lock" size={15} color={palette.secondaryText} />
          <Text style={styles.priorityNoticeText}>{todayOverview.permissionNote}</Text>
        </View>
      ) : null}

      {mobileOverview ? (
        <>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {todayOverview.insights.filter(item => item.id === 'stable-status' ||
              (['incomplete', 'horse-gaps'].includes(item.id) && Number(item.value) > 0)).map(item => (
              <View key={item.id} style={{ flex: 1, gap: 4 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={{ color: soft.text, fontSize: 22, fontFamily: theme.fonts.medium }}>{item.value}</Text>
                  {item.tone === 'warning' && <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: soft.amber }} />}
                </View>
                <Text style={{ color: soft.muted, fontSize: 12, fontFamily: theme.fonts.regular }}>{item.label}</Text>
              </View>
            ))}
          </View>
          {todayOverview.openTasksToday.length + todayOverview.importantAlerts.length + todayOverview.overdueTasks.length > 0 && (
            <Text style={{ color: soft.muted, fontSize: 13, fontFamily: theme.fonts.regular }}>
              {[
                todayOverview.openTasksToday.length && `${todayOverview.openTasksToday.length} saknar ansvarig`,
                todayOverview.overdueTasks.length && `${todayOverview.overdueTasks.length} försenade`,
                todayOverview.importantAlerts.length && `Viktigt (${todayOverview.importantAlerts.length})`,
              ].filter(Boolean).join(' · ')}
            </Text>
          )}
        </>
      ) : <View style={[styles.priorityGrid, isDesktopWeb && styles.priorityGridDesktop]}>
        {todayOverview.insights.filter((item) =>
          todayOverview.mode !== 'admin' || !hasTodayAssignments ||
          (item.id !== 'stable-status' && item.id !== 'open'),
        ).map((item) => (
          <View
            key={item.id}
            style={[
              styles.priorityItem,
              !isDesktopWeb && styles.priorityItemMobile,
              item.tone === 'warning' && styles.priorityItemWarning,
              item.tone === 'success' && styles.priorityItemSuccess,
            ]}
          >
            <Text style={[styles.priorityValue, !isDesktopWeb && styles.priorityValueMobile]}>{item.value}</Text>
            <Text style={styles.priorityLabel}>{item.label}</Text>
            <Text style={styles.priorityMeta}>
              {item.meta}
            </Text>
          </View>
        ))}
      </View>}
      {todayOverview.myHorseSummaries[0] ? (
        <TouchableOpacity
          accessibilityRole="button"
          style={isDesktopWeb ? styles.priorityHorseButton : { backgroundColor: neutral, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, padding: 12, borderRadius: 12 }}
          onPress={() => router.push(`/horses/${todayOverview.myHorseSummaries[0].horse.id}`)}
          activeOpacity={0.85}
        >
          {isDesktopWeb && <Feather name="activity" size={15} color={palette.primary} />}
          <Text style={isDesktopWeb ? styles.priorityHorseButtonText : { flex: 1, fontSize: 14, lineHeight: 20, fontFamily: theme.fonts.regular, color: soft.text }}>
            {isDesktopWeb && 'Öppna '}{todayOverview.myHorseSummaries[0].horse.name}
            {todayOverview.myHorseSummaries[0].paddocks.length
              ? ` · ${todayOverview.myHorseSummaries[0].paddocks.map((paddock) => paddock.name).join(', ')}`
              : todayOverview.myHorseSummaries[0].paddockLinksUnconfirmed ? ' · Hage ej bekräftad' : ' · Ingen hage satt'}
          </Text>
          {!isDesktopWeb && <Feather name="chevron-right" size={16} color={soft.muted} />}
        </TouchableOpacity>
      ) : null}
    </Card>
  );

  const feedSection = currentStableId && feedFocus.totalCount > 0 ? (
    <Card
      tone={isDesktopWeb ? 'default' : 'muted'}
      padded={isDesktopWeb}
      style={[styles.priorityCard, styles.feedingCard, isDesktopWeb ? styles.desktopCardVisible : [soft.card, styles.mobileFeed]]}
    >
      <View style={styles.mealHeader}>
        <Text accessibilityRole="header" accessibilityLabel={`Foder nu · ${feedFocus.label}`} style={[styles.mealTitle, !isDesktopWeb && styles.mobileHeading]}>
          {feedFocus.label}
        </Text>
        <Text style={[styles.mealCount, !isDesktopWeb && { flexShrink: 1 }]}>
          {feedFocus.plannedCount
            ? `Avprickat · ${feedFocus.checkedCount}/${feedFocus.plannedCount} ${feedFocus.plannedCount === 1 ? 'planerat mål' : 'planerade mål'}`
            : 'Inga planerade mål just nu'}
          {feedFocus.deviationCount ? ` · ${feedFocus.deviationCount} ${feedFocus.deviationCount === 1 ? 'avvikelse' : 'avvikelser'}` : ''}
        </Text>
      </View>
      {!isDesktopWeb && feedFocus.plannedCount > 0 && (
        <View accessibilityRole="progressbar" accessibilityLabel="Fodring"
          accessibilityValue={{ min: 0, max: feedFocus.plannedCount, now: feedFocus.checkedCount }}
          style={[soft.field, { height: 8 }]}>
          <View style={{ width: `${Math.min(100, 100 * feedFocus.checkedCount / feedFocus.plannedCount)}%`, height: 8 }}>
            <BlueFill />
          </View>
        </View>
      )}
      {!isDesktopWeb && feedFocus.items.length > 1 && !feedExpanded && (
        <View style={styles.mealHorses} accessibilityLabel={`${feedFocus.items.length} hästar`}>
          {feedFocus.items.slice(0, 4).map(({ horse }) => (
            <View key={horse.id} style={[styles.mealAvatar, { backgroundColor: soft.control }]}>
              {horse.image ? <PrivateImage compact source={horse.image} resizeMode="cover" style={styles.mealPortrait} />
                : <AppIcon name="horse" size={17} color={soft.dark ? '#CBD5E1' : soft.text} focused />}
            </View>
          ))}
          {feedFocus.items.length > 4 && <Text style={styles.dayMeta}> +{feedFocus.items.length - 4}</Text>}
        </View>
      )}
      <View style={{ gap: 8 }}>
        {feedFocus.items.slice(0, feedExpanded ? undefined : feedPreviewCount).map((item) => {
          const canCheckFeed = permissions.canUpdateHorseStatus || item.horse.ownerUserId === currentUserId;
          const planLabel = item.plan?.label ?? 'Ingen plan satt';
          const horsePrefix = `${item.horse.name} – `;
          const mealName = planLabel.startsWith(horsePrefix) ? planLabel.slice(horsePrefix.length) : planLabel;
          const sameMeal = mealName.toLocaleLowerCase('sv-SE') === feedFocus.label.toLocaleLowerCase('sv-SE');
          const amountLabel = item.plan?.amount;
          const isChecked = Boolean(item.check?.checkedAt);
          const hasDeviation = Boolean(item.check?.deviationNote);
          const deviationActive = feedDeviation?.horseId === item.horse.id;
          return (
            <View key={item.horse.id} style={{ gap: 8 }}>
              <View style={[styles.priorityNotice, styles.feedingRow, !isDesktopWeb && { flexDirection: 'column', alignItems: 'stretch', gap: 4 }]}>
                <View style={isDesktopWeb ? { flex: 1, minWidth: 0 } : undefined}>
                  <TouchableOpacity
                    style={[styles.feedHorse, !isDesktopWeb && styles.mobileFeedHorse]}
                    onPress={() => router.push(`/horses/${item.horse.id}`)}
                    accessibilityRole="button"
                    accessibilityLabel={`Öppna hästprofil för ${item.horse.name}`}
                    activeOpacity={0.85}
                  >
                    {item.horse.image ? <PrivateImage compact source={item.horse.image} style={[styles.feedPhoto, !isDesktopWeb && styles.mobileFeedPhoto]} resizeMode="cover" accessibilityLabel={`Foto av ${item.horse.name}`} /> : !isDesktopWeb ? (
                      <View style={[styles.mobileFeedPhoto, styles.horsePlaceholder]}><AppIcon name="horse" size={24} color={soft.dark ? '#CBD5E1' : soft.text} focused /></View>
                    ) : null}
                    <View style={{ flexShrink: 1 }}>
                      <View style={styles.feedHorseTitle}>
                        <Text style={[styles.feedHorseLabel, !isDesktopWeb && styles.mobileFeedLabel]}>
                          {sameMeal && !feedExpanded ? item.horse.name
                            : planLabel.startsWith(horsePrefix) ? planLabel : `${item.horse.name} · ${planLabel}`}
                        </Text>
                        <Feather name="chevron-right" size={16} color={palette.primary} />
                      </View>
                      {amountLabel ? <Text style={styles.prioritySubtitle}>{amountLabel}</Text> : null}
                    </View>
                  </TouchableOpacity>
                  {!item.plan && isChecked ? <Text style={styles.prioritySubtitle}>Avprickat utan aktuell plan</Text> : null}
                  {item.plan?.note ? <Text style={[styles.prioritySubtitle, !isDesktopWeb && styles.feedNote]}>{item.plan.note}</Text> : null}
                  {hasDeviation && !deviationActive ? (
                    <Text style={[styles.priorityNoticeText, { color: palette.secondaryText }]}>
                      {`Avvikelse: ${item.check?.deviationNote}`}
                    </Text>
                  ) : null}
                </View>
                {canCheckFeed ? (
                  <View style={styles.feedActions}>
                    <TouchableOpacity
                      onPress={() => handleFeedDeviationOpen(item.horse.id, item.check?.deviationNote ?? '')}
                      accessibilityRole="button"
                      aria-expanded={deviationActive}
                      accessibilityState={{ expanded: deviationActive, disabled: feedSavingHorseId !== null }}
                      disabled={feedSavingHorseId !== null}
                      activeOpacity={0.85}
                      style={[styles.workspaceButton, styles.feedAction]}
                    >
                      <Text style={[styles.workspaceButtonText, styles.secondaryAction]}>Avvikelse</Text>
                    </TouchableOpacity>
                    {item.plan ? (
                      <MotionButton
                        onPress={() => handleFeedCheck(item.horse.id)}
                        disabled={isChecked || feedSavingHorseId !== null}
                        accessibilityRole="button"
                        accessibilityLabel={isChecked ? 'Klart' : 'Fodrat'}
                        accessibilityState={{ disabled: isChecked || feedSavingHorseId !== null, busy: feedSavingHorseId === item.horse.id }}
                        activeOpacity={0.85}
                        style={[styles.workspaceButton, styles.feedAction, isDesktopWeb && (isChecked ? styles.feedChecked : styles.feedReady)]}
                      >
                        {!isDesktopWeb && <View testID="action-surface" pointerEvents="none" style={[styles.mobileSurface, isChecked ? soft.field : soft.pill]} />}
                        <Feather name="check" size={16} color={isChecked ? palette.success : isDesktopWeb ? '#08599B' : soft.link} />
                        <Text style={[styles.workspaceButtonText, isChecked ? styles.feedCheckedText : styles.feedReadyText]}>
                          {feedSavingHorseId === item.horse.id ? 'Sparar…' : isChecked ? 'Klart' : 'Fodrat'}
                        </Text>
                      </MotionButton>
                    ) : null}
                  </View>
                ) : null}
              </View>
              {feedSaveError?.horseId === item.horse.id ? (
                <Text style={{ fontFamily: theme.fonts.regular, color: palette.error, fontSize: 14 }}>
                  {feedSaveError.message}
                </Text>
              ) : null}
              {deviationActive ? (
                <View style={{ padding: isDesktopWeb ? 10 : 12, gap: 8, borderRadius: radius.md, backgroundColor: palette.surfaceTint }}>
                  <TextInput
                    multiline
                    value={feedDeviation?.text ?? ''}
                    editable={feedSavingHorseId === null}
                    onChangeText={(text) =>
                      setFeedDeviation((prev) => (prev ? { ...prev, text } : prev))
                    }
                    placeholder="Skriv en kort avvikelse, t.ex. Hösilage tog slut – ersatt med torrhö."
                    placeholderTextColor={palette.secondaryText}
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 10,
                      borderRadius: radius.md,
                      backgroundColor: palette.surface,
                      color: palette.primaryText,
                      fontSize: 14,
                      fontFamily: theme.fonts.regular,
                    }}
                  />
                  <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8 }}>
                    <TouchableOpacity
                      onPress={() => setFeedDeviation(null)}
                      disabled={feedSavingHorseId !== null}
                      activeOpacity={0.85}
                      style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: palette.surface }}
                    >
                      <Text style={{ fontFamily: theme.fonts.medium, fontSize: 12, color: palette.primaryText }}>Avbryt</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={handleFeedDeviationSave}
                      disabled={feedSavingHorseId !== null || !feedDeviation.text.trim()}
                      accessibilityRole="button"
                      activeOpacity={0.85}
                      style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: palette.surface, borderWidth: isDesktopWeb ? 1 : 0, borderColor: palette.border }}
                    >
                      <Text style={{ fontFamily: theme.fonts.medium, fontSize: 12, color: palette.primaryText }}>
                        {feedSavingHorseId === item.horse.id ? 'Sparar…' : 'Spara avvikelse'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : null}
            </View>
          );
        })}
      </View>
      {feedFocus.totalCount > feedPreviewCount ? (
        <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: feedExpanded }}
          onPress={() => setFeedExpanded((expanded) => !expanded)} style={styles.feedAllHorses}>
          <Text style={styles.workspaceLink}>{feedExpanded ? 'Visa färre' : `Visa alla ${feedFocus.totalCount} hästar`}</Text>
        </TouchableOpacity>
      ) : null}
    </Card>
  ) : null;

  const urgentAlert = activeStableAlerts.some(alert => alert.severity === 'urgent');
  const stableAlertsSection = activeStableAlerts.length ? (
    <Card
      padded={false}
      style={[styles.eventsCard, styles.stableAlertStrip, !isDesktopWeb && styles.mobileAlert, urgentAlert && styles.urgentStrip, isDesktopWeb ? styles.desktopAlertStrip : soft.card]}
    >
      {isDesktopWeb ? <View style={styles.eventsHeader}>
        <Text style={[styles.eventsTitle, !isDesktopWeb && styles.eventsTitleMobile]}>
          Viktigt
        </Text>
        <Text style={[styles.eventsMeta, !isDesktopWeb && styles.eventsMetaMobile]}>
          {`${activeStableAlerts.length} ${activeStableAlerts.length === 1 ? 'aktivt' : 'aktiva'}`}
        </Text>
      </View> : null}
      <View style={styles.eventsList}>
        {activeStableAlerts.map((alert) => (
          <View key={alert.id} style={isDesktopWeb ? styles.eventRow : styles.mobileAlertRow}>
            {!isDesktopWeb && <View style={[styles.alertStripe, { backgroundColor: alert.severity === 'urgent' ? soft.red : '#F7A51F' }]} />}
            {isDesktopWeb ? <View
              style={[
                styles.eventDot,
                { backgroundColor: alert.severity === 'urgent' ? palette.error : palette.warning },
              ]}
            /> : null}
            <View style={isDesktopWeb ? styles.eventBody : styles.mobileAlertBody}>
              {isDesktopWeb ? <Text style={styles.eventMessage}>{alert.title}</Text> : (
                <View style={styles.mobileAlertTitle}>
                  <Text style={[styles.mobileAlertLabel, { color: alert.severity === 'urgent' ? soft.red : soft.amber }]}>{alert.severity === 'urgent' ? 'AKUT!' : 'OBS!'}</Text>
                  <Text style={[styles.eventMessage, styles.eventMessageMobile]}>{alert.title}</Text>
                </View>
              )}
              {alert.body ? (
                <Text style={[styles.eventTime, !isDesktopWeb && { color: soft.text, lineHeight: 19 }]}>
                  {alert.body}
                </Text>
              ) : (
                isDesktopWeb && <Text style={styles.eventTime}>{formatEventTime(alert.createdAt)}</Text>
              )}
            </View>
            <View style={!isDesktopWeb && styles.alertFooter}>
              {!isDesktopWeb && <Text style={[styles.dayMeta, { flex: 1 }]}>
                {[formatEventTime(alert.createdAt), state.users[alert.createdByUserId]?.name].filter(Boolean).join(' · ')}
              </Text>}
              {canResolveStableAlerts ? (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={`Markera ${alert.title} som löst`}
                  disabled={Boolean(resolvingAlertId)}
                  style={[styles.alertResolveButton, !isDesktopWeb && [soft.pill, styles.mobileResolve]]}
                  onPress={() => handleResolveStableAlert(alert.id, alert.title)}
                  activeOpacity={0.85}
                >
                  <Text style={[styles.alertResolveText, !isDesktopWeb && { color: soft.text }]}>{resolvingAlertId === alert.id ? 'Sparar…' : 'Löst'}</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </View>
        ))}
      </View>
      {alertResolveError && <Text accessibilityRole="alert" style={{ color: palette.error }}>{alertResolveError}</Text>}
    </Card>
  ) : null;

  const eventsSection = recentEvents.length ? (
    <Card
      tone={isDesktopWeb ? 'default' : 'muted'}
      style={[styles.eventsCard, !isDesktopWeb && styles.eventsCardMobile, isDesktopWeb && styles.desktopCardVisible]}
    >
      <View style={styles.eventsHeader}>
        <Text style={[styles.eventsTitle, !isDesktopWeb && styles.eventsTitleMobile]}>
          Händelser
        </Text>
        <Text style={[styles.eventsMeta, !isDesktopWeb && styles.eventsMetaMobile]}>
          {`${alerts.length} totalt`}
        </Text>
      </View>
      <View style={styles.eventsList}>
        {recentEvents.map((event) => (
          <View key={event.id} style={styles.eventRow}>
            <View
              style={[
                styles.eventDot,
                { backgroundColor: event.type === 'critical' ? palette.error : palette.primary },
              ]}
            />
            <View style={styles.eventBody}>
              <Text
                style={[styles.eventMessage, !isDesktopWeb && styles.eventMessageMobile]}
                numberOfLines={1}
              >
                {event.message}
              </Text>
              <Text style={styles.eventTime}>{formatEventTime(event.createdAt)}</Text>
            </View>
          </View>
        ))}
      </View>
    </Card>
  ) : null;

  const missedSection = (
    <Card
      tone={isDesktopWeb ? 'default' : 'muted'}
      style={[styles.missedCard, !isDesktopWeb && styles.missedCardMobile, isDesktopWeb && styles.desktopCardVisible]}
    >
      <View style={styles.missedHeader}>
        <Text style={[styles.missedTitle, !isDesktopWeb && styles.missedTitleMobile]}>
          Missade pass
        </Text>
        <Text style={[styles.missedMeta, !isDesktopWeb && styles.missedMetaMobile]}>
          {`${missedAssignments.length} totalt`}
        </Text>
      </View>
      {missedPreview.length ? (
        <View style={styles.missedList}>
          {missedPreview.map((assignment) => {
            const endTime = derived.getAssignmentEndTime(assignment);
            const timeLabel = endTime ? `${assignment.time}–${endTime}` : assignment.time;
            return (
              <View key={assignment.id} style={styles.missedRow}>
                <View style={styles.missedDot} />
                <View style={styles.missedBody}>
                  <Text style={styles.missedLabel} numberOfLines={1}>
                    {assignment.label}
                  </Text>
                  <Text style={styles.missedTime}>
                    {formatShortDate(assignment.date)} · {timeLabel}
                  </Text>
                </View>
              </View>
            );
          })}
        </View>
      ) : (
        <Text style={styles.missedEmpty}>Inga missade pass just nu.</Text>
      )}
      <TouchableOpacity style={styles.missedAction} onPress={handleOpenCalendar} activeOpacity={0.85}>
        <Text style={styles.missedActionText}>Öppna kalendern</Text>
      </TouchableOpacity>
    </Card>
  );

  const quickActionsSection = (
    <View style={styles.quickActionsSection}>
      <Text style={styles.sectionTitle}>Nära till hands</Text>
      <View style={styles.quickActionGrid}>
        {quickActions.map((action) => (
          <QuickActionCard
            key={action.id}
            action={action}
            isDesktop={isDesktopWeb}
            onPress={handleQuickActionPress}
          />
        ))}
      </View>
    </View>
  );

  const [activityExpanded, setActivityExpanded] = React.useState(false);
  const summaryContent = (
    <View style={styles.summarySection}>
      <View style={styles.summaryHeader}>
        <View>
          <Text style={[styles.summaryTitle, !isDesktopWeb && styles.summaryTitleMobile]}>
            Dagens pass
          </Text>
          {(isDesktopWeb || !hasTodayAssignments) && <Text style={[styles.summarySubtitle, !isDesktopWeb && styles.summarySubtitleMobile]}>
            {hasTodayAssignments ? 'Status för dagens pass' : 'Inga pass idag'}
          </Text>}
        </View>
        {hasTodayAssignments ? (
          <View style={[styles.summaryBadge, !isDesktopWeb && styles.summaryBadgeMobile]}>
            <Feather name="clock" size={14} color={palette.primary} />
            <Text style={styles.summaryBadgeText}>{derived.summary.nextUpdateLabel}</Text>
          </View>
        ) : null}
      </View>
      {hasTodayAssignments ? (
        <View style={[styles.summaryTiles, isDesktopWeb && styles.summaryTilesDesktop]}>
          {summaryStats.map((item) => (
            <View
              key={item.id}
              style={[styles.summaryTile, !isDesktopWeb && styles.summaryTileMobile]}
            >
              <Text style={styles.summaryValue}>{item.value}</Text>
              <Text style={[styles.summaryLabel, !isDesktopWeb && styles.summaryLabelMobile]}>
                {item.label}
              </Text>
              {isDesktopWeb && item.meta ? (
                <Text style={styles.summaryMeta}>
                  {item.meta}
                </Text>
              ) : null}
            </View>
          ))}
        </View>
      ) : (
        <Text style={styles.summaryEmpty}>Lägg till pass i kalendern för att se status här.</Text>
      )}
      {recentActivities.length > 0 ? (
        <View style={styles.activityColumn}>
          {isDesktopWeb ? <Text style={styles.activityTitle}>Senaste aktivitet</Text> : (
            <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: activityExpanded }}
              onPress={() => setActivityExpanded(value => !value)} style={styles.activityToggle}>
              <Text style={styles.activityTitle}>Senaste aktivitet</Text>
              <Feather name={activityExpanded ? 'chevron-up' : 'chevron-down'} size={16} color={palette.secondaryText} />
            </TouchableOpacity>
          )}
          {(isDesktopWeb || activityExpanded) && <View style={styles.activityRow}>
            {recentActivities.map(({ activity, count }) => (
              <View key={activity.id} style={styles.activityChip}>
                <Text style={styles.activityChipText}>
                  {activity.label}
                  {count > 1 ? ` ×${count}` : ''}
                </Text>
              </View>
            ))}
          </View>}
        </View>
      ) : null}
    </View>
  );

  const summarySection = isDesktopWeb ? (
    <Card tone="default" style={[styles.summaryCard, styles.desktopCardVisible]}>
      {summaryContent}
    </Card>
  ) : (
    summaryContent
  );

  const messagesSection = (
    <View style={[styles.sectionBlock, isDesktopWeb && styles.sectionBlockDesktop]}>
      <SectionHeader title="Nya meddelanden" count={activeMessages.length} expanded={messagesExpanded} onPress={handleMessagePress} />
      {activeMessages.length === 0 ? (
        <Text style={styles.actionEmptyText}>Inga meddelanden i det här stallet ännu.</Text>
      ) : null}
      {visibleMessages.map((message, index) => {
        const isPrimaryCard = index === 0;
        const stacked = isPrimaryCard && !messagesExpanded && activeMessages.length > 1;

        return (
          <StackedCard
            key={message.id}
            offset={stacked ? [6, 16] : undefined}
            stacked={stacked && !isDesktopWeb}
            onPress={() => router.push(`/chat/${message.id}`)}
            accessibilityLabel={`Öppna konversation med ${message.title}`}
            cardStyle={[styles.messageCard, isDesktopWeb && styles.desktopListRow]}
          >
            <View style={styles.messageRow}>
              {message.group ? (
                <View style={styles.groupAvatar}>
                  <UserGroupsIcon />
                </View>
              ) : (
                <Avatar
                  source={message.avatar}
                  style={styles.messageAvatar}
                />
              )}
              <View style={styles.messageContent}>
                <View style={styles.messageHeader}>
                  <View style={styles.messageTitleBlock}>
                    <Text style={styles.messageTitle}>{message.title}</Text>
                    {message.unreadCount ? (
                      <View style={styles.messageBadge}>
                        <Text style={styles.messageBadgeText}>{message.unreadCount}</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.messageTime}>{message.timeAgo}</Text>
                </View>
                <Text style={styles.messageAuthor}>{message.subtitle}</Text>
                <Text numberOfLines={1} style={styles.messagePreview}>
                  {message.description}
                </Text>
              </View>
            </View>
          </StackedCard>
        );
      })}
      {messagesExpanded && (
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Visa färre nya meddelanden" style={styles.collapseButton} onPress={handleMessagePress}>
          <Text style={styles.collapseButtonText}>Visa mindre ↑</Text>
        </TouchableOpacity>
      )}
    </View>
  );

  const postsSection = (
    <View style={[styles.sectionBlock, isDesktopWeb && styles.sectionBlockDesktop]}>
      <SectionHeader title="Senaste inlägg" count={activePosts.length} expanded={postsExpanded} onPress={handlePostPress} />
      {activePosts.length === 0 ? (
        <Text style={styles.actionEmptyText}>Inga inlägg i det här stallet ännu.</Text>
      ) : null}
      {visiblePosts.map((post, index) => {
        const isPrimaryCard = index === 0;
        const stacked = isPrimaryCard && !postsExpanded && activePosts.length > 1;
        const postTimeAgo = post.createdAt ? formatTimeAgo(post.createdAt) : post.timeAgo;
        const postDateLabel = post.createdAt ? formatShortDate(post.createdAt) : 'Idag';

        return (
          <StackedCard
            key={post.id}
            offset={stacked ? [8, 20] : undefined}
            stacked={stacked && !isDesktopWeb}
            onPress={isPrimaryCard ? handlePostPress : undefined}
            cardStyle={[styles.postCard, isDesktopWeb && styles.desktopListRow]}
          >
            <View style={styles.postHeader}>
              <View style={styles.postContent}>
                <Text style={styles.postAuthor}>{post.author}</Text>
                {post.content ? <Text style={styles.postBody}>{post.content}</Text> : null}
              </View>
              <View style={styles.postMeta}>
                <Text style={styles.postMetaDay}>{postDateLabel}</Text>
                <Text style={styles.postMetaTime}>{postTimeAgo}</Text>
              </View>
            </View>
            <View style={styles.postFooter}>
              <View style={styles.postStat}>
                <HeartIcon />
                <Text style={styles.postStatText}>{post.likes}</Text>
              </View>
              <View style={styles.postStat}>
                <SpeechBubbleIcon />
                <Text style={styles.postStatText}>{post.comments}</Text>
              </View>
            </View>
          </StackedCard>
        );
      })}
      {postsExpanded && (
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Visa färre senaste inlägg" style={styles.collapseButton} onPress={handlePostPress}>
          <Text style={styles.collapseButtonText}>Visa mindre ↑</Text>
        </TouchableOpacity>
      )}
    </View>
  );

  const firstName = state.users[currentUserId]?.name?.trim().split(/\s+/)[0];
  const openTodayAssignment = todayOverview.openTasksToday[0];
  const greeting = firstName ? `Hej, ${firstName}!` : 'Välkommen till stallet';
  const staffingSection = openTodayAssignment ? <TouchableOpacity accessibilityRole="button" onPress={() => handleOpenAssignment(openTodayAssignment.id)} style={[styles.workspaceStaffing, !isDesktopWeb && styles.mobileStaffing, compact && styles.compactStaffing]} activeOpacity={0.8}>
    <View style={styles.staffIcon}><Feather name="users" size={15} color={palette.primary} /></View>
    <View style={{ flex: 1, minWidth: 0 }}>
      {compact ? (
        <Text style={styles.workspaceAgendaTitle}>Ledigt · {openTodayAssignment.label} · {openTodayAssignment.time}</Text>
      ) : <>
        <Text style={styles.workspaceAgendaTitle}>Ett pass behöver bemannas</Text>
        <Text style={styles.workspaceSubtitle}>{openTodayAssignment.label} · {openTodayAssignment.time}</Text>
      </>}
    </View>
    <Feather name="chevron-right" size={18} color={palette.secondaryText} />
  </TouchableOpacity> : null;
  const nextInAgenda = !isDesktopWeb && todayAgendaAssignments.some(item => item.id === myNextAssignment?.id);
  const myScheduleLink = (
    <TouchableOpacity accessibilityRole="button" accessibilityLabel="Mitt schema" onPress={() => router.push('/calendar?view=mine')} style={styles.mineLink}>
      <Text style={[styles.workspaceLink, !isDesktopWeb && styles.mobileLink]}>Mitt schema</Text>
      <Feather name="arrow-up-right" size={16} color={palette.primary} />
    </TouchableOpacity>
  );
  const weatherPanel = <WeatherPanel mobile={!isDesktopWeb} compact={width < 380} stableLocation={stableLocation} onEditLocation={isOwner ? () => router.push('/(onboarding)/stable-details') : undefined} />;
  const nextPassSection = (
    <View style={isDesktopWeb ? styles.workspaceSection : styles.mobileStack}>
      {isDesktopWeb && weatherPanel}
      {!nextInAgenda && <View style={[styles.workspaceNextPass, !isDesktopWeb && [styles.mobilePass, soft.card], width < 360 && styles.narrowPass]}>
        <View style={[styles.workspaceSectionHeader, !isDesktopWeb && { flexWrap: 'wrap' }]}>
          <Text accessibilityRole="header" style={styles.passCaption}>Mitt närmaste pass</Text>
          {myScheduleLink}
        </View>
        {myNextAssignment ? (
          <View style={isDesktopWeb && styles.desktopPass}>
            <TouchableOpacity accessibilityRole="button" style={[styles.passDetails, isDesktopWeb && { flex: 1 }]} accessibilityLabel={`Visa detaljer för ${myNextAssignment.label}`} onPress={() => handleOpenAssignment(myNextAssignment.id)} activeOpacity={0.85}>
              <View style={styles.nextTimeRow}>
                <Feather name="clock" size={16} color={palette.secondaryText} />
                <Text style={styles.nextTime}>{passDateLabel(myNextAssignment.date)} · {myNextAssignmentTimeLabel}</Text>
              </View>
              <Text style={[styles.workspacePassTitle, !isDesktopWeb && styles.mobilePassTitle, width < 360 && styles.narrowTitle]}>{myNextAssignment.label}</Text>
              {derived.cleanAssignmentNote(myNextAssignment.note) ? <Text style={styles.workspacePassNote}>{derived.cleanAssignmentNote(myNextAssignment.note)}</Text> : null}
            </TouchableOpacity>
            <View style={[styles.passActions, isDesktopWeb ? styles.desktopPassActions : styles.mobileActions]}>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Öppna mitt pass" onPress={() => handleOpenAssignment(myNextAssignment.id)} style={[styles.passLink, !isDesktopWeb && styles.mobilePassLink]}>
                {isDesktopWeb ? <Feather name="more-horizontal" size={20} color={palette.primaryText} /> : (
                  <View style={[styles.mobileMore, soft.pill]}><Feather name="more-horizontal" size={18} color={palette.primaryText} /></View>
                )}
              </TouchableOpacity>
              {canCompleteAssignments && myNextAssignment.date <= todayIso ? (
                <MotionButton
                  accessibilityRole="button"
                  accessibilityLabel={`Markera ${myNextAssignment.label} klart`}
                  accessibilityState={{ busy: assignmentActions.isSaving(myNextAssignment.id) }}
                  disabled={assignmentActions.isSaving(myNextAssignment.id)}
                  onPress={async () => {
                    if (await confirmAction({
                      title: 'Markera passet som klart?',
                      message: `${myNextAssignment.label} · ${passDateLabel(myNextAssignment.date)} · ${myNextAssignmentTimeLabel}`,
                      confirmLabel: 'Pass klart',
                    })) handleCompleteAssignment(myNextAssignment.id);
                  }}
                  style={[styles.workspaceButton, styles.completeButton, styles.passComplete, !isDesktopWeb && styles.mobileComplete, width < 360 && styles.narrowComplete]}
                  activeOpacity={0.85}
                >
                  {!isDesktopWeb && <View testID="action-surface" pointerEvents="none" style={[styles.mobileSurface, soft.blue]}><BlueFill /></View>}
                  <Feather name="check" size={isDesktopWeb ? 17 : 15} color={palette.inverseText} />
                  <Text style={[styles.workspaceButtonText, styles.completeButtonText]}>
                    {assignmentActions.isSaving(myNextAssignment.id) ? 'Sparar…' : 'Pass klart'}
                  </Text>
                </MotionButton>
              ) : null}
            </View>
          </View>
        ) : (
          <>
            <Text style={[styles.workspacePassTitle, !isDesktopWeb && styles.mobilePassTitle, width < 360 && styles.narrowTitle]}>Inget pass tilldelat just nu.</Text>
            <Text style={styles.workspacePassNote}>Dina kommande pass visas här. Du kan också se vad som är ledigt i schemat.</Text>
            <Button accessibilityRole="button" onPress={() => router.push('/calendar?view=open')} style={[styles.workspaceButton, { paddingHorizontal: isDesktopWeb ? 10 : 12 }]}><Text style={[styles.workspaceButtonText, { flexShrink: 1 }]}>Se lediga pass</Text><Feather name="arrow-right" size={17} color={palette.primaryText} /></Button>
          </>
        )}
      </View>}
    </View>
  );
  const AgendaButton = isDesktopWeb ? TouchableOpacity : MotionButton;
  const agendaSection = (
    <View style={isDesktopWeb ? styles.workspaceSection : undefined}>
      <View style={styles.workspaceSectionHeader}>
        <Text accessibilityRole="header" style={[styles.workspaceSectionTitle, { flexShrink: 1 }, !isDesktopWeb && styles.dayHeading]}>Dagen i stallet</Text>
        {nextInAgenda ? myScheduleLink : (
          <TouchableOpacity accessibilityRole="button" onPress={handleOpenCalendar} style={styles.workspaceTextAction}><Text style={styles.workspaceLink}>Hela schemat</Text></TouchableOpacity>
        )}
      </View>
      <Card padded={isDesktopWeb} style={[styles.workspaceAgenda, !isDesktopWeb && styles.mobileAgenda, width < 360 && { gap: 12 }]}>
        {todayAgendaAssignments.map((assignment, index) => {
          const isMine = assignment.assigneeId === currentUserId && assignment.status === 'assigned';
          const isOpen = assignment.status === 'open';
          const isNext = nextInAgenda && myNextAssignment?.id === assignment.id;
          const note = isNext ? derived.cleanAssignmentNote(assignment.note) : null;
          const isSaving = assignmentActions.isSaving(assignment.id);
          const isClaiming = assignmentActions.isClaiming(assignment.id);
          return (
            <View key={assignment.id} style={[styles.workspaceAgendaRow, !isDesktopWeb && [styles.dayRow, soft.card]]}>
              {isDesktopWeb && index > 0 && <View pointerEvents="none" style={[styles.timeline, { top: 0, bottom: '50%' }]} />}
              {isDesktopWeb && index < todayAgendaAssignments.length - 1 && <View pointerEvents="none" style={[styles.timeline, { top: '50%', bottom: 0 }]} />}
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={isNext ? 'Öppna mitt pass' : `Öppna ${assignment.label} ${assignment.time}`}
                accessibilityHint={isNext ? `${assignment.label} ${myNextAssignmentTimeLabel}` : undefined}
                onPress={() => handleOpenAssignment(assignment.id)}
                style={styles.workspaceAgendaMain}
                activeOpacity={0.8}
              >
                {isDesktopWeb ? <>
                  <Text style={styles.workspaceTime}>{assignment.time}</Text>
                  <View style={[styles.workspaceAgendaIcon, assignment.status !== 'completed' && { backgroundColor: isOpen ? '#FFF0D9' : '#E6F3FF' }]}><Feather name={assignment.status === 'completed' ? 'check' : 'clock'} size={17} color={palette.primaryText} /></View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.workspaceAgendaTitle}>{assignment.label}</Text>
                    <Text style={styles.workspaceSubtitle}>{assignment.status === 'completed' ? 'Klart · ' : ''}{assignment.assigneeId ? state.users[assignment.assigneeId]?.name ?? 'Tilldelad medlem' : 'Ledigt · Ansvarig behövs'}</Text>
                  </View>
                </> : <>
                  <View style={[styles.dayDot, { backgroundColor: assignment.status === 'completed' ? palette.success : isOpen ? '#CF831A' : theme.brand.tint }]} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.dayMeta}>
                      {isNext ? `${myNextAssignmentTimeLabel} · Ditt pass` : `${assignment.time} · ${isOpen ? 'Ledigt' : state.users[assignment.assigneeId ?? '']?.name ?? 'Tilldelad medlem'}`}
                    </Text>
                    <Text style={styles.dayLabel}>{assignment.label}</Text>
                    {note ? <Text style={styles.dayMeta}>{note}</Text> : null}
                    {assignment.status === 'completed' && <Text style={[styles.dayMeta, { color: palette.success }]}>Klart</Text>}
                  </View>
                </>}
              </TouchableOpacity>
              {isMine && canCompleteAssignments ? (
                <AgendaButton
                  accessibilityRole="button"
                  accessibilityLabel={`Markera ${assignment.label} klart`}
                  accessibilityState={{ busy: isSaving }}
                  disabled={isSaving}
                  onPress={async () => {
                    if (!isNext || await confirmAction({
                      title: 'Markera passet som klart?',
                      message: `${assignment.label} · Idag · ${myNextAssignmentTimeLabel}`,
                      confirmLabel: 'Pass klart',
                    })) handleCompleteAssignment(assignment.id);
                  }}
                  style={[styles.workspaceInlineAction, !isDesktopWeb && styles.dayAction, isNext && { minWidth: 112 }, compact && { paddingHorizontal: 8 }]}
                  activeOpacity={0.85}
                >
                  {!isDesktopWeb && <View testID="action-surface" pointerEvents="none" style={[styles.mobileSurface, isNext ? soft.blue : soft.pill]}>{isNext && <BlueFill />}</View>}
                  <Feather name="check" size={14} color={isNext ? palette.inverseText : palette.primaryText} />
                  <Text style={[styles.workspaceInlineActionText, !isDesktopWeb && styles.dayButtonText, isNext && { color: palette.inverseText }]}>{isSaving ? '…' : isDesktopWeb ? 'Klart' : 'Pass klart'}</Text>
                </AgendaButton>
              ) : isOpen && canClaimAssignments ? (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={`Ta ${assignment.label}`}
                  accessibilityState={{ busy: isClaiming }}
                  disabled={isClaiming}
                  onPress={() => handleClaimAssignment(assignment.id)}
                  style={[styles.workspaceInlineAction, !isDesktopWeb && styles.dayAction, compact && { paddingHorizontal: 8 }]}
                  activeOpacity={0.85}
                >
                  {!isDesktopWeb && <View pointerEvents="none" style={[styles.mobileSurface, soft.pill]} />}
                  <Feather name="plus" size={14} color={palette.primaryText} />
                  <Text style={[styles.workspaceInlineActionText, !isDesktopWeb && styles.dayButtonText]}>{isClaiming ? '…' : 'Ta pass'}</Text>
                </TouchableOpacity>
              ) : (
                <Feather name="chevron-right" size={17} color={palette.secondaryText} />
              )}
            </View>
          );
        })}
        {nextInAgenda && <TouchableOpacity accessibilityRole="button" onPress={handleOpenCalendar} style={[styles.mineLink, { alignSelf: 'flex-end', marginTop: -8 }]}>
          <Text style={styles.mobileLink}>Hela schemat</Text>
          <Feather name="chevron-right" size={15} color={palette.primary} />
        </TouchableOpacity>}
        {!todayAgendaAssignments.length ? <View style={styles.workspaceEmpty}><Text style={styles.workspaceAgendaTitle}>Inga stallpass idag</Text><Text style={styles.workspaceSubtitle}>Kommande pass och stallets övriga aktiviteter finns i schemat.</Text></View> : null}
      </Card>
    </View>
  );
  const horseStatusSection = (
    <View style={isDesktopWeb ? styles.workspaceSection : styles.mobileStack}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Häststatus & ansvar" accessibilityState={{ expanded: horseStatusExpanded }} onPress={() => setHorseStatusExpanded(value => !value)} style={[styles.workspaceDisclosure, !isDesktopWeb && { paddingVertical: 16 }]}>
        <AppIcon name="horse" size={22} color={palette.primaryText} focused /><Text style={[styles.workspaceDisclosureText, !isDesktopWeb && { fontSize: 15, lineHeight: 22 }]}>Häststatus & ansvar</Text><Feather name={horseStatusExpanded ? 'chevron-up' : 'chevron-down'} size={18} color={palette.primaryText} />
      </TouchableOpacity>
      {horseStatusExpanded ? prioritySection : null}
    </View>
  );

  return (
    <LinearGradient colors={isDesktopWeb ? theme.gradients.dashboard : soft.background} locations={isDesktopWeb ? [0, 0.18, 1] : [0, 0.1, 0.24, 1]} style={styles.background}>
      <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
        <ScreenHeader
          compact={!isDesktopWeb}
          style={[styles.pageHeader, isDesktopWeb && styles.pageHeaderDesktop]}
          title="Idag"
          primaryAction={
            <HeaderIconButton accessibilityLabel="Sök" onPress={handleOpenSearch} style={!isDesktopWeb && { backgroundColor: 'transparent' }}>
              {isDesktopWeb ? <Feather name="search" size={22} color={palette.primaryText} /> : (
                <View style={[styles.mobileSearch, soft.pill]}><Feather name="search" size={18} color={soft.text} /></View>
              )}
            </HeaderIconButton>
          }
        >
          <View style={[styles.workspaceGreeting, !isDesktopWeb && { gap: 4 }]}>
            <Text accessibilityRole="header" accessibilityLabel="Idag" style={[styles.workspaceTitle, !isDesktopWeb && styles.mobileTitle]}>{isDesktopWeb ? greeting : 'Idag'}</Text>
            {isDesktopWeb ? <StableSwitcher variant="caption" date={todayDateLabel} /> : (
              <Text style={{ color: soft.muted, fontFamily: theme.fonts.regular, fontSize: 13 }}>{todayDateLabel.replace(/\.$/, '')}</Text>
            )}
          </View>
        </ScreenHeader>
        {!isDesktopWeb ? <StableSwitcher variant="dropdown" /> : null}
        {isDesktopWeb ? <View style={[styles.syncStatus, styles.pageHeaderDesktop]}><DataSyncStatus /></View> : refresh.error}
        <ScrollView
          refreshControl={!isDesktopWeb ? refresh.control : undefined}
          style={styles.scroll}
          contentContainerStyle={[styles.scrollContent, isDesktopWeb ? styles.scrollContentDesktop : styles.mobileContent, width < 360 && styles.compactContent, { paddingBottom: bottomInset }]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {!isDesktopWeb && weatherPanel}
          {urgentAlert || !isDesktopWeb ? stableAlertsSection : null}
          {startHereSection}
          <View style={isDesktopWeb ? styles.desktopRow : styles.mobileStack}>
            <View style={isDesktopWeb ? styles.desktopRowMain : styles.mobileStack}>
              {(isDesktopWeb || !nextInAgenda) && nextPassSection}
              {!isDesktopWeb ? agendaSection : ((!urgentAlert && stableAlertsSection) || staffingSection) ? (
                <View style={styles.notices}>
                  {!urgentAlert ? stableAlertsSection : null}
                  {!urgentAlert && stableAlertsSection && staffingSection ? <View style={styles.noticeDivider} /> : null}
                  {staffingSection}
                </View>
              ) : null}
              {feedSection}
              {isDesktopWeb && agendaSection}
              {!isDesktopWeb && summarySection}
              {quickActionsSection}
            </View>
            <View style={isDesktopWeb ? styles.desktopRowSide : styles.mobileStack}>
              {isDesktopWeb && summarySection}
              {horseStatusSection}
              {postsSection}
              {messagesSection}
              {missedAssignments.length ? missedSection : null}
              {eventsSection}
            </View>
          </View>
          {!isDesktopWeb && refresh.footer}
      </ScrollView>
    </SafeAreaView>
      <QuickActionSheet
        visible={Boolean(detailAssignment)}
        title={detailAssignment?.label ?? 'Pass'}
        description={detailAssignment ? `${passDateLabel(detailAssignment.date)} · ${detailAssignment.time}` : undefined}
        onClose={() => setDetailAssignmentId(undefined)}
        primaryLabel={
          canCompleteDetail
            ? (assignmentActions.isSaving(detailAssignment.id) ? 'Sparar…' : 'Pass klart')
            : detailAssignment?.status === 'open' && canClaimAssignments
              ? (assignmentActions.isClaiming(detailAssignment.id) ? 'Tar pass…' : 'Ta pass')
              : undefined
        }
        primaryDisabled={
          detailAssignment
            ? assignmentActions.isSaving(detailAssignment.id) || assignmentActions.isClaiming(detailAssignment.id)
            : true
        }
        onPrimary={
          canCompleteDetail
            ? () => { void assignmentActions.completeAssignment(detailAssignment.id).then((result) => { if (result.success) setDetailAssignmentId(undefined); }); }
            : detailAssignment?.status === 'open' && canClaimAssignments
              ? () => { void assignmentActions.claimAssignment(detailAssignment.id).then((result) => { if (result.success) setDetailAssignmentId(undefined); }); }
              : undefined
        }
        secondaryLabel="Öppna i schema"
        onSecondary={() => {
          if (!detailAssignment) return;
          const id = detailAssignment.id;
          setDetailAssignmentId(undefined);
          router.push({
            pathname: '/calendar',
            params: {
              assignmentId: id,
              date: detailAssignment.date,
              section: 'pass',
              view: detailAssignment.assigneeId === currentUserId ? 'mine' : 'all',
            },
          });
        }}
      >
        {detailAssignment ? (
          <View style={styles.assignmentDetailBody}>
            <Text style={styles.workspaceSubtitle}>
              {detailAssignment.status === 'completed'
                ? 'Klart'
                : detailAssignment.assigneeId
                  ? `Ansvarig: ${state.users[detailAssignment.assigneeId]?.name ?? 'Medlem'}`
                  : 'Ledigt pass'}
            </Text>
            {detailAssignment.status === 'assigned' && detailAssignment.assigneeId === currentUserId && detailAssignment.date > todayIso ? (
              <Text style={styles.workspacePassNote}>Du kan markera passet som klart på passdagen.</Text>
            ) : null}
            {derived.cleanAssignmentNote(detailAssignment.note) ? (
              <Text style={styles.workspacePassNote}>{derived.cleanAssignmentNote(detailAssignment.note)}</Text>
            ) : (
              <Text style={styles.workspaceSubtitle}>Inga särskilda instruktioner.</Text>
            )}
          </View>
        ) : null}
      </QuickActionSheet>

      <QuickActionSheet
        visible={eventsModalVisible}
        title="Händelser"
        description="Skriv en kort uppdatering till stallet (t.ex. tappskor, hagbyte, parkering)."
        onClose={() => { if (!eventSavingRef.current) setEventsModalVisible(false); }}
        primaryLabel={eventSaving ? 'Sparar…' : 'Skicka'}
        primaryDisabled={!isEventValid || eventSaving}
        onPrimary={isEventValid ? handleSubmitEvent : undefined}
      >
        <View style={styles.eventKindRow}>
          {[
            { id: 'event', label: 'Händelse' },
            { id: 'important', label: 'Viktigt' },
            { id: 'urgent', label: 'Akut' },
          ].map((option) => {
            const active = eventKind === option.id;
            return (
              <TouchableOpacity
                key={option.id}
                accessibilityRole="button"
                accessibilityState={{ selected: active, disabled: eventSaving }}
                {...(Platform.OS === 'web' ? { 'aria-pressed': active } : {})}
                style={[styles.eventKindChip, active && styles.eventKindChipActive]}
                disabled={eventSaving}
                onPress={() => setEventKind(option.id as typeof eventKind)}
                activeOpacity={0.85}
              >
                <Text style={[styles.eventKindText, active && styles.eventKindTextActive]}>
                  {option.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
        <TextInput
          editable={!eventSaving}
          multiline
          value={eventText}
          onChangeText={setEventText}
          placeholder="Ex. Kanel har tappat en sko. / Parkera inte vid containern."
          placeholderTextColor={palette.secondaryText}
          style={[styles.reportInput, styles.reportInputCompact]}
        />
        {eventSaveError && <Text accessibilityRole="alert" style={{ color: palette.error }}>{eventSaveError}</Text>}
        <Text style={styles.reportHint}>
          {eventKind === 'event'
            ? 'Händelsen hamnar i listan “Händelser” i överblicken.'
            : 'Viktiga och akuta notiser visas högre upp på Idag.'}
        </Text>
      </QuickActionSheet>

      <Modal visible={tourVisible} transparent animationType="fade" onRequestClose={closeTour}>
        <View style={styles.tourOverlay}>
          <View style={styles.tourCard}>
            <View style={styles.tourBadge}>
              <Text style={styles.tourBadgeText}>Guidad tur</Text>
            </View>
            <Text style={styles.tourTitle}>{tourSteps[tourStep].title}</Text>
            <Text style={styles.tourText}>{tourSteps[tourStep].text}</Text>
            <View style={styles.tourDots}>
              {tourSteps.map((_, idx) => (
                <View key={idx} style={[styles.tourDot, idx === tourStep && styles.tourDotActive]} />
              ))}
            </View>
            <View style={styles.tourActions}>
              <TouchableOpacity style={styles.tourSecondary} onPress={closeTour} activeOpacity={0.85}>
                <Text style={styles.tourSecondaryText}>Hoppa över</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.tourPrimary} onPress={nextTour} activeOpacity={0.9}>
                <Text style={styles.tourPrimaryText}>
                  {tourStep === tourSteps.length - 1 ? 'Klar' : 'Nästa'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

    </LinearGradient>
  );
}

function MobileForecast({ weather, icon, onOpenSource }: {
  weather: WeatherData | null;
  icon: React.ComponentProps<typeof Feather>['name'];
  onOpenSource: () => void;
}) {
  const { styles, soft } = useSoftScreen(baseStyles);
  const [visible, setVisible] = React.useState(false);
  const { fontScale, width } = useWindowDimensions();
  const compact = width < 365;
  const showArt = fontScale <= 1.4;
  const hour = Number(new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Stockholm', hour: '2-digit', hourCycle: 'h23',
  }).format(new Date()));
  const night = hour < 6 || hour >= 19;
  const skyProps: React.ComponentProps<typeof LinearGradient> = {
    colors: night || soft.dark
      ? ['#142E67', '#364D9C', showArt ? '#9087DA' : '#435CAA']
      : ['#0864B6', '#0872C6', showArt ? '#6EC9FF' : '#0872C6'],
    locations: [0, 0.56, 1],
    start: { x: 0, y: 1 },
    end: { x: 1, y: 0.4 },
    style: [styles.forecastSky, compact && { paddingLeft: 16, minHeight: 104 }],
  };
  if (!weather) {
    return (
      <View style={[soft.blue, styles.forecastCard]} accessible accessibilityState={{ busy: true }}>
        <LinearGradient {...skyProps}>
          <View style={styles.forecastNow}>
            <ActivityIndicator size="small" color="white" />
            <Text style={[styles.forecastLocation, styles.forecastInk]}>Hämtar väder</Text>
          </View>
        </LinearGradient>
      </View>
    );
  }
  const close = () => setVisible(false);
  return (
    <>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={`Prognos för ${weather.location}, cirka ${weather.temperature} grader, ${weather.summary}. Kommande 24 timmar högst ${weather.high} och lägst ${weather.low} grader.`}
        accessibilityHint="Visar väderdetaljer, källa och uppdateringstid"
        onPress={() => setVisible(true)}
        activeOpacity={0.85}
        style={[soft.blue, styles.forecastCard]}
      >
        <LinearGradient {...skyProps}>
          <View style={styles.forecastCopy}>
            <View style={styles.forecastPlace}>
              <Feather name="map-pin" size={14} color="white" />
              <Text style={[styles.forecastLocation, styles.forecastInk]} numberOfLines={1}>{weather.location}</Text>
              <Feather name="chevron-right" size={15} color="white" />
            </View>
            <View style={styles.forecastNow}>
              <Text style={[styles.forecastTemp, styles.forecastInk, compact && { fontSize: 36, lineHeight: 44 }]}>{weather.temperature}°</Text>
              <View style={styles.forecastConditions}>
                <Text style={[styles.forecastSummary, styles.forecastInk]}>{weather.summary}</Text>
                <Text style={[styles.forecastRange, styles.forecastInk]}>H {weather.high}° · L {weather.low}°</Text>
              </View>
            </View>
          </View>
          {showArt && (
            <View pointerEvents="none" aria-hidden style={[styles.forecastArt, compact && { width: '31%' }]}>
              <WeatherSky symbol={weather.symbol} night={night} />
            </View>
          )}
        </LinearGradient>
      </TouchableOpacity>
      <QuickActionSheet visible={visible} title={`Väder i ${weather.location}`} onClose={close}>
        <View style={styles.forecastDetails}>
          <Feather name={icon} size={22} color={soft.link} />
          <Text style={[styles.forecastValue, { flexShrink: 1 }]}>≈{weather.temperature}° · {weather.summary}</Text>
        </View>
        <Text style={styles.sheetDescription}>Kommande 24 timmar · Högst {weather.high}° · Lägst {weather.low}°</Text>
        <Text style={styles.sheetDescription}>Vind {weather.wind} m/s</Text>
        <Text style={styles.sheetDescription}>SMHI · Uppdaterad {weather.updatedAt}</Text>
        <View style={styles.sheetActions}>
          <TouchableOpacity style={styles.forecastAction} accessibilityRole="link" onPress={onOpenSource}>
            <Text style={styles.sheetSecondaryLabel}>Öppna SMHI</Text>
            <Feather name="external-link" size={15} color={soft.link} />
          </TouchableOpacity>
          <TouchableOpacity style={styles.forecastAction} accessibilityRole="button" onPress={close}>
            <Text style={styles.sheetSecondaryLabel}>Stäng</Text>
          </TouchableOpacity>
        </View>
      </QuickActionSheet>
    </>
  );
}

function WeatherPanel({ stableLocation, onEditLocation, compact, mobile }: { mobile?: boolean; compact: boolean; stableLocation?: string; onEditLocation?: () => void }) {
  const { styles, soft, palette } = useSoftScreen(baseStyles);
  const { data: weather, status, error, retry } = useWeather(stableLocation);
  const locationError = error === 'Ort ej hittad' || error === 'Ange stallets ort';
  const canPress = Boolean(weather) || (status === 'error' && (!locationError || Boolean(onEditLocation)));
  const symbol = weather?.symbol;
  const icon = !weather ? 'cloud-off'
    : symbol === 1 || symbol === 2 ? 'sun'
      : symbol === 7 ? 'wind'
        : symbol === 11 || symbol === 21 ? 'cloud-lightning'
          : symbol && ((symbol >= 12 && symbol <= 17) || symbol >= 22) ? 'cloud-snow'
            : symbol && symbol >= 8 ? 'cloud-rain' : 'cloud';
  const openSource = () => {
    void Linking.openURL('https://www.smhi.se/vader').catch(() => console.warn('[weather] Could not open SMHI.'));
  };
  if (mobile && (weather || status === 'loading')) {
    return <MobileForecast key={weather?.location} weather={weather} icon={icon} onOpenSource={openSource} />;
  }
  return (
    <TouchableOpacity
      style={styles.weatherWrap}
      disabled={!canPress}
      accessibilityRole={weather ? 'link' : canPress ? 'button' : undefined}
      accessibilityState={{ disabled: !canPress, busy: status === 'loading' }}
      accessibilityLabel={weather ? `Prognos för ${weather.location}: cirka ${weather.temperature} grader, ${weather.summary}. Kommande 24 timmar högst ${weather.high} och lägst ${weather.low} grader. Källa SMHI, uppdaterad ${weather.updatedAt}, avrundade värden. Öppna SMHI.` : canPress ? locationError ? 'Ändra stallets ort' : 'Hämta vädret igen' : undefined}
      activeOpacity={0.85}
      onPress={() => {
        if (weather) {
          openSource();
        } else if (locationError) {
          onEditLocation?.();
        } else {
          retry();
        }
      }}
    >
      <LinearGradient colors={mobile ? soft.background : ['#C7E4FF', '#EAF6FF']} style={[styles.weatherTile, mobile && styles.mobileWeather]}>
        {!mobile && <View pointerEvents="none" style={[styles.pasture, compact && styles.pastureSmall]}>
          <Pasture width="100%" height="100%" preserveAspectRatio="none" />
        </View>}
        {status !== 'error' ? (
          <View style={styles.weatherTileIcon}>
            {status === 'loading' ? <ActivityIndicator size="small" color={palette.primary} /> : symbol === 3 || symbol === 4 ? (
              <SkyIcon width={34} height={34} />
            ) : <Feather name={icon} size={mobile ? 20 : 26} color={mobile ? soft.link : "#17446E"} />}
          </View>
        ) : null}
        <Text style={[styles.weatherTileTemperature, mobile && { color: soft.text, fontSize: 18 }]}>{weather ? '≈' : ''}{weather ? `${weather.temperature}°` : '—'}</Text>
        <View style={[styles.weatherPlace, mobile && styles.mobilePlace]}>
          <Text numberOfLines={mobile ? undefined : 1} style={[styles.weatherTileLocation, mobile && { color: soft.text }]}>{weather?.location ?? (stableLocation?.trim() || 'Väder')}</Text>
          <Text style={[styles.weatherTileCaption, mobile && { color: soft.muted }]}>{weather?.summary ?? (status === 'loading' ? 'Hämtar väder' : error ?? 'Ej tillgängligt')}</Text>
        </View>
        <View style={!mobile && !compact && styles.weatherData}>
          {weather ? <>
            <Text style={[styles.weatherTileSource, mobile && [styles.weatherSourceMobile, { color: soft.muted }]]}>24h H:{weather.high}° L:{weather.low}°</Text>
            <Text style={[styles.weatherTileSource, mobile && [styles.weatherSourceMobile, { color: soft.muted }]]}>SMHI · {weather.updatedAt}</Text>
          </> : status === 'error' ? (
            <Text style={[styles.weatherTileAction, mobile && { color: soft.link }, canPress && { textDecorationLine: 'underline' }]}>
              {locationError ? onEditLocation ? 'Ändra ort' : 'Be ägaren ändra ort' : 'Försök igen'}
            </Text>
          ) : null}
        </View>
      </LinearGradient>
    </TouchableOpacity>
  );
}

const QuickActionCard = React.memo(function QuickActionCard({
  action,
  onPress,
  isDesktop,
}: {
  action: QuickAction;
  onPress?: (action: QuickAction) => void;
  isDesktop?: boolean;
}) {
  const { styles, palette } = useSoftScreen(baseStyles);
  const iconColor = action.tint === 'warning' ? palette.warning : palette.primary;

  return (
    <Pressable
        disabled={action.disabled}
        onPress={() => onPress?.(action)}
        accessibilityRole="button"
        accessibilityLabel={action.label}
        style={({ pressed }) => [
          styles.quickActionCard,
          isDesktop && styles.quickActionCardDesktop,
          pressed && !action.disabled && styles.quickActionCardPressed,
          action.disabled && styles.quickActionCardDisabled,
        ]}
      >
      <View
        style={[
          styles.quickActionInner,
          !isDesktop && styles.quickActionInnerMobile,
          action.disabled && styles.quickActionInnerDisabled,
        ]}
      >
        {action.highlight && !action.disabled ? (
          <View style={[styles.quickActionBadge, { backgroundColor: iconColor }]} />
        ) : null}
        <View style={styles.quickActionIcon}>
          <Feather
            name={action.icon}
            size={18}
            color={action.disabled ? palette.secondaryText : iconColor}
          />
        </View>
        <View style={styles.quickActionText}>
          <Text
            numberOfLines={1}
            style={[styles.quickActionLabel, !isDesktop && styles.quickActionLabelMobile]}
          >
            {action.label}
          </Text>
          {(isDesktop || action.id !== 'my-passes' || action.disabled || !action.highlight) && <Text
            numberOfLines={2}
            style={[styles.quickActionCaption, !isDesktop && styles.quickActionCaptionMobile]}
          >
            {action.caption}
          </Text>}
        </View>
      </View>
    </Pressable>
  );
});

type QuickActionSheetProps = {
  visible: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  children?: React.ReactNode;
  primaryLabel?: string;
  primaryDisabled?: boolean;
  onPrimary?: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
};

function QuickActionSheet({
  visible,
  title,
  description,
  onClose,
  children,
  primaryLabel,
  primaryDisabled,
  onPrimary,
  secondaryLabel,
  onSecondary,
}: QuickActionSheetProps) {
  const { styles, soft } = useSoftScreen(baseStyles);
  const mobile = !useIsDesktopWeb();
  const hasActions = Boolean(primaryLabel || secondaryLabel);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.sheetOverlay}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Stäng ${title.toLowerCase()}`} style={styles.sheetBackdrop} activeOpacity={1} onPress={onClose} />
        <View style={styles.sheetContainer}>
          <View style={styles.sheetHandle} />
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>{title}</Text>
            {description ? <Text style={styles.sheetDescription}>{description}</Text> : null}
          </View>
          <View style={styles.sheetContent}>{children}</View>
          {hasActions ? (
            <View style={styles.sheetActions}>
              {secondaryLabel ? (
                <TouchableOpacity
                  style={styles.sheetSecondaryButton}
                  onPress={() => {
                    onSecondary?.();
                  }}
                  activeOpacity={0.8}
                >
                  <Text style={styles.sheetSecondaryLabel}>{secondaryLabel}</Text>
                </TouchableOpacity>
              ) : null}
              {primaryLabel ? (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={primaryLabel}
                  style={[
                    styles.sheetPrimaryButton,
                    mobile && !primaryDisabled && soft.blue,
                    primaryDisabled && styles.sheetPrimaryButtonDisabled,
                  ]}
                  onPress={() => {
                    if (!primaryDisabled) {
                      onPrimary?.();
                    }
                  }}
                  disabled={primaryDisabled}
                  activeOpacity={0.85}
                >
                  <Text
                    style={[
                      styles.sheetPrimaryLabel,
                      mobile && !primaryDisabled && { color: '#FFFFFF' },
                      primaryDisabled && styles.sheetPrimaryLabelDisabled,
                    ]}
                  >
                    {primaryLabel}
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const SectionHeader = React.memo(function SectionHeader({ title, count, expanded, onPress }: { title: string; count: number; expanded?: boolean; onPress?: () => void }) {
  const { styles } = useSoftScreen(baseStyles);
  return (
    <View style={styles.sectionHeader}>
      <View style={styles.sectionTitleGroup}>
        <Text style={styles.sectionTitle}>{title}</Text>
        <View style={styles.sectionDot} />
        <Text style={styles.sectionCount}>{count}</Text>
      </View>
      {count > 1 ? (
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Visa ${expanded ? 'färre' : 'fler'} ${title.toLowerCase()}`} onPress={onPress} style={styles.sectionMore}>
          <Text style={styles.sectionAction}>{expanded ? 'Visa mindre ↑' : 'Visa mer ↓'}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
});

const StackedCard = React.memo(function StackedCard({
  children,
  offset,
  onPress,
  accessibilityLabel,
  cardStyle,
  stacked = true,
  layerColors,
}: {
  children: React.ReactNode;
  offset?: [number, number];
  onPress?: () => void;
  accessibilityLabel?: string;
  cardStyle?: StyleProp<ViewStyle>;
  stacked?: boolean;
  layerColors?: {
    base?: string;
    top?: string;
  };
}) {
  const { styles } = useSoftScreen(baseStyles);
  const [firstOffset = 6, secondOffset = 14] = offset ?? [6, 14];

  return (
    <View style={[styles.stackedWrapper, !stacked && styles.stackedWrapperFlat]}>
      {stacked && (
        <>
          <View
            pointerEvents="none"
            style={[
              styles.stackLayer,
              layerColors?.base && { backgroundColor: layerColors.base },
              { transform: [{ translateY: secondOffset }] },
            ]}
          />
          <View
            pointerEvents="none"
            style={[
              styles.stackLayer,
              layerColors?.top && { backgroundColor: layerColors.top },
              { transform: [{ translateY: firstOffset }] },
            ]}
          />
        </>
      )}
      <Pressable
        accessibilityRole={onPress ? 'button' : undefined}
        accessibilityLabel={accessibilityLabel}
        disabled={!onPress}
        onPress={onPress}
        style={({ pressed }) => [
          styles.primaryCard,
          cardStyle,
          pressed && onPress && styles.primaryCardPressed,
        ]}
      >
        {children}
      </Pressable>
    </View>
  );
});

function formatEventTime(value: string) {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return '';
  }
  return parsed.toLocaleString('sv-SE', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const baseStyles = StyleSheet.create({
  mealHorses: { flexDirection: 'row', alignItems: 'center', paddingLeft: 7 },
  mealAvatar: { marginLeft: -7, backgroundColor: '#E4F2FF', borderRadius: 16, borderWidth: 2, borderColor: palette.surface, alignItems: 'center', justifyContent: 'center', width: 32, height: 32 },
  mealPortrait: { width: 28, height: 28, borderRadius: 14 },
  dayHeading: { fontSize: 14, lineHeight: 18 },
  mobileHeading: { fontSize: 16, lineHeight: 21, letterSpacing: -0.35 },
  mobileLink: { fontFamily: theme.fonts.medium, fontSize: 13, color: palette.primary },
  dayRow: { paddingVertical: 14, paddingHorizontal: 16 },
  dayDot: { width: 8, height: 8, borderRadius: 4, marginRight: 3 },
  dayMeta: { fontFamily: theme.fonts.regular, fontSize: 12, lineHeight: 16, color: palette.secondaryText },
  dayLabel: { fontFamily: theme.fonts.medium, fontSize: 16, lineHeight: 21, color: palette.primaryText },
  dayAction: { paddingHorizontal: 11, gap: 4, justifyContent: 'center', backgroundColor: 'transparent' },
  dayButtonText: { fontSize: 13.5, lineHeight: 17 },
  horsePlaceholder: { alignItems: 'center', justifyContent: 'center', backgroundColor: palette.surfaceTint },
  activityToggle: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  mobileSearch: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  mobileStack: { gap: 16 },
  mobileContent: { paddingTop: 12, paddingHorizontal: 16, gap: 16 },
  mobileTitle: { fontSize: 20, lineHeight: 24, letterSpacing: -0.45 },
  mobileActions: { justifyContent: 'space-between', marginTop: 8 },
  mobileComplete: { flexGrow: 0, minWidth: 140, backgroundColor: 'transparent' },
  mobileSurface: { position: 'absolute', top: 2, bottom: 2, left: 0, right: 0, borderRadius: 20 },
  mobileMore: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  mobileWeather: { minHeight: 44, paddingVertical: 2, paddingHorizontal: 4, flexWrap: 'wrap', columnGap: 8, rowGap: 4 },
  mobilePlace: { minWidth: 76 },
  weatherSourceMobile: { fontSize: 12, textAlign: 'right', lineHeight: 18 },
  mobilePass: { backgroundColor: '#F6F8FB', borderRadius: 18, paddingBottom: 12 },
  mobilePassTitle: { fontSize: 19, letterSpacing: -0.35, lineHeight: 24 },
  mobilePassLink: { backgroundColor: 'transparent' },
  mobileStaffing: { paddingHorizontal: 0, paddingVertical: 0, minHeight: 44 },
  mobileAlert: { paddingVertical: 14, paddingHorizontal: 16 },
  alertStripe: { position: 'absolute', top: 0, bottom: 0, left: 0, width: 4, borderRadius: 2 },
  alertFooter: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  mobileAlertRow: { gap: 10, paddingLeft: 15 },
  mobileAlertBody: { gap: 4 },
  mobileAlertTitle: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  mobileAlertLabel: { fontSize: 12, color: '#874508', fontFamily: theme.fonts.medium },
  mobileResolve: { minHeight: 44, paddingHorizontal: 20, justifyContent: 'center' },
  mobileFeed: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 16, gap: 12 },
  mobileFeedHorse: { gap: 12 },
  mobileFeedLabel: { fontSize: 16 },
  mobileFeedPhoto: { width: 44, height: 44, borderRadius: 22 },
  feedNote: { fontSize: 13, marginLeft: 56, lineHeight: 19 },
  mobileAgenda: { backgroundColor: 'transparent', marginTop: 0, gap: 12, boxShadow: 'none', paddingHorizontal: 0, borderRadius: 0, paddingVertical: 0 },
  forecastInk: { color: '#FFFFFF' },
  forecastCard: { backgroundColor: 'transparent', borderRadius: 28, marginBottom: 4 },
  forecastSky: { borderRadius: 28, flexDirection: 'row', minHeight: 120, paddingLeft: 21, paddingRight: 8, alignItems: 'center', overflow: 'hidden' },
  forecastArt: { width: '40%', maxWidth: 160, alignSelf: 'stretch' },
  forecastCopy: { flex: 1, minWidth: 0, gap: 7, paddingVertical: 15 },
  forecastPlace: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  forecastLocation: { flexShrink: 1, fontSize: 14, lineHeight: 20, fontFamily: theme.fonts.medium },
  forecastNow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: 16, rowGap: 4 },
  forecastTemp: { fontSize: 48, lineHeight: 54, letterSpacing: -1.6, fontFamily: theme.fonts.regular },
  forecastConditions: { flexGrow: 1, flexBasis: 86, gap: 4 },
  forecastValue: { fontSize: 14, lineHeight: 18, fontFamily: theme.fonts.medium, fontVariant: ['tabular-nums'], color: palette.primaryText },
  forecastSummary: { fontSize: 16, lineHeight: 20, fontFamily: theme.fonts.medium },
  forecastRange: { fontSize: 13, lineHeight: 17, fontVariant: ['tabular-nums'], fontFamily: theme.fonts.regular },
  forecastDetails: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
  forecastAction: { minHeight: 44, minWidth: 44, flexDirection: 'row', alignItems: 'center', gap: 6 },
  weatherWrap: { borderRadius: 19, overflow: 'hidden' },
  pasture: { position: 'absolute', bottom: 0, right: 0, width: '100%', height: 58 },
  pastureSmall: { height: 36 },
  weatherData: { marginRight: '24%' },
  passCaption: { flexShrink: 1, fontFamily: theme.fonts.medium, fontSize: 13, color: palette.secondaryText },
  noticeDivider: { height: 1, marginHorizontal: 14, backgroundColor: palette.border },
  urgentStrip: { backgroundColor: '#FFECE9' },
  desktopListRow: { borderTopWidth: 1, borderTopColor: palette.border, borderRadius: 0, backgroundColor: palette.surface, paddingHorizontal: 0, paddingBottom: 0 },
  nextTimeRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  passComplete: { flexGrow: 1, paddingHorizontal: 8 },
  narrowPass: { paddingHorizontal: 14 },
  narrowTitle: { fontSize: 18, lineHeight: 23 },
  narrowComplete: { paddingHorizontal: 2, gap: 2 },
  nextTime: { flexShrink: 1, fontFamily: theme.fonts.regular, fontSize: 14, lineHeight: 20, color: palette.secondaryText, fontVariant: ['tabular-nums'] },
  mineLink: { flexDirection: 'row', gap: 4, minHeight: 44, alignItems: 'center' },
  notices: { backgroundColor: palette.surface, borderRadius: 20 },
  workspaceGreeting: { minWidth: 0, gap: 1 },

  workspaceTitle: { fontFamily: theme.fonts.medium, fontSize: 23, letterSpacing: -0.75, lineHeight: 28, color: palette.primaryText },
  workspaceSubtitle: { fontFamily: theme.fonts.regular, fontSize: 12, lineHeight: 19, color: palette.secondaryText },
  workspaceSection: { gap: 12 },
  workspaceSectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  workspaceSectionTitle: { fontFamily: theme.fonts.medium, fontSize: 18, lineHeight: 25, letterSpacing: -0.4, color: palette.primaryText },
  workspaceTextAction: { minHeight: 48, justifyContent: 'center' },
  workspaceLink: { fontFamily: theme.fonts.medium, fontSize: 12, color: palette.primary },
  workspaceNextPass: { paddingHorizontal: 16, paddingBottom: 14, borderRadius: 20, backgroundColor: palette.surface },
  workspacePassTitle: { fontFamily: theme.fonts.medium, fontSize: 22, letterSpacing: -0.75, lineHeight: 27, color: palette.primaryText },
  workspacePassNote: { fontFamily: theme.fonts.regular, fontSize: 14, lineHeight: 23, color: palette.secondaryText },
  workspaceButton: { alignSelf: 'flex-start', minHeight: 48, paddingHorizontal: 16, paddingVertical: 8, borderRadius: radius.full, backgroundColor: palette.surface, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  workspaceButtonText: { fontFamily: theme.fonts.medium, fontSize: 14, color: palette.primaryText },
  compactContent: { paddingHorizontal: 16, paddingTop: 12, gap: 16 },
  compactStaffing: { gap: 8, minHeight: 52 },

  passDetails: { minHeight: 48, justifyContent: 'center', gap: 3 },
  desktopPass: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4 },
  desktopPassActions: { width: 192, marginTop: 0 },
  passActions: { flexDirection: 'row-reverse', alignItems: 'center', gap: 8, marginTop: 12 },
  passLink: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F3F6F9', borderRadius: 22 },
  completeButton: { borderRadius: radius.full, paddingHorizontal: 12, gap: 4, backgroundColor: palette.primaryText, borderColor: palette.primaryText, minHeight: 44 },
  completeButtonText: { color: palette.inverseText },
  workspaceAgenda: { paddingHorizontal: 16, paddingVertical: 4, gap: 0, borderRadius: 22, shadowOpacity: 0, elevation: 0 },
  timeline: { position: 'absolute', width: 1, left: 63, backgroundColor: '#D5E4F0' },
  workspaceAgendaRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, gap: 8 },
  workspaceAgendaMain: { flex: 1, minWidth: 0, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8 },
  workspaceTime: { fontVariant: ['tabular-nums'], width: 40, fontFamily: theme.fonts.regular, fontSize: 12, color: palette.secondaryText },
  workspaceAgendaIcon: { width: 30, height: 30, borderRadius: 15, backgroundColor: '#DAF6E7', alignItems: 'center', justifyContent: 'center' },
  workspaceAgendaTitle: { fontFamily: theme.fonts.medium, fontSize: 14, lineHeight: 20, color: palette.primaryText },
  workspaceInlineAction: {
    minHeight: 44,
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderRadius: 22,
    backgroundColor: '#F3F6F9',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  workspaceInlineActionText: { fontFamily: theme.fonts.medium, fontSize: 12, color: palette.primaryText },
  assignmentDetailBody: { gap: 16 },
  workspaceEmpty: { paddingVertical: 24, gap: 8 },
  staffIcon: { width: 30, height: 30, borderRadius: 15, backgroundColor: '#E9F5FF', alignItems: 'center', justifyContent: 'center' },
  workspaceStaffing: { minHeight: 52, paddingHorizontal: 14, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', gap: 12 },
  workspaceDisclosure: { borderWidth: 0, backgroundColor: palette.surface, ...theme.shadows.cardSoft, minHeight: 52, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 16 },
  workspaceDisclosureText: { flex: 1, fontFamily: theme.fonts.medium, fontSize: 13, color: palette.primaryText },
  overviewSection: { gap: 10 },
  overviewRow: { flexDirection: 'row', alignItems: 'stretch', gap: 10 },
  calendarPreview: {
    flex: 1,
    minWidth: 0,
    minHeight: 100,
    padding: 10,
    borderWidth: 1,
    borderColor: '#F5F5F5',
    borderRadius: 12,
    flexDirection: 'row',
    gap: 8,
  },
  calendarToday: { flex: 1, minWidth: 0, gap: 3 },
  calendarWeekday: { fontFamily: theme.fonts.medium, fontSize: 11, lineHeight: 14, color: '#2196F3', textTransform: 'uppercase' },
  calendarDate: { fontFamily: theme.fonts.regular, fontSize: 20, lineHeight: 24, color: palette.primaryText },
  calendarTag: { paddingHorizontal: 4, paddingVertical: 1, backgroundColor: '#E5F5FF', borderLeftWidth: 1.5, borderLeftColor: palette.primary, borderRadius: 2 },
  calendarTagOpen: { backgroundColor: '#FFE5E5', borderLeftColor: palette.error },
  calendarTagText: { fontFamily: theme.fonts.regular, fontSize: 10, lineHeight: 13, color: palette.primaryText },
  calendarNext: { flex: 1, minWidth: 0, gap: 8, justifyContent: 'center' },
  calendarNextDay: { gap: 3 },
  calendarNextDate: { fontFamily: theme.fonts.medium, fontSize: 10, lineHeight: 13, color: palette.secondaryText },
  previewEmpty: { fontFamily: theme.fonts.regular, fontSize: 11, lineHeight: 15, color: palette.secondaryText },
  horsePreview: { flex: 1, minWidth: 0, minHeight: 100, padding: 10, gap: 5, borderRadius: 12, backgroundColor: '#F5F5F5' },
  previewHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 4 },
  previewTitle: { fontFamily: theme.fonts.regular, fontSize: 17, lineHeight: 22, color: palette.primaryText },
  previewBody: { fontFamily: theme.fonts.regular, fontSize: 12, lineHeight: 16, color: palette.primaryText },
  quickPreview: { flex: 1, minWidth: 0, minHeight: 100, padding: 10, borderRadius: 12, backgroundColor: palette.accentBright, justifyContent: 'space-between' },
  quickPreviewTitle: { fontFamily: theme.fonts.regular, fontSize: 15, lineHeight: 20, color: '#FFFFFF' },
  quickPreviewActions: { flexDirection: 'row', gap: 8 },
  quickPreviewButton: { flex: 1, minWidth: 0, minHeight: 44, justifyContent: 'center' },
  quickPreviewPill: { minHeight: 26, justifyContent: 'center', alignItems: 'center', borderRadius: 999, backgroundColor: '#FFFFFF' },
  quickPreviewButtonText: { fontFamily: theme.fonts.regular, fontSize: 12, lineHeight: 16, color: palette.primaryText },
  mealTitle: { fontSize: 17, lineHeight: 23, letterSpacing: -0.4, fontFamily: theme.fonts.medium, color: palette.primaryText },
  mealHeader: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, alignItems: 'center', justifyContent: 'space-between' },
  mealCount: { fontFamily: theme.fonts.regular, color: palette.secondaryText, fontSize: 12, lineHeight: 18 },
  feedReady: { backgroundColor: '#E4F2FF' },
  feedReadyText: { color: '#08599B' },
  secondaryAction: { color: palette.secondaryText, fontFamily: theme.fonts.regular },
  feedHorse: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 6 },
  feedHorseTitle: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  feedHorseLabel: { flexShrink: 1, fontFamily: theme.fonts.medium, fontSize: 14, color: palette.primaryText },
  feedActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, maxWidth: '100%' },
  feedAction: { minHeight: 44, paddingHorizontal: 12, gap: 6, backgroundColor: 'transparent' },
  feedChecked: { backgroundColor: 'transparent' },
  feedCheckedText: { color: palette.success },
  feedPhoto: { width: 46, height: 46, borderRadius: 23 },
  feedingCard: { backgroundColor: palette.surface, borderRadius: 20, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 8, gap: 6, shadowOpacity: 0, elevation: 0 },
  feedingRow: { backgroundColor: 'transparent', paddingHorizontal: 0, paddingVertical: 0, borderRadius: 0 },
  sectionMore: { minHeight: 48, paddingLeft: 16, justifyContent: 'center' },
  syncStatus: { paddingHorizontal: 16 },
  weatherTile: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingTop: 7, paddingBottom: 16, minHeight: 66, gap: 8 },
  weatherTileLocation: { color: '#162E47', fontFamily: theme.fonts.medium, fontSize: 13, lineHeight: 18 },
  weatherPlace: { flex: 1, minWidth: 0 },
  weatherTileTemperature: { fontFamily: theme.fonts.regular, fontSize: 24, letterSpacing: -1, color: '#102845' },
  weatherTileCaption: { fontFamily: theme.fonts.regular, fontSize: 12, lineHeight: 16, color: '#365575' },
  weatherTileSource: { fontFamily: theme.fonts.regular, fontSize: 11, lineHeight: 16, color: '#264967' },
  weatherTileAction: { fontFamily: theme.fonts.medium, fontSize: 12, color: '#164269', maxWidth: 95 },
  weatherTileIcon: { width: 30, alignItems: 'center' },
  background: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  safeArea: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  scroll: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 0,
    paddingBottom: 120,
    gap: 12,
  },
  scrollContentDesktop: {
    maxWidth: 1100,
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: 32,
    paddingTop: 8,
    paddingBottom: 40,
    gap: 16,
  },
  todayHeading: {
    gap: 5,
    paddingBottom: 2,
  },
  todayContext: {
    fontFamily: theme.fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: palette.secondaryText,
  },
  todayTitle: {
    fontFamily: theme.fonts.medium,
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '500',
    letterSpacing: 0,
    color: palette.primaryText,
  },
  todaySubtitle: {
    fontFamily: theme.fonts.regular,
    fontSize: 14,
    lineHeight: 20,
    color: palette.secondaryText,
  },
  desktopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 24,
    width: '100%',
  },
  desktopRowMain: {
    flex: 1.2,
    minWidth: 0,
    gap: 20,
  },
  desktopRowSide: {
    flex: 0.8,
    minWidth: 0,
    gap: 20,
  },
  desktopClamp: {
    maxWidth: 1100,
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: 36,
  },
  pageHeader: { paddingVertical: 10 },
  pageHeaderDesktop: {
    maxWidth: 1100,
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: 32,
    marginBottom: 0,
  },
  alertCard: {
    paddingHorizontal: 16,
    paddingVertical: 16,
    borderWidth: 0,
    backgroundColor: '#FFECEC',
  },
  alertRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  alertLabel: {
    fontFamily: theme.fonts.medium,
    fontSize: 15,
    fontWeight: '500',
    color: palette.error,
  },
  alertText: {
    fontFamily: theme.fonts.regular,
    fontSize: 15,
    color: palette.primaryText,
  },
  quickActionGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.sm,
    marginTop: 0,
    marginBottom: 0,
  },
  quickActionsSection: {
    gap: 16,
  },
  eventsCard: {
    paddingHorizontal: 24,
    paddingVertical: 16,
    borderWidth: 0,
    borderColor: palette.border,
    gap: 16,
    borderRadius: radius.md,
  },
  eventsCardMobile: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
    backgroundColor: palette.surface,
  },
  desktopAlertStrip: { paddingHorizontal: 16, paddingVertical: 14, gap: 8 },
  stableAlertStrip: { paddingHorizontal: 14, paddingVertical: 6, elevation: 0, shadowOpacity: 0, borderRadius: 20, backgroundColor: palette.surface },
  eventsHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  eventsTitle: {
    fontFamily: theme.fonts.regular,
    fontSize: 17,
    fontWeight: '400',
    color: palette.primaryText,
    letterSpacing: 0,
  },
  eventsTitleMobile: {
    fontFamily: theme.fonts.regular,
    fontSize: 17,
    fontWeight: '400',
  },
  eventsMeta: {
    fontFamily: theme.fonts.medium,
    fontSize: 13,
    color: palette.secondaryText,
    fontWeight: '500',
  },
  eventsMetaMobile: {
    fontFamily: theme.fonts.regular,
    fontSize: 12,
  },
  eventsList: {
    gap: 8,
  },
  eventRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  eventDot: {
    width: 10,
    height: 10,
    borderRadius: radius.full,
  },
  eventBody: {
    flex: 1,
    gap: 2,
  },
  eventMessage: {
    fontFamily: theme.fonts.medium,
    fontSize: 15,
    color: palette.primaryText,
    fontWeight: '500',
    lineHeight: 20,
  },
  eventMessageMobile: { flexShrink: 1, fontFamily: theme.fonts.medium, fontSize: 14, lineHeight: 19 },
  eventTime: {
    fontFamily: theme.fonts.regular,
    fontSize: 13,
    color: palette.secondaryText,
  },
  alertResolveButton: {
    minHeight: 48,
    minWidth: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  alertResolveText: { fontFamily: theme.fonts.medium, fontSize: 13, color: '#6B3413' },
  feedAllHorses: {
    minHeight: 48,
    justifyContent: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
  },
  missedCard: {
    paddingHorizontal: 20,
    paddingVertical: 18,
    borderWidth: 0,
    borderColor: palette.border,
    gap: 16,
    borderRadius: radius.md,
  },
  missedCardMobile: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
    backgroundColor: palette.surface,
  },
  missedHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  missedTitle: {
    fontFamily: theme.fonts.medium,
    fontSize: 20,
    fontWeight: '500',
    color: palette.primaryText,
    letterSpacing: -0.3,
  },
  missedTitleMobile: {
    fontFamily: theme.fonts.medium,
    fontSize: 17,
    fontWeight: '500',
  },
  missedMeta: {
    fontFamily: theme.fonts.medium,
    fontSize: 13,
    color: palette.secondaryText,
    fontWeight: '500',
  },
  missedMetaMobile: {
    fontFamily: theme.fonts.regular,
    fontSize: 11,
  },
  missedList: {
    gap: 10,
  },
  missedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  missedDot: {
    width: 10,
    height: 10,
    borderRadius: radius.full,
    backgroundColor: palette.warning,
  },
  missedBody: {
    flex: 1,
    gap: 2,
  },
  missedLabel: {
    fontFamily: theme.fonts.medium,
    fontSize: 15,
    color: palette.primaryText,
    fontWeight: '500',
  },
  missedTime: {
    fontFamily: theme.fonts.regular,
    fontSize: 13,
    color: palette.secondaryText,
  },
  missedEmpty: {
    fontFamily: theme.fonts.regular,
    fontSize: 14,
    color: palette.secondaryText,
  },
  missedAction: {
    alignSelf: 'flex-start',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
    backgroundColor: palette.surfaceTint,
  },
  missedActionText: {
    fontFamily: theme.fonts.medium,
    fontSize: 13,
    fontWeight: '500',
    color: palette.primary,
  },
  quickActionCard: {
    flexGrow: 1,
    flexBasis: '47%',
    minWidth: 0,
    borderRadius: radius.lg,
    overflow: 'hidden',
  },
  quickActionCardDesktop: {
    flexBasis: '22%',
    minWidth: 0,
    flexGrow: 1,
  },
  quickActionCardPressed: {
    opacity: 0.8,
  },
  quickActionCardDisabled: {
    opacity: 0.7,
  },
  quickActionInner: {
    flex: 1,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 12,
    gap: 6,
    borderWidth: 0,
    borderColor: palette.border,
    backgroundColor: palette.surfaceTint,
  },
  quickActionInnerMobile: {
    backgroundColor: '#F6F8FB',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 14,
    gap: 10,
  },
  quickActionInnerDisabled: {
    opacity: 0.7,
  },
  quickActionBadge: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 8,
    height: 8,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.card,
    backgroundColor: palette.primary,
  },
  quickActionIcon: {
    width: 24,
    height: 24,
    borderRadius: radius.md,
    backgroundColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickActionText: {
    gap: 3,
  },
  quickActionLabel: {
    fontFamily: theme.fonts.medium,
    fontSize: 14,
    fontWeight: '500',
    color: palette.primaryText,
    letterSpacing: 0,
  },
  quickActionLabelMobile: {
    fontFamily: theme.fonts.medium,
    fontSize: 13,
    letterSpacing: 0,
    fontWeight: '500',
  },
  quickActionCaption: {
    fontFamily: theme.fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: palette.secondaryText,
  },
  quickActionCaptionMobile: {
    fontFamily: theme.fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: palette.secondaryText,
  },
  startHereCard: {
    paddingHorizontal: 28,
    paddingVertical: 24,
    borderWidth: 0,
    gap: 18,
    borderRadius: radius.md,
  },
  startHereCardMobile: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(15,22,34,0.08)',
    backgroundColor: palette.surface,
  },
  startHereHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
  },
  startHereTitleBlock: {
    flex: 1,
    gap: 6,
  },
  startHereTitle: {
    fontFamily: theme.fonts.medium,
    fontSize: 22,
    fontWeight: '500',
    color: palette.primaryText,
    letterSpacing: -0.3,
  },
  startHereSubtitle: {
    fontFamily: theme.fonts.regular,
    fontSize: 14,
    lineHeight: 20,
    color: palette.secondaryText,
  },
  startHereBadge: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
    backgroundColor: palette.surfaceTint,
  },
  startHereBadgeText: {
    fontFamily: theme.fonts.medium,
    fontSize: 11,
    fontWeight: '500',
    color: palette.primaryText,
  },
  startHereList: {
    gap: 10,
  },
  startHereRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  startHereDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: palette.primary,
  },
  startHereText: {
    fontFamily: theme.fonts.regular,
    fontSize: 13,
    color: palette.primaryText,
  },
  startHereTextDone: {
    color: palette.mutedText,
    textDecorationLine: 'line-through',
  },
  startHereActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  startHerePrimary: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: radius.full,
    alignItems: 'center',
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
  },
  startHerePrimaryText: {
    fontFamily: theme.fonts.medium,
    fontSize: 14,
    fontWeight: '500',
    color: palette.primaryText,
  },
  startHereSecondary: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: radius.full,
    alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
    backgroundColor: palette.surface,
  },
  startHereSecondaryText: {
    fontFamily: theme.fonts.medium,
    fontSize: 14,
    fontWeight: '500',
    color: palette.primaryText,
  },
  startHereHint: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.surfaceTint,
  },
  startHereHintText: {
    fontFamily: theme.fonts.medium,
    fontSize: 12,
    fontWeight: '500',
    color: palette.secondaryText,
  },
  priorityCard: {
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderWidth: 0,
    borderColor: palette.border,
    gap: 12,
    borderRadius: radius.md,
  },
  priorityCardMobile: { borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderWidth: 0,
    borderColor: palette.border,
    backgroundColor: palette.surface,
  },
  priorityHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  priorityTitleBlock: {
    flex: 1,
    minWidth: 0,
    gap: 5,
  },
  priorityEyebrow: { fontFamily: theme.fonts.medium, fontSize: 13, lineHeight: 18, color: palette.primary },
  priorityTitle: {
    fontFamily: theme.fonts.regular,
    fontSize: 17,
    fontWeight: '400',
    color: palette.primaryText,
  },
  priorityTitleMobile: { fontFamily: theme.fonts.medium, fontSize: 17, letterSpacing: -0.4 },
  prioritySubtitle: {
    fontFamily: theme.fonts.regular,
    fontSize: 12,
    lineHeight: 17,
    color: palette.secondaryText,
  },
  priorityRolePill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.full,
    backgroundColor: palette.surfaceTint,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
  },
  priorityRoleText: {
    fontFamily: theme.fonts.medium,
    fontSize: 11,
    fontWeight: '500',
    color: palette.primaryText,
  },
  priorityNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radius.md,
    backgroundColor: palette.surfaceTint,
  },
  priorityNoticeText: {
    fontFamily: theme.fonts.regular,
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    color: palette.primaryText,
  },
  priorityGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  priorityGridDesktop: {
    flexWrap: 'wrap',
  },
  priorityItem: {
    flexGrow: 1,
    flexBasis: 150,
    minWidth: 130,
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderRadius: radius.md,
    backgroundColor: palette.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
    gap: 4,
  },
  priorityItemWarning: {
    borderColor: 'rgba(238, 166, 45, 0.38)',
    backgroundColor: 'rgba(255, 246, 230, 0.82)',
  },
  priorityItemMobile: {
    flexBasis: '45%',
    minWidth: 0,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  priorityValueMobile: { fontSize: 20 },
  priorityItemSuccess: {
    borderColor: 'rgba(36, 153, 100, 0.22)',
    backgroundColor: 'rgba(235, 249, 241, 0.8)',
  },
  priorityValue: {
    fontFamily: theme.fonts.medium,
    fontSize: 20,
    fontWeight: '500',
    color: palette.primaryText,
  },
  priorityLabel: {
    fontFamily: theme.fonts.medium,
    fontSize: 13,
    fontWeight: '500',
    color: palette.primaryText,
  },
  priorityMeta: {
    fontFamily: theme.fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: palette.secondaryText,
  },
  priorityHorseButton: {
    minHeight: 42,
    alignSelf: 'flex-start',
    paddingHorizontal: 14,
    borderRadius: radius.full,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: palette.surfaceTint,
  },
  priorityHorseButtonText: {
    fontFamily: theme.fonts.medium,
    fontSize: 13,
    fontWeight: '500',
    color: palette.primaryText,
  },
  summarySection: {
    gap: 16,
    paddingVertical: 0,
    backgroundColor: 'transparent',
    marginTop: 0,
    paddingHorizontal: 2,
  },
  summaryCard: {
    paddingHorizontal: 20,
    paddingVertical: 20,
    borderWidth: 0,
    borderColor: palette.border,
    gap: 16,
    borderRadius: radius.md,
  },
  summaryHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
  },
  summaryTitle: {
    fontFamily: theme.fonts.regular,
    fontSize: 17,
    fontWeight: '400',
    color: palette.primaryText,
    letterSpacing: 0,
  },
  summaryTitleMobile: {
    fontFamily: theme.fonts.regular,
    fontSize: 17,
    fontWeight: '400',
    letterSpacing: 0,
  },
  summarySubtitle: {
    fontFamily: theme.fonts.regular,
    marginTop: 4,
    fontSize: 15,
    color: palette.secondaryText,
  },
  summarySubtitleMobile: {
    fontFamily: theme.fonts.regular,
    fontSize: 12,
    color: palette.mutedText,
  },
  summaryBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
  },
  summaryBadgeMobile: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.full,
    backgroundColor: palette.surfaceTint,
  },
  summaryBadgeText: {
    fontFamily: theme.fonts.medium,
    fontSize: 12,
    fontWeight: '500',
    color: palette.primary,
  },
  summaryTiles: {
    flexDirection: 'row',
    flexWrap: 'nowrap',
    gap: 10,
    marginTop: 0,
  },
  summaryTilesDesktop: {
    gap: 16,
  },
  summaryEmpty: {
    fontFamily: theme.fonts.regular,
    marginTop: 8,
    fontSize: 13,
    color: palette.mutedText,
  },
  summaryTile: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 8,
    gap: 5,
  },
  summaryTileMobile: {
    paddingHorizontal: 2,
  },
  summaryValue: {
    fontFamily: theme.fonts.medium,
    fontSize: 20,
    fontWeight: '500',
    color: palette.primaryText,
    letterSpacing: 0,
  },
  summaryLabel: {
    fontFamily: theme.fonts.medium,
    fontSize: 13,
    fontWeight: '500',
    color: palette.primaryText,
  },
  summaryLabelMobile: {
    color: palette.secondaryText,
    fontFamily: theme.fonts.regular,
  },
  summaryMeta: {
    fontFamily: theme.fonts.regular,
    fontSize: 12,
    lineHeight: 17,
    color: palette.secondaryText,
  },
  summaryMetaMobile: {
    fontFamily: theme.fonts.regular,
    fontSize: 12,
  },
  activityColumn: {
    gap: 8,
  },
  activityTitle: {
    fontFamily: theme.fonts.medium,
    fontSize: 14,
    fontWeight: '500',
    color: palette.primaryText,
  },
  activityRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  activityChip: {
    borderRadius: radius.full,
    backgroundColor: palette.surfaceTint,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  activityChipText: {
    fontFamily: theme.fonts.medium,
    fontSize: 13,
    fontWeight: '500',
    color: palette.primaryText,
  },
  myPassList: {
    gap: 12,
  },
  myPassCard: {
    borderRadius: radius.lg,
    paddingVertical: 14,
    paddingHorizontal: 16,
    backgroundColor: 'rgba(15,22,34,0.05)',
    gap: 6,
  },
  myPassHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  myPassTitle: {
    fontFamily: theme.fonts.medium,
    fontSize: 15,
    fontWeight: '500',
    color: palette.primaryText,
  },
  myPassMeta: {
    fontFamily: theme.fonts.regular,
    fontSize: 13,
    color: palette.secondaryText,
  },
  myPassNote: {
    fontFamily: theme.fonts.regular,
    fontSize: 13,
    color: palette.primaryText,
    lineHeight: 18,
  },
  sheetOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.3)',
  },
  sheetBackdrop: {
    flex: 1,
  },
  sheetContainer: {
    backgroundColor: color.card,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 28,
    gap: 18,
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: radius.full,
    backgroundColor: 'rgba(15,22,34,0.15)',
  },
  sheetHeader: {
    gap: 8,
  },
  sheetTitle: {
    fontFamily: theme.fonts.medium,
    fontSize: 18,
    fontWeight: '500',
    color: palette.primaryText,
  },
  sheetDescription: {
    fontFamily: theme.fonts.regular,
    fontSize: 13,
    color: palette.secondaryText,
    lineHeight: 18,
  },
  sheetContent: {
    gap: 12,
  },
  sheetActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  sheetSecondaryButton: {
    paddingVertical: 12,
    paddingHorizontal: 4,
  },
  sheetSecondaryLabel: {
    fontFamily: theme.fonts.medium,
    fontSize: 15,
    fontWeight: '500',
    color: palette.primary,
  },
  sheetPrimaryButton: { minHeight: 56,
    flex: 1,
    paddingVertical: 14,
    borderRadius: radius.full,
    backgroundColor: palette.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: palette.border,
  },
  sheetPrimaryButtonDisabled: {
    backgroundColor: palette.surfaceTint,
    opacity: 0.7,
  },
  sheetPrimaryLabel: {
    fontFamily: theme.fonts.medium,
    fontSize: 15,
    fontWeight: '500',
    color: palette.primaryText,
  },
  sheetPrimaryLabelDisabled: {
    color: palette.primaryText,
  },
  actionDetail: {
    borderRadius: radius.lg,
    backgroundColor: palette.surfaceTint,
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 6,
  },
  actionDetailTitle: {
    fontFamily: theme.fonts.medium,
    fontSize: 16,
    fontWeight: '500',
    color: palette.primaryText,
  },
  actionDetailMeta: {
    fontFamily: theme.fonts.regular,
    fontSize: 13,
    color: palette.secondaryText,
  },
  actionDetailNote: {
    fontFamily: theme.fonts.regular,
    fontSize: 13,
    color: palette.primaryText,
    lineHeight: 18,
  },
  actionDetailHint: {
    fontFamily: theme.fonts.regular,
    fontSize: 12,
    color: palette.secondaryText,
  },
  actionEmptyText: {
    fontFamily: theme.fonts.regular,
    fontSize: 13,
    color: palette.secondaryText,
    lineHeight: 18,
  },
  eventKindRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  eventKindChip: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
    backgroundColor: palette.surfaceTint,
  },
  eventKindChipActive: {
    borderColor: palette.primary,
    backgroundColor: theme.tints.primary,
  },
  eventKindText: {
    fontFamily: theme.fonts.medium,
    fontSize: 12,
    fontWeight: '500',
    color: palette.primaryText,
  },
  eventKindTextActive: {
    color: palette.primary,
  },
  reportInput: {
    fontFamily: theme.fonts.regular,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: 'rgba(15,22,34,0.15)',
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    color: palette.primaryText,
    minHeight: 110,
    textAlignVertical: 'top',
  },
  reportInputCompact: {
    minHeight: 46,
    textAlignVertical: 'center',
  },
  reportHint: {
    fontFamily: theme.fonts.regular,
    fontSize: 12,
    color: palette.secondaryText,
  },
  weatherPanel: {
    borderRadius: radii.xl,
    paddingVertical: 22,
    paddingHorizontal: 24,
    gap: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
  },
  weatherTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  weatherLocationBlock: {
    gap: 2,
  },
  weatherMetaLabel: {
    fontFamily: theme.fonts.regular,
    fontSize: 11,
    color: palette.secondaryText,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  weatherLocation: {
    fontFamily: theme.fonts.medium,
    fontSize: 18,
    fontWeight: '500',
    color: palette.primaryText,
  },
  weatherMetaRight: {
    alignItems: 'flex-end',
    gap: 2,
  },
  weatherMetaValue: {
    fontFamily: theme.fonts.medium,
    fontSize: 12,
    fontWeight: '500',
    color: palette.secondaryText,
  },
  weatherContentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  weatherTempBlock: {
    gap: 4,
  },
  weatherTemperatureLarge: {
    fontFamily: theme.fonts.medium,
    fontSize: 36,
    fontWeight: '500',
    color: palette.primaryText,
    letterSpacing: -1,
  },
  weatherSummary: {
    fontFamily: theme.fonts.regular,
    fontSize: 12,
    color: palette.secondaryText,
    letterSpacing: 0.2,
  },
  weatherIconLarge: {
    marginRight: 2,
    width: 34,
    height: 34,
  },
  weatherMetrics: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: palette.surfaceTint,
    borderRadius: radius.full,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  weatherMetricItem: {
    alignItems: 'center',
    gap: 2,
    flex: 1,
  },
  weatherMetricLabel: {
    fontFamily: theme.fonts.regular,
    fontSize: 9,
    color: palette.secondaryText,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  weatherMetricValue: {
    fontFamily: theme.fonts.medium,
    fontSize: 12,
    fontWeight: '500',
    color: palette.primaryText,
  },
  weatherMetricDivider: {
    width: 1,
    height: 16,
    backgroundColor: palette.border,
  },
  scheduleCard: {
    flex: 1,
    minHeight: 140,
    flexDirection: 'column',
    gap: 12,
    paddingHorizontal: 18,
    paddingVertical: 16,
  },
  scheduleHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  scheduleBody: {
    flexDirection: 'row',
    gap: 10,
  },
  scheduleTitle: {
    fontFamily: theme.fonts.medium,
    fontSize: 15,
    fontWeight: '500',
    color: palette.primaryText,
  },
  scheduleSubtitle: {
    fontFamily: theme.fonts.regular,
    fontSize: 11,
    color: palette.secondaryText,
  },
  scheduleLeftColumn: {
    width: '50%',
    gap: 8,
  },
  scheduleRightColumn: {
    width: '50%',
    gap: 12,
  },
  scheduleMainDay: {
    gap: 2,
  },
  scheduleMainDayName: {
    fontFamily: theme.fonts.medium,
    fontSize: 12,
    fontWeight: '500',
    color: palette.accent,
    letterSpacing: 0.1,
  },
  scheduleMainDate: {
    fontFamily: theme.fonts.regular,
    fontSize: 21,
    fontWeight: '400',
    color: palette.primaryText,
    letterSpacing: 0.5,
  },
  scheduleMainEvents: {
    gap: 8,
  },
  scheduleSecondaryDay: {
    gap: 8,
  },
  scheduleSecondaryDayName: {
    fontFamily: theme.fonts.medium,
    fontSize: 12,
    fontWeight: '500',
    color: palette.mutedText,
    letterSpacing: 0.2,
  },
  scheduleSecondaryEvents: {
    gap: 6,
  },
  scheduleChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderLeftWidth: 1.5,
    paddingVertical: 3,
    paddingHorizontal: 6,
    borderRadius: radii.xs / 2,
    borderColor: palette.border,
    backgroundColor: 'transparent',
  },
  scheduleChipText: {
    fontFamily: theme.fonts.medium,
    fontSize: 11,
    fontWeight: '500',
    color: palette.secondaryText,
    flexShrink: 1,
  },
  sectionBlock: {
    gap: 10,
    marginTop: 8,
  },
  sectionBlockDesktop: {
    padding: 18,
    borderRadius: radius.md,
    backgroundColor: '#FFFFFF',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
  },
  desktopCardVisible: { borderRadius: radius.md,
    backgroundColor: '#FFFFFF',
    borderWidth: 0,
    borderColor: palette.border,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sectionTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 0,
  },
  sectionTitle: {
    fontFamily: theme.fonts.regular,
    fontSize: 16,
    fontWeight: '400',
    color: palette.primaryText,
    letterSpacing: 0,
  },
  sectionDot: {
    width: 6,
    height: 6,
    borderRadius: radius.full,
    backgroundColor: palette.accent,
  },
  sectionCount: {
    fontFamily: theme.fonts.regular,
    fontSize: 12,
    color: palette.secondaryText,
  },
  sectionAction: {
    fontFamily: theme.fonts.regular,
    fontSize: 12,
    color: palette.primaryText,
  },
  stackedWrapper: {
    position: 'relative',
    marginBottom: 4,
  },
  stackedWrapperFlat: {
    marginBottom: 0,
  },
  stackLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#F5F5F5',
    borderRadius: 20,
    shadowColor: '#000000',
    shadowOpacity: 0.08,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 3,
  },
  primaryCard: { backgroundColor: palette.surface, borderRadius: radius.lg, padding: 15 },
  primaryCardPressed: {
    transform: [{ translateY: 1 }],
  },
  postCard: {
    gap: 10,
    paddingHorizontal: 15,
    paddingVertical: 15,
  },
  messageCard: {
    paddingHorizontal: 15,
    paddingVertical: 15,
  },
  postHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
  },
  postAuthor: {
    fontFamily: theme.fonts.regular,
    fontSize: 15,
    fontWeight: '400',
    color: palette.primaryText,
    marginBottom: 8,
  },
  postBody: {
    fontFamily: theme.fonts.regular,
    fontSize: 12,
    color: palette.primaryText,
    lineHeight: 17,
  },
  postContent: {
    flex: 1,
    gap: 4,
  },
  postMeta: {
    alignItems: 'flex-end',
    gap: 4,
    flexShrink: 0,
  },
  postMetaDay: {
    fontFamily: theme.fonts.regular,
    fontSize: 13,
    color: palette.secondaryText,
  },
  postMetaTime: {
    fontFamily: theme.fonts.regular,
    fontSize: 13,
    color: palette.secondaryText,
  },
  postFooter: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 6,
  },
  postStat: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  postStatText: {
    fontFamily: theme.fonts.regular,
    fontSize: 12,
    color: palette.secondaryText,
  },
  messageRow: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
  },
  groupAvatar: {
    width: 46,
    height: 50,
    borderRadius: radius.full,
    backgroundColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  messageAvatar: {
    width: 40,
    height: 40,
    borderRadius: radius.full,
    backgroundColor: palette.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  messageContent: {
    flex: 1,
    gap: 4,
  },
  messageHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  messageTitleBlock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  messageTitle: {
    fontFamily: theme.fonts.regular,
    fontSize: 14,
    color: palette.primaryText,
    fontWeight: '400',
    letterSpacing: -0.2,
  },
  messageTime: {
    fontFamily: theme.fonts.regular,
    fontSize: 13,
    color: palette.secondaryText,
    fontWeight: '400',
  },
  messageBadge: {
    minWidth: 18,
    height: 18,
    borderRadius: radius.full,
    paddingHorizontal: 6,
    backgroundColor: palette.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  messageBadgeText: {
    fontFamily: theme.fonts.medium,
    fontSize: 10,
    color: palette.primaryText,
    fontWeight: '500',
  },
  messageAuthor: {
    fontFamily: theme.fonts.medium,
    fontSize: 12,
    color: palette.secondaryText,
    fontWeight: '500',
  },
  messagePreview: {
    fontFamily: theme.fonts.regular,
    fontSize: 12,
    color: palette.mutedText,
    lineHeight: 17,
  },
  collapseButton: {
    minHeight: 44,
    justifyContent: 'center',
    alignSelf: 'flex-start',
    marginTop: 6,
  },
  collapseButtonText: {
    fontFamily: theme.fonts.regular,
    fontSize: 12,
    fontWeight: '400',
    color: palette.primaryText,
  },
  tourOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.35)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  tourCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: palette.surface,
    borderRadius: radius.xl,
    padding: 20,
    gap: 12,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  tourBadge: {
    alignSelf: 'flex-start',
    backgroundColor: palette.surfaceTint,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.full,
  },
  tourBadgeText: { fontSize: 12, fontWeight: '500', color: palette.primaryText },
  tourTitle: { fontSize: 18, fontWeight: '500', color: palette.primaryText },
  tourText: { fontSize: 14, lineHeight: 20, color: palette.secondaryText },
  tourDots: { flexDirection: 'row', gap: 6 },
  tourDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: palette.surfaceTint,
  },
  tourDotActive: { backgroundColor: palette.primary },
  tourActions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  tourSecondary: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
    alignItems: 'center',
  },
  tourSecondaryText: { fontSize: 14, fontWeight: '500', color: palette.primaryText },
  tourPrimary: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: radius.full,
    backgroundColor: palette.surface,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: palette.border,
  },
  tourPrimaryText: { fontSize: 14, fontWeight: '500', color: palette.primaryText },
  userRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
    backgroundColor: palette.surfaceTint,
  },
  userRowActive: { borderColor: 'rgba(62,155,95,0.4)', backgroundColor: 'rgba(62,155,95,0.08)' },
  userName: { fontSize: 15, fontWeight: '500', color: palette.primaryText },
  userMeta: { fontSize: 12, color: palette.secondaryText, marginTop: 2 },
});
