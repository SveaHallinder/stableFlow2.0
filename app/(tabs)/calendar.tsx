import { useSoftScreen } from '@/design/softUI';
import { BlueFill } from '@/components/SoftControls';
import { mobileDate } from '@/lib/mobileDate';
import { MotionButton } from '@/components/Motion';
import { MotionModal as Modal } from '@/components/Motion';
import { generateId } from '@/lib/ids';
import { confirmAction } from '@/lib/confirm';
import React from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  ActivityIndicator,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather, Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { theme } from '@/components/theme';
import { Card, Pill, Button, HeaderActionButton, mobileUI } from '@/components/Primitives';
import { ScreenHeader } from '@/components/ScreenHeader';
import { DataSyncStatus, useStableRefresh } from '@/components/DataSyncStatus';
import { StableSwitcher } from '@/components/StableSwitcher';
import { radius, space } from '@/design/tokens';
import { useAppData, resolveStableSettings, stripAssignmentNoteMetadata } from '@/context/AppDataContext';
import type {
  ArenaBooking,
  ArenaStatus,
  Assignment,
  AssignmentStatus,
  AssignmentSlot,
  CompetitionEvent,
  CreateAssignmentInput,
  CreateRecurringAssignmentsInput,
  DayEvent,
  DayEventTone,
  PlannedRide,
  RideLogEntry,
  RideType,
  UpdateAssignmentInput,
  WeekdayIndex,
} from '@/context/AppDataContext';
import {
  MAX_RECURRING_ASSIGNMENTS_PER_BATCH,
  groupAssignmentsByDay,
  fillWeekDays,
  formatShortWeekday,
  formatDayNumber,
  findInitialWeekIndex,
  generateDateOptions,
  type GroupedAssignmentDay,
  toISODate,
} from '@/lib/schedule';
import { stockholmScheduleNow } from '@/lib/seasonSchedule';
import { MobileSheet } from '@/components/MobileSheet';
import { StandardPassSheet } from '@/components/StandardPassSheet';
import { NewAssignmentModal } from '@/components/NewAssignmentModal';
import { RecurringSeriesModal } from '@/components/RecurringSeriesModal';
import { arenaClosureConflict } from '@/lib/arenaClosure';
import { isValidTime } from '@/lib/dateValidation';
import { useToast } from '@/components/ToastProvider';
import { useIsDesktopWeb } from '@/hooks/useIsDesktopWeb';
import { useBottomInset } from '@/hooks/useBottomInset';
import { DateTimeField } from '@/components/DateTimeField';
import { useAuth } from '@/context/AuthContext';
import FeedingWarning from '@/assets/images/figma/feeding-warning.svg';
import CleaningIcon from '@/assets/images/figma/cleaning.svg';
import RiderAwayIcon from '@/assets/images/figma/rider-away.svg';
import FarrierAwayIcon from '@/assets/images/figma/farrier-away.svg';

const palette = theme.colors;
const statusColors = theme.status;
const gradients = theme.gradients;

const filters = ['Pass', 'Riddagar', 'Tävling', 'Ridhus', 'Vård'] as const;
type Filter = (typeof filters)[number];

const careEventTypeLabels = {
  farrier: 'Hovslagare',
  vet: 'Veterinär',
  vaccination: 'Vaccination',
  dental: 'Tandvård',
  treatment: 'Behandling',
  other: 'Annat',
} as const;

type PassView = 'all' | 'mine' | 'open';

type EmptyStateAction = {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary';
};

type EmptyStateConfig = {
  title: string;
  body: string;
  actions?: EmptyStateAction[];
};

const WEEKDAY_LABELS = ['Mån', 'Tis', 'Ons', 'Tor', 'Fre', 'Lör', 'Sön'];

const filterSections: Record<Filter, string> = {
  Pass: 'pass',
  Riddagar: 'riding',
  Ridhus: 'arena',
  Tävling: 'competition',
  Vård: 'care',
};

const filterLabels: Record<Filter, string> = {
  Pass: 'Stallpass',
  Riddagar: 'Ridning',
  Ridhus: 'Ridhus',
  Tävling: 'Tävling',
  Vård: 'Vård',
};

const passViewOptions: { id: PassView; label: string }[] = [
  { id: 'all', label: 'Alla' },
  { id: 'mine', label: 'Mina' },
  { id: 'open', label: 'Lediga' },
];

type RegularSlotIcon = 'sun' | 'clock' | 'moon';

type RegularSlot = {
  id: string;
  templateId?: string;
  label: string;
  icon: RegularSlotIcon;
  color: string;
  note?: string;
  assignedTo?: string;
  isMine: boolean;
  isDefault: boolean;
  assignedVia?: Assignment['assignedVia'];
  time?: string;
  status: AssignmentStatus;
  slotType: AssignmentSlot;
  isMissed: boolean;
};

type RegularDayView = {
  id: string;
  day: string;
  date: string;
  selected?: boolean;
  slots: RegularSlot[];
  openSlots: number;
  mineSlots: number;
  openAssignments: Assignment[];
  events: { id: string; label: string; color: string }[];
};

const legendBase = [
  { id: 'feeding', label: 'Fodring saknas', color: statusColors.feeding },
  { id: 'cleaning', label: 'Städning/Mockning', color: statusColors.cleaning },
  { id: 'riderAway', label: 'Ryttare bortrest', color: statusColors.riderAway },
  { id: 'farrierAway', label: 'Hovslagare bortrest', color: statusColors.farrierAway },
  { id: 'vetAway', label: 'Veterinär bortrest', color: statusColors.vetAway ?? statusColors.farrierAway },
  { id: 'evening', label: 'Kvällspass', color: statusColors.evening },
] as const;

const slotColorMap: Record<AssignmentSlot, string> = {
  Morning: palette.warning,
  Lunch: palette.info,
  Evening: statusColors.evening,
};

const slotIconMap: Record<AssignmentSlot, RegularSlotIcon> = {
  Morning: 'sun',
  Lunch: 'clock',
  Evening: 'moon',
};

const MOBILE_DAY_TARGET = 44;

const dayEventColorMap: Record<DayEventTone, string> = {
  feeding: statusColors.feeding,
  cleaning: statusColors.cleaning,
  riderAway: statusColors.riderAway,
  farrierAway: statusColors.farrierAway,
  vetAway: statusColors.vetAway ?? statusColors.farrierAway,
  evening: statusColors.evening,
  info: palette.secondaryText,
};

const arenaEventColors = {
  booking: palette.info,
  status: palette.accent,
};

const dayEventToneLabels: Record<DayEventTone, string> = {
  feeding: 'Fodring saknas',
  cleaning: 'Städning/Mockning',
  riderAway: 'Ryttare bortrest',
  farrierAway: 'Hovslagare bortrest',
  vetAway: 'Veterinär bortrest',
  evening: 'Kvällspass',
  info: 'Info',
};

const dayEventToneOptions: { id: DayEventTone; label: string }[] = [
  { id: 'feeding', label: dayEventToneLabels.feeding },
  { id: 'cleaning', label: dayEventToneLabels.cleaning },
  { id: 'riderAway', label: dayEventToneLabels.riderAway },
  { id: 'farrierAway', label: dayEventToneLabels.farrierAway },
  { id: 'vetAway', label: dayEventToneLabels.vetAway },
  { id: 'evening', label: dayEventToneLabels.evening },
  { id: 'info', label: dayEventToneLabels.info },
];

const competitionCategories = ['Endurance', 'Dressage'] as const;
const arenaStatusPresets = ['Harvat', 'Vattnat', 'Sladdat', 'Hinder framme', 'Stängt'] as const;

function resolvePassView(raw?: string | string[]): PassView {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value === 'mine') {
    return 'mine';
  }
  if (value === 'open') {
    return 'open';
  }
  return 'all';
}

function resolveFilterFromSection(raw?: string | string[]): Filter | undefined {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return filters.find((filter) => filterSections[filter] === value);
}

function weekdayIndexFromDate(date: Date) {
  return (date.getDay() + 6) % 7;
}

function isDefaultForUser(
  defaultPasses: { weekday: number; slot: AssignmentSlot }[],
  weekday: number,
  slot: AssignmentSlot,
) {
  return defaultPasses.some((entry) => entry.weekday === weekday && entry.slot === slot);
}

function parseTimeToMinutes(value: string) {
  const match = value.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) {
    return null;
  }
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) {
    return null;
  }
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    return null;
  }
  return hours * 60 + minutes;
}

function calculateDurationMinutes(startTime: string, endTime: string) {
  const start = parseTimeToMinutes(startTime);
  const end = parseTimeToMinutes(endTime);
  if (start === null || end === null) {
    return null;
  }
  const diff = end - start;
  if (diff <= 0) {
    return null;
  }
  return diff;
}

function findVisibleCalendarAssignment(
  assignments: Assignment[], assignmentId: string | undefined, stableId: string | undefined, isMember: boolean,
) {
  if (!assignmentId || !stableId || !isMember) return undefined;
  return assignments.find(item => item.id === assignmentId && item.stableId === stableId);
}

