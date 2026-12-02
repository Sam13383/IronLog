/// <reference types="jest" />

import * as React from 'react';

import { GIRTH_SITES } from '@/domain/girth';
import type { MuscleBalanceRow } from '@/domain/muscleBalance';

// The barrel is the public surface of this folder, so the suite imports it the
// way a screen will — a broken re-export fails here rather than at the route.
import {
  BalanceRow,
  describeBalanceRow,
  FocusCard,
  HowToMeasureSheet,
  SignalBar,
  signalBarPercent,
  StrengthTierBadge,
} from '..';

/**
 * `react-test-renderer` is not installed (React 19 dropped it), so this suite
 * uses the same technique as `src/components/body/__tests__/BodyMap.test.tsx`:
 * render through `react-dom/server` and assert on the markup, which carries the
 * text the user sees and the `accessibilityLabel` a screen reader announces.
 *
 * Two mocks are needed for that to work outside a native host:
 *
 *  - `react-native-svg` (the arrow, chevron and sparkle icons), replaced with
 *    plain host nodes, exactly as the body-map suite does;
 *  - `react-native-safe-area-context`'s `useSafeAreaInsets`, which `Sheet` calls
 *    and which throws without a provider;
 *  - AsyncStorage, because `@/theme` reaches the storage-backed `ThemeProvider`
 *    through a static import (the body-map suite mocks it for the same reason).
 *
 * What this harness CANNOT do, stated rather than faked:
 *  - invoke `onPress`: a press needs the gesture responder system, so the
 *    "becomes a button" behaviour is asserted through the rendered
 *    `accessibilityRole`, not by firing the handler;
 *  - read back `accessibilityValue`: react-dom stringifies object-valued props,
 *    so the progressbar's `{ min: 0, max: 100, now }` arrives as
 *    "[object Object]". The number behind it is asserted through
 *    `signalBarPercent`, which is the exported function that produces `now`.
 */
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('react-native-svg', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const ReactActual = require('react') as typeof import('react');

  type MockProps = Record<string, unknown> & { children?: React.ReactNode };

  const makeNode = (tag: string) => {
    const Node = (props: MockProps): React.ReactElement =>
      ReactActual.createElement(
        tag,
        null,
        props['children'] === undefined
          ? null
          : (props['children'] as React.ReactNode),
      );
    return Node;
  };

  const Svg = makeNode('svg');
  return {
    __esModule: true,
    default: Svg,
    Svg,
    Path: makeNode('Path'),
    G: makeNode('G'),
    Circle: makeNode('Circle'),
    Rect: makeNode('Rect'),
  };
});

interface ServerRenderer {
  renderToStaticMarkup: (element: React.ReactElement) => string;
}

// eslint-disable-next-line @typescript-eslint/no-require-imports
const serverRenderer = require('react-dom/server') as ServerRenderer;

/**
 * Renders `element` to static markup. React DOM's warnings about React Native
 * props (`accessible`, `accessibilityValue`, …) are expected and silenced.
 */
function renderMarkup(element: React.ReactElement): string {
  const spy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  try {
    return serverRenderer.renderToStaticMarkup(element);
  } finally {
    spy.mockRestore();
  }
}

/** Occurrences of `needle` in `haystack`. Used where StrictMode may double up. */
function countOccurrences(haystack: string, needle: string): number {
  if (needle.length === 0) return 0;
  return haystack.split(needle).length - 1;
}

/**
 * A row with nothing measured, then overridden per test.
 *
 * `MuscleBalanceRow` has four optional signals and three required ones, so the
 * all-empty row is the honest base: every test states exactly which signals it
 * is about.
 */
function makeRow(overrides: Partial<MuscleBalanceRow> = {}): MuscleBalanceRow {
  return {
    slug: 'quadriceps',
    name: 'Quadriceps',
    volume: { avgWeeklySets: 0, last7Days: 0, band: 'none' },
    flags: [],
    status: 'no-data',
    ...overrides,
  };
}

/** A row carrying all four signals, used by the full-label case. */
const FULL_ROW = makeRow({
  strength: {
    tier: 4,
    liftKey: 'backSquat',
    liftName: 'Back Squat',
    exerciseId: 'exercise-1',
    ratio: 2.3,
    percentOfIntermediate: 153,
    confidence: 'high',
    fromOlderPR: false,
    achievedAtISO: '2026-01-05',
  },
  volume: { avgWeeklySets: 16, last7Days: 4, band: 'productive' },
  development: {
    changePct: 11,
    status: 'steady',
    basis: 'strength',
    exerciseCount: 2,
  },
  girth: { site: 'thigh', lastCm: 38 },
  status: 'on-track',
});

/**
 * A lagging row with two `action` flags and one `watch` flag: the shape the
 * chip tests are written against.
 */
