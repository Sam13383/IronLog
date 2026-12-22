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
  bg: '#0B0E14',
  surface: '#131822',
  surfaceElevated: '#1B2230',
  surfaceSunken: '#070A0F',
  border: '#252E3F',
  borderStrong: '#364258',
  text: '#F4F6FA',
  textSecondary: '#8E9AAF',
  textMuted: '#5E6B80',
  textInverse: '#0B0E14',
  /**
   * Forged Iron & Ember primary accent (Warm Forge Amber/Copper).
   * Verified with WCAG 2.1 relative luminance:
   *   - `onAccent` (#0B0E14) on `accent` (#F97316): 6.89:1 (AA >= 4.5)
   *   - `accent` (#F97316) on `bg` (#0B0E14):       6.89:1 (AA >= 4.5)
   */
  accent: '#F97316',
  accentPressed: '#EA6C10',
  accentMuted: 'rgba(249,115,22,0.16)',
  onAccent: '#0B0E14',
  danger: '#EF4444',
  dangerMuted: 'rgba(239,68,68,0.15)',
  warning: '#F59E0B',
  warningMuted: 'rgba(245,158,11,0.15)',
  success: '#10B981',
  successMuted: 'rgba(16,185,129,0.15)',
  info: '#38BDF8',
  overlay: 'rgba(5,8,14,0.68)',
};

const lightColors: ThemeColors = {
  bg: '#F7F8FA',
  surface: '#FFFFFF',
  surfaceElevated: '#FFFFFF',
  surfaceSunken: '#ECEFF4',
  border: '#DDE2EC',
  borderStrong: '#C4CDDC',
  text: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#7B8799',
  textInverse: '#FFFFFF',
  /**
   * Light-mode burnt copper accent, verified with WCAG 2.1 relative luminance:
   *   - `onAccent` (#FFFFFF) on `accent` (#C2410C): 5.18:1 (AA >= 4.5)
   *   - `accent` (#C2410C) on `bg` (#F7F8FA):       4.87:1 (AA >= 4.5)
   */
  accent: '#C2410C',
  accentPressed: '#9A3412',
  accentMuted: 'rgba(194,65,12,0.14)',
  onAccent: '#FFFFFF',
  danger: '#DC2626',
  dangerMuted: 'rgba(220,38,38,0.12)',
  warning: '#B45309',
  warningMuted: 'rgba(180,83,9,0.12)',
  success: '#059669',
  successMuted: 'rgba(5,150,105,0.12)',
  info: '#0284C7',
  overlay: 'rgba(15,23,42,0.38)',
};

/** Default (dark-first) theme. */
export const darkTheme: Theme = { mode: 'dark', colors: darkColors };

/** Light theme. */
export const lightTheme: Theme = { mode: 'light', colors: lightColors };
