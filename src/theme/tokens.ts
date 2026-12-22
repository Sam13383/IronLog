import { Platform, type TextStyle } from 'react-native';

/**
 * IronLog design tokens.
 *
 * The token layer is intentionally static: it never changes at runtime, so all
 * static layout values can live inside module-scope `StyleSheet.create` calls.
 * Only colours are dynamic and are always applied through `useTheme()`.
 */

/** Theme preference selected by the user (persisted). */
export type ThemeMode = 'dark' | 'light' | 'system';

/** Concrete colour role set for one resolved theme. */
export interface ThemeColors {
  bg: string;
  surface: string;
  surfaceElevated: string;
  surfaceSunken: string;
  border: string;
  borderStrong: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  textInverse: string;
  accent: string;
  accentPressed: string;
  accentMuted: string;
  onAccent: string;
  danger: string;
  dangerMuted: string;
  warning: string;
  warningMuted: string;
  success: string;
  successMuted: string;
  info: string;
  overlay: string;
}

/** A resolved theme: concrete mode plus its colour roles. */
export interface Theme {
  mode: 'dark' | 'light';
  colors: ThemeColors;
}

/** 4pt-based spacing scale. */
export const spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  huge: 44,
} as const;

/** Generous corner radii — soft, premium, never pill-ish unless `pill`. */
export const radius = {
  xs: 6,
  sm: 10,
  md: 14,
  lg: 18,
  xl: 24,
  pill: 999,
} as const;

/** Type scale following the iOS text-style ladder. */
export const fontSizes = {
  caption2: 11,
  caption: 12,
  footnote: 13,
  subhead: 15,
  body: 17,
  headline: 17,
  title3: 20,
  title2: 22,
  title: 28,
  largeTitle: 34,
  display: 40,
} as const;

/** Font weight ladder. These strings map directly to `TextStyle.fontWeight`. */
export const fontWeights = {
  regular: '400',
  medium: '500',
  semibold: '600',
  bold: '700',
} as const;

/**
 * Absolute line heights (in points) tuned for body-scale text.
 * For display/title sizes derive the line height from the font size instead.
 */
export const lineHeights = {
  tight: 20,
  normal: 24,
  relaxed: 28,
} as const;

/** Motion durations in milliseconds. */
export const durations = {
  fast: 140,
  base: 220,
  slow: 340,
} as const;

/** Apple HIG minimum hit area. Every interactive element must respect this. */
export const minTouchTarget = 44;

/** Screen-level layout constants. */
export const layout = {
  screenPadding: 20,
  cardPadding: 16,
  stackGap: 16,
  sectionGap: 28,
  tabBarHeight: 56,
} as const;

/**
 * Font family roles. `undefined` means "use the system font" (SF Pro on iOS,
 * Roboto on Android). `mono` is used for numeric columns so digits align.
 */
export const fontFamily: {
  regular: undefined;
  medium: undefined;
  semibold: undefined;
  bold: undefined;
  mono: string | undefined;
} = {
  regular: undefined,
  medium: undefined,
  semibold: undefined,
  bold: undefined,
  mono: Platform.select({ ios: 'Menlo', default: 'monospace' }),
};

/** Style fragment that forces tabular (fixed-width) numerals. */
export const tabularNums: TextStyle = { fontVariant: ['tabular-nums'] };

const darkColors: ThemeColors = {
  bg: '#0A0A0F',
  surface: '#121218',
  surfaceElevated: '#191922',
  surfaceSunken: '#05050A',
  border: '#24242F',
  borderStrong: '#35353F',
  text: '#F7F7FA',
  textSecondary: '#9A9AA8',
  textMuted: '#64646F',
  textInverse: '#0A0A0F',
  accent: '#C8FF00',
  accentPressed: '#B2E600',
  accentMuted: 'rgba(200,255,0,0.14)',
  onAccent: '#0A0A0F',
  danger: '#FF453A',
  dangerMuted: 'rgba(255,69,58,0.14)',
  warning: '#FF9F0A',
  warningMuted: 'rgba(255,159,10,0.14)',
  success: '#32D74B',
  successMuted: 'rgba(50,215,75,0.14)',
  info: '#0A84FF',
  overlay: 'rgba(0,0,0,0.6)',
};

const lightColors: ThemeColors = {
  bg: '#F7F7FA',
  surface: '#FFFFFF',
  surfaceElevated: '#FFFFFF',
  surfaceSunken: '#EFEFF3',
  border: '#E2E2E8',
  borderStrong: '#CFCFD8',
  text: '#0A0A0F',
  textSecondary: '#5A5A66',
  textMuted: '#8A8A96',
  textInverse: '#FFFFFF',
  /**
   * Light-mode lime accent, measured with the WCAG 2.1 relative-luminance
   * formula. `#547800` keeps the dark theme's lime hue (HSL 78.0 vs 78.6) and
   * full saturation, but sits at 23.5% lightness instead of 36.1% so white text
   * on it clears AA. Both directions this token is used in are verified:
   *
   *   - `onAccent` (#FFFFFF) on `accent` (#547800): 5.17:1  (AA >= 4.5)
   *   - `accent` (#547800) on `bg` (#F7F7FA) as text/link: 4.83:1  (AA >= 4.5)
   *
   * The previously documented `#7FB800` measured 2.40:1 for white-on-accent and
   * 2.24:1 as text on `bg`, i.e. it failed AA in both roles.
   */
  accent: '#547800',
  // One step darker along the same ramp (lightness 20.2%) for the pressed state:
  // 6.55:1 against `onAccent`, 6.12:1 against `bg`.
  accentPressed: '#476700',
  accentMuted: 'rgba(84,120,0,0.16)',
  onAccent: '#FFFFFF',
  danger: '#D70015',
  dangerMuted: 'rgba(215,0,21,0.12)',
  warning: '#B26A00',
  warningMuted: 'rgba(178,106,0,0.12)',
  success: '#1D8A34',
  successMuted: 'rgba(29,138,52,0.12)',
  info: '#0066CC',
  overlay: 'rgba(10,10,15,0.35)',
};

/** Default (dark-first) theme. */
export const darkTheme: Theme = { mode: 'dark', colors: darkColors };

/** Light theme. */
export const lightTheme: Theme = { mode: 'light', colors: lightColors };