const LAGGING_ROW = makeRow({
  volume: { avgWeeklySets: 3, last7Days: 1, band: 'minimal' },
  flags: [
    { key: 'under-trained', severity: 'action' },
    { key: 'side-imbalance', severity: 'action', detail: '1.2 cm left vs right' },
    { key: 'low-volume', severity: 'watch' },
  ],
  status: 'lagging',
});

describe('describeBalanceRow', () => {
  it('names every signal of a fully measured row, in reading order', () => {
    expect(describeBalanceRow(FULL_ROW, 'cm')).toBe(
      'Quadriceps, Advanced, 16.0 sets per week, up 11 percent, 38.0 cm, on track',
    );
  });

  it('states the volume and the missing standard when volume is all there is', () => {
    const row = makeRow({
      volume: { avgWeeklySets: 14.2, last7Days: 3, band: 'productive' },
      status: 'on-track',
    });

    const label = describeBalanceRow(row, 'cm');
    expect(label).toBe('Quadriceps, No standard, 14.2 sets per week, on track');
    // Nothing invented for the signals that do not exist.
    expect(label).not.toContain('percent');
    expect(label).not.toContain('cm');
  });

  it('says no data out loud rather than reading a row of zeros', () => {
    const row = makeRow({ slug: 'tibialis', name: 'Tibialis' });

    expect(describeBalanceRow(row, 'cm')).toBe(
      'Tibialis, No standard, no sets logged, no data',
    );
  });

  it('appends the action flags of a lagging row and omits the watch flag', () => {
    const label = describeBalanceRow(LAGGING_ROW, 'cm');

    expect(label).toBe(
      'Quadriceps, No standard, 3.0 sets per week, lagging. Under-trained. Side imbalance.',
    );
    expect(label).toContain('lagging');
    expect(label).toContain('Under-trained');
    // A watch flag is not an action item, and the row does not show it either.
    expect(label).not.toContain('Low volume');
  });

  it('labels a size trend in centimetres and a strength trend in percent', () => {
    const sizeRow = makeRow({
      development: { changePct: -0.5, status: 'stable', basis: 'girth', exerciseCount: 1 },
      girth: { site: 'thigh', lastCm: 38 },
      status: 'on-track',
    });

    const label = describeBalanceRow(sizeRow, 'cm');
    expect(label).toContain('down 0.5 cm');
    expect(label).toContain('38.0 cm');
    // The centimetre delta must never be spoken as a percentage.
    expect(label).not.toContain('percent');
  });
});

describe('BalanceRow', () => {
  it('renders the action flags as text chips and leaves watch and info flags out', () => {
    const markup = renderMarkup(<BalanceRow row={LAGGING_ROW} unit="cm" />);

    expect(markup).toContain('Under-trained');
    expect(markup).toContain('Side imbalance');
    expect(markup).not.toContain('Low volume');
    // The status is spelled out for a reader, not left to the dot colour.
    expect(markup).toContain('lagging');
    expect(markup).toContain('3.0 sets/wk');
  });

  it('is a static text element without a press handler and a button with one', () => {
    const staticMarkup = renderMarkup(<BalanceRow row={FULL_ROW} unit="cm" />);
    expect(staticMarkup).toContain('accessibilityRole="text"');
    expect(staticMarkup).not.toContain('accessibilityRole="button"');

    const pressableMarkup = renderMarkup(
      <BalanceRow row={FULL_ROW} unit="cm" onPress={() => undefined} />,
    );
    expect(pressableMarkup).toContain('accessibilityRole="button"');
    expect(pressableMarkup).toContain('Strength level: Advanced, 4 of 5');
  });

  it('collapses a third action flag into a count instead of growing the row', () => {
    const row = makeRow({
      flags: [
        { key: 'under-trained', severity: 'action' },
        { key: 'regressing', severity: 'action' },
        { key: 'side-imbalance', severity: 'action', detail: '1.4 cm left vs right' },
      ],
      status: 'lagging',
    });

    const markup = renderMarkup(<BalanceRow row={row} unit="cm" />);
    expect(markup).toContain('Under-trained');
    expect(markup).toContain('Regressing');
    expect(countOccurrences(markup, 'Side imbalance')).toBe(1); // the label only
    expect(markup).toContain('+1');
  });

  it('shows the tier pill only when a strength rating exists', () => {
    const withStrength = renderMarkup(<BalanceRow row={FULL_ROW} unit="cm" />);
    expect(withStrength).toContain('>Advanced<');

    const volumeOnly = renderMarkup(
      <BalanceRow
        row={makeRow({
          volume: { avgWeeklySets: 6, last7Days: 2, band: 'low' },
          status: 'on-track',
        })}
        unit="cm"
      />,
    );
    expect(volumeOnly).not.toContain('>Advanced<');
    expect(volumeOnly).toContain('6.0 sets/wk');
  });

  it('reads "No data yet" when the muscle has no signal at all', () => {
    const markup = renderMarkup(<BalanceRow row={makeRow()} unit="cm" />);
    expect(markup).toContain('No data yet');
  });
});

