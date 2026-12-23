import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { useTheme } from '@/theme';

export interface ScrollEdgeFadeProps {
  /** Width of the right-edge gradient in points. Default 28. */
  width?: number;
  /** Optional explicit background colour; defaults to `theme.colors.bg`. */
  color?: string;
}

/**
 * Subtle right-edge fade gradient overlaid on horizontally scrollable chip rows
 * so truncated trailing pills clearly read as scrollable.
 */
function ScrollEdgeFadeComponent({ width = 28, color }: ScrollEdgeFadeProps) {
  const { colors } = useTheme();
  const fadeColor = color ?? colors.bg;

  return (
    <View
      pointerEvents="none"
      accessible={false}
      style={[styles.overlay, { width }]}
    >
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id="scrollEdgeFade" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={fadeColor} stopOpacity="0" />
            <Stop offset="1" stopColor={fadeColor} stopOpacity="1" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#scrollEdgeFade)" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
  },
});

export const ScrollEdgeFade = memo(ScrollEdgeFadeComponent);
