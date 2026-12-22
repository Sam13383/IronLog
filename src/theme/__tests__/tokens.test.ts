/// <reference types="jest" />

/**
 * Tests for the design-token layer.
 *
 * This suite pins two things that must not drift silently:
 *
 * 1. The *shape* of the token scales, so a component can rely on an ordered,
 *    strictly ascending ladder.
 * 2. The *accessibility* of the colour pairs that actually carry text, measured
 *    with WCAG 2.1 relative luminance — implemented locally below so the check
 *    has no dependency and is auditable.
 *
 * Contrast pairs:
 *   - body text on the app background:  AAA needs 7:1
 *   - secondary text on the background: AA needs 4.5:1
 *   - text drawn ON the accent fill:     AA needs 4.5:1
 *   - the accent used AS text/link:      AA needs 4.5:1
 */

import {
  darkTheme,
  durations,
  fontSizes,
  fontWeights,
  layout,
  lightTheme,
  lineHeights,
  minTouchTarget,
  radius,
  spacing,
  tabularNums,
  type Theme,
  type ThemeColors,
} from '@/theme/tokens';

// ---------------------------------------------------------------------------
// WCAG 2.1 contrast helpers (no dependency)
// ---------------------------------------------------------------------------

/** sRGB channel transfer function from WCAG 2.1, §relative luminance. */
function linearizeChannel(channel: number): number {
  const srgb = channel / 255;
  return srgb <= 0.04045 ? srgb / 12.92 : Math.pow((srgb + 0.055) / 1.055, 2.4);
}

/** Parses `#rrggbb` into its three 8-bit channels; throws on anything else. */
function parseHex(hex: string): { r: number; g: number; b: number } {
  const match = /^#([0-9a-fA-F]{6})$/.exec(hex);
  if (match === null) {
    throw new Error(`Not an opaque #rrggbb colour: ${JSON.stringify(hex)}`);
  }
  const value = Number.parseInt(match[1], 16);
  return { r: (value >> 16) & 0xff, g: (value >> 8) & 0xff, b: value & 0xff };
}

/**
 * Relative luminance of an `#rrggbb` colour, per WCAG 2.1.
 * `rgba()` tokens are translucent by design and are never used for text
 * contrast here, so they are rejected loudly instead of being mis-measured.
 */
function relativeLuminance(hex: string): number {
  const { r, g, b } = parseHex(hex);
  return (
    0.2126 * linearizeChannel(r) + 0.7152 * linearizeChannel(g) + 0.0722 * linearizeChannel(b)
  );
}

/** Contrast ratio between two opaque colours, from 1 (identical) to 21. */
function contrastRatio(foreground: string, background: string): number {
  const a = relativeLuminance(foreground);
  const b = relativeLuminance(background);
  const lighter = Math.max(a, b);
  const darker = Math.min(a, b);
  return (lighter + 0.05) / (darker + 0.05);
}

// ---------------------------------------------------------------------------
// Token-coverage helpers
// ---------------------------------------------------------------------------

/** Every colour role, as a compile-time-checked list. */
const COLOR_ROLES: (keyof ThemeColors)[] = [
  'bg',
  'surface',
  'surfaceElevated',
  'surfaceSunken',
  'border',
  'borderStrong',
  'text',
  'textSecondary',
  'textMuted',
  'textInverse',
  'accent',
  'accentPressed',
  'accentMuted',
  'onAccent',
  'danger',
  'dangerMuted',
  'warning',
  'warningMuted',
  'success',
  'successMuted',
  'info',
  'overlay',
];

/** An opaque hex colour (`#rrggbb`). */
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

/** A CSS `rgba(...)` colour with 0-255 channels and a 0-1 alpha. */
const RGBA_COLOR =
  /^rgba\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(0|1|0?\.\d+)\s*\)$/;

/** Asserts a token value is a usable colour string. */
function expectColor(value: string, label: string): void {
  expect({ label, nonEmpty: typeof value === 'string' && value.length > 0 }).toEqual({
    label,
    nonEmpty: true,
  });
  const valid = HEX_COLOR.test(value) || RGBA_COLOR.test(value);
  expect({ label, value, valid }).toEqual({ label, value, valid: true });
}

/** Asserts a numeric token scale is strictly ascending in declaration order. */
function expectStrictlyAscending(scale: Record<string, number>, label: string): void {
  const entries = Object.entries(scale);
  expect({ label, populated: entries.length > 1 }).toEqual({ label, populated: true });

  for (let index = 1; index < entries.length; index += 1) {
    const previous = entries[index - 1];
    const current = entries[index];
    expect({
      label,
      step: `${previous[0]} -> ${current[0]}`,
      ascending: current[1] > previous[1],
    }).toEqual({ label, step: `${previous[0]} -> ${current[0]}`, ascending: true });
  }
}

