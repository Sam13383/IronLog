import { BlurView } from 'expo-blur';
import { GlassView, type GlassStyle } from 'expo-glass-effect';
import { memo, type ReactNode } from 'react';
import {
  StyleSheet,
  View,
  type StyleProp,
  type ViewProps,
  type ViewStyle,
} from 'react-native';

import { useTheme } from '@/theme';

import { canUseNativeLiquidGlass } from './glassCapabilities';
import { useReduceTransparency } from './useReduceTransparency';

export interface GlassSurfaceProps extends Omit<ViewProps, 'style'> {
  children?: ReactNode;
  /** Outer container style (layout, sizing, margins). Avoid `opacity < 1`. */
  style?: StyleProp<ViewStyle>;
  /** Inner content wrapper style (padding, flex direction, alignment). */
  contentStyle?: StyleProp<ViewStyle>;
  /**
   * Native Liquid Glass material style:
   * - `'regular'` (default): balanced frosted translucency for bars, sheets, controls.
   * - `'clear'`: lighter translucency for secondary chrome pills.
   * - `'none'`: disables glass and renders an opaque themed surface.
   */
  styleVariant?: GlassStyle;
  /** Optional tint colour (e.g. `theme.colors.accent` for prominent action pills). */
  tintColor?: string;
  /**
   * Explicit opt-in for iOS 26 native touch/pointer lensing feedback.
   * Only enable on interactive controls (buttons, pills). Default `false`.
   */
  interactive?: boolean;
  /** Corner radius applied to the glass surface and clipped cleanly. */
  borderRadius?: number;
  /** Adds subtle rim/elevation treatment in fallback and opaque modes. */
  elevated?: boolean;
  /**
   * Renders a hairline specular rim in fallback and opaque modes.
   * Default `true`. Set `false` when the parent already owns a divider (e.g. tab bar).
   */
  bordered?: boolean;
}

/**
 * Forged Iron & Ember fallback surface fills for platforms without native
 * iOS 26 Liquid Glass (iOS < 26, Android, web).
 */
const FALLBACK_SURFACE = {
  dark: {
    regular: 'rgba(19, 24, 34, 0.78)',
    regularElevated: 'rgba(27, 34, 48, 0.84)',
    clear: 'rgba(19, 24, 34, 0.56)',
    clearElevated: 'rgba(27, 34, 48, 0.66)',
    rim: 'rgba(244, 246, 250, 0.12)',
    rimElevated: 'rgba(244, 246, 250, 0.18)',
  },
  light: {
    regular: 'rgba(255, 255, 255, 0.82)',
    regularElevated: 'rgba(255, 255, 255, 0.90)',
    clear: 'rgba(255, 255, 255, 0.62)',
    clearElevated: 'rgba(255, 255, 255, 0.74)',
    rim: 'rgba(15, 23, 42, 0.09)',
    rimElevated: 'rgba(15, 23, 42, 0.14)',
  },
} as const;

/**
 * Cross-platform Liquid Glass surface primitive for IronLog.
 *
 * Rendering tiers:
 *  1. **Reduce Transparency ON** (or `styleVariant="none"`): opaque themed
 *     surface with crisp border for maximum legibility.
 *  2. **iOS 26+ native**: `GlassView` from `expo-glass-effect` with native
 *     lensing, optional `tintColor`, and opt-in `isInteractive`.
 *  3. **Fallback (iOS < 26, Android, web)**: `BlurView` + translucent Forged
 *     Iron & Ember fill + subtle hairline specular rim.
 *
 * Note: Per Apple's Liquid Glass guidelines, never apply `opacity < 1` to
 * `GlassSurface` or any ancestor view.
 */
function GlassSurfaceComponent({
  children,
  style,
  contentStyle,
  styleVariant = 'regular',
  tintColor,
  interactive = false,
  borderRadius,
  elevated = false,
  bordered = true,
  ...rest
}: GlassSurfaceProps) {
  const theme = useTheme();
  const reduceTransparency = useReduceTransparency();
  const nativeGlassAvailable = canUseNativeLiquidGlass();

  const radiusStyle: ViewStyle | undefined =
    borderRadius !== undefined
      ? { borderRadius, overflow: 'hidden' }
      : undefined;

  // Tier 1: Reduce Transparency ON or explicitly disabled ('none') -> opaque surface
  if (reduceTransparency || styleVariant === 'none') {
    const backgroundColor =
      tintColor ??
      (elevated ? theme.colors.surfaceElevated : theme.colors.surface);
    const borderColor = tintColor ?? theme.colors.borderStrong;

    return (
      <View
        {...rest}
        style={[
          radiusStyle,
          {
            backgroundColor,
            ...(bordered
              ? { borderWidth: StyleSheet.hairlineWidth, borderColor }
              : null),
          },
          style,
          contentStyle,
        ]}
      >
        {children}
      </View>
    );
  }

  // Tier 2: iOS 26+ native Liquid Glass
  if (nativeGlassAvailable) {
    return (
      <GlassView
        {...rest}
        glassEffectStyle={styleVariant}
        tintColor={tintColor}
        isInteractive={interactive}
        colorScheme={theme.mode}
        style={[radiusStyle, style, contentStyle]}
      >
        {children}
      </GlassView>
    );
  }

  // Tier 3: Frosted BlurView + Forged Iron & Ember tint + specular hairline rim
  const palette = FALLBACK_SURFACE[theme.mode];
  const overlayColor =
    tintColor ??
    (styleVariant === 'clear'
      ? elevated
        ? palette.clearElevated
        : palette.clear
      : elevated
        ? palette.regularElevated
        : palette.regular);

  const rimColor = tintColor
    ? theme.mode === 'dark'
      ? 'rgba(255, 255, 255, 0.22)'
      : 'rgba(255, 255, 255, 0.35)'
    : elevated
      ? palette.rimElevated
      : palette.rim;

  const blurIntensity = styleVariant === 'clear' ? 28 : elevated ? 55 : 44;

  return (
    <View
      {...rest}
      style={[
        styles.fallbackOuter,
        radiusStyle,
        bordered && {
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: rimColor,
        },
        style,
      ]}
    >
      <BlurView
        intensity={blurIntensity}
        tint={theme.mode === 'dark' ? 'dark' : 'light'}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
      <View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: overlayColor }]}
      />
      {contentStyle ? (
        <View style={contentStyle}>{children}</View>
      ) : (
        children
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fallbackOuter: {
    overflow: 'hidden',
  },
});

export const GlassSurface = memo(GlassSurfaceComponent);
