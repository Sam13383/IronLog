import { memo, useCallback } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Divider } from '@/components/ui';
import { MUSCLES, type MuscleSlug } from '@/domain/muscles';
import {
  LEVEL_COLORS,
  type ColorMode,
  type MuscleStatusSnapshot,
} from '@/domain/muscleStatus';
import {
  fontSizes,
  fontWeights,
  minTouchTarget,
  radius,
  spacing,
  useTheme,
} from '@/theme';

export interface MuscleListFallbackProps {
  /** Current state of all 16 muscles. */
  status: MuscleStatusSnapshot;
  /** Wording only; the levels already match the mode the snapshot was built for. */
  mode?: ColorMode;
  /** Invoked with the pressed muscle. */
  onMusclePress?: (slug: MuscleSlug) => void;
  /** How many rows to render, top-down in `MUSCLES` order. Default: all 16. */
  maxRows?: number;
}

/** Highest level, i.e. `LEVEL_COLORS.length - 1`; used in spoken labels. */
const TOP_LEVEL = LEVEL_COLORS.length - 1;

/** Diameter of the leading colour dot in points. */
const DOT_SIZE = 10;

/**
 * What the level numbers mean, per mode.
 *
 * The dot colours and the levels themselves already encode the mode (the
 * snapshot was built for one mode), so the only thing `mode` can usefully add
 * here is this spoken explanation of the scale — without it "level 3 of 5" is a
 * number with no meaning to a screen-reader user.
 */
const MODE_HINT: Record<ColorMode, string> = {
  volume: 'Higher levels mean more weekly volume.',
  recency: 'Higher levels mean trained more recently.',
};

/**
 * Relative recency phrase for a `daysSince` value.
 *
 * `undefined` means "never trained in the supplied history" — the strongest
 * possible neglect, so it reads as `Never`. Day 0 is `Today` (and day 1 is
 * `Yesterday`) because a relative count reads better than "0 days ago".
 */
export function recencyLabel(daysSince: number | undefined): string {
  if (daysSince === undefined || !Number.isFinite(daysSince)) return 'Never';
  if (daysSince <= 0) return 'Today';
  if (daysSince === 1) return 'Yesterday';
  return `${Math.round(daysSince)} days ago`;
}

/** Spoken form of the same phrase, phrased for a sentence. */
function spokenRecency(daysSince: number | undefined): string {
  if (daysSince === undefined || !Number.isFinite(daysSince)) return 'never trained';
  if (daysSince <= 0) return 'last trained today';
  if (daysSince === 1) return 'last trained yesterday';
  return `last trained ${Math.round(daysSince)} days ago`;
}

/**
 * The accessible, colour-blind-safe counterpart of {@link BodyMap}: a plain
 * list of all 16 muscles with a colour dot, the muscle name and how long ago it
 * was trained.
 *
 * Rows follow `MUSCLES` order (core, upper body, lower body) rather than being
 * sorted by level, so the order is stable between renders and matches every
 * other muscle list in the app.
 */
function MuscleListFallbackComponent({
  status,
  mode = 'volume',
  onMusclePress,
  maxRows = MUSCLES.length,
}: MuscleListFallbackProps) {
  const theme = useTheme();
  const { colors } = theme;

  const rowCount = Math.max(0, Math.min(maxRows, MUSCLES.length));
  const rows = MUSCLES.slice(0, rowCount);

  const handlePress = useCallback(
    (slug: MuscleSlug) => {
      onMusclePress?.(slug);
    },
    [onMusclePress],
  );

  // The levels and dot colours already reflect the snapshot's own mode; what
  // `mode` adds here is the meaning of the number, spoken once per row so
  // "level 3 of 5" is not a bare figure to a screen-reader user.
  const hint = MODE_HINT[mode];

  return (
    <View style={styles.container}>
      {rows.map((muscle, index) => {
        // A snapshot rehydrated from storage can be missing a slug; level 0 and
        // "Never" are the honest defaults for "no data".
        const activity = status.bySlug[muscle.slug];
        const level = activity?.level ?? 0;
        const daysSince = activity?.daysSince;
        const recency = recencyLabel(daysSince);
        const label = `${muscle.label}, level ${level} of ${TOP_LEVEL}, ${spokenRecency(daysSince)}`;

        const body = (
          <View style={styles.row}>
            <View
              accessible={false}
              style={[styles.dot, { backgroundColor: LEVEL_COLORS[level] }]}
            />
            <Text
              numberOfLines={1}
              style={[styles.name, { color: colors.text }]}
            >
              {muscle.label}
            </Text>
            <Text
              numberOfLines={1}
              style={[
                styles.recency,
                {
                  color: daysSince === 0 ? colors.accent : colors.textMuted,
                  fontWeight: daysSince === 0 ? fontWeights.semibold : fontWeights.regular,
                },
              ]}
            >
              {recency}
            </Text>
          </View>
        );

        return (
          <View key={muscle.slug}>
            {index > 0 ? <Divider inset={spacing.lg} /> : null}
            {onMusclePress ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={label}
                accessibilityHint={hint}
                onPress={() => handlePress(muscle.slug)}
                style={({ pressed }) => [
                  styles.pressable,
                  { backgroundColor: pressed ? colors.surfaceElevated : 'transparent' },
                ]}
              >
                {body}
              </Pressable>
            ) : (
              <View
                accessible
                accessibilityLabel={label}
                accessibilityHint={hint}
                style={styles.pressable}
              >
                {body}
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignSelf: 'stretch',
  },
  pressable: {
    minHeight: minTouchTarget,
    justifyContent: 'center',
    borderRadius: radius.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: minTouchTarget,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  dot: {
    width: DOT_SIZE,
    height: DOT_SIZE,
    borderRadius: radius.pill,
    marginRight: spacing.md,
  },
  name: {
    flex: 1,
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.medium,
  },
  recency: {
    marginLeft: spacing.md,
    fontSize: fontSizes.footnote,
    fontWeight: fontWeights.regular,
  },
});

export const MuscleListFallback = memo(MuscleListFallbackComponent);
