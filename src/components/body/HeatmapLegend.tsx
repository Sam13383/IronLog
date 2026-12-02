import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { LEVEL_COLORS, type ColorMode } from '@/domain/muscleStatus';
import {
  fontSizes,
  fontWeights,
  lineHeights,
  radius,
  spacing,
  useTheme,
} from '@/theme';

export interface HeatmapLegendProps {
  /**
   * Which question the colours answer. It only changes the wording — the six
   * swatches are always `LEVEL_COLORS`, in order. Default `'volume'`.
   */
  mode?: ColorMode;
  /** Overrides for the two end captions, low → high. */
  labels?: [string, string];
}

/** The two end captions per mode. `labels` wins when provided. */
const MODE_LABELS: Record<ColorMode, readonly [string, string]> = {
  volume: ['Never', 'High volume'],
  recency: ['Long ago', 'Just trained'],
};

/** Plain-English reading of each level, per mode, used for the spoken label. */
const LEVEL_WORDS: Record<ColorMode, readonly [string, string, string, string, string, string]> = {
  volume: [
    'never trained',
    'very low volume',
    'low volume',
    'moderate volume',
    'high volume',
    'very high volume',
  ],
  recency: [
    'never trained',
    'over a week ago',
    'six to seven days ago',
    'four to five days ago',
    'two to three days ago',
    'today or yesterday',
  ],
};

/** How each swatch colour is described, so colour is never the only signal. */
const LEVEL_COLOR_WORDS: readonly [string, string, string, string, string, string] = [
  'grey',
  'red',
  'orange',
  'yellow',
  'yellow-green',
  'green',
];

/** Highest level index, i.e. `LEVEL_COLORS.length - 1`. */
const TOP_LEVEL = LEVEL_COLORS.length - 1;

/**
 * The key to the body map: six swatches, low level on the left, high on the
 * right, with a caption underneath.
 *
 * The swatches alone would be unreadable to a colour-blind user, so every
 * swatch carries its level and a colour word as a spoken label, and the two
 * ends are always spelled out in text.
 */
function HeatmapLegendComponent({ mode = 'volume', labels }: HeatmapLegendProps) {
  const theme = useTheme();
  const { colors } = theme;

  const [lowLabel, highLabel] = labels ?? MODE_LABELS[mode];
  const words = LEVEL_WORDS[mode];

  return (
    <View style={styles.container}>
      <View style={styles.swatchRow} accessible={false}>
        {LEVEL_COLORS.map((color, level) => (
          <View
            key={`level-${level}`}
            accessible
            accessibilityRole="image"
            accessibilityLabel={`Level ${level} of ${TOP_LEVEL}, ${LEVEL_COLOR_WORDS[level]}, ${words[level]}`}
            style={[styles.swatch, { backgroundColor: color }]}
          />
        ))}
      </View>
      <View style={styles.captionRow}>
        <Text
          numberOfLines={1}
          style={[styles.caption, { color: colors.textMuted }]}
        >
          {lowLabel}
        </Text>
        <Text
          numberOfLines={1}
          style={[styles.caption, styles.captionRight, { color: colors.textMuted }]}
        >
          {highLabel}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignSelf: 'stretch',
  },
  swatchRow: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  swatch: {
    flex: 1,
    height: 8,
    borderRadius: radius.xs,
  },
  captionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: spacing.sm,
  },
  caption: {
    fontSize: fontSizes.caption2,
    lineHeight: lineHeights.tight,
    fontWeight: fontWeights.medium,
    letterSpacing: 0.2,
  },
  captionRight: {
    textAlign: 'right',
  },
});

export const HeatmapLegend = memo(HeatmapLegendComponent);
