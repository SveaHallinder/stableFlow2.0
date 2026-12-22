import { Feather } from '@expo/vector-icons';
import { MobileSheet } from '@/components/MobileSheet';
import { useSoftScreen } from '@/design/softUI';
import React from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { ScrollView, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { theme } from '@/components/theme';
import { useIsDesktopWeb } from '@/hooks/useIsDesktopWeb';
import { Chip } from '@/components/Primitives';
import { useAppData } from '@/context/AppDataContext';
import { radius, space, typeScale } from '@/design/tokens';
import { roleLabels } from '@/lib/roleLabels';

const palette = theme.colors;

type StableSwitcherProps = {
  style?: StyleProp<ViewStyle>;
  inverse?: boolean;
  variant?: 'block' | 'inline' | 'caption' | 'dropdown';
  date?: string;
  multipleOnly?: boolean;
  showLocation?: boolean;
  showAccess?: boolean;
  disabled?: boolean;
};

export function StableSwitcher({
  style,
  inverse = false,
  variant = 'block',
  date,
  multipleOnly = false,
  showLocation = true,
  showAccess = false,
  disabled = false,
}: StableSwitcherProps) {
  const { styles, soft } = useSoftScreen(baseStyles);
  const [open, setOpen] = React.useState(false);
  const desktop = useIsDesktopWeb();
  const { width, fontScale } = useWindowDimensions();
  const { state, actions } = useAppData();
  const { stables, currentStableId, users, currentUserId } = state;
  const currentUser = users[currentUserId];
  const memberStableIds = currentUser?.membership?.map((entry) => entry.stableId) ?? [];
  const visibleStables = stables.filter((stable) => memberStableIds.includes(stable.id));
  const stablesToShow = visibleStables.length ? visibleStables : stables;
  if (variant === 'caption') {
    const home = !desktop && Boolean(date);
    const caption = [styles.caption, !desktop && styles.mobileCaption, !desktop && width >= 360 && styles.tabCaption];
    const onlyStable = stablesToShow.length === 1 ? stablesToShow[0] : null;
    if (!onlyStable) return date ? <Text style={caption}>{date}</Text> : null;
    const selected = onlyStable.id === currentStableId;
    return (
      <TouchableOpacity
        style={styles.captionButton}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={`Byt till ${onlyStable.name}`}
        accessibilityState={{ selected, disabled }}
        aria-pressed={selected}
        onPress={() => actions.setCurrentStable(onlyStable.id)}
      >
        <Text style={caption} numberOfLines={home && fontScale <= 1.15 ? 1 : undefined}>{date ? `${date} · ` : null}<Text>{onlyStable.name}</Text></Text>
      </TouchableOpacity>
    );
  }
  if (stablesToShow.length === 0 || (multipleOnly && stablesToShow.length === 1)) {
    return null;
  }
  const currentStable =
    stablesToShow.find((stable) => stable.id === currentStableId) ??
    stables.find((stable) => stable.id === currentStableId);
  if (variant === 'dropdown') {
    return (
      <View style={{ marginTop: 12, paddingHorizontal: 16 }}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Välj stall, ${currentStable?.name ?? 'Inget valt'}`}
          accessibilityState={{ expanded: open, disabled }} disabled={disabled} onPress={() => setOpen(true)}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 }}>
          <Text style={{ fontFamily: theme.fonts.regular, fontSize: 13, color: soft.muted }}>Stall</Text>
          <Text numberOfLines={1} style={{ flexShrink: 1, fontFamily: theme.fonts.medium, fontSize: 14, color: soft.text }}>
            {currentStable?.name ?? 'Välj stall'}
          </Text>
          <Feather name="chevron-down" size={16} color={soft.muted} />
        </TouchableOpacity>
        {open && <MobileSheet title="Välj stall" onClose={() => setOpen(false)}>
          {stablesToShow.map(stable => (
            <TouchableOpacity key={stable.id} accessibilityRole="button" accessibilityLabel={`Byt till ${stable.name}`}
              accessibilityState={{ selected: stable.id === currentStableId }} aria-pressed={stable.id === currentStableId} disabled={disabled}
              style={{ flexDirection: 'row', alignItems: 'center', minHeight: 48, gap: 12, paddingVertical: 8 }}
              onPress={() => { setOpen(false); actions.setCurrentStable(stable.id); }}>
              <Text style={{ flex: 1, color: soft.text, fontSize: 16, fontFamily: theme.fonts.regular }}>{stable.name}</Text>
              {stable.id === currentStableId && <Feather name="check" size={20} color={theme.brand.tint} />}
            </TouchableOpacity>
          ))}
        </MobileSheet>}
      </View>
    );
  }
  const membership = currentUser?.membership?.find((entry) => entry.stableId === currentStableId);
  const rolePillLabel =
    membership?.access === 'owner'
      ? 'Ägare'
      : membership?.customRole?.trim() || roleLabels[membership?.role ?? 'guest'];

  if (!desktop && !inverse && variant === 'block' && stablesToShow.length === 1) {
    const stable = stablesToShow[0];
    const active = stable.id === currentStableId;
    return (
      <TouchableOpacity
        style={[styles.single, style]}
        accessibilityRole="button"
        accessibilityLabel={`Byt till ${stable.name}`}
        accessibilityState={{ selected: active, disabled }}
        aria-pressed={active}
        disabled={disabled}
        onPress={() => actions.setCurrentStable(stable.id)}
      >
        <Text style={styles.caption}>
          {[stable.name, showLocation && stable.location, showAccess && rolePillLabel].filter(Boolean).join(' · ')}
        </Text>
      </TouchableOpacity>
    );
  }
  return (
    <View style={[styles.wrap, variant === 'inline' && styles.wrapInline, style]}>
      <View style={styles.headerRow}>
        <Text style={[styles.label, inverse && styles.inverseText]}>Stall</Text>
        <ScrollView
          horizontal
          style={styles.chipScroll}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
        >
          {stablesToShow.map((stable) => {
            const active = stable.id === currentStableId;
            return (
              <Chip
                key={stable.id}
                label={stable.name}
                active={active}
                disabled={disabled}
                onPress={() => {
                  if (!disabled) actions.setCurrentStable(stable.id);
                }}
                accessibilityLabel={`Byt till ${stable.name}`}
                style={[styles.chip, stablesToShow.length > 1 && active && (inverse ? styles.inverseAccess : styles.selected)]}
                textStyle={[styles.chipText, active && styles.chipTextActive, inverse && styles.inverseText, inverse && active && styles.inverseActive]}
              />
            );
          })}
        </ScrollView>
        {showAccess ? (
          <View style={[styles.accessPill, inverse && styles.inverseAccess]}>
            <Text style={[styles.accessPillText, inverse && styles.inverseText]}>{rolePillLabel}</Text>
          </View>
        ) : null}
      </View>
      {showLocation && currentStable?.location ? (
        <Text style={[styles.location, inverse && styles.inverseText]}>{currentStable.location}</Text>
      ) : null}
    </View>
  );
}

const baseStyles = StyleSheet.create({
  single: { minHeight: 44, paddingHorizontal: '5%', justifyContent: 'center' },
  // The title and subtitle share one 44 pt hit area, without a second toolbar.
  captionButton: { marginTop: -26, paddingTop: 26, minHeight: 44, alignSelf: 'flex-start', maxWidth: '100%' },
  caption: { fontFamily: theme.fonts.regular, fontSize: 13, lineHeight: 18, color: '#526175' },
  tabCaption: { fontSize: 12.5, lineHeight: 17 },
  mobileCaption: { fontSize: 12, lineHeight: 16 },
  inverseText: { color: palette.inverseText },
  inverseActive: { color: palette.inverseText, fontFamily: theme.fonts.medium },
  inverseAccess: { backgroundColor: 'rgba(255,255,255,0.12)', borderWidth: 0 },
  selected: { backgroundColor: palette.surface },
  wrap: {
    paddingHorizontal: space.screenMargin,
    paddingTop: 0,
    paddingBottom: 0,
    gap: space.micro,
  },
  wrapInline: {
    paddingHorizontal: 0,
    paddingTop: 0,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.tight,
  },
  label: {
    fontFamily: theme.fonts.regular,
    fontSize: typeScale.xs,
    fontWeight: '400',
    color: palette.secondaryText,
  },
  chipRow: {
    flexDirection: 'row',
    gap: space.tight,
    paddingRight: space.tight,
  },
  chipScroll: {
    flex: 1,
    minWidth: 0,
  },
  chip: {
    backgroundColor: 'transparent',
    borderWidth: 0,
    paddingHorizontal: 8,
    paddingVertical: 4,
    minHeight: 48,
  },
  chipText: {
    fontFamily: theme.fonts.regular,
    fontSize: typeScale.xs,
    fontWeight: '400',
    color: palette.primaryText,
  },
  chipTextActive: {
    color: palette.primaryText,
    fontFamily: theme.fonts.medium,
  },
  location: {
    fontFamily: theme.fonts.regular,
    fontSize: typeScale.xs,
    color: palette.secondaryText,
  },
  accessPill: {
    paddingHorizontal: 8,
    paddingVertical: space.micro,
    borderRadius: radius.full,
    backgroundColor: 'rgba(255,255,255,0.78)',
    borderWidth: 0,
    borderColor: palette.border,
  },
  accessPillText: {
    fontFamily: theme.fonts.regular,
    fontSize: 12,
    fontWeight: '400',
    color: palette.secondaryText,
  },
});
