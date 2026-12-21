import { useSoftScreen } from '@/design/softUI';
import { useIsDesktopWeb } from '@/hooks/useIsDesktopWeb';
import { InviteReceipt } from '@/components/InviteReceipt';
import type { InviteConfirmation } from '@/context/AppDataContext';
import React from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { OnboardingShell } from '@/components/OnboardingShell';
import { mobileUI as baseMobileUI, Card } from '@/components/Primitives';
import { theme } from '@/components/theme';
import { radius } from '@/design/tokens';
import { useAppData, type UserRole, type StableMembership } from '@/context/AppDataContext';
import { useToast } from '@/components/ToastProvider';

const palette = theme.colors;

type RoleOption = {
  id: string;
  label: string;
  description: string;
  role: UserRole;
  customRole?: string;
  access?: StableMembership['access'];
  riderRole?: StableMembership['riderRole'];
};

const roleOptions: RoleOption[] = [
  {
    id: 'owner',
    label: 'Gårdsägare / Stallägare',
    description: 'Fulla rättigheter för ägare.',
    role: 'admin',
    customRole: 'Stallägare',
    access: 'owner',
  },
  {
    id: 'manager',
    label: 'Stallansvarig / Admin',
    description: 'Kan hantera allt i stallet.',
    role: 'admin',
    customRole: 'Stallansvarig',
    access: 'owner',
  },
  {
    id: 'staff',
    label: 'Anställd',
    description: 'Daglig personal med redigeringsrätt.',
    role: 'staff',
    customRole: 'Anställd',
    access: 'edit',
  },
  {
    id: 'horse-owner',
    label: 'Hästägare',
    description: 'Ägare till en eller flera hästar.',
    role: 'rider',
    customRole: 'Hästägare',
    riderRole: 'owner',
    access: 'view',
  },
  {
    id: 'medryttare',
    label: 'Medryttare',
    description: 'Rider/ansvarar för specifika hästar.',
    role: 'rider',
    customRole: 'Medryttare',
    riderRole: 'medryttare',
    access: 'view',
  },
  {
    id: 'trainer',
    label: 'Tränare / Ridlärare',
    description: 'Har insyn i träningar.',
    role: 'trainer',
    customRole: 'Tränare/Ridlärare',
    access: 'view',
  },
  {
    id: 'farrier',
    label: 'Hovslagare',
    description: 'Specialist med läsåtkomst.',
    role: 'farrier',
    customRole: 'Hovslagare',
    access: 'view',
  },
  {
    id: 'vet',
    label: 'Veterinär',
    description: 'Veterinär med läsåtkomst.',
    role: 'vet',
    customRole: 'Veterinär',
    access: 'view',
  },
  {
    id: 'therapist',
    label: 'Massör / Equiterapeut',
    description: 'Terapeut med läsåtkomst.',
    role: 'therapist',
    customRole: 'Massör/Equiterapeut',
    access: 'view',
  },
  {
    id: 'guest',
    label: 'Gäst',
    description: 'Tillfällig gäst med läsåtkomst.',
    role: 'guest',
    customRole: 'Gäst',
    access: 'view',
  },
];

