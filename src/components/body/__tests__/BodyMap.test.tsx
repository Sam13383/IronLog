/// <reference types="jest" />

import * as React from 'react';

import { MUSCLES, musclesForView, type BodySide, type MuscleSlug } from '@/domain/muscles';
import {
  LEVEL_COLORS,
  levelForDaysSince,
  levelForWeightedSets,
  type MuscleActivity,
  type MuscleLevel,
  type MuscleStatusSnapshot,
} from '@/domain/muscleStatus';

import {
  BodyMap,
  bodyMapAccessibilityLabel,
  bodyMapScale,
  levelForMuscle,
  resolvePressedMuscle,
} from '../BodyMap';
import { HeatmapLegend } from '../HeatmapLegend';
import { MuscleListFallback, recencyLabel } from '../MuscleListFallback';
import { NeglectedList, neglectedRecencyLabel } from '../NeglectedList';

/**
 * `react-test-renderer` is not installed (React 19 dropped it), so — exactly as
 * the library probe does — this suite renders through `react-dom/server` with
 * `react-native-svg` mocked, and asserts on the props the real component passed
 * down to each `<Path>`. That is the only way to see the actual colour
 * decisions rather than re-deriving them in the test.
 *
 * On top of the probe's technique this suite wraps the body-highlighter module
 * so the *exact* `onBodyPartPress` handler that `BodyMap` builds can be invoked
 * directly. That is what makes the decorative-slug guard testable at all:
 * decorative parts are hidden from the drawing, so their press handler does not
 * exist in the rendered output and the guard is otherwise unreachable.
 */

// `BodyMap` reaches the theme through `@/theme`, which pulls in the storage-backed
// `ThemeProvider`. The mock must be resolved with `jest.requireActual` inside the
// factory so Jest's hoisting rule is satisfied, exactly as the other suite that
// touches storage does.
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

type LibraryBodyProps = import('react-native-body-highlighter').BodyProps;

/** Props of the most recent `<Body>` render, so tests can drive its callbacks. */
const mockBodyPropsRef: { current: LibraryBodyProps | undefined } = { current: undefined };

jest.mock('react-native-body-highlighter', () => {
  const actual = jest.requireActual('react-native-body-highlighter') as {
    default: (props: LibraryBodyProps) => React.ReactElement;
  };
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const ReactActual = require('react') as typeof import('react');

  const Body = (props: LibraryBodyProps): React.ReactElement => {
    mockBodyPropsRef.current = props;
    return ReactActual.createElement(actual.default, props);
  };

  return { __esModule: true, default: Body, Body };
});

interface CapturedPath {
  readonly id: string | undefined;
  readonly fill: string | undefined;
}

const mockPaths: CapturedPath[] = [];