export default function CalendarScreen() {
  const { styles, soft, palette } = useSoftScreen(baseStyles);
  const { state, actions, derived, hydrating } = useAppData();
  const { user: authUser } = useAuth();
  const dateTimeScope = JSON.stringify([authUser?.id, state.sessionUserId, state.currentUserId, state.currentStableId]);
  const router = useRouter();
  const {
    assignments,
    users,
    ridingSchedule,
    competitionEvents,
    dayEvents,
    arenaBookings,
    arenaStatuses,
    rideLogs,
    stables,
    horses,
    currentUserId,
    currentStableId,
  } = state;
  const { view, date, section, assignmentId, fromOnboarding, returnTo } = useLocalSearchParams<{
    view?: string | string[];
    date?: string | string[];
    section?: string | string[];
    assignmentId?: string | string[];
    fromOnboarding?: string | string[];
    returnTo?: string | string[];
  }>();
  const isDesktopWeb = useIsDesktopWeb();
  const refresh = useStableRefresh();
  const bottomInset = useBottomInset();
  const { permissions } = derived;
  const canManageOnboarding = permissions.canManageOnboarding;
  const canManageAssignments = permissions.canManageAssignments;
  const canClaimAssignments = permissions.canClaimAssignments;
  const canCompleteAssignments = permissions.canCompleteAssignments;
  const canManageRideLogs = permissions.canManageRideLogs;
  const canManageArenaBookings = permissions.canManageArenaBookings;
  const canManageArenaStatus = permissions.canManageArenaStatus;
  const canManageDayEvents = permissions.canManageDayEvents;
  const buildRecurringDefaults = React.useCallback(() => {
    const start = new Date();
    const end = new Date(start);
    end.setDate(end.getDate() + 14);
    const weekday = weekdayIndexFromDate(start) as WeekdayIndex;
    return {
      dateFrom: toISODate(start),
      dateTo: toISODate(end),
      weekdays: [weekday],
      startTime: '',
      endTime: '',
      title: '',
      slotsCount: '1',
      assignToMe: false,
    };
  }, []);
  const [assignmentModal, setAssignmentModal] = React.useState<{
    visible: boolean;
    mode: 'create' | 'edit';
    assignmentId?: string;
    date?: string;
    slot?: AssignmentSlot;
    label?: string;
    time?: string;
    note?: string;
    assignToMe?: boolean;
    assigneeId?: string;
  }>({ visible: false, mode: 'create' });
  const [claimingAssignmentIds, setClaimingAssignmentIds] = React.useState<Set<string>>(
    () => new Set(),
  );
  const savingAssignmentIdsRef = React.useRef(new Set<string>());
  const [savingAssignmentIds, setSavingAssignmentIds] = React.useState<Set<string>>(() => new Set());
  const [assignmentSaveErrors, setAssignmentSaveErrors] = React.useState<Record<string, string>>({});
  const [recurringModalVisible, setRecurringModalVisible] = React.useState(false);
  const [seriesEditor, setSeriesEditor] = React.useState<{ initialSeriesId?: string } | null>(null);
  const [recurringForm, setRecurringForm] = React.useState(buildRecurringDefaults);
  const [recurringSaveError, setRecurringSaveError] = React.useState<string | null>(null);
  const toast = useToast();
  const focusDate = React.useMemo(() => {
    const raw = Array.isArray(date) ? date[0] : date;
    if (!raw) {
      return undefined;
    }
    const parsed = new Date(`${raw}T00:00:00`);
    if (Number.isNaN(parsed.getTime())) {
      return undefined;
    }
    return toISODate(parsed);
  }, [date]);

  const resolvedFilter = React.useMemo(() => resolveFilterFromSection(section), [section]);
  const viewParam = Array.isArray(view) ? view[0] : view;
  const [activeFilter, setActiveFilter] = React.useState<Filter>(resolvedFilter ?? 'Pass');
  const [passView, setPassView] = React.useState<PassView>(() => resolvePassView(view));
  const [filterOpen, setFilterOpen] = React.useState(false);
  const [standardDate, setStandardDate] = React.useState<string>();
  const membership = users[currentUserId]?.membership.find(entry => entry.stableId === currentStableId);
  const canAddStandard = canManageAssignments && (membership?.role === 'admin' || membership?.access === 'owner');
  const [planningOpen, setPlanningOpen] = React.useState(false);
  const [legendExpanded, setLegendExpanded] = React.useState(false);
  const [showMonthView, setShowMonthView] = React.useState(false);
  const todayIso = stockholmScheduleNow().slice(0, 10);
  const [selectedAgendaDate, setSelectedAgendaDate] = React.useState<string | null>(focusDate ?? todayIso);
  const weekNavigationScope = JSON.stringify([dateTimeScope, focusDate]);
  const [weekNavigation, setWeekNavigation] = React.useState<{ scope: string; date: string } | null>(null);
  const browsedWeekDate = weekNavigation?.scope === weekNavigationScope ? weekNavigation.date : undefined;
  const [detailAssignmentId, setDetailAssignmentId] = React.useState<string | undefined>(undefined);
  const [detailLoadError, setDetailLoadError] = React.useState<string | null>(null);
  const openedAssignmentParam = React.useRef<string | undefined>(undefined);
  const assignmentParam = Array.isArray(assignmentId) ? assignmentId[0] : assignmentId;
  const isStableMember = Boolean(users[currentUserId]?.membership.some(entry => entry.stableId === currentStableId));
  const detailAssignment = findVisibleCalendarAssignment(assignments, detailAssignmentId, currentStableId, isStableMember);

  React.useEffect(() => {
    setDetailAssignmentId(undefined);
    setDetailLoadError(null);
    openedAssignmentParam.current = undefined;
    setSelectedAgendaDate(focusDate ?? todayIso);
    setStandardDate(undefined);
    setFilterOpen(false);
  }, [currentStableId, currentUserId, focusDate, todayIso]);

  React.useEffect(() => {
    if (hydrating || !assignmentParam || openedAssignmentParam.current === assignmentParam) return;
    const item = findVisibleCalendarAssignment(assignments, assignmentParam, currentStableId, isStableMember);
    if (!item) {
      setDetailLoadError('Passet kunde inte hittas i det valda stallet. Välj ett pass i schemat eller uppdatera appen.');
      return;
    }
    setDetailLoadError(null);
    openedAssignmentParam.current = assignmentParam;
    setActiveFilter('Pass');
    setDetailAssignmentId(item.id);
  }, [assignmentParam, assignments, currentStableId, hydrating, isStableMember]);
  const closeAssignmentDetail = () => {
    setDetailAssignmentId(undefined);
    if (assignmentParam) {
      openedAssignmentParam.current = undefined;
      router.setParams({ assignmentId: undefined });
    }
  };
  const [categoryIndex, setCategoryIndex] = React.useState(0);
  const [monthCursor, setMonthCursor] = React.useState(() => startOfMonth(new Date()));
  const [arenaModalVisible, setArenaModalVisible] = React.useState(false);
  const [arenaSaving, setArenaSaving] = React.useState(false);
  const arenaSavingRef = React.useRef(false);
  const arenaRequestIdRef = React.useRef<string | null>(null);
  const [arenaSaveError, setArenaSaveError] = React.useState<string | null>(null);
  const [arenaDeletingId, setArenaDeletingId] = React.useState<string | null>(null);
  const arenaDeletingRef = React.useRef(false);
  const [arenaDeleteError, setArenaDeleteError] = React.useState<{ id: string; reason: string } | null>(null);
  const [arenaForm, setArenaForm] = React.useState(() => ({
    date: toISODate(new Date()),
    startTime: '',
    endTime: '',
    purpose: '',
    note: '',
  }));
  const [dayEventModalVisible, setDayEventModalVisible] = React.useState(false);
  const [noticeSaving, setNoticeSaving] = React.useState(false);
  const noticeSavingRef = React.useRef(false);
  const [noticeSaveError, setNoticeSaveError] = React.useState<string | null>(null);
  const dayEventRequestIdRef = React.useRef<string | null>(null);
  const arenaStatusRequestIdRef = React.useRef<string | null>(null);
  const quickStatusRequestIdsRef = React.useRef(new Map<string, string>());
  const [dayEventForm, setDayEventForm] = React.useState(() => ({
    date: toISODate(new Date()),
    label: '',
    tone: 'info' as DayEventTone,
  }));
  const [arenaStatusModalVisible, setArenaStatusModalVisible] = React.useState(false);

  const fromOnboardingValue = Array.isArray(fromOnboarding) ? fromOnboarding[0] : fromOnboarding;
  const showOnboardingBack = fromOnboardingValue === '1';
  const safeReturnTo = React.useMemo<Href>(() => {
    const target = Array.isArray(returnTo) ? returnTo[0] : returnTo;
    if (typeof target === 'string' && target.startsWith('/')) {
      return target as Href;
    }
    return '/(onboarding)/setup' as Href;
  }, [returnTo]);
  const [arenaStatusForm, setArenaStatusForm] = React.useState(() => ({
    date: toISODate(new Date()),
    label: 'Harvat',
    startTime: '',
    endTime: '',
  }));
  const closingArena = arenaStatusForm.label.trim().toLowerCase() === 'stängt';
  const [rideLogModalVisible, setRideLogModalVisible] = React.useState(false);
  const [rideLogSaving, setRideLogSaving] = React.useState(false);
  const rideLogSavingRef = React.useRef(false);
  const rideLogRequestIdRef = React.useRef<string | null>(null);
  const [rideLogSaveError, setRideLogSaveError] = React.useState<string | null>(null);
  const [rideLogDeletingId, setRideLogDeletingId] = React.useState<string | null>(null);
  const rideLogDeletingRef = React.useRef(false);
  const [rideLogDeleteError, setRideLogDeleteError] = React.useState<{ id: string; reason: string } | null>(null);
  const [linkedRideId, setLinkedRideId] = React.useState<string | null>(null);
  const [separateRide, setSeparateRide] = React.useState(false);
  const [rideLogForm, setRideLogForm] = React.useState(() => ({
    date: toISODate(new Date()),
    horseId: '',
    rideTypeId: '',
    length: '',
    note: '',
  }));

  React.useEffect(() => {
    if (!resolvedFilter && !focusDate && viewParam === undefined) return;
    if (resolvedFilter) setActiveFilter(resolvedFilter);
    else setActiveFilter('Pass');
    setPassView(resolvePassView(viewParam));
  }, [focusDate, resolvedFilter, viewParam]);

  const activeAssignments = React.useMemo(
    () => assignments.filter((assignment) => assignment.stableId === currentStableId),
    [assignments, currentStableId],
  );
  const currentStable = React.useMemo(
    () => stables.find((stable) => stable.id === currentStableId),
    [stables, currentStableId],
  );
  const stableSettings = React.useMemo(() => resolveStableSettings(currentStable), [currentStable]);
  const enabledEventTones = React.useMemo(() => {
    const entries = Object.entries(stableSettings.eventVisibility) as [DayEventTone, boolean][];
    const enabled = entries.filter(([, value]) => value).map(([tone]) => tone);
    return new Set<DayEventTone>(enabled);
  }, [stableSettings]);
  const legendItems = React.useMemo(
    () => legendBase.filter((item) => enabledEventTones.has(item.id)),
    [enabledEventTones],
  );
  const visibleDayEventToneOptions = React.useMemo(
    () => dayEventToneOptions.filter((option) => option.id === 'info' || enabledEventTones.has(option.id)),
    [enabledEventTones],
  );
  const activeRideTypes = React.useMemo(
    () => currentStable?.rideTypes ?? [],
    [currentStable],
  );
  const activeHorses = React.useMemo(
    () => horses.filter((horse) => horse.stableId === currentStableId),
    [horses, currentStableId],
  );
  const canRegisterRide =
    canManageRideLogs && activeRideTypes.length > 0 && activeHorses.length > 0;
  const plannedRides = React.useMemo(() => state.plannedRides
    .filter((ride) => ride.stableId === currentStableId && ride.status === 'planned')
    .sort((a, b) => (a.date + (a.time ?? '')).localeCompare(b.date + (b.time ?? ''))),
  [currentStableId, state.plannedRides]);
  const matchingRides = plannedRides.filter((ride) => ride.date <= todayIso && ride.horseId === rideLogForm.horseId &&
    ride.date === rideLogForm.date && (ride.rideTypeId ?? activeRideTypes[0]?.id) === rideLogForm.rideTypeId);
  const linkedRide = matchingRides.find((ride) => ride.id === linkedRideId);
  const needsRideChoice = !linkedRideId && !separateRide && matchingRides.length > 0;
  const rideSaveDisabled = rideLogSaving || needsRideChoice || Boolean(linkedRideId && !linkedRide) ||
    !rideLogForm.horseId || !rideLogForm.rideTypeId;
  const activeRidingSchedule = React.useMemo(
    () =>
      ridingSchedule.filter(
        (day) => !day.stableId || day.stableId === currentStableId,
      ),
    [ridingSchedule, currentStableId],
  );
  const activeDayEvents = React.useMemo(
    () =>
      dayEvents.filter(
        (event) =>
          event.stableId === currentStableId &&
          (event.tone === 'info' || enabledEventTones.has(event.tone)),
      ),
    [dayEvents, currentStableId, enabledEventTones],
  );
  const activeArenaBookings = React.useMemo(
    () => arenaBookings.filter((booking) => booking.stableId === currentStableId),
    [arenaBookings, currentStableId],
  );
  const activeArenaStatuses = React.useMemo(
    () => arenaStatuses.filter((status) => status.stableId === currentStableId),
    [arenaStatuses, currentStableId],
  );
  const closureConflict = arenaClosureConflict(activeArenaStatuses, { ...arenaForm, stableId: currentStableId });
  const activeRideLogs = React.useMemo(
    () =>
      rideLogs
        .filter((log) => log.stableId === currentStableId && log.date <= todayIso)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [rideLogs, currentStableId, todayIso],
  );
  const rideTypeById = React.useMemo(
    () =>
      activeRideTypes.reduce<Record<string, RideType>>((acc, type) => {
        acc[type.id] = type;
        return acc;
      }, {}),
    [activeRideTypes],
  );
  const horseById = React.useMemo(
    () =>
      horses.reduce<Record<string, string>>((acc, horse) => {
        acc[horse.id] = horse.name;
        return acc;
      }, {}),
    [horses],
  );
  const desktopPassAssignments = React.useMemo(() => {
    if (passView === 'mine') {
      return activeAssignments.filter((assignment) => assignment.assigneeId === currentUserId);
    }
    if (passView === 'open') {
      return activeAssignments.filter((assignment) => assignment.status === 'open');
    }
    return activeAssignments;
  }, [activeAssignments, passView, currentUserId]);
  const desktopAssignmentsByDate = React.useMemo(() => {
    const map = new Map<string, Assignment[]>();
    desktopPassAssignments.forEach((assignment) => {
      const existing = map.get(assignment.date);
      if (existing) {
        existing.push(assignment);
      } else {
        map.set(assignment.date, [assignment]);
      }
    });
    map.forEach((value, key) => {
      map.set(key, sortAssignments(value));
    });
    return map;
  }, [desktopPassAssignments]);
  const monthWeeks = React.useMemo(() => buildMonthWeeks(monthCursor), [monthCursor]);
  const monthLabel = React.useMemo(() => formatMonthLabel(monthCursor), [monthCursor]);

  const groupedDays = React.useMemo(() => {
    const base = groupAssignmentsByDay(activeAssignments);
    if (!focusDate) {
      return base;
    }
    if (base.some((day) => day.isoDate === focusDate)) {
      return base;
    }
    const parsed = new Date(`${focusDate}T00:00:00`);
    if (Number.isNaN(parsed.getTime())) {
      return base;
    }
    return [...base, { isoDate: focusDate, date: parsed, assignments: [] }].sort(
      (a, b) => a.date.getTime() - b.date.getTime(),
    );
  }, [activeAssignments, focusDate]);

  React.useEffect(() => {
    if (!focusDate) {
      return;
    }
    const parsed = new Date(`${focusDate}T00:00:00`);
    if (Number.isNaN(parsed.getTime())) {
      return;
    }
    setMonthCursor(startOfMonth(parsed));
  }, [focusDate]);

  React.useEffect(() => {
    if (visibleDayEventToneOptions.some((option) => option.id === dayEventForm.tone)) {
      return;
    }
    setDayEventForm((prev) => ({ ...prev, tone: 'info' }));
  }, [dayEventForm.tone, visibleDayEventToneOptions]);

  const dayEventsByDate = React.useMemo(() => {
    const map = new Map<string, DayEvent[]>();
    activeDayEvents.forEach((event) => {
      if (!map.has(event.date)) {
        map.set(event.date, []);
      }
      map.get(event.date)!.push(event);
    });
    return map;
  }, [activeDayEvents]);

  const arenaBookingsByDate = React.useMemo(() => {
    const map = new Map<string, ArenaBooking[]>();
    activeArenaBookings.forEach((booking) => {
      if (!map.has(booking.date)) {
        map.set(booking.date, []);
      }
      map.get(booking.date)!.push(booking);
    });
    map.forEach((bookings, date) => {
      map.set(date, [...bookings].sort((a, b) => compareBookingTime(a, b)));
    });
    return Array.from(map.entries())
      .map(([date, bookings]) => ({ date, bookings }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [activeArenaBookings]);

  const arenaBookingsByDateMap = React.useMemo(
    () => new Map(arenaBookingsByDate.map((group) => [group.date, group.bookings])),
    [arenaBookingsByDate],
  );

  const arenaStatusByDate = React.useMemo(() => {
    const map = new Map<string, ArenaStatus[]>();
    activeArenaStatuses.forEach((status) => {
      if (!map.has(status.date)) {
        map.set(status.date, []);
      }
      map.get(status.date)!.push(status);
    });
    map.forEach((statuses, date) => {
      map.set(
        date,
        [...statuses].sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
        ),
      );
    });
    return Array.from(map.entries())
      .map(([date, statuses]) => ({ date, statuses }))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [activeArenaStatuses]);

  const arenaStatusByDateMap = React.useMemo(
    () => new Map(arenaStatusByDate.map((group) => [group.date, group.statuses])),
    [arenaStatusByDate],
  );

  const latestArenaStatus = React.useMemo(() => {
    if (activeArenaStatuses.length === 0) {
      return undefined;
    }
    return [...activeArenaStatuses].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    )[0];
  }, [activeArenaStatuses]);

  const rideLogsByDate = React.useMemo(() => {
    const map = new Map<string, RideLogEntry[]>();
    activeRideLogs.forEach((log) => {
      if (!map.has(log.date)) {
        map.set(log.date, []);
      }
      map.get(log.date)!.push(log);
    });
    map.forEach((logs, date) => {
      map.set(date, [...logs].sort((a, b) => a.horseId.localeCompare(b.horseId)));
    });
    return Array.from(map.entries())
      .map(([date, logs]) => ({ date, logs }))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [activeRideLogs]);

  const sortedDayEvents = React.useMemo(
    () =>
      [...activeDayEvents].sort((a, b) => {
        if (a.date === b.date) {
          return a.label.localeCompare(b.label);
        }
        return a.date.localeCompare(b.date);
      }),
    [activeDayEvents],
  );

  const weekGroups = React.useMemo(() => {
    const grouped = new Map<string, { start: Date; end: Date; days: GroupedAssignmentDay[] }>();

    groupedDays.forEach((day) => {
      const start = startOfWeek(day.date);
      const key = toISODate(start);
      const existing = grouped.get(key);
      if (existing) {
        existing.days.push(day);
        // ensure end is last day of week for consistency
        existing.end = endOfWeek(start);
      } else {
        grouped.set(key, {
          start,
          end: endOfWeek(start),
          days: [day],
        });
      }
    });

    const todayWeekStart = startOfWeek(new Date(`${todayIso}T00:00:00`));
    const todayWeekKey = toISODate(todayWeekStart);
    if (!grouped.has(todayWeekKey)) {
      grouped.set(todayWeekKey, {
        start: todayWeekStart,
        end: endOfWeek(todayWeekStart),
        days: [],
      });
    }

    if (browsedWeekDate) {
      const start = startOfWeek(new Date(`${browsedWeekDate}T12:00:00`));
      const key = toISODate(start);
      if (!grouped.has(key)) grouped.set(key, { start, end: endOfWeek(start), days: [] });
    }

    return Array.from(grouped.values())
      .map((week) => ({ ...week, days: fillWeekDays(week.start, week.days) }))
      .sort((a, b) => a.start.getTime() - b.start.getTime());
  }, [browsedWeekDate, groupedDays, todayIso]);

  const weekIndex = findInitialWeekIndex(
    weekGroups, new Date(`${browsedWeekDate ?? focusDate ?? todayIso}T12:00:00`),
  );

  const activeWeek = weekGroups[weekIndex] ?? weekGroups[0];
  const dateStrip = React.useRef<ScrollView>(null);
  const [dateStripWidth, setDateStripWidth] = React.useState(0);
  const activeDays = React.useMemo(() => activeWeek?.days ?? [], [activeWeek]);
  const { width, height, fontScale } = useWindowDimensions();
  const spaciousDay = !isDesktopWeb && width >= 360;
  // Keep the date controls reachable without crowding out the list at large text sizes.
  const pinWeek = !isDesktopWeb && activeFilter === 'Pass' && passView === 'all'
    && !showOnboardingBack && height >= 600 && width >= 320 && fontScale <= 1.15
    && (users[currentUserId]?.membership.length ?? 0) <= 1;
  const agendaList = React.useRef<ScrollView>(null);
  React.useEffect(() => {
    if (pinWeek) agendaList.current?.scrollTo({ y: 0, animated: false });
  }, [pinWeek, selectedAgendaDate]);
  const canScrollDates = dateStripWidth > 0 && activeDays.length * (isDesktopWeb ? space.touchTarget : MOBILE_DAY_TARGET) > dateStripWidth;
  const revealSelectedDay = React.useCallback(() => {
    const index = activeDays.findIndex(day => day.isoDate === selectedAgendaDate);
    if (index >= 5) dateStrip.current?.scrollToEnd({ animated: false });
    else if (index < 2) dateStrip.current?.scrollTo({ x: 0, animated: false });
  }, [activeDays, selectedAgendaDate]);
  React.useEffect(revealSelectedDay, [revealSelectedDay, dateStripWidth]);
  React.useEffect(() => {
    if (selectedAgendaDate && activeDays.length && !activeDays.some(day => day.isoDate === selectedAgendaDate)) {
      setSelectedAgendaDate(activeDays[0].isoDate);
    }
  }, [activeDays, selectedAgendaDate]);

  const upcomingDayGroups = React.useCallback(
    (mode: PassView) =>
      groupedDays
        .filter((day) => {
          if (day.isoDate < todayIso) return false;
          if (mode === 'mine') {
            return day.assignments.some(
              (assignment) => assignment.assigneeId === currentUserId && assignment.status !== 'open',
            );
          }
          if (mode === 'open') {
            return day.assignments.some((assignment) => assignment.status === 'open');
          }
          return true;
        })
        .slice(0, 7),
    [groupedDays, todayIso, currentUserId],
  );

  const openDays = React.useMemo(() => upcomingDayGroups('open'), [upcomingDayGroups]);
  const openPassCount = openDays.reduce(
    (count, day) => count + day.assignments.filter(item => item.status === 'open').length, 0,
  );
  const visiblePassDays = React.useMemo(
    () => passView === 'all' ? activeDays : passView === 'open' ? openDays : upcomingDayGroups('mine'),
    [activeDays, openDays, passView, upcomingDayGroups],
  );

  const regularDays = React.useMemo<RegularDayView[]>(() => {
    const defaultPasses = users[currentUserId]?.defaultPasses ?? [];
    const selectedIso =
      focusDate && visiblePassDays.some((day) => day.isoDate === focusDate)
        ? focusDate
        : visiblePassDays.find((day) => day.isoDate === todayIso)?.isoDate ??
          visiblePassDays[0]?.isoDate;

    return visiblePassDays.map((day) => {
      const sortedAssignments = sortAssignments(day.assignments);
      const weekdayIndex = weekdayIndexFromDate(day.date);
      const eventsForDay = dayEventsByDate.get(day.isoDate) ?? [];
      const arenaBookingsForDay = arenaBookingsByDateMap.get(day.isoDate) ?? [];
      const arenaStatusesForDay = arenaStatusByDateMap.get(day.isoDate) ?? [];
      const arenaEvents: { id: string; label: string; color: string }[] = [];
      if (arenaBookingsForDay.length > 0) {
        arenaEvents.push({
          id: `arena-bookings-${day.isoDate}`,
          label:
            arenaBookingsForDay.length === 1
              ? 'Ridhus bokat'
              : `Ridhus bokat · ${arenaBookingsForDay.length}`,
          color: arenaEventColors.booking,
        });
      }
      if (arenaStatusesForDay.length > 0) {
        arenaEvents.push({
          id: `arena-status-${day.isoDate}`,
          label: `Ridhus: ${arenaStatusesForDay[0].label}`,
          color: arenaEventColors.status,
        });
      }
      const eventLabels = [
        ...eventsForDay.map((event) => formatPassNote(event.label) ?? event.label),
        ...arenaEvents.map((event) => event.label),
      ];

      const slots: RegularSlot[] = sortedAssignments.map((assignment) => {
        const formattedNote = formatPassNote(assignment.note, assignment.status);
        const noteHidden = formattedNote && eventLabels.includes(formattedNote);
        const isMine = assignment.assigneeId === currentUserId;
        const isMissed = assignment.status !== 'completed' && assignment.date < todayIso;
        const endTime = derived.getAssignmentEndTime(assignment);
        const timeLabel = endTime ? `${assignment.time}–${endTime}` : assignment.time;
        return {
          id: assignment.id,
          templateId: assignment.templateId,
          label: assignment.label,
          icon: slotIconMap[assignment.slot],
          color: slotColorMap[assignment.slot],
          note: noteHidden ? undefined : formattedNote,
          assignedTo: assignment.assigneeId
            ? assignment.assigneeId === currentUserId
              ? 'Du'
              : users[assignment.assigneeId]?.name ?? undefined
            : undefined,
          isMine,
          isDefault: isMine
            ? assignment.templateId
              ? assignment.assignedVia === 'default'
              : isDefaultForUser(defaultPasses, weekdayIndex, assignment.slot)
            : false,
          assignedVia: assignment.assignedVia,
          time: timeLabel,
          status: assignment.status,
          slotType: assignment.slot,
          isMissed,
        };
      });

      const dayEventViews = [
        ...eventsForDay.map((event) => ({
          id: event.id,
          label: formatPassNote(event.label) ?? event.label,
          color: dayEventColorMap[event.tone] ?? palette.secondaryText,
        })),
        ...arenaEvents,
      ];

      return {
        id: day.isoDate,
        day: formatShortWeekday(day.date),
        date: formatDayNumber(day.date),
        selected: selectedIso ? day.isoDate === selectedIso : undefined,
        slots,
        openSlots: sortedAssignments.filter((assignment) => assignment.status === 'open').length,
        mineSlots: sortedAssignments.filter(
          (assignment) => assignment.assigneeId === currentUserId && assignment.status !== 'open',
        ).length,
        openAssignments: sortedAssignments.filter((assignment) => assignment.status === 'open'),
        events: dayEventViews,
      };
    });
  }, [
    palette.secondaryText,
    visiblePassDays,
    users,
    dayEventsByDate,
    currentUserId,
    todayIso,
    focusDate,
    arenaBookingsByDateMap,
    arenaStatusByDateMap,
    derived,
  ]);

  const visibleRegularDays = React.useMemo(() => {
    if (passView === 'mine') {
      return regularDays.filter((day) => day.mineSlots > 0);
    }
    if (passView === 'open') {
      return regularDays.filter((day) => day.openSlots > 0);
    }
    return selectedAgendaDate ? regularDays.filter(day => day.id === selectedAgendaDate) : regularDays;
  }, [passView, regularDays, selectedAgendaDate]);

  const mobileAgenda = !isDesktopWeb && activeFilter === 'Pass' && passView === 'all';
  const selectedDay = mobileAgenda && selectedAgendaDate ? visibleRegularDays[0] : undefined;
  const emptyWeek = mobileAgenda && !hydrating && regularDays.length > 0 && regularDays.every(day => !day.slots.length);
  const emptyDay = !emptyWeek && selectedDay && !selectedDay.slots.length;
  const defaultDate = selectedAgendaDate ?? activeDays.find(day => day.isoDate === todayIso)?.isoDate ?? activeDays[0]?.isoDate;
  const agendaDays = React.useMemo(() => {
    if (emptyWeek) return visibleRegularDays.filter(day => day.events.length);
    if (!emptyDay || !selectedDay) return visibleRegularDays;
    const scheduled = regularDays.filter(day => day.slots.length);
    const upcoming = scheduled.filter(day => day.id >= todayIso);
    // Keep visits and arena notices on the selected day, even without shifts.
    return [...(selectedDay.events.length ? [selectedDay] : []), ...(upcoming.length ? upcoming : scheduled)];
  }, [emptyDay, emptyWeek, regularDays, selectedDay, todayIso, visibleRegularDays]);
  const selectedCategory = competitionCategories[categoryIndex];
  const weekRangeLabel = activeWeek ? formatWeekRange(activeWeek.start, activeWeek.end) : '';
  const weekNumber = activeWeek ? getISOWeekNumber(activeWeek.start) : undefined;
  const canGoPreviousWeek = Boolean(activeWeek);
  const canGoNextWeek = Boolean(activeWeek);

  const dateOptions = React.useMemo(
    () =>
      generateDateOptions(groupedDays, {
        includeDates: assignmentModal.date ? [assignmentModal.date] : undefined,
      }),
    [groupedDays, assignmentModal.date],
  );

  const openArenaModal = React.useCallback(() => {
    arenaRequestIdRef.current = generateId();
    setArenaSaveError(null);
    setArenaForm({
      date: stockholmScheduleNow().slice(0, 10),
      startTime: '',
      endTime: '',
      purpose: '',
      note: '',
    });
    setArenaModalVisible(true);
  }, []);

  const openDayEventModal = React.useCallback(() => {
    dayEventRequestIdRef.current = generateId();
    setNoticeSaveError(null);
    setDayEventForm({
      date: toISODate(new Date()),
      label: '',
      tone: 'info',
    });
    setDayEventModalVisible(true);
  }, []);

  const startRideLog = React.useCallback((ride?: PlannedRide) => {
    rideLogRequestIdRef.current = generateId();
    setRideLogSaveError(null);
    setLinkedRideId(ride?.id ?? null);
    setSeparateRide(false);
    setRideLogForm({
      date: ride?.date ?? todayIso,
      horseId: ride?.horseId ?? activeHorses[0]?.id ?? '',
      rideTypeId: ride?.rideTypeId ?? activeRideTypes[0]?.id ?? '',
      length: '',
      note: ride?.note ?? '',
    });
    setRideLogModalVisible(true);
  }, [activeHorses, activeRideTypes, todayIso]);
  const openRideLogModal = React.useCallback(() => startRideLog(), [startRideLog]);

  const openArenaStatusModal = React.useCallback((label?: string) => {
    arenaStatusRequestIdRef.current = generateId();
    setNoticeSaveError(null);
    setArenaStatusForm({
      date: stockholmScheduleNow().slice(0, 10),
      label: label ?? 'Harvat',
      startTime: '',
      endTime: '',
    });
    setArenaStatusModalVisible(true);
  }, []);

  const handleCreateSlot = React.useCallback(() => {
    setAssignmentModal({ visible: true, mode: 'create', date: selectedAgendaDate ?? (isDesktopWeb ? undefined : defaultDate) });
  }, [defaultDate, isDesktopWeb, selectedAgendaDate]);

  const openRecurringModal = React.useCallback(() => {
    setRecurringForm(buildRecurringDefaults());
    setRecurringSaveError(null);
    setRecurringModalVisible(true);
  }, [buildRecurringDefaults]);

  const toggleRecurringWeekday = React.useCallback((weekday: WeekdayIndex) => {
    setRecurringForm((prev) => {
      const exists = prev.weekdays.includes(weekday);
      const nextWeekdays = exists
        ? prev.weekdays.filter((day) => day !== weekday)
        : [...prev.weekdays, weekday].sort((a, b) => a - b);
      return { ...prev, weekdays: nextWeekdays };
    });
  }, []);

  const handleCreateRecurringAssignments = React.useCallback(() => {
    const submittedForm = recurringForm;
    setRecurringSaveError(null);
    const startTime = recurringForm.startTime.trim();
    const endTime = recurringForm.endTime.trim();
    if (endTime && !isValidTime(endTime)) {
      setRecurringSaveError('Ange en giltig sluttid i formatet HH:MM (00:00–23:59).');
      return;
    }
    const enteredCount = recurringForm.slotsCount.trim();
    const slotsCount = enteredCount ? Number(enteredCount) : 1;
    if ((enteredCount && !/^\d+$/.test(enteredCount)) || !Number.isFinite(slotsCount)
      || !Number.isInteger(slotsCount) || slotsCount < 1 || slotsCount > MAX_RECURRING_ASSIGNMENTS_PER_BATCH) {
      setRecurringSaveError(`Ange ett helt antal pass mellan 1 och ${MAX_RECURRING_ASSIGNMENTS_PER_BATCH}.`);
      return;
    }
    const durationMinutes = endTime
      ? calculateDurationMinutes(startTime, endTime)
      : null;
    if (endTime && durationMinutes === null) {
      setRecurringSaveError(isValidTime(startTime)
        ? 'Sluttiden måste vara efter starttiden.'
        : 'Ange en giltig starttid i formatet HH:MM.');
      return;
    }
    const payload: CreateRecurringAssignmentsInput = {
      dateFrom: recurringForm.dateFrom,
      dateTo: recurringForm.dateTo,
      weekdays: recurringForm.weekdays,
      startTime,
      durationMinutes: durationMinutes ?? undefined,
      title: recurringForm.title,
      slotsCount,
      assignToCurrentUser: recurringForm.assignToMe,
    };
    setRecurringModalVisible(false);
    void actions.createRecurringAssignments(payload).then((result) => {
      if (result.success) {
        const created = result.data?.createdCount ?? 0;
        const skipped = result.data?.skippedCount ?? 0;
        const skippedLabel = skipped ? `, hoppade över ${skipped}` : '';
        toast.showToast(`Skapade ${created} pass${skippedLabel}.`, 'success');
        return;
      }
      setRecurringForm(submittedForm);
      setRecurringSaveError(result.reason);
      setRecurringModalVisible(true);
      toast.showToast(result.reason, 'error');
    });
  }, [actions, recurringForm, toast]);

  const handleOpenProfile = React.useCallback(() => {
    router.push({ pathname: '/(tabs)/profile', params: { section: 'availability' } });
  }, [router]);

  const handleOpenRideTypes = React.useCallback(() => {
    router.push('/(onboarding)/ride-types');
  }, [router]);

  const handleCategoryToggle = React.useCallback(() => {
    setCategoryIndex((prev) => (prev + 1) % competitionCategories.length);
  }, []);

  const handleClaimAssignment = React.useCallback(
    async (assignmentId?: string, fallback?: { date: string; slot?: AssignmentSlot }) => {
      if (assignmentId) {
        if (claimingAssignmentIds.has(assignmentId)) {
          return;
        }
        setClaimingAssignmentIds((current) => new Set(current).add(assignmentId));
        try {
          const result = await actions.claimAssignment(assignmentId);
          if (result.success && result.data) {
            toast.showToast(`${result.data.label} ${result.data.time} är nu ditt.`, 'success');
          } else if (!result.success) {
            toast.showToast(result.reason, 'error');
          }
        } finally {
          setClaimingAssignmentIds((current) => {
            const next = new Set(current);
            next.delete(assignmentId);
            return next;
          });
        }
        return;
      }

      if (fallback) {
        setAssignmentModal({
          visible: true,
          mode: 'create',
          date: fallback.date,
          slot: fallback.slot,
        });
      }
    },
    [actions, claimingAssignmentIds, toast],
  );

  const handleEditAssignment = React.useCallback(
    (assignmentId: string) => {
      const assignment = assignments.find((item) => item.id === assignmentId);
      if (!assignment) {
        toast.showToast('Passet kunde inte hittas.', 'error');
        return;
      }

      if (assignment.templateId) { router.push({ pathname: '/season-schedule', params: { assignmentId } }); return; }
      setAssignmentModal({
        visible: true,
        mode: 'edit',
        assignmentId,
        date: assignment.date,
        slot: assignment.slot,
        label: assignment.label,
        time: assignment.time,
        note: stripAssignmentNoteMetadata(assignment.note),
        assignToMe: assignment.assigneeId === currentUserId && assignment.status === 'assigned',
        assigneeId: assignment.assigneeId,
      });
    },
    [assignments, currentUserId, router, toast],
  );

  const handlePrevWeek = React.useCallback(() => {
    if (!activeWeek) return;
    const target = new Date(activeWeek.start);
    target.setDate(target.getDate() - 7);
    const targetDate = toISODate(target);
    setWeekNavigation({ scope: weekNavigationScope, date: targetDate });
    setSelectedAgendaDate(targetDate);
  }, [activeWeek, weekNavigationScope]);

  const handleNextWeek = React.useCallback(() => {
    if (!activeWeek) return;
    const target = new Date(activeWeek.start);
    target.setDate(target.getDate() + 7);
    const targetDate = toISODate(target);
    setWeekNavigation({ scope: weekNavigationScope, date: targetDate });
    setSelectedAgendaDate(targetDate);
  }, [activeWeek, weekNavigationScope]);

  const handlePrevMonth = React.useCallback(() => {
    setMonthCursor((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1));
  }, []);

  const handleNextMonth = React.useCallback(() => {
    setMonthCursor((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1));
  }, []);

  const handleSelectMonthDate = React.useCallback((isoDate: string) => {
    setWeekNavigation({ scope: weekNavigationScope, date: isoDate });
    setSelectedAgendaDate(isoDate);
    setShowMonthView(false);
  }, [weekNavigationScope]);

  const handleCreateAssignment = React.useCallback(
    async (input: CreateAssignmentInput) => {
      const result = await actions.createAssignment(input);
      if (result.success && result.data) {
        const message = result.data.assigneeId
          ? `${result.data.label} ${result.data.time} tilldelades ${result.data.assigneeId === currentUserId ? 'dig' : users[result.data.assigneeId]?.name ?? 'medlemmen'}.`
          : `${result.data.label} ${result.data.time} finns nu som ledigt pass.`;
        toast.showToast(message, 'success');
      }
      return result;
    },
    [actions, toast, currentUserId, users],
  );

  const handleUpdateAssignment = React.useCallback(
    async (input: UpdateAssignmentInput) => {
      const result = await actions.updateAssignment(input);
      if (result.success && result.data) {
        toast.showToast(`${result.data.label} ${result.data.time} uppdaterades.`, 'success');
      }
      return result;
    },
    [actions, toast],
  );

  const handleDeleteAssignment = React.useCallback(
    async (assignmentId: string) => {
      const result = await actions.deleteAssignment(assignmentId);
      if (result.success) {
        toast.showToast('Passet togs bort.', 'success');
      }
      return result;
    },
    [actions, toast],
  );

  const handleAssignmentStatus = React.useCallback(
    async (assignmentId: string, action: 'complete' | 'decline') => {
      if (savingAssignmentIdsRef.current.has(assignmentId)) return;
      savingAssignmentIdsRef.current.add(assignmentId);
      setSavingAssignmentIds(new Set(savingAssignmentIdsRef.current));
      setAssignmentSaveErrors((current) => ({ ...current, [assignmentId]: '' }));
      try {
        const result = await (action === 'complete'
          ? actions.completeAssignment(assignmentId)
          : actions.declineAssignment(assignmentId));
        if (result.success) {
          toast.showToast(action === 'complete' ? 'Markerat som klart.' : 'Passet släpptes och blev ledigt.', 'success');
        } else {
          setAssignmentSaveErrors((current) => ({ ...current, [assignmentId]: result.reason }));
          toast.showToast(result.reason, 'error');
        }
      } finally {
        savingAssignmentIdsRef.current.delete(assignmentId);
        setSavingAssignmentIds(new Set(savingAssignmentIdsRef.current));
      }
    },
    [actions, toast],
  );

  // Keep the route in sync so a repeated shortcut can override a manual choice.
  const selectPassView = React.useCallback((next: PassView) => {
    router.setParams({ section: 'pass', view: next });
  }, [router]);

  const passFilters = (
    <View style={[styles.passViewGroup, !isDesktopWeb && styles.mobileFilters]}>
      {passViewOptions.map(option => <TouchableOpacity key={option.id} onPress={() => { setFilterOpen(false); selectPassView(option.id); }}
        style={[styles.passViewButton, !isDesktopWeb && styles.mobilePassButton, isDesktopWeb && option.id === passView && styles.passViewButtonActive]} activeOpacity={0.8}
        accessibilityRole="button" accessibilityLabel={option.label} accessibilityState={{ selected: option.id === passView }}
        {...(Platform.OS === 'web' ? { 'aria-pressed': option.id === passView } : {})}>
        {!isDesktopWeb && <View pointerEvents="none" style={[styles.mobileActiveFilter, option.id === passView ? soft.chipActive : soft.chip]} />}
        <Text style={[styles.passViewText, option.id === passView && (isDesktopWeb ? styles.passViewTextActive : soft.chipLabel)]}>
          {option.label}{option.id === 'open' ? ` (${openPassCount})` : ''}
        </Text>
      </TouchableOpacity>)}
    </View>
  );

  const fixedPasses = (
    <TouchableOpacity style={[styles.recurringButton, !isDesktopWeb && styles.recurringMobile]} onPress={() => router.push('/season-schedule')} accessibilityRole="button" accessibilityLabel="Fasta pass">
      {isDesktopWeb && <Feather name="calendar" size={16} color={palette.primaryText} />}
      <Text style={styles.recurringButtonText}>Fasta pass</Text>
    </TouchableOpacity>
  );
  const legend = activeFilter === 'Pass' && legendExpanded && (
    <View style={[styles.legendCard, isDesktopWeb && styles.legendCardDesktop]}>
      {legendItems.map((item) => (
        <View key={item.label} style={styles.legendItem}>
          <CalendarLegendIcon id={item.id} color={item.color} />
          <Text style={styles.legendLabel}>{item.label}</Text>
        </View>
      ))}
    </View>
  );
  const planningTools = (
    <View style={[styles.recurringRow, isDesktopWeb ? styles.recurringRowDesktop : styles.mobileTools]}>
      {!isDesktopWeb && fixedPasses}
      <TouchableOpacity
        style={styles.legendToggle}
        onPress={() => setLegendExpanded((expanded) => !expanded)}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel="Färgförklaring"
        accessibilityState={{ expanded: legendExpanded }}
        aria-expanded={legendExpanded}
      >
        <Feather name="info" size={15} color={palette.secondaryText} />
        <Text style={styles.legendToggleText}>Färgförklaring</Text>
        <Feather name={legendExpanded ? 'chevron-up' : 'chevron-down'} size={14} color={palette.secondaryText} />
      </TouchableOpacity>
      {canManageAssignments ? (
        <TouchableOpacity
          style={styles.recurringButton}
          onPress={openRecurringModal}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel="Skapa återkommande pass"
        >
          <Feather name="repeat" size={14} color={palette.primary} />
          <Text style={styles.recurringButtonText}>Återkommande pass</Text>
        </TouchableOpacity>
      ) : null}
      {canManageAssignments ? (
        <TouchableOpacity
          style={styles.recurringButton}
          onPress={() => setSeriesEditor({})}
          accessibilityRole="button"
          accessibilityLabel="Redigera återkommande pass"
        >
          <Feather name="edit-3" size={14} color={palette.primary} />
          <Text style={styles.recurringButtonText}>Redigera serier</Text>
        </TouchableOpacity>
      ) : null}

      {!isDesktopWeb && legend}
    </View>
  );
  const filterLabel = passViewOptions.find(option => option.id === passView)?.label;
  const planningRow = (
    <View style={[styles.planningRow, !isDesktopWeb && styles.planningRowMobile]}>
      {isDesktopWeb ? fixedPasses : <>
        {emptyDay && selectedDay && (
          <Text style={{ marginRight: 'auto', fontFamily: theme.fonts.regular, fontSize: 14, color: soft.muted }}>
            Inga pass {new Date(`${selectedDay.id}T12:00:00`).toLocaleDateString('sv-SE', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/\./g, '')}
          </Text>
        )}
        {selectedDay && selectedDay.slots.length > 0 && (
          <View style={{ flex: 1 }}>
            <Text style={styles.mobileDayTitle}>{selectedDay.day} {selectedDay.date}</Text>
            <Text style={styles.weekSubtitle}>{selectedDay.openSlots ? `${selectedDay.openSlots} ${selectedDay.openSlots === 1 ? 'ledigt' : 'lediga'}` : 'Alla pass täckta'}</Text>
          </View>
        )}
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Filtrera pass"
          accessibilityValue={{ text: filterLabel }}
          accessibilityState={{ expanded: filterOpen }} onPress={() => setFilterOpen(true)} style={styles.recurringButton}>
          <Text style={styles.recurringButtonText}>{filterLabel}{passView === 'open' ? ` (${openPassCount})` : ''}</Text>
          <Feather name="chevron-down" size={15} color={palette.primary} />
        </TouchableOpacity>
        {filterOpen && <MobileSheet title="Filtrera pass" onClose={() => setFilterOpen(false)}>{passFilters}</MobileSheet>}
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Planera"
          accessibilityState={{ expanded: planningOpen }} aria-expanded={planningOpen}
          onPress={() => setPlanningOpen(value => !value)}
          style={[styles.recurringButton, width < 360 && { paddingHorizontal: 0, gap: 4 }]}>
          <Text style={styles.recurringButtonText}>Planera</Text>
          <Feather name={planningOpen ? 'chevron-up' : 'chevron-down'} size={15} color={palette.primary} />
        </TouchableOpacity>
      </>}
    </View>
  );

  const passEmptyState = React.useMemo<EmptyStateConfig>(() => {
    if (passView === 'mine') {
      return {
        title: 'Inga pass på dig ännu',
        body: canManageAssignments
          ? 'Skapa pass i schemat. Standardpass hjälper sedan till att fördela dem.'
          : 'Välj standardpass i profilen. Stallansvarig behöver först skapa passen i schemat.',
        actions: [
          canManageAssignments
            ? { label: 'Skapa pass', onPress: handleCreateSlot, variant: 'primary' }
            : { label: 'Ställ in standardpass', onPress: handleOpenProfile, variant: 'primary' },
          { label: 'Se lediga pass', onPress: () => selectPassView('open'), variant: 'secondary' },
        ],
      };
    }

    if (passView === 'open') {
      return {
        title: 'Inga lediga pass',
        body: canManageAssignments
          ? 'Skapa nya pass eller gör pass lediga för bemanning.'
          : 'Inga lediga pass just nu. Kolla hela schemat för att planera.',
        actions: canManageAssignments
          ? [
              { label: 'Skapa pass', onPress: handleCreateSlot, variant: 'primary' },
              { label: 'Visa hela schemat', onPress: () => selectPassView('all'), variant: 'secondary' },
            ]
          : [{ label: 'Visa hela schemat', onPress: () => selectPassView('all'), variant: 'primary' }],
      };
    }

    return {
      title: 'Schemat är tomt',
      body: canManageAssignments
        ? 'Skapa första passet för att komma igång.'
        : 'Stalladmin behöver lägga upp schemat. Under tiden kan du ställa in standardpass.',
      actions: canManageAssignments
        ? [{ label: 'Skapa pass', onPress: handleCreateSlot, variant: 'primary' }]
        : [{ label: 'Ställ in standardpass', onPress: handleOpenProfile, variant: 'primary' }],
    };
  }, [canManageAssignments, handleCreateSlot, handleOpenProfile, passView, selectPassView]);

  const handleCreateArenaBooking = React.useCallback(async () => {
    if (arenaSavingRef.current) return;
    arenaSavingRef.current = true;
    setArenaSaving(true);
    setArenaSaveError(null);
    try {
      const result = await actions.addArenaBooking({ requestId: arenaRequestIdRef.current ?? undefined, ...arenaForm });
      if (result.success) {
        toast.showToast('Ridhusbokning skapad.', 'success');
        setArenaModalVisible(false);
      } else {
        setArenaSaveError(result.reason);
        toast.showToast(result.reason, 'error');
      }
    } finally { arenaSavingRef.current = false; setArenaSaving(false); }
  }, [actions, arenaForm, toast]);

  const handleRemoveArenaBooking = React.useCallback(
    async (bookingId: string) => {
      if (arenaDeletingRef.current) return;
      arenaDeletingRef.current = true;
      try {
        if (!(await confirmAction({ title: 'Avboka ridhustiden?', message: 'Tiden blir ledig för andra i stallet.', confirmLabel: 'Avboka ridhustid', destructive: true }))) return;
        setArenaDeletingId(bookingId);
        setArenaDeleteError(null);
        const result = await actions.removeArenaBooking(bookingId);
        if (result.success) {
          toast.showToast('Bokningen togs bort.', 'success');
        } else {
          setArenaDeleteError({ id: bookingId, reason: result.reason });
          toast.showToast(result.reason, 'error');
        }
      } finally { arenaDeletingRef.current = false; setArenaDeletingId(null); }
    },
    [actions, toast],
  );

  const handleCreateDayEvent = React.useCallback(async () => {
    if (noticeSavingRef.current) return;
    noticeSavingRef.current = true;
    setNoticeSaving(true);
    setNoticeSaveError(null);
    try {
      const result = await actions.addDayEvent({ requestId: dayEventRequestIdRef.current ?? undefined, ...dayEventForm });
      if (result.success) {
        toast.showToast('Händelsen lades till.', 'success');
        setDayEventModalVisible(false);
      } else { setNoticeSaveError(result.reason); toast.showToast(result.reason, 'error'); }
    } finally { noticeSavingRef.current = false; setNoticeSaving(false); }
  }, [actions, dayEventForm, toast]);

  const handleRemoveDayEvent = React.useCallback(async (eventId: string) => {
    if (noticeSavingRef.current) return;
    noticeSavingRef.current = true;
    try {
      if (!(await confirmAction({ title: 'Ta bort händelsen?', confirmLabel: 'Ta bort händelsen', destructive: true }))) return;
      setNoticeSaving(true);
      setNoticeSaveError(null);
      const result = await actions.removeDayEvent(eventId);
      if (result.success) toast.showToast('Händelsen togs bort.', 'success');
      else { setNoticeSaveError(result.reason); toast.showToast(result.reason, 'error'); }
    } finally { noticeSavingRef.current = false; setNoticeSaving(false); }
  }, [actions, toast]);

  const handleQuickArenaStatus = React.useCallback(async (label: string) => {
    if (noticeSavingRef.current) return;
    noticeSavingRef.current = true;
    setNoticeSaving(true);
    setNoticeSaveError(null);
    const date = stockholmScheduleNow().slice(0, 10);
    const key = `${currentStableId}:${date}:${label}`;
    const requestId = quickStatusRequestIdsRef.current.get(key) ?? generateId();
    quickStatusRequestIdsRef.current.set(key, requestId);
    try {
      const result = await actions.addArenaStatus({ requestId, date, label });
      if (result.success) {
        quickStatusRequestIdsRef.current.delete(key);
        toast.showToast(`${label} markerat.`, 'success');
      } else { setNoticeSaveError(result.reason); toast.showToast(result.reason, 'error'); }
    } finally { noticeSavingRef.current = false; setNoticeSaving(false); }
  }, [actions, currentStableId, toast]);

  const handleCreateArenaStatus = React.useCallback(async () => {
    if (noticeSavingRef.current) return;
    const { date, startTime, endTime } = arenaStatusForm;
    let label = arenaStatusForm.label.trim();
    if (closingArena) {
      label = 'Stängt';
      if (startTime || endTime) {
        if (!isValidTime(startTime) || !isValidTime(endTime) || startTime >= endTime) {
          setNoticeSaveError('Ange start och slut i formatet HH:MM med sluttiden efter start, eller lämna båda tomma.');
          return;
        }
        label = `Stängt ${startTime}–${endTime}`;
      }
    } else if (/^stängt\s/i.test(label)) {
      setNoticeSaveError('Välj statusen Stängt och ange tiderna i fälten som visas.');
      return;
    }
    noticeSavingRef.current = true;
    setNoticeSaving(true);
    setNoticeSaveError(null);
    try {
      const result = await actions.addArenaStatus({ requestId: arenaStatusRequestIdRef.current ?? undefined, date, label });
      if (result.success) {
        toast.showToast('Ridhusstatus uppdaterad.', 'success');
        setArenaStatusModalVisible(false);
      } else { setNoticeSaveError(result.reason); toast.showToast(result.reason, 'error'); }
    } finally { noticeSavingRef.current = false; setNoticeSaving(false); }
  }, [actions, arenaStatusForm, closingArena, toast]);

  const handleRemoveArenaStatus = React.useCallback(async (statusId: string) => {
    if (noticeSavingRef.current) return;
    noticeSavingRef.current = true;
    try {
      if (!(await confirmAction({ title: 'Ta bort ridhusstatus?', confirmLabel: 'Ta bort ridhusstatus', destructive: true }))) return;
      setNoticeSaving(true);
      setNoticeSaveError(null);
      const result = await actions.removeArenaStatus(statusId);
      if (result.success) toast.showToast('Statusen togs bort.', 'success');
      else { setNoticeSaveError(result.reason); toast.showToast(result.reason, 'error'); }
    } finally { noticeSavingRef.current = false; setNoticeSaving(false); }
  }, [actions, toast]);

  const handleCreateRideLog = React.useCallback(async () => {
    if (rideLogSavingRef.current) return;
    if (!canManageRideLogs) {
      toast.showToast('Behörighet saknas för att registrera ridpass.', 'error');
      return;
    }
    rideLogSavingRef.current = true;
    setRideLogSaving(true);
    setRideLogSaveError(null);
    try {
      if (needsRideChoice || (linkedRideId && !linkedRide)) {
        setRideLogSaveError('Kontrollera det planerade passet och välj igen.');
        return;
      }
      const result = linkedRide
        ? await actions.completePlannedRide({ id: linkedRide.id, length: rideLogForm.length, note: rideLogForm.note })
        : await actions.addRideLog({ requestId: rideLogRequestIdRef.current ?? undefined, ...rideLogForm });
      if (result.success) {
        toast.showToast('Ridpass registrerat.', 'success');
        setRideLogModalVisible(false);
      } else {
        setRideLogSaveError(result.reason);
        toast.showToast(result.reason, 'error');
      }
    } finally { rideLogSavingRef.current = false; setRideLogSaving(false); }
  }, [actions, canManageRideLogs, linkedRide, linkedRideId, needsRideChoice, rideLogForm, toast]);

  const handleRemoveRideLog = React.useCallback(
    async (rideLogId: string) => {
      if (rideLogDeletingRef.current) return;
      if (!canManageRideLogs) {
        toast.showToast('Behörighet saknas för att ta bort ridpass.', 'error');
        return;
      }
      rideLogDeletingRef.current = true;
      try {
        if (!(await confirmAction({ title: 'Ta bort registrerat ridpass?', message: 'Registreringen tas bort från hästens ridlogg.', confirmLabel: 'Ta bort ridpass', destructive: true }))) return;
        setRideLogDeletingId(rideLogId);
        setRideLogDeleteError(null);
        const result = await actions.removeRideLog(rideLogId);
        if (result.success) {
          toast.showToast('Ridpass borttaget.', 'success');
        } else {
          setRideLogDeleteError({ id: rideLogId, reason: result.reason });
          toast.showToast(result.reason, 'error');
        }
      } finally { rideLogDeletingRef.current = false; setRideLogDeletingId(null); }
    },
    [actions, canManageRideLogs, toast],
  );

  const headerAction = React.useMemo(() => {
    if (activeFilter === 'Pass') {
      if (!canManageAssignments) {
        return null;
      }
      return { label: 'Nytt pass', onPress: handleCreateSlot, disabled: false };
    }
    if (activeFilter === 'Riddagar') {
      if (!canManageRideLogs) {
        return null;
      }
      const hasRideOptions = activeRideTypes.length > 0 && activeHorses.length > 0;
      return hasRideOptions ? { label: 'Registrera', onPress: openRideLogModal, disabled: false } : null;
    }
    if (activeFilter === 'Ridhus') {
      if (!canManageArenaBookings) {
        return null;
      }
      return { label: 'Ny bokning', onPress: openArenaModal, disabled: false };
    }
    return null;
  }, [
    activeFilter,
    activeHorses.length,
    activeRideTypes.length,
    canManageAssignments,
    canManageArenaBookings,
    canManageRideLogs,
    handleCreateSlot,
    openArenaModal,
    openRideLogModal,
  ]);

  if (hydrating) {
    return (
      <LinearGradient colors={isDesktopWeb ? gradients.dashboard : soft.background} locations={isDesktopWeb ? [0, 0.18, 1] : [0, 0.1, 0.24, 1]} style={styles.background}>
        <SafeAreaView edges={showOnboardingBack ? undefined : ['top', 'left', 'right']} style={styles.safeArea}>
          <ScreenHeader
            compact={!isDesktopWeb}
            style={[styles.pageHeader, isDesktopWeb && styles.pageHeaderDesktop]}
            showLogo={false}
              title="Schema"
          />
          <View style={styles.loadingContainer}>
            <ActivityIndicator color={palette.primary} />
          </View>
        </SafeAreaView>
      </LinearGradient>
    );
  }

  const mobileGutter = { paddingHorizontal: 16 };
  const categories = (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={!isDesktopWeb && { flexGrow: 0 }} contentContainerStyle={[styles.categoryRow, !isDesktopWeb && styles.categoryRowMobile]}>
      {filters.map(label => {
        const active = label === activeFilter;
        return (
          <TouchableOpacity key={label} onPress={() => router.setParams({ section: filterSections[label], view: passView })} activeOpacity={0.8}
            style={[styles.categoryButton, !isDesktopWeb && styles.categoryButtonMobile, active && isDesktopWeb && styles.categoryButtonActive]}
            accessibilityRole="button" accessibilityLabel={filterLabels[label]} accessibilityState={{ selected: active }}
            {...(Platform.OS === 'web' ? { 'aria-pressed': active } : {})}>
            {active && !isDesktopWeb && <View pointerEvents="none" style={[styles.mobileActiveFilter, soft.tab]} />}
            <Text style={[styles.categoryText, !isDesktopWeb && styles.categoryTextMobile, !isDesktopWeb && !active && { color: soft.tabMuted }, active && styles.categoryTextActive]}>{filterLabels[label]}</Text>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
  const weekRow = (
    <View style={[styles.weekRow, !isDesktopWeb && styles.mobileWeek, !isDesktopWeb && !spaciousDay && { gap: 0, marginHorizontal: -8 }]}>
      <TouchableOpacity
        style={[styles.weekButton, !isDesktopWeb && styles.mobileWeekButton, !canGoPreviousWeek && styles.weekButtonDisabled]}
        onPress={handlePrevWeek}
        disabled={!canGoPreviousWeek}
        accessibilityRole="button"
        accessibilityLabel="Föregående vecka"
        accessibilityState={{ disabled: !canGoPreviousWeek }}
      >
        <Ionicons name="chevron-back-outline" size={20} color={palette.primaryText} />
      </TouchableOpacity>
      <View style={[styles.weekTitleBlock, !isDesktopWeb && styles.mobileWeekTitle]}>
        <Text style={[styles.weekTitle, !isDesktopWeb && { fontSize: 14, lineHeight: 18 }]}>
          {weekNumber ? `Vecka ${weekNumber}` : 'Veckoschema'}
        </Text>
        {!isDesktopWeb && width >= 390 && selectedAgendaDate === todayIso && <Text style={styles.weekSubtitle}>·</Text>}
        {weekRangeLabel ? <Text style={[styles.weekSubtitle, !isDesktopWeb && { textAlign: 'center' }]}>{weekRangeLabel}</Text> : null}
      </View>
      <TouchableOpacity
        style={[styles.weekButton, !isDesktopWeb && styles.mobileWeekButton, !canGoNextWeek && styles.weekButtonDisabled]}
        onPress={handleNextWeek}
        disabled={!canGoNextWeek}
        accessibilityRole="button"
        accessibilityLabel="Nästa vecka"
        accessibilityState={{ disabled: !canGoNextWeek }}
      >
        <Ionicons name="chevron-forward-outline" size={20} color={palette.primaryText} />
      </TouchableOpacity>
      {!isDesktopWeb && selectedAgendaDate !== todayIso && (
        <TouchableOpacity style={[styles.textControl, soft.pill, { minWidth: 44, justifyContent: 'center' }]}
          onPress={() => handleSelectMonthDate(todayIso)} accessibilityRole="button" accessibilityLabel="Gå till idag">
          <Text style={{ color: soft.link, fontFamily: theme.fonts.medium }}>Idag</Text>
        </TouchableOpacity>
      )}
      {!isDesktopWeb ? (
        <TouchableOpacity style={[styles.textControl, !isDesktopWeb && { minWidth: 44, justifyContent: 'center' }]} onPress={() => setSelectedAgendaDate(null)} accessibilityRole="button" accessibilityLabel="Visa hela veckan">
          <Text style={styles.recurringButtonText}>Hela veckan</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
  const datePanel = (
    <View style={[styles.datePanel, !isDesktopWeb && [soft.field, styles.datePanelMobile, width < 348 && { marginHorizontal: -10, paddingHorizontal: 0 }]]}>
      <ScrollView ref={dateStrip} horizontal showsHorizontalScrollIndicator={false}
        onLayout={event => setDateStripWidth(event.nativeEvent.layout.width)}
        onContentSizeChange={revealSelectedDay} contentContainerStyle={[styles.dateStrip, !isDesktopWeb && { justifyContent: 'space-between' }, !isDesktopWeb && canScrollDates && { gap: 4 }]}>
        {activeDays.map(day => {
          const active = day.isoDate === selectedAgendaDate;
          return <TouchableOpacity key={day.isoDate} style={[styles.dateButton, !isDesktopWeb && styles.dateButtonMobile]}
            onPress={() => setSelectedAgendaDate(day.isoDate)} activeOpacity={0.8}
            accessibilityRole="button" accessibilityLabel={`Visa ${day.isoDate}`} accessibilityState={{ selected: active }}
              {...(!isDesktopWeb && Platform.OS === 'web' ? { 'aria-pressed': active } : {})}>
            <View pointerEvents="none" style={[styles.dateSurface, !isDesktopWeb && styles.mobileDate, active && styles.dateButtonActive, active && !isDesktopWeb && { backgroundColor: theme.brand.tint, borderRadius: 22 }]} />
            <Text style={[styles.dateWeekday, active && styles.dateActiveText, active && !isDesktopWeb && { color: palette.inverseText }]}>{formatShortWeekday(day.date)}</Text>
            <Text style={[styles.dateNumber, !isDesktopWeb && styles.mobileNumber, active && styles.dateActiveText, active && !isDesktopWeb && { color: palette.inverseText }]}>{day.date.getDate()}</Text>
            <View style={[styles.dateDot, !isDesktopWeb && { marginTop: 4 }, day.assignments.length > 0 && (active ? styles.dateDotSelected : styles.dateDotScheduled), active && !isDesktopWeb && day.assignments.length > 0 && { backgroundColor: '#FFFFFF' }]} />
          </TouchableOpacity>;
        })}
      </ScrollView>
      {isDesktopWeb || canScrollDates ? <View style={styles.dateActions}>
        {isDesktopWeb && <TouchableOpacity style={[styles.textControl, !isDesktopWeb && { minWidth: 44, justifyContent: 'center' }]} onPress={() => setSelectedAgendaDate(null)} accessibilityRole="button" accessibilityLabel="Visa hela veckan">
          <Text style={styles.textControlLabel}>Visa hela veckan</Text>
        </TouchableOpacity>}
        {canScrollDates && (
          <View style={styles.dateHint}>
            <Ionicons name="swap-horizontal-outline" size={16} color={palette.secondaryText} accessible={false} />
            <Text style={styles.dateHintLabel}>Svep för fler dagar</Text>
          </View>
        )}
      </View> : null}
    </View>
  );

  return (
    <LinearGradient colors={isDesktopWeb ? gradients.dashboard : soft.background} locations={isDesktopWeb ? [0, 0.18, 1] : [0, 0.1, 0.24, 1]} style={styles.background}>
      <SafeAreaView edges={showOnboardingBack ? undefined : ['top', 'left', 'right']} style={styles.safeArea}>
        <ScreenHeader
          compact={!isDesktopWeb}
          style={[styles.pageHeader, isDesktopWeb && styles.pageHeaderDesktop]}
          showLogo={false}
          title="Schema"
          primaryAction={!isDesktopWeb && activeFilter === 'Pass' ? headerAction && (
            <HeaderActionButton compact label={headerAction.label} onPress={headerAction.onPress}
              style={{ flexDirection: 'row', gap: 4, paddingHorizontal: 10, minHeight: 44 }}>
              <Feather name="plus" size={16} color={soft.link} />
              <Text style={{ color: soft.link, fontFamily: theme.fonts.medium, fontSize: 14 }}>{headerAction.label}</Text>
            </HeaderActionButton>
          ) : undefined}
          primaryActionLabel={headerAction?.label}
          onPressPrimaryAction={headerAction?.onPress}
          primaryActionDisabled={headerAction?.disabled}
        />
        {!isDesktopWeb ? <StableSwitcher variant="dropdown" /> : null}
        {!isDesktopWeb && refresh.error}
        {showOnboardingBack ? (
          <TouchableOpacity
            style={styles.onboardingBackButton}
            onPress={() => router.replace(safeReturnTo as Href)}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Tillbaka till onboarding"
          >
            <Text style={styles.onboardingBackText}>Tillbaka till onboarding</Text>
          </TouchableOpacity>
        ) : null}
        {pinWeek && (
          <View style={[styles.pinnedWeek, mobileGutter, !spaciousDay && { paddingTop: 0, gap: 0 }]}>
            {categories}
            {weekRow}
            {datePanel}
          </View>
        )}
        <ScrollView
          refreshControl={!isDesktopWeb ? refresh.control : undefined}
          ref={agendaList}
          style={styles.scroll}
          contentContainerStyle={[styles.content, isDesktopWeb ? styles.contentDesktop : [styles.contentMobile, mobileGutter], { paddingBottom: bottomInset }]}
          showsVerticalScrollIndicator={false}
        >
          {isDesktopWeb && <DataSyncStatus />}
          {detailLoadError ? <Text accessibilityRole="alert" style={styles.detailLoadError}>{detailLoadError}</Text> : null}
          {noticeSaveError && !dayEventModalVisible && !arenaStatusModalVisible && <Text accessibilityRole="alert" style={{ color: palette.error }}>{noticeSaveError}</Text>}
          {noticeSaving && !dayEventModalVisible && !arenaStatusModalVisible && <Text style={styles.modalHint}>Sparar…</Text>}
          {isDesktopWeb || showOnboardingBack ? (
            <View style={styles.calendarIntro}>
              <Text style={styles.calendarEyebrow}>{showOnboardingBack ? 'STEG 4 AV 4 · FÖRSTA PASSET' : 'STALLETS KALENDER'}</Text>
              <Text style={styles.calendarHeading}>{showOnboardingBack ? 'Ditt första pass.' : 'En tydlig plan för dagen.'}</Text>
              <Text style={styles.calendarDescription}>{showOnboardingBack ? 'Skapa ett pass och välj vem som ansvarar. Gå sedan tillbaka för att slutföra introduktionen.' : 'Välj vad du vill se och hitta nästa uppgift i schemat.'}</Text>
            </View>
          ) : null}
          {!pinWeek && categories}

          {isDesktopWeb && activeFilter === 'Pass' && planningRow}

          {isDesktopWeb && legend}

          {activeFilter === 'Pass' && isDesktopWeb && showMonthView && passView === 'all' ? (
            <View style={styles.monthSection}>
              <View style={styles.monthHeader}>
                <TouchableOpacity
                  style={styles.monthNavButton}
                  onPress={handlePrevMonth}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="Föregående månad"
                >
                  <Ionicons name="chevron-back-outline" size={20} color={palette.primaryText} />
                </TouchableOpacity>
                <Text style={styles.monthLabel}>{monthLabel}</Text>
                <TouchableOpacity
                  style={styles.monthNavButton}
                  onPress={handleNextMonth}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="Nästa månad"
                >
                  <Ionicons name="chevron-forward-outline" size={20} color={palette.primaryText} />
                </TouchableOpacity>
              </View>
              <View style={styles.monthWeekHeaderRow}>
                <Text style={[styles.monthWeekHeaderLabel, styles.monthWeekHeaderWeekLabel]}>V</Text>
                {WEEKDAY_LABELS.map((label) => (
                  <Text key={label} style={styles.monthWeekHeaderLabel}>
                    {label}
                  </Text>
                ))}
              </View>
              <View style={styles.monthGrid}>
                {monthWeeks.map((week) => (
                  <View key={`${week.weekNumber}-${week.start}`} style={styles.monthWeekRow}>
                    <View style={styles.monthWeekNumber}>
                      <Text style={styles.monthWeekNumberText}>{week.weekNumber}</Text>
                    </View>
                    {week.days.map((day) => {
                      const isoDate = toISODate(day);
                      const isOutside = day.getMonth() !== monthCursor.getMonth();
                      const isToday = isoDate === todayIso;
                      const assignmentsForDay = desktopAssignmentsByDate.get(isoDate) ?? [];
                      const eventsForDay = dayEventsByDate.get(isoDate) ?? [];
                      const visibleAssignments = assignmentsForDay.slice(0, 3);
                      const hiddenCount = Math.max(0, assignmentsForDay.length - visibleAssignments.length);
                      const visibleEvents = eventsForDay.slice(0, 3);

                      return (
                        <View
                          key={isoDate}
                          style={[
                            styles.monthDayCell,
                            isOutside && styles.monthDayCellMuted,
                            isToday && styles.monthDayCellToday,
                          ]}
                        >
                          <TouchableOpacity style={styles.monthDayHeader} onPress={() => handleSelectMonthDate(isoDate)}
                            accessibilityRole="button" accessibilityLabel={`Visa schemat för ${isoDate}`} activeOpacity={0.75}>
                            <Text
                              style={[
                                styles.monthDayNumber,
                                isOutside && styles.monthDayNumberMuted,
                              ]}
                            >
                              {day.getDate()}
                            </Text>
                            {isToday ? (
                              <View style={styles.todayPill}>
                                <Text style={styles.todayPillText}>Idag</Text>
                              </View>
                            ) : null}
                          </TouchableOpacity>
                          {visibleEvents.length > 0 ? (
                            <View style={styles.monthEventRow}>
                              {visibleEvents.map((event) => (
                                <View
                                  key={event.id}
                                  style={[
                                    styles.monthEventDot,
                                    { backgroundColor: dayEventColorMap[event.tone] ?? palette.secondaryText },
                                  ]}
                                />
                              ))}
                              {eventsForDay.length > 3 ? (
                                <Text style={styles.monthEventMore}>+{eventsForDay.length - 3}</Text>
                              ) : null}
                            </View>
                          ) : null}
                          <View style={styles.monthAssignmentList}>
                            {visibleAssignments.map((assignment) => {
                              const assignee = assignment.assigneeId
                                ? users[assignment.assigneeId]?.name ?? 'Tilldelad'
                                : 'Ledigt';
                              const label = `${assignment.label} · ${assignee}`;
                              return (
                                <TouchableOpacity key={assignment.id} style={styles.monthAssignmentRow}
                                  onPress={() => setDetailAssignmentId(assignment.id)} activeOpacity={0.75}
                                  accessibilityRole="button" accessibilityLabel={`Öppna ${assignment.label}, ${assignment.time}, ${assignee}`}>
                                  <View
                                    style={[
                                      styles.monthSlotDot,
                                      { backgroundColor: slotColorMap[assignment.slot] },
                                    ]}
                                  />
                                  <Text
                                    numberOfLines={2}
                                    style={[
                                      styles.monthAssignmentText,
                                      assignment.status === 'open' && styles.monthAssignmentOpen,
                                      assignment.status === 'completed' && styles.monthAssignmentDone,
                                    ]}
                                  >
                                    {label}
                                  </Text>
                                </TouchableOpacity>
                              );
                            })}
                            {hiddenCount > 0 ? (
                              <TouchableOpacity onPress={() => handleSelectMonthDate(isoDate)} accessibilityRole="button" accessibilityLabel={`Visa alla pass den ${isoDate}`}>
                                <Text style={styles.monthMoreText}>+{hiddenCount} till</Text>
                              </TouchableOpacity>
                            ) : null}
                          </View>
                        </View>
                      );
                    })}
                  </View>
                ))}
              </View>
            </View>
          ) : activeFilter === 'Pass' && passView === 'all' ? (
            !pinWeek && weekRow
          ) : activeFilter === 'Pass' ? (
            <View style={styles.listHeaderRow}>
              <View>
                <Text style={styles.weekTitle}>Kommande dagar</Text>
                <Text style={styles.weekSubtitle}>
                  {passView === 'mine'
                    ? 'Pass som står på dig'
                    : 'Pass som saknar ansvarig'}
                </Text>
              </View>
              <TouchableOpacity
                style={[styles.listHeaderAction, !isDesktopWeb && { minHeight: 44 }]}
                onPress={() => selectPassView('all')}
                activeOpacity={0.85}
              >
                <Text style={styles.listHeaderActionText}>Veckovy</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {activeFilter === 'Pass' && (!isDesktopWeb || !showMonthView) && passView === 'all' ? (
            !pinWeek && datePanel
          ) : null}
          {!isDesktopWeb && activeFilter === 'Pass' && planningRow}
          {!isDesktopWeb && activeFilter === 'Pass' && planningOpen && planningTools}
          {activeFilter === 'Pass' && isDesktopWeb ? <View style={styles.passToolbar}>
            {passFilters}
            <TouchableOpacity style={styles.textControl} onPress={() => setShowMonthView(value => !value)} accessibilityRole="button" accessibilityLabel={showMonthView ? 'Visa agenda' : 'Visa månad'}>
              <Feather name={showMonthView ? 'list' : 'calendar'} size={16} color={palette.primaryText} />
              <Text style={styles.textControlLabel}>{showMonthView ? 'Agenda' : 'Månad'}</Text>
            </TouchableOpacity>
          </View> : null}

          {activeFilter === 'Pass' && (!isDesktopWeb || !showMonthView || passView !== 'all') && (
            <View style={[styles.scheduleList, isDesktopWeb ? styles.scheduleListDesktop : { paddingTop: spaciousDay ? 12 : 0 }]}>
              {emptyWeek && (
                <View style={{ padding: 16, gap: 12, borderRadius: 16, backgroundColor: soft.surface }}>
                  <Text accessibilityRole="header" style={{ fontSize: 18, lineHeight: 24, fontFamily: theme.fonts.medium, color: soft.text }}>
                    Inga stallpass planerade vecka {weekNumber}
                  </Text>
                  <Text style={{ fontSize: 14, lineHeight: 20, fontFamily: theme.fonts.regular, color: soft.muted }}>
                    {canManageAssignments ? 'Välj en dag och skapa veckans första pass.' : 'Här ser du passen när de har lagts till i schemat.'}
                  </Text>
                  {canManageAssignments && <TouchableOpacity accessibilityRole="button" onPress={handleCreateSlot}
                    style={[styles.emptyAction, { backgroundColor: theme.brand.tint }]}>
                    <Text style={[styles.emptyLabel, { color: '#FFFFFF' }]}>Skapa pass</Text>
                  </TouchableOpacity>}
                  {canAddStandard && defaultDate && <TouchableOpacity accessibilityRole="button" onPress={() => setStandardDate(defaultDate)}
                    style={[styles.emptyAction, { backgroundColor: soft.dark ? soft.control : '#F3F5F7' }]}>
                    <Text style={[styles.emptyLabel, { color: soft.text }]}>Lägg till standardpass</Text>
                  </TouchableOpacity>}
                </View>
              )}
              {agendaDays.map((day) => (
                <RegularDayCard
                  key={day.id}
                  hideHeader={selectedDay === day && !emptyWeek}
                  isDesktopWeb={isDesktopWeb}
                  spacious={spaciousDay}
                  day={day.day}
                  date={day.date}
                  isoDate={day.id}
                  selected={selectedAgendaDate === day.id || (!selectedAgendaDate && day.selected)}
                  slots={day.slots}
                  openSlots={day.openSlots}
                  mineSlots={day.mineSlots}
                  openAssignments={day.openAssignments}
                  claimingAssignmentIds={claimingAssignmentIds}
                  savingAssignmentIds={savingAssignmentIds}
                  assignmentSaveErrors={assignmentSaveErrors}
                  events={day.events}
                  mode={passView}
                  onClaimOpenAssignment={canClaimAssignments ? handleClaimAssignment : undefined}
                  onCreateAssignment={
                    canManageAssignments
                      ? (defaults) =>
                          setAssignmentModal({
                            visible: true,
                            mode: 'create',
                            date: defaults.date,
                            slot: defaults.slot,
                            note: 'Behöver bemanning',
                          })
                      : undefined
                  }
                  onEditAssignment={canManageAssignments ? handleEditAssignment : undefined}
                  onOpenSeasonAssignment={(id) => setDetailAssignmentId(id)}
                  onDeclineAssignment={canCompleteAssignments ? (id) => handleAssignmentStatus(id, 'decline') : undefined}
                  onCompleteAssignment={canCompleteAssignments && day.id <= todayIso ? (id) => handleAssignmentStatus(id, 'complete') : undefined}
                />
              ))}
              {!emptyWeek && agendaDays.length === 0 ? (
                <EmptyStateCard
                  title={passEmptyState.title}
                  body={passEmptyState.body}
                  actions={passEmptyState.actions}
                />
              ) : null}
            </View>
          )}

          {activeFilter === 'Pass' && isDesktopWeb && planningTools}

          {activeFilter === 'Riddagar' && (
            <View style={styles.ridingSection}>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionTitle}>Ridschema</Text>
              </View>
              <View style={styles.ridingList}>
                {plannedRides.map((ride) => (
                  <RidingDayRow
                    key={ride.id}
                    label={`${ride.date === todayIso ? 'Idag' : formatShortDateLabel(ride.date)}${ride.time ? ' · ' + ride.time : ''}`}
                    upcoming={[horseById[ride.horseId], ride.rideTypeId && rideTypeById[ride.rideTypeId]?.label].filter(Boolean).join(' · ')}
                    isToday={ride.date === todayIso}
                    onRegisterRide={canRegisterRide && ride.date <= todayIso ? () => startRideLog(ride) : undefined}
                  />
                ))}
                {activeRidingSchedule.map((day) => (
                  <RidingDayRow key={day.id} label={day.label} upcoming={day.upcomingRides} isToday={day.isToday} />
                ))}
                {!plannedRides.length && !activeRidingSchedule.length ? (
                  <EmptyStateCard title="Inga planerade ridpass" body="Planera ett ridpass under Ridning på hästens profil." />
                ) : null}
              </View>

              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionTitle}>Ridlogg</Text>
              </View>
              {activeRideTypes.length === 0 ? (
                <EmptyStateCard
                  title="Inga ridpass-typer"
                  body={
                    canManageOnboarding
                      ? 'Lägg till ridpass-typer i uppstarten för att kunna registrera ridpass.'
                      : 'Ridpass-typer saknas. Be stalladmin lägga till dem.'
                  }
                  actions={
                    canManageOnboarding
                      ? [
                          {
                            label: 'Lägg till ridpass-typer',
                            onPress: handleOpenRideTypes,
                            variant: 'primary',
                          },
                        ]
                      : undefined
                  }
                />
              ) : rideLogsByDate.length > 0 ? (
                <View style={styles.rideLogGroups}>
                  {rideLogsByDate.map((group) => (
                    <View key={group.date} style={styles.rideLogGroup}>
                      <Text style={styles.bookingDate}>{formatShortDateLabel(group.date)}</Text>
                      <View style={styles.rideLogList}>
                        {group.logs.map((log) => {
                          const horseName = horseById[log.horseId] ?? 'Okänd häst';
                          const rideType = rideTypeById[log.rideTypeId];
                          const rideTypeLabel = rideType
                            ? `${rideType.code} · ${rideType.label}`
                            : 'Okänd typ';
                          return (
                            <Card key={log.id} tone="muted" style={styles.rideLogCard}>
                              <View style={styles.rideLogRow}>
                                <View style={styles.rideLogInfo}>
                                  <Text style={styles.rideLogHorse}>{horseName}</Text>
                                  <Text style={styles.rideLogMeta}>{rideTypeLabel}</Text>
                                  {log.length ? (
                                    <Text style={styles.rideLogMeta}>Längd: {log.length}</Text>
                                  ) : null}
                                </View>
                                {canManageRideLogs ? (
                                  <TouchableOpacity
                                    style={styles.bookingDelete}
                                    onPress={() => handleRemoveRideLog(log.id)}
                                    accessibilityRole="button"
                                    accessibilityLabel={`Ta bort ridpass för ${horseName}`}
                                    accessibilityState={{ disabled: Boolean(rideLogDeletingId) }}
                                    disabled={Boolean(rideLogDeletingId)}
                                  >
                                    <Feather name="x" size={16} color={palette.secondaryText} />
                                  </TouchableOpacity>
                                ) : null}
                              </View>
                              {log.note ? <Text style={styles.bookingNote}>{log.note}</Text> : null}
                              {rideLogDeletingId === log.id && <Text style={styles.modalHint}>Tar bort…</Text>}
                              {rideLogDeleteError?.id === log.id && <Text accessibilityRole="alert" style={{ color: palette.error }}>{rideLogDeleteError.reason}</Text>}
                            </Card>
                          );
                        })}
                      </View>
                    </View>
                  ))}
                </View>
              ) : (
                <EmptyStateCard
                  title="Ingen ridlogg ännu"
                  body={
                    canManageRideLogs
                      ? 'Välj Registrera ovan för ett extra pass eller slutför ett planerat pass i ridschemat.'
                      : 'Ridloggen fylls av de som får registrera ridpass.'
                  }
                />
              )}
            </View>
          )}

          {activeFilter === 'Ridhus' && isDesktopWeb ? (
            <View style={styles.monthSection}>
              <View style={styles.monthHeader}>
                <TouchableOpacity
                  style={styles.monthNavButton}
                  onPress={handlePrevMonth}
                  activeOpacity={0.8}
                >
                  <Ionicons name="chevron-back-outline" size={20} color={palette.primaryText} />
                </TouchableOpacity>
                <Text style={styles.monthLabel}>{monthLabel}</Text>
                <TouchableOpacity
                  style={styles.monthNavButton}
                  onPress={handleNextMonth}
                  activeOpacity={0.8}
                >
                  <Ionicons name="chevron-forward-outline" size={20} color={palette.primaryText} />
                </TouchableOpacity>
              </View>
              <View style={styles.monthWeekHeaderRow}>
                <Text style={[styles.monthWeekHeaderLabel, styles.monthWeekHeaderWeekLabel]}>V</Text>
                {WEEKDAY_LABELS.map((label) => (
                  <Text key={label} style={styles.monthWeekHeaderLabel}>
                    {label}
                  </Text>
                ))}
              </View>
              <View style={styles.monthGrid}>
                {monthWeeks.map((week) => (
                  <View key={`${week.weekNumber}-${week.start}`} style={styles.monthWeekRow}>
                    <View style={styles.monthWeekNumber}>
                      <Text style={styles.monthWeekNumberText}>{week.weekNumber}</Text>
                    </View>
                    {week.days.map((day) => {
                      const isoDate = toISODate(day);
                      const isOutside = day.getMonth() !== monthCursor.getMonth();
                      const isToday = isoDate === todayIso;
                      const bookings = arenaBookingsByDateMap.get(isoDate) ?? [];
                      const statuses = arenaStatusByDateMap.get(isoDate) ?? [];
                      const latestStatus = statuses[0];
                      const items: { id: string; label: string; color: string }[] = [];

                      if (bookings.length > 0) {
                        items.push({
                          id: `arena-bookings-${isoDate}`,
                          label:
                            bookings.length === 1
                              ? 'Ridhus bokat'
                              : `Ridhus bokat · ${bookings.length}`,
                          color: arenaEventColors.booking,
                        });
                      }
                      if (latestStatus) {
                        items.push({
                          id: `arena-status-${isoDate}`,
                          label: `Status: ${latestStatus.label}`,
                          color: arenaEventColors.status,
                        });
                      }

                      return (
                        <View
                          key={isoDate}
                          style={[
                            styles.monthDayCell,
                            isOutside && styles.monthDayCellMuted,
                            isToday && styles.monthDayCellToday,
                          ]}
                        >
                          <View style={styles.monthDayHeader}>
                            <Text
                              style={[
                                styles.monthDayNumber,
                                isOutside && styles.monthDayNumberMuted,
                              ]}
                            >
                              {day.getDate()}
                            </Text>
                            {isToday ? (
                              <View style={styles.todayPill}>
                                <Text style={styles.todayPillText}>Idag</Text>
                              </View>
                            ) : null}
                          </View>
                          <View style={styles.monthAssignmentList}>
                            {items.map((item) => (
                              <View key={item.id} style={styles.monthAssignmentRow}>
                                <View
                                  style={[
                                    styles.monthSlotDot,
                                    { backgroundColor: item.color },
                                  ]}
                                />
                                <Text numberOfLines={1} style={styles.monthAssignmentText}>
                                  {item.label}
                                </Text>
                              </View>
                            ))}
                          </View>
                        </View>
                      );
                    })}
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          {activeFilter === 'Ridhus' && (
            <View style={styles.ridingSection}>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionTitle}>Ridhus-bokningar</Text>
                {isDesktopWeb && canManageArenaBookings ? (
                  <Button variant="text" onPress={openArenaModal} style={styles.sectionActionButton}><Feather name="plus" size={14} color={palette.primaryText} /><Text style={styles.sectionActionText}>Ny bokning</Text></Button>
                ) : null}
              </View>
              {arenaBookingsByDate.length > 0 ? (
                <View style={styles.bookingGroups}>
                  {arenaBookingsByDate.map((group) => (
                    <View key={group.date} style={styles.bookingGroup}>
                      <Text style={styles.bookingDate}>{formatShortDateLabel(group.date)}</Text>
                      <View style={styles.bookingList}>
                        {group.bookings.map((booking) => {
                          const bookedBy = users[booking.bookedByUserId]?.name ?? 'Okänd';
                          return (
                            <Card key={booking.id} tone="muted" style={styles.bookingCard}>
                              <View style={styles.bookingRow}>
                                <View style={styles.bookingInfo}>
                                  <Text style={styles.bookingTime}>
                                    {booking.startTime}–{booking.endTime}
                                  </Text>
                                  <Text style={styles.bookingPurpose}>{booking.purpose}</Text>
                                  <Text style={styles.bookingMeta}>Bokad av {bookedBy}</Text>
                                </View>
                                {canManageArenaBookings ? (
                                  <TouchableOpacity
                                    style={styles.bookingDelete}
                                    onPress={() => handleRemoveArenaBooking(booking.id)}
                                    accessibilityRole="button"
                                    accessibilityLabel={`Avboka ${booking.purpose}`}
                                    disabled={Boolean(arenaDeletingId)}
                                  >
                                    <Feather name="x" size={16} color={palette.secondaryText} />
                                  </TouchableOpacity>
                                ) : null}
                              </View>
                              {arenaClosureConflict(activeArenaStatuses, booking) ? (
                                <Text style={{ color: palette.error }}>Bokningen ligger under en stängning. Kontakta den som bokat.</Text>
                              ) : null}
                              {booking.note ? (
                                <Text style={styles.bookingNote}>{booking.note}</Text>
                              ) : null}
                              {arenaDeletingId === booking.id && <Text style={styles.modalHint}>Avbokar…</Text>}
                              {arenaDeleteError?.id === booking.id && <Text accessibilityRole="alert" style={{ color: palette.error }}>{arenaDeleteError.reason}</Text>}
                            </Card>
                          );
                        })}
                      </View>
                    </View>
                  ))}
                </View>
              ) : (
                <EmptyStateCard
                  title="Inga bokningar ännu"
                  body={
                    canManageArenaBookings
                      ? 'Boka första passet i ridhuset så syns det här.'
                      : 'Bokningar syns här när stalladmin lägger in dem.'
                  }
                  actions={
                    isDesktopWeb && canManageArenaBookings
                      ? [{ label: 'Ny bokning', onPress: openArenaModal, variant: 'primary' }]
                      : undefined
                  }
                />
              )}

              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionTitle}>Ridhusstatus</Text>
                {canManageArenaStatus ? (
                  <Button variant="text" onPress={() => openArenaStatusModal('Harvat')} style={styles.sectionActionButton}><Feather name="plus" size={14} color={palette.primaryText} /><Text style={styles.sectionActionText}>Markera</Text></Button>
                ) : null}
              </View>
              {latestArenaStatus ? (
                <Text style={styles.sectionMeta}>
                  Senast: {latestArenaStatus.label} · {formatShortDateLabel(latestArenaStatus.date)}{' '}
                  {formatClockTime(latestArenaStatus.createdAt)}
                </Text>
              ) : null}
              {canManageArenaStatus ? (
                <View style={styles.statusQuickRow}>
                  {arenaStatusPresets.map((label) => (
                    <TouchableOpacity
                      key={label}
                      style={styles.statusQuickButton}
                      onPress={() => label === 'Stängt' ? openArenaStatusModal(label) : handleQuickArenaStatus(label)}
                      disabled={noticeSaving}
                      activeOpacity={0.85}
                    >
                      <Text style={styles.statusQuickText}>{label}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              ) : null}
              {arenaStatusByDate.length > 0 ? (
                <View style={styles.arenaStatusList}>
                  {arenaStatusByDate.map((group) => (
                    <View key={group.date} style={styles.rideLogGroup}>
                      <Text style={styles.bookingDate}>{formatShortDateLabel(group.date)}</Text>
                      <View style={styles.rideLogList}>
                        {group.statuses.map((status) => (
                          <Card key={status.id} tone="muted" style={styles.rideLogCard}>
                            <View style={styles.rideLogRow}>
                              <View style={styles.rideLogInfo}>
                                <Text style={styles.rideLogHorse}>{status.label}</Text>
                                <Text style={styles.rideLogMeta}>
                                  {formatClockTime(status.createdAt)} · {users[status.createdByUserId]?.name ?? 'Okänd'}
                                </Text>
                              </View>
                              {canManageArenaStatus ? (
                                <TouchableOpacity
                                  style={styles.bookingDelete}
                                  onPress={() => handleRemoveArenaStatus(status.id)}
                                  disabled={noticeSaving}
                                  accessibilityRole="button"
                                  accessibilityLabel={`Ta bort status ${status.label}`}
                                >
                                  <Feather name="x" size={16} color={palette.secondaryText} />
                                </TouchableOpacity>
                              ) : null}
                            </View>
                          </Card>
                        ))}
                      </View>
                    </View>
                  ))}
                </View>
              ) : (
                <EmptyStateCard
                  title="Ingen status markerad"
                  body={
                    canManageArenaStatus
                      ? 'Markera dagens status så alla vet vad som gäller.'
                      : 'Statusen syns här när den markeras.'
                  }
                  actions={
                    canManageArenaStatus
                      ? [
                          {
                            label: 'Markera status',
                            onPress: () => openArenaStatusModal('Harvat'),
                            variant: 'primary',
                          },
                        ]
                      : undefined
                  }
                />
              )}

              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionTitle}>Dagshändelser</Text>
                {canManageDayEvents ? (
                  <Button variant="text" onPress={openDayEventModal} style={styles.sectionActionButton}><Feather name="plus" size={14} color={palette.primaryText} /><Text style={styles.sectionActionText}>Lägg till</Text></Button>
                ) : null}
              </View>
              {sortedDayEvents.length > 0 ? (
                <View style={styles.dayEventList}>
                  {sortedDayEvents.map((event) => (
                    <Card key={event.id} tone="muted" style={[styles.dayEventCard, soft.dark && soft.card]}>
                      <View style={styles.dayEventCardRow}>
                        <View
                          style={[
                            styles.dayEventToneDot,
                            { backgroundColor: dayEventColorMap[event.tone] ?? palette.secondaryText },
                          ]}
                        />
                        <View style={styles.dayEventInfo}>
                          <Text style={styles.dayEventLabel}>{event.label}</Text>
                          <Text style={styles.dayEventMeta}>
                            {formatShortDateLabel(event.date)} · {dayEventToneLabels[event.tone]}
                          </Text>
                        </View>
                        {canManageDayEvents ? (
                          <TouchableOpacity
                            style={styles.dayEventDelete}
                            onPress={() => handleRemoveDayEvent(event.id)}
                            disabled={noticeSaving}
                            accessibilityRole="button"
                            accessibilityLabel={`Ta bort händelse ${event.label}`}
                          >
                            <Feather name="x" size={16} color={palette.secondaryText} />
                          </TouchableOpacity>
                        ) : null}
                      </View>
                    </Card>
                  ))}
                </View>
              ) : (
                <EmptyStateCard
                  title="Inga dagshändelser"
                  body={
                    canManageDayEvents
                      ? 'Lägg till händelser så alla ser vad som händer i stallet.'
                      : 'Dagshändelser syns här när de läggs in.'
                  }
                  actions={
                    canManageDayEvents
                      ? [{ label: 'Lägg till', onPress: openDayEventModal, variant: 'primary' }]
                      : undefined
                  }
                />
              )}
            </View>
          )}

          {activeFilter === 'Tävling' && (
            <View style={styles.competitionSection}>
              <TouchableOpacity style={styles.competitionCategory} onPress={handleCategoryToggle}>
                <Text style={styles.competitionCategoryText}>{selectedCategory}</Text>
                <Ionicons name="options-outline" size={20} color={palette.primaryText} />
              </TouchableOpacity>
              <View style={styles.competitionList}>
                {competitionEvents.length > 0 ? (
                  competitionEvents.map((event) => <CompetitionCard key={event.id} event={event} />)
                ) : (
                  <EmptyStateCard
                    title="Inga tävlingar planerade"
                    body="När tävlingar läggs in syns de här."
                  />
                )}
              </View>
            </View>
          )}

          {activeFilter === 'Vård' && <CareEventsSection />}
          {!isDesktopWeb && refresh.footer}
        </ScrollView>
      </SafeAreaView>
      <Modal
        transparent
        animationType="slide"
        visible={arenaModalVisible}
        onRequestClose={() => { if (!arenaSavingRef.current) setArenaModalVisible(false); }}
      >
        <View style={styles.modalBackdrop}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={styles.modalKeyboard}
          >
            <Card tone="muted" style={[styles.modalCard, soft.dark && { backgroundColor: soft.surface }, { maxHeight: '100%' }]}>
              <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 12 }} keyboardShouldPersistTaps="handled">
              <Text style={styles.modalTitle}>Ny ridhusbokning</Text>
              {closureConflict ? <Text accessibilityRole="alert" style={{ color: palette.error }}>{closureConflict} Välj en annan tid eller dag.</Text> : null}
              {arenaSaveError && <Text accessibilityRole="alert" style={{ color: palette.error }}>{arenaSaveError}</Text>}
              <View style={styles.modalField}>
                <Text style={styles.modalLabel}>Datum</Text>
                <DateTimeField
                  mode="date"
                  label="Ridhusbokning: datum"
                  scopeKey={dateTimeScope}
                  active={arenaModalVisible}
                  editable={!arenaSaving}
                  style={styles.modalInput}
                  placeholder="ÅÅÅÅ-MM-DD"
                  placeholderTextColor={palette.secondaryText}
                  keyboardType="numbers-and-punctuation"
                  value={arenaForm.date}
                  onChangeText={(value) => setArenaForm((prev) => ({ ...prev, date: value }))}
                  autoCapitalize="none"
                />
              </View>
              <View style={styles.modalRow}>
                <View style={styles.modalFieldFlex}>
                  <Text style={styles.modalLabel}>Start</Text>
                  <DateTimeField
                    mode="time"
                    label="Ridhusbokning: starttid"
                    scopeKey={dateTimeScope}
                    active={arenaModalVisible}
                  editable={!arenaSaving}
                    style={styles.modalInput}
                    placeholder="17:00"
                    placeholderTextColor={palette.secondaryText}
                    keyboardType="numbers-and-punctuation"
                    value={arenaForm.startTime}
                    onChangeText={(value) => setArenaForm((prev) => ({ ...prev, startTime: value }))}
                    autoCapitalize="none"
                  />
                </View>
                <View style={styles.modalFieldFlex}>
                  <Text style={styles.modalLabel}>Slut</Text>
                  <DateTimeField
                    mode="time"
                    label="Ridhusbokning: sluttid"
                    scopeKey={dateTimeScope}
                    active={arenaModalVisible}
                  editable={!arenaSaving}
                    style={styles.modalInput}
                    placeholder="18:00"
                    placeholderTextColor={palette.secondaryText}
                    keyboardType="numbers-and-punctuation"
                    value={arenaForm.endTime}
                    onChangeText={(value) => setArenaForm((prev) => ({ ...prev, endTime: value }))}
                    autoCapitalize="none"
                  />
                </View>
              </View>
              <View style={styles.modalField}>
                <Text style={styles.modalLabel}>Syfte</Text>
                <TextInput
                  editable={!arenaSaving}
                  style={styles.modalInput}
                  placeholder="Dressyrträning"
                  placeholderTextColor={palette.secondaryText}
                  value={arenaForm.purpose}
                  onChangeText={(value) => setArenaForm((prev) => ({ ...prev, purpose: value }))}
                />
              </View>
              <View style={styles.modalField}>
                <Text style={styles.modalLabel}>Notering</Text>
                <TextInput
                  editable={!arenaSaving}
                  style={styles.modalInput}
                  placeholder="Valfritt"
                  placeholderTextColor={palette.secondaryText}
                  value={arenaForm.note}
                  onChangeText={(value) => setArenaForm((prev) => ({ ...prev, note: value }))}
                />
              </View>
              <View style={styles.modalActions}>
                <TouchableOpacity
                  style={styles.modalGhostButton}
                  disabled={arenaSaving}
                  onPress={() => setArenaModalVisible(false)}
                >
                  <Text style={styles.modalGhostText}>Avbryt</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.modalPrimaryButton, !isDesktopWeb && mobileUI.primary, closureConflict && styles.modalPrimaryButtonDisabled]} disabled={arenaSaving || Boolean(closureConflict)} onPress={handleCreateArenaBooking}>
                  <Text style={[styles.modalPrimaryText, !isDesktopWeb && mobileUI.primaryLabel]}>{arenaSaving ? 'Sparar…' : 'Skapa'}</Text>
                </TouchableOpacity>
              </View>
              </ScrollView>
            </Card>
          </KeyboardAvoidingView>
        </View>
      </Modal>

      <Modal
        transparent
        animationType="slide"
        visible={dayEventModalVisible}
        onRequestClose={() => { if (!noticeSavingRef.current) setDayEventModalVisible(false); }}
      >
        <View style={styles.modalBackdrop}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={styles.modalKeyboard}
          >
            <Card tone="muted" style={[styles.modalCard, soft.dark && { backgroundColor: soft.surface }, { maxHeight: '100%' }]}>
              <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 12 }} keyboardShouldPersistTaps="handled">
              <Text style={styles.modalTitle}>Ny dagshändelse</Text>
              {noticeSaveError && <Text accessibilityRole="alert" style={{ color: palette.error }}>{noticeSaveError}</Text>}
              <View style={styles.modalField}>
                <Text style={styles.modalLabel}>Datum</Text>
                <DateTimeField
                  mode="date"
                  label="Dagshändelse: datum"
                  scopeKey={dateTimeScope}
                  active={dayEventModalVisible}
                  editable={!noticeSaving}
                  style={styles.modalInput}
                  placeholder="ÅÅÅÅ-MM-DD"
                  placeholderTextColor={palette.secondaryText}
                  keyboardType="numbers-and-punctuation"
                  value={dayEventForm.date}
                  onChangeText={(value) => setDayEventForm((prev) => ({ ...prev, date: value }))}
                  autoCapitalize="none"
                />
              </View>
              <View style={styles.modalField}>
                <Text style={styles.modalLabel}>Rubrik</Text>
                <TextInput
                  editable={!noticeSaving}
                  style={styles.modalInput}
                  placeholder="Hovslagare bortrest"
                  placeholderTextColor={palette.secondaryText}
                  value={dayEventForm.label}
                  onChangeText={(value) => setDayEventForm((prev) => ({ ...prev, label: value }))}
                />
              </View>
              <View style={styles.modalField}>
                <Text style={styles.modalLabel}>Typ</Text>
                <View style={styles.toneRow}>
                  {visibleDayEventToneOptions.map((option) => {
                    const active = option.id === dayEventForm.tone;
                    return (
                      <TouchableOpacity
                  disabled={noticeSaving}
                        key={option.id}
                        onPress={() => setDayEventForm((prev) => ({ ...prev, tone: option.id }))}
                      >
                        <Pill style={[styles.toneChip, active && styles.toneChipActive]}>
                          <View
                            style={[
                              styles.toneDot,
                              { backgroundColor: dayEventColorMap[option.id] ?? palette.secondaryText },
                            ]}
                          />
                          <Text style={[styles.toneLabel, active && styles.toneLabelActive]}>
                            {option.label}
                          </Text>
                        </Pill>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
              <View style={styles.modalActions}>
                <TouchableOpacity
                  disabled={noticeSaving}
                  style={styles.modalGhostButton}
                  onPress={() => setDayEventModalVisible(false)}
                >
                  <Text style={styles.modalGhostText}>Avbryt</Text>
                </TouchableOpacity>
                <TouchableOpacity disabled={noticeSaving} style={[styles.modalPrimaryButton, !isDesktopWeb && mobileUI.primary]} onPress={handleCreateDayEvent}>
                  <Text style={[styles.modalPrimaryText, !isDesktopWeb && mobileUI.primaryLabel]}>{noticeSaving ? 'Sparar…' : 'Lägg till'}</Text>
                </TouchableOpacity>
              </View>
              </ScrollView>
            </Card>
          </KeyboardAvoidingView>
        </View>
      </Modal>

      <Modal
        transparent
        animationType="slide"
        visible={arenaStatusModalVisible}
        onRequestClose={() => { if (!noticeSavingRef.current) setArenaStatusModalVisible(false); }}
      >
        <View style={styles.modalBackdrop}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={styles.modalKeyboard}
          >
            <Card tone="muted" style={[styles.modalCard, soft.dark && { backgroundColor: soft.surface }, { maxHeight: '100%' }]}>
              <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 12 }} keyboardShouldPersistTaps="handled">
              <Text style={styles.modalTitle}>Ridhusstatus</Text>
              {noticeSaveError && <Text accessibilityRole="alert" style={{ color: palette.error }}>{noticeSaveError}</Text>}
              <View style={styles.modalField}>
                <Text style={styles.modalLabel}>Datum</Text>
                <DateTimeField
                  mode="date"
                  label="Ridhusstatus: datum"
                  scopeKey={dateTimeScope}
                  active={arenaStatusModalVisible}
                  editable={!noticeSaving}
                  style={styles.modalInput}
                  placeholder="ÅÅÅÅ-MM-DD"
                  placeholderTextColor={palette.secondaryText}
                  keyboardType="numbers-and-punctuation"
                  value={arenaStatusForm.date}
                  onChangeText={(value) => setArenaStatusForm((prev) => ({ ...prev, date: value }))}
                  autoCapitalize="none"
                />
              </View>
              <View style={styles.modalField}>
                <Text style={styles.modalLabel}>Status</Text>
                <TextInput
                  editable={!noticeSaving}
                  style={styles.modalInput}
                  placeholder="Harvat"
                  placeholderTextColor={palette.secondaryText}
                  value={arenaStatusForm.label}
                  onChangeText={(value) => setArenaStatusForm((prev) => ({ ...prev, label: value }))}
                />
              </View>
              {closingArena ? (
                <>
                  <Text style={styles.modalHint}>Lämna båda tiderna tomma för hela dagen. Befintliga bokningar ligger kvar med en varning. Ta bort statusen för att öppna igen.</Text>
                  <View style={styles.modalRow}>
                    {(['startTime', 'endTime'] as const).map((field) => (
                      <View key={field} style={styles.modalFieldFlex}>
                        <Text style={styles.modalLabel}>{field === 'startTime' ? 'Stängt från' : 'Öppnar'}</Text>
                        <DateTimeField
                          mode="time"
                          label={field === 'startTime' ? 'Stängt från' : 'Öppnar'}
                          scopeKey={dateTimeScope}
                          active={arenaStatusModalVisible}
                          editable={!noticeSaving}
                          style={styles.modalInput}
                          placeholder="HH:MM"
                          placeholderTextColor={palette.secondaryText}
                          value={arenaStatusForm[field]}
                          onChangeText={(value) => setArenaStatusForm((prev) => ({ ...prev, [field]: value }))}
                        />
                      </View>
                    ))}
                  </View>
                </>
              ) : null}
              <View style={styles.modalActions}>
                <TouchableOpacity
                  disabled={noticeSaving}
                  style={styles.modalGhostButton}
                  onPress={() => setArenaStatusModalVisible(false)}
                >
                  <Text style={styles.modalGhostText}>Avbryt</Text>
                </TouchableOpacity>
                <TouchableOpacity disabled={noticeSaving} style={[styles.modalPrimaryButton, !isDesktopWeb && mobileUI.primary]} onPress={handleCreateArenaStatus}>
                  <Text style={[styles.modalPrimaryText, !isDesktopWeb && mobileUI.primaryLabel]}>{noticeSaving ? 'Sparar…' : 'Spara'}</Text>
                </TouchableOpacity>
              </View>
              </ScrollView>
            </Card>
          </KeyboardAvoidingView>
        </View>
      </Modal>

      <Modal
        transparent
        animationType="slide"
        visible={rideLogModalVisible}
        onRequestClose={() => { if (!rideLogSavingRef.current) setRideLogModalVisible(false); }}
      >
        <View style={styles.modalBackdrop}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={styles.modalKeyboard}
          >
            <Card tone="muted" style={[styles.modalCard, soft.dark && { backgroundColor: soft.surface }, { maxHeight: '100%' }]}>
              <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 12 }} keyboardShouldPersistTaps="handled">
              <Text style={styles.modalTitle}>{linkedRideId ? 'Slutför ridpass' : 'Registrera ridpass'}</Text>
              {rideLogSaveError && <Text accessibilityRole="alert" style={{ color: palette.error }}>{rideLogSaveError}</Text>}
              {linkedRideId ? (
                <Text style={styles.modalHint}>{linkedRide
                  ? [horseById[linkedRide.horseId], rideTypeById[rideLogForm.rideTypeId]?.label, linkedRide.date, linkedRide.time].filter(Boolean).join(' · ')
                  : 'Passet har ändrats. Stäng och öppna det igen.'}</Text>
              ) : (
                <>
                  <View style={styles.modalField}>
                    <Text style={styles.modalLabel}>Datum</Text>
                    <DateTimeField
                      mode="date"
                      label="Ridlogg: datum"
                      scopeKey={JSON.stringify([dateTimeScope, rideLogForm.horseId])}
                      active={rideLogModalVisible}
                      editable={!rideLogSaving}
                      style={styles.modalInput}
                      placeholder="ÅÅÅÅ-MM-DD"
                      placeholderTextColor={palette.secondaryText}
                      keyboardType="numbers-and-punctuation"
                      value={rideLogForm.date}
                      onChangeText={(value) => {
                        setSeparateRide(false);
                        setRideLogSaveError(null);
                        setRideLogForm((prev) => ({ ...prev, date: value }));
                      }}
                      autoCapitalize="none"
                    />
                  </View>
                  <View style={styles.modalField}>
                    <Text style={styles.modalLabel}>Häst</Text>
                    <View style={styles.selectorRow}>
                      {activeHorses.map((horse) => {
                        const active = rideLogForm.horseId === horse.id;
                        return (
                          <TouchableOpacity
                            key={horse.id}
                            disabled={rideLogSaving}
                            onPress={() => { setSeparateRide(false); setRideLogForm((prev) => ({ ...prev, horseId: horse.id })); }}
                          >
                            <Pill style={[styles.selectorChip, active && styles.selectorChipActive]}>
                              <Text style={[styles.selectorChipText, active && styles.selectorChipTextActive]}>
                                {horse.name}
                              </Text>
                            </Pill>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                    {activeHorses.length === 0 ? (
                      <Text style={styles.modalHint}>Inga hästar i stallet ännu.</Text>
                    ) : null}
                  </View>
                  <View style={styles.modalField}>
                    <Text style={styles.modalLabel}>Typ</Text>
                    <View style={styles.selectorRow}>
                      {activeRideTypes.map((type) => {
                        const active = rideLogForm.rideTypeId === type.id;
                        return (
                          <TouchableOpacity
                            key={type.id}
                            disabled={rideLogSaving}
                            onPress={() => { setSeparateRide(false); setRideLogForm((prev) => ({ ...prev, rideTypeId: type.id })); }}
                          >
                            <Pill style={[styles.selectorChip, active && styles.selectorChipActive]}>
                              <Text style={[styles.selectorChipText, active && styles.selectorChipTextActive]}>
                                {type.code}
                              </Text>
                            </Pill>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                    {activeRideTypes.length === 0 ? (
                      <Text style={styles.modalHint}>Lägg till ridpass-typer i onboarding.</Text>
                    ) : null}
                  </View>
                  {needsRideChoice ? (
                    <View style={styles.modalField}>
                      <Text style={styles.modalLabel}>Är det ett planerat pass?</Text>
                      {matchingRides.map((ride) => (
                        <Button key={ride.id} variant="secondary" label={`Slutför ${ride.time ?? 'planerat pass'}${ride.note ? ' · ' + ride.note : ''}`}
                          onPress={() => {
                            setLinkedRideId(ride.id);
                            setRideLogForm((prev) => ({ ...prev, note: prev.note || ride.note || '' }));
                          }} />
                      ))}
                      <Button variant="text" label="Registrera ett annat pass" onPress={() => setSeparateRide(true)} />
                    </View>
                  ) : null}
                </>
              )}
              <View style={styles.modalField}>
                <Text style={styles.modalLabel}>Längd</Text>
                <TextInput
                  editable={!rideLogSaving}
                  style={styles.modalInput}
                  placeholder="45 min / 8 km"
                  placeholderTextColor={palette.secondaryText}
                  value={rideLogForm.length}
                  onChangeText={(value) => setRideLogForm((prev) => ({ ...prev, length: value }))}
                />
              </View>
              <View style={styles.modalField}>
                <Text style={styles.modalLabel}>Notering</Text>
                <TextInput
                  editable={!rideLogSaving}
                  style={styles.modalInput}
                  placeholder="Valfritt"
                  placeholderTextColor={palette.secondaryText}
                  value={rideLogForm.note}
                  onChangeText={(value) => setRideLogForm((prev) => ({ ...prev, note: value }))}
                />
              </View>
              <View style={styles.modalActions}>
                <TouchableOpacity
                  style={styles.modalGhostButton}
                  onPress={() => setRideLogModalVisible(false)}
                  disabled={rideLogSaving}
                >
                  <Text style={styles.modalGhostText}>Avbryt</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.modalPrimaryButton,
                    !isDesktopWeb && mobileUI.primary,
                    rideSaveDisabled && styles.modalPrimaryButtonDisabled,
                  ]}
                  onPress={handleCreateRideLog}
                  disabled={rideSaveDisabled}
                >
                  <Text style={[styles.modalPrimaryText, !isDesktopWeb && mobileUI.primaryLabel]}>{rideLogSaving ? 'Sparar…' : 'Spara'}</Text>
                </TouchableOpacity>
              </View>
              </ScrollView>
            </Card>
          </KeyboardAvoidingView>
        </View>
      </Modal>

      {recurringModalVisible ? (
        <Modal
          transparent
          animationType="slide"
          visible={recurringModalVisible}
          onRequestClose={() => setRecurringModalVisible(false)}
        >
          <View style={styles.modalBackdrop}>
            <KeyboardAvoidingView
              behavior={Platform.OS === 'ios' ? 'padding' : undefined}
              style={styles.modalKeyboard}
            >
              <Card tone="muted" style={[styles.modalCard, soft.dark && { backgroundColor: soft.surface }]}>
                <Text style={styles.modalTitle}>Skapa återkommande pass</Text>
                <Text style={styles.modalLabel}>Högst {MAX_RECURRING_ASSIGNMENTS_PER_BATCH} nya pass per omgång. Befintliga pass hoppas över.</Text>
                {recurringSaveError && <Text accessibilityRole="alert" style={{ color: palette.error }}>{recurringSaveError}</Text>}
                <View style={styles.modalRow}>
                  <View style={styles.modalFieldFlex}>
                    <Text style={styles.modalLabel}>Startdatum</Text>
                    <DateTimeField
                      mode="date"
                      label="Återkommande pass: startdatum"
                      scopeKey={dateTimeScope}
                      active={recurringModalVisible}
                      style={styles.modalInput}
                      placeholder="ÅÅÅÅ-MM-DD"
                      placeholderTextColor={palette.secondaryText}
                      keyboardType="numbers-and-punctuation"
                      value={recurringForm.dateFrom}
                      onChangeText={(value) =>
                        setRecurringForm((prev) => ({ ...prev, dateFrom: value }))
                      }
                      autoCapitalize="none"
                    />
                  </View>
                  <View style={styles.modalFieldFlex}>
                    <Text style={styles.modalLabel}>Slutdatum</Text>
                    <DateTimeField
                      mode="date"
                      label="Återkommande pass: slutdatum"
                      scopeKey={dateTimeScope}
                      active={recurringModalVisible}
                      style={styles.modalInput}
                      placeholder="ÅÅÅÅ-MM-DD"
                      placeholderTextColor={palette.secondaryText}
                      keyboardType="numbers-and-punctuation"
                      value={recurringForm.dateTo}
                      onChangeText={(value) =>
                        setRecurringForm((prev) => ({ ...prev, dateTo: value }))
                      }
                      autoCapitalize="none"
                    />
                  </View>
                </View>
                <View style={styles.modalField}>
                  <Text style={styles.modalLabel}>Veckodagar</Text>
                  <View style={styles.weekdayRow}>
                    {WEEKDAY_LABELS.map((label, index) => {
                      const weekday = index as WeekdayIndex;
                      const active = recurringForm.weekdays.includes(weekday);
                      return (
                        <TouchableOpacity
                          key={label}
                          onPress={() => toggleRecurringWeekday(weekday)}
                        >
                          <Pill
                            active={active}
                            style={[styles.weekdayChip, active && styles.weekdayChipActive]}
                          >
                            <Text style={[styles.weekdayText, active && styles.weekdayTextActive]}>
                              {label}
                            </Text>
                          </Pill>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
                <View style={styles.modalRow}>
                  <View style={styles.modalFieldFlex}>
                    <Text style={styles.modalLabel}>Start</Text>
                    <DateTimeField
                      mode="time"
                      label="Återkommande pass: starttid"
                      scopeKey={dateTimeScope}
                      active={recurringModalVisible}
                      style={styles.modalInput}
                      placeholder="07:00"
                      placeholderTextColor={palette.secondaryText}
                      keyboardType="numbers-and-punctuation"
                      value={recurringForm.startTime}
                      onChangeText={(value) =>
                        setRecurringForm((prev) => ({ ...prev, startTime: value }))
                      }
                      autoCapitalize="none"
                    />
                  </View>
                  <View style={styles.modalFieldFlex}>
                    <Text style={styles.modalLabel}>Slut</Text>
                    <DateTimeField
                      mode="time"
                      label="Återkommande pass: sluttid"
                      scopeKey={dateTimeScope}
                      active={recurringModalVisible}
                      allowClear
                      style={styles.modalInput}
                      placeholder="08:00"
                      placeholderTextColor={palette.secondaryText}
                      keyboardType="numbers-and-punctuation"
                      value={recurringForm.endTime}
                      onChangeText={(value) =>
                        setRecurringForm((prev) => ({ ...prev, endTime: value }))
                      }
                      autoCapitalize="none"
                    />
                  </View>
                </View>
                <View style={styles.modalField}>
                  <Text style={styles.modalLabel}>Benämning</Text>
                  <TextInput
                    style={styles.modalInput}
                    placeholder="Mockning"
                    placeholderTextColor={palette.secondaryText}
                    value={recurringForm.title}
                    onChangeText={(value) =>
                      setRecurringForm((prev) => ({ ...prev, title: value }))
                    }
                  />
                </View>
                <View style={styles.modalField}>
                  <Text style={styles.modalLabel}>Antal pass</Text>
                  <TextInput
                    style={styles.modalInput}
                    placeholder="1"
                    placeholderTextColor={palette.secondaryText}
                    keyboardType="number-pad"
                    value={recurringForm.slotsCount}
                    onChangeText={(value) =>
                      setRecurringForm((prev) => ({ ...prev, slotsCount: value }))
                    }
                  />
                </View>
                <TouchableOpacity
                  style={[
                    styles.recurringAssignToggle,
                    recurringForm.assignToMe && styles.recurringAssignToggleActive,
                  ]}
                  onPress={() =>
                    setRecurringForm((prev) => ({ ...prev, assignToMe: !prev.assignToMe }))
                  }
                >
                  <Text
                    style={[
                      styles.recurringAssignText,
                      recurringForm.assignToMe && styles.recurringAssignTextActive,
                    ]}
                  >
                    {recurringForm.assignToMe ? 'Tilldelas mig direkt' : 'Låt passen vara öppna'}
                  </Text>
                </TouchableOpacity>
                <View style={styles.modalActions}>
                  <TouchableOpacity
                    style={styles.modalGhostButton}
                    onPress={() => setRecurringModalVisible(false)}
                  >
                    <Text style={styles.modalGhostText}>Avbryt</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.modalPrimaryButton, !isDesktopWeb && mobileUI.primary]}
                    onPress={handleCreateRecurringAssignments}
                  >
                    <Text style={[styles.modalPrimaryText, !isDesktopWeb && mobileUI.primaryLabel]}>Skapa</Text>
                  </TouchableOpacity>
                </View>
              </Card>
            </KeyboardAvoidingView>
          </View>
        </Modal>
      ) : null}

      {seriesEditor && canManageAssignments ? <RecurringSeriesModal
        key={dateTimeScope}
        scopeKey={dateTimeScope}
        assignments={activeAssignments}
        initialSeriesId={seriesEditor.initialSeriesId}
        onClose={() => setSeriesEditor(null)}
        onSave={actions.updateRecurringAssignmentSeries}
      /> : null}

      <Modal visible={Boolean(detailAssignment)} transparent animationType="slide" onRequestClose={closeAssignmentDetail}>
        <View style={styles.modalBackdrop}>
          <Card style={[styles.modalCard, soft.dark && { backgroundColor: soft.surface }]}>
            {detailAssignment ? <ScrollView contentContainerStyle={styles.assignmentDetail}>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.calendarEyebrow}>STALLPASS</Text>
                <TouchableOpacity style={styles.weekButton} onPress={closeAssignmentDetail} accessibilityRole="button" accessibilityLabel="Stäng passdetaljer"><Feather name="x" size={20} color={palette.primaryText} /></TouchableOpacity>
              </View>
              <Text style={styles.detailTitle}>{detailAssignment.label}</Text>
              <Text style={styles.modalHint}>{isDesktopWeb ? detailAssignment.date : mobileDate(detailAssignment.date)} · {detailAssignment.time}</Text>
              <View style={styles.detailMeta}>
                <Feather name="user" size={18} color={palette.secondaryText} />
                <Text style={styles.detailBody}>{detailAssignment.assigneeId ? users[detailAssignment.assigneeId]?.name ?? 'Tilldelad medlem' : 'Ledigt pass'}</Text>
              </View>
              <Text style={styles.detailBody}>{stripAssignmentNoteMetadata(detailAssignment.note) || 'Inga särskilda instruktioner.'}</Text>
              <Text style={styles.modalHint}>{detailAssignment.status === 'completed' ? 'Passet är klart.' : detailAssignment.status === 'assigned' ? 'Passet har en ansvarig.' : 'Passet saknar ansvarig.'}</Text>
              {assignmentSaveErrors[detailAssignment.id] ? <Text accessibilityRole="alert" style={{ color: palette.error }}>{assignmentSaveErrors[detailAssignment.id]}</Text> : null}
              {detailAssignment.templateId ? <TouchableOpacity style={styles.detailButton} onPress={() => { const id = detailAssignment.id; closeAssignmentDetail(); router.push({ pathname: '/season-schedule', params: { assignmentId: id } }); }} accessibilityRole="button" accessibilityLabel="Öppna fast pass och veckoval">
                <Feather name="repeat" size={18} color={palette.primaryText} /><Text style={styles.modalPrimaryText}>Fast pass · datum och veckoval</Text>
              </TouchableOpacity> : null}
              {canManageAssignments && !detailAssignment.templateId ? <TouchableOpacity style={styles.detailButton} onPress={() => { const id = detailAssignment.id; closeAssignmentDetail(); handleEditAssignment(id); }} accessibilityRole="button" accessibilityLabel="Redigera detta pass">
                <Feather name="edit-3" size={18} color={palette.primaryText} /><Text style={styles.modalPrimaryText}>{detailAssignment.seriesId ? 'Redigera och tilldela detta pass' : 'Redigera och tilldela'}</Text>
              </TouchableOpacity> : null}
              {canManageAssignments && detailAssignment.seriesId && !detailAssignment.templateId ? <>
                <TouchableOpacity style={styles.detailButton} onPress={() => { const initialSeriesId = detailAssignment.seriesId; closeAssignmentDetail(); setSeriesEditor({ initialSeriesId }); }} accessibilityRole="button" accessibilityLabel="Redigera framtida lediga pass i serien">
                  <Feather name="repeat" size={18} color={palette.primaryText} /><Text style={styles.modalPrimaryText}>Ändra framtida lediga pass i serien</Text>
                </TouchableOpacity>
                <Text style={styles.modalHint}>Serieändringar påverkar bara framtida lediga pass. Tilldelade och klara pass behålls.</Text>
              </> : null}
              {canClaimAssignments && detailAssignment.status === 'open' ? <TouchableOpacity style={[styles.detailButton, styles.schedulePrimaryButton]} disabled={claimingAssignmentIds.has(detailAssignment.id)} onPress={() => { void handleClaimAssignment(detailAssignment.id); }} accessibilityRole="button" accessibilityLabel="Ta detta pass">
                <Text style={styles.schedulePrimaryLabel}>{claimingAssignmentIds.has(detailAssignment.id) ? 'Tar pass…' : 'Ta passet'}</Text>
              </TouchableOpacity> : null}
              {canCompleteAssignments && detailAssignment.assigneeId === currentUserId && detailAssignment.status === 'assigned' ? <View style={styles.modalActions}>
                <TouchableOpacity style={styles.detailButton} disabled={savingAssignmentIds.has(detailAssignment.id)} onPress={() => { void handleAssignmentStatus(detailAssignment.id, 'decline'); }} accessibilityRole="button" accessibilityLabel="Släpp detta pass"><Text style={styles.modalPrimaryText}>Kan inte · släpp passet</Text></TouchableOpacity>
                {detailAssignment.date <= todayIso ? (
                  <TouchableOpacity style={[styles.detailButton, styles.schedulePrimaryButton]} disabled={savingAssignmentIds.has(detailAssignment.id)} onPress={() => { void handleAssignmentStatus(detailAssignment.id, 'complete'); }} accessibilityRole="button" accessibilityLabel="Markera detta pass klart"><Text style={styles.schedulePrimaryLabel}>{savingAssignmentIds.has(detailAssignment.id) ? 'Sparar…' : 'Pass klart'}</Text></TouchableOpacity>
                ) : <Text style={styles.modalHint}>Du kan markera passet som klart på passdagen.</Text>}
              </View> : null}
            </ScrollView> : null}
          </Card>
        </View>
      </Modal>
      {mobileAgenda && canAddStandard && standardDate && (
        <StandardPassSheet key={dateTimeScope} date={standardDate} stableId={currentStableId}
          onClose={() => setStandardDate(undefined)}
          onSaved={() => {
            setSelectedAgendaDate(standardDate);
            setStandardDate(undefined);
            toast.showToast('Standardpassen har lagts till.', 'success');
          }} />
      )}
      <NewAssignmentModal
        scopeKey={JSON.stringify([dateTimeScope, assignmentModal.mode, assignmentModal.assignmentId])}
        visible={assignmentModal.visible}
        mode={assignmentModal.mode}
        onClose={() => setAssignmentModal({ visible: false, mode: 'create' })}
        onSubmit={(input) => {
          const fallbackDate =
            assignmentModal.date ?? dateOptions[0]?.value ?? toISODate(new Date());
          const resolvedDate = input.date ?? fallbackDate;
          const resolvedSlot = input.slot ?? assignmentModal.slot ?? 'Morning';
          const resolvedAssign =
            input.assignToCurrentUser ?? assignmentModal.assignToMe ?? false;

          if (assignmentModal.mode === 'edit' && assignmentModal.assignmentId) {
            const assignChanged = resolvedAssign !== (assignmentModal.assignToMe ?? false);
            return handleUpdateAssignment({
              id: assignmentModal.assignmentId,
              date: resolvedDate,
              slot: resolvedSlot,
              labelOverride: input.labelOverride,
              time: input.time,
              note: input.noteProvided
                ? (input.note && input.note.length > 0 ? input.note : '')
                : undefined,
              assignToCurrentUser: assignChanged ? resolvedAssign : undefined,
              assigneeId: input.assigneeId !== (assignmentModal.assigneeId ?? null) ? input.assigneeId : undefined,
            });
          } else {
            return handleCreateAssignment({
              requestId: input.requestId,
              date: resolvedDate,
              slot: resolvedSlot,
              labelOverride: input.labelOverride,
              time: input.time,
              note: input.noteProvided
                ? input.note && input.note.length > 0
                  ? input.note
                  : undefined
                : assignmentModal.note?.trim()
                  ? assignmentModal.note.trim()
                  : undefined,
              assignToCurrentUser: resolvedAssign,
              assigneeId: input.assigneeId,
            });
          }
        }}
        onDelete={
          assignmentModal.mode === 'edit' && assignmentModal.assignmentId
            ? () => handleDeleteAssignment(assignmentModal.assignmentId as string)
            : undefined
        }
        dateOptions={dateOptions}
        initialDate={assignmentModal.date}
        initialSlot={assignmentModal.slot}
        initialLabel={assignmentModal.label}
        initialTime={assignmentModal.time}
        initialNote={assignmentModal.note}
        initialAssignToMe={assignmentModal.assignToMe}
        initialAssigneeId={assignmentModal.assigneeId}
        members={canManageAssignments ? Object.values(users).filter(person => person.membership.some(entry =>
          entry.stableId === currentStableId && ['admin', 'staff', 'rider'].includes(entry.role)))
          .sort((a, b) => a.name.localeCompare(b.name, 'sv')).map(person => ({ id: person.id, name: person.id === currentUserId ? `${person.name} (jag)` : person.name })) : undefined}
      />
    </LinearGradient>
  );
}

const RegularDayCard = React.memo(function RegularDayCard({
  hideHeader,
  isDesktopWeb,
  spacious,
  day,
  date,
  isoDate,
  selected,
  slots,
  openSlots,
  mineSlots,
  claimingAssignmentIds,
  savingAssignmentIds,
  assignmentSaveErrors,
  events,
  mode,
  onClaimOpenAssignment,
  onCreateAssignment,
  onEditAssignment,
  onOpenSeasonAssignment,
  onDeclineAssignment,
  onCompleteAssignment,
}: {
  hideHeader?: boolean;
  isDesktopWeb: boolean;
  spacious: boolean;
  day: string;
  date: string;
  isoDate: string;
  selected?: boolean;
  slots: RegularSlot[];
  openSlots: number;
  mineSlots: number;
  openAssignments: Assignment[];
  claimingAssignmentIds: Set<string>;
  savingAssignmentIds: Set<string>;
  assignmentSaveErrors: Record<string, string>;
  events: { id: string; label: string; color: string }[];
  mode: PassView;
  onClaimOpenAssignment?: (assignmentId?: string, fallback?: { date: string; slot?: AssignmentSlot }) => void;
  onCreateAssignment?: (defaults: { date: string; slot?: AssignmentSlot }) => void;
  onEditAssignment?: (assignmentId: string) => void;
  onOpenSeasonAssignment?: (assignmentId: string) => void;
  onDeclineAssignment?: (assignmentId: string) => void;
  onCompleteAssignment?: (assignmentId: string) => void;
}) {
  const { styles, soft } = useSoftScreen(baseStyles);
  const visibleSlots =
    mode === 'mine'
      ? slots.filter((slot) => slot.isMine)
      : mode === 'open'
        ? slots.filter((slot) => slot.status === 'open')
        : slots;

  const primarySlot = visibleSlots.find(slot => slot.isMine && slot.status === 'assigned' && onCompleteAssignment)
    ?? visibleSlots.find(slot => slot.status === 'open' && onClaimOpenAssignment);

  const handleActionPress = () => {
    if (!onCreateAssignment) {
      return;
    }
    onCreateAssignment({
      date: isoDate,
      slot: slots[0]?.slotType,
    });
  };

  const showFooter = isDesktopWeb && mode !== 'mine' && openSlots === 0 && Boolean(onCreateAssignment);

  const eventsAfterSlots = !isDesktopWeb && !spacious;
  const dayEvents = events.length ? (
    <View style={[styles.dayEventRow, !isDesktopWeb && styles.mobileEvents]}>
      {events.map((event) => (
        <View key={event.id} style={styles.dayEventChip}>
          <View style={[styles.legendDot, { backgroundColor: event.color }]} />
          <Text style={[styles.dayEventText, spacious && { fontSize: 13, lineHeight: 18 }]}>{event.label}</Text>
        </View>
      ))}
    </View>
  ) : null;

  return (
    <Card padded={false} style={[styles.dayCard, !isDesktopWeb && styles.mobileDay, spacious && { gap: 8 }, slots.length === 0 && styles.dayCardEmpty]}>
      {!hideHeader && <View style={[styles.dayHeader, !isDesktopWeb && styles.mobileDayHeader]}>
        <View style={[styles.dayBadge, !isDesktopWeb && !spacious && { paddingVertical: 0 }, selected && isDesktopWeb ? styles.dayBadgeActive : styles.dayBadgeInactive]}>
          <Text style={[styles.dayBadgeText, selected ? styles.dayBadgeTextActive : undefined, !isDesktopWeb && styles.mobileDayTitle]}>
            {day} {date}
          </Text>
        </View>
        <View style={styles.dayStatusGroup}>
          {mode === 'mine' ? (
            <View style={styles.dayStatusPill}>
              <Text style={styles.dayStatusPillText}>
                {mineSlots > 0 ? `${mineSlots} på dig` : 'Inget på dig'}
              </Text>
            </View>
          ) : openSlots > 0 ? (
            <View style={styles.dayStatusPill}>
              <Text style={styles.dayStatusPillText}>{openSlots} {openSlots === 1 ? 'ledigt' : 'lediga'}</Text>
            </View>
          ) : slots.length === 0 ? (
            <Text style={styles.dayStatusLabel}>Inga pass</Text>
          ) : (
            <Text style={styles.dayStatusLabel}>Alla pass täckta</Text>
          )}
          {slots.length === 0 && showFooter ? (
            <TouchableOpacity
              style={styles.dayActionButton}
              activeOpacity={0.85}
              onPress={handleActionPress}
              accessibilityRole="button"
              accessibilityLabel={`Nytt pass ${day} ${date}`}
            >
              <Text style={styles.dayActionLabel}>Nytt pass</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>}
      {!eventsAfterSlots && dayEvents}
      {visibleSlots.length > 0 ? <View style={[styles.daySlots, !isDesktopWeb && styles.mobileSlots, !isDesktopWeb && !spacious && [soft.card, { paddingHorizontal: 16, paddingVertical: 16, gap: 12 }]]}>
        {visibleSlots.map((slot, index) => (
          <ScheduleIcon
            compact={!isDesktopWeb && !spacious}
            key={slot.id}
            isDesktopWeb={isDesktopWeb}
            label={slot.label}
            icon={slot.icon}
            note={slot.note}
            assignedTo={slot.assignedTo}
            isMine={slot.isMine}
            isDefault={slot.isDefault}
            assignedVia={slot.assignedVia}
            time={slot.time}
            primary={slot === primarySlot}
            isLast={index === visibleSlots.length - 1}
            status={slot.status}
            isMissed={slot.isMissed}
            isClaiming={claimingAssignmentIds.has(slot.id)}
            isSaving={savingAssignmentIds.has(slot.id)}
            saveError={assignmentSaveErrors[slot.id]}
            onOpen={onOpenSeasonAssignment ? () => onOpenSeasonAssignment(slot.id) : undefined}
            openLabel={`Öppna ${slot.label} ${isoDate}`}
            onTake={
              slot.status === 'open' && onClaimOpenAssignment
                ? () =>
                    onClaimOpenAssignment?.(slot.id, {
                      date: isoDate,
                      slot: slot.slotType,
                    })
                : undefined
            }
            onManage={slot.status !== 'open' && onEditAssignment ? () => onEditAssignment(slot.id) : undefined}
            onDecline={
              slot.isMine && slot.status === 'assigned' && onDeclineAssignment
                ? () => onDeclineAssignment?.(slot.id)
                : undefined
            }
            onComplete={
              slot.isMine && slot.status === 'assigned' && onCompleteAssignment
                ? () => onCompleteAssignment?.(slot.id)
                : undefined
            }
          />
        ))}
      </View> : null}
      {eventsAfterSlots && dayEvents}
      {showFooter && slots.length > 0 ? (
        <View style={styles.dayFooterRow}>
          <TouchableOpacity
            style={styles.dayActionButton}
            activeOpacity={0.85}
            onPress={handleActionPress}
            accessibilityRole="button"
            accessibilityLabel={`Nytt pass ${day} ${date}`}
          >
            <Text style={styles.dayActionLabel}>Nytt pass</Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </Card>
  );
});

const ScheduleIcon = React.memo(function ScheduleIcon({
  compact,
  isDesktopWeb,
  label,
  icon,
  note,
  assignedTo,
  primary,
  isMine,
  isDefault,
  assignedVia,
  time,
  isLast,
  status,
  isMissed,
  isClaiming,
  isSaving,
  saveError,
  onTake,
  onOpen,
  openLabel,
  onManage,
  onDecline,
  onComplete,
}: {
  compact: boolean;
  isDesktopWeb: boolean;
  label: string;
  icon: RegularSlotIcon;
  note?: string;
  assignedTo?: string;
  primary: boolean;
  isMine: boolean;
  isDefault: boolean;
  assignedVia?: Assignment['assignedVia'];
  time?: string;
  isLast?: boolean;
  status: AssignmentStatus;
  isMissed: boolean;
  isClaiming: boolean;
  isSaving: boolean;
  saveError?: string;
  onTake?: () => void;
  onOpen?: () => void;
  openLabel?: string;
  onManage?: () => void;
  onDecline?: () => void;
  onComplete?: () => void;
}) {
  const { styles, soft, palette } = useSoftScreen(baseStyles);
  const noteColor = note ? resolveNoteColor(note) : undefined;
  const isOpen = status === 'open';
  const isCompleted = status === 'completed';
  const showOpenTag = !note && isOpen && !isMissed;
  const showDefaultTag =
    isMine && status === 'assigned' && (assignedVia === 'default' || isDefault);

  const buttonSurface = !isDesktopWeb && (
    <View testID="action-surface" pointerEvents="none" style={[styles.mobileButtonSurface, primary ? soft.blue : soft.pill, { top: 2, bottom: 2 }]}>{primary && <BlueFill />}</View>
  );
  const renderIcon = () => {
    if (icon === 'sun') {
      return <Ionicons name="sunny-outline" size={20} color={palette.primaryText} />;
    }
    if (icon === 'moon') {
      return <Ionicons name="moon-outline" size={20} color={palette.primaryText} />;
    }
    return <Ionicons name="time-outline" size={20} color={palette.primaryText} />;
  };

  const metadata = (
    <View style={styles.scheduleMeta}>
      <View style={styles.scheduleTimeGroup}>
        {isDesktopWeb ? renderIcon() : <Feather name="clock" size={14} color={soft.link} />}
        {time ? <Text style={[styles.scheduleTime, !isDesktopWeb && { fontSize: 13, color: soft.link }]}>{time}</Text> : null}
      </View>
      {assignedTo ? (
        <View style={styles.scheduleAssigneeRow}>
          {isDesktopWeb ? <Feather name="user" size={12} color={palette.secondaryText} /> : <Text style={styles.scheduleTime}>·</Text>}
          <Text style={[styles.scheduleAssignee, !isDesktopWeb && { fontSize: 13 }]}>{assignedTo}</Text>
        </View>
      ) : null}
      {showDefaultTag ? (
        <View style={[styles.scheduleTag, styles.scheduleTagDefault, !isDesktopWeb && { paddingVertical: 0 }]}>
          {isDesktopWeb ? <Feather name="repeat" size={12} color={palette.secondaryText} /> : <Text style={styles.scheduleTime}>·</Text>}
          <Text style={styles.scheduleTagText}>Standard</Text>
        </View>
      ) : null}
    </View>
  );

  return (
    <View style={[styles.scheduleIcon, !isDesktopWeb && styles.mobileSlot, compact && { paddingHorizontal: 0, paddingVertical: 0 }, isLast && styles.scheduleIconLast,
      isDesktopWeb && isMine && !isCompleted && styles.myScheduleSlot, isDesktopWeb && isCompleted && styles.completedScheduleSlot, !isDesktopWeb && !compact && soft.card]}>
      <View style={styles.scheduleBody}>
        {onOpen ? (
          <TouchableOpacity style={styles.scheduleTitleButton} onPress={onOpen} disabled={isSaving || isClaiming} accessibilityRole="button" accessibilityLabel={openLabel}
            accessibilityHint={isDesktopWeb ? undefined : [time, assignedTo, showDefaultTag && 'Standard'].filter(Boolean).join(' · ')}
            activeOpacity={0.85}>
            {!isDesktopWeb && <View style={[styles.shiftDot, { backgroundColor: isCompleted ? palette.success : isMine ? theme.brand.tint : isOpen ? '#E89B35' : palette.secondaryText }]} />}
            {isDesktopWeb ? <Text style={styles.scheduleLabel}>{label}</Text> : (
              <View style={styles.shiftTitle}>
                {metadata}
                <Text style={styles.mobileScheduleLabel}>{label}</Text>
              </View>
            )}
            <Feather name="chevron-right" size={16} color={palette.primary} />
          </TouchableOpacity>
        ) : <Text style={styles.scheduleLabel}>{label}</Text>}
        <View style={styles.scheduleHeaderRow}>
          {isDesktopWeb || !onOpen ? metadata : null}
          <View style={styles.scheduleActions}>
            {note ? (
              <View style={styles.scheduleTag}>
                <View
                  style={[
                    styles.legendDot,
                    noteColor ? { backgroundColor: noteColor } : styles.legendDotFallback,
                  ]}
                />
                <Text style={styles.scheduleTagText}>{note}</Text>
              </View>
            ) : null}
            {isMissed ? (
              <View style={[styles.scheduleTag, styles.scheduleTagMissed]}>
                <Feather name="alert-triangle" size={12} color={palette.warning} />
                <Text style={[styles.scheduleTagText, styles.scheduleTagMissedText]}>
                  Missat
                </Text>
              </View>
            ) : null}
            {showOpenTag ? (
              <View style={[styles.scheduleTag, isDesktopWeb ? styles.scheduleTagOpen : styles.plainStatus]}>
                <Feather name="alert-circle" size={12} color={palette.primary} />
                <Text style={[styles.scheduleTagText, styles.scheduleTagOpenText]}>
                  Ledigt pass
                </Text>
              </View>
            ) : null}
            {isCompleted ? (
              <View style={[styles.scheduleTag, isDesktopWeb ? styles.scheduleTagComplete : styles.plainStatus]}>
                <Feather name="check" size={12} color={palette.success} />
                <Text style={[styles.scheduleTagText, styles.scheduleTagCompleteText]}>
                  Klart
                </Text>
              </View>
            ) : null}
            {isMine && status === 'assigned' && onDecline ? (
              <View style={styles.scheduleMineActions}>
                <TouchableOpacity
                  style={styles.scheduleCantButton}
                  onPress={onDecline}
                  disabled={isSaving}
                  accessibilityRole="button"
                  accessibilityLabel={`Släpp ${label}`}
                  activeOpacity={0.85}
                >
                  <Text style={styles.scheduleCantLabel}>Kan inte</Text>
                </TouchableOpacity>
                {onComplete ? <MotionButton
                  style={[styles.scheduleManageButton, styles.schedulePrimaryButton, !primary && styles.scheduleSecondaryButton, !isDesktopWeb && styles.mobileTarget, isSaving && styles.scheduleManageButtonDisabled]}
                  onPress={onComplete}
                  disabled={isSaving}
                  accessibilityRole="button"
                  accessibilityLabel={`Markera ${label} klart`}
                  accessibilityState={{ disabled: isSaving, busy: isSaving }}
                  activeOpacity={0.85}
                >
                  {buttonSurface}
                  <Feather name="check" size={16} color={primary ? palette.inverseText : palette.primary} />
                  <Text style={[styles.schedulePrimaryLabel, !isDesktopWeb && styles.mobileButtonLabel, !primary && styles.scheduleSecondaryLabel]}>
                    {isSaving ? 'Sparar…' : 'Pass klart'}
                  </Text>
                </MotionButton> : null}
              </View>
            ) : onTake ? (
              <MotionButton
                style={[
                  styles.scheduleManageButton,
                  styles.schedulePrimaryButton,
                  !primary && styles.scheduleSecondaryButton,
                  !isDesktopWeb && styles.mobileTarget,
                  isClaiming && styles.scheduleManageButtonDisabled,
                ]}
                onPress={onTake}
                activeOpacity={0.85}
                disabled={isClaiming}
                accessibilityRole="button"
                accessibilityLabel={isClaiming ? `Tar ${label}` : `Ta ${label}`}
                accessibilityState={{ disabled: isClaiming, busy: isClaiming }}
              >
                {buttonSurface}
                {isClaiming ? (
                  <ActivityIndicator size="small" color={primary ? palette.inverseText : palette.primary} />
                ) : (
                  <Feather name="plus" size={16} color={primary ? palette.inverseText : palette.primary} />
                )}
                <Text style={[styles.schedulePrimaryLabel, !isDesktopWeb && styles.mobileButtonLabel, !primary && styles.scheduleSecondaryLabel]}>
                  {isClaiming ? 'Tar pass…' : 'Ta pass'}
                </Text>
              </MotionButton>
            ) : onManage ? (
              <TouchableOpacity style={styles.scheduleManageButton} onPress={onManage} activeOpacity={0.85}>
                <Feather name="edit-3" size={14} color={palette.primary} />
                <Text style={styles.scheduleManageLabel}>Hantera</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      </View>
      {saveError ? <Text style={{ color: palette.error }}>{saveError}</Text> : null}
    </View>
  );
});

function CalendarLegendIcon({ id, color: markerColor }: { id: DayEventTone; color: string }) {
  const { styles } = useSoftScreen(baseStyles);
  if (id === 'feeding') {
    return (
      <View style={styles.feedingLegendIcons}>
        <View style={styles.feedingLegendMarker} />
        <FeedingWarning />
      </View>
    );
  }
  if (id === 'cleaning') return <CleaningIcon />;
  if (id === 'riderAway') return <RiderAwayIcon />;
  if (id === 'farrierAway') return <FarrierAwayIcon />;
  return <View style={[styles.legendDot, { backgroundColor: markerColor }]} />;
}

const RidingDayRow = React.memo(function RidingDayRow({
  label,
  upcoming,
  isToday,
  onRegisterRide,
}: {
  label: string;
  upcoming?: string;
  isToday?: boolean;
  onRegisterRide?: () => void;
}) {
  const { styles, palette } = useSoftScreen(baseStyles);
  return (
    <Card style={styles.ridingRow}>
      <View style={styles.ridingInfo}>
        <Text style={[styles.ridingLabel, isToday && styles.ridingLabelActive]}>
          {label}
        </Text>
        {upcoming ? <Text style={styles.ridingSubtitle}>{upcoming}</Text> : null}
      </View>
      {onRegisterRide ? (
        <TouchableOpacity
          style={styles.ridingRegisterButton}
          onPress={onRegisterRide}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel={`Slutför ridpass ${upcoming} ${label}`}
        >
          <Ionicons name="checkmark" size={20} color={palette.primaryText} />
          <Text style={styles.ridingRegisterText}>Slutför ridpass</Text>
        </TouchableOpacity>
      ) : null}
    </Card>
  );
});

function CareEventsSection() {
  const { styles, soft } = useSoftScreen(baseStyles);
  const mobile = !useIsDesktopWeb();
  const { state } = useAppData();
  const router = useRouter();
  const stableId = state.currentStableId;
  const events = state.careEvents
    .filter((event) => event.stableId === stableId)
    .sort((a, b) => `${a.date} ${a.time ?? ''}`.localeCompare(`${b.date} ${b.time ?? ''}`));
  const upcoming = events.filter((event) => event.status === 'planned');
  const past = events.filter((event) => event.status !== 'planned').reverse();
  const horseNameById = (id: string) =>
    state.horses.find((horse) => horse.id === id)?.name ?? 'Okänd häst';
  const contactNameById = (id?: string) =>
    id ? state.externalContacts.find((contact) => contact.id === id)?.name : undefined;

  if (!events.length) {
    return (
      <View style={{ gap: 12 }}>
        <EmptyStateCard
          title="Inga vårdhändelser"
          body="Lägg till vårdhändelser från en hästprofil så syns de här."
        />
      </View>
    );
  }

  const renderRow = (event: typeof events[number]) => (
    <Card key={event.id} tone="muted" style={[styles.careEventCard, soft.dark && soft.card]}>
      <View style={styles.careEventHeader}>
        <Text style={styles.careEventDate}>
          {`${mobile ? mobileDate(event.date) : event.date}${event.time ? ` · ${event.time}` : ''}`}
        </Text>
        <Text style={styles.careEventStatus}>
          {event.status === 'done' ? 'Klart' : event.status === 'cancelled' ? 'Avbokat' : careEventTypeLabels[event.type]}
        </Text>
      </View>
      <Text style={styles.careEventTitle}>{event.title}</Text>
      <Text style={styles.careEventMeta}>
        {[
          event.horseIds.map(horseNameById).join(', '),
          contactNameById(event.contactId),
          event.note,
        ]
          .filter(Boolean)
          .join(' · ')}
      </Text>
      {event.horseIds.length === 1 ? (
        <TouchableOpacity
          onPress={() => router.push(`/horses/${event.horseIds[0]}?from=calendar&section=care`)}
          style={styles.careEventLink}
          activeOpacity={0.85}
          accessibilityRole="button"
        >
          <Text style={styles.careEventLinkText}>Öppna hästprofil →</Text>
        </TouchableOpacity>
      ) : null}
    </Card>
  );

  return (
    <View style={{ gap: mobile ? 24 : 14 }}>
      {upcoming.length ? (
        <View style={{ gap: mobile ? 12 : 10 }}>
          <Text style={styles.careEventSectionTitle}>Kommande vård</Text>
          {upcoming.map(renderRow)}
        </View>
      ) : null}
      {past.length ? (
        <View style={{ gap: mobile ? 12 : 10 }}>
          <Text style={styles.careEventSectionTitle}>Vårdhistorik</Text>
          {past.map(renderRow)}
        </View>
      ) : null}
    </View>
  );
}

const CompetitionCard = React.memo(function CompetitionCard({ event }: { event: CompetitionEvent }) {
  const { styles, palette } = useSoftScreen(baseStyles);
  const mobile = !useIsDesktopWeb();
  if (mobile) {
    const open = event.status === 'open';
    return (
      <View style={styles.mobileCompetition}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={styles.mobileRaceDate}>
            {event.start === event.end ? mobileDate(event.start) : `${mobileDate(event.start)} – ${mobileDate(event.end)}`}
          </Text>
          <Text style={styles.mobileScheduleLabel}>{event.title}</Text>
        </View>
        <Text style={[styles.mobileRaceStatus, !open && { backgroundColor: theme.tints.error, color: palette.error }]}>
          {open ? 'Öppen' : 'Stängd'}
        </Text>
      </View>
    );
  }
  const statusLabel = event.status === 'open' ? 'ÖPPEN' : 'STÄNGD';
  const statusColor = event.status === 'open' ? palette.primary : palette.error;

  return (
    <Card style={styles.competitionCard}>
      <Text style={styles.competitionDate}>
        {event.start}
        {event.end !== event.start ? `\n${event.end}` : ''}
      </Text>
      <View style={styles.competitionDetails}>
        <Text style={styles.competitionTitle}>{event.title}</Text>
      </View>
      <View style={[styles.competitionBadge, { backgroundColor: statusColor }]}>
        <Text style={styles.competitionBadgeText}>{statusLabel}</Text>
      </View>
    </Card>
  );
});

const EmptyStateCard = React.memo(function EmptyStateCard({
  title,
  body,
  actions,
}: {
  title: string;
  body: string;
  actions?: EmptyStateAction[];
}) {
  const { styles } = useSoftScreen(baseStyles);
  return (
    <Card tone="muted" style={styles.emptyStateCard}>
      <Text style={styles.emptyStateTitle}>{title}</Text>
      <Text style={styles.emptyStateBody}>{body}</Text>
      {actions?.length ? (
        <View style={styles.emptyStateActions}>
          {actions.map((action) => {
            const variant = action.variant ?? 'primary';
            const isPrimary = variant === 'primary';
            return (
              <TouchableOpacity
                key={action.label}
                style={[
                  styles.emptyStateAction,
                  isPrimary ? styles.emptyStatePrimary : styles.emptyStateSecondary,
                ]}
                onPress={action.onPress}
                activeOpacity={0.85}
              >
                <Text
                  style={[
                    styles.emptyStateActionText,
                    isPrimary ? styles.emptyStatePrimaryText : styles.emptyStateSecondaryText,
                  ]}
                >
                  {action.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      ) : null}
    </Card>
  );
});

function sortAssignments(assignments: Assignment[]) {
  return [...assignments].sort(
    (a, b) =>
      new Date(`${a.date}T${a.time}`).getTime() - new Date(`${b.date}T${b.time}`).getTime(),
  );
}

function compareBookingTime(a: ArenaBooking, b: ArenaBooking) {
  return (
    new Date(`${a.date}T${a.startTime}`).getTime() -
    new Date(`${b.date}T${b.startTime}`).getTime()
  );
}

function formatShortDateLabel(isoDate: string) {
  const date = new Date(`${isoDate}T00:00:00`);
  return date
    .toLocaleDateString('sv-SE', { weekday: 'short', day: 'numeric', month: 'short' })
    .replace('.', '');
}

function formatClockTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return date.toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' });
}

type MonthWeek = { weekNumber: number; start: string; days: Date[] };

function startOfMonth(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function endOfMonth(date: Date) {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0);
}

function buildMonthWeeks(date: Date): MonthWeek[] {
  const start = startOfWeek(startOfMonth(date));
  const end = endOfWeek(endOfMonth(date));
  const days: Date[] = [];
  const cursor = new Date(start);

  while (cursor <= end) {
    days.push(new Date(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }

  const weeks: MonthWeek[] = [];
  for (let i = 0; i < days.length; i += 7) {
    const weekDays = days.slice(i, i + 7);
    const weekStart = weekDays[0];
    weeks.push({
      weekNumber: getISOWeekNumber(weekStart),
      start: toISODate(weekStart),
      days: weekDays,
    });
  }

  return weeks;
}

function formatMonthLabel(date: Date) {
  const label = date.toLocaleDateString('sv-SE', {
    month: 'long',
    year: 'numeric',
  });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function startOfWeek(date: Date) {
  const result = new Date(date);
  result.setHours(0, 0, 0, 0);
  const day = result.getDay() || 7; // Monday = 1
  if (day !== 1) {
    result.setDate(result.getDate() - (day - 1));
  }
  return result;
}

function endOfWeek(start: Date) {
  const result = new Date(start);
  result.setHours(0, 0, 0, 0);
  result.setDate(result.getDate() + 6);
  return result;
}

function getISOWeekNumber(date: Date) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

function formatWeekRange(start: Date, end: Date) {
  const sameMonth = start.getMonth() === end.getMonth();
  const startLabel = start.toLocaleDateString('sv-SE', {
    day: 'numeric',
    month: sameMonth ? undefined : 'short',
  });
  const endLabel = end.toLocaleDateString('sv-SE', {
    day: 'numeric',
    month: 'short',
  });
  return `${startLabel}–${endLabel}`.replace('.', '');
}

function formatPassNote(note?: string, status?: AssignmentStatus) {
  const cleanedNote = stripAssignmentNoteMetadata(note);
  if (!cleanedNote) {
    return undefined;
  }

  let cleaned = cleanedNote.trim();
  if (!cleaned) {
    return undefined;
  }

  if (status && status !== 'open') {
    cleaned = cleaned.replace(/saknas/gi, '').trim();
    cleaned = cleaned.replace(/^behöver\s+/i, '').trim();
  }

  return cleaned ? capitalizeWord(cleaned) : undefined;
}

function capitalizeWord(value: string) {
  if (!value) {
    return value;
  }
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function resolveNoteColor(note: string) {
  const normalized = note.toLowerCase();
  if (normalized.includes('fodr')) {
    return statusColors.feeding;
  }
  if (normalized.includes('städ') || normalized.includes('mock')) {
    return statusColors.cleaning;
  }
  if (normalized.includes('ryttar')) {
    return statusColors.riderAway;
  }
  if (normalized.includes('farrier') || normalized.includes('hov')) {
    return statusColors.farrierAway;
  }
  if (normalized.includes('vet') || normalized.includes('veterin')) {
    return statusColors.vetAway ?? statusColors.farrierAway;
  }
  if (normalized.includes('kväll')) {
    return statusColors.evening;
  }
  return undefined;
}

const baseStyles = StyleSheet.create({
  mobileCompetition: { flexDirection: 'row', alignItems: 'center', padding: 16, gap: 12, borderRadius: 18, backgroundColor: '#F6F8FB' },
  mobileRaceDate: { fontSize: 14, lineHeight: 20, color: palette.secondaryText, fontFamily: theme.fonts.regular },
  mobileRaceStatus: { fontSize: 13, fontFamily: theme.fonts.medium, color: palette.primary, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 16, overflow: 'hidden', backgroundColor: palette.surfaceTint },
  mobileTools: { flexDirection: 'column', alignItems: 'stretch', gap: 0, borderRadius: 18, backgroundColor: '#F6F8FB', padding: 8 },
  mobileNumber: { fontSize: 16 },
  mobileFilters: { backgroundColor: 'transparent', flexDirection: 'column', paddingHorizontal: 0, gap: 8 },
  mobileActiveFilter: { position: 'absolute', top: 4, bottom: 4, left: 0, right: 0, borderRadius: 18 },
  mobileTarget: { backgroundColor: 'transparent', borderWidth: 0 },
  mobileButtonSurface: { position: 'absolute', top: 4, bottom: 4, left: 0, right: 0, borderRadius: 20 },
  mobileButtonLabel: { fontSize: 13 },
  mobileWeekButton: { width: 44, height: 44 },
  pinnedWeek: { gap: 4, paddingTop: 10 },
  mobileWeekTitle: { minWidth: 72, alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 8 },
  mobileWeek: { gap: 4, paddingHorizontal: 0, flexWrap: 'wrap' },
  mobilePill: { borderRadius: radius.full },
  mobileDate: { backgroundColor: 'transparent', left: 0, right: 0, borderRadius: 22 },
  mobileDay: { marginTop: 0, boxShadow: 'none', borderRadius: 0, backgroundColor: 'transparent', shadowOpacity: 0, elevation: 0, gap: 4 },
  mobileDayHeader: { paddingHorizontal: 0, paddingTop: 0 },
  mobileDayTitle: { fontFamily: theme.fonts.medium, fontSize: 16, lineHeight: 22, color: palette.primaryText, textTransform: 'capitalize' },
  mobileEvents: { paddingHorizontal: 0, gap: 8, paddingBottom: 4 },
  mobileSlots: { paddingHorizontal: 0, gap: 12 },
  mobileSlot: { paddingHorizontal: 16, paddingVertical: 16, borderBottomWidth: 0 },
  shiftTitle: { flex: 1, minWidth: 0, gap: 3 },
  mobileScheduleLabel: { fontSize: 16, lineHeight: 21, fontFamily: theme.fonts.medium, color: palette.primaryText },
  shiftDot: { width: 7, height: 7, borderRadius: 4, marginRight: 3 },
  plainStatus: { paddingHorizontal: 0 },
  calendarIntro: { gap: 8, paddingTop: 8, paddingBottom: 8 },
  calendarEyebrow: { fontFamily: theme.fonts.medium, fontSize: 11, letterSpacing: 1.4, color: palette.secondaryText },
  calendarHeading: { fontFamily: theme.fonts.medium, fontSize: 27, lineHeight: 34, letterSpacing: -0.7, color: palette.primaryText },
  calendarDescription: { fontFamily: theme.fonts.regular, fontSize: 14, lineHeight: 21, color: palette.secondaryText },
  categoryRow: { gap: 12, borderBottomWidth: 1, borderBottomColor: palette.border },
  categoryRowMobile: { flexGrow: 1, gap: 4, borderBottomWidth: 0 },
  categoryButtonMobile: { flexGrow: 1, minWidth: 44, paddingHorizontal: 2, alignItems: 'center' },
  categoryTextMobile: { fontSize: 13 },
  categoryButton: { minHeight: 44, paddingHorizontal: 12, borderBottomWidth: 2, borderBottomColor: 'transparent', justifyContent: 'center' },
  categoryButtonActive: { borderBottomColor: theme.brand.tint },
  categoryText: { fontFamily: theme.fonts.regular, fontSize: 14, color: palette.secondaryText },
  categoryTextActive: { fontFamily: theme.fonts.medium, color: palette.primaryText },
  planningRow: { flexDirection: 'row', alignItems: 'center' },
  planningRowMobile: { justifyContent: 'flex-end', flexWrap: 'wrap', gap: 8 },
  mobilePassButton: { paddingHorizontal: 8, minWidth: 44, minHeight: 48, flex: 0, alignItems: 'center' },
  recurringMobile: { paddingHorizontal: 8 },
  datePanel: { gap: 8 },
  datePanelMobile: { gap: 4, overflow: 'hidden', padding: 4, borderRadius: 26 },
  dateActiveText: { color: '#084778' },
  dateDotSelected: { backgroundColor: palette.primary },
  dateStrip: { flexGrow: 1, flexDirection: 'row', gap: 0},
  dateActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' },
  dateHint: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8 },
  dateHintLabel: { fontFamily: theme.fonts.regular, fontSize: 12, color: palette.secondaryText },
  dateButton: { flex: 1, minWidth: space.touchTarget, minHeight: 80, paddingVertical: 8, alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 0, borderColor: palette.border, borderRadius: 18, backgroundColor: 'transparent' },
  dateButtonMobile: { flex: 0, width: MOBILE_DAY_TARGET, minWidth: MOBILE_DAY_TARGET, height: 56, minHeight: 56, paddingVertical: 0, gap: 0, borderRadius: 22 },
  dateSurface: {
    ...StyleSheet.absoluteFill, left: 2, right: 2, borderRadius: 16,
    backgroundColor: palette.surface, borderWidth: 0, borderColor: palette.border,
  },
  dateButtonActive: { backgroundColor: '#D4EAFF', borderColor: theme.brand.tint, borderWidth: 1 },
  dateWeekday: { fontFamily: theme.fonts.regular, fontSize: 12, color: palette.secondaryText },
  dateNumber: { fontVariant: ['tabular-nums'], fontFamily: theme.fonts.medium, fontSize: 18, color: palette.primaryText },
  dateDot: { width: 4, height: 4, borderRadius: 2, backgroundColor: 'transparent' },
  dateDotScheduled: { backgroundColor: palette.primary },
  textControl: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingHorizontal: 4 },
  textControlLabel: { fontFamily: theme.fonts.medium, fontSize: 12, color: palette.secondaryText },
  passToolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16 },
  passViewGroup: { flexDirection: 'row', borderRadius: 24, backgroundColor: '#E6EDF5', paddingHorizontal: 2 },
  passViewButton: { minHeight: 44, paddingHorizontal: 16, borderRadius: 21, justifyContent: 'center' },
  passViewButtonActive: { backgroundColor: palette.surface },
  passViewText: { fontFamily: theme.fonts.regular, fontSize: 13, color: palette.secondaryText },
  passViewTextActive: { fontFamily: theme.fonts.medium, color: palette.primaryText },
  assignmentDetail: { gap: 16 },
  detailTitle: { fontFamily: theme.fonts.medium, fontSize: 25, lineHeight: 32, color: palette.primaryText, letterSpacing: -0.5 },
  detailBody: { fontFamily: theme.fonts.regular, fontSize: 14, lineHeight: 21, color: palette.primaryText },
  detailLoadError: { fontFamily: theme.fonts.regular, fontSize: 13, lineHeight: 20, color: palette.error },
  detailMeta: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 16, borderTopWidth: 1, borderBottomWidth: 1, borderColor: palette.border },
  detailButton: { minHeight: 48, flexShrink: 1, paddingHorizontal: 16, paddingVertical: 16, borderRadius: 14, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.surface, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },

  filterButton: {
    flex: 1,
    minWidth: 0,
  },
  filterChipActive: {
    backgroundColor: palette.surface,
  },
  utilityButton: {
    flex: 1,
    maxWidth: 100,
    minWidth: 0,
  },
  subFilterChipActive: {
    backgroundColor: palette.surfaceMuted,
  },
  feedingLegendIcons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  feedingLegendMarker: {
    width: 12,
    height: 12,
    borderRadius: 1.2,
    borderLeftWidth: 1.2,
    borderLeftColor: '#FF0000',
    backgroundColor: 'rgba(255,0,0,0.1)',
  },
  ridingInfo: {
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 0,
  },
  background: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 16,
    paddingBottom: 0,
    gap: 20,
    paddingTop: 10,
  },
  contentMobile: { gap: 4, paddingTop: 0 },
  contentDesktop: {
    maxWidth: 1120,
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: 36,
    paddingBottom: 40,
  },
  pageHeader: {
    marginBottom: 0,
  },
  pageHeaderDesktop: {
    maxWidth: 1120,
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: 36,
    marginBottom: 12,
  },
  onboardingBackButton: {
    marginTop: 12,
    marginHorizontal: 20,
    paddingVertical: 10,
    borderRadius: radius.full,
    alignItems: 'center',
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
  },
  onboardingBackText: {
    fontFamily: theme.fonts.medium,
    color: palette.primaryText,
    fontWeight: '500',
  },
  filterRow: {
    flexDirection: 'row',
    padding: 5,
    width: '100%',
    maxWidth: 350,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
    backgroundColor: palette.surfaceMuted,
    borderRadius: 12,
    borderWidth: 0,
  },
  filterRowDesktop: {
    maxWidth: 520,
    alignSelf: 'flex-start',
  },
  subFilterRow: {
    flexDirection: 'row',
    width: '100%',
    maxWidth: 350,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    marginTop: -12,
    marginBottom: -8,
  },
  subFilterRowDesktop: {
    maxWidth: 520,
    alignSelf: 'flex-start',
  },
  filterChip: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    paddingVertical: 10,
    minHeight: 48,
    borderRadius: 8,
    borderWidth: 0,
    backgroundColor: 'transparent',
  },
  filterChipDesktop: {
    paddingHorizontal: 14,
  },
  subFilterChip: {
    paddingHorizontal: 4,
    paddingVertical: 8,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    borderRadius: 8,
    borderWidth: 0,
    backgroundColor: 'transparent',
  },
  subFilterChipDesktop: {
    paddingHorizontal: 10,
  },
  filterChipText: {
    fontFamily: theme.fonts.regular,
    fontSize: 15,
    fontWeight: '400',
    color: palette.primaryText,
  },
  filterChipTextActive: {
    fontFamily: theme.fonts.medium,
    fontWeight: '500',
    color: palette.primaryText,
  },
  subFilterText: {
    fontFamily: theme.fonts.regular,
    fontSize: 12,
    fontWeight: '400',
    color: palette.secondaryText,
  },
  subFilterTextActive: {
    fontFamily: theme.fonts.medium,
    fontWeight: '500',
    color: palette.primaryText,
  },
  legendCard: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
    maxWidth: 351,
    width: '100%',
    alignSelf: 'center',
    justifyContent: 'center',
  },
  legendCardDesktop: {
    maxWidth: '100%',
    alignSelf: 'flex-start',
    justifyContent: 'flex-start',
  },
  recurringRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  legendToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    paddingHorizontal: 8,
    gap: 6,
  },
  legendToggleText: {
    fontFamily: theme.fonts.regular,
    fontSize: 13,
    color: palette.secondaryText,
  },
  recurringRowDesktop: {
    paddingHorizontal: 6,
  },
  recurringButton: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, minHeight: 44 },
  recurringButtonText: { fontFamily: theme.fonts.medium, fontSize: 13, color: palette.primary },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.full,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: radius.full,
  },
  legendDotFallback: {
    backgroundColor: palette.secondaryText,
  },
  legendLabel: {
    fontFamily: theme.fonts.regular,
    fontSize: 12,
    fontWeight: '400',
    color: palette.primaryText,
  },
  monthSection: {
    gap: 16,
    paddingBottom: 12,
  },
  monthHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 6,
    paddingHorizontal: 6,
  },
  monthNavButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthLabel: {
    fontFamily: theme.fonts.medium,
    fontSize: 15,
    fontWeight: '500',
    color: palette.primaryText,
  },
  monthWeekHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 4,
  },
  monthWeekHeaderLabel: {
    fontFamily: theme.fonts.medium,
    flex: 1,
    fontSize: 12,
    fontWeight: '500',
    color: palette.secondaryText,
    textAlign: 'center',
    letterSpacing: 0.3,
  },
  monthWeekHeaderWeekLabel: {
    flex: 0,
    width: 32,
  },
  monthGrid: {
    gap: 10,
  },
  monthWeekRow: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'stretch',
  },
  monthWeekNumber: {
    width: 32,
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingTop: 10,
  },
  monthWeekNumberText: {
    fontFamily: theme.fonts.medium,
    fontSize: 11,
    color: palette.secondaryText,
    fontWeight: '500',
  },
  monthDayCell: {
    flex: 1,
    minHeight: 120,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: radius.md,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
    gap: 6,
  },
  monthDayCellMuted: {
    backgroundColor: palette.surfaceMuted,
    borderColor: palette.borderMuted,
    opacity: 0.75,
  },
  monthDayCellToday: {
    borderColor: palette.primaryText,
    borderWidth: 1,
  },
  monthDayHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  monthDayNumber: {
    fontFamily: theme.fonts.medium,
    fontSize: 14,
    fontWeight: '500',
    color: palette.primaryText,
  },
  monthDayNumberMuted: {
    color: palette.secondaryText,
  },
  todayPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.full,
    backgroundColor: palette.surfaceMuted,
  },
  todayPillText: {
    fontFamily: theme.fonts.medium,
    fontSize: 10,
    fontWeight: '500',
    color: palette.primaryText,
  },
  monthEventRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  monthEventDot: {
    width: 8,
    height: 8,
    borderRadius: radius.full,
  },
  monthEventMore: {
    fontFamily: theme.fonts.regular,
    fontSize: 10,
    color: palette.secondaryText,
  },
  monthAssignmentList: {
    gap: 6,
  },
  monthAssignmentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  monthSlotDot: {
    width: 8,
    height: 8,
    borderRadius: radius.full,
  },
  monthAssignmentText: {
    fontFamily: theme.fonts.medium,
    flex: 1,
    minWidth: 0,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '500',
    color: palette.primaryText,
  },
  monthAssignmentOpen: {
    color: palette.primary,
  },
  monthAssignmentDone: {
    color: palette.secondaryText,
    textDecorationLine: 'line-through',
  },
  monthMoreText: {
    fontFamily: theme.fonts.regular,
    fontSize: 11,
    color: palette.secondaryText,
  },
  weekRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
    paddingHorizontal: 1,
  },
  listHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
    paddingHorizontal: 4,
    paddingVertical: 4,
  },
  listHeaderAction: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.full,
    backgroundColor: palette.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
  },
  listHeaderActionText: {
    fontFamily: theme.fonts.medium,
    fontSize: 13,
    fontWeight: '500',
    color: palette.primary,
  },
  weekButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekButtonDisabled: {
    opacity: 0.6,
  },
  weekTitleBlock: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  weekTitle: {
    fontFamily: theme.fonts.medium,
    fontSize: 15,
    fontWeight: '500',
    color: palette.primaryText,
  },
  weekSubtitle: {
    fontFamily: theme.fonts.regular,
    fontSize: 12,
    fontWeight: '400',
    color: palette.secondaryText,
  },
  scheduleList: {
    gap: 20,
  },
  scheduleListDesktop: {
    maxWidth: 1048,
    width: '100%',
    alignSelf: 'flex-start',
  },
  emptyAction: { borderRadius: 24, minHeight: 48, paddingHorizontal: 12, justifyContent: 'center', alignItems: 'center' },
  emptyLabel: { fontSize: 15, fontFamily: theme.fonts.medium, textAlign: 'center' },
  emptyStateCard: {
    padding: 20,
    gap: 10,
    borderRadius: 12,
    backgroundColor: palette.surface,
  },
  emptyStateTitle: {
    fontFamily: theme.fonts.regular,
    fontSize: 17,
    fontWeight: '400',
    color: palette.primaryText,
  },
  emptyStateBody: {
    fontFamily: theme.fonts.regular,
    fontSize: 13,
    color: palette.secondaryText,
    lineHeight: 18,
  },
  emptyStateActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 4,
  },
  emptyStateAction: {
    flexGrow: 1,
    minWidth: 140,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyStateActionText: {
    fontFamily: theme.fonts.medium,
    fontSize: 13,
    fontWeight: '500',
  },
  emptyStatePrimary: {
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
  },
  emptyStatePrimaryText: {
    fontFamily: theme.fonts.medium,
    color: palette.primaryText,
    fontWeight: '500',
  },
  emptyStateSecondary: {
    backgroundColor: palette.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
  },
  emptyStateSecondaryText: {
    color: palette.primaryText,
  },
  dayCard: { paddingBottom: 6, gap: 6, borderRadius: 20, backgroundColor: palette.surface },
  dayCardEmpty: {
    paddingBottom: 15,
  },
  dayHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 16,
    gap: 8,
  },
  dayBadge: {
    borderRadius: radius.full,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  dayBadgeInactive: {
    backgroundColor: 'transparent',
    paddingHorizontal: 0,
  },
  dayBadgeActive: {
    backgroundColor: palette.surfaceMuted,
    borderWidth: 1,
    borderColor: palette.border,
  },
  dayBadgeText: {
    fontFamily: theme.fonts.medium,
    fontSize: 12,
    fontWeight: '500',
    color: palette.secondaryText,
  },
  dayBadgeTextActive: {
    color: palette.primaryText,
  },
  dayStatusGroup: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    flexShrink: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 6,
  },
  dayEventRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 15,
  },
  dayEventChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dayEventText: {
    fontFamily: theme.fonts.medium,
    fontSize: 12,
    fontWeight: '500',
    color: palette.secondaryText,
  },
  dayStatusPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
  },
  dayStatusPillText: {
    fontFamily: theme.fonts.medium,
    fontSize: 12,
    fontWeight: '500',
    color: palette.primary,
  },
  dayStatusLabel: {
    fontFamily: theme.fonts.regular,
    fontSize: 12,
    color: palette.secondaryText,
  },
  daySlots: {
    flexDirection: 'column', paddingHorizontal: 8, gap: 6,
  },
  myScheduleSlot: { borderLeftColor: theme.brand.tint, borderLeftWidth: 3, backgroundColor: '#F3F9FF', borderRadius: 12 },
  completedScheduleSlot: { borderLeftColor: '#75BC99', borderLeftWidth: 3, backgroundColor: '#F4FBF7', borderRadius: 12 },
  scheduleIcon: { width: '100%', paddingHorizontal: 12, paddingVertical: 5, minHeight: 44 },
  scheduleIconLast: {
    borderBottomWidth: 0,
  },
  scheduleContent: {
    flex: 1,
    gap: 6,
  },
  scheduleTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  scheduleTitleBlock: {
    flex: 1,
    gap: 6,
  },
  scheduleBody: {
    gap: 4,
  },
  scheduleHeaderRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  scheduleTitleButton: {
    minHeight: 44,
    alignSelf: 'stretch',
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    gap: 6,
  },
  scheduleActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    flexGrow: 1,
    justifyContent: 'flex-end',
    alignItems: 'center',
    maxWidth: '100%',
    gap: 8,
  },
  scheduleMeta: {
    maxWidth: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  scheduleTime: { fontVariant: ['tabular-nums'],
    fontFamily: theme.fonts.regular,
    fontSize: 12,
    fontWeight: '400',
    color: palette.secondaryText,
  },
  scheduleTimeGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  scheduleLabel: {
    fontFamily: theme.fonts.medium,
    flex: 1,
    flexShrink: 1,
    fontSize: 16,
    fontWeight: '500',
    color: palette.primaryText,
  },
  scheduleTag: {
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.full,
  },
  scheduleTagOpen: {
    backgroundColor: palette.surfaceMuted,
  },
  scheduleTagMissed: {
    backgroundColor: 'rgba(255,149,0,0.14)',
  },
  scheduleTagComplete: {
    backgroundColor: 'rgba(27,169,122,0.14)',
  },
  scheduleTagDefault: { backgroundColor: 'transparent', paddingHorizontal: 0 },
  scheduleTagText: {
    flexShrink: 1,
    fontFamily: theme.fonts.regular,
    fontSize: 12,
    fontWeight: '400',
    color: palette.secondaryText,
  },
  scheduleTagOpenText: {
    color: palette.primary,
  },
  scheduleTagMissedText: {
    color: palette.warning,
  },
  scheduleTagCompleteText: {
    color: palette.success,
  },
  scheduleAssigneeRow: {
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  scheduleAssignee: {
    flexShrink: 1,
    fontFamily: theme.fonts.regular,
    fontSize: 12,
    fontWeight: '400',
    color: palette.primaryText,
  },
  scheduleManageButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 33,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.primaryText,
    minHeight: 48,
    justifyContent: 'center',
  },
  scheduleMineActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 6,
  },
  scheduleCantButton: {
    paddingHorizontal: 10,
    minHeight: 48,
    justifyContent: 'center',
  },
  scheduleCantLabel: {
    fontFamily: theme.fonts.medium,
    fontSize: 12,
    fontWeight: '500',
    color: palette.secondaryText,
  },
  scheduleManageLabel: {
    fontFamily: theme.fonts.regular,
    fontSize: 12,
    fontWeight: '400',
    color: palette.primaryText,
  },
  schedulePrimaryButton: { backgroundColor: palette.primaryText, borderColor: palette.primaryText, borderRadius: 24, minHeight: 44 },
  scheduleManageButtonDisabled: {
    opacity: 0.65,
  },
  scheduleSecondaryButton: { backgroundColor: '#E4F2FF', borderColor: '#E4F2FF' },
  scheduleSecondaryLabel: { color: palette.primary },
  schedulePrimaryLabel: {
    fontFamily: theme.fonts.medium,
    fontSize: 14,
    color: palette.inverseText,
  },
  dayFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingHorizontal: 15,
    paddingBottom: 5,
  },
  dayStatusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255, 214, 10, 0.16)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.full,
  },
  dayStatusBadgeText: {
    fontFamily: theme.fonts.medium,
    fontSize: 12,
    fontWeight: '500',
    color: palette.warning,
  },
  dayActionButton: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 33,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
    minHeight: 48,
    justifyContent: 'center',
  },
  dayActionButtonPrimary: {
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
  },
  dayActionLabel: {
    fontFamily: theme.fonts.regular,
    fontSize: 12,
    fontWeight: '400',
    color: palette.primaryText,
  },
  dayActionLabelPrimary: {
    color: palette.primaryText,
  },
  ridingSection: {
    gap: 18,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  sectionTitle: {
    fontFamily: theme.fonts.regular,
    fontSize: 17,
    fontWeight: '400',
    color: palette.primaryText,
  },
  sectionMeta: {
    fontFamily: theme.fonts.regular,
    fontSize: 12,
    color: palette.secondaryText,
  },
  sectionActionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    minHeight: 48,
    borderRadius: 33,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
  },
  sectionActionText: {
    fontFamily: theme.fonts.medium,
    fontSize: 12,
    fontWeight: '500',
    color: palette.primaryText,
  },
  ridingList: {
    gap: 10,
  },
  bookingGroups: {
    gap: 14,
  },
  bookingGroup: {
    gap: 10,
  },
  rideLogGroups: {
    gap: 14,
  },
  rideLogGroup: {
    gap: 10,
  },
  bookingDate: {
    fontFamily: theme.fonts.medium,
    fontSize: 12,
    fontWeight: '500',
    color: palette.secondaryText,
    letterSpacing: 0.3,
  },
  bookingList: {
    gap: 10,
  },
  rideLogList: {
    gap: 10,
  },
  bookingCard: {
    padding: 15,
    gap: 6,
    backgroundColor: palette.surface,
    borderRadius: 12,
  },
  rideLogCard: {
    padding: 15,
    gap: 6,
    backgroundColor: palette.surface,
    borderRadius: 12,
  },
  bookingRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  rideLogRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  bookingInfo: {
    flex: 1,
    gap: 4,
  },
  rideLogInfo: {
    flex: 1,
    gap: 4,
  },
  bookingTime: {
    fontFamily: theme.fonts.medium,
    fontSize: 14,
    fontWeight: '500',
    color: palette.primaryText,
  },
  rideLogHorse: {
    fontFamily: theme.fonts.medium,
    fontSize: 14,
    fontWeight: '500',
    color: palette.primaryText,
  },
  bookingPurpose: {
    fontFamily: theme.fonts.regular,
    fontSize: 13,
    color: palette.primaryText,
  },
  rideLogMeta: {
    fontFamily: theme.fonts.regular,
    fontSize: 12,
    color: palette.secondaryText,
  },
  bookingMeta: {
    fontFamily: theme.fonts.regular,
    fontSize: 11,
    color: palette.secondaryText,
  },
  bookingNote: {
    fontFamily: theme.fonts.regular,
    fontSize: 12,
    color: palette.secondaryText,
    marginTop: 4,
  },
  bookingDelete: {
    width: 48,
    height: 48,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.surfaceMuted,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
  },
  dayEventList: {
    gap: 10,
  },
  dayEventCard: {
    padding: space.lg,
  },
  dayEventCardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  dayEventToneDot: {
    width: 10,
    height: 10,
    borderRadius: radius.full,
  },
  dayEventInfo: {
    flex: 1,
    gap: 4,
  },
  dayEventLabel: {
    fontFamily: theme.fonts.medium,
    fontSize: 14,
    fontWeight: '500',
    color: palette.primaryText,
  },
  dayEventMeta: {
    fontFamily: theme.fonts.regular,
    fontSize: 12,
    color: palette.secondaryText,
  },
  dayEventDelete: {
    width: 48,
    height: 48,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.surfaceMuted,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
  },
  arenaStatusList: {
    gap: 10,
  },
  statusQuickRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  statusQuickButton: {
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
    backgroundColor: palette.surface,
  },
  statusQuickText: {
    fontFamily: theme.fonts.medium,
    fontSize: 12,
    fontWeight: '500',
    color: palette.primaryText,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(9,13,25,0.45)',
    alignItems: 'center',
    justifyContent: 'flex-end',
    padding: 0,
  },
  modalKeyboard: {
    width: '100%',
    maxHeight: '100%',
    alignItems: 'center',
  },
  modalCard: { paddingBottom: 32, borderTopRightRadius: 24, borderTopLeftRadius: 24,
    maxHeight: '90%',
    width: '100%',
    maxWidth: 560,
    padding: space.lg,
    gap: 16,
  },
  modalTitle: {
    fontFamily: theme.fonts.medium,
    fontSize: 18,
    fontWeight: '500',
    color: palette.primaryText,
  },
  modalField: {
    gap: 6,
  },
  modalHint: {
    fontFamily: theme.fonts.regular,
    fontSize: 12,
    color: palette.secondaryText,
  },
  modalLabel: {
    fontFamily: theme.fonts.medium,
    fontSize: 12,
    fontWeight: '500',
    color: palette.secondaryText,
  },
  modalInput: {
    minHeight: 48,
    fontFamily: theme.fonts.regular,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: palette.primaryText,
    backgroundColor: palette.surface,
  },
  modalRow: {
    flexDirection: 'row',
    gap: 12,
  },
  modalFieldFlex: {
    flex: 1,
    gap: 6,
  },
  weekdayRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  weekdayChip: {
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekdayChipActive: {
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
  },
  weekdayText: {
    fontFamily: theme.fonts.medium,
    fontSize: 12,
    fontWeight: '500',
    color: palette.secondaryText,
  },
  weekdayTextActive: {
    color: palette.primaryText,
  },
  recurringAssignToggle: {
    marginTop: 4,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.surfaceMuted,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
  },
  recurringAssignToggleActive: {
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
  },
  recurringAssignText: {
    fontFamily: theme.fonts.medium,
    fontSize: 12,
    fontWeight: '500',
    color: palette.secondaryText,
  },
  recurringAssignTextActive: {
    color: palette.primaryText,
  },
  modalActions: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 4,
  },
  modalGhostButton: { borderWidth: 0,
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.full,
    backgroundColor: palette.surfaceMuted,
  },
  modalGhostText: {
    fontFamily: theme.fonts.medium,
    fontSize: 13,
    fontWeight: '500',
    color: palette.primaryText,
  },
  modalPrimaryButton: {
    minHeight: 56,
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
  },
  modalPrimaryButtonDisabled: {
    opacity: 0.5,
  },
  modalPrimaryText: {
    fontFamily: theme.fonts.medium,
    fontSize: 13,
    fontWeight: '500',
    color: palette.primaryText,
  },
  toneRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  selectorRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  selectorChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.full,
    backgroundColor: palette.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
  },
  selectorChipActive: {
    borderColor: palette.primaryText,
    backgroundColor: palette.surfaceMuted,
  },
  selectorChipText: {
    fontFamily: theme.fonts.medium,
    fontSize: 12,
    fontWeight: '500',
    color: palette.secondaryText,
  },
  selectorChipTextActive: {
    color: palette.primaryText,
  },
  toneChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.full,
    backgroundColor: palette.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
  },
  toneChipActive: {
    borderColor: palette.primaryText,
    backgroundColor: palette.surfaceMuted,
  },
  toneLabel: {
    fontFamily: theme.fonts.medium,
    fontSize: 12,
    fontWeight: '500',
    color: palette.secondaryText,
  },
  toneLabelActive: {
    color: palette.primaryText,
  },
  toneDot: {
    width: 8,
    height: 8,
    borderRadius: radius.full,
  },
  ridingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 10,
    gap: 10,
    flexWrap: 'wrap',
    backgroundColor: palette.surface,
    borderRadius: 12,
    borderColor: palette.border,
    borderWidth: 1.5,
  },
  ridingRowActive: {
    backgroundColor: palette.surfaceMuted,
    borderColor: palette.primaryText,
    borderWidth: StyleSheet.hairlineWidth,
  },
  ridingLabel: {
    fontFamily: theme.fonts.medium,
    alignSelf: 'flex-start',
    fontSize: 12,
    fontWeight: '500',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.full,
    overflow: 'hidden',
    color: palette.primaryText,
  },
  ridingLabelActive: {
    backgroundColor: palette.surfaceMuted,
    color: palette.primaryText,
  },
  ridingSubtitle: {
    fontFamily: theme.fonts.regular,
    marginTop: 4,
    fontSize: 12,
    color: palette.secondaryText,
  },
  ridingRegisterButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    minHeight: 48,
    backgroundColor: palette.surface,
    borderColor: palette.primaryText,
    borderWidth: 1,
    borderRadius: 33,
    paddingVertical: 10,
    paddingHorizontal: 15,
  },
  ridingRegisterText: {
    fontFamily: theme.fonts.regular,
    fontSize: 12,
    fontWeight: '400',
    color: palette.primaryText,
  },
  competitionSection: {
    gap: 16,
  },
  competitionCategory: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    minHeight: 48,
    paddingHorizontal: 15,
    paddingVertical: 10,
  },
  competitionCategoryText: {
    fontFamily: theme.fonts.medium,
    fontSize: 15,
    fontWeight: '500',
    color: palette.primaryText,
  },
  competitionList: {
    gap: 0,
  },
  competitionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 15,
    borderRadius: 0,
    borderWidth: 0,
    borderBottomWidth: 1,
    borderColor: palette.border,
    backgroundColor: 'transparent',
    shadowOpacity: 0,
    elevation: 0,
  },
  careEventSectionTitle: {
    fontFamily: theme.fonts.medium,
    fontSize: 12,
    fontWeight: '500',
    color: palette.secondaryText,
    textTransform: 'uppercase',
  },
  careEventCard: {
    padding: space.md,
    gap: 6,
  },
  careEventHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  careEventDate: {
    fontFamily: theme.fonts.medium,
    fontSize: 12,
    fontWeight: '500',
    color: palette.primaryText,
    textTransform: 'uppercase',
  },
  careEventStatus: {
    fontFamily: theme.fonts.medium,
    fontSize: 11,
    fontWeight: '500',
    color: palette.primary,
    textTransform: 'uppercase',
  },
  careEventTitle: {
    fontFamily: theme.fonts.medium,
    fontSize: 15,
    fontWeight: '500',
    color: palette.primaryText,
  },
  careEventMeta: {
    fontFamily: theme.fonts.regular,
    fontSize: 13,
    color: palette.secondaryText,
  },
  careEventLink: {
    alignSelf: 'flex-start',
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: palette.surface,
  },
  careEventLinkText: {
    fontFamily: theme.fonts.medium,
    fontSize: 12,
    fontWeight: '500',
    color: palette.primary,
  },
  competitionDate: {
    fontFamily: theme.fonts.regular,
    width: 56,
    fontSize: 12,
    fontWeight: '400',
    color: palette.primaryText,
    lineHeight: 16,
  },
  competitionDetails: {
    flex: 1,
    minWidth: 0,
  },
  competitionTitle: {
    fontFamily: theme.fonts.regular,
    fontSize: 12,
    fontWeight: '400',
    color: palette.primaryText,
    lineHeight: 16,
  },
  competitionBadge: {
    alignSelf: 'center',
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 3,
  },
  competitionBadgeText: {
    fontFamily: theme.fonts.medium,
    fontSize: 10,
    fontWeight: '500',
    color: palette.primaryText,
  },
});
