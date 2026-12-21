import { useSoftScreen } from '@/design/softUI';
import { sourceTab } from '@/lib/todayNavigation';
import React from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Feather } from '@expo/vector-icons';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { theme } from '@/components/theme';
import { Avatar } from '@/components/Avatar';
import { ScreenHeader } from '@/components/ScreenHeader';
import { StableSwitcher } from '@/components/StableSwitcher';
import { Card, HeaderIconButton, Pill } from '@/components/Primitives';
import { useAppData } from '@/context/AppDataContext';
import { confirmAction } from '@/lib/confirm';
import { useToast } from '@/components/ToastProvider';
import { radius, space } from '@/design/tokens';
import { useIsDesktopWeb, webStickyStyle } from '@/hooks/useIsDesktopWeb';
import { roleLabels, roleOrder, accessLabels, riderLabels, memberHorseNames } from '@/lib/roleLabels';
import type { ActionResult, UserRole } from '@/context/AppDataContext';

const palette = theme.colors;

const accessLevel: Record<string, number> = { view: 0, edit: 1, owner: 2 };

export default function MembersScreen() {
  const { styles, palette, soft } = useSoftScreen(baseStyles);
  const toast = useToast();
  const router = useRouter();
  const navigation = useNavigation();
  const { state, actions, derived } = useAppData();
  const [expandedRow, setExpandedRow] = React.useState<string | null>(null);
  const [memberSaving, setMemberSaving] = React.useState(false);
  const memberSavingRef = React.useRef(false);
  const [memberError, setMemberError] = React.useState<string | null>(null);
  const runMemberChange = React.useCallback(async (operation: () => Promise<ActionResult<unknown>>) => {
    if (memberSavingRef.current) return false;
    memberSavingRef.current = true;
    setMemberSaving(true);
    setMemberError(null);
    try {
      const result = await operation();
      if (!result.success) setMemberError(result.reason);
      return result.success;
    } catch {
      setMemberError('Medlemsändringen kunde inte sparas. Försök igen.');
      return false;
    } finally {
      memberSavingRef.current = false;
      setMemberSaving(false);
    }
  }, []);
  const isDesktopWeb = useIsDesktopWeb();
  const { width } = useWindowDimensions();
  const stickyPanelStyle = isDesktopWeb ? webStickyStyle : undefined;
  const { q, from } = useLocalSearchParams<{ q?: string | string[]; from?: string }>();
  const handleExit = React.useCallback(() => {
    const tab = sourceTab(from);
    if (tab) {
      const tabs = navigation.getParent();
      if (tabs?.canGoBack()) tabs.goBack();
      else router.replace(tab);
      return;
    }
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace('/');
  }, [from, navigation, router]);

  const currentUser = state.users[state.currentUserId];
  const memberStableIds = React.useMemo(
    () => currentUser?.membership?.map((entry) => entry.stableId) ?? [],
    [currentUser?.membership],
  );
  const visibleStables = state.stables.filter((stable) => memberStableIds.includes(stable.id));
  const stables = visibleStables.length ? visibleStables : state.stables;

  const [stableFilter, setStableFilter] = React.useState<string>(state.currentStableId);
  const [roleFilter, setRoleFilter] = React.useState<UserRole | 'all'>('all');
  const [horseFilter, setHorseFilter] = React.useState<string>('all');
  const initialQuery = React.useMemo(
    () => (Array.isArray(q) ? q[0] : q) ?? '',
    [q],
  );
  const [query, setQuery] = React.useState(initialQuery);
  const [filtersExpanded, setFiltersExpanded] = React.useState(false);
  const hasExtraFilters = stableFilter !== state.currentStableId || roleFilter !== 'all' || horseFilter !== 'all';
  const hasActiveFilters = hasExtraFilters || query.trim().length > 0;
  const resetFilters = () => {
    setStableFilter(state.currentStableId);
    setRoleFilter('all');
    setHorseFilter('all');
    setQuery('');
  };

  React.useEffect(() => {
    if (stableFilter !== 'all' && stableFilter !== state.currentStableId) {
      setStableFilter(state.currentStableId);
    }
  }, [state.currentStableId, stableFilter]);

  React.useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  const membershipByStable = React.useMemo(() => {
    return new Map(currentUser?.membership?.map((entry) => [entry.stableId, entry]) ?? []);
  }, [currentUser?.membership]);

  const canManageMembersStable = React.useCallback(
    (stableId: string) => {
      const membership = membershipByStable.get(stableId);
      if (!membership) {
        return false;
      }
      const access = membership.access ?? 'view';
      return membership.role === 'admin' && accessLevel[access] >= 2;
    },
    [membershipByStable],
  );

  const stableNameById = React.useMemo(
    () =>
      state.stables.reduce<Record<string, string>>((acc, stable) => {
        acc[stable.id] = stable.name;
        return acc;
      }, {}),
    [state.stables],
  );

  const horsesInScope = React.useMemo(() => {
    if (stableFilter === 'all') {
      const stableSet = new Set(memberStableIds);
      return state.horses.filter((horse) => stableSet.has(horse.stableId));
    }
    return state.horses.filter((horse) => horse.stableId === stableFilter);
  }, [memberStableIds, stableFilter, state.horses]);

  const memberRows = React.useMemo(() => {
    const rows: {
      userId: string;
      name: string;
      email?: string;
      phone?: string;
      stableId: string;
      role: UserRole;
      customRole?: string;
      access?: string;
      riderRole?: string;
      horseNames: string[];
    }[] = [];

    const search = query.trim().toLowerCase();
    Object.values(state.users).forEach((user) => {
      user.membership.forEach((membership) => {
        if (!memberStableIds.includes(membership.stableId)) return;
        if (stableFilter !== 'all' && membership.stableId !== stableFilter) {
          return;
        }
        if (roleFilter !== 'all' && membership.role !== roleFilter) {
          return;
        }
        if (horseFilter !== 'all') {
          const horse = state.horses.find((item) => item.id === horseFilter);
          if (!horse || horse.stableId !== membership.stableId) {
            return;
          }
          const isOwner = horse.ownerUserId === user.id;
          const hasHorse = membership.horseIds?.includes(horseFilter);
          if (!isOwner && !hasHorse) {
            return;
          }
        }

        const horseNames = memberHorseNames(horsesInScope, user.id, membership);
        const searchText = [
          user.name,
          user.email,
          user.phone,
          membership.customRole,
          roleLabels[membership.role],
          membership.role === 'rider' && membership.riderRole && riderLabels[membership.riderRole],
          membership.access && accessLabels[membership.access],
          stableNameById[membership.stableId],
          ...horseNames,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();

        if (search && !searchText.includes(search)) {
          return;
        }

        rows.push({
          userId: user.id,
          name: user.name,
          email: user.email,
          phone: user.phone,
          stableId: membership.stableId,
          role: membership.role,
          customRole: membership.customRole,
          access: membership.access,
          riderRole: membership.riderRole,
          horseNames,
        });
      });
    });

    return rows.sort((a, b) => a.name.localeCompare(b.name));
  }, [
    horseFilter,
    horsesInScope,
    memberStableIds,
    query,
    roleFilter,
    stableFilter,
    stableNameById,
    state.horses,
    state.users,
  ]);

  const handleRoleCycle = React.useCallback(
    (userId: string, stableId: string, role: UserRole) => {
      if (!canManageMembersStable(stableId)) return;
      const index = roleOrder.indexOf(role);
      const nextRole = roleOrder[(index + 1) % roleOrder.length];
      void runMemberChange(() => actions.updateMemberRole({ userId, stableId, role: nextRole, customRole: undefined }));
    },
    [actions, canManageMembersStable, runMemberChange],
  );

  const handleRemoveMember = React.useCallback(
    async (userId: string, stableId: string) => {
      const confirmed = await confirmAction({
        title: 'Ta bort medlem?',
        message: 'Medlemmen förlorar åtkomst till stallet.',
        confirmLabel: 'Ta bort medlem',
        destructive: true,
      });
      if (!confirmed) {
        return;
      }
      if (await runMemberChange(() => actions.removeMemberFromStable(userId, stableId))) {
        toast.showToast('Medlem borttagen.', 'success');
      }
    },
    [actions, toast, runMemberChange],
  );

  const handleOpenMember = React.useCallback(
    (userId: string, stableId: string) => {
      if (stableId !== state.currentStableId) {
        actions.setCurrentStable(stableId);
      }
      router.push({
        pathname: '/members/[id]',
        params: { id: userId, stableId },
      });
    },
    [actions, router, state.currentStableId],
  );

  return (
    <LinearGradient colors={isDesktopWeb ? theme.gradients.background : soft.background} locations={isDesktopWeb ? undefined : [0, 0.1, 0.24, 1]} style={styles.background}>
      <SafeAreaView style={[styles.safeArea, !isDesktopWeb && { backgroundColor: 'transparent' }]}>
          <>
            <ScreenHeader
              style={[styles.pageHeader, isDesktopWeb && styles.pageHeaderDesktop]}
              title="Medlemmar"
              left={
                <HeaderIconButton
                  accessibilityRole="button"
                  accessibilityLabel="Tillbaka"
                  onPress={handleExit}
                  style={isDesktopWeb ? styles.headerIconButton : undefined}
                >
                  {isDesktopWeb ? <Text style={styles.headerIcon}>‹</Text> : <Feather name="arrow-left" size={18} color={palette.primaryText} />}
                </HeaderIconButton>
              }
              showSearch={false}
              showLogo={false}
              primaryAction={derived.permissions.canManageMembers ? (
                <TouchableOpacity accessibilityRole="button" accessibilityLabel="Bjud in medlem" style={styles.inviteButton} onPress={() => router.push({ pathname: '/(onboarding)/invite-members', params: { returnTo: '/members' } })}>
                  <Feather name="user-plus" size={17} color={palette.primaryText} />
                  <Text style={styles.inviteButtonText}>Bjud in</Text>
                </TouchableOpacity>
              ) : null}
            />
            {!isDesktopWeb ? <StableSwitcher /> : null}
            <ScrollView
              style={styles.scroll}
              contentContainerStyle={[
                styles.content,
                isDesktopWeb && styles.contentDesktop,
              ]}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              {!isDesktopWeb ? (
                <View style={styles.mobileSearch}>
                  <View style={styles.mobileSearchRow}>
                    <TextInput
                      accessibilityLabel="Sök medlemmar"
                      style={[styles.searchInput, styles.mobileSearchInput]}
                      placeholder="Sök namn, roll, häst..."
                      placeholderTextColor={palette.mutedText}
                      value={query}
                      onChangeText={setQuery}
                    />
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel="Filter"
                      accessibilityState={{ expanded: filtersExpanded, selected: hasExtraFilters }}
                      style={styles.filterButton}
                      onPress={() => setFiltersExpanded((expanded) => !expanded)}
                    >
                      <Feather name="sliders" size={17} color={palette.primaryText} />
                      <Text style={styles.inviteButtonText}>Filter{hasExtraFilters ? ' ·' : ''}</Text>
                    </TouchableOpacity>
                  </View>
                  {hasActiveFilters ? (
                    <TouchableOpacity accessibilityRole="button" accessibilityLabel="Rensa filter" style={styles.resetFilters} onPress={resetFilters}>
                      <Text style={styles.resetFiltersText}>Rensa filter</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              ) : null}
              <View style={[styles.desktopLayout, isDesktopWeb && styles.desktopLayoutDesktop]}>
                {isDesktopWeb || filtersExpanded ? (
                  <View style={[styles.desktopPanel, isDesktopWeb && styles.desktopPanelDesktop, stickyPanelStyle]}>
                    <Card tone="muted" style={styles.filterCard}>
                      <Text style={styles.panelTitle}>Filter</Text>
                      {stables.length > 1 ? (
                        <>
                          <Text style={styles.filterLabel}>Stall</Text>
                          <View style={styles.filterRow}>
                            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Visa alla stall" accessibilityState={{ selected: stableFilter === 'all' }} onPress={() => setStableFilter('all')}>
                              <Pill active={stableFilter === 'all'} style={styles.filterChip}>
                                <Text
                                  style={[
                                    styles.filterChipText,
                                    stableFilter === 'all' && styles.filterChipTextActive,
                                  ]}
                                >
                                  Alla
                                </Text>
                              </Pill>
                            </TouchableOpacity>
                            {stables.map((stable) => (
                              <TouchableOpacity
                                key={stable.id}
                                accessibilityRole="button"
                                accessibilityLabel={`Visa ${stable.name}`}
                                accessibilityState={{ selected: stableFilter === stable.id }}
                                onPress={() => {
                                  actions.setCurrentStable(stable.id);
                                  setStableFilter(stable.id);
                                }}
                              >
                                <Pill active={stableFilter === stable.id} style={styles.filterChip}>
                                  <Text
                                    style={[
                                      styles.filterChipText,
                                      stableFilter === stable.id && styles.filterChipTextActive,
                                    ]}
                                  >
                                    {stable.name}
                                  </Text>
                                </Pill>
                              </TouchableOpacity>
                            ))}
                          </View>
                        </>
                      ) : null}
                      <Text style={styles.filterLabel}>Roll</Text>
                      <View style={styles.filterRow}>
                        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Visa alla roller" accessibilityState={{ selected: roleFilter === 'all' }} onPress={() => setRoleFilter('all')}>
                          <Pill active={roleFilter === 'all'} style={styles.filterChip}>
                            <Text
                              style={[
                                styles.filterChipText,
                                roleFilter === 'all' && styles.filterChipTextActive,
                              ]}
                            >
                              Alla
                            </Text>
                          </Pill>
                        </TouchableOpacity>
                        {roleOrder.map((role) => (
                          <TouchableOpacity key={role} accessibilityRole="button" accessibilityLabel={`Visa ${roleLabels[role]}`} accessibilityState={{ selected: roleFilter === role }} onPress={() => setRoleFilter(role)}>
                            <Pill active={roleFilter === role} style={styles.filterChip}>
                              <Text
                                style={[
                                  styles.filterChipText,
                                  roleFilter === role && styles.filterChipTextActive,
                                ]}
                              >
                                {roleLabels[role]}
                              </Text>
                            </Pill>
                          </TouchableOpacity>
                        ))}
                      </View>
                      <Text style={styles.filterLabel}>Häst</Text>
                      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                        <View style={styles.filterRow}>
                          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Visa alla hästar" accessibilityState={{ selected: horseFilter === 'all' }} onPress={() => setHorseFilter('all')}>
                            <Pill active={horseFilter === 'all'} style={styles.filterChip}>
                              <Text
                                style={[
                                  styles.filterChipText,
                                  horseFilter === 'all' && styles.filterChipTextActive,
                                ]}
                              >
                                Alla
                              </Text>
                            </Pill>
                          </TouchableOpacity>
                          {horsesInScope.map((horse) => (
                            <TouchableOpacity key={horse.id} accessibilityRole="button" accessibilityLabel={`Visa medlemmar för ${horse.name}`} accessibilityState={{ selected: horseFilter === horse.id }} onPress={() => setHorseFilter(horse.id)}>
                              <Pill active={horseFilter === horse.id} style={styles.filterChip}>
                                <Text
                                  style={[
                                    styles.filterChipText,
                                    horseFilter === horse.id && styles.filterChipTextActive,
                                  ]}
                                >
                                  {horse.name}
                                </Text>
                              </Pill>
                            </TouchableOpacity>
                          ))}
                        </View>
                      </ScrollView>
                      {isDesktopWeb ? (
                        <>
                          <Text style={styles.filterLabel}>Sök</Text>
                          <TextInput
                            accessibilityLabel="Sök medlemmar"
                            style={styles.searchInput}
                            placeholder="Sök namn, roll, häst..."
                            placeholderTextColor={palette.mutedText}
                            value={query}
                            onChangeText={setQuery}
                          />
                        </>
                      ) : null}
                    </Card>
                  </View>
                ) : null}

                <View style={styles.desktopList}>
                  <Card padded={isDesktopWeb} tone="muted" style={[styles.listCard, !isDesktopWeb && styles.directory]}>
                    <View style={styles.listHeader}>
                      {isDesktopWeb ? <>
                        <Text style={styles.listTitle}>Medlemmar</Text>
                        <Text style={styles.listCount}>{memberRows.length}</Text>
                      </> : <Text style={styles.listCount}>{memberRows.length} {memberRows.length === 1 ? 'medlem' : 'medlemmar'}</Text>}
                    </View>
                    {memberSaving && <Text accessibilityLiveRegion="polite" style={styles.emptyText}>Sparar medlemsändring…</Text>}
                    {memberError && <Text accessibilityRole="alert" style={{ color: palette.error }}>{memberError}</Text>}
                    {memberRows.length === 0 ? (
                      <Text style={styles.emptyText}>Inga medlemmar matchar filtret.</Text>
                    ) : isDesktopWeb && width >= 1280 ? (
                      <View style={styles.table}>
                        <View style={styles.tableHeaderRow}>
                          <Text style={[styles.tableHeaderCell, styles.colName]}>Namn</Text>
                          <Text style={[styles.tableHeaderCell, styles.colRole]}>Roll</Text>
                          <Text style={[styles.tableHeaderCell, styles.colHorses]}>Hästar</Text>
                          <Text style={[styles.tableHeaderCell, styles.colContact]}>Kontakt</Text>
                          <Text style={[styles.tableHeaderCell, styles.colActions]}>Åtgärder</Text>
                        </View>
                        {memberRows.map((row) => {
                          const canManageMembers = canManageMembersStable(row.stableId);
                          const roleLabel = row.customRole?.trim() || roleLabels[row.role];
                          const stableLabel = stableFilter === 'all' ? stableNameById[row.stableId] : undefined;
                          return (
                            <View
                              key={`${row.userId}-${row.stableId}`}
                              style={styles.tableRow}
                            >
                              <TouchableOpacity
                                accessibilityRole="button"
                                accessibilityLabel={`Öppna profil för ${row.name}`}
                                style={styles.colName}
                                onPress={() => handleOpenMember(row.userId, row.stableId)}
                                activeOpacity={0.85}
                              >
                                <Text style={styles.tableCellName}>{row.name}</Text>
                                {stableLabel ? <Text style={styles.tableCellSub}>{stableLabel}</Text> : null}
                              </TouchableOpacity>
                              <View style={styles.colRole}>
                                <Text style={styles.tableCellRole}>{roleLabel}</Text>
                                {row.access ? <Text style={styles.tableCellSub}>{accessLabels[row.access]}</Text> : null}
                              </View>
                              <View style={styles.colHorses}>
                                <Text style={styles.tableCellText} numberOfLines={2}>
                                  {row.horseNames.length ? row.horseNames.join(', ') : '–'}
                                </Text>
                              </View>
                              <View style={styles.colContact}>
                                {row.email ? <Text style={styles.tableCellSub} numberOfLines={1}>{row.email}</Text> : null}
                                {row.phone ? <Text style={styles.tableCellSub} numberOfLines={1}>{row.phone}</Text> : null}
                                {!row.email && !row.phone ? <Text style={styles.tableCellSub}>–</Text> : null}
                              </View>
                              <View style={[styles.colActions, styles.tableActionsCell]}>
                                {canManageMembers ? (
                                  <>
                                    <TouchableOpacity
                                      style={styles.roleButton}
                                      onPress={() => handleRoleCycle(row.userId, row.stableId, row.role)}
                                      activeOpacity={0.85}
                                      disabled={memberSaving}
                                      accessibilityRole="button"
                                      accessibilityLabel={roleLabels[row.role]}
                                      accessibilityState={{ disabled: memberSaving, busy: memberSaving }}
                                    >
                                      <Text style={styles.roleButtonText}>{memberSaving ? 'Sparar…' : roleLabels[row.role]}</Text>
                                    </TouchableOpacity>
                                    {row.userId !== state.currentUserId ? (
                                      <TouchableOpacity
                                        style={styles.removeButton}
                                        onPress={() => handleRemoveMember(row.userId, row.stableId)}
                                        activeOpacity={0.85}
                                        disabled={memberSaving}
                                        accessibilityRole="button"
                                        accessibilityLabel={`Ta bort ${row.name} från stallet`}
                                        accessibilityState={{ disabled: memberSaving, busy: memberSaving }}
                                      >
                                        <Feather name="x" size={14} color={palette.error} />
                                      </TouchableOpacity>
                                    ) : null}
                                  </>
                                ) : null}
                              </View>
                            </View>
                          );
                        })}
                      </View>
                    ) : (
                      <View style={styles.memberList}>
                        {memberRows.map((row) => {
                          const rowKey = `${row.userId}-${row.stableId}`;
                          const expanded = rowKey === expandedRow;
                          const canManageMembers = canManageMembersStable(row.stableId);
                          const accessLabel = row.access ? accessLabels[row.access] : undefined;
                          const roleLabel = row.customRole?.trim() || roleLabels[row.role];
                          const riderLabel = row.role === 'rider' && row.riderRole ? riderLabels[row.riderRole] : undefined;
                          const stableLabel = stableFilter === 'all' ? stableNameById[row.stableId] : undefined;
                          return (
                            <View key={rowKey} style={[styles.memberRow, !isDesktopWeb && styles.personRow]}>
                              {!isDesktopWeb && <Avatar source={state.users[row.userId]?.avatar} style={styles.photo} accessibilityLabel={`Profilbild för ${row.name}`} />}
                              <TouchableOpacity
                                accessibilityRole="button"
                                accessibilityLabel={`Öppna profil för ${row.name}`}
                                style={[styles.memberMain, !isDesktopWeb && styles.personBody]}
                                onPress={() => handleOpenMember(row.userId, row.stableId)}
                                activeOpacity={0.85}
                              >
                                <Text style={[styles.memberName, !isDesktopWeb && { fontSize: 16 }]}>{row.name}</Text>
                                <Text style={[styles.memberMeta, !isDesktopWeb && styles.personMeta]}>
                                  {[stableLabel, roleLabel, riderLabel, accessLabel]
                                    .filter(Boolean)
                                    .join(' • ') || 'Ingen roll satt'}
                                </Text>
                                {row.horseNames.length ? (
                                  <Text style={[styles.memberMeta, !isDesktopWeb && styles.personMeta]}>Hästar: {row.horseNames.join(', ')}</Text>
                                ) : null}
                                {!isDesktopWeb ? expanded && <>
                                  {!!row.email && <Text style={styles.contactLine}>{row.email}</Text>}
                                  {!!row.phone && <Text style={styles.contactLine}>{row.phone}</Text>}
                                </> : row.email || row.phone ? (
                                  <Text style={[styles.memberMeta, !isDesktopWeb && styles.personMeta]}>
                                    {[row.email, row.phone].filter(Boolean).join(' · ')}
                                  </Text>
                                ) : null}
                              </TouchableOpacity>
                              {!isDesktopWeb && (canManageMembers || row.phone || row.email) ? (
                                <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Fler val för ${row.name}`}
                                  accessibilityState={{ expanded }} aria-expanded={expanded} style={styles.moreTarget}
                                  onPress={() => setExpandedRow(expanded ? null : rowKey)}>
                                  <Feather name={expanded ? 'chevron-up' : 'more-horizontal'} size={19} color={palette.primaryText} />
                                </TouchableOpacity>
                              ) : null}
                              {canManageMembers && (isDesktopWeb || expanded) ? (
                                <View style={[styles.memberActions, !isDesktopWeb && styles.personTools]}>
                                  <TouchableOpacity
                                    style={[styles.roleButton, !isDesktopWeb && styles.personRole]}
                                    onPress={() => handleRoleCycle(row.userId, row.stableId, row.role)}
                                    activeOpacity={0.85}
                                    disabled={memberSaving}
                                    accessibilityRole="button"
                                    accessibilityLabel={isDesktopWeb ? roleLabels[row.role] : `Byt roll för ${row.name}`}
                                    accessibilityState={{ disabled: memberSaving, busy: memberSaving }}
                                  >
                                    <Text style={styles.roleButtonText}>{memberSaving ? 'Sparar…' : isDesktopWeb ? roleLabels[row.role] : 'Byt roll'}</Text>
                                  </TouchableOpacity>
                                  {row.userId !== state.currentUserId ? (
                                    <TouchableOpacity
                                      style={[styles.removeButton, !isDesktopWeb && styles.personRemove]}
                                      onPress={() => handleRemoveMember(row.userId, row.stableId)}
                                      activeOpacity={0.85}
                                      disabled={memberSaving}
                                      accessibilityRole="button"
                                      accessibilityLabel={`Ta bort ${row.name} från stallet`}
                                      accessibilityState={{ disabled: memberSaving, busy: memberSaving }}
                                    >
                                      <Feather name={isDesktopWeb ? "x" : "user-minus"} size={isDesktopWeb ? 14 : 16} color={palette.error} />
                                      {!isDesktopWeb && <Text style={{ color: palette.error, fontSize: 13 }}>Ta bort</Text>}
                                    </TouchableOpacity>
                                  ) : null}
                                </View>
                              ) : null}
                            </View>
                          );
                        })}
                      </View>
                    )}
                  </Card>
                </View>
              </View>
            </ScrollView>
          </>
      </SafeAreaView>
    </LinearGradient>
  );
}

const baseStyles = StyleSheet.create({
  personMeta: { fontSize: 13, lineHeight: 18 },
  moreTarget: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  directory: { backgroundColor: 'transparent', paddingHorizontal: 0, paddingVertical: 0, gap: 6 },
  personRow: { flexWrap: 'wrap', gap: 10, paddingVertical: 14 },
  photo: { width: 40, height: 40, borderRadius: 20 },
  personBody: { minWidth: 0, minHeight: 44, gap: 5 },
  contactLine: { fontSize: 13, lineHeight: 18, color: palette.secondaryText },
  personTools: { flexBasis: '100%', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 },
  personRole: { backgroundColor: '#EBF5FF', borderWidth: 0, minHeight: 44, justifyContent: 'center' },
  personRemove: { flexDirection: 'row', gap: 6, minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'center', backgroundColor: 'transparent', borderWidth: 0 },
  inviteButton: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderWidth: 1, borderColor: palette.border, borderRadius: radius.full, backgroundColor: palette.surface },
  inviteButtonText: { fontSize: 14, fontFamily: theme.fonts.medium, color: palette.primaryText },
  background: { flex: 1 },
  safeArea: { flex: 1, backgroundColor: palette.background },
  scroll: { flex: 1 },
  content: {
    paddingHorizontal: space.lg,
    paddingBottom: 120,
    gap: space.xl,
    paddingTop: 16,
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
  desktopLayout: { gap: 16 },
  desktopLayoutDesktop: { flexDirection: 'row', alignItems: 'flex-start', gap: 24 },
  desktopPanel: { width: '100%' },
  desktopPanelDesktop: { width: 260, flexShrink: 0 },
  desktopList: { flex: 1, minWidth: 0 },
  pageHeader: { marginBottom: 0 },
  pageHeaderDesktop: {
    maxWidth: 1400,
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: 48,
    marginBottom: 8,
  },
  filterCard: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 10,
    borderWidth: 0,
  },
  panelTitle: { fontSize: 15, fontWeight: '500', color: palette.primaryText },
  filterLabel: { fontSize: 12, fontWeight: '500', color: palette.secondaryText },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  filterChip: { backgroundColor: palette.surface },
  filterChipText: { fontSize: 12, fontWeight: '500', color: palette.primaryText },
  filterChipTextActive: { color: palette.primary },
  mobileSearch: { gap: 4 },
  mobileSearchRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  mobileSearchInput: { flex: 1, minWidth: 0, minHeight: 44, fontSize: 16 },
  filterButton: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderWidth: 1, borderColor: palette.border, borderRadius: radius.lg, backgroundColor: palette.surface },
  resetFilters: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  resetFiltersText: { fontSize: 13, color: palette.primaryText, fontFamily: theme.fonts.medium, textDecorationLine: 'underline' },
  searchInput: {
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: palette.primaryText,
    backgroundColor: palette.surface,
  },
  listCard: {
    paddingHorizontal: 18,
    paddingVertical: 16,
    gap: 14,
    borderWidth: 0,
  },
  listHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  listTitle: { fontSize: 16, fontWeight: '500', color: palette.primaryText },
  listCount: { fontSize: 12, color: palette.secondaryText },
  headerIconButton: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
  },
  headerIcon: { fontSize: 18, color: palette.secondaryText },
  memberList: { gap: 12 },
  memberRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
  },
  memberMain: { flex: 1, gap: 4 },
  memberName: { fontSize: 15, fontWeight: '500', color: palette.primaryText },
  memberMeta: { fontSize: 12, color: palette.secondaryText },
  memberActions: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  roleButton: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.full,
    backgroundColor: palette.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
  },
  roleButtonDisabled: { opacity: 0.5 },
  roleButtonText: { fontSize: 12, fontWeight: '500', color: palette.primaryText },
  removeButton: {
    padding: 6,
    borderRadius: radius.full,
    backgroundColor: 'rgba(249, 95, 95, 0.12)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(249, 95, 95, 0.22)',
  },
  emptyText: { fontSize: 13, color: palette.secondaryText },

  // Desktop table styles
  table: { gap: 0 },
  tableHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderBottomWidth: 1,
    borderColor: palette.border,
    backgroundColor: palette.surfaceTint,
    borderRadius: 6,
    marginBottom: 2,
  },
  tableHeaderCell: {
    fontSize: 11,
    fontWeight: '500',
    color: palette.secondaryText,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
  },
  tableCellName: {
    fontSize: 14,
    fontWeight: '500',
    color: palette.primaryText,
  },
  tableCellRole: {
    fontSize: 13,
    fontWeight: '500',
    color: palette.primaryText,
  },
  tableCellText: {
    fontSize: 13,
    color: palette.secondaryText,
  },
  tableCellSub: {
    fontSize: 12,
    color: palette.secondaryText,
  },
  tableActionsCell: {
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  colName: { flex: 2.5, minWidth: 0, gap: 2 },
  colRole: { flex: 1.5, minWidth: 0, gap: 2 },
  colHorses: { flex: 2, minWidth: 0 },
  colContact: { flex: 2, minWidth: 0, gap: 1 },
  colActions: { flex: 1.5, minWidth: 128, alignItems: 'flex-end' },
});
