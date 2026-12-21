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
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { theme } from '@/components/theme';
import { ScreenHeader } from '@/components/ScreenHeader';
import { Card, HeaderIconButton, ItemActions, Pill } from '@/components/Primitives';
import { Avatar } from '@/components/Avatar';
import { useAppData } from '@/context/AppDataContext';
import { useToast } from '@/components/ToastProvider';
import { radius, space } from '@/design/tokens';
import { useIsDesktopWeb } from '@/hooks/useIsDesktopWeb';
import { confirmAction } from '@/lib/confirm';
import { roleLabels, roleOrder, accessLabels } from '@/lib/roleLabels';
import type { ActionResult, AssignmentSlot, DefaultPass, WeekdayIndex } from '@/context/AppDataContext';

const palette = theme.colors;


const DEFAULT_WEEKDAYS: { label: string; value: WeekdayIndex }[] = [
  { label: 'Mån', value: 0 },
  { label: 'Tis', value: 1 },
  { label: 'Ons', value: 2 },
  { label: 'Tor', value: 3 },
  { label: 'Fre', value: 4 },
  { label: 'Lör', value: 5 },
  { label: 'Sön', value: 6 },
];

const DEFAULT_SLOTS: { label: string; value: AssignmentSlot }[] = [
  { label: 'Morgon', value: 'Morning' },
  { label: 'Lunch', value: 'Lunch' },
  { label: 'Kväll', value: 'Evening' },
];

function hasDefaultPass(passes: DefaultPass[], weekday: WeekdayIndex, slot: AssignmentSlot) {
  return passes.some((entry) => entry.weekday === weekday && entry.slot === slot);
}

