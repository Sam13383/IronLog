import { memo, useEffect, useState, type ReactNode } from 'react';
import { Animated, Easing, type ViewStyle } from 'react-native';

import { durations } from '@/theme';

import { useReduceMotion } from './useReduceMotion';

export interface FadeInProps {
  children: ReactNode;
  /** Delay before the animation starts, in ms. Default `0`. */
  delay?: number;
  /** Animation duration in ms. Default `durations.base`. */
  duration?: number;
  /** Vertical travel distance in points. Default `12`. */
  offset?: number;
  style?: ViewStyle;
}

/** Upper bound on waiting for the Reduce Motion query before animating anyway. */
const QUERY_TIMEOUT_MS = 200;

/**
 * Fades and lifts its children into place on mount. Skips the animation
 * entirely when the OS "Reduce Motion" setting is enabled.
 */
function FadeInComponent({
  children,
  delay = 0,
  duration = durations.base,
  offset = 12,
  style,
}: FadeInProps) {
  // The animated value is created once, through a lazy state initialiser, so it
  // never changes identity between renders and is never read off a ref during
  // render. `setProgress` is unused: the value is mutated through its own
  // animation API.
  const [progress] = useState(() => new Animated.Value(0));
  const { reduceMotion, resolved } = useReduceMotion();
  const [timedOut, setTimedOut] = useState(false);

  // Safety net: never leave content invisible if the accessibility query hangs
  // or is unimplemented on the current platform.
  useEffect(() => {
    const fallback = setTimeout(() => {
      setTimedOut(true);
    }, QUERY_TIMEOUT_MS);
    return () => {
      clearTimeout(fallback);
    };
  }, []);

  const measured = resolved || timedOut;

  useEffect(() => {
    if (!measured) {
      return;
    }
    if (reduceMotion) {
      progress.setValue(1);
      return;
    }
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration,
      delay,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start();
    return () => {
      animation.stop();
    };
  }, [measured, reduceMotion, progress, duration, delay]);

  if (reduceMotion) {
    return <>{children}</>;
  }

  const translateY = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [offset, 0],
  });

  return (
    <Animated.View
      style={[style, { opacity: progress, transform: [{ translateY }] }]}
    >
      {children}
    </Animated.View>
  );
}

export const FadeIn = memo(FadeInComponent);
