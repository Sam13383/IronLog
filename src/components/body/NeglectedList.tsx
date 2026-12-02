import { memo, useCallback } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Card, Divider } from '@/components/ui';
import { MUSCLES, type MuscleSlug } from '@/domain/muscles';
import type { MuscleStatusSnapshot } from '@/domain/muscleStatus';
import {
  fontSizes,
  fontWeights,
  lineHeights,
  minTouchTarget,
  radius,
  spacing,
  useTheme,
} from '@/theme';

export interface NeglectedListProps {
  /** The snapshot whose `neglected` slice is rendered (0–3 entries). */
  status: MuscleStatusSnapshot;
  /** Invoked with the pressed muscle. */
  onMusclePress?: (slug: MuscleSlug) => void;
}

/** Diameter of the leading warning dot in points. */
const DOT_SIZE = 8;

/**
 * Opacity of that dot. The row is informational, not an alert, so the warning
 * colour is deliberately held back from full strength.
 */
const DOT_OPACITY = 0.8;

/** Slug → display label, resolved once instead of per render. */
const LABEL_BY_SLUG: ReadonlyMap<MuscleSlug, string> = new Map(
  MUSCLES.map((muscle) => [muscle.slug, muscle.label]),
);

/**
 * Phrase for the `neglected` list, where `undefined` means "no qualifying set
 * in the entire history" and therefore reads as `Never trained`.
 */
export function neglectedRecencyLabel(daysSince: number | undefined): string {
  if (daysSince === undefined || !Number.isFinite(daysSince)) return 'Never trained';
  if (daysSince <= 0) return 'Trained today';
  if (daysSince === 1) return 'Yesterday';
  return `${Math.round(daysSince)} days ago`;
}

/** Spoken form of the same phrase, phrased for a sentence. */
function spokenNeglectedRecency(daysSince: number | undefined): string {
  if (daysSince === undefined || !Number.isFinite(daysSince)) return 'never trained';
  if (daysSince <= 0) return 'trained today';
  if (daysSince === 1) return 'trained yesterday';
  return `trained ${Math.round(daysSince)} days ago`;
}

/**
 * "What have you been skipping": the up-to-three least recently trained muscle
 * groups, as compact rows on a card.
 *
 * The header above this card is the parent's job — this component renders only
 * the rows (or the one-line positive empty state), so it can be dropped under
 * any `SectionHeader` without doubling up a title.
 */
function NeglectedListComponent({ status, onMusclePress }: NeglectedListProps) {
  const theme = useTheme();
  const { colors } = theme;

  const handlePress = useCallback(
    (slug: MuscleSlug) => {
      onMusclePress?.(slug);
    },
    [onMusclePress],
  );

  if (status.neglected.length === 0) {
    return (
      <Card>
        <Text style={[styles.emptyLine, { color: colors.textSecondary }]}>
          Every muscle group hit in the last week.
        </Text>
      </Card>
    );
  }

  return (
    <Card padded={false}>
      {status.neglected.map((entry, index) => {
        const label = LABEL_BY_SLUG.get(entry.slug) ?? entry.slug;
        const recency = neglectedRecencyLabel(entry.daysSince);
        const accessibilityLabel = `${label}, ${spokenNeglectedRecency(entry.daysSince)}`;

        const body = (
          <View style={styles.row}>
            <View
              accessible={false}
              style={[
                styles.dot,
                { backgroundColor: colors.warning, opacity: DOT_OPACITY },
              ]}
            />
            <Text numberOfLines={1} style={[styles.name, { color: colors.text }]}>
              {label}
            </Text>
            <Text
              numberOfLines={1}
              style={[styles.recency, { color: colors.textMuted }]}
            >
              {recency}
            </Text>
          </View>
        );

        return (
          <View key={entry.slug}>
            {index > 0 ? <Divider inset={spacing.lg} /> : null}
            {onMusclePress ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={accessibilityLabel}
                onPress={() => handlePress(entry.slug)}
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
                accessibilityLabel={accessibilityLabel}
                style={styles.pressable}
              >
                {body}
              </View>
            )}
          </View>
        );
      })}
    </Card>
  );
}

const styles = StyleSheet.create({
  pressable: {
    minHeight: minTouchTarget,
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: minTouchTarget,
    paddingVertical: spacing.sm,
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
  emptyLine: {
    fontSize: fontSizes.subhead,
    lineHeight: lineHeights.normal,
    fontWeight: fontWeights.regular,
  },
});

export const NeglectedList = memo(NeglectedListComponent);
