/// <reference types="jest" />

import * as React from 'react';
import { Circle, Path, Rect, Svg } from 'react-native-svg';

import { darkTheme } from '@/theme/tokens';

import { IconBase } from '../IconBase';
import * as icons from '../index';
import { ICON_DEFAULT_COLOR } from '../defaults';
import type { IconComponent, IconProps } from '../types';

/**
 * `react-test-renderer` is NOT installed in this project (it is no longer a
 * transitive dependency of react@19), so these tests do not mount a renderer.
 *
 * Instead every icon is invoked as a plain function component and the returned
 * element tree is inspected directly. That keeps the suite dependency-free and
 * deterministic while still covering the things that actually break:
 * the barrel surface, default/overridden props, accessibility wiring, and the
 * validity + on-grid placement of every piece of path data.
 */

/**
 * The default stroke colour, asserted against the token it is sourced from —
 * not against a copied hex literal, so the icon set can never drift away from
 * the palette.
 */
const DEFAULT_COLOR = ICON_DEFAULT_COLOR;
const DEFAULT_STROKE_WIDTH = 1.8;
const DEFAULT_SIZE = 24;

/** Geometry must sit inside this box of the 24x24 grid (mirrors the design rule). */
const SAFE_MIN = 2;
const SAFE_MAX = 22;

type Props = Record<string, unknown> & { children?: React.ReactNode };
type Element = React.ReactElement<Props>;

/** Command -> number of parameters it takes in SVG path data. */
const PATH_ARITY: Record<string, number> = {
  M: 2,
  L: 2,
  H: 1,
  V: 1,
  C: 6,
  S: 4,
  Q: 4,
  T: 2,
  A: 7,
  Z: 0,
};

interface Point {
  x: number;
  y: number;
}

/**
 * Parses path data and returns the *anchor* points only (segment endpoints —
 * never Bezier control points, which are legitimately allowed outside the
 * drawing bounds). Throws on malformed data so a typo fails the suite loudly.
 */
function anchorPoints(d: string): Point[] {
  const tokens = d.match(/[A-Za-z]|-?\d*\.?\d+(?:e[-+]?\d+)?/g);
  if (tokens === null) {
    throw new Error(`path data is empty: ${JSON.stringify(d)}`);
  }

  const points: Point[] = [];
  let i = 0;
  let command: string | null = null;

  while (i < tokens.length) {
    const token = tokens[i];
    if (/^[A-Za-z]$/.test(token)) {
      command = token;
      i += 1;
      if (command.toUpperCase() === 'Z') {
        continue;
      }
      continue;
    }
    if (command === null) {
      throw new Error(`path data must start with a command: ${JSON.stringify(d)}`);
    }
    const upper = command.toUpperCase();
    const arity = PATH_ARITY[upper];
    if (arity === undefined) {
      throw new Error(`unknown path command "${command}" in ${JSON.stringify(d)}`);
    }
    const params = tokens.slice(i, i + arity).map(Number);
    if (params.length !== arity) {
      throw new Error(
        `command "${command}" expects ${arity} parameters, found ${params.length} in ${JSON.stringify(d)}`,
      );
    }
    if (params.some((v) => !Number.isFinite(v))) {
      throw new Error(`non-finite parameter in ${JSON.stringify(d)}`);
    }
    i += arity;

    // Only absolute data is authored here; relative data is rejected so the
    // bounds check below stays a simple comparison.
    if (command !== upper) {
      throw new Error(`path data must use absolute commands, found "${command}"`);
    }

    if (upper === 'H') {
      const last = points[points.length - 1];
      points.push({ x: params[0], y: last === undefined ? Number.NaN : last.y });
    } else if (upper === 'V') {
      const last = points[points.length - 1];
      points.push({ x: last === undefined ? Number.NaN : last.x, y: params[0] });
    } else if (upper === 'A') {
      const [rx, ry, rotation, largeArc, sweep, x, y] = params;
      if (rx <= 0 || ry <= 0) {
        throw new Error(`arc radii must be positive in ${JSON.stringify(d)}`);
      }
      if (rotation < -360 || rotation > 360) {
        throw new Error(`arc rotation out of range in ${JSON.stringify(d)}`);
      }
      if ((largeArc !== 0 && largeArc !== 1) || (sweep !== 0 && sweep !== 1)) {
        throw new Error(`arc flags must be 0 or 1 in ${JSON.stringify(d)}`);
      }
      points.push({ x, y });
    } else {
      // Endpoint is the final coordinate pair; earlier pairs are control points.
      for (let j = 0; j < arity; j += 2) {
        points.push({ x: params[j], y: params[j + 1] });
      }
    }
  }

  if (points.length < 2) {
    throw new Error(`path data must contain at least two anchor points: ${JSON.stringify(d)}`);
  }
  return points;
}

