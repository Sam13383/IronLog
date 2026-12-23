import { memo, useId, useMemo, useState } from 'react';
import { StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import {
  fontFamily,
  fontSizes,
  fontWeights,
  spacing,
  tabularNums,
  useTheme,
} from '@/theme';

export interface BarChartDatum {
  label: string;
  value: number;
  /** Per-bar override colour. Defaults to the accent gradient. */
  color?: string;
}

export interface BarChartProps {
  data: BarChartDatum[];
  /** Explicit chart width. Defaults to the measured container width. */
  width?: number;
  /** Total chart height in points, including the label strip. Default `180`. */
  height?: number;
  /** Render the numeric value above each bar. Default `true`. */
  showValues?: boolean;
  /** Formats bar values. Defaults to rounded integers. */
  valueFormatter?: (value: number) => string;
  /** Accessible description of the chart's contents. */
  accessibilityLabel?: string;
}

const TOP_GUTTER = 22;
const LABEL_STRIP = 22;
const MIN_BAR_WIDTH = 8;
const MAX_BAR_WIDTH = 34;
const VALUE_LABEL_HEIGHT = 14;

/**
 * Vertical bar chart with rounded tops, per-bar colour overrides and optional
 * value labels above each bar. Scales automatically to the largest value and
 * degrades gracefully when every value is zero.
 */
function BarChartComponent({
  data,
  width: widthProp,
  height = 180,
  showValues = true,
  valueFormatter,
  accessibilityLabel,
}: BarChartProps) {
  const theme = useTheme();
  const { colors } = theme;
  const formatValue =
    valueFormatter ?? ((value: number) => String(Math.round(value)));

  const [measuredWidth, setMeasuredWidth] = useState(0);

  // Unique per instance so multiple charts on one screen don't share a fill.
  const gradientId = `ironlog-bar-fill-${useId()}`;

  const width = widthProp ?? measuredWidth;

  const handleLayout = (event: LayoutChangeEvent) => {
    if (widthProp === undefined) {
      setMeasuredWidth(event.nativeEvent.layout.width);
    }
  };

  const maxValue = useMemo(() => {
    const highest = data.reduce(
      (acc, datum) => (datum.value > acc ? datum.value : acc),
      0,
    );
    return highest > 0 ? highest : 1;
  }, [data]);

  const allZero = useMemo(
    () =>
      data.every((datum) => !Number.isFinite(datum.value) || datum.value <= 0),
    [data],
  );

  const plotHeight = Math.max(height - TOP_GUTTER - LABEL_STRIP, 1);
  const slotWidth = data.length > 0 ? width / data.length : 0;
  const barWidth = Math.max(
    MIN_BAR_WIDTH,
    Math.min(MAX_BAR_WIDTH, slotWidth * 0.56),
  );

  const bars = useMemo(
    () =>
      data.map((datum, index) => {
        const ratio = allZero ? 0 : Math.max(datum.value, 0) / maxValue;
        const barHeight = Math.max(ratio * plotHeight, allZero ? 2 : 3);
        return {
          datum,
          index,
          x: index * slotWidth + (slotWidth - barWidth) / 2,
          y: TOP_GUTTER + plotHeight - barHeight,
          height: barHeight,
        };
      }),
    [data, allZero, maxValue, plotHeight, slotWidth, barWidth],
  );

  if (data.length === 0) {
    return (
      <View style={[styles.placeholder, { height }]}>
        <Text style={[styles.placeholderText, { color: colors.textMuted }]}>
          No data yet
        </Text>
      </View>
    );
  }

  return (
    <View
      onLayout={handleLayout}
      accessible
      accessibilityRole="image"
      accessibilityLabel={
        accessibilityLabel ?? `Bar chart with ${data.length} categories`
      }
      style={{ height }}
    >
      {width > 0 ? (
        <Svg width={width} height={height} accessible={false}>
          <Defs>
            <LinearGradient
              id={gradientId}
              x1="0"
              y1="0"
              x2="0"
              y2="1"
            >
              <Stop offset="0" stopColor={colors.accent} stopOpacity={1} />
              <Stop offset="1" stopColor={colors.accent} stopOpacity={0.62} />
            </LinearGradient>
          </Defs>

          {/* Baseline hairline so all-zero data still reads as a chart. */}
          <Rect
            x={0}
            y={TOP_GUTTER + plotHeight}
            width={width}
            height={1}
            fill={colors.border}
          />

          {bars.map((bar) => (
            <Rect
              key={`bar-${bar.datum.label}-${bar.index}`}
              x={bar.x}
              y={bar.y}
              width={barWidth}
              height={bar.height}
              rx={Math.min(7, barWidth / 3)}
              fill={bar.datum.color ?? `url(#${gradientId})`}
              opacity={allZero ? 0.45 : 1}
            />
          ))}
        </Svg>
      ) : null}

      {showValues
        ? bars.map((bar) => (
            <Text
              key={`value-${bar.datum.label}-${bar.index}`}
              numberOfLines={1}
              style={[
                styles.valueLabel,
                {
                  color: colors.text,
                  left: bar.index * slotWidth,
                  width: slotWidth,
                  top: Math.max(bar.y - VALUE_LABEL_HEIGHT, 0),
                },
              ]}
            >
              {formatValue(bar.datum.value)}
            </Text>
          ))
        : null}

      <View
        style={[styles.labelsRow, { top: TOP_GUTTER + plotHeight + spacing.xs }]}
        pointerEvents="none"
      >
        {data.map((datum, index) => {
          const compactAxis = slotWidth > 0 && slotWidth < 48 && data.length >= 7;
          const showLabel =
            !compactAxis || index % 2 === (data.length - 1) % 2;
          return (
            <View key={`label-${datum.label}-${index}`} style={styles.labelSlot}>
              {showLabel ? (
                <Text
                  numberOfLines={1}
                  style={[
                    styles.categoryLabel,
                    compactAxis && styles.categoryLabelCompact,
                    { color: colors.textMuted },
                  ]}
                >
                  {datum.label}
                </Text>
              ) : null}
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  placeholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeholderText: {
    fontSize: fontSizes.footnote,
    fontWeight: fontWeights.regular,
  },
  labelsRow: {
    position: 'absolute',
    left: 0,
    right: 0,
    flexDirection: 'row',
  },
  labelSlot: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 2,
  },
  valueLabel: {
    position: 'absolute',
    textAlign: 'center',
    fontSize: fontSizes.caption2,
    lineHeight: VALUE_LABEL_HEIGHT,
    fontWeight: fontWeights.semibold,
    fontFamily: fontFamily.mono,
    ...tabularNums,
  },
  categoryLabel: {
    fontSize: fontSizes.caption2,
    fontWeight: fontWeights.medium,
  },
  categoryLabelCompact: {
    fontSize: 10,
    width: 56,
    textAlign: 'center',
  },
});

export const BarChart = memo(BarChartComponent);
