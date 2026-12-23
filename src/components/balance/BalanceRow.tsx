/**
 * One muscle's line in the balance table: the row that answers
 * "which muscle is behind?"
 *
 * Four independent signals arrive per muscle (`muscleBalance.ts`): a strength
 * tier, a volume average, a within-user development trend and an optional tape
 * measurement. This row shows all of them side by side and refuses to merge
 * them into one score — the name, the signal line and the tier pill are three
 * *different* answers, not one number that hides which input produced it.
 *
 * Degradation is per-signal. A muscle with no standard still shows its volume;
 * a muscle with a size trend and no strength trend shows the size trend; a
 * muscle nobody has logged reads "No data yet" rather than a row of zeros,
 * because zero volume and unmeasured volume are not the same claim (§2.2).
 *
 * Flags are shown as text chips for `action` severity only. An `action` flag is
 * the subset the user is supposed to do something about; `watch` and `info`
 * would triple the height of the row to say "keep an eye on this", which is not
 * what a list of what needs attention is for. The chips always carry their
 * words — `dangerMuted` is a tint, never the message.
 *
 * Accessibility: the whole row is ONE element. A row that handed the reader a
 * name, three separate figures, a pill and two chips as five stops would be
 * unusable in a list of sixteen, so `describeBalanceRow` composes the single
 * sentence ("Quadriceps, Advanced, 16.0 sets per week, up 11 percent, 38.0 cm,
 * on track") that the row speaks. It is exported so that sentence can be
 * asserted directly, without a renderer.
 */

import { memo, type ReactNode } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { StrengthTierBadge } from '@/components/balance/StrengthTierBadge';
import { ArrowDownIcon, ArrowUpIcon, ChevronRightIcon } from '@/components/icons';
import type {
  BalanceFlag,
  BalanceFlagKey,
  MuscleBalanceRow,
  MuscleBalanceStatus,
} from '@/domain/muscleBalance';
import type { MuscleSlug } from '@/domain/muscles';
import { TIER_LABELS } from '@/domain/strengthStandards';
import { formatLengthWithUnit, type LengthUnit } from '@/lib/units';
import {
  fontSizes,
  fontWeights,
  layout,
  lineHeights,
  radius,
  spacing,
  useTheme,
  type ThemeColors,
} from '@/theme';

export interface BalanceRowProps {
  /** The row as the aggregator built it; never re-derived here. */
  row: MuscleBalanceRow;
  /** Display unit for centimetres. Storage stays metric. */
  unit: LengthUnit;
  /** Makes the row a button that opens the muscle. Omit for a static row. */
  onPress?: (slug: MuscleSlug) => void;
}

/** Minimum row height in points. */
const ROW_MIN_HEIGHT = 56;

/** How many action-flag chips fit before the row collapses them into "+N". */
const MAX_FLAG_CHIPS = 2;

/** Arrow glyph size in points. */
const ARROW_SIZE = 12;

/** Chevron size in points. */
const CHEVRON_SIZE = 14;

/** Status dot diameter in points. */
const DOT_SIZE = 8;

/** The middle-dot separator between signal figures. */
const SEPARATOR = '·';

/** Shown when a muscle has no volume, no trend and no size to report. */
const NO_SIGNALS_LABEL = 'No data yet';

/** Words for each flag, used by both the chips and the spoken sentence. */
const FLAG_LABELS: Record<BalanceFlagKey, string> = {
  'under-trained': 'Under-trained',
  'weak-and-low-volume': 'Weak for its volume',
  'strength-lag': 'Strength lag',
  'low-volume': 'Low volume',
  'high-volume': 'High volume',
  'side-imbalance': 'Side imbalance',
  regressing: 'Regressing',
  strong: 'Strong',
  'fast-development': 'Fast progress',
  'no-standard': 'No strength standard',
  'insufficient-data': 'Not enough data',
};

/** Spoken verdict for each status. Never receives a colour-only treatment. */
const STATUS_PHRASES: Record<MuscleBalanceStatus, string> = {
  lagging: 'lagging',
  strong: 'strong',
  'on-track': 'on track',
  'no-data': 'no data',
};