function expectOnGrid(x: number, y: number, context: string): void {
  expect(typeof x === 'number' && Number.isFinite(x)).toBe(true);
  expect(typeof y === 'number' && Number.isFinite(y)).toBe(true);
  expect({ context, x: x >= SAFE_MIN }).toEqual({ context, x: true });
  expect({ context, x: x <= SAFE_MAX }).toEqual({ context, x: true });
  expect({ context, y: y >= SAFE_MIN }).toEqual({ context, y: true });
  expect({ context, y: y <= SAFE_MAX }).toEqual({ context, y: true });
}

function num(value: unknown, context: string): number {
  if (typeof value !== 'number') {
    throw new Error(`${context}: expected a number, received ${typeof value}`);
  }
  return value;
}

/** The shape children of an icon element, as a flat, element-only list. */
function shapeChildren(element: Element): Element[] {
  const children: React.ReactNode = element.props.children as React.ReactNode;
  return React.Children.toArray(children).filter((child): child is Element =>
    React.isValidElement<Props>(child),
  );
}

/**
 * Every icon component exposed by the barrel, keyed by its export name.
 *
 * The barrel's contents are still read through the namespace import below
 * (which is what keeps the "surface" assertions honest), but the per-icon
 * lookups go through this record instead of `icons[name]`: a computed member
 * access on an imported namespace cannot be statically verified, so
 * `import/namespace` rejects it. Building the record from static member accesses
 * keeps the lookups fully typed without weakening what is covered.
 */
const ICON_COMPONENTS = {
  ArrowDownIcon: icons.ArrowDownIcon,
  ArrowRightIcon: icons.ArrowRightIcon,
  ArrowUpIcon: icons.ArrowUpIcon,
  BackIcon: icons.BackIcon,
  CalendarIcon: icons.CalendarIcon,
  ChartIcon: icons.ChartIcon,
  CheckIcon: icons.CheckIcon,
  ChevronDownIcon: icons.ChevronDownIcon,
  ChevronLeftIcon: icons.ChevronLeftIcon,
  ChevronRightIcon: icons.ChevronRightIcon,
  ChevronUpIcon: icons.ChevronUpIcon,
  CopyIcon: icons.CopyIcon,
  DocumentIcon: icons.DocumentIcon,
  DownloadIcon: icons.DownloadIcon,
  DumbbellIcon: icons.DumbbellIcon,
  ExternalLinkIcon: icons.ExternalLinkIcon,
  FilterIcon: icons.FilterIcon,
  FlameIcon: icons.FlameIcon,
  HeartIcon: icons.HeartIcon,
  HomeIcon: icons.HomeIcon,
  InfoIcon: icons.InfoIcon,
  LayersIcon: icons.LayersIcon,
  LibraryIcon: icons.LibraryIcon,
  MinusIcon: icons.MinusIcon,
  MoonIcon: icons.MoonIcon,
  MoreIcon: icons.MoreIcon,
  NoteIcon: icons.NoteIcon,
  PencilIcon: icons.PencilIcon,
  PlayIcon: icons.PlayIcon,
  PlusIcon: icons.PlusIcon,
  RefreshIcon: icons.RefreshIcon,
  RestIcon: icons.RestIcon,
  ScaleIcon: icons.ScaleIcon,
  SearchIcon: icons.SearchIcon,
  SettingsIcon: icons.SettingsIcon,
  ShareIcon: icons.ShareIcon,
  SparkleIcon: icons.SparkleIcon,
  StopIcon: icons.StopIcon,
  SunIcon: icons.SunIcon,
  TargetIcon: icons.TargetIcon,
  TimerIcon: icons.TimerIcon,
  TrashIcon: icons.TrashIcon,
  TrophyIcon: icons.TrophyIcon,
  XIcon: icons.XIcon,
} as const satisfies Record<string, IconComponent>;

