/**
 * The body-composition band at the top of the home screen.
 *
 * One compact card, three columns: BMI, FFMI (the height-normalized value, so
 * two lifters of different heights are comparable) and lean mass. It is
 * deliberately a single horizontal band rather than a hero: the anatomy map
 * owns the first viewport, this only answers "where am I today?" on the way
 * past.
 *
 * Every column degrades on its own, because the three inputs arrive
 * independently:
 *
 *  - no height        → nothing can be derived, so the whole card becomes one
 *                       tap target that leads to Settings;
 *  - height, no fat % → BMI is real, FFMI cannot exist, so that column turns
 *                       into the "Add body fat %" call to action;
 *  - both, no weight  → the maths is ready but there is no weight yet, so the
 *                       values read "—" and the caption asks for a weigh-in;
 *  - all three        → numbers and category labels.
 *
 * `composition` being `undefined` is what the domain uses to say "no result"
 * (see `computeBodyComposition`); this component never derives maths itself, so
 * the figures here cannot drift from the ones the rest of the app computes.
 */

import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ChevronRightIcon, InfoIcon } from '@/components/icons';
import { Card } from '@/components/ui';
import {
  BMI_CATEGORY_LABELS,
  FFMI_CATEGORY_LABELS,
  type BodyComposition,
} from '@/domain/bodyComposition';
import type { WeightUnit } from '@/lib/units';
import { formatWeightWithUnit } from '@/lib/units';
import {
  fontFamily,
  fontSizes,
  fontWeights,
  layout,
  lineHeights,
  minTouchTarget,
  spacing,
  tabularNums,
  useTheme,
} from '@/theme';

export interface CompositionCardProps {
  /** Derived figures; `undefined` when the weight or the height is missing. */
  composition?: BodyComposition;
  /** Latest body weight, shown as the lean mass context line. */
  weightKg?: number;
  /** Whether a height is stored; without it nothing can be computed. */
  hasHeight: boolean;
  /** Whether a body-fat percentage is stored; without it FFMI cannot exist. */
  hasBodyFat: boolean;
  /** Unit the lean mass is displayed in. */
  unit: WeightUnit;
  /** Opens Settings, where the missing inputs live. */
  onConfigure: () => void;
}

/** The caption shown while a body weight is still missing. */
const NO_WEIGHT_CAPTION = 'Log your weight';

/** The call to action that fills the FFMI column once body fat is known. */
const ADD_BODY_FAT_LABEL = 'Add body fat %';

/** The one-line call to action shown when nothing can be derived yet. */
const ADD_HEIGHT_LABEL = 'Add your height to see BMI and FFMI';

/** What a value reads when it cannot be computed. */
const MISSING_VALUE = '—';

/** Display form of a derived metric: one decimal, or an em dash. */
function formatMetric(value: number | undefined): string {
  return value === undefined ? MISSING_VALUE : value.toFixed(1);
}

interface MetricLinesProps {
  label: string;
  value: string;
  caption: string;
  /** Colour of the caption line; the "add body fat" CTA uses the accent. */
  captionColor: string;
  /** Value font size, so the lean-mass column can stay one step smaller. */
  valueSize: number;
}

/**
 * Label / value / caption stack of one column.
 *
 * Rendered as bare text nodes (no wrapping view) so the caller decides whether
 * the stack sits in a plain block or inside a pressable one. The caller owns
 * the accessibility label: a block that can be pressed needs a button role,
 * a static one a text role.
 */
function MetricLines({ label, value, caption, captionColor, valueSize }: MetricLinesProps) {
  const theme = useTheme();
  const { colors } = theme;

  return (
    <>
      <Text style={[styles.metricLabel, { color: colors.textMuted }]}>{label}</Text>
      <Text
        style={[styles.metricValue, { fontSize: valueSize, color: colors.text }]}
      >
        {value}
      </Text>
      <Text style={[styles.metricCaption, { color: captionColor }]}>{caption}</Text>
    </>
  );
}

/**
 * BMI, FFMI and lean mass in one band.
 *
 * Not memoised on the outside: the props are primitives (plus the derived
 * `composition`, which the screen memoises), so `memo` is enough to keep a
 * parent re-render from touching the tree.
 */
