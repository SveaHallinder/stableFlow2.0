import { ListRowMotion } from '@/components/ListMotion';
import { useSoftScreen } from '@/design/softUI';
import { Reveal, SegmentTrack } from '@/components/Motion';
import React from 'react';
import { Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { Card, HeaderIconButton, Button, Chip } from '@/components/Primitives';
import { PrivateImage } from '@/components/PrivateImage';
import { ScreenHeader } from '@/components/ScreenHeader';
import { DataSyncStatus } from '@/components/DataSyncStatus';
import { StableSwitcher } from '@/components/StableSwitcher';
import { theme } from '@/components/theme';
import {
  useAppData,
  type HorseDayStatus,
} from '@/context/AppDataContext';
import { radius } from '@/design/tokens';
import {
  getVisibleHorsesForUser,
  isHorseOwner,
  isHorseResponsible,
  type HorseListFilter,
} from '@/lib/horseAccess';
import { stockholmScheduleNow } from '@/lib/seasonSchedule';
import { deriveFeedFocus } from '@/lib/today';
import { getHorseAge } from '@/lib/horseAge';
import { getHorsePaddocks, hasUnconfirmedPaddockLinks } from '@/lib/paddockLinks';
import { useIsDesktopWeb } from '@/hooks/useIsDesktopWeb';
import { useBottomInset } from '@/hooks/useBottomInset';
import HorseIcon from '@/assets/images/figma/profile-horse.svg';

const palette = theme.colors;

const normalizeName = (value: string) => value.trim().toLowerCase();

function formatStatus(status?: HorseDayStatus) {
  if (!status) {
    return 'Status saknas idag';
  }

  const checks = [
    status.hay ? 'hö' : 'hö saknas',
    status.water ? 'vatten' : 'vatten saknas',
    status.checked ? 'kollad' : 'ej kollad',
  ];
  return checks.join(' · ');
}

const filterOptions: { id: HorseListFilter; label: string }[] = [
  { id: 'all', label: 'Alla' },
  { id: 'mine', label: 'Mina' },
  { id: 'responsible', label: 'Ansvar' },
];

export default function HorsesScreen() {
  const { styles, soft, palette } = useSoftScreen(baseStyles);
  const router = useRouter();
  const { state, derived } = useAppData();
  const isDesktopWeb = useIsDesktopWeb();
  const RowMotion = isDesktopWeb ? Reveal : ListRowMotion;
  const bottomInset = useBottomInset();
  const todayIso = stockholmScheduleNow().slice(0, 10);
  const [filter, setFilter] = React.useState<HorseListFilter>('all');
  const [search, setSearch] = React.useState('');
  const { currentStableId, currentUserId } = state;
  const stableHorses = React.useMemo(
    () => state.horses.filter((horse) => horse.stableId === currentStableId),
    [state.horses, currentStableId],
  );
  const stablePaddocks = React.useMemo(
    () => state.paddocks.filter((paddock) => paddock.stableId === currentStableId),
    [state.paddocks, currentStableId],
  );
  const paddockLinksUnconfirmed = state.paddockLinksReady !== true ||
    hasUnconfirmedPaddockLinks(stablePaddocks, stableHorses);
  const todayStatuses = React.useMemo(
    () =>
      state.horseDayStatuses.filter(
        (status) => status.stableId === currentStableId && status.date === todayIso,
      ),
    [state.horseDayStatuses, currentStableId, todayIso],
  );
  const visibleHorses = React.useMemo(
    () => getVisibleHorsesForUser(state, currentStableId, currentUserId, filter)
      .filter((horse) => normalizeName(horse.name).includes(normalizeName(search))),
    [state, currentStableId, currentUserId, filter, search],
  );
  const myHorseCount = React.useMemo(
    () => getVisibleHorsesForUser(state, currentStableId, currentUserId, 'mine').length,
    [state, currentStableId, currentUserId],
  );
  const responsibleHorseCount = React.useMemo(
    () => getVisibleHorsesForUser(state, currentStableId, currentUserId, 'responsible').length,
    [state, currentStableId, currentUserId],
  );
  const canEditHorses = derived.permissions.canManageHorses;
  const dailyFeeds = React.useMemo(
    () => (['morning', 'lunch', 'evening'] as const).map((slot) =>
      deriveFeedFocus({ state, currentStableId, todayIso, slot }),
    ),
    [state, currentStableId, todayIso],
  );

  const compactList = !isDesktopWeb && stableHorses.length > 0 && canEditHorses;

  return (
    <LinearGradient colors={isDesktopWeb ? theme.gradients.dashboard : soft.background} locations={isDesktopWeb ? [0, 0.18, 1] : [0, 0.1, 0.24, 1]} style={styles.background}>
      <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
        <ScreenHeader
          compact={!isDesktopWeb}
          style={[styles.pageHeader, isDesktopWeb && styles.pageHeaderDesktop]}
          showLogo={false}
          meta={!isDesktopWeb ? <StableSwitcher variant="caption" /> : null}
          title="Hästar"
          primaryAction={
            <View style={styles.headerActions}>
              {compactList ? (
                <HeaderIconButton compact accessibilityLabel="Hantera hästar" onPress={() => router.push('/stables?section=horses')}>
                  <Ionicons name="create-outline" size={19} color={palette.primaryText} />
                </HeaderIconButton>
              ) : null}
              <HeaderIconButton compact={!isDesktopWeb} accessibilityLabel="Öppna hagar" onPress={() => router.push({ pathname: '/paddocks', params: { from: 'stable-horses' } })}>
                <Ionicons name="map-outline" size={18} color={palette.primaryText} />
              </HeaderIconButton>
            </View>
          }
        />
        {!isDesktopWeb ? <StableSwitcher multipleOnly showLocation={false} /> : null}
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[styles.scrollContent, isDesktopWeb ? styles.scrollContentDesktop : styles.mobileContent, { paddingBottom: bottomInset }]}
          showsVerticalScrollIndicator={false}
        >
          <DataSyncStatus />
          {!compactList && <Card tone="default" style={styles.summaryCard}>
            <View style={styles.summaryHeader}>
              <View style={styles.summaryTitleBlock}>
                {isDesktopWeb && <Text style={styles.summaryEyebrow}>Stallets hästar</Text>}
                <Text style={styles.summaryTitle}>
                  {stableHorses.length
                    ? `${stableHorses.length} ${stableHorses.length === 1 ? 'häst' : 'hästar'}`
                    : 'Inga hästar ännu'}
                </Text>
                {isDesktopWeb || !stableHorses.length ? (
                  <Text style={styles.summaryText}>
                    {stableHorses.length
                      ? 'Sök en häst och öppna dess status, foderplan och kalender.'
                      : currentStableId
                        ? canEditHorses
                          ? 'Registrera stallets första häst för att samla hage, box och dagens status.'
                          : 'Be någon med Redigera i stallet att registrera hästarna.'
                        : 'Välj ett stall för att se hästar och dagens status.'}
                  </Text>
                ) : null}
              </View>
              {!canEditHorses ? (
                <View style={styles.readOnlyPill}>
                  <Ionicons name="lock-closed-outline" size={13} color={palette.secondaryText} />
                  <Text style={styles.readOnlyText}>Läsläge</Text>
                </View>
              ) : null}
            </View>
            {canEditHorses ? (
              <Button
                accessibilityLabel="Hantera hästar"
                variant={stableHorses.length > 0 ? 'primary' : 'secondary'}
                onPress={() => router.push('/stables?section=horses')}
                style={[styles.manageButton, stableHorses.length > 0 && styles.manageButtonPrimary]}
              >
                <Ionicons name="create-outline" size={16} color={palette.primaryText} />
                <Text style={[styles.secondaryButtonText, stableHorses.length > 0 && styles.primaryButtonText]}>Hantera hästar</Text>
              </Button>
            ) : null}
            {!canEditHorses ? (
              <View style={styles.notice}>
                <Text style={styles.noticeText}>Du kan läsa hästarnas grunduppgifter. För att ändra dem behöver du Redigera.</Text>
              </View>
            ) : null}
          </Card>}

          {stableHorses.length ? (
            <View style={[styles.searchRow, !isDesktopWeb && styles.mobileSearch]}>
              {!isDesktopWeb && <View pointerEvents="none" style={[soft.field, styles.searchSurface]} />}
              <Ionicons name="search-outline" size={18} color={palette.secondaryText} />
              <TextInput
                accessibilityLabel="Sök häst efter namn"
                placeholder="Sök häst efter namn"
                placeholderTextColor={palette.secondaryText}
                value={search}
                onChangeText={setSearch}
                autoCorrect={false}
                autoCapitalize="none"
                returnKeyType="search"
                style={[styles.searchInput, !isDesktopWeb && { minHeight: 44, position: 'relative' }]}
              />
              {search ? (
                <HeaderIconButton style={styles.iconButton} accessibilityLabel="Rensa hästsökning" onPress={() => setSearch('')}>
                  <Ionicons name="close" size={18} color={palette.primaryText} />
                </HeaderIconButton>
              ) : null}
            </View>
          ) : null}

          {stableHorses.length ? (
            <SegmentTrack pill={!isDesktopWeb} index={filterOptions.findIndex(option => option.id === filter)} count={filterOptions.length} style={[styles.filterRow, !isDesktopWeb && styles.mobileTrack]}>
              {filterOptions.map((option) => {
                const active = option.id === filter;
                return (
                  <Chip
                    key={option.id}
                    label={option.label}
                    accessibilityLabel={option.label}
                    active={active}
                    style={[styles.filterChip, !isDesktopWeb && { minHeight: 44 }]}
                    {...(Platform.OS === 'web' ? { 'aria-pressed': active } : {})}
                    onPress={() => setFilter(option.id)}
                  >
                    <Text style={[styles.filterChipText, !isDesktopWeb && !active && [styles.mobileInactive, { color: soft.tabMuted }], active && styles.filterChipTextActive]}>
                      {option.label}{compactList && option.id === 'all' ? `  ${stableHorses.length}` : ''}
                    </Text>
                  </Chip>
                );
              })}
            </SegmentTrack>
          ) : null}

          {visibleHorses.length ? (
            <View style={[styles.horseList, !isDesktopWeb && [styles.mobileList, soft.card, { paddingHorizontal: 16 }]]}>
              {visibleHorses.map((horse, index) => {
                const status = todayStatuses.find((entry) => entry.horseId === horse.id);
                const horsePaddocks = getHorsePaddocks(horse, stablePaddocks);
                const paddockLabel = horsePaddocks.length
                  ? horsePaddocks.map((paddock) => paddock.name).join(', ')
                  : paddockLinksUnconfirmed ? 'Hage ej bekräftad' : 'Ingen hage satt';
                const age = getHorseAge(horse);
                const isMine = isHorseOwner(state, horse.id, currentUserId);
                const isResponsible = isHorseResponsible(state, horse.id, currentUserId, derived.membership);
                const horseFeeds = dailyFeeds.map((feed) => feed.items.find((item) => item.horse.id === horse.id));
                const plannedFeeds = horseFeeds.filter((item) => item?.plan);
                const deviations = horseFeeds.filter((item) => item?.check?.deviationNote).length;
                const dailyChecksDone = status?.hay && status.water && status.checked;
                const checkedFeeds = plannedFeeds.filter((item) => item?.check?.checkedAt);
                const checks = (
                  <>
                    <Ionicons name={dailyChecksDone ? 'checkmark-circle' : 'time-outline'} size={18} color={dailyChecksDone ? palette.success : palette.warning} />
                    <Text style={[styles.compactStatus, !isDesktopWeb && { flexShrink: 1 }]}>{formatStatus(status)}</Text>
                  </>
                );
                const statusLine = (
                  <View style={[styles.compactStatusRow, !isDesktopWeb && styles.mobileStatus]}>
                    {isDesktopWeb ? checks : !dailyChecksDone && <View style={styles.checkLine}>{checks}</View>}
                    <Text style={[styles.compactFeed, !isDesktopWeb && styles.mobileFeed]}>
                      {plannedFeeds.length ? `${checkedFeeds.length}/${plannedFeeds.length} ${plannedFeeds.length === 1 ? 'planerat mål' : 'planerade mål'} idag` : 'Ingen foderplan'}
                    </Text>
                    {deviations ? <Text style={[styles.deviations, !isDesktopWeb && styles.mobileDeviation]}>{deviations} {deviations === 1 ? 'avvikelse' : 'avvikelser'}</Text> : null}
                  </View>
                );
                return (
                  <RowMotion key={horse.id} index={index}>
                    <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Öppna ${horse.name}`} accessibilityHint={!isDesktopWeb ? formatStatus(status) : undefined} onPress={() => router.push({ pathname: '/horses/[id]', params: { id: horse.id, from: 'stable-horses' } })} activeOpacity={0.85} style={[styles.horseCard, !isDesktopWeb && styles.horseRow]}>
                      <View style={[styles.horseTopRow, !isDesktopWeb && styles.mobileTop]}>
                        <View style={[styles.horseAvatar, !isDesktopWeb && styles.mobileAvatar]}>
                          {horse.image ? (
                            <PrivateImage compact source={horse.image} style={[styles.horseAvatar, !isDesktopWeb && styles.mobileAvatar]} resizeMode="cover" accessibilityLabel={`Foto av ${horse.name}`} />
                          ) : <HorseIcon color={soft.dark ? '#CBD5E1' : undefined} />}
                        </View>
                        <View style={styles.horseTitleBlock}>
                          <View style={styles.horseNameRow}>
                            <Text accessibilityRole="header" style={[styles.horseName, !isDesktopWeb && styles.mobileName]}>{horse.name}</Text>
                            {!isDesktopWeb && dailyChecksDone && <Ionicons name="checkmark-circle" size={17} color={palette.success} accessibilityLabel="Hö, vatten och kontroll klara" />}
                            {isMine ? (
                              <View style={styles.minePill}>
                                <Text style={[styles.minePillText, !isDesktopWeb && styles.mobileTag]}>Min</Text>
                              </View>
                            ) : null}
                            {!isMine && isResponsible ? (
                              <View style={styles.minePill}>
                                <Text style={[styles.minePillText, !isDesktopWeb && styles.mobileTag]}>Ansvar</Text>
                              </View>
                            ) : null}
                          </View>
                          <Text style={[styles.horseMeta, !isDesktopWeb && styles.mobileMeta]}>
                            {[age !== undefined ? `${age} år` : null, horse.boxNumber ? `Box ${horse.boxNumber}` : null, paddockLabel]
                              .filter(Boolean)
                              .join(' · ')}
                          </Text>
                          {!isDesktopWeb ? statusLine : null}
                        </View>
                        <Ionicons name="chevron-forward" size={19} color={palette.secondaryText} />
                      </View>

                      {isDesktopWeb ? statusLine : null}
                    </TouchableOpacity>
                  </RowMotion>
                );
              })}
            </View>
          ) : (
            <Card tone="default" style={[styles.emptyCard, soft.dark && soft.card]}>
              <HorseIcon color={soft.dark ? '#CBD5E1' : undefined} />
              <Text style={styles.emptyTitle}>
                {stableHorses.length
                  ? normalizeName(search)
                    ? 'Inga hästar matchar sökningen.'
                    : 'Inga hästar i filtret.'
                  : currentStableId ? 'Inga hästar i stallet ännu.' : 'Välj ett stall för att se hästarna.'}
              </Text>
              <Text style={styles.emptyText}>
                {stableHorses.length
                  ? normalizeName(search)
                    ? 'Prova ett annat namn eller visa alla hästar i stallet.'
                    : `Visa alla hästar för att se hela stallets lista. Mina: ${myHorseCount}. Ansvar: ${responsibleHorseCount}.`
                  : currentStableId
                    ? canEditHorses
                      ? 'Lägg till den första hästen i hästhanteringen. När den är registrerad visas hage, box och dagens status här.'
                      : 'När hästarna är registrerade i stallet visas deras hage, box och dagens status här.'
                    : 'Välj stall ovan. Då visas hästarna du har tillgång till.'}
              </Text>
              {stableHorses.length ? (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Visa alla hästar"
                  style={[styles.manageButton, styles.emptyAction]}
                  onPress={() => {
                    setSearch('');
                    setFilter('all');
                  }}
                >
                  <Text style={styles.secondaryButtonText}>Visa alla hästar</Text>
                </TouchableOpacity>
              ) : canEditHorses ? (
                <Button accessibilityLabel="Lägg till häst" style={[styles.primaryButton, styles.emptyAction]} onPress={() => router.push('/stables?section=horses')}>
                  <Ionicons name="add" size={16} color={palette.primaryText} />
                  <Text style={styles.primaryButtonText}>Lägg till häst</Text>
                </Button>
              ) : null}
            </Card>
          )}
        </ScrollView>
      </SafeAreaView>
    </LinearGradient>
  );
}

const baseStyles = StyleSheet.create({
  mobileDeviation: { color: '#824507', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 12, overflow: 'hidden', backgroundColor: '#FFF1D8' },
  mobileContent: { paddingHorizontal: 16, paddingTop: 16 },
  mobileSearch: { borderWidth: 0, backgroundColor: 'transparent' },
  searchSurface: { position: 'absolute', top: 3, bottom: 3, left: 0, right: 0, borderRadius: radius.full },
  mobileTrack: { backgroundColor: 'transparent', borderRadius: 24 },
  mobileInactive: { fontFamily: theme.fonts.regular, fontWeight: '400', color: palette.secondaryText },
  mobileName: { fontSize: 17, lineHeight: 21 },
  mobileList: { gap: 0 },
  horseRow: { paddingHorizontal: 0, paddingVertical: 16, borderRadius: 0, backgroundColor: 'transparent', gap: 0 },
  mobileTop: { alignItems: 'center', gap: 12 },
  mobileAvatar: { width: 52, height: 52, borderRadius: 26 },
  mobileMeta: { fontSize: 14 },
  mobileTag: { fontSize: 12 },
  mobileStatus: { rowGap: 5, columnGap: 10, marginTop: 4 },
  checkLine: { flexDirection: 'row', alignItems: 'center', gap: 5, maxWidth: '100%' },
  mobileFeed: { marginLeft: 0, fontSize: 13, lineHeight: 18, color: '#315978' },
  compactStatusRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 5 },
  deviations: { fontSize: 12, fontFamily: theme.fonts.medium, color: palette.warning },
  compactStatus: { flexGrow: 1, fontSize: 12, lineHeight: 18, fontFamily: theme.fonts.regular, color: palette.secondaryText },
  compactFeed: { marginLeft: 'auto', fontSize: 12, fontFamily: theme.fonts.regular, color: palette.secondaryText },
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
    paddingHorizontal: 40,
    marginBottom: 0,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: { paddingHorizontal: 16, paddingTop: 8, gap: 12 },
  scrollContentDesktop: {
    maxWidth: 1100,
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: 40,
    paddingTop: 0,
    paddingBottom: 40,
    gap: 16,
  },
  summaryCard: { elevation: 0, shadowOpacity: 0,
    padding: 0,
    gap: 16,
    borderRadius: 0,
    borderWidth: 0,
    backgroundColor: 'transparent',
  },
  headerActions: { flexDirection: 'row', gap: 6 },
  summaryHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 16,
  },
  summaryTitleBlock: {
    flex: 1,
    minWidth: 0,
    gap: 8,
  },
  summaryEyebrow: {
    fontSize: 13,
    fontFamily: theme.fonts.regular,
    fontWeight: '400',
    color: palette.secondaryText,
  },
  summaryTitle: {
    fontSize: 26,
    fontFamily: theme.fonts.medium,
    fontWeight: '500',
    color: palette.primaryText,
  },
  summaryText: {
    fontSize: 13,
    fontFamily: theme.fonts.regular,
    lineHeight: 19,
    color: palette.secondaryText,
  },
  readOnlyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderRadius: radius.full,
    backgroundColor: palette.surfaceTint,
  },
  readOnlyText: {
    fontSize: 12,
    fontFamily: theme.fonts.medium,
    fontWeight: '500',
    color: palette.secondaryText,
  },
  notice: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: radius.md,
    backgroundColor: palette.surfaceTint,
  },
  noticeText: {
    fontSize: 13,
    fontFamily: theme.fonts.regular,
    color: palette.secondaryText,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 0,
    padding: 0,
    borderRadius: radius.full,
    backgroundColor: '#E6EBF3',
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    backgroundColor: palette.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: palette.border,
  },
  iconButton: { width: 48, height: 48},
  searchInput: {
    flex: 1,
    minWidth: 0,
    minHeight: 48,
    fontSize: 16,
    fontFamily: theme.fonts.regular,
    color: palette.primaryText,
  },
  filterChip: {
    flex: 1,
    borderWidth: 0,
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderRadius: radius.full,
    backgroundColor: 'transparent',
    alignItems: 'center',
  },
  filterChipText: {
    fontSize: 12,
    fontFamily: theme.fonts.medium,
    fontWeight: '500',
    color: palette.primaryText,
  },
  filterChipTextActive: { fontFamily: theme.fonts.medium,
    color: palette.primaryText,
  },
  horseList: { gap: 10 },
  horseCard: { padding: 14, borderRadius: 20, backgroundColor: palette.surface, gap: 12 },
  horseTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  horseAvatar: {
    width: 60,
    height: 60,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.surfaceTint,
  },
  horseTitleBlock: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  horseNameRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  horseName: {
    flexShrink: 1,
    fontSize: 17,
    fontFamily: theme.fonts.medium,
    lineHeight: 23,
    fontWeight: '500',
    color: palette.primaryText,
  },
  horseMeta: {
    fontSize: 12,
    fontFamily: theme.fonts.regular,
    lineHeight: 18,
    color: palette.secondaryText,
  },
  minePill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.full, backgroundColor: '#E8F4FF' },
  minePillText: { fontFamily: theme.fonts.medium, fontSize: 11, color: palette.primary },
  statusGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingTop: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: palette.border,
  },
  statusItem: {
    flexGrow: 1,
    flexBasis: '45%',
    minWidth: 0,
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderRadius: radius.sm,
    backgroundColor: palette.surfaceTint,
  },
  statusItemDesktop: {
    flexBasis: 0,
    minWidth: 150,
  },
  statusLabel: {
    fontSize: 12,
    fontFamily: theme.fonts.regular,
    fontWeight: '400',
    color: palette.secondaryText,
    lineHeight: 16,
  },
  statusValue: {
    marginTop: 8,
    fontSize: 13,
    fontFamily: theme.fonts.regular,
    lineHeight: 18,
    color: palette.primaryText,
  },
  cardActions: {
    flexDirection: 'row',
    gap: 8,
  },
  manageButton: {
    alignSelf: 'flex-start',
    minHeight: 48,
    paddingHorizontal: 16,
    borderRadius: radius.full,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: palette.surfaceTint,
  },
  manageButtonPrimary: { borderRadius: 16,
    justifyContent: 'center',
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
  },
  secondaryButton: {
    flex: 1,
    minHeight: 48,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
    backgroundColor: palette.surfaceTint,
  },
  profileButton: {
    flex: 1,
    minHeight: 48,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.primary,
  },
  profileButtonText: {
    fontSize: 13,
    fontFamily: theme.fonts.medium,
    fontWeight: '500',
    color: palette.primary,
  },
  secondaryButtonText: {
    fontSize: 13,
    fontFamily: theme.fonts.medium,
    fontWeight: '500',
    color: palette.primaryText,
  },
  primaryButton: {
    flex: 1,
    minHeight: 48,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
  },
  primaryButtonText: {
    fontSize: 14,
    fontFamily: theme.fonts.medium,
    fontWeight: '500',
    color: palette.primaryText,
  },
  emptyCard: {
    alignItems: 'flex-start',
    paddingHorizontal: 24,
    paddingVertical: 24,
    gap: 8,
    borderRadius: 16,
  },
  emptyAction: {
    flex: 0,
    flexDirection: 'row',
    alignSelf: 'stretch',
    justifyContent: 'center',
    gap: 8,
  },
  emptyTitle: {
    fontSize: 17,
    fontFamily: theme.fonts.regular,
    fontWeight: '400',
    color: palette.primaryText,
    textAlign: 'left',
  },
  emptyText: {
    fontSize: 14,
    fontFamily: theme.fonts.regular,
    lineHeight: 20,
    color: palette.secondaryText,
    textAlign: 'left',
  },
});