export default function MemberProfileScreen() {
  const { styles, palette, soft } = useSoftScreen(baseStyles);
  const router = useRouter();
  const toast = useToast();
  const { state, actions } = useAppData();
  const [memberSaving, setMemberSaving] = React.useState(false);
  const memberSavingRef = React.useRef(false);
  const [memberError, setMemberError] = React.useState<string | null>(null);
  const memberScopeRef = React.useRef<object | null>(null);
  const confirmingRemovalRef = React.useRef<object | null>(null);
  const startingChatRef = React.useRef(false);
  const [startingChat, setStartingChat] = React.useState(false);
  const runMemberChange = React.useCallback(async (operation: () => Promise<ActionResult<unknown>>) => {
    if (memberSavingRef.current) return false;
    const scope = memberScopeRef.current;
    if (!scope) return false;
    memberSavingRef.current = true;
    setMemberSaving(true);
    setMemberError(null);
    try {
      const result = await operation();
      if (memberScopeRef.current !== scope) return false;
      if (!result.success) setMemberError(result.reason);
      return result.success;
    } catch {
      if (memberScopeRef.current !== scope) return false;
      setMemberError('Medlemsändringen kunde inte sparas. Försök igen.');
      return false;
    } finally {
      if (memberScopeRef.current === scope) { memberSavingRef.current = false; setMemberSaving(false); }
    }
  }, []);
  const { id: rawId, stableId: rawStableId } = useLocalSearchParams<{
    id?: string;
    stableId?: string;
  }>();
  const memberId = Array.isArray(rawId) ? rawId[0] : rawId;
  const selectedStableId = Array.isArray(rawStableId) ? rawStableId[0] : rawStableId;
  const stableId = selectedStableId ?? state.currentStableId;
  const member = memberId ? state.users[memberId] : undefined;
  const stable = state.stables.find((item) => item.id === stableId);
  const isSelf = member?.id === state.currentUserId;
  const memberScope = React.useMemo(
    () => ({ memberId, stableId, currentStableId: state.currentStableId, currentUserId: state.currentUserId, sessionUserId: state.sessionUserId }),
    [memberId, stableId, state.currentStableId, state.currentUserId, state.sessionUserId],
  );
  memberScopeRef.current = memberScope;
  React.useEffect(() => {
    memberScopeRef.current = memberScope;
    memberSavingRef.current = false;
    startingChatRef.current = false;
    confirmingRemovalRef.current = null;
    setMemberSaving(false);
    setStartingChat(false);
    setMemberError(null);
    return () => { if (memberScopeRef.current === memberScope) memberScopeRef.current = null; };
  }, [memberScope]);
  const dialNumber = member?.phone?.replace(/[^\d+]/g, '') ?? '';
  const phoneUrl = /^\+?\d{3,}$/.test(dialNumber) ? `tel:${dialNumber}` : undefined;

  const isDesktopWeb = useIsDesktopWeb();
  const handleBack = React.useCallback(() => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace('/members');
  }, [router]);

  const currentUser = state.users[state.currentUserId];
  const currentMembership = currentUser?.membership?.find((entry) => entry.stableId === stableId);
  const canManageMembers =
    currentMembership?.role === 'admin' && (currentMembership.access ?? 'view') === 'owner';

  const membership = member?.membership?.find((entry) => entry.stableId === stableId) ?? member?.membership?.[0];
  const roleLabel = membership ? membership.customRole?.trim() || roleLabels[membership.role] : 'Ingen roll';
  const accessLabel = membership?.access ? accessLabels[membership.access] : undefined;
  const riderLabel =
    membership?.role === 'rider'
      ? membership.riderRole === 'owner'
        ? 'Hästägare'
        : membership.riderRole === 'medryttare'
          ? 'Medryttare'
          : membership.riderRole === 'other'
            ? 'Annat'
            : undefined
      : undefined;

  const stableHorses = React.useMemo(
    () => state.horses.filter((horse) => horse.stableId === stableId),
    [stableId, state.horses],
  );
  const ownerHorseIds = React.useMemo(
    () => new Set(stableHorses.filter((horse) => horse.ownerUserId === member?.id).map((horse) => horse.id)),
    [member?.id, stableHorses],
  );
  const assignedHorseIds = React.useMemo(
    () => new Set(membership?.horseIds ?? []),
    [membership?.horseIds],
  );

  const handleToggleHorse = React.useCallback(
    (horseId: string) => {
      if (!member || !membership || !canManageMembers) {
        return;
      }
      if (ownerHorseIds.has(horseId)) {
        return;
      }
      const nextIds = new Set(assignedHorseIds);
      if (nextIds.has(horseId)) {
        nextIds.delete(horseId);
      } else {
        nextIds.add(horseId);
      }
      void runMemberChange(() => actions.updateMemberHorseIds({
        userId: member.id,
        stableId,
        horseIds: Array.from(nextIds),
      }));
    },
    [actions, assignedHorseIds, canManageMembers, member, membership, ownerHorseIds, stableId, runMemberChange],
  );

  const handleToggleDefaultPass = React.useCallback(
    (weekday: WeekdayIndex, slot: AssignmentSlot) => {
      if (!member || !canManageMembers) return;
      void runMemberChange(() => actions.toggleMemberDefaultPass({ userId: member.id, stableId, weekday, slot }));
    },
    [actions, canManageMembers, member, stableId, runMemberChange],
  );

  const handleMessage = React.useCallback(async () => {
    if (!member || isSelf || startingChatRef.current) return;
    const scope = memberScopeRef.current;
    if (!scope) return;
    startingChatRef.current = true;
    setStartingChat(true);
    try {
      const result = await actions.createPrivateConversation(member.id);
      if (memberScopeRef.current !== scope) return;
      if (result.success && result.data) {
        router.push({ pathname: '/chat/[id]', params: { id: result.data, name: member.name } });
      } else {
        toast.showToast(!result.success ? result.reason : 'Kunde inte starta chatt.', 'error');
      }
    } catch (error) {
      if (memberScopeRef.current !== scope) return;
      console.warn('[member chat] Kunde inte öppna chatten', error instanceof Error ? error.name : 'Unknown');
      toast.showToast('Chatten kunde inte öppnas. Försök igen.', 'error');
    } finally {
      if (memberScopeRef.current === scope) { startingChatRef.current = false; setStartingChat(false); }
    }
  }, [actions, isSelf, member, router, toast]);

  const handleCall = React.useCallback(async () => {
    if (!phoneUrl) {
      toast.showToast('Telefonnumret är inte tillgängligt.', 'info');
      return;
    }
    try {
      await Linking.openURL(phoneUrl);
    } catch {
      console.warn('[member call] Kunde inte öppna telefonappen.');
      toast.showToast('Kunde inte öppna telefonappen på den här enheten.', 'error');
    }
  }, [phoneUrl, toast]);

  const isBlocked = member ? state.blockedUserIds.includes(member.id) : false;
  const handleToggleBlock = React.useCallback(async () => {
    if (!member || memberSavingRef.current) return;
    const scope = memberScopeRef.current;
    if (!scope) return;
    let reason = 'Kunde inte ändra blockeringen. Försök igen.';
    const changed = await runMemberChange(async () => {
      const result = isBlocked ? await actions.unblockUser(member.id) : await actions.blockUser(member.id);
      if (!result.success) reason = result.reason;
      return result;
    });
    if (memberScopeRef.current !== scope) return;
    if (changed) {
      toast.showToast(
        isBlocked ? 'Blockeringen är hävd.' : `${member.name} är blockerad.`,
        'success',
      );
    } else {
      toast.showToast(reason, 'error');
    }
  }, [actions, isBlocked, member, runMemberChange, toast]);

  const handleRoleCycle = React.useCallback(() => {
    if (!member || !membership || !canManageMembers) {
      return;
    }
    const index = roleOrder.indexOf(membership.role);
    const nextRole = roleOrder[(index + 1) % roleOrder.length];
    void runMemberChange(() => actions.updateMemberRole({ userId: member.id, stableId, role: nextRole, customRole: undefined }));
  }, [actions, canManageMembers, member, membership, stableId, runMemberChange]);

  const handleRemoveMember = React.useCallback(async () => {
    const scope = memberScopeRef.current;
    if (!scope || !member || isSelf || !canManageMembers || confirmingRemovalRef.current === scope) return;
    confirmingRemovalRef.current = scope;
    try {
      const confirmed = await confirmAction({
        title: 'Ta bort medlem?', message: 'Medlemmen förlorar åtkomst till stallet.',
        confirmLabel: 'Ta bort medlem', destructive: true,
      });
      if (!confirmed || memberScopeRef.current !== scope) return;
      if (await runMemberChange(() => actions.removeMemberFromStable(member.id, stableId))) {
        if (memberScopeRef.current !== scope) return;
        toast.showToast('Medlem borttagen.', 'success');
        handleBack();
      }
    } finally {
      if (confirmingRemovalRef.current === scope) confirmingRemovalRef.current = null;
    }
  }, [actions, canManageMembers, handleBack, isSelf, member, stableId, toast, runMemberChange]);


  if (!member) {
    return (
      <LinearGradient colors={isDesktopWeb ? theme.gradients.background : soft.background} locations={isDesktopWeb ? undefined : [0, 0.1, 0.24, 1]} style={styles.background}>
        <SafeAreaView style={[styles.safeArea, !isDesktopWeb && { backgroundColor: 'transparent' }]}>
          <ScreenHeader
            title="Medlem"
            showLogo={false}
            showSearch={false}
            left={
              <HeaderIconButton
                accessibilityRole="button"
                accessibilityLabel="Tillbaka"
                onPress={handleBack}
                style={isDesktopWeb && styles.backButton}
              >
                {isDesktopWeb ? <Text style={styles.backIcon}>‹</Text> : <Feather name="arrow-left" size={18} color={palette.primaryText} />}
              </HeaderIconButton>
            }
          />
          <View style={styles.emptyState}>
            <Text style={styles.emptyTitle}>Medlem saknas</Text>
            <Text style={styles.emptyText}>Vi hittade ingen medlem med det ID:t.</Text>
          </View>
        </SafeAreaView>
      </LinearGradient>
    );
  }

  const heroSection = (
    <Card tone="muted" style={styles.heroCard}>
      <View style={styles.heroRow}>
        <Avatar
          source={member.avatar}
          style={styles.avatar}
          accessibilityLabel={`${member.name} profilbild`}
        />
        <View style={styles.heroText}>
          <Text style={styles.heroName}>{member.name}</Text>
          <Text style={styles.heroMeta}>
            {[roleLabel, riderLabel, accessLabel].filter(Boolean).join(' · ') || 'Medlem'}
          </Text>
          <Text style={styles.heroStable}>{stable?.name ?? 'Okänt stall'}</Text>
        </View>
      </View>
      <View style={styles.heroActions}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={phoneUrl ? `Ring ${member.name}` : 'Telefonnummer inte tillgängligt'} accessibilityState={{ disabled: !phoneUrl }} disabled={!phoneUrl} style={[styles.primaryActionButton, !phoneUrl && styles.unavailableAction]} onPress={handleCall} activeOpacity={0.85}>
          <Feather name="phone-call" size={16} color={palette.primaryText} />
          <Text style={styles.primaryActionLabel}>{phoneUrl ? 'Ring' : 'Nummer saknas'}</Text>
        </TouchableOpacity>
        {!isSelf ? (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Chatta med ${member.name}`} accessibilityState={{ disabled: startingChat || isBlocked, busy: startingChat }} disabled={startingChat || isBlocked} style={[styles.secondaryActionButton, isBlocked && styles.unavailableAction]} onPress={handleMessage} activeOpacity={0.85}>
            <Feather name="message-circle" size={16} color={palette.primary} />
            <Text style={styles.secondaryActionLabel}>{startingChat ? 'Öppnar…' : isBlocked ? 'Blockerad' : 'Chatta'}</Text>
          </TouchableOpacity>
        ) : null}
        {!isSelf ? (
          <ItemActions label="Fler medlemsval">
            <TouchableOpacity
              style={styles.blockActionButton}
              onPress={handleToggleBlock}
              activeOpacity={0.85}
              accessibilityRole="button"
              disabled={memberSaving}
              accessibilityState={{ disabled: memberSaving, busy: memberSaving }}
              accessibilityLabel={isBlocked ? 'Avblockera användare' : 'Blockera användare'}
            >
              <Feather
                name={isBlocked ? 'user-check' : 'slash'}
                size={16}
                color={isBlocked ? palette.secondaryText : palette.error}
              />
              <Text
                style={[styles.blockActionLabel, { color: isBlocked ? palette.secondaryText : palette.error }]}
              >
                {isBlocked ? 'Avblockera' : 'Blockera'}
              </Text>
            </TouchableOpacity>
          </ItemActions>
        ) : null}
      </View>
    </Card>
  );

  const contactSection = (
    <Card tone="muted" style={styles.sectionCard}>
      <Text style={styles.sectionTitle}>Kontakt</Text>
      <View style={styles.detailList}>
        <DetailRow icon="mail" value={member.email ?? 'Ingen e-post'} />
        <DetailRow
          icon="phone"
          value={
            member.phone ||
            (isSelf || canManageMembers ? 'Inget nummer' : 'Endast synligt för admin')
          }
        />
        <DetailRow icon="map-pin" value={member.location || 'Okänd plats'} />
      </View>
    </Card>
  );

  const horsesSection = (
    <Card tone="muted" style={styles.sectionCard}>
      <Text style={styles.sectionTitle}>Hästar</Text>
      {stableHorses.length ? (
        <>
          {canManageMembers ? <Text style={styles.sectionHint}>Tryck på en häst för att koppla den till medlemmen eller ta bort kopplingen.</Text> : null}
          <View style={styles.chipRow}>
            {stableHorses.map((horse) => {
              const isOwner = ownerHorseIds.has(horse.id);
              const isAssigned = assignedHorseIds.has(horse.id) || isOwner;
              return (
                <TouchableOpacity
                  key={horse.id}
                  onPress={() => handleToggleHorse(horse.id)}
                  activeOpacity={0.85}
                  disabled={!canManageMembers || isOwner || memberSaving}
                  accessibilityRole="button"
                  aria-pressed={isAssigned}
                  accessibilityState={{ disabled: !canManageMembers || isOwner || memberSaving, selected: isAssigned }}
                >
                  <Pill
                    active={isAssigned}
                    style={[
                      styles.chip,
                      isAssigned && styles.assignedChip,
                      isOwner && styles.ownerChip,
                      (!canManageMembers || isOwner) && styles.disabledChip,
                    ]}
                  >
                    <View style={styles.chipContent}>
                      {isAssigned ? <Feather name="check" size={14} color={palette.primary} /> : null}
                      <Text
                        style={[
                          styles.chipText,
                          isAssigned && styles.chipTextActive,
                        ]}
                      >
                        {horse.name}
                      </Text>
                      {isOwner ? <Text style={styles.chipBadge}>Ägare</Text> : null}
                    </View>
                  </Pill>
                </TouchableOpacity>
              );
            })}
          </View>
        </>
      ) : (
        <Text style={styles.sectionText}>Inga hästar i stallet ännu.</Text>
      )}
    </Card>
  );

  const defaultPassSection = (
    <Card tone="muted" style={styles.sectionCard}>
      <Text style={styles.sectionTitle}>Standardpass</Text>
      <Text style={styles.sectionHint}>De tre valen nedan gäller äldre pass. Periodens egna pass hanteras i Fasta pass.</Text>
      {(isSelf && currentMembership) || canManageMembers ? (
        <TouchableOpacity style={[styles.adminButton, { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' }]} onPress={() => {
          if (stableId !== state.currentStableId) actions.setCurrentStable(stableId);
          router.push({ pathname: '/season-schedule', params: { memberId: member.id } });
        }} disabled={memberSaving} accessibilityRole="button" accessibilityLabel={`Fasta veckopass för ${member.name}`}>
          <Text style={styles.adminButtonText}>Fasta veckopass</Text>
        </TouchableOpacity>
      ) : null}
      {member.defaultPasses.length || canManageMembers ? (
        <View style={styles.defaultPassGrid}>
          {DEFAULT_SLOTS.map((slot) => (
            <View key={slot.value} style={styles.defaultPassRow}>
              <Text style={styles.defaultPassRowLabel}>{slot.label}</Text>
              <View style={styles.defaultPassRowChips}>
                {DEFAULT_WEEKDAYS.map((day) => {
                  const active = hasDefaultPass(member.defaultPasses, day.value, slot.value);
                  return canManageMembers ? (
                    <TouchableOpacity
                      key={`${slot.value}-${day.value}`}
                      style={{ width: isDesktopWeb ? '12%' : '23%' }}
                      onPress={() => handleToggleDefaultPass(day.value, slot.value)}
                      disabled={memberSaving}
                      accessibilityRole="button"
                      accessibilityLabel={`${slot.label}, ${day.label}`}
                      aria-pressed={active}
                      activeOpacity={0.85}
                    >
                      <Pill active={active} style={[styles.defaultPassChip, active && styles.defaultPassChipActive, { width: '100%' }]}>
                        <Text
                          style={[
                            styles.defaultPassChipText,
                            active && styles.defaultPassChipTextActive,
                          ]}
                        >
                          {day.label}
                        </Text>
                      </Pill>
                    </TouchableOpacity>
                  ) : (
                    <Pill key={`${slot.value}-${day.value}`} active={active} style={[styles.defaultPassChip, active && styles.defaultPassChipActive]}>
                      <Text
                        style={[
                          styles.defaultPassChipText,
                          active && styles.defaultPassChipTextActive,
                        ]}
                      >
                        {day.label}
                      </Text>
                    </Pill>
                  );
                })}
              </View>
            </View>
          ))}
        </View>
      ) : (
        <Text style={styles.sectionText}>Inga standardpass valda.</Text>
      )}
    </Card>
  );

  const awaySection = (
    <Card tone="muted" style={styles.sectionCard}>
      <Text style={styles.sectionTitle}>Planerad frånvaro</Text>
      {member.awayNotices.length ? (
        <View style={styles.awayList}>
          {member.awayNotices.map((notice) => (
            <View key={notice.id} style={styles.awayItem}>
              <Text style={styles.awayRange}>{formatRange(notice.start, notice.end)}</Text>
              <Text style={styles.awayNote}>{notice.note}</Text>
            </View>
          ))}
        </View>
      ) : (
        <Text style={styles.sectionText}>Ingen planerad frånvaro.</Text>
      )}
    </Card>
  );

  const adminSection =
    canManageMembers ? (
      <Card tone="muted" style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>Adminåtgärder</Text>
        <View style={styles.adminActions}>
          <TouchableOpacity
            style={[styles.adminButton, !canManageMembers && styles.adminButtonDisabled]}
            onPress={handleRoleCycle}
            activeOpacity={0.85}
            disabled={!canManageMembers || memberSaving}
            accessibilityRole="button"
            accessibilityLabel="Byt roll"
            accessibilityState={{ disabled: !canManageMembers || memberSaving, busy: memberSaving }}
          >
            <Text style={styles.adminButtonText}>{memberSaving ? 'Sparar…' : 'Byt roll'}</Text>
          </TouchableOpacity>
          {member.id !== state.currentUserId ? (
            <TouchableOpacity
              style={[styles.removeButton, !canManageMembers && styles.adminButtonDisabled]}
              onPress={handleRemoveMember}
              activeOpacity={0.85}
              disabled={!canManageMembers || memberSaving}
              accessibilityRole="button"
              accessibilityState={{ disabled: !canManageMembers || memberSaving, busy: memberSaving }}
            >
              <Text style={styles.removeButtonText}>Ta bort från stallet</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </Card>
    ) : null;

  return (
    <LinearGradient colors={isDesktopWeb ? theme.gradients.background : soft.background} locations={isDesktopWeb ? undefined : [0, 0.1, 0.24, 1]} style={styles.background}>
      <SafeAreaView style={[styles.safeArea, !isDesktopWeb && { backgroundColor: 'transparent' }]}>
        <>
            <ScreenHeader
              title={isDesktopWeb ? member.name : 'Medlemsprofil'}
              subtitle={isDesktopWeb ? stable?.name ?? 'Stall' : undefined}
              meta={isDesktopWeb ? roleLabel : undefined}
              showLogo={false}
              showSearch={false}
              left={
                <HeaderIconButton
                  accessibilityRole="button"
                  accessibilityLabel="Tillbaka"
                  onPress={handleBack}
                  style={isDesktopWeb && styles.backButton}
                >
                  {isDesktopWeb ? <Text style={styles.backIcon}>‹</Text> : <Feather name="arrow-left" size={18} color={palette.primaryText} />}
                </HeaderIconButton>
              }
            />
            <ScrollView
              style={styles.scroll}
              contentContainerStyle={[styles.content, isDesktopWeb && styles.contentDesktop]}
              showsVerticalScrollIndicator={false}
            >
              {memberSaving && <Text accessibilityLiveRegion="polite" style={styles.sectionHint}>Sparar medlemsändring…</Text>}
              {memberError && <Text accessibilityRole="alert" style={{ color: palette.error }}>{memberError}</Text>}
              {isDesktopWeb ? (
                <View style={styles.desktopLayout}>
                  <View style={styles.desktopSidebarContent}>
                    {heroSection}
                    {contactSection}
                    {adminSection}
                  </View>
                  <View style={styles.desktopMainContent}>
                    {horsesSection}
                    {defaultPassSection}
                    {awaySection}
                  </View>
                </View>
              ) : (
                <>
                  {heroSection}
                  {contactSection}
                  {horsesSection}
                  {defaultPassSection}
                  {awaySection}
                  {adminSection}
                </>
              )}
            </ScrollView>
          </>
      </SafeAreaView>
    </LinearGradient>
  );
}

function DetailRow({ icon, value }: { icon: keyof typeof Feather.glyphMap; value: string }) {
  const { styles, palette } = useSoftScreen(baseStyles);
  return (
    <View style={styles.detailRow}>
      <Feather name={icon} size={14} color={palette.icon} />
      <Text style={styles.detailText}>{value}</Text>
    </View>
  );
}

function formatRange(start: string, end: string) {
  const startDate = new Date(`${start}T00:00:00`);
  const endDate = new Date(`${end}T00:00:00`);
  if (startDate.getTime() === endDate.getTime()) {
    return startDate.toLocaleDateString('sv-SE', { day: 'numeric', month: 'numeric' });
  }
  return `${startDate.getDate()}–${endDate.getDate()}/${startDate.getMonth() + 1}`;
}

const baseStyles = StyleSheet.create({
  unavailableAction: { opacity: 0.5 },
  background: { flex: 1 },
  safeArea: { flex: 1, backgroundColor: palette.background },
  scroll: { flex: 1 },
  content: {
    paddingHorizontal: space.lg,
    paddingBottom: 40,
    gap: space.lg,
    paddingTop: 12,
  },
  contentDesktop: {
    maxWidth: 1400,
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: 48,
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
  desktopLayout: { flexDirection: 'row', gap: 24, alignItems: 'flex-start' },
  desktopSidebarContent: { width: 340, flexShrink: 0, gap: space.lg },
  desktopMainContent: { flex: 1, minWidth: 0, gap: space.lg },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.surfaceTint,
  },
  backIcon: {
    fontSize: 22,
    color: palette.primaryText,
    marginTop: -2,
  },
  heroCard: {
    paddingHorizontal: 18,
    paddingVertical: 18,
    borderWidth: 0,
    gap: space.md,
  },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  avatar: { width: 64, height: 64, borderRadius: radius.full },
  heroText: { flex: 1, gap: 4 },
  heroName: { fontSize: 20, fontWeight: '500', color: palette.primaryText },
  heroMeta: { fontSize: 13, fontWeight: '500', color: palette.secondaryText },
  heroStable: { fontSize: 12, color: palette.secondaryText },
  heroActions: { flexDirection: 'row', gap: 10, alignItems: 'center', flexWrap: 'wrap' },
  primaryActionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.full,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
  },
  primaryActionLabel: { fontSize: 13, fontWeight: '500', color: palette.primaryText },
  secondaryActionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.full,
    backgroundColor: palette.accentSoft,
  },
  secondaryActionLabel: { fontSize: 13, fontWeight: '500', color: palette.primary },
  blockActionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.full,
    backgroundColor: palette.surfaceMuted,
  },
  blockActionLabel: { fontSize: 13, fontWeight: '500' },
  sectionCard: {
    paddingHorizontal: 18,
    paddingVertical: 16,
    borderWidth: 0,
    gap: 12,
  },
  sectionTitle: { fontSize: 15, fontWeight: '500', color: palette.primaryText },
  sectionHint: { fontSize: 12, color: palette.secondaryText },
  sectionText: { fontSize: 13, color: palette.secondaryText },
  detailList: { gap: 8 },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  detailText: { fontSize: 13, color: palette.primaryText },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { backgroundColor: palette.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: palette.border },
  assignedChip: { borderColor: palette.primary },
  chipContent: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  chipText: { fontSize: 12, fontWeight: '500', color: palette.primaryText },
  chipTextActive: { color: palette.primary },
  chipBadge: {
    fontSize: 10,
    fontWeight: '500',
    color: palette.secondaryText,
    backgroundColor: palette.surfaceTint,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.full,
  },
  ownerChip: {
    backgroundColor: theme.tints.primary,
    borderColor: palette.primary,
  },
  disabledChip: {
    opacity: 0.7,
  },
  defaultPassGrid: { gap: 12 },
  defaultPassRow: { gap: 8 },
  defaultPassRowLabel: { fontSize: 13, fontWeight: '500', color: palette.secondaryText },
  defaultPassRowChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  defaultPassChip: { paddingHorizontal: 8, paddingVertical: 8, minWidth: 48, minHeight: 48, justifyContent: 'center', alignItems: 'center' },
  defaultPassChipActive: { backgroundColor: palette.primaryText },
  defaultPassChipText: { fontSize: 11, fontWeight: '500', color: palette.secondaryText },
  defaultPassChipTextActive: { color: palette.inverseText },
  awayList: { gap: 10 },
  awayItem: { gap: 4, paddingBottom: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: palette.border },
  awayRange: { fontSize: 13, fontWeight: '500', color: palette.primaryText },
  awayNote: { fontSize: 12, color: palette.secondaryText },
  adminActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  adminButton: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.full,
    backgroundColor: palette.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
  },
  adminButtonText: { fontSize: 12, fontWeight: '500', color: palette.primaryText },
  adminButtonDisabled: { opacity: 0.5 },
  removeButton: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.full,
    backgroundColor: 'rgba(249, 95, 95, 0.12)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(249, 95, 95, 0.22)',
  },
  removeButtonText: { fontSize: 12, fontWeight: '500', color: palette.error },
  emptyState: { paddingHorizontal: 20, paddingTop: 40, gap: 6 },
  emptyTitle: { fontSize: 18, fontWeight: '500', color: palette.primaryText },
  emptyText: { fontSize: 13, color: palette.secondaryText },
});