function CompositionCardComponent({
  composition,
  weightKg,
  hasHeight,
  hasBodyFat,
  unit,
  onConfigure,
}: CompositionCardProps) {
  const theme = useTheme();
  const { colors } = theme;

  const footnote = (
    <Text style={[styles.footnote, { color: colors.textMuted }]}>
      BMI and FFMI are estimates, not medical advice.
    </Text>
  );

  // Nothing can be computed without a height, so the whole card offers the one
  // action that would change that.
  if (!hasHeight) {
    return (
      <Card padded={false}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={ADD_HEIGHT_LABEL}
          accessibilityHint="Opens Settings"
          onPress={onConfigure}
          style={({ pressed }) => [styles.configureRow, pressed && styles.pressed]}
        >
          <InfoIcon size={18} color={colors.accent} />
          <Text style={[styles.configureLabel, { color: colors.text }]}>
            {ADD_HEIGHT_LABEL}
          </Text>
          <ChevronRightIcon size={16} color={colors.textMuted} />
        </Pressable>
        {/* The card is unpadded so the row can span its full width; the
            footnote re-applies the card inset by hand. */}
        <View style={styles.footnoteInset}>{footnote}</View>
      </Card>
    );
  }

  const bmiText = formatMetric(composition?.bmi);
  const bmiCategory =
    composition === undefined ? undefined : BMI_CATEGORY_LABELS[composition.bmiCategory];
  const bmiCaption = bmiCategory ?? NO_WEIGHT_CAPTION;
  // e.g. "BMI 23.9, normal range" — label, value and band in one utterance.
  const bmiAccessibilityLabel = bmiCategory
    ? `BMI ${bmiText}, ${bmiCategory.toLowerCase()} range`
    : `BMI not available, ${NO_WEIGHT_CAPTION.toLowerCase()}`;

  const ffmiText = formatMetric(composition?.ffmiNormalized);
  const ffmiCategory =
    composition?.ffmiCategory === undefined
      ? undefined
      : FFMI_CATEGORY_LABELS[composition.ffmiCategory];
  // The caption line doubles as the call to action until body fat is known.
  const ffmiCaption = hasBodyFat ? (ffmiCategory ?? NO_WEIGHT_CAPTION) : ADD_BODY_FAT_LABEL;
  const ffmiAccessibilityLabel = !hasBodyFat
    ? 'FFMI not available, add your body fat percentage'
    : ffmiCategory
      ? `FFMI ${ffmiText}, ${ffmiCategory.toLowerCase()}`
      : `FFMI not available, ${NO_WEIGHT_CAPTION.toLowerCase()}`;

  const leanMass = composition?.leanMassKg;
  const leanText = leanMass === undefined ? MISSING_VALUE : formatWeightWithUnit(leanMass, unit, 1).replace(' ', '\u2009');
  const weightText =
    weightKg === undefined ? undefined : formatWeightWithUnit(weightKg, unit, 1);
  // Without lean mass the context line is just the body weight it would be
  // derived from; with it, "of 82.5 kg" reads as the whole the lean part is of.
  const leanCaption =
    weightText === undefined
      ? MISSING_VALUE
      : leanMass === undefined
        ? weightText
        : `of ${weightText}`;
  const leanAccessibilityLabel =
    weightText === undefined
      ? `Lean mass ${leanText}`
      : `Lean mass ${leanText} of ${weightText}`;

  return (
    <Card>
      <View style={styles.band}>
        {/* BMI ---------------------------------------------------------- */}
        {/*
          Each column is its own accessible element with a spoken label that
          reads label + value + band. The card itself is deliberately NOT one
          accessible element: that would swallow the pressable FFMI column
          below into a single VoiceOver stop.
        */}
        <View
          accessible
          accessibilityRole="text"
          accessibilityLabel={bmiAccessibilityLabel}
          style={styles.block}
        >
          <MetricLines
            label="BMI"
            value={bmiText}
            caption={bmiCaption}
            captionColor={colors.textSecondary}
            valueSize={fontSizes.title2}
          />
        </View>

        <View style={[styles.rule, { backgroundColor: colors.border }]} />

        {/* FFMI --------------------------------------------------------- */}
        {hasBodyFat ? (
          <View
            accessible
            accessibilityRole="text"
            accessibilityLabel={ffmiAccessibilityLabel}
            style={styles.block}
          >
            <MetricLines
              label="FFMI"
              value={ffmiText}
              caption={ffmiCaption}
              captionColor={colors.textSecondary}
              valueSize={fontSizes.title2}
            />
          </View>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={ffmiAccessibilityLabel}
            accessibilityHint="Opens Settings"
            onPress={onConfigure}
            style={({ pressed }) => [styles.block, pressed && styles.pressed]}
          >
            <MetricLines
              label="FFMI"
              value={ffmiText}
              caption={ffmiCaption}
              // The missing input is the one thing to fix, so this line is the
              // only accent-coloured text on the card.
              captionColor={colors.accent}
              valueSize={fontSizes.title2}
            />
          </Pressable>
        )}

        <View style={[styles.rule, { backgroundColor: colors.border }]} />

        {/* Lean mass --------------------------------------------------- */}
        <View
          accessible
          accessibilityRole="text"
          accessibilityLabel={leanAccessibilityLabel}
          style={[styles.block, styles.blockLast]}
        >
          <MetricLines
            label="Lean mass"
            value={leanText}
            caption={leanCaption}
            captionColor={colors.textMuted}
            valueSize={fontSizes.subhead}
          />
        </View>
      </View>

      {footnote}
    </Card>
  );
}

const styles = StyleSheet.create({
  band: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  block: {
    flex: 1,
    // Keeps long captions ("Below average") off the hairline rule.
    paddingRight: spacing.md,
  },
  blockLast: {
    paddingRight: 0,
  },
  rule: {
    width: StyleSheet.hairlineWidth,
    alignSelf: 'stretch',
    marginRight: spacing.md,
  },
  metricLabel: {
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.semibold,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  metricValue: {
    marginTop: spacing.xxs,
    fontWeight: fontWeights.bold,
    fontFamily: fontFamily.mono,
    ...tabularNums,
  },
  metricCaption: {
    marginTop: spacing.xxs,
    fontSize: fontSizes.caption2,
    lineHeight: lineHeights.tight,
    fontWeight: fontWeights.medium,
  },
  configureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: minTouchTarget,
    paddingHorizontal: layout.cardPadding,
    paddingVertical: spacing.md,
  },
  configureLabel: {
    flex: 1,
    fontSize: fontSizes.subhead,
    lineHeight: lineHeights.tight,
    fontWeight: fontWeights.medium,
  },
  footnote: {
    marginTop: spacing.md,
    fontSize: fontSizes.caption2,
    lineHeight: lineHeights.tight,
    fontWeight: fontWeights.regular,
  },
  footnoteInset: {
    paddingHorizontal: layout.cardPadding,
    paddingBottom: layout.cardPadding,
  },
  pressed: {
    opacity: 0.6,
  },
});

export const CompositionCard = memo(CompositionCardComponent);
