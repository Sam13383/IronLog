/**
 * A tiny horizontal meter: one value as a fraction, against an optional marker.
 *
 * Two uses on the Muscle Balance screens: a lift's "percent of intermediate"
 * (the anchor-lift ratio as a share of the median lifter's) and a volume band
 * (where four weeks of sets land between "minimal" and "too much"). Both are
 * the same question — how far along a scale is this number — so both are the
 * same component.
 *
 * Geometry note: the fill and the marker are laid out with `flex` weights
 * rather than percentage widths. The weights are integers 0–100 of a row, which
 * keeps the meter exact at any track width without the component having to know
 * that width, and without asking React Native to resolve a percentage string.
 *
 * Accessibility note: the bar is decorative to the eye but not to a screen
 * reader — it is a single `progressbar` element carrying the caller's label and
 * its value in whole percent, so VoiceOver announces
 * "Percent of intermediate, 153" once instead of reading a track, a fill and a
 * marker as three unlabelled views.
 */

import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { radius, useTheme, type ThemeColors } from '@/theme';

export interface SignalBarProps {
  /** 0..1 fill. Clamped; non-finite input reads as 0. */
  value: number;
  /** Optional 0..1 marker, e.g. where the "productive" band starts. */
  marker?: number;
  /** Which palette role the fill takes. Default `neutral`. */
  tone?: 'neutral' | 'good' | 'warn' | 'bad';
  /** Track height in points. Default 6. */
  height?: number;
  /** Spoken once for the whole meter, e.g. "Percent of intermediate, 153". */
  accessibilityLabel: string;
}

/** Default track height in points. */
const DEFAULT_HEIGHT = 6;

/** Marker thickness in points — a hairline that still survives a 3x screen. */
const MARKER_WIDTH = 1.5;

/** The full width of the flex row the fill and the marker divide. */
const FULL = 100;

/**
 * Clamps a 0..1 fraction to whole percent, 0–100.
 *
 * Exported because it is the only part of this component worth asserting: the
 * DOM-based test harness drops object-valued props, so the
 * `accessibilityValue` a screen reader receives cannot be read back from
 * markup. Testing the number here covers the clamp and the `now` value the
 * component feeds into it.
 */
export function signalBarPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const clamped = Math.min(1, Math.max(0, value));
  return Math.round(clamped * FULL);
}

/** Fill colour for a tone, from theme roles only. */
function fillColorFor(tone: SignalBarProps['tone'], colors: ThemeColors): string {
  switch (tone ?? 'neutral') {
    case 'good':
      return colors.success;
    case 'warn':
      return colors.warning;
    case 'bad':
      return colors.danger;
    case 'neutral':
      return colors.textSecondary;
  }
}

/**
 * A single meter.
 *
 * `pointerEvents` is left alone and no child carries a handler: the container's
 * `accessible` flag collapses the three views into one element, so there is
 * nothing left for a touch to land on.
 */
function SignalBarComponent({
  value,
  marker,
  tone = 'neutral',
  height = DEFAULT_HEIGHT,
  accessibilityLabel,
}: SignalBarProps) {
  const theme = useTheme();
  const { colors } = theme;

  const percent = signalBarPercent(value);
  const markerPercent = marker === undefined ? undefined : signalBarPercent(marker);
  const fillColor = fillColorFor(tone, colors);

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max: FULL, now: percent }}
      style={[
        styles.track,
        { height, backgroundColor: colors.surfaceSunken },
      ]}
    >
      {/* Fill: `percent` parts coloured, the rest left as bare track. */}
      <View style={styles.row}>
        <View style={{ flex: percent, backgroundColor: fillColor }} />
        <View style={{ flex: FULL - percent }} />
      </View>

      {/* Marker: one vertical rule at `markerPercent` along the track. */}
      {markerPercent === undefined ? null : (
        <View style={[styles.row, styles.overlay]}>
          <View style={{ flex: markerPercent }} />
          <View
            style={{ width: MARKER_WIDTH, backgroundColor: colors.textMuted }}
          />
          <View style={{ flex: FULL - markerPercent }} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    alignSelf: 'stretch',
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  row: {
    flex: 1,
    flexDirection: 'row',
  },
  overlay: {
    // A full-bleed overlay for the marker; spelled out because
    // `StyleSheet.absoluteFillObject` is no longer part of the RN 0.88 API.
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
});

export const SignalBar = memo(SignalBarComponent);
