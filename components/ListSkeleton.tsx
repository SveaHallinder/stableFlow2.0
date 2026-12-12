import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { color, radius, space } from '@/design/tokens';

type ListSkeletonProps = {
  rows?: number;
  style?: StyleProp<ViewStyle>;
};

/** Lightweight loading placeholders for primary tab lists. */
export function ListSkeleton({ rows = 4, style }: ListSkeletonProps) {
  return (
    <View accessibilityLabel="Laddar" style={[styles.list, style]}>
      {Array.from({ length: rows }, (_, index) => (
        <View key={index} style={styles.row}>
          <View style={styles.avatar} />
          <View style={styles.body}>
            <View style={[styles.line, styles.title]} />
            <View style={[styles.line, styles.subtitle]} />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: space.default,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.default,
    minHeight: space.touchTarget + space.tight,
    paddingVertical: space.tight,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: radius.full,
    backgroundColor: color.cardGlass,
  },
  body: {
    flex: 1,
    gap: space.tight,
  },
  line: {
    height: 12,
    borderRadius: radius.xs,
    backgroundColor: color.cardGlass,
  },
  title: {
    width: '55%',
    height: 14,
  },
  subtitle: {
    width: '78%',
  },
});