/** One decimal, e.g. 16 → "16.0". Non-finite input collapses to zero. */
function oneDecimal(value: number): string {
  return (Number.isFinite(value) ? value : 0).toFixed(1);
}

/** Up to one decimal without a trailing ".0": 11 → "11", 6.5 → "6.5". */
function trimDecimal(value: number): string {
  const magnitude = Number.isFinite(value) ? Math.abs(value) : 0;
  const rounded = Math.round(magnitude * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

/** A development trend reduced to what the row draws. */
interface DevelopmentSignal {
  /** Visible text, e.g. "+11 %" or "-0.5 cm". */
  text: string;
  /** Which way the arrow points, or `flat` for a change too small to draw. */
  direction: 'up' | 'down' | 'flat';
}

/** Change below this magnitude is rounding noise, not a direction. */
const NOISE_FLOOR = 0.05;

/**
 * The visual form of a development trend.
 *
 * The unit follows `basis`, never a guess: a `strength` trend is a percentage
 * of estimated 1RM, a `girth` trend is a centimetre delta. Printing a size
 * change as a percentage would be a lie about what was measured.
 */
function developmentSignal(
  development: NonNullable<MuscleBalanceRow['development']>,
  unit: LengthUnit,
): DevelopmentSignal {
  const magnitude = Number.isFinite(development.changePct)
    ? Math.abs(development.changePct)
    : 0;
  if (magnitude < NOISE_FLOOR) return { text: 'no change', direction: 'flat' };

  const amount =
    development.basis === 'girth'
      ? formatLengthWithUnit(magnitude, unit)
      : `${trimDecimal(magnitude)} %`;
  return {
    text: `${development.changePct > 0 ? '+' : '-'}${amount}`,
    direction: development.changePct > 0 ? 'up' : 'down',
  };
}

/** Spoken form of the same trend, e.g. "up 11 percent". */
function spokenDevelopment(
  development: NonNullable<MuscleBalanceRow['development']>,
  unit: LengthUnit,
): string {
  const magnitude = Number.isFinite(development.changePct)
    ? Math.abs(development.changePct)
    : 0;
  if (magnitude < NOISE_FLOOR) {
    return development.basis === 'girth' ? 'no size change' : 'no change';
  }
  const direction = development.changePct > 0 ? 'up' : 'down';
  const amount =
    development.basis === 'girth'
      ? formatLengthWithUnit(magnitude, unit)
      : `${trimDecimal(magnitude)} percent`;
  return `${direction} ${amount}`;
}

/** Flag keys of one severity, in the order the domain produced them. */
function flagKeysOf(
  flags: readonly BalanceFlag[],
  severity: BalanceFlag['severity'],
): BalanceFlagKey[] {
  return flags.filter((flag) => flag.severity === severity).map((flag) => flag.key);
}

/** Chip text: the flag's words, plus its detail when the domain supplied one. */
function flagChipText(flag: BalanceFlag): string {
  const label = FLAG_LABELS[flag.key];
  return flag.detail === undefined ? label : `${label} ${SEPARATOR} ${flag.detail}`;
}

/**
 * The single sentence a row speaks, e.g.
 * `"Quadriceps, Advanced, 16.0 sets per week, up 11 percent, 38.0 cm, on track"`.
 *
 * Order matches the visual row: name, strength, volume, development, size,
 * verdict. Absent signals are skipped rather than spoken as "unknown" — except
 * volume, which is always stated ("no sets logged") because "this muscle got no
 * work in four weeks" is a finding, not a missing field.
 *
 * `action` flags are appended as their own sentences, so the reader hears why a
 * row is lagging: `"... , lagging. Under-trained. Regressing."` `watch` and
 * `info` flags are deliberately not spoken here — the row does not show them
 * either, and the balance screen's flag section owns that detail.
 */
export function describeBalanceRow(row: MuscleBalanceRow, unit: LengthUnit): string {
  const parts: string[] = [row.name];

  const tier = row.strength?.tier;
  parts.push(tier === undefined ? 'No standard' : TIER_LABELS[tier]);

  parts.push(
    row.volume.avgWeeklySets > 0
      ? `${oneDecimal(row.volume.avgWeeklySets)} sets per week`
      : 'no sets logged',
  );

  if (row.development !== undefined) {
    parts.push(spokenDevelopment(row.development, unit));
  }
  if (row.girth !== undefined) {
    parts.push(formatLengthWithUnit(row.girth.lastCm, unit));
  }

  parts.push(STATUS_PHRASES[row.status]);

  const sentences = parts.join(', ');
  const actions = flagKeysOf(row.flags, 'action').map((key) => FLAG_LABELS[key]);
  return actions.length === 0 ? sentences : `${sentences}. ${actions.join('. ')}.`;
}

/** Background tint for a status. Only the two verdicts that matter are tinted. */
function rowTint(status: MuscleBalanceStatus, colors: ThemeColors): string {
  switch (status) {
    case 'lagging':
      return colors.dangerMuted;
    case 'strong':
      return colors.accentMuted;
    case 'on-track':
    case 'no-data':
      return 'transparent';
  }
}

/** Dot colour for a status. Never the only signal — the label spells it out. */
function statusDotColor(status: MuscleBalanceStatus, colors: ThemeColors): string {
  switch (status) {
    case 'lagging':
      return colors.danger;
    case 'strong':
      return colors.accent;
    case 'on-track':
      return colors.success;
    case 'no-data':
      return colors.textMuted;
  }
}

/**
 * One muscle row.
 *
 * The row is a `Pressable` only when `onPress` is given; the chevron follows the
 * same rule, because a chevron on a row that goes nowhere promises a screen the
 * user cannot reach (the same rule `ListRow` follows).
 */
function BalanceRowComponent({ row, unit, onPress }: BalanceRowProps) {
  const theme = useTheme();
  const { colors } = theme;

  const actionFlags = row.flags.filter((flag) => flag.severity === 'action');
  const visibleFlags = actionFlags.slice(0, MAX_FLAG_CHIPS);
  const hiddenFlagCount = actionFlags.length - visibleFlags.length;
  const development =
    row.development === undefined ? undefined : developmentSignal(row.development, unit);

  const accessibilityLabel = describeBalanceRow(row, unit);

  const volumeText =
    row.volume.avgWeeklySets > 0
      ? `${oneDecimal(row.volume.avgWeeklySets)} sets/wk (4-wk avg)`
      : undefined;
  const sizeText =
    row.girth === undefined ? undefined : formatLengthWithUnit(row.girth.lastCm, unit);

  const developmentColor =
    development === undefined || development.direction === 'flat'
      ? colors.textMuted
      : development.direction === 'up'
        ? colors.success
        : colors.danger;

  /** Volume, then development, then size — each only when it exists. */
  const signalItems: { key: string; node: ReactNode }[] = [];
  if (volumeText !== undefined) {
    signalItems.push({
      key: 'volume',
      node: (
        <Text style={[styles.signalText, { color: colors.textSecondary }]}>
          {volumeText}
        </Text>
      ),
    });
  }
  if (development !== undefined) {
    signalItems.push({
      key: 'development',
      node: (
        <View style={styles.development}>
          {development.direction === 'up' ? (
            <ArrowUpIcon size={ARROW_SIZE} color={developmentColor} />
          ) : development.direction === 'down' ? (
            <ArrowDownIcon size={ARROW_SIZE} color={developmentColor} />
          ) : null}
          <Text
            style={[
              styles.signalText,
              development.direction === 'flat' ? undefined : styles.signalTextStrong,
              { color: developmentColor },
            ]}
          >
            {development.text}
          </Text>
        </View>
      ),
    });
  }
  if (sizeText !== undefined) {
    signalItems.push({
      key: 'size',
      node: (
        <Text style={[styles.signalText, { color: colors.textMuted }]}>
          {sizeText}
        </Text>
      ),
    });
  }

  const content = (
    <View style={styles.content}>
      <View style={styles.textColumn}>
        <Text numberOfLines={1} style={[styles.name, { color: colors.text }]}>
          {row.name}
        </Text>

        {signalItems.length === 0 ? (
          <Text
            numberOfLines={1}
            style={[styles.signalText, styles.signalRow, { color: colors.textMuted }]}
          >
            {NO_SIGNALS_LABEL}
          </Text>
        ) : (
          <View style={[styles.signalRow, styles.signalLine]}>
            {signalItems.map((item, index) => (
              <View key={item.key} style={styles.signalItem}>
                {index > 0 ? (
                  <Text style={[styles.separator, { color: colors.textMuted }]}>
                    {SEPARATOR}
                  </Text>
                ) : null}
                {item.node}
              </View>
            ))}
          </View>
        )}

        {visibleFlags.length === 0 ? null : (
          <View style={styles.flagRow}>
            {visibleFlags.map((flag) => (
              <View
                key={flag.key}
                style={[styles.flagChip, { backgroundColor: colors.dangerMuted }]}
              >
                <Text
                  numberOfLines={1}
                  style={[styles.flagText, { color: colors.danger }]}
                >
                  {flagChipText(flag)}
                </Text>
              </View>
            ))}
            {hiddenFlagCount > 0 ? (
              <Text style={[styles.flagOverflow, { color: colors.textMuted }]}>
                {`+${hiddenFlagCount}`}
              </Text>
            ) : null}
          </View>
        )}
      </View>

      {row.strength === undefined ? null : (
        <View style={styles.badge}>
          <StrengthTierBadge tier={row.strength.tier} />
        </View>
      )}

      <View style={styles.trailing}>
        <View
          style={[
            styles.dot,
            { backgroundColor: statusDotColor(row.status, colors) },
          ]}
        />
        {onPress === undefined ? null : (
          <ChevronRightIcon size={CHEVRON_SIZE} color={colors.textMuted} />
        )}
      </View>
    </View>
  );

  const baseStyle: StyleProp<ViewStyle> = [
    styles.base,
    { backgroundColor: rowTint(row.status, colors) },
  ];

  if (onPress === undefined) {
    return (
      <View
        accessible
        accessibilityRole="text"
        accessibilityLabel={accessibilityLabel}
        style={baseStyle}
      >
        {content}
      </View>
    );
  }

  return (
    <Pressable
      accessible
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint="Opens this muscle"
      onPress={() => onPress(row.slug)}
      style={({ pressed }) => [
        baseStyle,
        pressed && { backgroundColor: colors.surfaceElevated },
      ]}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    justifyContent: 'center',
    minHeight: ROW_MIN_HEIGHT,
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: layout.cardPadding,
    paddingVertical: spacing.md,
  },
  textColumn: {
    flex: 1,
  },
  name: {
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.semibold,
  },
  signalRow: {
    marginTop: spacing.xxs,
  },
  signalLine: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
  },
  signalItem: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  separator: {
    marginHorizontal: spacing.xs,
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.regular,
  },
  signalText: {
    fontSize: fontSizes.caption,
    lineHeight: lineHeights.tight,
    fontWeight: fontWeights.regular,
    fontVariant: ['tabular-nums'],
  },
  signalTextStrong: {
    fontWeight: fontWeights.semibold,
  },
  development: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xxs,
  },
  flagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginTop: spacing.sm,
  },
  flagChip: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xxs,
    borderRadius: radius.xs,
  },
  flagText: {
    fontSize: fontSizes.caption2,
    fontWeight: fontWeights.semibold,
  },
  flagOverflow: {
    fontSize: fontSizes.caption2,
    fontWeight: fontWeights.semibold,
  },
  badge: {
    marginLeft: spacing.md,
  },
  trailing: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginLeft: spacing.md,
  },
  dot: {
    width: DOT_SIZE,
    height: DOT_SIZE,
    borderRadius: radius.pill,
  },
});

export const BalanceRow = memo(BalanceRowComponent);