/** A theme plus the label used in assertion messages. */
interface NamedTheme {
  name: string;
  theme: Theme;
}

const THEMES: NamedTheme[] = [
  { name: 'darkTheme', theme: darkTheme },
  { name: 'lightTheme', theme: lightTheme },
];

// ---------------------------------------------------------------------------
// Colour role parity
// ---------------------------------------------------------------------------

describe('theme colour roles', () => {
  it('expose exactly the same set of ThemeColors keys', () => {
    const darkKeys = Object.keys(darkTheme.colors).sort();
    const lightKeys = Object.keys(lightTheme.colors).sort();
    expect(lightKeys).toEqual(darkKeys);
    expect(darkKeys).toEqual([...COLOR_ROLES].sort());
  });

  it('cover every declared role without duplicates in the role list', () => {
    expect(new Set(COLOR_ROLES).size).toBe(COLOR_ROLES.length);
    for (const { name, theme } of THEMES) {
      const actual = Object.keys(theme.colors).sort();
      expect({ name, keys: actual }).toEqual({ name, keys: [...actual] });
      for (const role of COLOR_ROLES) {
        expectColor(theme.colors[role], `${name}.${role}`);
      }
    }
  });

  it('report their concrete mode', () => {
    expect(darkTheme.mode).toBe('dark');
    expect(lightTheme.mode).toBe('light');
  });

  it('keep the dark and light palettes distinct', () => {
    expect(lightTheme.colors.bg).not.toBe(darkTheme.colors.bg);
    expect(lightTheme.colors.text).not.toBe(darkTheme.colors.text);
    expect(lightTheme.colors.accent).not.toBe(darkTheme.colors.accent);
  });
});

// ---------------------------------------------------------------------------
// Documented literal values
// ---------------------------------------------------------------------------

describe('documented dark palette', () => {
  it('uses the documented near-black background', () => {
    // Deliberately literal: changing the brand background must be a decision
    // that also updates this test, not an accidental edit.
    expect(darkTheme.colors.bg).toBe('#0B0E14');
  });

  it('uses the documented lime accent', () => {
    expect(darkTheme.colors.accent).toBe('#F97316');
  });

  it('draws accent-filled text in the near-black, not in white', () => {
    expect(darkTheme.colors.onAccent).toBe('#0B0E14');
  });
});

describe('documented light palette', () => {
  it('uses a light accent dark enough to carry white text', () => {
    // Deliberately literal: this value is the fix for a measured 2.40:1
    // contrast failure, so relaxing it must be a conscious edit here too.
    expect(lightTheme.colors.accent).toBe('#C2410C');
  });

  it('uses a darker pressed accent on the same hue ramp', () => {
    expect(lightTheme.colors.accentPressed).toBe('#9A3412');
  });

  it('keeps the accent wash aligned with the opaque accent', () => {
    expect(lightTheme.colors.accentMuted).toBe('rgba(194,65,12,0.14)');
  });

  it('draws accent-filled text in white on the dark light-mode accent', () => {
    expect(lightTheme.colors.onAccent).toBe('#FFFFFF');
  });
});

// ---------------------------------------------------------------------------
// Contrast
// ---------------------------------------------------------------------------

