/**
 * The strength-tier pill of the Muscle Balance screens.
 *
 * One muscle's anchor-lift rating, or the honest absence of one: seven of the
 * sixteen muscles have a standard (`strengthStandards.ts`), the other nine say
 * "No standard" — a pill that reads as empty rather than as a bad score.
 *
 * The tint is a *second* signal only. The tier is always spelled out in words,
 * because a colour alone cannot survive a colour-blind reader, a greyscale
 * screenshot or a screen reader: tiers 1–2 read as a muted danger tint, 3 stays
 * neutral and 4–5 use the accent — but every one of them also prints "Novice",
 * "Intermediate", "Advanced". There is no metric here to misread.
 *
 * The tint comes from the theme's role tokens (`dangerMuted`, `surfaceElevated`,
 * `accentMuted`) rather than from `LEVEL_COLORS`: the body-map palette is a
 * fixed six-step scale that deliberately ignores the theme, while a badge sits
 * on a themed surface and has to match it.
 */

import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { TIER_LABELS, type StrengthTier } from '@/domain/strengthStandards';
import {
  fontSizes,
  fontWeights,
  radius,
  spacing,
  useTheme,
  type ThemeColors,
} from '@/theme';

export interface StrengthTierBadgeProps {
  /** `undefined` = no standard for this muscle, or no data to rate it. */
  tier?: StrengthTier;
  /** Overrides the tier's own name, e.g. "Advanced". Falls back to `TIER_LABELS`. */
  label?: string;
  /** Appends `4/5` after the tier name. Default `false`. */
  showTierNumber?: boolean;
  /** `sm` for list rows, `md` for a header. Default `sm`. */
  size?: 'sm' | 'md';
}

/** What the pill reads when there is no rating to show. */
const NO_STANDARD_LABEL = 'No standard';

/** What it says to a screen reader in the same case. */
const NO_STANDARD_SPOKEN = 'No strength standard available';

/** Highest tier, i.e. the denominator of "4 of 5". */
const TOP_TIER = 5;

/** Which family of tint the pill wears. Mirrors the five-tier ladder. */
type BadgeTone = 'none' | 'low' | 'mid' | 'high';

/** Role tokens for one tone: a tinted background plus ink that reads on it. */
interface ToneColors {
  background: string;
  text: string;
}

/** Tiers 1–2 = low, 3 = mid, 4–5 = high, no rating = none. */
function toneFor(tier: StrengthTier | undefined): BadgeTone {
  if (tier === undefined) return 'none';
  if (tier <= 2) return 'low';
  if (tier === 3) return 'mid';
  return 'high';
}

/**
 * The tint pair for a tone. Every colour is a theme role, so light mode and
 * dark mode both keep their contrast: `dangerMuted` / `danger` is the same pair
 * the app uses for destructive copy, `accentMuted` / `accent` the same pair the
 * selected `Chip` uses.
 */
function toneColors(tone: BadgeTone, colors: ThemeColors): ToneColors {
  switch (tone) {
    case 'low':
      return { background: colors.dangerMuted, text: colors.danger };
    case 'mid':
      return { background: colors.surfaceElevated, text: colors.textSecondary };
    case 'high':
      return { background: colors.accentMuted, text: colors.accent };
    case 'none':
      return { background: colors.surfaceSunken, text: colors.textMuted };
  }
}

/**
 * A tier pill.
 *
 * Sizing note: the pill is 24pt (sm) / 28pt (md) tall, far below the 44pt
 * `minTouchTarget`, and that is correct — it is never pressable and never
 * carries a gesture, so it is a badge and not a control. 24pt is simply the
 * floor that keeps the label clear of the pill's own edge.
 */
function StrengthTierBadgeComponent({
  tier,
  label,
  showTierNumber = false,
  size = 'sm',
}: StrengthTierBadgeProps) {
  const theme = useTheme();
  const { colors } = theme;

  const text = label ?? (tier === undefined ? NO_STANDARD_LABEL : TIER_LABELS[tier]);
  const tone = toneColors(toneFor(tier), colors);
  const small = size === 'sm';

  // Spoken form: the words first, then the position on the ladder, e.g.
  // "Strength level: Advanced, 4 of 5". The tier number rides along whether or
  // not `showTierNumber` is on, because a screen reader cannot see the pill and
  // "Advanced" alone is vaguer than "4 of 5".
  const accessibilityLabel =
    tier === undefined
      ? NO_STANDARD_SPOKEN
      : `Strength level: ${text}, ${tier} of ${TOP_TIER}`;

  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={accessibilityLabel}
      style={[
        styles.base,
        small ? styles.baseSmall : styles.baseMedium,
        { backgroundColor: tone.background },
      ]}
    >
      <Text
        numberOfLines={1}
        style={[
          styles.label,
          small ? styles.labelSmall : styles.labelMedium,
          { color: tone.text },
        ]}
      >
        {text}
      </Text>
      {showTierNumber && tier !== undefined ? (
        <Text
          style={[
            styles.tierNumber,
            small ? styles.labelSmall : styles.labelMedium,
            { color: tone.text },
          ]}
        >
          {`${tier}/${TOP_TIER}`}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderRadius: radius.pill,
    // `minHeight` rather than `height`, so a large Dynamic Type setting grows
    // the pill instead of clipping the label.
    flexShrink: 0,
  },
  baseSmall: {
    minHeight: 24,
    paddingHorizontal: spacing.sm,
  },
  baseMedium: {
    minHeight: 28,
    paddingHorizontal: spacing.md,
  },
  label: {
    fontWeight: fontWeights.semibold,
  },
  labelSmall: {
    fontSize: fontSizes.caption2,
    letterSpacing: 0.2,
  },
  labelMedium: {
    fontSize: fontSizes.caption,
    letterSpacing: 0.2,
  },
  tierNumber: {
    marginLeft: spacing.xs,
    fontWeight: fontWeights.medium,
    fontVariant: ['tabular-nums'],
  },
});

export const StrengthTierBadge = memo(StrengthTierBadgeComponent);
