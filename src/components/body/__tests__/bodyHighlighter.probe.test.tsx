/// <reference types="jest" />

import * as React from 'react';

import Body from 'react-native-body-highlighter';
import type {
  BodyPart,
  BodyPartStyles,
  BodyProps,
  ExtendedBodyPart,
  Slug,
} from 'react-native-body-highlighter';
import { bodyBack } from 'react-native-body-highlighter/dist/assets/bodyBack';
import { bodyFemaleBack } from 'react-native-body-highlighter/dist/assets/bodyFemaleBack';
import { bodyFemaleFront } from 'react-native-body-highlighter/dist/assets/bodyFemaleFront';
import { bodyFront } from 'react-native-body-highlighter/dist/assets/bodyFront';

/**
 * FEASIBILITY PROBE (temporary — deleted after the run).
 *
 * `react-test-renderer` is not installed (React 19 dropped it), so this probe
 * does NOT mount a renderer. The component is a function component that calls
 * `useCallback`, so it cannot be invoked as a plain function either. Instead we
 * mock `react-native-svg` and render through `react-dom/server`, which runs the
 * real hooks path, and then assert on the props the component actually passed
 * down to each `<Path>` — i.e. the real colour decisions, not assumptions.
 */

interface CapturedPath {
  readonly id: string | undefined;
  readonly fill: string | undefined;
  readonly stroke: string | undefined;
  readonly strokeWidth: number | undefined;
  readonly hasOnPress: boolean;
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
          stroke: typeof props['stroke'] === 'string' ? props['stroke'] : undefined,
          strokeWidth:
            typeof props['strokeWidth'] === 'number' ? props['strokeWidth'] : undefined,
          hasOnPress: typeof props['onPress'] === 'function',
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

/** Renders and returns the `<Path>` props, silencing react-dom's DOM-prop warnings. */
function renderPaths(element: React.ReactElement): CapturedPath[] {
  mockPaths.length = 0;
  const spy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  try {
    serverRenderer.renderToStaticMarkup(element);
  } finally {
    spy.mockRestore();
  }
  return mockPaths.filter((p) => p.id !== undefined);
}

function fillOf(paths: readonly CapturedPath[], id: string): (string | undefined)[] {
  return Array.from(new Set(paths.filter((p) => p.id === id).map((p) => p.fill)));
}

const DEFAULT_DATA: readonly ExtendedBodyPart[] = [{ slug: 'chest', intensity: 1 }];

/**
 * The 23 muscle slugs the shipped SVG data actually contains, derived by
 * extracting every `slug: "..."` literal from
 * `dist/assets/body{Front,Back,FemaleFront,FemaleBack}.js`.
 */
const SHIPPED_SLUGS: readonly Slug[] = [
  'abs',
  'adductors',
  'ankles',
  'biceps',
  'calves',
  'chest',
  'deltoids',
  'feet',
  'forearm',
  'gluteal',
  'hair',
  'hamstring',
  'hands',
  'head',
  'knees',
  'lower-back',
  'neck',
  'obliques',
  'quadriceps',
  'tibialis',
  'trapezius',
  'triceps',
  'upper-back',
];

function slugsOf(parts: readonly BodyPart[]): string[] {
  return Array.from(new Set(parts.map((p) => String(p.slug)))).sort();
}

describe('react-native-body-highlighter@3.2.0 — feasibility probe', () => {
  it('exports a function component (not a class, not a memo/forwardRef wrapper)', () => {
    expect(typeof Body).toBe('function');

    const asFunction = Body as unknown as { prototype?: { render?: unknown }; $$typeof?: unknown };
    // A class component would carry a `prototype.render`; this one does not.
    expect(asFunction.prototype?.render).toBeUndefined();
    // No memo/forwardRef indirection: calling it must hit the hooks path itself.
    expect(asFunction.$$typeof).toBeUndefined();

    const source = Function.prototype.toString.call(Body);
    expect(source.startsWith('class')).toBe(false);
    expect(source).not.toMatch(/componentWillMount|componentWillReceiveProps|componentWillUpdate/);
  });

  it('ships exactly the 23 slugs the typings declare, across all four views', () => {
    const union = Array.from(
      new Set([
        ...slugsOf(bodyFront),
        ...slugsOf(bodyBack),
        ...slugsOf(bodyFemaleFront),
        ...slugsOf(bodyFemaleBack),
      ]),
    ).sort();

    expect(union).toEqual([...SHIPPED_SLUGS].sort());
    expect(union).toHaveLength(23);
  });

  it('README slug "abductors" is NOT shipped (do not map to it)', () => {
    expect(SHIPPED_SLUGS).not.toContain('abductors');
    expect(slugsOf(bodyBack)).not.toContain('abductors');
  });

  it('renders male front by default with one Path per SVG path segment', () => {
    const paths = renderPaths(React.createElement(Body, { data: DEFAULT_DATA }));
    expect(paths.length).toBeGreaterThan(0);
    // 19 slugs in the male-front asset.
    expect(Array.from(new Set(paths.map((p) => p.id))).sort()).toEqual(slugsOf(bodyFront));
  });

  it('drives colour per muscle from our own data via `data[].color`', () => {
    const paths = renderPaths(
      React.createElement(Body, {
        data: [{ slug: 'chest', color: '#ff0000' }, { slug: 'abs', color: '#00ff00' }],
      }),
    );
    expect(fillOf(paths, 'chest')).toEqual(['#ff0000']);
    expect(fillOf(paths, 'abs')).toEqual(['#00ff00']);
    // Untouched muscle keeps the global default fill.
    expect(fillOf(paths, 'biceps')).toEqual(['#3f3f3f']);
  });

  it('drives colour via `data[].intensity` indexed into the `colors` scale', () => {
    const data: ExtendedBodyPart[] = [
      { slug: 'chest', intensity: 1 },
      { slug: 'abs', intensity: 2 },
      { slug: 'biceps', intensity: 3 },
    ];
    const paths = renderPaths(
      React.createElement(Body, { data, colors: ['#111111', '#222222', '#333333'] }),
    );
    expect(fillOf(paths, 'chest')).toEqual(['#111111']);
    expect(fillOf(paths, 'abs')).toEqual(['#222222']);
    expect(fillOf(paths, 'biceps')).toEqual(['#333333']);
  });

  it('drives colour via `data[].styles.fill`, which outranks `color` and `intensity`', () => {
    const styles: BodyPartStyles = { fill: '#abcdef' };
    const paths = renderPaths(
      React.createElement(Body, {
        data: [{ slug: 'chest', color: '#ff0000', intensity: 1, styles }],
        colors: ['#111111'],
      }),
    );
    expect(fillOf(paths, 'chest')).toEqual(['#abcdef']);
  });

  it('supports front/back via `side` and female/male via `gender`', () => {
    const front = renderPaths(React.createElement(Body, { data: DEFAULT_DATA, side: 'front' }));
    const back = renderPaths(React.createElement(Body, { data: DEFAULT_DATA, side: 'back' }));
    expect(Array.from(new Set(front.map((p) => p.id))).sort()).toEqual(slugsOf(bodyFront));
    expect(Array.from(new Set(back.map((p) => p.id))).sort()).toEqual(slugsOf(bodyBack));

    const femaleFront = renderPaths(
      React.createElement(Body, { data: DEFAULT_DATA, gender: 'female', side: 'front' }),
    );
    const femaleBack = renderPaths(
      React.createElement(Body, { data: DEFAULT_DATA, gender: 'female', side: 'back' }),
    );
    expect(Array.from(new Set(femaleFront.map((p) => p.id))).sort()).toEqual(
      slugsOf(bodyFemaleFront),
    );
    expect(Array.from(new Set(femaleBack.map((p) => p.id))).sort()).toEqual(
      slugsOf(bodyFemaleBack),
    );
  });

  it('honours hiddenParts and disabledParts', () => {
    const hidden = renderPaths(
      React.createElement(Body, { data: DEFAULT_DATA, hiddenParts: ['head', 'hair'] }),
    );
    const hiddenIds = new Set(hidden.map((p) => p.id));
    expect(hiddenIds.has('head')).toBe(false);
    expect(hiddenIds.has('hair')).toBe(false);

    const disabled = renderPaths(
      React.createElement(Body, { data: DEFAULT_DATA, disabledParts: ['head'] }),
    );
    expect(fillOf(disabled, 'head')).toEqual(['#EBEBE4']);
    expect(disabled.filter((p) => p.id === 'head').every((p) => !p.hasOnPress)).toBe(true);
  });

  it('exposes a per-muscle tap callback and a left/right side refinement', () => {
    const seen: { slug: string | undefined; side: string | undefined }[] = [];
    const onBodyPartPress = (part: ExtendedBodyPart, side?: 'left' | 'right'): void => {
      seen.push({ slug: part.slug, side });
    };

    const paths = renderPaths(
      React.createElement(Body, { data: [{ slug: 'biceps', intensity: 1 }], onBodyPartPress }),
    );
    // Every muscle path is pressable when enabled.
    expect(paths.every((p) => p.hasOnPress)).toBe(true);
    // `data[].side: 'left'` greys out the opposite half.
    const oneSide = renderPaths(
      React.createElement(Body, {
        data: [{ slug: 'biceps', intensity: 1, side: 'left' }],
        onBodyPartPress,
      }),
    );
    const bicepsFills = new Set(fillOf(oneSide, 'biceps'));
    expect(bicepsFills.size).toBe(2);
    expect(bicepsFills.has('#3f3f3f')).toBe(true);
    void seen;
  });

  it('accepts the documented optional props without throwing', () => {
    const props: BodyProps = {
      data: [{ slug: 'trapezius' }],
      colors: ['#111111', '#222222'],
      scale: 1.5,
      side: 'back',
      gender: 'male',
      border: 'none',
      defaultFill: '#123456',
      defaultStroke: '#654321',
      defaultStrokeWidth: 1,
    };
    expect(() => renderPaths(React.createElement(Body, props))).not.toThrow();
    const paths = renderPaths(React.createElement(Body, props));
    expect(fillOf(paths, 'trapezius')).toEqual(['#123456']);
    expect(paths.every((p) => p.stroke === '#654321')).toBe(true);
    expect(paths.every((p) => p.strokeWidth === 1)).toBe(true);
  });

  it('CAVEAT: `defaultFill` only applies to slugs present in `data`', () => {
    // Every shipped asset entry carries its own hardcoded `color` (opaque grey),
    // which outranks `defaultFill`. A slug you omit from `data` therefore renders
    // in the asset grey, not in `defaultFill`. Downstream code must emit an entry
    // for every muscle it wants to control, or the silhouette is unevenly grey.
    const withoutEntry = renderPaths(
      React.createElement(Body, { data: [{ slug: 'chest' }], defaultFill: '#123456' }),
    );
    expect(fillOf(withoutEntry, 'trapezius')).toEqual(['#3f3f3f']);

    const withEntry = renderPaths(
      React.createElement(Body, { data: [{ slug: 'chest' }, { slug: 'trapezius' }], defaultFill: '#123456' }),
    );
    expect(fillOf(withEntry, 'trapezius')).toEqual(['#123456']);
  });

  it('silently ignores data for a slug that is absent from the rendered view', () => {
    // `chest` exists only on the front view. Downstream code must therefore
    // filter/label by view, or provide both front and back data.
    expect(slugsOf(bodyFront)).toContain('chest');
    expect(slugsOf(bodyBack)).not.toContain('chest');

    const onBack = renderPaths(
      React.createElement(Body, { data: [{ slug: 'chest', color: '#ff0000' }], side: 'back' }),
    );
    expect(onBack.some((p) => p.id === 'chest')).toBe(false);
    // No throw, no crash — the slug is simply not rendered.
    expect(onBack.length).toBeGreaterThan(0);

    const onFront = renderPaths(
      React.createElement(Body, { data: [{ slug: 'chest', color: '#ff0000' }], side: 'front' }),
    );
    expect(fillOf(onFront, 'chest')).toEqual(['#ff0000']);
  });

  it('resolves to an element tree without throwing when given empty data', () => {
    expect(() => renderPaths(React.createElement(Body, { data: [] }))).not.toThrow();
  });
});