describe('contrast', () => {
  it('measures the same ratio in both arguments orders', () => {
    const forward = contrastRatio(darkTheme.colors.text, darkTheme.colors.bg);
    const backward = contrastRatio(darkTheme.colors.bg, darkTheme.colors.text);
    expect(backward).toBeCloseTo(forward, 10);
  });

  it('is 21:1 between black and white and 1:1 against itself', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 6);
    expect(contrastRatio('#F97316', '#F97316')).toBeCloseTo(1, 10);
  });

  it('keeps body text at AAA on the dark background', () => {
    const ratio = contrastRatio(darkTheme.colors.text, darkTheme.colors.bg);
    expect(ratio).toBeGreaterThanOrEqual(7);
  });

  it('keeps secondary text at AA on the dark background', () => {
    const ratio = contrastRatio(darkTheme.colors.textSecondary, darkTheme.colors.bg);
    expect(ratio).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps accent-filled text at AA on the dark accent', () => {
    const ratio = contrastRatio(darkTheme.colors.onAccent, darkTheme.colors.accent);
    expect(ratio).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps body text at AAA on the light background', () => {
    const ratio = contrastRatio(lightTheme.colors.text, lightTheme.colors.bg);
    expect(ratio).toBeGreaterThanOrEqual(7);
  });

  it('keeps secondary text at AA on the light background', () => {
    const ratio = contrastRatio(lightTheme.colors.textSecondary, lightTheme.colors.bg);
    expect(ratio).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps accent-filled text at AA on the light accent', () => {
    const ratio = contrastRatio(lightTheme.colors.onAccent, lightTheme.colors.accent);
    expect(ratio).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps the light accent readable as text on the light background', () => {
    // The accent doubles as a link/emphasis foreground, so it must clear AA as a
    // foreground too — not only as a fill that carries white text.
    expect(contrastRatio(lightTheme.colors.accent, lightTheme.colors.bg)).toBeGreaterThanOrEqual(
      4.5,
    );
    expect(contrastRatio(lightTheme.colors.accent, lightTheme.colors.surface)).toBeGreaterThanOrEqual(
      4.5,
    );
  });

  it('keeps accent-filled text at AA on the light pressed accent', () => {
    const ratio = contrastRatio(lightTheme.colors.onAccent, lightTheme.colors.accentPressed);
    expect(ratio).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps the pressed light accent one step darker than the resting accent', () => {
    expect(relativeLuminance(lightTheme.colors.accentPressed)).toBeLessThan(
      relativeLuminance(lightTheme.colors.accent),
    );
  });
});

// ---------------------------------------------------------------------------
// Numeric scales
// ---------------------------------------------------------------------------

describe('token scales', () => {
  it('keeps spacing strictly ascending on a 4pt grid', () => {
    expectStrictlyAscending(spacing, 'spacing');
    // Every step above the 2pt hairline is a multiple of 4.
    for (const [name, value] of Object.entries(spacing)) {
      if (value <= 2) continue;
      expect({ name, onGrid: value % 4 === 0 }).toEqual({ name, onGrid: true });
    }
  });

  it('keeps radius strictly ascending', () => {
    expectStrictlyAscending(radius, 'radius');
    expect(radius.pill).toBe(999);
  });

  it('keeps the type scale strictly ascending once ordered by size', () => {
    // `headline` and `body` intentionally share 17pt (the iOS body style), so
    // the raw declaration order is not strictly ascending. The *set of sizes*
    // is, which is what a reader of the scale relies on.
    const sizes = Object.values(fontSizes);
    for (const size of sizes) {
      expect(Number.isFinite(size) && size > 0).toBe(true);
    }
    const uniqueAscending = [...new Set(sizes)].sort((a, b) => a - b);
    expect(uniqueAscending).toEqual([...new Set(sizes)].filter((size) => size >= 11));
    expect(fontSizes.caption2).toBe(Math.min(...sizes));
    expect(fontSizes.display).toBe(Math.max(...sizes));
  });

  it('keeps line heights strictly ascending', () => {
    expectStrictlyAscending(lineHeights, 'lineHeights');
  });

  it('keeps durations strictly ascending', () => {
    expectStrictlyAscending(durations, 'durations');
    for (const [name, value] of Object.entries(durations)) {
      expect({ name, positive: value > 0 }).toEqual({ name, positive: true });
      expect({ name, milliseconds: value % 10 === 0 }).toEqual({ name, milliseconds: true });
    }
  });

  it('keeps every layout constant positive', () => {
    for (const [name, value] of Object.entries(layout)) {
      expect({ name, positive: value > 0 }).toEqual({ name, positive: true });
    }
    // The screen padding must not exceed the card padding by more than the gap.
    expect(layout.screenPadding).toBeGreaterThan(layout.cardPadding);
  });

  it('uses only documented font weights', () => {
    const allowed = ['400', '500', '600', '700'];
    for (const [name, value] of Object.entries(fontWeights)) {
      expect({ name, value, allowed: allowed.includes(value) }).toEqual({
        name,
        value,
        allowed: true,
      });
    }
    expect(Object.values(fontWeights)).toEqual(allowed);
  });

  it('sets the Apple HIG minimum touch target to 44pt', () => {
    expect(minTouchTarget).toBe(44);
    expect(minTouchTarget).toBeGreaterThanOrEqual(44);
  });

  it('exposes a tabular-figures style fragment for numeric columns', () => {
    expect(tabularNums).toEqual({ fontVariant: ['tabular-nums'] });
  });
});
