import React from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { theme } from '@/components/theme';
import { Chip } from '@/components/Primitives';
import { useAppData } from '@/context/AppDataContext';
import { radius, space, typeScale } from '@/design/tokens';
import { roleLabels } from '@/lib/roleLabels';

const palette = theme.colors;

type StableSwitcherProps = {
  style?: StyleProp<ViewStyle>;
  variant?: 'block' | 'inline';
  showLocation?: boolean;
  showAccess?: boolean;
  disabled?: boolean;
};

export function StableSwitcher({
  style,
  variant = 'block',
  showLocation = true,
  showAccess = false,
  disabled = false,
}: StableSwitcherProps) {
  const { state, actions } = useAppData();
  const { stables, currentStableId, users, currentUserId } = state;
  const currentUser = users[currentUserId];
  const memberStableIds = currentUser?.membership?.map((entry) => entry.stableId) ?? [];
  const visibleStables = stables.filter((stable) => memberStableIds.includes(stable.id));
  const stablesToShow = visibleStables.length ? visibleStables : stables;
  if (stablesToShow.length === 0) {
    return null;
  }
  const currentStable =
    stablesToShow.find((stable) => stable.id === currentStableId) ??
    stables.find((stable) => stable.id === currentStableId);
  const membership = currentUser?.membership?.find((entry) => entry.stableId === currentStableId);
  const rolePillLabel =
    membership?.access === 'owner'
      ? 'Ägare'
      : membership?.customRole?.trim() || roleLabels[membership?.role ?? 'guest'];

  return (
    <View style={[styles.wrap, variant === 'inline' && styles.wrapInline, style]}>
      <View style={styles.headerRow}>
        <Text style={styles.label}>Stall</Text>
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
                style={[styles.chip, active && styles.chipActive]}
                textStyle={active ? [styles.chipText, styles.chipTextActive] : styles.chipText}
              />
            );
          })}
        </ScrollView>
        {showAccess ? (
          <View style={styles.accessPill}>
            <Text style={styles.accessPillText}>{rolePillLabel}</Text>
          </View>
        ) : null}
      </View>
      {showLocation && currentStable?.location ? (
        <Text style={styles.location}>{currentStable.location}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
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
    paddingHorizontal: space.tight,
    minHeight: 36,
  },
  chipActive: {
    backgroundColor: palette.primaryText,
  },
  chipText: {
    fontFamily: theme.fonts.regular,
    fontSize: typeScale.xs,
    fontWeight: '400',
    color: palette.primaryText,
  },
  chipTextActive: {
    color: '#FFFFFF',
    fontFamily: theme.fonts.semibold,
  },
  location: {
    fontFamily: theme.fonts.regular,
    fontSize: typeScale.xs,
    color: palette.secondaryText,
  },
  accessPill: {
    paddingHorizontal: space.tight,
    paddingVertical: space.micro,
    borderRadius: radius.full,
    backgroundColor: palette.surfaceTint,
    borderWidth: 0,
  },
  accessPillText: {
    fontFamily: theme.fonts.regular,
    fontSize: typeScale.xs,
    fontWeight: '400',
    color: palette.secondaryText,
  },
});
