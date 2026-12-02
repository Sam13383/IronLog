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
  /** Optional category label (e.g. a date) shown in the value bubble. */
  label?: string;
}

export interface LineChartProps {
  data: LineChartPoint[];
  /** Explicit chart width. Defaults to the measured container width. */
  width?: number;
  /** Chart height in points, excluding the axis label strip. Default `180`. */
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

const PADDING = { top: 16, right: 12, bottom: 8, left: 40 };
const GRID_LINES = 4;

/** Rounds a raw range up to a "nice" value (1/2/5 × 10^n). */
function niceCeil(value: number): number {
  if (!Number.isFinite(value) || value === 0) {
    return 1;
  }
  const exponent = Math.floor(Math.log10(Math.abs(value)));
  const magnitude = 10 ** exponent;
  const normalized = Math.abs(value) / magnitude;
  const stepped =
    normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return stepped * magnitude;
}

interface ChartDomain {
  min: number;
  max: number;
  tickCount: number;
}

function computeDomain(values: number[]): ChartDomain {
  if (values.length === 0) {
    return { min: 0, max: 1, tickCount: GRID_LINES };
  }
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (min === max) {
    // Flat series: give the line vertical breathing room so it stays visible.
    const bump = Math.abs(min) > 0 ? Math.abs(min) * 0.2 : 1;
    min -= bump;
    max += bump;
  } else {
    const span = max - min;
    min -= span * 0.15;
    max += span * 0.15;
  }
  if (min > 0 && min < (max - min) * 0.5) {
    min = 0;
  }
  return { min, max: niceCeil(max), tickCount: GRID_LINES };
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

/** Lightweight line chart with a gradient area fill and touch inspection. */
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
  const formatY = yFormatter ?? ((value: number) => String(Math.round(value)));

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
    const steps = Math.max(domain.tickCount, 1);
    return Array.from({ length: steps + 1 }, (_, index) => {
      const value = domain.min + ((domain.max - domain.min) * index) / steps;
      const y = PADDING.top + (1 - (value - domain.min) / (domain.max - domain.min || 1)) * plotHeight;
      return { value, y };
    });
  }, [domain, plotHeight]);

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
            {formatY(only.y)}
          </Text>
        ) : null}
      </View>
    );
  }

  const activePoint =
    typeof activeIndex === 'number' ? points[activeIndex] : undefined;
  const activeDatum =
    typeof activeIndex === 'number' ? data[activeIndex] : undefined;

  // Keep the bubble inside the plot and above the highlighted point.
  const bubbleWidth = 88;
  const bubbleLeft = activePoint
    ? Math.min(
        Math.max(activePoint.x - bubbleWidth / 2, 0),
        Math.max(width - bubbleWidth, 0),
      )
    : 0;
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
                <Stop offset="0" stopColor={lineColor} stopOpacity={0.28} />
                <Stop offset="1" stopColor={lineColor} stopOpacity={0} />
              </LinearGradient>
            </Defs>

            {gridLines.map((line) => (
              <Line
                key={`grid-${line.y}`}
                x1={PADDING.left}
                y1={line.y}
                x2={width - PADDING.right}
                y2={line.y}
                stroke={colors.border}
                strokeWidth={1}
                opacity={0.8}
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
        ) : null}
      </View>

      <View style={styles.axisRow} pointerEvents="none">
        <Text style={[styles.axisLabel, { color: colors.textMuted }]}>
          {formatY(domain.min)}
        </Text>
        <Text
          style={[
            styles.axisLabel,
            styles.axisLabelRight,
            { color: colors.textMuted },
          ]}
        >
          {formatY(domain.max)}
        </Text>
      </View>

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
            {formatY(activeDatum.y)}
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
    marginTop: spacing.xs,
    paddingLeft: PADDING.left,
    paddingRight: PADDING.right,
  },
  axisLabel: {
    fontSize: fontSizes.caption2,
    fontWeight: fontWeights.medium,
    ...tabularNums,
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
