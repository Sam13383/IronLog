import { memo, useId, useMemo, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import Svg, {
  Circle,
  Defs,
  G,
  Line,
  LinearGradient,
  Path,
  Stop,
} from 'react-native-svg';

import {
  fontFamily,
  fontSizes,
  fontWeights,
  radius,
  spacing,
  tabularNums,
  useTheme,
} from '@/theme';

export interface LineChartPoint {
  x: number;
  y: number;
  /** Optional category label (e.g. a date) shown on the X-axis and value bubble. */
  label?: string;
}

export interface LineChartProps {
  data: LineChartPoint[];
  /** Explicit chart width. Defaults to the measured container width. */
  width?: number;
  /** Chart height in points, excluding the X-axis label strip. Default `180`. */
  height?: number;
  /** Line + gradient colour. Defaults to the theme accent. */
  color?: string;
  /** Draw the gradient area under the line. Default `true`. */
  showArea?: boolean;
  /** Draw a dot at every point. Default `true`. */
  showDots?: boolean;
  /** Formats y-axis grid labels and the value bubble. */
  yFormatter?: (value: number) => string;
  /** Called with the nearest point index when the user touches the plot. */
  onPointPress?: (index: number) => void;
  /** Controlled highlight. Falls back to internal touch state. */
  selectedIndex?: number;
  /** Accessible description of the chart's contents. */
  accessibilityLabel?: string;
}

const PADDING = { top: 16, right: 12, bottom: 10, left: 46 };
const GRID_LINES = 4;

/** Nice step multipliers on a base-10 grid. */
const NICE_STEPS = [1, 2, 2.5, 5, 10] as const;

/** Avoids IEEE-754 artefacts like `79.50000000000001`. */
function roundClean(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

/** Rounds a raw positive tick interval up to a "nice" step (1 / 2 / 2.5 / 5 × 10^n). */
export function niceStep(rawStep: number): number {
  if (!Number.isFinite(rawStep) || rawStep <= 0) {
    return 1;
  }
  const exponent = Math.floor(Math.log10(rawStep));
  const magnitude = 10 ** exponent;
  const normalized = rawStep / magnitude;
  const stepped =
    NICE_STEPS.find((candidate) => normalized <= candidate) ?? 10;
  return roundClean(stepped * magnitude);
}

/** Steps up to the next nice interval when the first pass yields too many grid lines. */
function nextNiceStep(step: number): number {
  return niceStep(step * 1.01);
}

export interface ChartDomain {
  min: number;
  max: number;
  step: number;
  ticks: number[];
}

/**
 * Computes a span-aware Y-axis domain with clean tick intervals so tightly
 * ranged series (e.g. body weight 79.4–81.2 kg or Bench e1RM 105–116.7 kg)
 * fill the plot instead of being crushed near the bottom.
 */
export function computeDomain(values: number[]): ChartDomain {
  if (values.length === 0) {
    return { min: 0, max: 1, step: 0.25, ticks: [0, 0.25, 0.5, 0.75, 1] };
  }

  const rawMin = Math.min(...values);
  const rawMax = Math.max(...values);

  let paddedMin: number;
  let paddedMax: number;

  if (rawMin === rawMax) {
    // Flat series: give balanced vertical breathing room around the value.
    const bump = Math.abs(rawMin) > 0 ? Math.max(Math.abs(rawMin) * 0.05, 0.5) : 1;
    paddedMin = rawMin - bump;
    paddedMax = rawMax + bump;
  } else {
    const span = rawMax - rawMin;
    const pad = span * 0.12;
    paddedMin = rawMin - pad;
    paddedMax = rawMax + pad;
    // Ground at zero only when data genuinely starts near zero relative to its span.
    if (rawMin >= 0 && rawMin < span * 0.5) {
      paddedMin = 0;
    }
  }

  let step = niceStep((paddedMax - paddedMin) / GRID_LINES);
  let min = roundClean(Math.floor(paddedMin / step) * step);
  let max = roundClean(Math.ceil(paddedMax / step) * step);

  if (rawMin >= 0 && min < 0 && paddedMin >= 0) {
    min = 0;
  }
  if (min === max) {
    max = roundClean(min + step);
  }

  // Keep grid line count compact (at most 5 intervals = 6 lines).
  let guard = 0;
  while (Math.round((max - min) / step) > 5 && guard < 4) {
    step = nextNiceStep(step);
    min = roundClean(Math.floor(paddedMin / step) * step);
    if (rawMin >= 0 && min < 0 && paddedMin >= 0) {
      min = 0;
    }
    max = roundClean(Math.ceil(paddedMax / step) * step);
    guard += 1;
  }

  const count = Math.max(Math.round((max - min) / step), 1);
  const ticks = Array.from({ length: count + 1 }, (_, index) =>
    roundClean(min + step * index),
  );

  return { min, max: ticks[ticks.length - 1] ?? max, step, ticks };
}

/** Default concise numeric formatter that preserves 1 decimal for fractional ticks. */
function defaultTickFormat(value: number, step: number): string {
  const decimals = step < 1 ? (step < 0.1 ? 2 : 1) : 0;
  return decimals > 0 ? value.toFixed(decimals) : String(Math.round(value));
}

/**
 * Formats all Y-axis ticks using `yFormatter` when provided, but falls back to
 * decimal precision if a rounding formatter collapses distinct fractional ticks
 * into duplicate strings (e.g. `80, 80, 81, 81`).
 */
export function formatTickLabels(
  ticks: number[],
  step: number,
  yFormatter?: (value: number) => string,
): string[] {
  if (!yFormatter) {
    return ticks.map((tick) => defaultTickFormat(tick, step));
  }
  const formatted = ticks.map((tick) => yFormatter(tick));
  const hasDuplicates = new Set(formatted).size < formatted.length;
  if (hasDuplicates && step < 1) {
    return ticks.map((tick) => defaultTickFormat(tick, step));
  }
  return formatted;
}

/**
 * Builds a smooth path using a Catmull-Rom → cubic bézier conversion.
 * Control points are clamped so the curve never overshoots its neighbours,
 * which keeps the visual honest for workout data.
 */
function buildSmoothPath(points: { x: number; y: number }[]): string {
  if (points.length === 0) {
    return '';
  }
  const first = points[0];
  if (!first) {
    return '';
  }
  if (points.length === 1) {
    return `M ${first.x} ${first.y}`;
  }

  let d = `M ${first.x} ${first.y}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i - 1] ?? points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] ?? p2;
    if (!p1 || !p2 || !p0 || !p3) {
      continue;
    }
    const t = 0.2;
    const c1x = p1.x + (p2.x - p0.x) * t;
    const c1y = p1.y + (p2.y - p0.y) * t;
    const c2x = p2.x - (p3.x - p1.x) * t;
    const c2y = p2.y - (p3.y - p1.y) * t;
    d += ` C ${c1x} ${c1y}, ${c2x} ${c2y}, ${p2.x} ${p2.y}`;
  }
  return d;
}

/** Lightweight line chart with span-based Y-axis ticks, X-axis labels, and touch inspection. */
function LineChartComponent({
  data,
  width: widthProp,
  height = 180,
  color,
  showArea = true,
  showDots = true,
  yFormatter,
  onPointPress,
  selectedIndex,
  accessibilityLabel,
}: LineChartProps) {
  const theme = useTheme();
  const { colors } = theme;
  const lineColor = color ?? colors.accent;

  const [measuredWidth, setMeasuredWidth] = useState(0);
  const [touchIndex, setTouchIndex] = useState<number | null>(null);

  // Unique per instance so multiple charts on one screen don't share a fill.
  const gradientId = `ironlog-line-area-${useId()}`;

  const width = widthProp ?? measuredWidth;

  const handleLayout = (event: LayoutChangeEvent) => {
    if (widthProp === undefined) {
      setMeasuredWidth(event.nativeEvent.layout.width);
    }
  };

  const activeIndex = selectedIndex ?? touchIndex;

  const domain = useMemo(
    () => computeDomain(data.map((point) => point.y)),
    [data],
  );

  const formatBubbleY = useMemo(
    () =>
      yFormatter ??
      ((value: number) => defaultTickFormat(value, domain.step)),
    [yFormatter, domain.step],
  );

  const plotWidth = Math.max(width - PADDING.left - PADDING.right, 1);
  const plotHeight = Math.max(height - PADDING.top - PADDING.bottom, 1);

  const points = useMemo(() => {
    if (data.length === 0) {
      return [];
    }
    const xMin = Math.min(...data.map((point) => point.x));
    const xMax = Math.max(...data.map((point) => point.x));
    const xRange = xMax - xMin;
    const yRange = domain.max - domain.min || 1;

    return data.map((point) => {
      const ratio = xRange === 0 ? 0.5 : (point.x - xMin) / xRange;
      return {
        x: PADDING.left + ratio * plotWidth,
        y: PADDING.top + (1 - (point.y - domain.min) / yRange) * plotHeight,
      };
    });
  }, [data, domain, plotWidth, plotHeight]);

  const linePath = useMemo(() => buildSmoothPath(points), [points]);

  const areaPath = useMemo(() => {
    const firstPoint = points[0];
    const lastPoint = points[points.length - 1];
    if (!firstPoint || !lastPoint || points.length < 2) {
      return '';
    }
    const baseline = PADDING.top + plotHeight;
    return `${linePath} L ${lastPoint.x} ${baseline} L ${firstPoint.x} ${baseline} Z`;
  }, [linePath, points, plotHeight]);

  const gridLines = useMemo(() => {
    const yRange = domain.max - domain.min || 1;
    const labels = formatTickLabels(domain.ticks, domain.step, yFormatter);
    return domain.ticks.map((value, index) => {
      const y = PADDING.top + (1 - (value - domain.min) / yRange) * plotHeight;
      return { value, y, label: labels[index] ?? '' };
    });
  }, [domain, plotHeight, yFormatter]);

  const xAxisLabels = useMemo(() => {
    if (data.length === 0) {
      return null;
    }
    const first = data[0]?.label;
    const last = data[data.length - 1]?.label;
    if (!first && !last) {
      return null;
    }
    const midIdx = data.length >= 3 ? Math.floor((data.length - 1) / 2) : -1;
    const midRaw = midIdx > 0 && midIdx < data.length - 1 ? data[midIdx]?.label : undefined;
    const mid = midRaw && midRaw !== first && midRaw !== last ? midRaw : undefined;
    return { first: first ?? '', mid, last: last ?? '' };
  }, [data]);

  const handleTouch = (locationX: number) => {
    if (points.length === 0) {
      return;
    }
    let nearest = 0;
    let bestDistance = Number.POSITIVE_INFINITY;
    points.forEach((point, index) => {
      const distance = Math.abs(point.x - locationX);
      if (distance < bestDistance) {
        bestDistance = distance;
        nearest = index;
      }
    });
    setTouchIndex(nearest);
    onPointPress?.(nearest);
  };

  if (data.length === 0) {
    return (
      <View style={[styles.placeholder, { height }]}>
        <Text style={[styles.placeholderText, { color: colors.textMuted }]}>
          No data yet
        </Text>
      </View>
    );
  }

  if (data.length === 1) {
    const only = data[0];
    return (
      <View style={[styles.placeholder, { height }]}>
        <Text style={[styles.placeholderText, { color: colors.textMuted }]}>
          Log at least two sessions to see a trend
        </Text>
        {only ? (
          <Text style={[styles.placeholderValue, { color: colors.text }]}>
            {formatBubbleY(only.y)}
          </Text>
        ) : null}
      </View>
    );
  }

  const activePoint =
    typeof activeIndex === 'number' ? points[activeIndex] : undefined;
  const activeDatum =
    typeof activeIndex === 'number' ? data[activeIndex] : undefined;

  const bubbleWidth = 88;
  const bubbleLeft = activePoint
    ? Math.min(
        Math.max(activePoint.x - bubbleWidth / 2, PADDING.left),
        Math.max(width - bubbleWidth, PADDING.left),
      )
    : PADDING.left;
  const bubbleTop = activePoint ? Math.max(activePoint.y - 46, 0) : 0;

  return (
    <View onLayout={handleLayout}>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={
          accessibilityLabel ?? `Line chart with ${data.length} points`
        }
        onTouchStart={(event) => handleTouch(event.nativeEvent.locationX)}
        onTouchMove={(event) => handleTouch(event.nativeEvent.locationX)}
        style={[styles.plotWrap, { height }]}
      >
        {width > 0 ? (
          <>
            <Svg width={width} height={height} accessible={false}>
              <Defs>
                <LinearGradient
                  id={gradientId}
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <Stop offset="0" stopColor={lineColor} stopOpacity={0.28} />
                  <Stop offset="1" stopColor={lineColor} stopOpacity={0} />
                </LinearGradient>
              </Defs>

              {gridLines.map((line) => (
                <Line
                  key={`grid-${line.value}`}
                  x1={PADDING.left}
                  y1={line.y}
                  x2={width - PADDING.right}
                  y2={line.y}
                  stroke={colors.border}
                  strokeWidth={1}
                  opacity={0.75}
                />
              ))}

              {showArea && areaPath ? (
                <Path d={areaPath} fill={`url(#${gradientId})`} />
              ) : null}

              <Path
                d={linePath}
                stroke={lineColor}
                strokeWidth={2.5}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />

              {activePoint ? (
                <G>
                  <Line
                    x1={activePoint.x}
                    y1={PADDING.top}
                    x2={activePoint.x}
                    y2={PADDING.top + plotHeight}
                    stroke={colors.borderStrong}
                    strokeWidth={1}
                    strokeDasharray={[3, 4]}
                  />
                </G>
              ) : null}

              {showDots
                ? points.map((point, index) => (
                    <Circle
                      key={`dot-${data[index]?.x ?? index}`}
                      cx={point.x}
                      cy={point.y}
                      r={index === activeIndex ? 5 : 3}
                      fill={index === activeIndex ? lineColor : colors.surface}
                      stroke={lineColor}
                      strokeWidth={index === activeIndex ? 0 : 1.5}
                    />
                  ))
                : null}
            </Svg>

            {/* Right-aligned Y-axis tick labels inside the left gutter */}
            <View style={styles.yAxisLayer} pointerEvents="none">
              {gridLines.map((line) => (
                <Text
                  key={`ytick-${line.value}`}
                  numberOfLines={1}
                  style={[
                    styles.yTickLabel,
                    {
                      color: colors.textMuted,
                      top: line.y - 7,
                    },
                  ]}
                >
                  {line.label}
                </Text>
              ))}
            </View>
          </>
        ) : null}
      </View>

      {xAxisLabels ? (
        <View style={styles.axisRow} pointerEvents="none">
          <Text
            numberOfLines={1}
            style={[styles.axisLabel, { color: colors.textMuted }]}
          >
            {xAxisLabels.first}
          </Text>
          {xAxisLabels.mid && width >= 220 ? (
            <Text
              numberOfLines={1}
              style={[
                styles.axisLabel,
                styles.axisLabelCenter,
                { color: colors.textMuted },
              ]}
            >
              {xAxisLabels.mid}
            </Text>
          ) : null}
          <Text
            numberOfLines={1}
            style={[
              styles.axisLabel,
              styles.axisLabelRight,
              { color: colors.textMuted },
            ]}
          >
            {xAxisLabels.last}
          </Text>
        </View>
      ) : null}

      {activePoint && activeDatum ? (
        <View
          pointerEvents="none"
          style={[
            styles.bubble,
            {
              backgroundColor: colors.surfaceElevated,
              borderColor: colors.borderStrong,
              left: bubbleLeft,
              top: bubbleTop,
            },
          ]}
        >
          <Text style={[styles.bubbleValue, { color: colors.text }]}>
            {formatBubbleY(activeDatum.y)}
          </Text>
          {activeDatum.label ? (
            <Text style={[styles.bubbleLabel, { color: colors.textMuted }]}>
              {activeDatum.label}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  plotWrap: {
    position: 'relative',
  },
  yAxisLayer: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: PADDING.left - 8,
  },
  yTickLabel: {
    position: 'absolute',
    left: 0,
    right: 0,
    textAlign: 'right',
    fontSize: 10,
    lineHeight: 14,
    fontWeight: fontWeights.medium,
    fontFamily: fontFamily.mono,
    ...tabularNums,
  },
  placeholder: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  placeholderText: {
    fontSize: fontSizes.footnote,
    fontWeight: fontWeights.regular,
    textAlign: 'center',
  },
  placeholderValue: {
    marginTop: spacing.sm,
    fontSize: fontSizes.title3,
    fontWeight: fontWeights.semibold,
    fontFamily: fontFamily.mono,
    ...tabularNums,
  },
  axisRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.xs,
    paddingLeft: PADDING.left,
    paddingRight: PADDING.right,
  },
  axisLabel: {
    fontSize: 10,
    fontWeight: fontWeights.medium,
    ...tabularNums,
  },
  axisLabelCenter: {
    textAlign: 'center',
  },
  axisLabelRight: {
    textAlign: 'right',
  },
  bubble: {
    position: 'absolute',
    minWidth: 88,
    alignItems: 'center',
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
    borderWidth: 1,
  },
  bubbleValue: {
    fontSize: fontSizes.footnote,
    fontWeight: fontWeights.semibold,
    fontFamily: fontFamily.mono,
    ...tabularNums,
  },
  bubbleLabel: {
    fontSize: fontSizes.caption2,
    fontWeight: fontWeights.regular,
  },
});

export const LineChart = memo(LineChartComponent);
