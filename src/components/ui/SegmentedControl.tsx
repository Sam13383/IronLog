import { memo, useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type ScrollViewInstance,
} from 'react-native';

import {
  durations,
  fontSizes,
  fontWeights,
  minTouchTarget,
  radius,
  spacing,
  useTheme,
} from '@/theme';

import { useReduceMotion } from './useReduceMotion';

const CONTAINER_PADDING = 4;
const SEGMENT_PADDING_H = spacing.lg;

export interface SegmentedControlOption {
  label: string;
  value: string;
}

export interface SegmentedControlProps {
  options: SegmentedControlOption[];
  value: string;
  onChange: (value: string) => void;
}

interface SegmentLayout {
  x: number;
  width: number;
}

/**
 * iOS-style pill segmented control. Segments size to their labels and the
 * strip scrolls horizontally when it overflows; the selection pill slides
 * between segments with a core `Animated` transform.
 */
function SegmentedControlComponent({
  options,
  value,
  onChange,
}: SegmentedControlProps) {
  const theme = useTheme();
  const { colors } = theme;

  const selectedIndex = Math.max(
    options.findIndex((option) => option.value === value),
    0,
  );

  const [layouts, setLayouts] = useState<SegmentLayout[]>([]);
  const scrollRef = useRef<ScrollViewInstance | null>(null);
  // The animation driver is created once through a lazy state initialiser so it
  // is a stable, render-safe value rather than a ref read during render. It is
  // seeded with the initial index and only mutated through `Animated`.
  const [progress] = useState(() => new Animated.Value(selectedIndex));

  const { reduceMotion } = useReduceMotion();

  useEffect(() => {
    if (reduceMotion) {
      // Snap to the target instead of sliding: the moving pill is a purely
      // decorative transition, so for a user who asked for less motion the
      // selection should simply be where they tapped.
      progress.setValue(selectedIndex);
      return;
    }
    Animated.timing(progress, {
      toValue: selectedIndex,
      duration: durations.base,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [progress, selectedIndex, reduceMotion]);

  const handleSegmentLayout = useCallback(
    (index: number, event: LayoutChangeEvent) => {
      const { x, width } = event.nativeEvent.layout;
      setLayouts((previous) => {
        const next = previous.slice();
        next[index] = { x, width };
        return next;
      });
    },
    [],
  );

  // Keep the active segment in view when the strip overflows.
  useEffect(() => {
    const layout = layouts[selectedIndex];
    if (!layout || !scrollRef.current) {
      return;
    }
    scrollRef.current.scrollTo({
      x: Math.max(layout.x - spacing.lg, 0),
      // Same reasoning as the pill: scrolling the strip is motion, so it jumps
      // rather than glides when the setting is on.
      animated: !reduceMotion,
    });
  }, [layouts, selectedIndex, reduceMotion]);

  const fillWidth = options.length > 0 && options.length <= 4;
  const ready = layouts.length === options.length && layouts.length > 0;

  const translateX = ready
    ? progress.interpolate({
        inputRange: options.map((_, index) => index),
        outputRange: layouts.map((layout) => layout.x),
        extrapolate: 'clamp',
      })
    : 0;

  const indicatorWidth = ready
    ? progress.interpolate({
        inputRange: options.map((_, index) => index),
        outputRange: layouts.map((layout) => layout.width),
        extrapolate: 'clamp',
      })
    : 0;

  return (
    <View
      style={[
        styles.track,
        { backgroundColor: colors.surfaceSunken, borderColor: colors.border },
      ]}
    >
      {/* The indicator lives inside the scroll content so it travels with the
          segments when the strip overflows. */}
      <ScrollView
        ref={scrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        bounces={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.scrollContent, fillWidth && styles.scrollContentFill]}
      >
        {ready ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.indicator,
              {
                backgroundColor: colors.surfaceElevated,
                borderColor: colors.borderStrong,
                width: indicatorWidth,
                transform: [{ translateX }],
              },
            ]}
          />
        ) : null}
        {options.map((option, index) => {
          const selected = index === selectedIndex;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="button"
              accessibilityLabel={option.label}
              accessibilityState={{ selected }}
              onPress={() => onChange(option.value)}
              onLayout={(event) => handleSegmentLayout(index, event)}
              style={({ pressed }) => [
                styles.segment,
                fillWidth && styles.segmentFill,
                pressed && !selected && styles.pressed,
              ]}
            >
              <Text
                numberOfLines={1}
                style={[
                  styles.label,
                  { color: selected ? colors.text : colors.textSecondary },
                  selected && styles.labelSelected,
                ]}
              >
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    borderRadius: radius.md,
    borderWidth: 1,
    padding: CONTAINER_PADDING,
    overflow: 'hidden',
  },
  indicator: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    borderRadius: radius.sm,
    borderWidth: 1,
  },
  scrollContent: {
    position: 'relative',
    alignItems: 'stretch',
  },
  scrollContentFill: {
    flexGrow: 1,
  },
  segment: {
    // The pressable *is* the segment, so it must itself reach 44pt. The previous
    // value subtracted the track's padding and border, which produced a 38pt
    // touch area no matter how large the surrounding track looked.
    minHeight: minTouchTarget,
    minWidth: minTouchTarget,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: SEGMENT_PADDING_H,
    zIndex: 1,
  },
  segmentFill: {
    flex: 1,
  },
  label: {
    fontSize: fontSizes.footnote,
    fontWeight: fontWeights.medium,
  },
  labelSelected: {
    fontWeight: fontWeights.semibold,
  },
  pressed: {
    opacity: 0.6,
  },
});

export const SegmentedControl = memo(SegmentedControlComponent);
