/**
 * Weight and length unit conversion and display helpers.
 *
 * Storage is ALWAYS kilograms for weight and ALWAYS centimetres for length.
 * This module is display-only: it converts a stored value to the user's
 * preferred unit for rendering, and converts user input back to the storage
 * unit before it is persisted.
 */

export type WeightUnit = 'kg' | 'lbs';

/** Exact international avoirdupois pound expressed in kilograms. */
export const KG_PER_LB = 0.45359237;

/** Rounds `n` to `decimals` decimal places. Non-finite values collapse to 0. */
export function roundTo(n: number, decimals = 0): number {
  if (!Number.isFinite(n)) return 0;
  const places = Math.trunc(decimals);
  const factor = Math.pow(10, places);
  return Math.round(n * factor) / factor;
}

/** Converts kilograms to pounds. */
export function kgToLbs(kg: number): number {
  return kg / KG_PER_LB;
}

/** Converts pounds to kilograms. */
export function lbsToKg(lbs: number): number {
  return lbs * KG_PER_LB;
}

/**
 * Converts a stored kg value into the number that should be shown in `unit`.
 * The result is rounded to `decimals` places for display.
 */
export function displayWeightFromKg(kg: number, unit: WeightUnit, decimals = 1): number {
  const value = unit === 'kg' ? kg : kgToLbs(kg);
  return roundTo(value, decimals);
}

/**
 * Converts a value typed by the user in `unit` back into kilograms.
 * Not rounded: callers decide the storage precision.
 */
export function toKgFromDisplay(value: number, unit: WeightUnit): number {
  return unit === 'kg' ? value : lbsToKg(value);
}

/**
 * Formats a stored kg value for display, e.g. `82.5 kg` or `181.9 lbs`.
 */
export function formatWeightWithUnit(kg: number, unit: WeightUnit, decimals = 1): string {
  const value = displayWeightFromKg(kg, unit, decimals);
  return `${value.toFixed(decimals)} ${unit}`;
}

// ---------------------------------------------------------------------------
// Length
// ---------------------------------------------------------------------------

/** Unit the user reads girth measurements in. Storage is always centimetres. */
export type LengthUnit = 'cm' | 'in';

/** Exact international inch expressed in centimetres. */
export const CM_PER_INCH = 2.54;

/**
 * Converts centimetres to inches.
 *
 * Not rounded: this is the raw ratio, so `cmToIn(2.54)` is exactly `1`. Callers
 * that render the value go through {@link displayLengthFromCm}, which rounds.
 */
export function cmToIn(cm: number): number {
  return cm / CM_PER_INCH;
}

/** Converts inches to centimetres. Not rounded, like {@link lbsToKg}. */
export function inToCm(inches: number): number {
  return inches * CM_PER_INCH;
}

/**
 * Converts a stored centimetre value into the number that should be shown in
 * `unit`. The result is rounded to `decimals` places for display, and
 * non-finite input collapses to 0, matching {@link displayWeightFromKg}.
 */
export function displayLengthFromCm(cm: number, unit: LengthUnit, decimals = 1): number {
  const value = unit === 'cm' ? cm : cmToIn(cm);
  return roundTo(value, decimals);
}

/**
 * Formats a stored centimetre value for display, e.g. `38.0 cm` or `15.0 in`.
 */
export function formatLengthWithUnit(cm: number, unit: LengthUnit, decimals = 1): string {
  const value = displayLengthFromCm(cm, unit, decimals);
  return `${value.toFixed(decimals)} ${unit}`;
}
