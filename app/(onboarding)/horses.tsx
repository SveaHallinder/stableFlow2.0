import { useSoftScreen } from '@/design/softUI';
import { useIsDesktopWeb } from '@/hooks/useIsDesktopWeb';
import { InviteReceipt } from '@/components/InviteReceipt';
import type { InviteConfirmation } from '@/context/AppDataContext';
import React from 'react';
import { generateId } from '@/lib/ids';
import { confirmAction } from '@/lib/confirm';
import { getHorseAge, parseHorseBirthYear } from '@/lib/horseAge';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { OnboardingShell } from '@/components/OnboardingShell';
import { mobileUI as baseMobileUI, Card } from '@/components/Primitives';
import { theme } from '@/components/theme';
import { radius } from '@/design/tokens';
import { useAppData, type Horse } from '@/context/AppDataContext';
import { useToast } from '@/components/ToastProvider';

const palette = theme.colors;

const genderOptions: { id: NonNullable<Horse['gender']>; label: string }[] = [
  { id: 'mare', label: 'Sto' },
  { id: 'gelding', label: 'Valack' },
  { id: 'stallion', label: 'Hingst' },
  { id: 'unknown', label: 'Okänt' },
];

export default function OnboardingHorses() {
  const { styles, palette } = useSoftScreen(baseStyles);
  const { styles: mobileUI } = useSoftScreen(baseMobileUI);
  const mobile = !useIsDesktopWeb();
  const router = useRouter();
  const toast = useToast();
  const params = useLocalSearchParams();
  const returnTo = typeof params.returnTo === 'string' ? (params.returnTo as Href) : undefined;
  const { state, actions, hydrating } = useAppData();
  const { stables, currentStableId, horses, currentUserId } = state;

  const fallbackStableId = currentStableId || stables[0]?.id || '';
  const [activeStableId, setActiveStableId] = React.useState(fallbackStableId);

  const stableHorses = React.useMemo(
    () => horses.filter((horse) => horse.stableId === activeStableId),
    [activeStableId, horses],
  );

  const [inviteReceipt, setInviteReceipt] = React.useState<InviteConfirmation | null>(null);
  const [savingHorse, setSavingHorse] = React.useState(false);
  const savingHorseRef = React.useRef(false);
  const [deletingHorseId, setDeletingHorseId] = React.useState<string | null>(null);
  const [horseDeleteError, setHorseDeleteError] = React.useState<{ id: string; reason: string } | null>(null);
  const newHorseIdRef = React.useRef<string | null>(null);
  const [horseSaveError, setHorseSaveError] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState({
    name: '',
    gender: 'unknown' as NonNullable<Horse['gender']>,
    birthYear: '',
    note: '',
  });
  const [ownerMode, setOwnerMode] = React.useState<'self' | 'invite'>('self');
  const [ownerDraft, setOwnerDraft] = React.useState({ name: '', email: '' });
  const draftAge = getHorseAge({ birthYear: parseHorseBirthYear(draft.birthYear ?? '') });

  React.useEffect(() => {
    if (hydrating) return;
    if (!stables.length) {
      router.replace('/(onboarding)/create-stable');
      return;
    }
    if (!activeStableId && fallbackStableId) {
      setActiveStableId(fallbackStableId);
    }
    if (activeStableId && !stables.some((stable) => stable.id === activeStableId)) {
      setActiveStableId(fallbackStableId);
    }
  }, [activeStableId, fallbackStableId, router, stables, hydrating]);

  const handleSelectStable = React.useCallback(
    (stableId: string) => {
      setActiveStableId(stableId);
      actions.setCurrentStable(stableId);
    },
    [actions],
  );

  const handleAddHorse = React.useCallback(async () => {
    if (savingHorseRef.current) return;
    if (!activeStableId) {
      toast.showToast('Välj ett stall först.', 'error');
      return;
    }
    const name = draft.name.trim();
    if (!name) {
      toast.showToast('Hästens namn krävs.', 'error');
      return;
    }
    if (ownerMode === 'invite') {
      const ownerName = ownerDraft.name.trim();
      const ownerEmail = ownerDraft.email.trim();
      if (!ownerName || !ownerEmail) {
        toast.showToast('Namn och epost krävs för ägare.', 'error');
        return;
      }
    }
    const birthYear = parseHorseBirthYear(draft.birthYear ?? '');
    if (draft.birthYear?.trim() && birthYear === undefined) {
      toast.showToast(`Ange ett födelseår i hela år mellan 1900 och ${new Date().getFullYear()}.`, 'error');
      return;
    }
    savingHorseRef.current = true;
    setSavingHorse(true);
    setHorseSaveError(null);
    newHorseIdRef.current ??= generateId();
    const result = await actions.upsertHorse({
      id: newHorseIdRef.current,
      name,
      stableId: activeStableId,
      ownerUserId: ownerMode === 'self' ? currentUserId || undefined : undefined,
      gender: draft.gender,
      birthYear,
      note: draft.note.trim() || undefined,
    });
    if (result.success) {
      if (ownerMode === 'invite' && result.data?.id) {
        const inviteResult = await actions.addMember({
          name: ownerDraft.name.trim(),
          email: ownerDraft.email.trim(),
          stableId: activeStableId,
          role: 'rider',
          customRole: 'Hästägare',
          riderRole: 'owner',
          access: 'view',
          horseIds: [result.data.id],
        });
        if (!inviteResult.success) {
          setHorseSaveError(`Hästen är sparad. ${inviteResult.reason}`);
          savingHorseRef.current = false;
          setSavingHorse(false);
          return;
        }
        setInviteReceipt(inviteResult.data ?? null);
        if (inviteResult.data?.inviteCode) {
          toast.showToast(`Inbjudningskod ${inviteResult.data.inviteCode}`, 'success');
        }
      }
      newHorseIdRef.current = null;
      toast.showToast('Häst sparad.', 'success');
      setDraft({ name: '', gender: 'unknown', birthYear: '', note: '' });
      setOwnerDraft({ name: '', email: '' });
      setOwnerMode('self');
    } else {
      setHorseSaveError(result.reason);
      toast.showToast(result.reason, 'error');
    }
    savingHorseRef.current = false;
    setSavingHorse(false);
  }, [
    actions,
    activeStableId,
    currentUserId,
    draft.birthYear,
    draft.gender,
    draft.name,
    draft.note,
    ownerDraft.email,
    ownerDraft.name,
    ownerMode,
    toast,
  ]);

  const handleDeleteHorse = React.useCallback(
    async (horseId: string) => {
      if (savingHorseRef.current) return;
      const horse = horses.find((entry) => entry.id === horseId);
      if (!horse) return;
      savingHorseRef.current = true;
      try {
        const confirmed = await confirmAction({
          title: `Ta bort ${horse.name}?`,
          message: 'Hästen och tillhörande historik tas bort permanent. Det går inte att ångra.',
          confirmLabel: 'Ta bort häst',
          destructive: true,
        });
        if (!confirmed) return;
        setSavingHorse(true);
        setDeletingHorseId(horseId);
        setHorseDeleteError(null);
        const result = await actions.deleteHorse(horseId);
        if (result.success) {
          toast.showToast('Häst borttagen.', 'success');
        } else {
          setHorseDeleteError({ id: horseId, reason: result.reason });
        }
      } catch (error) {
        console.warn('[horse delete form] Kunde inte ta bort häst', error);
        setHorseDeleteError({ id: horseId, reason: 'Hästen kunde inte tas bort. Försök igen.' });
      } finally {
        savingHorseRef.current = false;
        setSavingHorse(false);
        setDeletingHorseId(null);
      }
    },
    [actions, horses, toast],
  );

  const handleBack = React.useCallback(() => {
    if (returnTo) {
      router.replace(returnTo);
    } else {
      router.back();
    }
  }, [returnTo, router]);

  return (
    <OnboardingShell
      title="Hästar"
      subtitle="Lägg till minst en häst för att gå vidare."
      step={3}
      total={4}
      allowExit={false}
      onNext={stableHorses.length > 0 ? () => router.replace({ pathname: '/calendar', params: { fromOnboarding: '1', returnTo: typeof returnTo === 'string' ? returnTo : '/(onboarding)/setup' } }) : handleBack}
      onBack={handleBack}
      disableNext={savingHorse || stableHorses.length === 0}
      nextLabel="Fortsätt till första passet"
      showProgress
    >
      {stables.length > 1 ? (
        <Card tone="muted" style={[styles.card, mobile && mobileUI.panel]}>
          <Text style={styles.sectionTitle}>Välj stall</Text>
          <View style={styles.chipRow}>
            {stables.map((stable) => {
              const active = stable.id === activeStableId;
              return (
                <TouchableOpacity disabled={savingHorse}
                  key={stable.id}
                  style={[styles.chip, mobile && mobileUI.choice, active && (mobile ? mobileUI.choiceSelected : styles.chipActive)]}
                  onPress={() => handleSelectStable(stable.id)}
                  activeOpacity={0.85}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>{stable.name}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </Card>
      ) : null}

      <Card tone="muted" style={[styles.card, mobile && mobileUI.panel]}>
        <Text style={styles.sectionTitle}>Ny häst</Text>
        <Text style={styles.sectionLabel}>Hästens namn</Text>
        <TextInput editable={!savingHorse}
          accessibilityLabel="Hästens namn"
          placeholder="Hästens namn"
          placeholderTextColor={palette.mutedText}
          value={draft.name}
          onChangeText={(text) => setDraft((prev) => ({ ...prev, name: text }))}
          style={[styles.input, mobile && mobileUI.field]}
        />
        <View style={styles.chipRow}>
          {genderOptions.map((option) => {
            const active = draft.gender === option.id;
            return (
              <TouchableOpacity disabled={savingHorse}
                key={option.id}
                style={[styles.chip, mobile && mobileUI.choice, active && (mobile ? mobileUI.choiceSelected : styles.chipActive)]}
                onPress={() => setDraft((prev) => ({ ...prev, gender: option.id }))}
                activeOpacity={0.85}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{option.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
        <Text style={styles.sectionLabel}>Födelseår (valfritt)</Text>
        <TextInput editable={!savingHorse}
          accessibilityLabel="Födelseår (valfritt)"
          placeholder="T.ex. 2019"
          placeholderTextColor={palette.mutedText}
          value={draft.birthYear ?? ''}
          onChangeText={(text) => {
            setDraft((prev) => ({ ...prev, birthYear: text }));
            setHorseSaveError(null);
          }}
          style={[styles.input, mobile && mobileUI.field]}
          keyboardType="number-pad"
        />
        <Text style={styles.listMeta}>
          {draftAge !== undefined ? `${draftAge} år i år · åldern uppdateras automatiskt.` : 'Åldern beräknas automatiskt från födelseåret.'}
        </Text>
        <Text style={styles.sectionLabel}>Anteckning (valfritt)</Text>
        <TextInput editable={!savingHorse}
          accessibilityLabel="Anteckning (valfritt)"
          placeholder="Anteckning (valfritt)"
          placeholderTextColor={palette.mutedText}
          value={draft.note}
          onChangeText={(text) => setDraft((prev) => ({ ...prev, note: text }))}
          style={[styles.input, mobile && mobileUI.field, styles.multilineInput]}
          multiline
        />
        <View style={styles.ownerSection}>
          <Text style={styles.sectionLabel}>Ägare</Text>
          <View style={styles.toggleRow}>
            <TouchableOpacity disabled={savingHorse}
              style={[styles.toggleChip, mobile && mobileUI.choice, ownerMode === 'self' && (mobile ? mobileUI.choiceSelected : styles.toggleChipActive)]}
              onPress={() => setOwnerMode('self')}
              activeOpacity={0.85}
            >
              <Text style={[styles.toggleText, ownerMode === 'self' && styles.toggleTextActive]}>
                Jag är ägare
              </Text>
            </TouchableOpacity>
            <TouchableOpacity disabled={savingHorse}
              style={[styles.toggleChip, mobile && mobileUI.choice, ownerMode === 'invite' && (mobile ? mobileUI.choiceSelected : styles.toggleChipActive)]}
              onPress={() => setOwnerMode('invite')}
              activeOpacity={0.85}
            >
              <Text style={[styles.toggleText, ownerMode === 'invite' && styles.toggleTextActive]}>
                Bjud in ägare
              </Text>
            </TouchableOpacity>
          </View>
          {ownerMode === 'invite' ? (
            <>
              <TextInput editable={!savingHorse}
                accessibilityLabel="Namn på ägare"
          placeholder="Namn på ägare"
                placeholderTextColor={palette.mutedText}
                value={ownerDraft.name}
                onChangeText={(text) => setOwnerDraft((prev) => ({ ...prev, name: text }))}
                style={[styles.input, mobile && mobileUI.field]}
              />
              <TextInput editable={!savingHorse}
                accessibilityLabel="Epost till ägare"
          placeholder="Epost till ägare"
                placeholderTextColor={palette.mutedText}
                value={ownerDraft.email}
                onChangeText={(text) => setOwnerDraft((prev) => ({ ...prev, email: text }))}
                style={[styles.input, mobile && mobileUI.field]}
                autoCapitalize="none"
                keyboardType="email-address"
              />
            </>
          ) : null}
        </View>
        <InviteReceipt confirmation={inviteReceipt} />
        {inviteReceipt && <Text style={{ color: palette.secondaryText }}>När personen gått med kan du välja medlemmen som ägare under Hantera hästar.</Text>}
        {horseSaveError && <Text accessibilityRole="alert" style={{ color: palette.error }}>{horseSaveError}</Text>}
        <TouchableOpacity disabled={savingHorse} style={[styles.primaryButton, mobile && mobileUI.primary]} onPress={handleAddHorse} activeOpacity={0.9}>
          <Text style={[styles.primaryLabel, mobile && mobileUI.primaryLabel]}>{savingHorse ? 'Sparar…' : 'Lägg till häst'}</Text>
        </TouchableOpacity>
      </Card>

      <Card tone="muted" style={[styles.card, mobile && mobileUI.panel]}>
        <Text style={styles.sectionTitle}>Dina hästar</Text>
        <View style={styles.list}>
          {stableHorses.map((horse) => (
            <View key={horse.id} style={styles.listRow}>
              <View>
                <Text style={styles.listTitle}>{horse.name}</Text>
                <Text style={styles.listMeta}>
                  {horse.gender && horse.gender !== 'unknown'
                    ? genderOptions.find((option) => option.id === horse.gender)?.label
                    : 'Ingen kön angiven'}
                </Text>
                {horse.birthYear !== undefined ? (
                  <Text style={styles.listMeta}>Född {horse.birthYear} · {getHorseAge(horse)} år i år</Text>
                ) : null}
                {deletingHorseId === horse.id ? <Text>Tar bort hästen…</Text> : null}
                {horseDeleteError?.id === horse.id ? (
                  <Text accessibilityRole="alert" style={{ color: palette.error }}>{horseDeleteError.reason}</Text>
                ) : null}
              </View>
              <TouchableOpacity disabled={savingHorse}
                style={[styles.iconButton, { minWidth: 44, minHeight: 44 }]}
                accessibilityRole="button" accessibilityLabel={`Ta bort ${horse.name}`}
                onPress={() => handleDeleteHorse(horse.id)}
                activeOpacity={0.85}
              >
                <Feather name="x" size={14} color={palette.secondaryText} />
              </TouchableOpacity>
            </View>
          ))}
          {stableHorses.length === 0 ? (
            <Text style={styles.emptyText}>Inga hästar inlagda ännu.</Text>
          ) : null}
        </View>
      </Card>
    </OnboardingShell>
  );
}

const baseStyles = StyleSheet.create({
  card: { padding: 16, gap: 12, borderRadius: radius.lg },
  sectionTitle: { fontSize: 16, fontWeight: '500', color: palette.primaryText },
  sectionLabel: { fontSize: 13, fontWeight: '500', color: palette.primaryText },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
    borderRadius: radius.lg,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    minHeight: 48,
    color: palette.primaryText,
    backgroundColor: palette.surface,
  },
  multilineInput: {
    minHeight: 80,
    textAlignVertical: 'top',
  },
  ownerSection: { gap: 10 },
  toggleRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  toggleChip: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
    backgroundColor: palette.surface,
  },
  toggleChipActive: { backgroundColor: palette.surface, borderColor: palette.primaryText },
  toggleText: { fontSize: 12, color: palette.primaryText },
  toggleTextActive: { color: palette.primaryText, fontWeight: '500' },
  primaryButton: {
    minHeight: 48, justifyContent: 'center', borderWidth: 1, borderColor: palette.border,
    backgroundColor: palette.surface,
    paddingVertical: 12,
    borderRadius: radius.full,
    alignItems: 'center',
  },
  primaryLabel: { color: palette.primaryText, fontWeight: '500' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
    backgroundColor: palette.surface,
  },
  chipActive: { backgroundColor: palette.surface, borderColor: palette.primaryText },
  chipText: { fontSize: 12, color: palette.primaryText },
  chipTextActive: { color: palette.primaryText, fontWeight: '500' },
  list: { gap: 10 },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
    backgroundColor: palette.surface,
  },
  listTitle: { fontSize: 14, fontWeight: '500', color: palette.primaryText },
  listMeta: { fontSize: 12, color: palette.secondaryText, marginTop: 4 },
  iconButton: {
    width: 32,
    height: 32,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
    backgroundColor: palette.surface,
  },
  emptyText: { fontSize: 12, color: palette.secondaryText },
});
