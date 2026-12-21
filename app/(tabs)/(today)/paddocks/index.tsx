import { useSoftScreen } from '@/design/softUI';
import { mobileDate } from '@/lib/mobileDate';
import { MotionModal as Modal } from '@/components/Motion';
import { sourceTab } from '@/lib/todayNavigation';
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
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Feather } from '@expo/vector-icons';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { theme } from '@/components/theme';
import { ScreenHeader } from '@/components/ScreenHeader';
import { DataSyncStatus } from '@/components/DataSyncStatus';
import { PrivateImage } from '@/components/PrivateImage';
import { HeaderIconButton, Card, mobileUI as baseMobileUI } from '@/components/Primitives';
import { StableSwitcher } from '@/components/StableSwitcher';
import { color, radius, space } from '@/design/tokens';
import { useAppData, resolveStableSettings } from '@/context/AppDataContext';
import { confirmAction } from '@/lib/confirm';
import { generateId } from '@/lib/ids';
import type { Horse, Paddock, PaddockImage, UpsertPaddockInput, UpdateHorseDayStatusInput } from '@/context/AppDataContext';
import { useToast } from '@/components/ToastProvider';
import { createPaddocksPrintHtml } from '@/lib/paddocksPrint';
import { getHorsePaddocks, getPaddockHorses, getPaddockHorseNames, hasUnconfirmedPaddockLinks } from '@/lib/paddockLinks';
import { toISODate } from '@/lib/schedule';
import { useIsDesktopWeb, webStickyStyle } from '@/hooks/useIsDesktopWeb';

const palette = theme.colors;
const webPaddockModalOverlayStyle =
  Platform.OS === 'web'
    ? ({
        position: 'fixed',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        zIndex: 1000,
      } as const)
    : undefined;
const webPaddockModalSheetStyle =
  Platform.OS === 'web'
    ? ({
        position: 'fixed',
        top: 40,
        left: '50%',
        width: 'min(640px, calc(100vw - 32px))',
        maxHeight: 'calc(100vh - 80px)',
        marginLeft: 'calc(-1 * min(320px, calc((100vw - 32px) / 2)))',
        overflowY: 'auto',
        zIndex: 1001,
      } as const)
    : undefined;

type PaddockDraft = {
  id?: string;
  name: string;
  horseIds: string[];
  legacyHorseNames: Paddock['horseNames'];
  expectedRevision: number | null;
  linksReady: boolean;
  image: PaddockImage | null;
  season: NonNullable<Paddock['season']>;
};

const draftFromPaddock = (paddock?: Paddock): PaddockDraft => ({
  id: paddock?.id,
  name: paddock?.name ?? '',
  horseIds: [...(paddock?.horseIds ?? [])],
  legacyHorseNames: paddock?.linksReady ? [] : [...(paddock?.horseNames ?? [])],
  expectedRevision: paddock?.revision ?? null,
  linksReady: paddock ? paddock.linksReady : true,
  image: paddock?.image ?? null,
  season: paddock?.season ?? 'yearRound',
});

function formatPaddockCaption(names: string[], linksUnconfirmed = false) {
  if (names.length === 0) {
    return linksUnconfirmed ? 'Hästkopplingar ej bekräftade' : 'Inga hästar angivna';
  }
  if (names.length <= 2) {
    return names.join(', ');
  }
  return `${names.slice(0, 2).join(', ')} +${names.length - 2}`;
}

function formatStatusHorseLabel(horse: Horse, horses: readonly Horse[], users: Record<string, { name: string }>) {
  const sameName = horses.filter((other) => other.stableId === horse.stableId && other.name === horse.name);
  if (sameName.length <= 1) return horse.name;
  const labelFor = (item: Horse, includeOwner: boolean) => [
    item.name, item.boxNumber ? `Box ${item.boxNumber}` : '',
    includeOwner && item.ownerUserId ? users[item.ownerUserId]?.name : '',
  ].filter(Boolean).join(' · ');
  const boxLabel = labelFor(horse, false);
  const sameBox = sameName.filter((other) => labelFor(other, false) === boxLabel);
  const label = labelFor(horse, sameBox.length > 1);
  return sameBox.some((other) => other.id !== horse.id && labelFor(other, true) === label)
    ? `${label} · ${horse.id}` : label;
}

async function openPrintDialog(html: string) {
  if (Platform.OS === 'web') {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }
    const frame = document.createElement('iframe');
    frame.style.position = 'fixed';
    frame.style.right = '0';
    frame.style.bottom = '0';
    frame.style.width = '0';
    frame.style.height = '0';
    frame.style.border = '0';
    document.body.appendChild(frame);
    const printWindow = frame.contentWindow;
    const printDocument = printWindow?.document;
    if (!printWindow || !printDocument) {
      frame.remove();
      throw new Error('Kunde inte förbereda utskrift.');
    }
    printDocument.open();
    printDocument.write(html);
    printDocument.close();
    setTimeout(() => {
      printWindow.focus();
      printWindow.print();
      setTimeout(() => frame.remove(), 500);
    }, 150);
    return;
  }

  const Print = await import('expo-print');
  await Print.printAsync({ html });
}