/** Export name of one icon in the set. */
type IconName = keyof typeof ICON_COMPONENTS;

/** Every runtime export of the barrel that is an icon component. */
const iconNames: IconName[] = (Object.keys(ICON_COMPONENTS) as IconName[]).sort();

/** Every runtime export of the barrel whose name looks like an icon. */
function barrelIconNames(): string[] {
  return Object.keys(icons)
    .filter((name) => /Icon$/.test(name))
    .sort();
}

describe('icon set barrel', () => {
  it('exports at least 44 icon components', () => {
    expect(barrelIconNames().length).toBeGreaterThanOrEqual(44);
  });

  it('exports exactly the expected 44 icons', () => {
    const exported = barrelIconNames();
    // The per-icon suites below iterate the hand-written component table, so
    // pin it to the real barrel surface: a new export must also be added there.
    expect([...iconNames].sort()).toEqual(exported);

    expect(exported).toEqual([
      'ArrowDownIcon',
      'ArrowRightIcon',
      'ArrowUpIcon',
      'BackIcon',
      'CalendarIcon',
      'ChartIcon',
      'CheckIcon',
      'ChevronDownIcon',
      'ChevronLeftIcon',
      'ChevronRightIcon',
      'ChevronUpIcon',
      'CopyIcon',
      'DocumentIcon',
      'DownloadIcon',
      'DumbbellIcon',
      'ExternalLinkIcon',
      'FilterIcon',
      'FlameIcon',
      'HeartIcon',
      'HomeIcon',
      'InfoIcon',
      'LayersIcon',
      'LibraryIcon',
      'MinusIcon',
      'MoonIcon',
      'MoreIcon',
      'NoteIcon',
      'PencilIcon',
      'PlayIcon',
      'PlusIcon',
      'RefreshIcon',
      'RestIcon',
      'ScaleIcon',
      'SearchIcon',
      'SettingsIcon',
      'ShareIcon',
      'SparkleIcon',
      'StopIcon',
      'SunIcon',
      'TargetIcon',
      'TimerIcon',
      'TrashIcon',
      'TrophyIcon',
      'XIcon',
    ]);
  });

  it('exports every icon as a function (named export, no defaults)', () => {
    for (const name of iconNames) {
      const component: unknown = ICON_COMPONENTS[name];
      expect({ name, isFunction: typeof component === 'function' }).toEqual({
        name,
        isFunction: true,
      });
    }
  });

  it('does not leak the internal IconBase through the barrel', () => {
    expect(Object.keys(icons)).not.toContain('IconBase');
  });

  it('keeps the exported props contract type-only (no runtime type exports)', () => {
    expect(Object.keys(icons)).not.toContain('IconProps');
    expect(Object.keys(icons)).not.toContain('IconComponent');
  });
});

