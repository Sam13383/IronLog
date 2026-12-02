/**
 * Tape-measure (girth) site metadata and the pure analyses built on it.
 *
 * This module deliberately does **not** sanitise readings: accepting a value —
 * range windows, rounding to 0.1 cm, one value per site, dropping an invalid
 * reading individually — lives in
 * `src/data/repositories/measurementRepository.ts` (`sanitizeReadings`), which
 * runs on read *and* on write. Here there is only metadata, trend, asymmetry
 * and the WHO waist screen (`docs/MUSCLE_BALANCE.md` §2.4, §2.5, §2.6, §3.3,
 * §3.4).
 *
 * The size card is optional and never feeds a muscle's status except through a
 * documented evidence link ({@link GirthSiteDefinition.muscles}) and the
 * left/right asymmetry flag. There is no absolute size norm anywhere: no
 * percentile, no "above average", no target centimetre.
 *
 * Pure: no I/O, no storage, no React, and no clock — `now` is always a
 * parameter.
 */

import type { GirthSite } from '@/domain/types';
import type { MuscleSlug } from '@/domain/muscles';
import { daysBetween, parseISODate, startOfDay, toISODate } from '@/lib/dates';
import { isNoise, round } from '@/domain/trend';

/** One tape-measure site and what its growth is evidence for. */
export interface GirthSiteDefinition {
  site: GirthSite;
  label: string;
  paired: boolean;
  region: 'upper' | 'lower' | 'torso';
  /** Muscle slugs this site's growth is evidence for. */
  muscles: readonly MuscleSlug[];
  /** Noise threshold in cm below which a change is measurement error. */
  noiseCm: number;
}

/**
 * All nine sites, in the order the tape-measure form lists them.
 *
 * Noise thresholds come straight from §2.4/§3.3: the ISAK restricted profile's
 * technical error is **0.5–1.0 cm**, so the compact sites (neck, upper arm,
 * forearm, calf) use the 0.5 cm floor while the long-span sites (thigh, chest,
 * hips, waist, shoulders) use 1.0 cm. Shoulders are a bideltoid span of roughly
 * 40–50 cm, so they belong with the long sites, not the limbs.
 *
 * `muscles` is an evidence link, not an exhaustive anatomy table:
 *  - neck → trapezius (upper trap bulk is what a neck tape mostly reads);
 *  - shoulders → deltoids (bideltoid span is the only tape proxy for them);
 *  - chest → chest;
 *  - waist → abs, obliques — **weak evidence**, documented: waist circumference
 *    is fat plus visceral mass plus skeletal frame plus gut air (§2.5), so a
 *    waist trend is not a core-muscle measurement and never contributes to a
 *    muscle's flag or status;
 *  - hips → gluteal;
 *  - upper arm → biceps, triceps (the tape cannot separate them);
 *  - forearm → forearm;
 *  - thigh → quadriceps, hamstring, adductors;
 *  - calf → calves, tibialis (a calf tape reads the triceps surae; tibialis is
 *    credited because it is the only other muscle the site can move, and the
 *    link is deliberately generous rather than silently dropping it).
 */
