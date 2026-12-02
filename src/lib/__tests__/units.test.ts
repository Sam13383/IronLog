/// <reference types="jest" />

import {
  CM_PER_INCH,
  KG_PER_LB,
  cmToIn,
  displayLengthFromCm,
  displayWeightFromKg,
  formatLengthWithUnit,
  formatWeightWithUnit,
  inToCm,
  kgToLbs,
  lbsToKg,
  roundTo,
  toKgFromDisplay,
} from '@/lib/units';

describe('units', () => {
  describe('KG_PER_LB', () => {
    it('uses the exact international pound', () => {
      expect(KG_PER_LB).toBeCloseTo(0.45359237, 10);
    });
  });

  describe('kgToLbs / lbsToKg', () => {
    it('converts 1 kg to 2.2046 lbs', () => {
      expect(kgToLbs(1)).toBeCloseTo(2.2046226218, 8);
    });

    it('converts 100 lbs to 45.359237 kg', () => {
      expect(lbsToKg(100)).toBeCloseTo(45.359237, 6);
    });

    it('round-trips kg -> lbs -> kg within 1e-6', () => {
      const values = [0, 0.5, 1, 20, 82.5, 137.25, 300];
      for (const kg of values) {
        expect(lbsToKg(kgToLbs(kg))).toBeCloseTo(kg, 9);
        expect(Math.abs(lbsToKg(kgToLbs(kg)) - kg)).toBeLessThan(1e-6);
      }
    });

    it('round-trips lbs -> kg -> lbs within 1e-6', () => {
      const values = [0, 1, 45, 135, 181.9, 495];
      for (const lbs of values) {
        expect(Math.abs(kgToLbs(lbsToKg(lbs)) - lbs)).toBeLessThan(1e-6);
      }
    });

    it('handles zero and negatives without throwing', () => {
      expect(kgToLbs(0)).toBe(0);
      expect(lbsToKg(0)).toBe(0);
      expect(kgToLbs(-10)).toBeCloseTo(-22.046226218, 6);
    });
  });

  describe('roundTo', () => {
    it('rounds to the requested number of decimals', () => {
      expect(roundTo(1.2345, 2)).toBe(1.23);
      expect(roundTo(1.2355, 3)).toBe(1.236);
      expect(roundTo(2.5, 0)).toBe(3);
      expect(roundTo(-2.5, 0)).toBe(-2);
    });

    it('keeps integers untouched', () => {
      expect(roundTo(42, 3)).toBe(42);
      expect(roundTo(42)).toBe(42);
    });

    it('collapses non-finite input to 0', () => {
      expect(roundTo(Number.NaN, 2)).toBe(0);
      expect(roundTo(Number.POSITIVE_INFINITY, 2)).toBe(0);
    });
  });

  describe('displayWeightFromKg', () => {
    it('returns the same number for kg, rounded', () => {
      expect(displayWeightFromKg(82.5, 'kg')).toBe(82.5);
      expect(displayWeightFromKg(82.5678, 'kg')).toBe(82.6);
    });

    it('converts to lbs for the lbs unit', () => {
      expect(displayWeightFromKg(100, 'lbs')).toBe(220.5);
    });

    it('respects the decimals argument', () => {
      expect(displayWeightFromKg(100, 'lbs', 0)).toBe(220);
      expect(displayWeightFromKg(100, 'lbs', 2)).toBe(220.46);
    });
  });

  describe('toKgFromDisplay', () => {
    it('passes kg through unchanged', () => {
      expect(toKgFromDisplay(82.5, 'kg')).toBe(82.5);
    });

    it('converts lbs back to kg', () => {
      expect(toKgFromDisplay(181.9, 'lbs')).toBeCloseTo(82.5084521, 5);
    });

    it('is the inverse of displayWeightFromKg for kg', () => {
      const kg = 64.25;
      expect(toKgFromDisplay(displayWeightFromKg(kg, 'lbs', 6), 'lbs')).toBeCloseTo(kg, 5);
    });
  });

  describe('formatWeightWithUnit', () => {
    it('formats kg with one decimal by default', () => {
      expect(formatWeightWithUnit(82.5, 'kg')).toBe('82.5 kg');
    });

    it('formats lbs with one decimal by default', () => {
      expect(formatWeightWithUnit(82.5, 'lbs')).toBe('181.9 lbs');
    });

    it('honours a custom decimal count', () => {
      expect(formatWeightWithUnit(82.5, 'kg', 0)).toBe('83 kg');
      expect(formatWeightWithUnit(82.5, 'kg', 2)).toBe('82.50 kg');
    });

    it('formats zero', () => {
      expect(formatWeightWithUnit(0, 'kg')).toBe('0.0 kg');
      expect(formatWeightWithUnit(0, 'lbs')).toBe('0.0 lbs');
    });
  });

  // -------------------------------------------------------------------------
  // Length
  // -------------------------------------------------------------------------

  describe('CM_PER_INCH', () => {
    it('uses the exact international inch', () => {
      expect(CM_PER_INCH).toBe(2.54);
    });
  });

  describe('cmToIn / inToCm', () => {
    it('converts one inch to exactly 2.54 cm, and back', () => {
      // Exact, not approximate: 2.54 is the definition of the inch, so the
      // conversion must not introduce a rounding error before display does.
      expect(inToCm(1)).toBe(2.54);
      expect(cmToIn(2.54)).toBe(1);
    });

    it('converts a waist measurement', () => {
      expect(cmToIn(84)).toBeCloseTo(33.0708661, 6);
      expect(inToCm(33)).toBeCloseTo(83.82, 10);
    });

    it('round-trips cm -> in -> cm within 1e-9', () => {
      const values = [0, 10, 38, 58.5, 84, 120, 250];
      for (const cm of values) {
        expect(Math.abs(inToCm(cmToIn(cm)) - cm)).toBeLessThan(1e-9);
      }
    });

    it('round-trips in -> cm -> in within 1e-9', () => {
      const values = [0, 1, 15, 33.07, 47.24, 98.43];
      for (const inches of values) {
        expect(Math.abs(cmToIn(inToCm(inches)) - inches)).toBeLessThan(1e-9);
      }
    });

    it('handles zero and negatives without throwing', () => {
      expect(cmToIn(0)).toBe(0);
      expect(inToCm(0)).toBe(0);
      expect(cmToIn(-2.54)).toBe(-1);
    });
  });

  describe('displayLengthFromCm', () => {
    it('returns the same number for cm, rounded', () => {
      expect(displayLengthFromCm(84, 'cm')).toBe(84);
      expect(displayLengthFromCm(84.26, 'cm')).toBe(84.3);
    });

    it('converts to inches for the in unit', () => {
      expect(displayLengthFromCm(38.1, 'in')).toBe(15);
      expect(displayLengthFromCm(2.54, 'in')).toBe(1);
    });

    it('respects the decimals argument', () => {
      expect(displayLengthFromCm(84.26, 'cm', 0)).toBe(84);
      expect(displayLengthFromCm(84.26, 'cm', 2)).toBe(84.26);
      expect(displayLengthFromCm(38.1, 'in', 2)).toBe(15);
    });

    it('collapses non-finite input to 0', () => {
      expect(displayLengthFromCm(Number.NaN, 'cm')).toBe(0);
      expect(displayLengthFromCm(Number.POSITIVE_INFINITY, 'in')).toBe(0);
    });
  });

  describe('formatLengthWithUnit', () => {
    it('formats centimetres with one decimal by default', () => {
      expect(formatLengthWithUnit(38, 'cm')).toBe('38.0 cm');
    });

    it('formats inches with one decimal by default', () => {
      expect(formatLengthWithUnit(38.1, 'in')).toBe('15.0 in');
    });

    it('honours a custom decimal count', () => {
      expect(formatLengthWithUnit(84.26, 'cm', 0)).toBe('84 cm');
      expect(formatLengthWithUnit(84.26, 'cm', 2)).toBe('84.26 cm');
      expect(formatLengthWithUnit(2.54, 'in', 0)).toBe('1 in');
    });

    it('formats zero', () => {
      expect(formatLengthWithUnit(0, 'cm')).toBe('0.0 cm');
      expect(formatLengthWithUnit(0, 'in')).toBe('0.0 in');
    });
  });
});
