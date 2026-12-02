/**
 * "Needs attention": the short list of muscles with an `action` flag.
 *
 * This card is the answer to one question — what should I change this week —
 * and it is deliberately capped at three rows. Sixteen muscles is a table; three
 * is a plan. The rows arrive already filtered and ordered by the caller (the
 * balance report orders them by severity and signal strength), so this
 * component only re-filters defensively and never re-ranks: a caller that has
 * already decided the order is not second-guessed here.
 *
 * The empty state is a real state, not a degenerate one. A user with nothing to
 * fix should be told so plainly rather than shown an empty box, and the copy
 * says what "fine" means ("trained and progressing") so the absence of a row
 * is information rather than silence.
 *
 * The section title lives with the parent screen: the same header style leads
 * every section on this screen, and a card that owned its own title could not
 * be reused under a different one.
 */

import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { BalanceRow } from '@/components/balance/BalanceRow';
import { SparkleIcon } from '@/components/icons';
import { Card, Divider } from '@/components/ui';
import type { MuscleBalanceRow } from '@/domain/muscleBalance';
import type { MuscleSlug } from '@/domain/muscles';
import type { LengthUnit } from '@/lib/units';
import {
  fontSizes,
  fontWeights,
  layout,
  lineHeights,
  spacing,
  useTheme,
} from '@/theme';

export interface FocusCardProps {
  /** Rows to consider, already filtered and ordered by the caller. */
  rows: MuscleBalanceRow[];
  /** Display unit for centimetres. Storage stays metric. */
  unit: LengthUnit;
  /** Makes each row a button that opens the muscle. */
  onPress?: (slug: MuscleSlug) => void;
}

/** How many rows the card will show, even if the caller supplies more. */
const MAX_ROWS = 3;

/** Sparkle size in points. */
const ICON_SIZE = 18;

/** The positive empty state. No emoji, no exclamation mark, no cheerleading. */
const EMPTY_MESSAGE = 'Nothing needs attention. Every group is trained and progressing.';

/** True when the row carries at least one flag the user has to act on. */
function needsAction(row: MuscleBalanceRow): boolean {
  return row.flags.some((flag) => flag.severity === 'action');
}

/** Three action rows, in the caller's order, or a positive empty state. */
function FocusCardComponent({ rows, unit, onPress }: FocusCardProps) {
  const theme = useTheme();
  const { colors } = theme;

  const actionable = rows.filter(needsAction).slice(0, MAX_ROWS);

  if (actionable.length === 0) {
    return (
      <Card>
        <View
          accessible
          accessibilityRole="text"
          style={styles.emptyRow}
        >
          <SparkleIcon size={ICON_SIZE} color={colors.accent} />
          <Text style={[styles.emptyText, { color: colors.textMuted }]}>
            {EMPTY_MESSAGE}
          </Text>
        </View>
      </Card>
    );
  }

  return (
    <Card padded={false}>
      {actionable.map((row, index) => (
        <View key={row.slug}>
          {/* Inset so the rule starts at the muscle name, matching every other
              inset divider in the app. */}
          {index > 0 ? <Divider inset={layout.cardPadding} /> : null}
          <BalanceRow row={row} unit={unit} onPress={onPress} />
        </View>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  emptyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  emptyText: {
    flex: 1,
    fontSize: fontSizes.subhead,
    lineHeight: lineHeights.normal,
    fontWeight: fontWeights.regular,
  },
});

export const FocusCard = memo(FocusCardComponent);