export default function OnboardingMembers() {
  const { styles, palette } = useSoftScreen(baseStyles);
  const { styles: mobileUI } = useSoftScreen(baseMobileUI);
  const mobile = !useIsDesktopWeb();
  const router = useRouter();
  const toast = useToast();
  const params = useLocalSearchParams();
  const returnTo = typeof params.returnTo === 'string' ? (params.returnTo as Href) : undefined;
  const { state, actions, hydrating } = useAppData();
  const { stables, currentStableId, users } = state;

  const fallbackStableId = currentStableId || stables[0]?.id || '';
  const [selectedStableIds, setSelectedStableIds] = React.useState<string[]>(
    fallbackStableId ? [fallbackStableId] : [],
  );
  const [roleId, setRoleId] = React.useState(roleOptions[3]?.id ?? roleOptions[0].id);
  const [savingInvite, setSavingInvite] = React.useState(false);
  const savingInviteRef = React.useRef(false);
  const [inviteReceipt, setInviteReceipt] = React.useState<InviteConfirmation | null>(null);
  const [inviteError, setInviteError] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState({ name: '', email: '', phone: '' });

  React.useEffect(() => {
    if (hydrating) return;
    if (!stables.length) {
      router.replace('/(onboarding)/create-stable');
      return;
    }
    if (!selectedStableIds.length && fallbackStableId) {
      setSelectedStableIds([fallbackStableId]);
    }
  }, [fallbackStableId, router, selectedStableIds.length, stables.length, hydrating]);

  const selectedRole = React.useMemo(
    () => roleOptions.find((option) => option.id === roleId) ?? roleOptions[0],
    [roleId],
  );

  const allSelected = stables.length > 0 && selectedStableIds.length === stables.length;

  const handleToggleStable = React.useCallback(
    (stableId: string) => {
      setSelectedStableIds((prev) => {
        const exists = prev.includes(stableId);
        const next = exists ? prev.filter((id) => id !== stableId) : [...prev, stableId];
        if (!next.length) {
          return prev;
        }
        return next;
      });
      actions.setCurrentStable(stableId);
    },
    [actions],
  );

  const handleToggleAll = React.useCallback(() => {
    if (allSelected) {
      setSelectedStableIds(fallbackStableId ? [fallbackStableId] : []);
      if (fallbackStableId) {
        actions.setCurrentStable(fallbackStableId);
      }
      return;
    }
    setSelectedStableIds(stables.map((stable) => stable.id));
  }, [actions, allSelected, fallbackStableId, stables]);

  const memberCount = React.useMemo(() => {
    const stableSet = new Set(selectedStableIds);
    const memberIds = new Set<string>();
    Object.values(users).forEach((user) => {
      if (user.membership.some((entry) => stableSet.has(entry.stableId))) {
        memberIds.add(user.id);
      }
    });
    return memberIds.size;
  }, [selectedStableIds, users]);

  const handleInvite = React.useCallback(async () => {
    if (savingInviteRef.current) return;
    if (!selectedStableIds.length) {
      toast.showToast('Välj minst ett stall.', 'error');
      return;
    }
    const name = draft.name.trim();
    const email = draft.email.trim();
    if (!name || !email) {
      toast.showToast('Namn och epost krävs.', 'error');
      return;
    }
    savingInviteRef.current = true;
    setSavingInvite(true);
    setInviteError(null);
    const result = await actions.addMember({
      name,
      email,
      phone: draft.phone.trim() || undefined,
      stableId: selectedStableIds[0],
      stableIds: selectedStableIds,
      role: selectedRole.role,
      customRole: selectedRole.customRole,
      access: selectedRole.access,
      riderRole: selectedRole.riderRole,
    });
    savingInviteRef.current = false;
    setSavingInvite(false);
    if (result.success) {
      setInviteReceipt(result.data ?? null);
      if (result.data?.inviteCode) {
        toast.showToast(`Inbjudningskod ${result.data.inviteCode}`, 'success');
      } else {
        toast.showToast('Inbjudan skapad.', 'success');
      }
      setDraft({ name: '', email: '', phone: '' });
      for (const stableId of selectedStableIds) {
        const settingsUpdate = await actions.updateStable({
          id: stableId,
          updates: { settings: { onboarding: { membersComplete: true } } },
        });
        if (!settingsUpdate.success) {
          console.warn('Kunde inte uppdatera onboardingstatus', settingsUpdate.reason);
        }
      }
    } else {
      setInviteError(result.reason);
      toast.showToast(result.reason, 'error');
    }
  }, [actions, draft.email, draft.name, draft.phone, selectedRole, selectedStableIds, toast]);

  const fromMembers = returnTo === '/members';
  const handleBack = React.useCallback(() => {
    if (fromMembers && router.canGoBack()) {
      router.back();
    } else if (returnTo) {
      router.replace(returnTo);
    } else {
      router.back();
    }
  }, [fromMembers, returnTo, router]);

  return (
    <OnboardingShell
      title={fromMembers ? 'Bjud in medlem' : 'Medlemmar'}
      headerBack={fromMembers ? handleBack : undefined}
      subtitle={fromMembers ? undefined : 'Valfritt: Bjud in personer och välj deras roll.'}
      step={1}
      total={1}
      allowExit={false}
      onNext={handleBack}
      disableNext={savingInvite}
      nextLabel={fromMembers ? 'Tillbaka till medlemmar' : 'Tillbaka till introduktionen'}
      showProgress={false}
    >
      <Card tone="muted" style={[styles.card, mobile && mobileUI.panel]}>
        <Text style={styles.sectionTitle}>Välj stall</Text>
        <View style={styles.chipRow}>
          {stables.length > 1 ? (
            <TouchableOpacity disabled={savingInvite}
              style={[styles.chip, mobile && mobileUI.choice, allSelected && (mobile ? mobileUI.choiceSelected : styles.chipActive)]}
              onPress={handleToggleAll}
              activeOpacity={0.85}
            >
              <Text style={[styles.chipText, allSelected && styles.chipTextActive]}>Alla stall</Text>
            </TouchableOpacity>
          ) : null}
          {stables.map((stable) => {
            const active = selectedStableIds.includes(stable.id);
            return (
              <TouchableOpacity disabled={savingInvite}
                key={stable.id}
                style={[styles.chip, mobile && mobileUI.choice, active && (mobile ? mobileUI.choiceSelected : styles.chipActive)]}
                onPress={() => handleToggleStable(stable.id)}
                activeOpacity={0.85}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{stable.name}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
        <Text style={styles.sectionHint}>Medlemmar i valda stall: {memberCount}</Text>
      </Card>

      <Card tone="muted" style={[styles.card, mobile && mobileUI.panel]}>
        <Text style={styles.sectionTitle}>Roll</Text>
        <View style={styles.roleList}>
          {roleOptions.map((option) => {
            const active = roleId === option.id;
            return (
              <TouchableOpacity disabled={savingInvite}
                key={option.id}
                style={[styles.roleCard, mobile && mobileUI.choice, active && (mobile ? mobileUI.choiceSelected : styles.roleCardActive)]}
                onPress={() => setRoleId(option.id)}
                activeOpacity={0.85}
              >
                <Text style={[styles.roleTitle, active && styles.roleTitleActive]}>{option.label}</Text>
                <Text style={styles.roleText}>{option.description}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </Card>

      <Card tone="muted" style={[styles.card, mobile && mobileUI.panel]}>
        <Text style={styles.sectionTitle}>Bjud in</Text>
        <TextInput editable={!savingInvite}
          placeholder="Namn"
          placeholderTextColor={palette.mutedText}
          value={draft.name}
          onChangeText={(text) => setDraft((prev) => ({ ...prev, name: text }))}
          style={[styles.input, mobile && mobileUI.field]}
        />
        <TextInput editable={!savingInvite}
          placeholder="Epost"
          placeholderTextColor={palette.mutedText}
          value={draft.email}
          onChangeText={(text) => setDraft((prev) => ({ ...prev, email: text }))}
          style={[styles.input, mobile && mobileUI.field]}
          keyboardType="email-address"
          autoCapitalize="none"
        />
        <TextInput editable={!savingInvite}
          placeholder="Telefon (valfritt)"
          placeholderTextColor={palette.mutedText}
          value={draft.phone}
          onChangeText={(text) => setDraft((prev) => ({ ...prev, phone: text }))}
          style={[styles.input, mobile && mobileUI.field]}
          keyboardType="phone-pad"
        />
        <InviteReceipt confirmation={inviteReceipt} />
        {inviteError && <Text accessibilityRole="alert" style={{ color: palette.error }}>{inviteError}</Text>}
        <TouchableOpacity disabled={savingInvite} style={[styles.primaryButton, mobile && mobileUI.primary]} onPress={handleInvite} activeOpacity={0.9}>
          <Text style={[styles.primaryLabel, mobile && mobileUI.primaryLabel]}>{savingInvite ? 'Skapar inbjudan…' : 'Skapa inbjudan'}</Text>
        </TouchableOpacity>
      </Card>
    </OnboardingShell>
  );
}

const baseStyles = StyleSheet.create({
  card: { padding: 16, gap: 12, borderRadius: radius.lg },
  sectionTitle: { fontSize: 16, fontWeight: '500', color: palette.primaryText },
  sectionHint: { fontSize: 12, color: palette.secondaryText },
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
  roleList: { gap: 10 },
  roleCard: {
    padding: 12,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
    backgroundColor: palette.surface,
    gap: 6,
  },
  roleCardActive: { borderColor: palette.primaryText, backgroundColor: palette.surfaceTint },
  roleTitle: { fontSize: 14, fontWeight: '500', color: palette.primaryText },
  roleTitleActive: { color: palette.primary },
  roleText: { fontSize: 12, color: palette.secondaryText },
});
