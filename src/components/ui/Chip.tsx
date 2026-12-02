import { memo } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import {
  fontSizes,
  fontWeights,
  minTouchTarget,
  radius,
  spacing,
  useTheme,
} from '@/theme';

export interface ChipProps {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  /** Optional trailing count badge, e.g. number of matching exercises. */
  count?: number;
  style?: StyleProp<ViewStyle>;
}

/** Pill-shaped filter chip. Selected state uses the lime accent tint. */
function ChipComponent({ label, selected = false, onPress, count, style }: ChipProps) {
  const theme = useTheme();
  const { colors } = theme;

  const textColor = selected ? colors.accent : colors.textSecondary;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={count === undefined ? label : `${label}, ${count}`}
      accessibilityState={{ selected, disabled: !onPress }}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        {
          backgroundColor: selected ? colors.accentMuted : colors.surfaceElevated,
          borderColor: selected ? colors.accent : colors.border,
        },
        pressed && styles.pressed,
        style,
      ]}
    >
      <Text style={[styles.label, { color: textColor }]}>{label}</Text>
      {count !== undefined ? (
        <Text
          style={[
            styles.count,
            {
              color: selected ? colors.accent : colors.textMuted,
              backgroundColor: selected ? 'transparent' : colors.surfaceSunken,
            },
          ]}
        >
          {count}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: minTouchTarget,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  label: {
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.medium,
  },
  count: {
    marginLeft: spacing.sm,
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.semibold,
    overflow: 'hidden',
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 1,
  },
  pressed: {
    opacity: 0.75,
  },
});

export const Chip = memo(ChipComponent);
