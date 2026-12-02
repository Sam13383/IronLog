/**
 * "How to measure": the tape-measure protocol and the nine ISAK sites.
 *
 * This sheet exists because a tape number is only worth what its technique is
 * worth. The app compares a reading to the same site eight weeks earlier, so a
 * measurement taken at a different landmark, over clothing, or right after
 * training is not a smaller version of the truth — it is a different
 * measurement, and the trend built from it is fiction. Hence the protocol
 * first, the sites second, and the error band last.
 *
 * The sites come from `GIRTH_SITES` so the list, its order and the "both sides"
 * markers can never drift from the ones the form and the analysis use. The
 * landmark text is copy, so it lives here, next to the words it belongs to.
 *
 * The closing note is the honest one: a tape includes fat, bone and water, and
 * ISAK technical error is 0.5–1.0 cm, so a 0.4 cm "gain" is noise. Saying that
 * out loud is the difference between a tool that informs and one that flatters.
 */

import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Sheet } from '@/components/ui';
import { GIRTH_SITES, type GirthSiteDefinition } from '@/domain/girth';
import type { GirthSite } from '@/domain/types';
import {
  fontSizes,
  fontWeights,
  layout,
  lineHeights,
  radius,
  spacing,
  useTheme,
} from '@/theme';

export interface HowToMeasureSheetProps {
  visible: boolean;
  onClose: () => void;
}

/** Where the tape goes for each site, in the order `GIRTH_SITES` lists them. */
const SITE_LANDMARKS: Record<GirthSite, string> = {
  neck: 'Just below the larynx, tape sloping slightly down at the front.',
  shoulders: 'Widest point of the shoulders, arms hanging relaxed.',
  chest: 'At nipple height, arms down, tape level all the way round.',
  waist: 'Narrowest point of the torso, read after a normal exhale.',
  hips: 'Widest point of the glutes, feet together.',
  upperArm: 'Midway between the shoulder and the elbow, arm relaxed.',
  forearm: 'Widest point below the elbow, fist loosely closed.',
  thigh: 'Midway between the hip crease and the top of the knee.',
  calf: 'Widest point of the calf, standing with even weight.',
};

/**
 * The protocol, in the order it is performed. Each entry is one instruction —
 * there are no sub-bullets, because a sheet that needs a second level is not
 * being read at the tape.
 */
const PROTOCOL: readonly string[] = [
  'Measure at the same time of day — after waking, before eating, is easiest to repeat.',
  'Do not measure right after training: a pumped muscle reads larger.',
  'Keep the tape perpendicular to the limb, level all the way round, never angled.',
  'Take two or three readings and use the average.',
  'Measure the same side every time — left or right, but always the same.',
  'Mark the site, so the landmark is identical at the next measurement.',
  'No clothing under the tape: bare skin, tape snug but not compressing it.',
];

/** The closing caveat. Deliberately not softened. */
const ERROR_NOTE =
  'Tape measurements include muscle, fat, bone and water. Technical error is 0.5–1.0 cm, so smaller changes are noise.';

/** What a paired site's badge says. */
const BOTH_SIDES_LABEL = 'Both sides';

/** Spoken and visible label of one site row. */
function siteRowLabel(definition: GirthSiteDefinition): string {
  const landmark = SITE_LANDMARKS[definition.site];
  return definition.paired
    ? `${definition.label}, ${landmark} Measure both sides.`
    : `${definition.label}, ${landmark}`;
}

/**
 * The measurement protocol as a scrollable sheet.
 *
 * Structure: the sheet's own title carries `accessibilityRole="header"` and its
 * built-in close button is 44x44 (`Sheet` sizes it to `minTouchTarget`), so this
 * component adds content only. Two sub-headers keep a long scroll navigable.
 */
function HowToMeasureSheetComponent({ visible, onClose }: HowToMeasureSheetProps) {
  const theme = useTheme();
  const { colors } = theme;

  return (
    <Sheet visible={visible} onClose={onClose} title="How to measure">
      {/* 1. Protocol ------------------------------------------------------- */}
      <Text
        accessibilityRole="header"
        style={[styles.sectionTitle, { color: colors.textSecondary }]}
      >
        The protocol
      </Text>
      {PROTOCOL.map((step, index) => (
        <View
          key={step}
          accessible
          accessibilityRole="text"
          accessibilityLabel={`Step ${index + 1}. ${step}`}
          style={styles.stepRow}
        >
          <Text style={[styles.stepNumber, { color: colors.textMuted }]}>
            {`${index + 1}`}
          </Text>
          <Text style={[styles.stepText, { color: colors.text }]}>{step}</Text>
        </View>
      ))}

      {/* 2. Sites --------------------------------------------------------- */}
      <Text
        accessibilityRole="header"
        style={[styles.sectionTitle, styles.sectionTitleSpaced, { color: colors.textSecondary }]}
      >
        Where to measure
      </Text>
      <View
        style={[
          styles.table,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        {GIRTH_SITES.map((definition, index) => (
          <View
            key={definition.site}
            accessible
            accessibilityRole="text"
            accessibilityLabel={siteRowLabel(definition)}
            style={[
              styles.siteRow,
              index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
            ]}
          >
            <View style={styles.siteLabelRow}>
              <Text style={[styles.siteLabel, { color: colors.text }]}>
                {definition.label}
              </Text>
              {definition.paired ? (
                <View
                  style={[styles.pairedChip, { backgroundColor: colors.surfaceElevated }]}
                >
                  <Text style={[styles.pairedText, { color: colors.textSecondary }]}>
                    {BOTH_SIDES_LABEL}
                  </Text>
                </View>
              ) : null}
            </View>
            <Text style={[styles.siteLandmark, { color: colors.textMuted }]}>
              {SITE_LANDMARKS[definition.site]}
            </Text>
          </View>
        ))}
      </View>

      {/* 3. What the number can and cannot say ----------------------------- */}
      <View
        style={[styles.note, { backgroundColor: colors.surfaceElevated }]}
      >
        <Text style={[styles.noteText, { color: colors.textSecondary }]}>
          {ERROR_NOTE}
        </Text>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  sectionTitle: {
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.semibold,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    marginBottom: spacing.md,
  },
  sectionTitleSpaced: {
    marginTop: layout.sectionGap,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: spacing.md,
  },
  stepNumber: {
    width: spacing.lg,
    fontSize: fontSizes.subhead,
    lineHeight: lineHeights.normal,
    fontWeight: fontWeights.semibold,
    fontVariant: ['tabular-nums'],
  },
  stepText: {
    flex: 1,
    fontSize: fontSizes.subhead,
    lineHeight: lineHeights.normal,
    fontWeight: fontWeights.regular,
  },
  table: {
    borderRadius: radius.md,
    borderWidth: 1,
    overflow: 'hidden',
  },
  siteRow: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  siteLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  siteLabel: {
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.semibold,
  },
  pairedChip: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xxs,
    borderRadius: radius.xs,
  },
  pairedText: {
    fontSize: fontSizes.caption2,
    fontWeight: fontWeights.semibold,
  },
  siteLandmark: {
    marginTop: spacing.xxs,
    fontSize: fontSizes.footnote,
    lineHeight: lineHeights.tight,
    fontWeight: fontWeights.regular,
  },
  note: {
    marginTop: layout.sectionGap,
    padding: spacing.lg,
    borderRadius: radius.md,
  },
  noteText: {
    fontSize: fontSizes.footnote,
    lineHeight: lineHeights.normal,
    fontWeight: fontWeights.medium,
  },
});

export const HowToMeasureSheet = memo(HowToMeasureSheetComponent);
