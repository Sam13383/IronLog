import * as Haptics from 'expo-haptics';
import { memo, useCallback, useEffect, useRef } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import {
  fontFamily,
  fontSizes,
  fontWeights,
  minTouchTarget,
  radius,
  spacing,
  tabularNums,
  useTheme,
} from '@/theme';

const BUTTON_SIZE = Math.max(56, minTouchTarget);
const REPEAT_DELAY_MS = 400;
const REPEAT_INTERVAL_MS = 120;

export interface StepperProps {
  value: number;
  onChange: (next: number) => void;
  /** Increment per tap. Default `1`. */
  step?: number;
  min?: number;
  max?: number;
  /**
   * Decimal places to round to. Defaults to `0` for integer steps and `1`
   * otherwise (so a 2.5 lb step keeps one decimal).
   */
  decimals?: number;
  /** Small suffix next to the value, e.g. "kg" or "lb". */
  unit?: string;
  /** Human name of the quantity, used for accessibility labels. */
  label?: string;
  /** Fire a haptic on every accepted change. Default `true`. */
  haptic?: boolean;
  style?: StyleProp<ViewStyle>;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function round(value: number, decimals: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/** Formats with the requested decimals, then trims a trailing ".0". */
function formatValue(value: number, decimals: number): string {
  const text = value.toFixed(decimals);
  return decimals > 0 && text.endsWith('0') ? text.replace(/\.?0+$/, '') : text;
}

type Direction = 1 | -1;

/**
 * The primary workout input control: a big minus / plus pair around a large
 * tabular value. Holding either button repeats, so long sets are fast to log.
 */
function StepperComponent({
  value,
  onChange,
  step = 1,
  min = -Infinity,
  max = Infinity,
  decimals,
  unit,
  label = 'value',
  haptic = true,
  style,
}: StepperProps) {
  const theme = useTheme();
  const { colors } = theme;

  const resolvedDecimals = decimals ?? (Number.isInteger(step) ? 0 : 1);

  // Keep the latest values reachable from async repeat timers.
  const stateRef = useRef({
    value,
    step,
    min,
    max,
    decimals: resolvedDecimals,
    onChange,
    haptic,
  });

  const delayRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const repeatedRef = useRef(false);

  const atMin = value <= min;
  const atMax = value >= max;

  const applyStep = useCallback((direction: Direction) => {
    const current = stateRef.current;
    const next = round(
      clamp(current.value + direction * current.step, current.min, current.max),
      current.decimals,
    );
    if (next === current.value) {
      return;
    }
    if (current.haptic) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {
        /* ignore — haptics unavailable (simulator, web, low power mode) */
      });
    }
    // Optimistically advance the ref so rapid repeats chain without waiting
    // for the parent to re-render and push the new value back down.
    stateRef.current = { ...current, value: next };
    current.onChange(next);
  }, []);

  useEffect(() => {
    stateRef.current = {
      value,
      step,
      min,
      max,
      decimals: resolvedDecimals,
      onChange,
      haptic,
    };
  }, [value, step, min, max, resolvedDecimals, onChange, haptic]);

  const clearTimers = useCallback(() => {
    if (delayRef.current !== null) {
      clearTimeout(delayRef.current);
      delayRef.current = null;
    }
    if (intervalRef.current !== null) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  const handlePressIn = useCallback(
    (direction: Direction) => {
      repeatedRef.current = false;
      clearTimers();
      delayRef.current = setTimeout(() => {
        intervalRef.current = setInterval(() => {
          repeatedRef.current = true;
          applyStep(direction);
        }, REPEAT_INTERVAL_MS);
      }, REPEAT_DELAY_MS);
    },
    [applyStep, clearTimers],
  );

  const handlePressOut = useCallback(() => {
    clearTimers();
  }, [clearTimers]);

  const handlePress = useCallback(
    (direction: Direction) => {
      // A press that already repeated on hold should not add an extra step.
      if (repeatedRef.current) {
        repeatedRef.current = false;
        return;
      }
      applyStep(direction);
    },
    [applyStep],
  );

  const decreaseLabel = `Decrease ${label}`;
  const increaseLabel = `Increase ${label}`;

  return (
    <View style={[styles.container, style]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={decreaseLabel}
        accessibilityState={{ disabled: atMin }}
        accessibilityValue={{
          min: Number.isFinite(min) ? min : undefined,
          max: Number.isFinite(max) ? max : undefined,
          now: value,
        }}
        onPressIn={() => handlePressIn(-1)}
        onPressOut={handlePressOut}
        onPress={() => handlePress(-1)}
        hitSlop={spacing.xs}
        style={({ pressed }) => [
          styles.button,
          {
            backgroundColor: colors.surfaceSunken,
            borderColor: colors.border,
          },
          atMin && styles.disabled,
          pressed && !atMin && styles.pressed,
        ]}
      >
        <View style={[styles.minusBar, { backgroundColor: colors.text }]} />
      </Pressable>

      <View
        style={styles.valueColumn}
        accessible
        accessibilityRole="text"
        accessibilityLabel={`${label} ${formatValue(value, resolvedDecimals)}${
          unit ? ` ${unit}` : ''
        }`}
        accessibilityValue={{
          min: Number.isFinite(min) ? min : undefined,
          max: Number.isFinite(max) ? max : undefined,
          now: value,
        }}
      >
        <View style={styles.valueRow}>
          <Text style={[styles.value, { color: colors.text }]}>
            {formatValue(value, resolvedDecimals)}
          </Text>
          {unit ? (
            <Text style={[styles.unit, { color: colors.textSecondary }]}>
              {unit}
            </Text>
          ) : null}
        </View>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={increaseLabel}
        accessibilityState={{ disabled: atMax }}
        accessibilityValue={{
          min: Number.isFinite(min) ? min : undefined,
          max: Number.isFinite(max) ? max : undefined,
          now: value,
        }}
        onPressIn={() => handlePressIn(1)}
        onPressOut={handlePressOut}
        onPress={() => handlePress(1)}
        hitSlop={spacing.xs}
        style={({ pressed }) => [
          styles.button,
          {
            backgroundColor: colors.accent,
            borderColor: colors.accent,
          },
          atMax && styles.disabled,
          pressed && !atMax && styles.pressed,
        ]}
      >
        <View style={styles.plusRow}>
          <View style={[styles.plusBar, { backgroundColor: colors.onAccent }]} />
          <View
            style={[
              styles.plusBar,
              styles.plusBarVertical,
              { backgroundColor: colors.onAccent },
            ]}
          />
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  button: {
    width: BUTTON_SIZE,
    height: BUTTON_SIZE,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  minusBar: {
    width: 20,
    height: 2,
    borderRadius: 1,
  },
  plusRow: {
    width: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plusBar: {
    position: 'absolute',
    width: 20,
    height: 2,
    borderRadius: 1,
  },
  plusBarVertical: {
    width: 2,
    height: 20,
  },
  valueColumn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  valueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  value: {
    fontSize: 32,
    lineHeight: 38,
    fontWeight: fontWeights.semibold,
    fontFamily: fontFamily.mono,
    ...tabularNums,
  },
  unit: {
    marginLeft: spacing.xs,
    fontSize: fontSizes.footnote,
    fontWeight: fontWeights.medium,
  },
  disabled: {
    opacity: 0.35,
  },
  pressed: {
    opacity: 0.7,
  },
});

export const Stepper = memo(StepperComponent);