export const GIRTH_SITES: readonly GirthSiteDefinition[] = [
  {
    site: 'neck',
    label: 'Neck',
    paired: false,
    region: 'upper',
    muscles: ['trapezius'],
    noiseCm: 0.5,
  },
  {
    site: 'shoulders',
    label: 'Shoulders',
    paired: false,
    region: 'upper',
    muscles: ['deltoids'],
    noiseCm: 1.0,
  },
  {
    site: 'chest',
    label: 'Chest',
    paired: false,
    region: 'torso',
    muscles: ['chest'],
    noiseCm: 1.0,
  },
  {
    site: 'waist',
    label: 'Waist',
    paired: false,
    region: 'torso',
    muscles: ['abs', 'obliques'],
    noiseCm: 1.0,
  },
  {
    site: 'hips',
    label: 'Hips',
    paired: false,
    region: 'torso',
    muscles: ['gluteal'],
    noiseCm: 1.0,
  },
  {
    site: 'upperArm',
    label: 'Upper Arm',
    paired: true,
    region: 'upper',
    muscles: ['biceps', 'triceps'],
    noiseCm: 0.5,
  },
  {
    site: 'forearm',
    label: 'Forearm',
    paired: true,
    region: 'upper',
    muscles: ['forearm'],
    noiseCm: 0.5,
  },
  {
    site: 'thigh',
    label: 'Thigh',
    paired: true,
    region: 'lower',
    muscles: ['quadriceps', 'hamstring', 'adductors'],
    noiseCm: 1.0,
  },
  {
    site: 'calf',
    label: 'Calf',
    paired: true,
    region: 'lower',
    muscles: ['calves', 'tibialis'],
    noiseCm: 0.5,
  },
];

/** Definition of one site, or `undefined` for an unknown one. */
export function girthSite(site: GirthSite): GirthSiteDefinition | undefined {
  return GIRTH_SITES.find((definition) => definition.site === site);
}

/** A finite, positive number from possibly-missing input; otherwise undefined. */
function positiveOrUndefined(value: number | undefined): number | undefined {
  if (value === undefined || !Number.isFinite(value) || value <= 0) return undefined;
  return value;
}

/**
 * First-versus-last trend for one site over the full history handed in.
 *
 * `undefined` unless there are at least two readings and the first and last are
 * at least `minWeeks` weeks (7 whole days each) apart — §3.3 asks for a window
 * of at least eight weeks before a size trend is reported.
 *
 * `deltaCm` is rounded to 0.1 cm (the precision a tape is read at) and
 * `isNoise` applies the site's threshold, passed in explicitly by the caller
 * rather than looked up here: the function has no site parameter and one
 * obvious source of truth for the threshold is {@link GIRTH_SITES}.
 */
export function girthTrend(
  readings: { date: string; cm: number }[],
  minWeeks: number,
  noiseCm: number,
  now: Date,
): { firstCm: number; lastCm: number; deltaCm: number; spanDays: number; isNoise: boolean } | undefined {
  const today = startOfDay(now);
  const points = readings
    .filter((reading) => Number.isFinite(reading.cm) && Number.isFinite(parseISODate(reading.date).getTime()))
    // Future-dated readings are ignored, exactly like future-dated sessions.
    .filter((reading) => daysBetween(reading.date, today) >= 0)
    .map((reading) => ({ date: toISODate(parseISODate(reading.date)), cm: reading.cm }))
    .sort((a, b) => a.date.localeCompare(b.date));

  if (points.length < 2) return undefined;

  const first = points[0];
  const last = points[points.length - 1];
  const spanDays = daysBetween(first.date, last.date);
  const requiredDays = Math.trunc(minWeeks) * 7;
  if (!Number.isFinite(spanDays) || spanDays < requiredDays) return undefined;

  const deltaCm = round(last.cm - first.cm, 1);
  return {
    firstCm: first.cm,
    lastCm: last.cm,
    deltaCm,
    spanDays,
    isNoise: isNoise(deltaCm, noiseCm),
  };
}

/** Left/right difference of a paired site, with its reporting severity. */
export interface SideAsymmetry {
  leftCm: number;
  rightCm: number;
  deltaCm: number;
  severity: 'info' | 'notable' | 'within-noise';
}

/**
 * Left/right difference, per §2.6: **≥ 1.0 cm** is `notable` (the only case
 * that raises a flag), **0.5–0.99 cm** is `info` (reported, not flagged), and
 * anything below 0.5 cm is `within-noise` and not presented as a difference.
 * Non-finite input reads as 0 so the function never throws.
 */
