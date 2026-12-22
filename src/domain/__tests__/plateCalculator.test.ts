/// <reference types="jest" />

import {
  calculateBarbellPlates,
  defaultBarWeight,
  defaultPlatesForUnit,
} from '@/domain/plateCalculator';

describe('calculateBarbellPlates', () => {
  it('computes 100 kg on a 20 kg bar as 25 + 15 per side', () => {
    const result = calculateBarbellPlates(100, 'kg', 20);
    expect(result.barOnly).toBe(false);
    expect(result.achievedWeight).toBe(100);
    expect(result.perSideWeight).toBe(40);
    expect(result.remainder).toBe(0);
    expect(result.perSide).toEqual([
      { weight: 25, countPerSide: 1 },
      { weight: 15, countPerSide: 1 },
    ]);
  });

  it('computes 102.5 kg with micro-plates (1.25 kg)', () => {
    const result = calculateBarbellPlates(102.5, 'kg', 20);
    expect(result.achievedWeight).toBe(102.5);
    expect(result.remainder).toBe(0);
    expect(result.perSide).toEqual([
      { weight: 25, countPerSide: 1 },
      { weight: 15, countPerSide: 1 },
      { weight: 1.25, countPerSide: 1 },
    ]);
  });

  it('computes 225 lb on a 45 lb bar as two 45 lb plates per side', () => {
    const result = calculateBarbellPlates(225, 'lbs', 45);
    expect(result.achievedWeight).toBe(225);
    expect(result.perSideWeight).toBe(90);
    expect(result.perSide).toEqual([{ weight: 45, countPerSide: 2 }]);
  });

  it('returns barOnly when target is at or below bar weight', () => {
    const result = calculateBarbellPlates(20, 'kg', 20);
    expect(result.barOnly).toBe(true);
    expect(result.perSide).toEqual([]);
    expect(result.achievedWeight).toBe(20);
  });

  it('rounds down and reports remainder for non-achievable targets', () => {
    const result = calculateBarbellPlates(101, 'kg', 20);
    expect(result.achievedWeight).toBe(100);
    expect(result.remainder).toBe(1);
  });

  it('handles 15 kg bar presets and default helpers', () => {
    expect(defaultBarWeight('kg')).toBe(20);
    expect(defaultBarWeight('lbs')).toBe(45);
    expect(defaultPlatesForUnit('kg')[0]).toBe(25);
    expect(defaultPlatesForUnit('lbs')[0]).toBe(45);

    const result = calculateBarbellPlates(65, 'kg', 15);
    expect(result.achievedWeight).toBe(65);
    expect(result.perSide).toEqual([{ weight: 25, countPerSide: 1 }]);
  });
});