describe('StrengthTierBadge', () => {
  it('reads "No standard" and speaks the absence when no tier is given', () => {
    const markup = renderMarkup(<StrengthTierBadge />);

    expect(markup).toContain('>No standard<');
    expect(markup).toContain('No strength standard available');
    expect(markup).not.toContain('of 5');
  });

  it('spells the tier out and speaks its position on the ladder', () => {
    const markup = renderMarkup(<StrengthTierBadge tier={4} />);

    expect(markup).toContain('>Advanced<');
    expect(markup).toContain('Strength level: Advanced, 4 of 5');
  });

  it('accepts a label override and an optional tier number', () => {
    const overridden = renderMarkup(<StrengthTierBadge label="Unrated" />);
    expect(overridden).toContain('>Unrated<');
    expect(overridden).not.toContain('>No standard<');

    const numbered = renderMarkup(<StrengthTierBadge tier={2} showTierNumber />);
    expect(numbered).toContain('>Novice<');
    expect(numbered).toContain('>2/5<');

    // Off by default: the pill stays short in a list row.
    expect(renderMarkup(<StrengthTierBadge tier={2} />)).not.toContain('>2/5<');
  });
});

describe('SignalBar', () => {
  it('clamps its fill to 0..100 percent', () => {
    expect(signalBarPercent(0)).toBe(0);
    expect(signalBarPercent(0.42)).toBe(42);
    expect(signalBarPercent(1)).toBe(100);
    // Out of range, negative and non-finite input all collapse into the range.
    expect(signalBarPercent(1.7)).toBe(100);
    expect(signalBarPercent(-3)).toBe(0);
    expect(signalBarPercent(Number.NaN)).toBe(0);
    expect(signalBarPercent(Number.POSITIVE_INFINITY)).toBe(0);
  });

  it('renders one progressbar carrying the supplied label', () => {
    const markup = renderMarkup(
      <SignalBar
        accessibilityLabel="Percent of intermediate, 42"
        marker={0.5}
        tone="good"
        value={0.42}
      />,
    );

    expect(markup).toContain('Percent of intermediate, 42');
    expect(markup).toContain('accessibilityRole="progressbar"');
  });
});

describe('FocusCard', () => {
  it('states the positive empty state when nothing needs attention', () => {
    const markup = renderMarkup(<FocusCard rows={[]} unit="cm" />);

    expect(markup).toContain(
      'Nothing needs attention. Every group is trained and progressing.',
    );
  });

  it('ignores rows that only carry watch or info flags', () => {
    const watchOnly = makeRow({
      flags: [{ key: 'low-volume', severity: 'watch' }],
      status: 'on-track',
    });

    const markup = renderMarkup(<FocusCard rows={[watchOnly]} unit="cm" />);
    expect(markup).toContain('Nothing needs attention.');
  });

  it('renders at most three action rows, in the order the caller supplied', () => {
    const rows: MuscleBalanceRow[] = ['abs', 'chest', 'calves', 'biceps'].map((slug) =>
      makeRow({
        slug: slug as MuscleBalanceRow['slug'],
        name: slug,
        flags: [{ key: 'under-trained', severity: 'action' }],
        status: 'lagging',
      }),
    );

    const markup = renderMarkup(<FocusCard rows={rows} unit="cm" />);
    expect(markup).toContain('>abs<');
    expect(markup).toContain('>chest<');
    expect(markup).toContain('>calves<');
    // The fourth row is beyond the cap of three.
    expect(markup).not.toContain('>biceps<');
    expect(markup).not.toContain('Nothing needs attention');
  });
});

describe('HowToMeasureSheet', () => {
  it('lists all nine tape sites with their landmark and side marker', () => {
    const markup = renderMarkup(<HowToMeasureSheet visible onClose={() => undefined} />);

    expect(GIRTH_SITES).toHaveLength(9);
    for (const site of GIRTH_SITES) {
      // Loose count: a StrictMode render would emit every label twice.
      expect(countOccurrences(markup, `>${site.label}<`)).toBeGreaterThanOrEqual(1);
    }
    // Four of the nine sites are measured on both sides.
    expect(countOccurrences(markup, 'Both sides')).toBeGreaterThanOrEqual(4);
    expect(countOccurrences(markup, '>Neck<')).toBe(1);
  });

  it('teaches the protocol and the error band', () => {
    const markup = renderMarkup(<HowToMeasureSheet visible onClose={() => undefined} />);

    expect(markup).toContain('The protocol');
    expect(markup).toContain('Step 1. Measure at the same time of day');
    expect(markup).toContain('No clothing under the tape');
    expect(markup).toContain(
      'Tape measurements include muscle, fat, bone and water. Technical error is 0.5–1.0 cm, so smaller changes are noise.',
    );
    // The sheet owns the header role on its title.
    expect(markup).toContain('accessibilityRole="header"');
    expect(markup).toContain('How to measure');
  });
});
