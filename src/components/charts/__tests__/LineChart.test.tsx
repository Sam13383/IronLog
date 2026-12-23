/// <reference types="jest" />

import * as React from 'react';
import { Text } from 'react-native';

import {
  LineChart,
  computeDomain,
  formatTickLabels,
  niceStep,
  type LineChartProps,
} from '../LineChart';

jest.mock('@/theme', () => {
  const { darkTheme } = jest.requireActual('@/theme/tokens');
  return {
    useTheme: () => darkTheme,
    fontFamily: { mono: 'monospace' },
    fontSizes: { caption2: 11, footnote: 13, title3: 20 },
    fontWeights: { regular: '400', medium: '500', semibold: '600', bold: '700' },
    radius: { sm: 10 },
    spacing: { xs: 4, sm: 8, lg: 16 },
    tabularNums: { fontVariant: ['tabular-nums'] },
  };
});

describe('LineChart domain & tick scaling', () => {
  it('scales tightly ranged body weight (79.4–81.2 kg) without crushing to 100', () => {
    const domain = computeDomain([79.4, 79.8, 80.1, 80.7, 81.2]);
    expect(domain.min).toBeGreaterThanOrEqual(78);
    expect(domain.min).toBeLessThanOrEqual(79.4);
    expect(domain.max).toBeGreaterThanOrEqual(81.2);
    expect(domain.max).toBeLessThanOrEqual(83);
    expect(domain.ticks.length).toBeGreaterThanOrEqual(3);
    expect(domain.ticks.length).toBeLessThanOrEqual(6);
  });

  it('scales tightly ranged Bench e1RM (105–116.7 kg) without jumping to 200', () => {
    const domain = computeDomain([105, 108.3, 111.7, 114.2, 116.7]);
    expect(domain.min).toBeGreaterThanOrEqual(95);
    expect(domain.min).toBeLessThanOrEqual(105);
    expect(domain.max).toBeGreaterThanOrEqual(116.7);
    expect(domain.max).toBeLessThanOrEqual(125);
    expect(domain.step).toBeLessThanOrEqual(5);
  });

  it('grounds at 0 when data starts near zero relative to its span', () => {
    const domain = computeDomain([200, 1200, 2400, 3100]);
    expect(domain.min).toBe(0);
    expect(domain.max).toBeGreaterThanOrEqual(3100);
    expect(domain.max).toBeLessThanOrEqual(4000);
  });

  it('handles flat series (min === max) cleanly with breathing room', () => {
    const domain = computeDomain([80, 80, 80]);
    expect(domain.min).toBeLessThan(80);
    expect(domain.max).toBeGreaterThan(80);
    expect(domain.ticks.length).toBeGreaterThanOrEqual(2);

    const zeroFlat = computeDomain([0, 0]);
    expect(zeroFlat.min).toBeLessThan(0);
    expect(zeroFlat.max).toBeGreaterThan(0);
  });

  it('handles empty data and negative values', () => {
    const empty = computeDomain([]);
    expect(empty.min).toBe(0);
    expect(empty.max).toBe(1);

    const negative = computeDomain([-12, -8, -5]);
    expect(negative.min).toBeLessThanOrEqual(-12);
    expect(negative.max).toBeGreaterThanOrEqual(-5);
  });

  it('avoids duplicate rounded integer labels when step < 1', () => {
    const ticks = [79, 79.5, 80, 80.5, 81, 81.5];
    const labels = formatTickLabels(ticks, 0.5, (v) => String(Math.round(v)));
    expect(new Set(labels).size).toBe(ticks.length);
    expect(labels).toEqual(['79.0', '79.5', '80.0', '80.5', '81.0', '81.5']);
  });

  it('computes nice steps across magnitudes', () => {
    expect(niceStep(0.45)).toBe(0.5);
    expect(niceStep(3.6)).toBe(5);
    expect(niceStep(18)).toBe(20);
  });

  it('exports memoized LineChart component', () => {
    const renderFn = (
      LineChart as unknown as { type: (p: LineChartProps) => React.ReactElement }
    ).type;
    expect(typeof renderFn).toBe('function');
    expect(Text).toBeDefined();
  });
});