export function asymmetry(leftCm: number, rightCm: number): SideAsymmetry {
  const left = Number.isFinite(leftCm) ? leftCm : 0;
  const right = Number.isFinite(rightCm) ? rightCm : 0;
  const deltaCm = round(Math.abs(left - right), 1);
  const severity: SideAsymmetry['severity'] =
    deltaCm >= 1.0 ? 'notable' : deltaCm >= 0.5 ? 'info' : 'within-noise';
  return { leftCm: left, rightCm: right, deltaCm, severity };
}

/** WHO waist-circumference band (§2.5). */
export type WaistBand = 'low' | 'increased' | 'substantiallyIncreased';

/** The separate health screen card: ratios and the waist band, never a muscle. */
export interface WaistAssessment {
  waistToHip?: number;
  waistToHeight?: number;
  waistBand?: WaistBand;
  waistToHipElevated?: boolean;
}

/** WHO waist-circumference cut-offs in cm, per reference sex (§2.5). */
const WAIST_BAND_CUTOFFS: Record<'male' | 'female', { increased: number; substantiallyIncreased: number }> = {
  male: { increased: 94, substantiallyIncreased: 102 },
  female: { increased: 80, substantiallyIncreased: 88 },
};

/** WHO waist-to-hip-ratio cut-offs (§2.5). */
const WAIST_TO_HIP_CUTOFFS: Record<'male' | 'female', number> = {
  male: 0.9,
  female: 0.85,
};

/**
 * Waist band from the circumference alone: `> 94` male / `> 80` female is
 * `increased`, `> 102` / `> 88` is `substantiallyIncreased`, everything else is
 * `low`. The comparisons are strictly greater, as tabulated in §2.5 — 94.0 cm
 * is `low`, 94.1 cm is `increased`.
 */
function waistBandFor(waistCm: number, sex: 'male' | 'female'): WaistBand {
  const cutoffs = WAIST_BAND_CUTOFFS[sex];
  if (waistCm > cutoffs.substantiallyIncreased) return 'substantiallyIncreased';
  if (waistCm > cutoffs.increased) return 'increased';
  return 'low';
}

/**
 * The whole waist/hip/height screen (§2.5). This is a **screening prompt**, not
 * an assessment, and it never contributes to a muscle's flag or status.
 *
 * - `waistToHip = waist / hips`, elevated at **≥ 0.90 (male) / ≥ 0.85 (female)**;
 * - `waistToHeight = waist / height`, the §2.5 screening flag is `≥ 0.5` —
 *   no boolean is reported, the consumer compares;
 * - `waistBand` from the circumference cut-offs above.
 *
 * Ratios are rounded to **three** decimals. That is a deliberate, documented
 * exception to "two decimals": the §7 acceptance fixture pins waist-to-height
 * at **0.467** (84 / 180), which two decimals would report as 0.47, while
 * waist-to-hip (0.84) is unaffected. Circumferences are reported unrounded —
 * they are stored at 0.1 cm already.
 *
 * Every missing or non-positive input yields an object with the corresponding
 * field absent; the function never throws.
 */
export function waistBands(input: {
  waistCm?: number;
  hipsCm?: number;
  heightCm?: number;
  sex: 'male' | 'female';
}): WaistAssessment {
  const waistCm = positiveOrUndefined(input.waistCm);
  const hipsCm = positiveOrUndefined(input.hipsCm);
  const heightCm = positiveOrUndefined(input.heightCm);
  const sex: 'male' | 'female' = input.sex === 'female' ? 'female' : 'male';

  const assessment: WaistAssessment = {};

  if (waistCm !== undefined && hipsCm !== undefined) {
    const waistToHip = round(waistCm / hipsCm, 3);
    assessment.waistToHip = waistToHip;
    // Compared on the reported value so the flag and the number never disagree.
    assessment.waistToHipElevated = waistToHip >= WAIST_TO_HIP_CUTOFFS[sex];
  }

  if (waistCm !== undefined && heightCm !== undefined) {
    assessment.waistToHeight = round(waistCm / heightCm, 3);
  }

  if (waistCm !== undefined) {
    assessment.waistBand = waistBandFor(waistCm, sex);
  }

  return assessment;
}