export default function PaddocksScreen() {
  const { styles, palette, soft } = useSoftScreen(baseStyles);
  const { styles: mobileUI } = useSoftScreen(baseMobileUI);
  const router = useRouter();
  const toast = useToast();
  const { state, actions, derived } = useAppData();
  const isDesktopWeb = useIsDesktopWeb();
  // On small screens the sheet must sit above the tab bar's stacking context.
  const WebSheet = isDesktopWeb ? React.Fragment : Modal;
  const stickyPanelStyle = isDesktopWeb ? webStickyStyle : undefined;
  const { permissions } = derived;
  const canManagePaddocks = permissions.canManagePaddocks;
  const canUpdateHorseStatus = permissions.canUpdateHorseStatus;
  const [statusDate, setStatusDate] = React.useState(() => new Date());
  const statusIso = React.useMemo(() => toISODate(statusDate), [statusDate]);
  const statusLabel = React.useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const target = new Date(statusDate);
    target.setHours(0, 0, 0, 0);
    const diffDays = Math.round((target.getTime() - today.getTime()) / (24 * 60 * 60 * 1000));
    if (diffDays === 0) return 'Idag';
    if (diffDays === -1) return 'Igår';
    if (diffDays === 1) return 'Imorgon';
    if (!isDesktopWeb) return target.toLocaleDateString('sv-SE', { weekday: 'long' });
    return target.toLocaleDateString('sv-SE', { weekday: 'short', day: 'numeric', month: 'short' });
  }, [statusDate, isDesktopWeb]);
  const paddocks = React.useMemo(
    () => state.paddocks.filter((paddock) => paddock.stableId === state.currentStableId),
    [state.paddocks, state.currentStableId],
  );
  const currentStable = React.useMemo(
    () => state.stables.find((stable) => stable.id === state.currentStableId),
    [state.stables, state.currentStableId],
  );
  const stableSettings = React.useMemo(() => resolveStableSettings(currentStable), [currentStable]);
  const isLoose = stableSettings.dayLogic === 'loose';
  const activeHorses = React.useMemo(
    () => state.horses.filter((horse) => horse.stableId === state.currentStableId),
    [state.horses, state.currentStableId],
  );
  const todayStatuses = React.useMemo(
    () =>
      state.horseDayStatuses.filter(
        (status) => status.stableId === state.currentStableId && status.date === statusIso,
      ),
    [state.horseDayStatuses, state.currentStableId, statusIso],
  );
  const statusByHorseId = React.useMemo(() => {
    const map = new Map<string, (typeof todayStatuses)[number]>();
    todayStatuses.forEach((status) => {
      map.set(status.horseId, status);
    });
    return map;
  }, [todayStatuses]);
  const unconfirmedLinks = state.paddockLinksReady !== true || hasUnconfirmedPaddockLinks(paddocks, activeHorses);
  const horsesByPaddock = React.useMemo(() => {
    const groups = paddocks.map((paddock) => ({
      id: paddock.id, name: paddock.name, horses: getPaddockHorses(paddock, activeHorses),
    })).filter((group) => group.horses.length > 0)
      .sort((a, b) => a.name.localeCompare(b.name));
    const unlinked = activeHorses.filter((horse) => getHorsePaddocks(horse, paddocks).length === 0);
    if (unlinked.length) groups.push({
      id: 'unlinked-horses', name: unconfirmedLinks ? 'Hagkoppling ej bekräftad' : 'Ingen hage', horses: unlinked,
    });
    return groups;
  }, [activeHorses, paddocks, unconfirmedLinks]);

  const [modalState, setModalState] = React.useState<{ visible: boolean; paddockId?: string }>({
    visible: false,
  });
  const [draft, setDraft] = React.useState<PaddockDraft>(() => draftFromPaddock());

  const savingPaddockRef = React.useRef(false);
  const newPaddockIdRef = React.useRef<string | null>(null);
  const draftStableIdRef = React.useRef(state.currentStableId);
  const [paddockPending, setPaddockPending] = React.useState<'save' | 'delete' | null>(null);
  const [paddockError, setPaddockError] = React.useState<string | null>(null);

  const openCreate = React.useCallback(() => {
    if (savingPaddockRef.current) return;
    if (!canManagePaddocks) {
      toast.showToast('Behörighet saknas för att skapa hagar.', 'error');
      return;
    }
    if (!state.paddockLinksReady) {
      toast.showToast('Hästkopplingarna är inte aktiverade ännu.', 'error');
      return;
    }
    newPaddockIdRef.current = generateId();
    draftStableIdRef.current = state.currentStableId;
    setDraft(draftFromPaddock());
    setPaddockError(null);
    setModalState({ visible: true });
  }, [canManagePaddocks, state.currentStableId, state.paddockLinksReady, toast]);

  const openEdit = React.useCallback((paddockId: string) => {
    if (savingPaddockRef.current) return;
    if (!canManagePaddocks) {
      toast.showToast('Behörighet saknas för att redigera hagar.', 'error');
      return;
    }
    const paddock = paddocks.find((item) => item.id === paddockId);
    if (!paddock) return;
    draftStableIdRef.current = paddock.stableId;
    setDraft(draftFromPaddock(paddock));
    setPaddockError(null);
    setModalState({ visible: true, paddockId });
  }, [canManagePaddocks, paddocks, toast]);

  const closeModal = React.useCallback(() => {
    if (savingPaddockRef.current) return;
    setModalState({ visible: false });
  }, []);

  const pendingStatusIds = React.useRef(new Set<string>());
  const [savingStatusIds, setSavingStatusIds] = React.useState<Set<string>>(() => new Set());
  const [statusErrors, setStatusErrors] = React.useState<Record<string, string>>({});
  const handleSaveStatus = React.useCallback(
    async (horseId: string, updates: UpdateHorseDayStatusInput['updates']) => {
      if (pendingStatusIds.current.has(horseId)) return;
      pendingStatusIds.current.add(horseId);
      setSavingStatusIds(new Set(pendingStatusIds.current));
      setStatusErrors((current) => ({ ...current, [horseId]: '' }));
      try {
        const result = await actions.updateHorseDayStatus({ horseId, date: statusIso, updates });
        if (!result.success) {
          setStatusErrors((current) => ({ ...current, [horseId]: result.reason }));
          toast.showToast(result.reason, 'error');
        }
      } finally {
        pendingStatusIds.current.delete(horseId);
        setSavingStatusIds(new Set(pendingStatusIds.current));
      }
    },
    [actions, statusIso, toast],
  );

  const handleSetInOutStatus = React.useCallback(
    (horseId: string, field: 'dayStatus' | 'nightStatus', value: 'in' | 'out') => {
      const current = statusByHorseId.get(horseId)?.[field];
      const nextValue = current === value ? undefined : value;
      void handleSaveStatus(horseId, { [field]: nextValue });
    },
    [handleSaveStatus, statusByHorseId],
  );

  const handleToggleLooseFlag = React.useCallback(
    (horseId: string, field: 'checked' | 'water' | 'hay') => {
      const current = statusByHorseId.get(horseId)?.[field] ?? false;
      void handleSaveStatus(horseId, { [field]: !current });
    },
    [handleSaveStatus, statusByHorseId],
  );

  const shiftStatusDate = React.useCallback((amount: number) => {
    if (pendingStatusIds.current.size) return;
    setStatusErrors({});
    setStatusDate((prev) => {
      const next = new Date(prev);
      next.setDate(prev.getDate() + amount);
      return next;
    });
  }, []);

  const handleSave = React.useCallback(async () => {
    if (savingPaddockRef.current || !canManagePaddocks || !state.paddockLinksReady || !draft.linksReady) return;
    savingPaddockRef.current = true;
    setPaddockPending('save');
    setPaddockError(null);
    newPaddockIdRef.current ??= generateId();
    const payload: UpsertPaddockInput = {
      id: draft.id ?? newPaddockIdRef.current,
      name: draft.name, horseIds: [...draft.horseIds], expectedRevision: draft.expectedRevision,
      stableId: draftStableIdRef.current, image: draft.image, season: draft.season,
    };
    try {
      const result = await actions.upsertPaddock(payload);
      if (result.success) {
        toast.showToast(draft.id ? 'Hagen uppdaterades.' : 'Ny hage skapades.', 'success');
        setModalState({ visible: false });
      } else {
        setPaddockError(result.reason);
      }
    } catch (error) {
      setPaddockError(error instanceof Error ? error.message : 'Hagen kunde inte sparas. Dina val finns kvar.');
    } finally {
      savingPaddockRef.current = false;
      setPaddockPending(null);
    }
  }, [actions, canManagePaddocks, draft, state.paddockLinksReady, toast]);

  const handleDelete = React.useCallback(async () => {
    if (savingPaddockRef.current || !canManagePaddocks || !state.paddockLinksReady || !draft.linksReady || !draft.id || draft.expectedRevision === null) return;
    savingPaddockRef.current = true;
    try {
      const confirmed = await confirmAction({
        title: 'Ta bort hage?', message: 'Detta går inte att ångra.',
        confirmLabel: 'Ta bort hage', destructive: true,
      });
      if (!confirmed) return;
      setPaddockPending('delete');
      setPaddockError(null);
      const result = await actions.deletePaddock(draft.id, draft.expectedRevision);
      if (result.success) {
        toast.showToast('Hagen togs bort.', 'success');
        setModalState({ visible: false });
      } else {
        setPaddockError(result.reason);
      }
    } catch (error) {
      setPaddockError(error instanceof Error ? error.message : 'Hagen kunde inte tas bort. Dina uppgifter finns kvar.');
    } finally {
      savingPaddockRef.current = false;
      setPaddockPending(null);
    }
  }, [actions, canManagePaddocks, draft.id, draft.expectedRevision, draft.linksReady, state.paddockLinksReady, toast]);

  const handlePrint = React.useCallback(async () => {
    if (paddocks.length === 0) {
      toast.showToast('Lägg till minst en hage innan du skriver ut.', 'info');
      return;
    }

    try {
      const html = createPaddocksPrintHtml(paddocks, state.horses);
      await openPrintDialog(html);
    } catch (error) {
      toast.showToast(
        error instanceof Error ? error.message : 'Kunde inte starta utskrift.',
        'error',
      );
    }
  }, [paddocks, state.horses, toast]);

  const requestMediaLibraryPermission = React.useCallback(async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    return permission.granted;
  }, []);

  const requestCameraPermission = React.useCallback(async () => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    return permission.granted;
  }, []);

  const handlePickFromLibrary = React.useCallback(async () => {
    const granted = await requestMediaLibraryPermission();
    if (!granted) {
      toast.showToast('Ge appen tillgång till bilder för att välja en bild.', 'error');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      quality: 0.7,
      base64: true,
    });

    if (result.canceled || result.assets.length === 0) {
      return;
    }

    const asset = result.assets[0];
    setDraft((prev) => ({
      ...prev,
      image: {
        uri: asset.uri,
        base64: asset.base64 ?? prev.image?.base64,
        mimeType: asset.mimeType ?? prev.image?.mimeType,
      },
    }));
  }, [requestMediaLibraryPermission, toast]);

  const handleTakePhoto = React.useCallback(async () => {
    const granted = await requestCameraPermission();
    if (!granted) {
      toast.showToast('Ge appen tillgång till kameran för att ta en bild.', 'error');
      return;
    }

    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      quality: 0.7,
      base64: true,
    });

    if (result.canceled || result.assets.length === 0) {
      return;
    }

    const asset = result.assets[0];
    setDraft((prev) => ({
      ...prev,
      image: {
        uri: asset.uri,
        base64: asset.base64 ?? prev.image?.base64,
        mimeType: asset.mimeType ?? prev.image?.mimeType,
      },
    }));
  }, [requestCameraPermission, toast]);

  const handleClearImage = React.useCallback(() => {
    setDraft((prev) => ({ ...prev, image: null }));
  }, []);

  const title = draft.id ? 'Redigera hage' : 'Ny hage';
  const canEditDraft = canManagePaddocks && state.paddockLinksReady && draft.linksReady && !paddockPending;
  const canSave = canEditDraft && draft.name.trim().length > 0;
  const horsePicker = draft.linksReady ? (
    <ScrollView style={{ maxHeight: 220 }}>
      {!state.paddockLinksReady ? (
        <Text style={styles.formHint}>Hästkopplingarna är inte aktiverade ännu. Hagar kan inte skapas, ändras eller tas bort.</Text>
      ) : null}
      <View style={styles.chipRow}>
      {activeHorses.map((horse) => {
        const active = draft.horseIds.includes(horse.id);
        const label = [horse.name, horse.boxNumber ? `Box ${horse.boxNumber}` : '',
          horse.ownerUserId ? state.users[horse.ownerUserId]?.name : '',
          activeHorses.some((other) => other.id !== horse.id && other.name === horse.name) ? horse.id : '',
        ].filter(Boolean).join(' · ');
        return (
          <TouchableOpacity key={horse.id} style={[styles.chip, active && styles.chipActive]}
            accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: active }}
            {...(Platform.OS === 'web' ? { 'aria-pressed': active } : {})}
            disabled={!canEditDraft} onPress={() => setDraft((prev) => ({ ...prev,
              horseIds: prev.horseIds.includes(horse.id) ? prev.horseIds.filter((id) => id !== horse.id) : [...prev.horseIds, horse.id],
            }))} activeOpacity={0.85}>
            <Text style={[styles.chipLabel, active && styles.chipLabelActive]}>{label}</Text>
          </TouchableOpacity>
        );
      })}
      {activeHorses.length === 0 ? <Text style={styles.formHint}>Inga hästar att välja ännu.</Text> : null}
      {draft.horseIds.length > 0 ? (
        <TouchableOpacity style={styles.chip} disabled={!canEditDraft}
          onPress={() => setDraft((prev) => ({ ...prev, horseIds: [] }))} activeOpacity={0.85}>
          <Text style={styles.chipLabel}>Rensa val</Text>
        </TouchableOpacity>
      ) : null}
      </View>
    </ScrollView>
  ) : (
    <View>
      <Text style={styles.formHint}>Hästkopplingarna väntar på godkänd konvertering. Tidigare uppgifter är inte bekräftade.</Text>
      <TextInput value={draft.legacyHorseNames.join('\n')} editable={false} multiline
        style={[styles.textInput, styles.horsesInput]} />
    </View>
  );
  const navigation = useNavigation();
  const searchParams = useLocalSearchParams<{ from?: string | string[] }>();
  const fromRaw = searchParams.from;
  const from = Array.isArray(fromRaw) ? fromRaw[0] : fromRaw;
  const handleBack = React.useCallback(() => {
    const state = navigation.getState() as { index?: number; routes?: { name?: string }[] } | undefined;
    const previous = typeof state?.index === 'number' && state.index > 0
      ? state.routes?.[state.index - 1]
      : undefined;
    // Horse profiles live in this same Idag stack. Back from Hagar after a horse
    // workflow should return to the horse list, not revive the profile screen.
    // Opening Hagar from the Hästar tab also sets from=stable-horses because the
    // nested stack often only has Idag index underneath after leaving a profile.
    if (previous?.name?.startsWith('horses/')) {
      router.replace('/stable-horses');
      return;
    }
    const tab = sourceTab(from);
    if (tab) {
      router.replace(tab);
      return;
    }
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace('/stable-horses');
  }, [from, navigation, router]);

  return (
    <LinearGradient colors={isDesktopWeb ? theme.gradients.background : soft.background} locations={isDesktopWeb ? undefined : [0, 0.1, 0.24, 1]} style={styles.background}>
      <SafeAreaView style={[styles.safeArea, !isDesktopWeb && { backgroundColor: 'transparent' }]}>
        <>
            <ScreenHeader
              title="Hagar"
              style={[styles.pageHeader, isDesktopWeb && styles.pageHeaderDesktop]}
              left={
                <HeaderIconButton
                  accessibilityRole="button"
                  accessibilityLabel="Tillbaka"
                  onPress={handleBack}
                  style={isDesktopWeb ? styles.headerIconButton : undefined}
                >
                  {isDesktopWeb ? <Text style={styles.headerIcon}>‹</Text> : <Feather name="arrow-left" size={18} color={palette.primaryText} />}
                </HeaderIconButton>
              }
              right={
                <HeaderIconButton
                  accessibilityRole="button"
                  accessibilityLabel="Skriv ut haglista"
                  onPress={handlePrint}
                  style={isDesktopWeb ? styles.headerIconButton : undefined}
                >
                  <Feather name="printer" size={18} color={palette.icon} />
                </HeaderIconButton>
              }
              showLogo={false}
              showSearch={false}
              subtitle={isDesktopWeb ? 'Hästar i hagar' : undefined}
            />
            {!isDesktopWeb ? <StableSwitcher /> : null}

            <ScrollView
              style={styles.scroll}
              contentContainerStyle={[
                styles.scrollContent,
                isDesktopWeb && styles.scrollContentDesktop,
              ]}
              showsVerticalScrollIndicator={false}
            >
              <DataSyncStatus />
              <View style={[styles.desktopLayout, isDesktopWeb && styles.desktopLayoutDesktop]}>
                <View style={[styles.desktopPanel, isDesktopWeb && styles.desktopPanelDesktop, stickyPanelStyle]}>
                  {(isDesktopWeb || !paddocks.length) && <Card tone="muted" style={styles.infoCard}>
                    <Text style={styles.infoTitle}>Översikt</Text>
                    <Text style={styles.infoText}>
                      Lägg in vilka hästar som går i vilka hagar och koppla en bild (t.ex. hagkarta eller
                      skylt) så kan du skriva ut en tydlig lista.
                    </Text>
                  </Card>}

                  {!state.paddockLinksReady ? (
                    <Text style={styles.infoText}>Hästkopplingarna är inte aktiverade ännu. Hagar kan inte skapas, ändras eller tas bort.</Text>
                  ) : null}

                  {canManagePaddocks && state.paddockLinksReady ? (
                    <TouchableOpacity style={[styles.addButton, !isDesktopWeb && styles.addPaddock]} accessibilityRole="button" accessibilityLabel="Lägg till hage" onPress={openCreate} activeOpacity={0.9}>
                      <Feather name="plus" size={16} color={palette.inverseText} />
                      <Text style={styles.addButtonLabel}>Lägg till hage</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>

                <View style={[styles.desktopList, isDesktopWeb ? styles.desktopListDesktop : styles.mobileList]}>
                  <Card padded={isDesktopWeb} tone="muted" style={[styles.statusCard, isDesktopWeb ? styles.statusCardDesktop : styles.dailyStatus]}>
                    <View style={[styles.statusHeaderRow, !isDesktopWeb && styles.statusHeaderMobile]}>
                      <View>
                        <Text style={styles.statusTitle}>Hästar per dag</Text>
                        <Text style={styles.statusSubtitle}>
                          {isLoose ? 'Lösdrift · kollad + vatten/hö' : 'Boxhästar · inne/ute dag & natt'}
                        </Text>
                      </View>
                      <View style={[styles.statusDateControl, !isDesktopWeb && styles.mobileDate]}>
                        <TouchableOpacity
                          style={styles.statusDateButton}
                          accessibilityRole="button"
                          accessibilityLabel="Föregående dag"
                          onPress={() => shiftStatusDate(-1)}
                          activeOpacity={0.85}
                        >
                          <Feather name="chevron-left" size={16} color={palette.secondaryText} />
                        </TouchableOpacity>
                        <View>
                          <Text style={[styles.statusDateLabel, !isDesktopWeb && { fontSize: 14 }]}>{statusLabel}</Text>
                          <Text style={[styles.statusDateMeta, !isDesktopWeb && { fontSize: 13 }]}>{isDesktopWeb ? statusIso : mobileDate(statusIso)}</Text>
                        </View>
                        <TouchableOpacity
                          style={styles.statusDateButton}
                          accessibilityRole="button"
                          accessibilityLabel="Nästa dag"
                          onPress={() => shiftStatusDate(1)}
                          activeOpacity={0.85}
                        >
                          <Feather name="chevron-right" size={16} color={palette.secondaryText} />
                        </TouchableOpacity>
                      </View>
                    </View>

                    {activeHorses.length === 0 ? (
                      <Text style={styles.emptyText}>Inga hästar registrerade i stallet.</Text>
                    ) : (
                      horsesByPaddock.map(({ id, name, horses: group }, index) => (
                        <View
                          key={id}
                          style={[styles.statusGroup, index > 0 && styles.statusGroupDivider]}
                        >
                          <Text style={styles.statusGroupTitle}>{name}</Text>
                          {group.map((horse) => {
                            const status = statusByHorseId.get(horse.id);
                            const isSaving = savingStatusIds.has(horse.id);
                            const statusHorseLabel = formatStatusHorseLabel(horse, activeHorses, state.users);
                            return (
                              <View key={horse.id} style={[styles.statusHorseRow, !isDesktopWeb && styles.mobileHorse]}>
                                <View style={!isDesktopWeb && styles.horseHeading}>
                                  {!isDesktopWeb && horse.image && <PrivateImage compact source={horse.image} resizeMode="cover" style={styles.horsePhoto} accessibilityLabel={`Foto av ${horse.name}`} />}
                                  <Text style={[styles.statusHorseName, !isDesktopWeb && { flexShrink: 1 }]}>{statusHorseLabel}</Text>
                                  {isSaving ? <Text accessibilityLiveRegion="polite">Sparar status…</Text> : null}
                                  {statusErrors[horse.id] ? (
                                    <Text style={{ color: palette.error }}>{statusErrors[horse.id]}</Text>
                                  ) : null}
                                </View>
                                {isLoose ? (
                                  <View style={isDesktopWeb ? styles.statusToggleGroup : styles.mobileGroup}>
                                    {([
                                      { id: 'checked', label: 'Kollad' },
                                      { id: 'water', label: 'Vatten' },
                                      { id: 'hay', label: 'Hö' },
                                    ] as const).map((option) => {
                                      const active = status?.[option.id];
                                      return (
                                        <TouchableOpacity
                                          key={option.id}
                                          style={[
                                            styles.statusChip, !isDesktopWeb && styles.mobileOption,
                                            active && (isDesktopWeb ? styles.statusChipActive : styles.selectedOption),
                                            !canUpdateHorseStatus && styles.statusChipDisabled,
                                          ]}
                                          onPress={() =>
                                            canUpdateHorseStatus && handleToggleLooseFlag(horse.id, option.id)
                                          }
                                          activeOpacity={0.85}
                                          disabled={!canUpdateHorseStatus || isSaving}
                                          accessibilityRole="checkbox"
                                          accessibilityLabel={`${statusHorseLabel}: ${option.label}`}
                                          accessibilityState={{ checked: Boolean(active), disabled: !canUpdateHorseStatus || isSaving }}
                                          aria-checked={Boolean(active)}
                                        >
                                          <Text style={[styles.statusChipText, !isDesktopWeb && styles.optionText, active && styles.statusChipTextActive]}>
                                            {option.label}
                                          </Text>
                                        </TouchableOpacity>
                                      );
                                    })}
                                  </View>
                                ) : (
                                  <View style={isDesktopWeb ? styles.statusToggleGroup : styles.mobileGroup}>
                                    <View style={styles.statusToggleBlock}>
                                      <Text style={[styles.statusToggleLabel, !isDesktopWeb && styles.mobileLabel]}>Dag</Text>
                                      <View style={styles.statusToggleRow}>
                                        {(['in', 'out'] as const).map((value) => {
                                          const active = status?.dayStatus === value;
                                          return (
                                            <TouchableOpacity
                                              key={`day-${value}`}
                                              style={[
                                                styles.statusChip, !isDesktopWeb && styles.mobileOption,
                                                active && (isDesktopWeb ? styles.statusChipActive : styles.selectedOption),
                                                !canUpdateHorseStatus && styles.statusChipDisabled,
                                              ]}
                                              onPress={() =>
                                                canUpdateHorseStatus &&
                                                handleSetInOutStatus(horse.id, 'dayStatus', value)
                                              }
                                              activeOpacity={0.85}
                                              disabled={!canUpdateHorseStatus || isSaving}
                                              accessibilityRole="button"
                                              accessibilityLabel={`${statusHorseLabel}, dag: ${value === 'in' ? 'Inne' : 'Ute'}`}
                                              aria-pressed={active}
                                              accessibilityState={{ selected: active, disabled: !canUpdateHorseStatus || isSaving }}
                                            >
                                              <Text style={[styles.statusChipText, !isDesktopWeb && styles.optionText, active && styles.statusChipTextActive]}>
                                                {value === 'in' ? 'Inne' : 'Ute'}
                                              </Text>
                                            </TouchableOpacity>
                                          );
                                        })}
                                      </View>
                                    </View>
                                    <View style={styles.statusToggleBlock}>
                                      <Text style={[styles.statusToggleLabel, !isDesktopWeb && styles.mobileLabel]}>Natt</Text>
                                      <View style={styles.statusToggleRow}>
                                        {(['in', 'out'] as const).map((value) => {
                                          const active = status?.nightStatus === value;
                                          return (
                                            <TouchableOpacity
                                              key={`night-${value}`}
                                              style={[
                                                styles.statusChip, !isDesktopWeb && styles.mobileOption,
                                                active && (isDesktopWeb ? styles.statusChipActive : styles.selectedOption),
                                                !canUpdateHorseStatus && styles.statusChipDisabled,
                                              ]}
                                              onPress={() =>
                                                canUpdateHorseStatus &&
                                                handleSetInOutStatus(horse.id, 'nightStatus', value)
                                              }
                                              activeOpacity={0.85}
                                              disabled={!canUpdateHorseStatus || isSaving}
                                              accessibilityRole="button"
                                              accessibilityLabel={`${statusHorseLabel}, natt: ${value === 'in' ? 'Inne' : 'Ute'}`}
                                              aria-pressed={active}
                                              accessibilityState={{ selected: active, disabled: !canUpdateHorseStatus || isSaving }}
                                            >
                                              <Text style={[styles.statusChipText, !isDesktopWeb && styles.optionText, active && styles.statusChipTextActive]}>
                                                {value === 'in' ? 'Inne' : 'Ute'}
                                              </Text>
                                            </TouchableOpacity>
                                          );
                                        })}
                                      </View>
                                    </View>
                                  </View>
                                )}
                              </View>
                            );
                          })}
                        </View>
                      ))
                    )}
                  </Card>
                  <View style={[styles.list, isDesktopWeb && styles.listDesktop]}>
                    {paddocks.map((paddock) => (
                      <TouchableOpacity
                        key={paddock.id}
                        activeOpacity={0.9}
                        onPress={canManagePaddocks ? () => openEdit(paddock.id) : undefined}
                        disabled={!canManagePaddocks}
                      >
                        <Card tone="muted" style={[styles.paddockCard, isDesktopWeb && styles.paddockCardDesktop]}>
                          <View style={styles.paddockRow}>
                            {paddock.image?.uri ? (
                              <PrivateImage
                                compact
                                source={{ uri: paddock.image.uri }}
                                style={styles.thumbnail}
                                resizeMode="cover"
                              />
                            ) : (
                              <View style={styles.thumbnailPlaceholder}>
                                <Feather name="image" size={16} color={palette.mutedText} />
                              </View>
                            )}
                            <View style={styles.paddockContent}>
                              <View style={styles.paddockHeaderRow}>
                                <Text style={styles.paddockName}>{paddock.name}</Text>
                                <Text style={styles.paddockCount}>{!state.paddockLinksReady || hasUnconfirmedPaddockLinks([paddock], state.horses) ? '—' : getPaddockHorses(paddock, state.horses).length}</Text>
                              </View>
                              <View style={styles.metaRow}>
                                {paddock.season ? (
                                  <View style={styles.seasonPill}>
                                    <Text style={styles.seasonText}>
                                      {paddock.season === 'summer'
                                        ? 'Sommarhage'
                                        : paddock.season === 'winter'
                                          ? 'Vinterhage'
                                          : 'Året runt'}
                                    </Text>
                                  </View>
                                ) : null}
                                <Text style={styles.paddockCaption}>{paddock.linksReady
                                  ? formatPaddockCaption(getPaddockHorseNames(paddock, state.horses), !state.paddockLinksReady || hasUnconfirmedPaddockLinks([paddock], state.horses))
                                  : `Tidigare uppgifter (ej bekräftade): ${getPaddockHorseNames(paddock, state.horses).join(', ') || '—'}`}</Text>
                              </View>
                              {!state.paddockLinksReady || hasUnconfirmedPaddockLinks([paddock], state.horses) ? (
                                <Text style={styles.paddockCaption}>Hästkopplingarna väntar på godkänd konvertering eller behöver kontrolleras.</Text>
                              ) : null}
                            </View>
                            <Feather name="chevron-right" size={16} color={palette.mutedText} />
                          </View>
                        </Card>
                      </TouchableOpacity>
                    ))}

                    {paddocks.length === 0 && state.paddockLinksReady ? (
                      <Text style={styles.emptyText}>Inga hagar ännu. Skapa en ny hage för att börja.</Text>
                    ) : null}
                  </View>
                </View>
              </View>
            </ScrollView>

            {Platform.OS === 'web' && modalState.visible ? (
              <WebSheet {...(isDesktopWeb ? {} : { transparent: true, onRequestClose: closeModal })}>
              <KeyboardAvoidingView
                behavior={undefined}
                style={[
                  styles.modalOverlay,
                  isDesktopWeb && styles.modalOverlayDesktop,
                  isDesktopWeb && webPaddockModalOverlayStyle as any,
                ]}
              >
                <TouchableOpacity style={styles.modalBackdrop} activeOpacity={1} onPress={closeModal} />
                <View
                  style={[
                    styles.modalSheet,
                    isDesktopWeb && styles.modalSheetDesktop,
                    isDesktopWeb ? webPaddockModalSheetStyle as any : { maxHeight: '90%', overflow: 'scroll' },
                  ]}
                >
                  <Text style={styles.modalTitle}>{title}</Text>
                  {paddockError ? <Text accessibilityRole="alert" style={{ color: palette.error }}>{paddockError}</Text> : null}
                  {paddockPending ? <Text accessibilityLiveRegion="polite">{paddockPending === 'delete' ? 'Tar bort hagen…' : 'Sparar hagen…'}</Text> : null}
                  <View style={styles.formSection}>
                    <Text style={styles.formLabel}>Namn</Text>
                    <TextInput
                      value={draft.name}
                      onChangeText={(value) => setDraft((prev) => ({ ...prev, name: value }))}
                      placeholder="Ex. Hage 3, Gräshage, Paddock vid ridhuset"
                      placeholderTextColor={palette.mutedText}
                      style={[styles.textInput, !isDesktopWeb && mobileUI.field]}
                      autoCorrect={false}
                      editable={canEditDraft}
                    />
                  </View>
                  <View style={styles.formSection}>
                    <Text style={styles.formLabel}>Hästar</Text>
                    {horsePicker}
                  </View>
                  <View style={styles.formSection}>
                    <Text style={styles.formLabel}>Säsong</Text>
                    <View style={styles.chipRow}>
                      {([
                        { id: 'yearRound', label: 'Året runt' },
                        { id: 'summer', label: 'Sommar' },
                        { id: 'winter', label: 'Vinter' },
                      ] as const).map((option) => {
                        const active = draft.season === option.id;
                        return (
                          <TouchableOpacity
                            key={option.id}
                            style={[styles.chip, !isDesktopWeb && mobileUI.choice, active && (isDesktopWeb ? styles.chipActive : mobileUI.choiceSelected)]}
                            onPress={
                              canEditDraft
                                ? () => setDraft((prev) => ({ ...prev, season: option.id }))
                                : undefined
                            }
                            activeOpacity={0.85}
                            disabled={!canEditDraft}
                          >
                            <Text style={[styles.chipLabel, active && styles.chipLabelActive]}>{option.label}</Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                  {draft.id && canManagePaddocks ? (
                    <TouchableOpacity style={styles.deleteButton} disabled={!canEditDraft} onPress={handleDelete} activeOpacity={0.85}>
                      <Text style={styles.deleteButtonLabel}>Ta bort hage</Text>
                    </TouchableOpacity>
                  ) : null}
                  <View style={styles.modalActions}>
                    <TouchableOpacity style={styles.secondaryButton} disabled={Boolean(paddockPending)} onPress={closeModal} activeOpacity={0.85}>
                      <Text style={styles.secondaryButtonLabel}>Avbryt</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[
                        styles.primaryButton,
                        !isDesktopWeb && mobileUI.primary,
                        !canSave && (isDesktopWeb ? styles.primaryButtonDisabled : { backgroundColor: '#DCE3EC' }),
                      ]}
                      onPress={canManagePaddocks ? handleSave : undefined}
                      disabled={!canSave}
                      activeOpacity={0.85}
                    >
                      <Text style={[styles.primaryButtonLabel, !isDesktopWeb && !canSave && { color: palette.secondaryText }]}>Spara</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </KeyboardAvoidingView>
              </WebSheet>
            ) : null}

        {Platform.OS !== 'web' && modalState.visible ? (
          <Modal visible={modalState.visible} animationType="slide" transparent onRequestClose={closeModal}>
            <KeyboardAvoidingView
              behavior={Platform.OS === 'ios' ? 'padding' : undefined}
              style={[styles.modalOverlay, isDesktopWeb && styles.modalOverlayDesktop]}
            >
                <TouchableOpacity style={styles.modalBackdrop} activeOpacity={1} onPress={closeModal} />
                <ScrollView style={{ maxHeight: '90%', flexGrow: 0 }} contentContainerStyle={styles.modalSheet} keyboardShouldPersistTaps="handled">
                  <Text style={styles.modalTitle}>{title}</Text>
                  {paddockError ? <Text accessibilityRole="alert" style={{ color: palette.error }}>{paddockError}</Text> : null}
                  {paddockPending ? <Text accessibilityLiveRegion="polite">{paddockPending === 'delete' ? 'Tar bort hagen…' : 'Sparar hagen…'}</Text> : null}

                  <View style={styles.formSection}>
                    <Text style={styles.formLabel}>Namn</Text>
                    <TextInput
                      value={draft.name}
                      onChangeText={(value) => setDraft((prev) => ({ ...prev, name: value }))}
                      placeholder="Ex. Hage 3, Gräshage, Paddock vid ridhuset"
                      placeholderTextColor={palette.mutedText}
                      style={[styles.textInput, mobileUI.field]}
                      autoCorrect={false}
                      editable={canEditDraft}
                    />
                  </View>

              <View style={styles.formSection}>
                <Text style={styles.formLabel}>Hästar</Text>
                {horsePicker}
              </View>

              <View style={styles.formSection}>
                <Text style={styles.formLabel}>Säsong</Text>
                <View style={styles.chipRow}>
                  {([
                    { id: 'yearRound', label: 'Året runt' },
                    { id: 'summer', label: 'Sommar' },
                    { id: 'winter', label: 'Vinter' },
                  ] as const).map((option) => {
                    const active = draft.season === option.id;
                    return (
                      <TouchableOpacity
                        key={option.id}
                        style={[styles.chip, mobileUI.choice, active && mobileUI.choiceSelected]}
                        onPress={
                          canEditDraft
                            ? () => setDraft((prev) => ({ ...prev, season: option.id }))
                            : undefined
                        }
                        activeOpacity={0.85}
                        disabled={!canEditDraft}
                      >
                        <Text style={[styles.chipLabel, active && styles.chipLabelActive]}>{option.label}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              <View style={styles.formSection}>
                <Text style={styles.formLabel}>Bild</Text>
                {draft.image?.uri ? (
                  <PrivateImage source={{ uri: draft.image.uri }} style={styles.previewImage} />
                ) : (
                  <View style={styles.previewPlaceholder}>
                    <Feather name="image" size={18} color={palette.mutedText} />
                    <Text style={styles.previewPlaceholderText}>Ingen bild vald</Text>
                  </View>
                )}

                <View style={styles.imageActions}>
                  <TouchableOpacity
                    style={[styles.imageButton, !canManagePaddocks && styles.imageButtonDisabled]}
                    onPress={canEditDraft ? handlePickFromLibrary : undefined}
                    activeOpacity={0.85}
                    disabled={!canEditDraft}
                  >
                    <Feather name="upload" size={14} color={palette.primaryText} />
                    <Text style={styles.imageButtonLabel}>Välj bild</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.imageButton, !canManagePaddocks && styles.imageButtonDisabled]}
                    onPress={canEditDraft ? handleTakePhoto : undefined}
                    activeOpacity={0.85}
                    disabled={!canEditDraft}
                  >
                    <Feather name="camera" size={14} color={palette.primaryText} />
                    <Text style={styles.imageButtonLabel}>Ta foto</Text>
                  </TouchableOpacity>
                  {draft.image ? (
                    <TouchableOpacity
                      style={[
                        styles.imageButtonDanger,
                        !canManagePaddocks && styles.imageButtonDisabled,
                      ]}
                      onPress={canEditDraft ? handleClearImage : undefined}
                      activeOpacity={0.85}
                      disabled={!canEditDraft}
                    >
                      <Feather name="x" size={14} color={palette.error} />
                      <Text style={styles.imageButtonDangerLabel}>Ta bort</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              </View>

              {draft.id && canManagePaddocks ? (
                <TouchableOpacity style={styles.deleteButton} disabled={!canEditDraft} onPress={handleDelete} activeOpacity={0.85}>
                  <Text style={styles.deleteButtonLabel}>Ta bort hage</Text>
                </TouchableOpacity>
              ) : null}

              <View style={styles.modalActions}>
                <TouchableOpacity style={styles.secondaryButton} disabled={Boolean(paddockPending)} onPress={closeModal} activeOpacity={0.85}>
                  <Text style={styles.secondaryButtonLabel}>Avbryt</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.primaryButton,
                    !isDesktopWeb && mobileUI.primary,
                    !canSave && (isDesktopWeb ? styles.primaryButtonDisabled : { backgroundColor: '#DCE3EC' }),
                  ]}
                  onPress={canManagePaddocks ? handleSave : undefined}
                  disabled={!canSave}
                  activeOpacity={0.85}
                >
                  <Text style={[styles.primaryButtonLabel, !isDesktopWeb && !canSave && { color: palette.secondaryText }]}>Spara</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
            </KeyboardAvoidingView>
          </Modal>
        ) : null}
          </>
      </SafeAreaView>
    </LinearGradient>
  );
}

const baseStyles = StyleSheet.create({
  mobileDate: { backgroundColor: '#F3F7FB', paddingVertical: 2, borderWidth: 0 },
  addPaddock: { backgroundColor: color.accent, paddingVertical: 10, paddingHorizontal: 18, minHeight: 44, alignSelf: 'flex-end' },
  mobileList: { gap: 20 },
  dailyStatus: { backgroundColor: 'transparent', paddingHorizontal: 0, paddingVertical: 0, gap: 18 },
  mobileHorse: { flexDirection: 'column', gap: 10, paddingVertical: 6 },
  horseHeading: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
  horsePhoto: { width: 40, height: 40, borderRadius: 20 },
  mobileGroup: { flexDirection: 'row', flexWrap: 'wrap', alignSelf: 'stretch', justifyContent: 'space-between', gap: 10 },
  mobileLabel: { fontSize: 13, marginBottom: 3 },
  mobileOption: { minWidth: 54, minHeight: 44, borderWidth: 0, backgroundColor: '#F3F6F9', justifyContent: 'center', alignItems: 'center' },
  selectedOption: { backgroundColor: '#DCEEFF' },
  optionText: { fontSize: 13 },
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
    maxWidth: 1400,
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: 48,
    marginBottom: 12,
  },
  headerIconButton: {
    borderRadius: radius.full,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: palette.surfaceTint,
  },
  headerIcon: {
    fontSize: 22,
    color: palette.icon,
    marginTop: -1,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 120,
    gap: 12,
  },
  scrollContentDesktop: {
    maxWidth: 1400,
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: 48,
    paddingTop: 20,
    gap: 16,
  },
  desktopShell: { flex: 1, flexDirection: 'row' },
  desktopSidebar: {
    width: 260,
    paddingHorizontal: 28,
    paddingTop: 32,
    paddingBottom: 24,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderRightColor: palette.border,
    backgroundColor: palette.surfaceTint,
    shadowColor: palette.overlay,
    shadowOpacity: 0.08,
    shadowRadius: 14,
    shadowOffset: { width: 8, height: 0 },
    elevation: 2,
  },
  desktopMain: { flex: 1, minWidth: 0 },
  desktopLayout: {
    gap: 12,
  },
  desktopLayoutDesktop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 24,
  },
  desktopPanel: {
    gap: 12,
  },
  desktopPanelDesktop: {
    width: 320,
    flexShrink: 0,
  },
  desktopList: {
    flex: 1,
    minWidth: 0,
  },
  desktopListDesktop: {
    flex: 1,
  },
  infoCard: {
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderWidth: 0,
  },
  infoTitle: {
    fontSize: 15,
    fontWeight: '500',
    color: palette.primaryText,
    marginBottom: 6,
  },
  infoText: {
    fontSize: 13,
    lineHeight: 18,
    color: palette.secondaryText,
  },
  addButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: radius.full,
    backgroundColor: palette.primary,
  },
  addButtonLabel: {
    fontSize: 15,
    fontWeight: '500',
    color: palette.inverseText,
  },
  statusCard: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 12,
  },
  statusCardDesktop: {
    paddingHorizontal: 18,
    paddingVertical: 16,
  },
  statusHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  statusHeaderMobile: { flexDirection: 'column', alignItems: 'stretch' },
  statusTitle: { fontSize: 16, fontWeight: '500', color: palette.primaryText },
  statusSubtitle: { fontSize: 12, color: palette.secondaryText },
  statusDateControl: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: radius.full,
    backgroundColor: palette.surfaceTint,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
  },
  statusDateButton: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusDateLabel: { fontSize: 12, fontWeight: '500', color: palette.primaryText },
  statusDateMeta: { fontSize: 10, color: palette.secondaryText },
  statusGroup: { gap: 10 },
  statusGroupDivider: {
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
  },
  statusGroupTitle: { fontSize: 13, fontWeight: '500', color: palette.primaryText },
  statusHorseRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
  },
  statusHorseName: { fontSize: 14, fontWeight: '500', color: palette.primaryText, minWidth: 88 },
  statusToggleGroup: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: 6,
  },
  statusToggleBlock: { gap: 4 },
  statusToggleLabel: { fontSize: 11, color: palette.secondaryText },
  statusToggleRow: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  statusChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
    backgroundColor: palette.surface,
  },
  statusChipActive: {
    backgroundColor: 'rgba(62,155,95,0.12)',
    borderColor: 'rgba(62,155,95,0.3)',
  },
  statusChipDisabled: { opacity: 0.5 },
  statusChipText: { fontSize: 11, fontWeight: '500', color: palette.primaryText },
  statusChipTextActive: { color: palette.primary },
  list: {
    gap: 10,
  },
  listDesktop: {
    gap: 14,
  },
  paddockCard: {
    borderRadius: radius.lg,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  paddockCardDesktop: {
    paddingHorizontal: 18,
    paddingVertical: 16,
  },
  paddockRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  thumbnail: {
    width: 56,
    height: 56,
    borderRadius: radius.md,
    backgroundColor: palette.surfaceMuted,
  },
  thumbnailPlaceholder: {
    width: 56,
    height: 56,
    borderRadius: radius.md,
    backgroundColor: palette.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  paddockContent: {
    flex: 1,
    gap: 4,
  },
  paddockHeaderRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 10,
  },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  paddockName: {
    fontSize: 16,
    fontWeight: '500',
    color: palette.primaryText,
    flexShrink: 1,
  },
  paddockCount: {
    minWidth: 24,
    textAlign: 'right',
    fontSize: 14,
    fontWeight: '500',
    color: palette.primary,
  },
  seasonPill: {
    borderRadius: radius.full,
    backgroundColor: palette.surfaceTint,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  seasonText: { fontSize: 11, fontWeight: '500', color: palette.secondaryText },
  paddockCaption: {
    fontSize: 13,
    color: palette.secondaryText,
  },
  emptyText: {
    textAlign: 'center',
    fontSize: 13,
    color: palette.secondaryText,
    paddingVertical: 18,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.25)',
  },
  modalOverlayDesktop: {
    justifyContent: 'center',
    padding: 24,
  },
  modalBackdrop: {
    flex: 1,
  },
  modalSheet: {
    backgroundColor: color.card,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: space.lg,
    paddingTop: space.lg,
    paddingBottom: space.xl,
    gap: 14,
  },
  modalSheetDesktop: {
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    borderRadius: radius.xl,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '500',
    color: palette.primaryText,
  },
  formSection: {
    gap: 8,
  },
  formLabel: {
    fontSize: 13,
    fontWeight: '500',
    color: palette.primaryText,
  },
  formHint: {
    fontSize: 12,
    color: palette.secondaryText,
  },
  chipRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.full,
    backgroundColor: palette.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
  },
  chipActive: {
    backgroundColor: theme.tints.primary,
    borderColor: palette.primary,
  },
  chipLabel: { fontSize: 12, fontWeight: '500', color: palette.primaryText },
  chipLabelActive: { color: palette.primary },
  textInput: {
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: 'rgba(15,22,34,0.12)',
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    color: palette.primaryText,
    backgroundColor: palette.surfaceTint,
  },
  horsesInput: {
    minHeight: 110,
  },
  previewImage: {
    width: '100%',
    height: 160,
    borderRadius: radius.lg,
    backgroundColor: palette.surfaceMuted,
  },
  previewPlaceholder: {
    width: '100%',
    height: 160,
    borderRadius: radius.lg,
    backgroundColor: palette.surfaceTint,
    borderWidth: 1,
    borderColor: 'rgba(15,22,34,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  previewPlaceholderText: {
    fontSize: 12,
    color: palette.secondaryText,
  },
  imageActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  imageButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.full,
    backgroundColor: palette.surfaceTint,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
  },
  imageButtonLabel: {
    fontSize: 13,
    fontWeight: '500',
    color: palette.primaryText,
  },
  imageButtonDisabled: {
    opacity: 0.6,
  },
  imageButtonDanger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.full,
    backgroundColor: 'rgba(249, 95, 95, 0.12)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(249, 95, 95, 0.22)',
  },
  imageButtonDangerLabel: {
    fontSize: 13,
    fontWeight: '500',
    color: palette.error,
  },
  deleteButton: {
    paddingVertical: 12,
  },
  deleteButtonLabel: {
    fontSize: 14,
    fontWeight: '500',
    color: palette.error,
    textAlign: 'center',
  },
  modalActions: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    marginTop: 6,
  },
  secondaryButton: {
    paddingVertical: 14,
    paddingHorizontal: 18,
  },
  secondaryButtonLabel: {
    fontSize: 15,
    fontWeight: '500',
    color: palette.primary,
  },
  primaryButton: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.primary,
  },
  primaryButtonDisabled: {
    backgroundColor: palette.surfaceTint,
    opacity: 0.7,
  },
  primaryButtonLabel: {
    fontSize: 15,
    fontWeight: '500',
    color: palette.inverseText,
  },
});
