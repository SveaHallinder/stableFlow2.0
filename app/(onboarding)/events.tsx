import { useSoftScreen } from '@/design/softUI';
import { useIsDesktopWeb } from '@/hooks/useIsDesktopWeb';
import { DataSyncStatus } from '@/components/DataSyncStatus';
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { OnboardingShell } from '@/components/OnboardingShell';
import { Card, mobileUI as baseMobileUI } from '@/components/Primitives';
import { theme } from '@/components/theme';
import { radius } from '@/design/tokens';
import { resolveStableSettings, type StableEventVisibility } from '@/context/AppDataContext';
import { useAppData } from '@/context/AppDataContext';
import { useToast } from '@/components/ToastProvider';

const palette = theme.colors;

const eventVisibilityOptions: { id: keyof StableEventVisibility; label: string }[] = [
  { id: 'feeding', label: 'Fodring saknas' },
  { id: 'cleaning', label: 'Städning/Mockning' },
  { id: 'riderAway', label: 'Ryttare bortrest' },
  { id: 'farrierAway', label: 'Hovslagare bortrest' },
  { id: 'vetAway', label: 'Veterinär bortrest' },
  { id: 'evening', label: 'Kvällspass' },
];

export default function OnboardingEvents() {
  const { styles, palette } = useSoftScreen(baseStyles);
  const { styles: mobileUI } = useSoftScreen(baseMobileUI);
  const mobile = !useIsDesktopWeb();
  const router = useRouter();
  const toast = useToast();
  const { state, actions, hydrating } = useAppData();
  const params = useLocalSearchParams();
  const returnTo = typeof params.returnTo === 'string' ? (params.returnTo as Href) : undefined;
  const { stables, currentStableId } = state;

  const fallbackStableId = currentStableId || stables[0]?.id || '';
  const [saving, setSaving] = React.useState(false);
  const savingRef = React.useRef(false);
  const [saveError, setSaveError] = React.useState<string | null>(null);
  const [activeStableId, setActiveStableId] = React.useState(fallbackStableId);
  const activeStable = React.useMemo(
    () => stables.find((stable) => stable.id === activeStableId),
    [activeStableId, stables],
  );

  const draftStableRef = React.useRef('');
  const dirtyFieldsRef = React.useRef(new Set<string>());
  const [visibility, setVisibility] = React.useState<StableEventVisibility>({
    feeding: true,
    cleaning: true,
    riderAway: true,
    farrierAway: true,
    vetAway: true,
    evening: true,
  });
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

  React.useEffect(() => {
    if (draftStableRef.current !== activeStableId) {
      draftStableRef.current = activeStableId;
      dirtyFieldsRef.current.clear();
    }
    const settings = resolveStableSettings(activeStable);
    setVisibility(previous => Object.fromEntries(Object.entries(settings.eventVisibility).map(([key, value]) =>
      [key, dirtyFieldsRef.current.has(key) ? previous[key as keyof StableEventVisibility] : value])) as StableEventVisibility);
  }, [activeStable, activeStableId]);

  const handleSelectStable = React.useCallback(
    (stableId: string) => {
      setActiveStableId(stableId);
      actions.setCurrentStable(stableId);
    },
    [actions],
  );

  const handleToggle = React.useCallback((key: keyof StableEventVisibility) => {
    dirtyFieldsRef.current.add(key);
    setVisibility((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const handleFinish = React.useCallback(async () => {
    if (savingRef.current) return false;
    savingRef.current = true;
    setSaving(true);
    setSaveError(null);
    try {
      if (!activeStableId) {
        toast.showToast('Välj ett stall först.', 'error');
        return;
      }
      const result = await actions.updateStable({
        id: activeStableId,
        updates: { settings: { eventVisibility: Object.fromEntries(Object.entries(visibility).filter(([key]) => dirtyFieldsRef.current.has(key))) } },
      });
      if (!result.success) {
        setSaveError(result.reason);
        toast.showToast(result.reason, 'error');
        return;
      }
      toast.showToast('Inställningar sparade.', 'success');
      if (returnTo) {
        router.replace(returnTo);
      } else {
        router.back();
      }
    } finally { savingRef.current = false; setSaving(false); }
  }, [actions, activeStableId, returnTo, router, toast, visibility]);

  const handleBack = React.useCallback(() => {
    if (returnTo) {
      router.replace(returnTo);
    } else {
      router.back();
    }
  }, [returnTo, router]);

  return (
    <OnboardingShell
      title="Händelser i schema"
      subtitle="Valfritt: Välj vilka händelser som ska synas i schemat."
      step={10}
      total={10}
      onBack={handleBack}
      onNext={handleFinish}
      disableNext={saving}
      nextLabel={saving ? 'Sparar…' : 'Spara & tillbaka'}
      showProgress={false}
    >
      <DataSyncStatus />
      {saveError && <Text accessibilityRole="alert" style={{ color: palette.error }}>{saveError}</Text>}
      {stables.length > 1 ? (
        <Card tone="muted" style={[styles.card, mobile && mobileUI.panel]}>
          <Text style={styles.sectionTitle}>Välj stall</Text>
          <View style={styles.chipRow}>
            {stables.map((stable) => {
              const active = stable.id === activeStableId;
              return (
                <TouchableOpacity disabled={saving}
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
        <Text style={styles.sectionTitle}>Synliga händelser</Text>
        <View style={styles.chipRow}>
          {eventVisibilityOptions.map((option) => {
            const active = visibility[option.id];
            return (
              <TouchableOpacity disabled={saving}
                key={option.id}
                style={[styles.chip, mobile && mobileUI.choice, active && (mobile ? mobileUI.choiceSelected : styles.chipActive)]}
                onPress={() => handleToggle(option.id)}
                activeOpacity={0.85}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{option.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </Card>
    </OnboardingShell>
  );
}

const baseStyles = StyleSheet.create({
  card: { padding: 16, gap: 12, borderRadius: radius.lg },
  sectionTitle: { fontSize: 16, fontWeight: '500', color: palette.primaryText },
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
});