describe.each(iconNames)('%s', (name) => {
  const Icon = ICON_COMPONENTS[name];

  it('renders an Svg root with the 24pt defaults', () => {
    const element = Icon({}) as Element;
    expect(element.type).toBe(IconBase);

    const props = element.props;
    expect(props.size).toBe(DEFAULT_SIZE);
    expect(props.color).toBe(DEFAULT_COLOR);
    expect(props.strokeWidth).toBe(DEFAULT_STROKE_WIDTH);
    expect(props.accessibilityLabel).toBeUndefined();
  });

  it('forwards size, color, strokeWidth and accessibilityLabel', () => {
    const element = Icon({
      size: 20,
      color: '#C8FF00',
      strokeWidth: 2.4,
      accessibilityLabel: `${name} label`,
    }) as Element;

    expect(element.props.size).toBe(20);
    expect(element.props.color).toBe('#C8FF00');
    expect(element.props.strokeWidth).toBe(2.4);
    expect(element.props.accessibilityLabel).toBe(`${name} label`);
  });

  it('draws at least one shape using only Svg primitives', () => {
    const element = Icon({}) as Element;
    const children = shapeChildren(element);
    expect(children.length).toBeGreaterThan(0);

    const allowed = new Set<unknown>([Path, Circle, Rect]);
    for (const child of children) {
      expect({ name, ok: allowed.has(child.type) }).toEqual({ name, ok: true });
    }
  });

  it('has well-formed, on-grid path data', () => {
    const element = Icon({}) as Element;
    const children = shapeChildren(element);

    for (const child of children) {
      const props = child.props;

      if (child.type === Path) {
        const d = props.d;
        expect({ name, hasPathData: typeof d === 'string' }).toEqual({ name, hasPathData: true });
        if (typeof d !== 'string') {
          continue;
        }
        expect(d.startsWith('M')).toBe(true);
        const points = anchorPoints(d);
        for (const point of points) {
          expectOnGrid(point.x, point.y, name);
        }
      }

      if (child.type === Circle) {
        const cx = num(props.cx, `${name} circle.cx`);
        const cy = num(props.cy, `${name} circle.cy`);
        const r = num(props.r, `${name} circle.r`);
        expect(r).toBeGreaterThan(0);
        expectOnGrid(cx - r, cy - r, `${name} circle box`);
        expectOnGrid(cx + r, cy + r, `${name} circle box`);
      }

      if (child.type === Rect) {
        const x = num(props.x, `${name} rect.x`);
        const y = num(props.y, `${name} rect.y`);
        const width = num(props.width, `${name} rect.width`);
        const height = num(props.height, `${name} rect.height`);
        const rx = props.rx === undefined ? 0 : num(props.rx, `${name} rect.rx`);
        expect(width).toBeGreaterThan(0);
        expect(height).toBeGreaterThan(0);
        // Corner radius must not exceed half of the shorter side.
        expect(rx).toBeGreaterThanOrEqual(0);
        expect(rx).toBeLessThanOrEqual(Math.min(width, height) / 2);
        expectOnGrid(x, y, `${name} rect box`);
        expectOnGrid(x + width, y + height, `${name} rect box`);
      }
    }
  });
});

describe('IconBase', () => {
  const callIconBase = (props: IconProps & { children?: React.ReactNode }) =>
    IconBase({ children: null, ...props }) as Element;

  it('applies the shared 24x24 stroke styling', () => {
    const element = callIconBase({ color: '#FFFFFF', size: 28, strokeWidth: 2 });
    expect(element.type).toBe(Svg);

    const props = element.props;
    expect(props.width).toBe(28);
    expect(props.height).toBe(28);
    expect(props.viewBox).toBe('0 0 24 24');
    expect(props.fill).toBe('none');
    expect(props.stroke).toBe('#FFFFFF');
    expect(props.strokeWidth).toBe(2);
    expect(props.strokeLinecap).toBe('round');
    expect(props.strokeLinejoin).toBe('round');
    expect(props.accessibilityRole).toBe('image');
  });

  it('defaults to 24pt, the themed text colour and strokeWidth 1.8', () => {
    const props = callIconBase({}).props;
    expect(props.width).toBe(24);
    expect(props.height).toBe(24);
    expect(props.stroke).toBe(ICON_DEFAULT_COLOR);
    expect(props.stroke).toBe(darkTheme.colors.text);
    expect(props.strokeWidth).toBe(1.8);
  });

  it('keeps the default colour a real palette token, not a stray literal', () => {
    // `#F7F7FA` happens to equal `darkTheme.colors.text`, so asserting the token
    // relationship (rather than the hex) is what makes this check meaningful.
    const paletteValues = Object.values(darkTheme.colors);
    expect(paletteValues).toContain(ICON_DEFAULT_COLOR);
  });

  it('is decorative when no label is given', () => {
    const props = callIconBase({}).props;
    expect(props.accessible).toBe(false);
    expect(props.accessibilityLabel).toBeUndefined();
  });

  it('is exposed as an image when a label is given', () => {
    const props = callIconBase({ accessibilityLabel: 'Log a set' }).props;
    expect(props.accessible).toBe(true);
    expect(props.accessibilityLabel).toBe('Log a set');
    expect(props.accessibilityRole).toBe('image');
  });

  it('treats an empty label as decorative', () => {
    const props = callIconBase({ accessibilityLabel: '' }).props;
    expect(props.accessible).toBe(false);
  });
});