jest.mock('react-native-svg', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const ReactActual = require('react') as typeof import('react');

  type MockProps = Record<string, unknown> & { children?: React.ReactNode };

  const makeNode = (tag: string) => {
    const Node = (props: MockProps): React.ReactElement => {
      if (tag === 'Path') {
        mockPaths.push({
          id: typeof props['id'] === 'string' ? props['id'] : undefined,
          fill: typeof props['fill'] === 'string' ? props['fill'] : undefined,
        });
      }
      const children = props['children'];
      return ReactActual.createElement(
        tag,
        null,
        children === undefined ? null : (children as React.ReactNode),
      );
    };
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
 * Renders `element` and returns the `<Path>`s it produced, the markup of the
 * wrapper, and the props the component handed to the body highlighter.
 * `react-dom`'s DOM-prop warnings are silenced: React Native props such as
 * `accessible` are expected to be unknown to it.
 */
function renderBody(element: React.ReactElement): {
  paths: CapturedPath[];
  bodyProps: LibraryBodyProps;
  markup: string;
} {
  mockPaths.length = 0;
  mockBodyPropsRef.current = undefined;
  const spy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  let markup = '';
  try {
    markup = serverRenderer.renderToStaticMarkup(element);
  } finally {
    spy.mockRestore();
  }
  const bodyProps = mockBodyPropsRef.current;
  if (bodyProps === undefined) {
    throw new Error('BodyMap did not render the body highlighter');
  }
  return { paths: mockPaths.filter((path) => path.id !== undefined), bodyProps, markup };
}

/** Distinct fills applied to the paths of one slug. */
function fillsOf(paths: readonly CapturedPath[], id: string): string[] {
  const fills = paths.filter((path) => path.id === id).map((path) => path.fill);
  return Array.from(new Set(fills.filter((fill): fill is string => fill !== undefined)));
}

/**
 * Renders a component that has no SVG paths to inspect (the legend and the two
 * lists) and returns its markup. The draws are asserted as text, which is also
 * how a screen reader consumes them.
 */
function renderMarkup(element: React.ReactElement): string {
  const spy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  try {
    return serverRenderer.renderToStaticMarkup(element);
  } finally {
    spy.mockRestore();
  }
}

/** Distinct slugs that actually reached the SVG layer, sorted. */
function renderedSlugs(paths: readonly CapturedPath[]): string[] {
  return Array.from(new Set(paths.map((path) => path.id ?? ''))).sort();
}

/** Slugs that `BodyMap` put into the library's `data` array, sorted. */
function dataSlugs(bodyProps: LibraryBodyProps): string[] {
  return Array.from(
    new Set(bodyProps.data.map((part) => part.slug ?? '')),
  ).sort();
}

/** The 16 scored muscles, listed once so coverage assertions can be exhaustive. */
const ALL_SLUGS: readonly MuscleSlug[] = [
  'abs',
  'obliques',
  'lower-back',
  'chest',
  'upper-back',
  'trapezius',
  'deltoids',
  'biceps',
  'triceps',
  'forearm',
  'quadriceps',
  'hamstring',
  'gluteal',
  'adductors',
  'calves',
  'tibialis',
];

const DECORATIVE = ['head', 'hair', 'neck', 'hands', 'feet', 'ankles', 'knees'] as const;

/**
 * Builds a snapshot from a sparse override map. Every muscle not named in
 * `levels` starts at level 0 with no training history — which is also exactly
 * the "brand new install" shape the all-zero test needs.
 */
function snapshot(
  levels: Partial<Record<MuscleSlug, MuscleLevel>> = {},
  daysSince: Partial<Record<MuscleSlug, number>> = {},
): MuscleStatusSnapshot {
  const activityFor = (slug: MuscleSlug): MuscleActivity => {
    const level = levels[slug] ?? 0;
    const days = daysSince[slug];
    return {
      slug,
      weightedSets7d: level === 0 ? 0 : level * 3,
      lastTrainedISO: days === undefined ? undefined : '2024-01-01',
      daysSince: days,
      level,
      intensity: level + 1,
    };
  };

  const bySlug: Record<MuscleSlug, MuscleActivity> = {
    abs: activityFor('abs'),
    obliques: activityFor('obliques'),
    'lower-back': activityFor('lower-back'),
    chest: activityFor('chest'),
    'upper-back': activityFor('upper-back'),
    trapezius: activityFor('trapezius'),
    deltoids: activityFor('deltoids'),
    biceps: activityFor('biceps'),
    triceps: activityFor('triceps'),
    forearm: activityFor('forearm'),
    quadriceps: activityFor('quadriceps'),
    hamstring: activityFor('hamstring'),
    gluteal: activityFor('gluteal'),
    adductors: activityFor('adductors'),
    calves: activityFor('calves'),
    tibialis: activityFor('tibialis'),
  };

  return { bySlug, neglected: [] };
}

describe('BodyMap colouring', () => {
  it('pins the palette and thresholds the assertions below are written against', () => {
    // Literal hexes live here and only here; every other assertion reads
    // `LEVEL_COLORS`, so a palette edit cannot silently invalidate this suite.
    expect(LEVEL_COLORS[0]).toBe('#334155');
    expect(LEVEL_COLORS[1]).toBe('#7C4A2D');
    expect(LEVEL_COLORS[5]).toBe('#EF4444');
    expect(LEVEL_COLORS).toHaveLength(6);
    // Sanity: the scoring fixtures below assume these thresholds.
    expect(levelForWeightedSets(0)).toBe(0);
    expect(levelForWeightedSets(16)).toBe(5);
    expect(levelForDaysSince(0)).toBe(5);
  });

  it('paints every front-view muscle in the level-0 grey for an all-zero snapshot', () => {
    const { paths } = renderBody(<BodyMap status={snapshot()} side="front" />);

    for (const slug of musclesForView('front')) {
      expect(fillsOf(paths, slug)).toEqual([LEVEL_COLORS[0]]);
    }
    // Nothing escaped the palette: the asset's own #3f3f3f grey never appears,
    // which is only true because every slug was emitted.
    expect(Array.from(new Set(paths.map((path) => path.fill)))).toEqual([LEVEL_COLORS[0]]);
  });

  it('colours individual muscles from their own level (chest 5, abs 1)', () => {
    const { paths } = renderBody(
      <BodyMap status={snapshot({ chest: 5, abs: 1 })} side="front" />,
    );

    expect(fillsOf(paths, 'chest')).toEqual([LEVEL_COLORS[5]]);
    expect(fillsOf(paths, 'abs')).toEqual([LEVEL_COLORS[1]]);
    // A muscle left at level 0 stays grey rather than inheriting a neighbour's
    // colour — proof that each part is coloured individually.
    expect(fillsOf(paths, 'biceps')).toEqual([LEVEL_COLORS[0]]);
  });

  it('does not use `intensity`, so level 0 never has to map into the colors array', () => {
    const { bodyProps } = renderBody(<BodyMap status={snapshot()} side="front" />);
    expect(bodyProps.data.every((part) => part.intensity === undefined)).toBe(true);
    expect(bodyProps.data.every((part) => typeof part.color === 'string')).toBe(true);
  });

  it('emits a data entry and a rendered path for every muscle of the front view', () => {
    const expected = Array.from(musclesForView('front')).sort();
    const { paths, bodyProps } = renderBody(<BodyMap status={snapshot()} side="front" />);

    expect(expected).toHaveLength(12);
    expect(dataSlugs(bodyProps)).toEqual(expected);
    // The rendered ids equal the view's muscle set exactly: no non-decorative
    // slug of the asset is left without a colour, so none can fall back to grey.
    expect(renderedSlugs(paths)).toEqual(expected);
  });

  it('emits a data entry and a rendered path for every muscle of the back view', () => {
    const expected = Array.from(musclesForView('back')).sort();
    const { paths, bodyProps } = renderBody(<BodyMap status={snapshot()} side="back" />);

    expect(expected).toHaveLength(10);
    expect(dataSlugs(bodyProps)).toEqual(expected);
    expect(renderedSlugs(paths)).toEqual(expected);
    // `chest` is front-only; asking for the back view must not invent it.
    expect(renderedSlugs(paths)).not.toContain('chest');
  });

  it('renders each muscle of both views at its own level', () => {
    const sides: readonly BodySide[] = ['front', 'back'];

    for (const side of sides) {
      const levels: Partial<Record<MuscleSlug, MuscleLevel>> = {};
      musclesForView(side).forEach((slug, index) => {
        levels[slug] = (index % 6) as MuscleLevel;
      });
      const { paths } = renderBody(<BodyMap status={snapshot(levels)} side={side} />);

      for (const slug of musclesForView(side)) {
        const level = levels[slug] ?? 0;
        expect(fillsOf(paths, slug)).toEqual([LEVEL_COLORS[level]]);
      }
    }
  });
});

describe('BodyMap anatomy and presses', () => {
  it('hides every decorative landmark and passes the app surface as defaultFill', () => {
    const { paths, bodyProps } = renderBody(<BodyMap status={snapshot()} side="front" />);

    for (const slug of DECORATIVE) {
      expect(paths.some((path) => path.id === slug)).toBe(false);
    }
    expect(bodyProps.hiddenParts).toEqual(expect.arrayContaining([...DECORATIVE]));
    expect(typeof bodyProps.border).toBe('string');
    expect(bodyProps.border).not.toBe('none');
    expect(typeof bodyProps.defaultFill).toBe('string');
  });

  it('forwards a press on a muscle as a MuscleSlug', () => {
    const onMusclePress = jest.fn();
    const { bodyProps } = renderBody(
      <BodyMap status={snapshot()} side="front" onMusclePress={onMusclePress} />,
    );

    const press = bodyProps.onBodyPartPress;
    expect(typeof press).toBe('function');
    if (press === undefined) return;

    press({ slug: 'chest' }, undefined);
    expect(onMusclePress).toHaveBeenCalledTimes(1);
    expect(onMusclePress).toHaveBeenCalledWith('chest');

    press({ slug: 'quadriceps' }, 'left');
    expect(onMusclePress).toHaveBeenCalledTimes(2);
    expect(onMusclePress).toHaveBeenLastCalledWith('quadriceps');
  });

  it('swallows presses on a decorative or unknown slug and keeps working afterwards', () => {
    const onMusclePress = jest.fn();
    const { bodyProps } = renderBody(
      <BodyMap status={snapshot()} side="front" onMusclePress={onMusclePress} />,
    );

    const press = bodyProps.onBodyPartPress;
    expect(typeof press).toBe('function');
    if (press === undefined) return;

    // Decorative parts are hidden from the drawing, so this guard is the only
    // thing between them and `onMusclePress`; drive it directly.
    for (const slug of DECORATIVE) {
      press({ slug }, undefined);
    }
    // A part with no slug at all (the library's `slug` is optional).
    press({}, undefined);
    expect(onMusclePress).not.toHaveBeenCalled();

    press({ slug: 'chest' }, undefined);
    expect(onMusclePress).toHaveBeenCalledTimes(1);
    expect(onMusclePress).toHaveBeenCalledWith('chest');
  });

  it('renders the female back view without throwing', () => {
    expect(() =>
      renderBody(<BodyMap status={snapshot({ gluteal: 3 })} side="back" gender="female" />),
    ).not.toThrow();

    const { paths, bodyProps } = renderBody(
      <BodyMap status={snapshot({ gluteal: 3 })} side="back" gender="female" />,
    );
    expect(bodyProps.gender).toBe('female');
    expect(bodyProps.side).toBe('back');
    expect(renderedSlugs(paths)).toEqual(Array.from(musclesForView('back')).sort());
    expect(fillsOf(paths, 'gluteal')).toEqual([LEVEL_COLORS[3]]);
  });

  it('summarises the drawing in one accessibility label and exposes no path labels', () => {
    const label = bodyMapAccessibilityLabel('front', 'volume');
    expect(label).toContain('Muscle map, front view');
    expect(label).toContain('16 muscle groups');
    expect(label).toContain('Use the list below for details.');
    expect(bodyMapAccessibilityLabel('back', 'recency')).toContain('back view');
    expect(bodyMapAccessibilityLabel('back', 'recency')).toContain(
      'time since each muscle was trained',
    );

    // The same sentence reaches the rendered tree, as an image role.
    const { markup } = renderBody(<BodyMap status={snapshot()} side="front" />);
    expect(markup).toContain('Muscle map, front view');
    expect(markup).toContain('accessibilityRole="image"');
  });
});

describe('BodyMap defensiveness and sizing', () => {
  it('survives a snapshot that is missing slugs entirely', () => {
    // A snapshot rehydrated from an older build: 14 of 16 muscles are absent.
    const broken: MuscleStatusSnapshot = {
      bySlug: snapshot().bySlug,
      neglected: [],
    };
    const partial = {
      bySlug: { abs: broken.bySlug.abs, chest: broken.bySlug.chest },
    };

    expect(levelForMuscle(partial, 'quadriceps')).toBe(0);
    expect(levelForMuscle(broken, 'chest')).toBe(0);

    expect(() => renderBody(<BodyMap status={broken} side="front" />)).not.toThrow();
    const { paths } = renderBody(<BodyMap status={broken} side="front" />);
    expect(renderedSlugs(paths)).toEqual(Array.from(musclesForView('front')).sort());
    expect(fillsOf(paths, 'quadriceps')).toEqual([LEVEL_COLORS[0]]);
  });

  it('scales the figure to the requested height without exceeding the card', () => {
    // 340pt figure, plenty of width: the height term binds.
    expect(bodyMapScale(340, 320)).toBeCloseTo(340 / 400);
    // A narrow card binds on width instead (200pt * scale == measured width).
    expect(bodyMapScale(340, 100)).toBeCloseTo(0.5);
    // An absurd height is clamped to the ceiling rather than growing forever.
    expect(bodyMapScale(5000, 2000)).toBeCloseTo(3);
    // An unmeasured container falls back to the height term — never NaN or 0.
    expect(bodyMapScale(340, 0)).toBeCloseTo(340 / 400);
    expect(Number.isFinite(bodyMapScale(0, 0))).toBe(true);

    const { bodyProps } = renderBody(<BodyMap status={snapshot()} side="front" height={340} />);
    expect(bodyProps.scale).toBeCloseTo(340 / 400);
  });
});

describe('resolvePressedMuscle', () => {
  it('accepts every scored muscle verbatim', () => {
    expect(ALL_SLUGS).toHaveLength(16);
    for (const slug of ALL_SLUGS) {
      expect(resolvePressedMuscle({ slug })).toBe(slug);
    }
  });

  it('rejects every decorative landmark and any unknown string', () => {
    for (const slug of DECORATIVE) {
      expect(resolvePressedMuscle({ slug })).toBeUndefined();
    }
    expect(resolvePressedMuscle({ slug: 'abductors' })).toBeUndefined();
    expect(resolvePressedMuscle({ slug: '' })).toBeUndefined();
    expect(resolvePressedMuscle({})).toBeUndefined();
  });
});

/**
 * A snapshot whose `neglected` slice is filled in, for `NeglectedList`.
 * `undefined` days means "no qualifying set in the whole history".
 */
function snapshotWithNeglected(
  entries: readonly { slug: MuscleSlug; daysSince?: number }[],
  levels: Partial<Record<MuscleSlug, MuscleLevel>> = {},
): MuscleStatusSnapshot {
  return { bySlug: snapshot(levels).bySlug, neglected: entries.map((entry) => ({ ...entry })) };
}

describe('HeatmapLegend', () => {
  it('defaults to the volume captions', () => {
    const markup = renderMarkup(<HeatmapLegend />);
    expect(markup).toContain('Never');
    expect(markup).toContain('High volume');
  });

  it('swaps to the recency captions and speaks each level', () => {
    const markup = renderMarkup(<HeatmapLegend mode="recency" />);
    expect(markup).toContain('Long ago');
    expect(markup).toContain('Just trained');
    // Every swatch is described by level + colour word + meaning, so the strip
    // never relies on colour alone.
    expect(markup).toContain('Level 0 of 5, slate, never trained');
    expect(markup).toContain('Level 5 of 5, red, today or yesterday');
  });

  it('honours explicit label overrides', () => {
    const markup = renderMarkup(<HeatmapLegend labels={['Cold', 'Hot']} />);
    expect(markup).toContain('Cold');
    expect(markup).toContain('Hot');
    expect(markup).not.toContain('High volume');
  });

  it('describes all six swatches for volume mode too', () => {
    const markup = renderMarkup(<HeatmapLegend mode="volume" />);
    for (let level = 0; level <= 5; level += 1) {
      expect(markup).toContain(`Level ${level} of 5, `);
    }
  });
});

describe('MuscleListFallback', () => {
  it('lists every muscle in MUSCLES order, not by level', () => {
    // Give the last muscle in MUSCLES order the highest level; the list order
    // must not change.
    const markup = renderMarkup(
      <MuscleListFallback status={snapshot({ tibialis: 5, abs: 0 })} />,
    );
    const positions = MUSCLES.map((muscle) => markup.indexOf(`>${muscle.label}<`));
    expect(positions.every((position) => position >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    // `Tibialis` is last despite being the only level-5 muscle.
    expect(positions[positions.length - 1]).toBe(Math.max(...positions));
    expect(MUSCLES[MUSCLES.length - 1].slug).toBe('tibialis');
  });

  it('speaks level, recency and the mode hint on every row', () => {
    const markup = renderMarkup(
      <MuscleListFallback status={snapshot({ abs: 3 }, { abs: 3 })} mode="recency" />,
    );
    expect(markup).toContain('Abs, level 3 of 5, last trained 3 days ago');
    expect(markup).toContain('Obliques, level 0 of 5, never trained');
    expect(markup).toContain('Higher levels mean trained more recently.');
  });

  it('truncates to maxRows without reordering', () => {
    const markup = renderMarkup(<MuscleListFallback status={snapshot()} maxRows={2} />);
    expect(markup).toContain('>Abs<');
    expect(markup).toContain('>Obliques<');
    expect(markup).not.toContain('>Lower Back<');
  });

  it('becomes a button per row only when a press handler is supplied', () => {
    const plain = renderMarkup(<MuscleListFallback status={snapshot()} maxRows={1} />);
    expect(plain).not.toContain('accessibilityRole="button"');

    const pressable = renderMarkup(
      <MuscleListFallback status={snapshot()} maxRows={1} onMusclePress={jest.fn()} />,
    );
    expect(pressable).toContain('accessibilityRole="button"');
  });

  it('formats recency phrases', () => {
    expect(recencyLabel(undefined)).toBe('Never');
    expect(recencyLabel(0)).toBe('Today');
    expect(recencyLabel(1)).toBe('Yesterday');
    expect(recencyLabel(3)).toBe('3 days ago');
    expect(recencyLabel(Number.NaN)).toBe('Never');
  });
});

describe('NeglectedList', () => {
  it('renders the neglected rows with a recency phrase each', () => {
    const markup = renderMarkup(
      <NeglectedList
        status={snapshotWithNeglected([
          { slug: 'calves', daysSince: undefined },
          { slug: 'abs', daysSince: 9 },
        ])}
      />,
    );
    expect(markup).toContain('>Calves<');
    expect(markup).toContain('Never trained');
    expect(markup).toContain('>Abs<');
    expect(markup).toContain('9 days ago');
    expect(markup).toContain('Calves, never trained');
    expect(markup).toContain('Abs, trained 9 days ago');
  });

  it('shows the positive empty state when nothing is neglected', () => {
    const markup = renderMarkup(<NeglectedList status={snapshot()} />);
    expect(markup).toContain('Every muscle group hit in the last week.');
    expect(markup).not.toContain('Never trained');
  });

  it('becomes a button per row only when a press handler is supplied', () => {
    const entries = [{ slug: 'abs' as const, daysSince: 4 }];
    const plain = renderMarkup(<NeglectedList status={snapshotWithNeglected(entries)} />);
    expect(plain).not.toContain('accessibilityRole="button"');

    const pressable = renderMarkup(
      <NeglectedList status={snapshotWithNeglected(entries)} onMusclePress={jest.fn()} />,
    );
    expect(pressable).toContain('accessibilityRole="button"');
  });

  it('formats its own recency phrases', () => {
    expect(neglectedRecencyLabel(undefined)).toBe('Never trained');
    expect(neglectedRecencyLabel(0)).toBe('Trained today');
    expect(neglectedRecencyLabel(1)).toBe('Yesterday');
    expect(neglectedRecencyLabel(9)).toBe('9 days ago');
  });
});
