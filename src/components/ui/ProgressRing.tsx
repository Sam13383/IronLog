import { memo, useEffect, useState, type ReactNode } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { durations, useTheme } from '@/theme';

import { useReduceMotion } from './useReduceMotion';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

export interface ProgressRingProps {
  /** Outer diameter in points. Default `64`. */
  size?: number;
  /** Track + progress stroke width. Default `6`. */
  strokeWidth?: number;
  /** Completion in the 0..1 range; clamped, out-of-range values are ignored. */
  progress: number;
  /** Progress stroke colour. Defaults to the theme accent. */
  color?: string;
  /** Track colour. Defaults to the theme border. */
  trackColor?: string;
  /** Centered content, e.g. a percentage label. */
  children?: ReactNode;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(Math.max(value, 0), 1);
}

/**
 * Circular progress indicator drawn with `react-native-svg`.
 * The dash offset is driven by a core `Animated.Value`, so no gesture or
 * reanimated dependency is required.
 */
function ProgressRingComponent({
  size = 64,
  strokeWidth = 6,
  progress,
  color,
  trackColor,
  children,
}: ProgressRingProps) {
  const theme = useTheme();
  const strokeColor = color ?? theme.colors.accent;
  const track = trackColor ?? theme.colors.border;

  const radius = Math.max((size - strokeWidth) / 2, 0);
  const circumference = 2 * Math.PI * radius;
  const target = clamp01(progress);

  // One stable `Animated.Value` per mount, created by a lazy state initialiser
  // so it is never read off a ref during render. Its initial value is the first
  // target; every later change is driven by the effect below.
  const [animated] = useState(() => new Animated.Value(target));
  const { reduceMotion } = useReduceMotion();

  useEffect(() => {
    if (reduceMotion) {
      // The arc's sweep is decorative; with Reduce Motion on it must land on the
      // new value immediately instead of animating the countdown.
      animated.setValue(target);
      return;
    }
    Animated.timing(animated, {
      toValue: target,
      duration: durations.slow,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [animated, target, reduceMotion]);

  const strokeDashoffset = animated.interpolate({
    inputRange: [0, 1],
    outputRange: [circumference, 0],
  });

  return (
    <View
      style={[styles.container, { width: size, height: size }]}
      accessible={false}
    >
      <Svg width={size} height={size}>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={track}
          strokeWidth={strokeWidth}
          fill="none"
        />
        <AnimatedCircle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeDasharray={[circumference, circumference]}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="round"
          fill="none"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      {children ? <View style={styles.center}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  center: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export const ProgressRing = memo(ProgressRingComponent);
