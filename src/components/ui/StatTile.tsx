import { memo, type ReactNode } from 'react';
import {
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import {
  fontFamily,
  fontSizes,
  fontWeights,
  radius,
  spacing,
  tabularNums,
  useTheme,
} from '@/theme';

export interface StatTileProps {
  label: string;
  /** Pre-formatted value, e.g. "12,480" or "84". */
  value: string;
  unit?: string;
  /** Pre-formatted delta, e.g. "+4.2%". */
  delta?: string;
  /** Colours the delta green when true, red when false. Default `true`. */
  deltaPositive?: boolean;
  icon?: ReactNode;
  style?: StyleProp<ViewStyle>;
}

/** Compact metric tile: tiny label, big tabular number, optional delta. */
function StatTileComponent({
  label,
  value,
  unit,
  delta,
  deltaPositive = true,
  icon,
  style,
}: StatTileProps) {
  const theme = useTheme();
  const { colors } = theme;

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: colors.surface, borderColor: colors.border },
        style,
      ]}
    >
      <View style={styles.headerRow}>
        <Text
          numberOfLines={1}
          style={[styles.label, { color: colors.textMuted }]}
        >
          {label}
        </Text>
        {icon ? <View style={styles.icon}>{icon}</View> : null}
      </View>
      <View style={styles.valueRow}>
        <Text style={[styles.value, { color: colors.text }]}>{value}</Text>
        {unit ? (
          <Text style={[styles.unit, { color: colors.textSecondary }]}>
            {unit}
          </Text>
        ) : null}
      </View>
      {delta ? (
        <Text
          style={[
            styles.delta,
            { color: deltaPositive ? colors.success : colors.danger },
          ]}
        >
          {delta}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: spacing.lg,
    flex: 1,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  label: {
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.medium,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    flexShrink: 1,
  },
  icon: {
    marginLeft: spacing.sm,
  },
  valueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginTop: spacing.sm,
  },
  value: {
    fontSize: fontSizes.title2,
    fontWeight: fontWeights.semibold,
    fontFamily: fontFamily.mono,
    ...tabularNums,
  },
  unit: {
    fontSize: fontSizes.footnote,
    fontWeight: fontWeights.medium,
    marginLeft: spacing.xs,
  },
  delta: {
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.semibold,
    marginTop: spacing.xs,
    ...tabularNums,
  },
});

export const StatTile = memo(StatTileComponent);
