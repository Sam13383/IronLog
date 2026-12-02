/**
 * Muscle Balance — the aggregator for the four independent signals.
 *
 * `docs/MUSCLE_BALANCE.md` is the normative definition; this file implements
 * §3 (signals) and §4 (flags and status) and is exercised by the §7 acceptance
 * fixture. Four questions are answered separately, each with its own inputs and
 * its own confidence, and the module refuses to merge them into one score:
 *
 *  1. **Strength** — the anchor lifts only (`strengthStandards.ts`), so seven of
 *     the sixteen muscles can be rated and the other nine say "no standard".
 *  2. **Volume** — weighted sets per muscle over a rolling four-week window,
 *     using the same primary-1.0 / secondary-0.5 weighting as `computeMuscleStatus`.
 *  3. **Development** — a *within-user* strength trend per muscle, median of the
 *     per-exercise trends, never a comparison against other people.
 *  4. **Girth (optional)** — latest size, trend against the ISAK noise band and
 *     the left/right difference. The waist/hip screen is on its own card and
 *     never contributes to a muscle's flag or status.
 *
 * Pure and deterministic: no I/O, no storage, no React, no hidden clock read
 * (`now` is a parameter, defaulted once at the entry point), and no mutation of
 * any input.
 */

import { estimateOneRepMax } from '@/domain/calc';
import { resolveMuscleTargets } from '@/domain/exerciseMuscles';
import { GIRTH_SITES, asymmetry, girthTrend, waistBands } from '@/domain/girth';
import type { GirthSiteDefinition, WaistAssessment } from '@/domain/girth';
import { MUSCLES } from '@/domain/muscles';
import type { MuscleSlug } from '@/domain/muscles';
import { SCORE_CONFIG, collapseTargetWeights } from '@/domain/muscleStatus';
import {
  ANCHOR_LIFT_KEYS,
  LIFT_STANDARDS,
  anchorLiftForExerciseName,
  percentOfIntermediate,
  thresholdsFor,
  tierForRatio,
} from '@/domain/strengthStandards';
import type { LiftKey, StrengthTier } from '@/domain/strengthStandards';
import { median, medianHalfChange, round } from '@/domain/trend';
import { daysBetween, parseISODate, startOfDay, toISODate } from '@/lib/dates';
import type {
  BodyMeasurementEntry,
  BodyWeightEntry,
  Exercise,
  ExerciseSet,
  GirthSite,
  WorkoutSession,
} from '@/domain/types';

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

/** Settings the aggregator reads. All optional; nothing is assumed. */
export interface MuscleBalanceSettings {
  /** Selects the §2.1 table. NOT derived from `bodyGender` (§5). */
  referenceSex?: 'male' | 'female';
  /** Display unit only — storage is always centimetres. */
  lengthUnit?: 'cm' | 'in';
  /** Height in cm, used only by the waist-to-height ratio. */
  heightCm?: number;
}

/** The eleven flags of §4. */
export type BalanceFlagKey =
  | 'under-trained'
  | 'weak-and-low-volume'
  | 'strength-lag'
  | 'low-volume'
  | 'high-volume'
  | 'side-imbalance'
  | 'regressing'
  | 'strong'
  | 'fast-development'
  | 'no-standard'
  | 'insufficient-data';

/** Severity drives presentation and nothing else (§4). */
export type FlagSeverity = 'action' | 'watch' | 'info';

/** The one-line verdict per muscle. */
export type MuscleBalanceStatus = 'lagging' | 'strong' | 'on-track' | 'no-data';

/** §2.2 volume band. `0` sets is "no data", not "minimal". */
export type VolumeBand = 'none' | 'minimal' | 'low' | 'productive' | 'high';

/** §3.3 development band. */
export type DevelopmentStatus = 'declining' | 'stable' | 'steady' | 'fast';

/** How well the set behind a strength rating supports it (§3.1 step 9). */
export type StrengthConfidence = 'high' | 'medium' | 'low';

/** One flag with its severity. */
export interface BalanceFlag {
  key: BalanceFlagKey;
  severity: FlagSeverity;
  detail?: string;
}

/** The strongest anchor-lift evidence available for one muscle. */
export interface MuscleStrength {
  tier: StrengthTier;
  liftKey: LiftKey;
  liftName: string;
  exerciseId: string;
  /** e1RM / bodyweight, rounded to three decimals for display. */
  ratio: number;
  percentOfIntermediate: number;
  confidence: StrengthConfidence;
  fromOlderPR: boolean;
  achievedAtISO: string;
}

/** Rolling volume for one muscle. */
export interface MuscleVolume {
  /** Weighted sets per week over the last 28 days, i.e. the 28-day sum / 4. */
  avgWeeklySets: number;
  /** Weighted sets in the last 7 days. */
  last7Days: number;
  band: VolumeBand;
}

/** Trend for one muscle. */
export interface MuscleDevelopment {
  /**
   * The trend value. For `basis: 'strength'` this is a **percentage** change of
   * the estimated 1RM; for `basis: 'girth'` it is a **centimetre** delta, NOT a
   * percentage — the two are never compared, the UI labels by `basis`.
   */
  changePct: number;
  status: DevelopmentStatus;
  basis: 'strength' | 'girth';
  /** Number of exercises behind a strength trend; 1 for a girth trend. */
  exerciseCount: number;
}

/** Latest size and its deltas for one muscle's girth site. */
export interface MuscleGirth {
  site: GirthSite;
  /** Latest value in cm. For a paired site: the mean of the two sides. */
  lastCm: number;
  /** First-versus-last delta over the site's history, when there is enough span. */
  deltaCm?: number;
  leftCm?: number;
  rightCm?: number;
  /** Left-minus-right magnitude, rounded to 0.1 cm. */
  deltaLrCm?: number;
}

/** One row of the balance table. */
export interface MuscleBalanceRow {
  slug: MuscleSlug;
  name: string;
  strength?: MuscleStrength;
  volume: MuscleVolume;
  development?: MuscleDevelopment;
  girth?: MuscleGirth;
  flags: BalanceFlag[];
  status: MuscleBalanceStatus;
}

/** One coaching-heuristic lift ratio (§4). */
export interface LiftRatioRow {
  key: 'ohpBench' | 'rowBench' | 'deadliftSquat';
  label: string;
  ratio: number;
  band: readonly [number, number];
  verdict: 'below' | 'inside' | 'above';
}

/** The separate waist/hip card. Never part of a muscle ranking. */
export interface WaistSummary extends WaistAssessment {
  waistCm?: number;
  hipsCm?: number;
}

/** The whole report. */
export interface MuscleBalanceReport {
  /** Always exactly 16 rows, in {@link MUSCLES} order. */
  rows: MuscleBalanceRow[];
  /** How many of the 16 muscles carry each signal. */
  coverage: { strength: number; volume: number; size: number };
  liftRatios: LiftRatioRow[];
  waist?: WaistSummary;
  hasBodyWeight: boolean;
  hasReferenceSex: boolean;
}

// ---------------------------------------------------------------------------
// Constants (§3)
// ---------------------------------------------------------------------------

/** A strength value older than this is an "older PR", not a current level. */
const STALE_PR_DAYS = 90;
/** A set this recent with few reps is a high-confidence estimate. */
const CONFIDENT_SET_DAYS = 30;
/** A weigh-in older than this cannot stand in for the bodyweight of a set. */
const BODYWEIGHT_MAX_AGE_DAYS = 180;
/** Tested at the very edges, so the constants are named rather than inlined. */
const VOLUME_WINDOW_DAYS = 28;
const SHORT_WINDOW_DAYS = 7;
/** The volume average divides the 28-day sum by the number of weeks in it. */
const VOLUME_WINDOW_WEEKS = VOLUME_WINDOW_DAYS / 7;
/** §3.3: the trend window is 12 weeks, split into two 6-week halves. */
const DEVELOPMENT_WINDOW_WEEKS = 12;
/** §3.3/§3.4: a size trend needs at least eight weeks of history. */
const GIRTH_TREND_MIN_WEEKS = 8;
/** Epley degrades past twelve reps, so those sets produce no estimate (§3.1). */
const MIN_ESTIMATE_REPS = 1;
const MAX_ESTIMATE_REPS = 12;
/** §2.6: at or above this left/right difference the asymmetry is notable. */
const SIDE_IMBALANCE_CM = 1.0;
/** The top of the productive volume band, shared with the body map. */
const PRODUCTIVE_MAX_SETS = SCORE_CONFIG.saturatingSets;

/** Volume bands, edges exactly as tabulated in §2.2. */
const VOLUME_BAND_EDGES = {
  /** `>0–3.9` = minimal, so anything below 4 that is not 0. */
  minimalMax: 4,
  lowMax: 10,
  productiveMax: PRODUCTIVE_MAX_SETS,
} as const;

/** Development bands, edges exactly as tabulated in §3.3. */
const DEVELOPMENT_BAND_EDGES = {
  decliningMax: -5,
  stableMax: 5,
  steadyMax: 15,
} as const;

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

/**
 * A set that can produce an estimated 1RM: done, not a warmup, with a real
 * weight and 1–12 reps. Warmups, incomplete sets and bodyweight-only sets are
 * excluded, the last because a ratio with a zero numerator is not a rating.
 */
function isEstimatedSet(set: ExerciseSet): boolean {
  return (
    set.isDone &&
    !set.isWarmup &&
    Number.isFinite(set.weightKg) &&
    set.weightKg > 0 &&
    Number.isFinite(set.reps) &&
    set.reps >= MIN_ESTIMATE_REPS &&
    set.reps <= MAX_ESTIMATE_REPS
  );
}

/** A set that counts toward volume: done, not a warmup. Reps/weight irrelevant. */
function isVolumeSet(set: ExerciseSet): boolean {
  return set.isDone && !set.isWarmup;
}

/** Normalises a date-ish string to its `yyyy-mm-dd` day key, or undefined. */
function dayKey(value: string): string | undefined {
  const parsed = parseISODate(value);
  if (!Number.isFinite(parsed.getTime())) return undefined;
  return toISODate(parsed);
}

/** Local-day distance from `now` to `date`, or undefined when unparseable. */
function daysAgoOf(date: string, today: Date): number | undefined {
  const distance = daysBetween(date, today);
  return Number.isFinite(distance) ? distance : undefined;
}

/**
 * Lookup-only exercise used to resolve an anchor lift's targets without
 * depending on the user's library.
 *
 * `resolveMuscleTargets` switches on `name` for every seeded exercise and all
 * five anchor lifts are seeds, so `muscleGroup` is never consulted here. A test
 * pins the resulting primary sets to the seven §3.1 muscles, which is what
 * fails loudly if that ever stops being true.
 */
function anchorLookupExercise(name: string): Exercise {
  return {
    id: `standard:${name}`,
    name,
    muscleGroup: 'fullBody',
    equipment: 'barbell',
    isCustom: false,
    createdAt: '1970-01-01T00:00:00.000Z',
  };
}

/**
 * The muscles at least one anchor lift trains as a **primary** target — the
 * seven of §3.1. Independent of the data present: a muscle's standard exists
 * whether or not the user has logged the lift.
 */
function collectAnchorPrimarySlugs(): ReadonlySet<MuscleSlug> {
  const slugs = new Set<MuscleSlug>();
  for (const key of ANCHOR_LIFT_KEYS) {
    const standard = LIFT_STANDARDS[key];
    for (const target of resolveMuscleTargets(anchorLookupExercise(standard.exerciseName))) {
      if (target.weight === 1) slugs.add(target.slug);
    }
  }
  return slugs;
}

const ANCHOR_PRIMARY_SLUGS: ReadonlySet<MuscleSlug> = collectAnchorPrimarySlugs();

/** Volume band from an average of weighted sets per week (§2.2). */
function volumeBandFor(avgWeeklySets: number): VolumeBand {
  if (!Number.isFinite(avgWeeklySets) || avgWeeklySets <= 0) return 'none';
  if (avgWeeklySets < VOLUME_BAND_EDGES.minimalMax) return 'minimal';
  if (avgWeeklySets < VOLUME_BAND_EDGES.lowMax) return 'low';
  if (avgWeeklySets <= VOLUME_BAND_EDGES.productiveMax) return 'productive';
  return 'high';
}

/** Development band from a trend value (§3.3). */
function developmentStatusFor(changePct: number): DevelopmentStatus {
  if (!Number.isFinite(changePct)) return 'stable';
  if (changePct <= DEVELOPMENT_BAND_EDGES.decliningMax) return 'declining';
  if (changePct < DEVELOPMENT_BAND_EDGES.stableMax) return 'stable';
  if (changePct <= DEVELOPMENT_BAND_EDGES.steadyMax) return 'steady';
  return 'fast';
}

/** §3.1 step 9: confidence in one strength rating. */
function confidenceFor(params: {
  reps: number;
  daysAgo: number;
  fromOlderPR: boolean;
}): StrengthConfidence {
  if (params.fromOlderPR) return 'low';
  if (params.reps <= 5 && params.daysAgo <= CONFIDENT_SET_DAYS) return 'high';
  if (params.reps >= 9 || params.daysAgo > STALE_PR_DAYS) return 'low';
  return 'medium';
}

// ---------------------------------------------------------------------------
// Bodyweight lookup
// ---------------------------------------------------------------------------

/**
 * Bodyweight entries, normalised to day keys and sorted oldest first, so the
 * lookup below can walk them once. Invalid weights and unparseable dates are
 * dropped rather than trusted — a stored file is user-editable.
 */
function prepareBodyWeights(bodyWeights: readonly BodyWeightEntry[]): BodyWeightEntry[] {
  const prepared: BodyWeightEntry[] = [];
  for (const entry of bodyWeights) {
    const date = dayKey(entry.date);
    if (date === undefined) continue;
    if (!Number.isFinite(entry.weightKg) || entry.weightKg <= 0) continue;
    prepared.push({ ...entry, date });
  }
  return prepared.sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * The nearest weigh-in **on or before** `dateISO`, at most 180 days older, or
 * `undefined` (§3.1 step 3). An older entry is never used: a two-year-old
 * weigh-in is not this set's denominator.
 */
function bodyWeightAt(dateISO: string, weights: readonly BodyWeightEntry[]): number | undefined {
  let best: BodyWeightEntry | undefined;
  for (const entry of weights) {
    if (daysBetween(entry.date, dateISO) < 0) break;
    best = entry;
  }
  if (best === undefined) return undefined;
  if (daysBetween(best.date, dateISO) > BODYWEIGHT_MAX_AGE_DAYS) return undefined;
  return best.weightKg;
}

// ---------------------------------------------------------------------------
// Strength (§3.1)
// ---------------------------------------------------------------------------

/** One qualifying set of an anchor lift, already reduced to a ratio. */
interface AnchorSample {
  exerciseId: string;
  liftKey: LiftKey;
  e1RM: number;
  ratio: number;
  tier: StrengthTier;
  percent: number;
  reps: number;
  daysAgo: number;
  dateISO: string;
}

/**
 * Collects every qualifying anchor-lift set for the given reference sex.
 * Returns nothing when no sex is set: the tables are sex-specific, so there is
 * no neutral answer.
 */
function collectAnchorSamples(params: {
  sessions: readonly WorkoutSession[];
  anchors: ReadonlyMap<string, { liftKey: LiftKey; exercise: Exercise }>;
  bodyWeights: readonly BodyWeightEntry[];
  sex: 'male' | 'female';
  today: Date;
}): AnchorSample[] {
  const samples: AnchorSample[] = [];

  for (const session of params.sessions) {
    const daysAgo = daysAgoOf(session.date, params.today);
    if (daysAgo === undefined || daysAgo < 0) continue; // future-dated: ignore
    const dateISO = dayKey(session.date);
    if (dateISO === undefined) continue;

    for (const set of session.sets) {
      const anchor = params.anchors.get(set.exerciseId);
      if (anchor === undefined) continue;
      if (!isEstimatedSet(set)) continue;

      const e1RM = estimateOneRepMax(set.weightKg, set.reps);
      if (e1RM <= 0) continue;

      const bodyWeight = bodyWeightAt(dateISO, params.bodyWeights) ?? session.bodyWeightKg;
      if (bodyWeight === undefined || !Number.isFinite(bodyWeight) || bodyWeight <= 0) continue;

      const ratio = e1RM / bodyWeight;
      const thresholds = thresholdsFor(anchor.liftKey, params.sex);
      samples.push({
        exerciseId: set.exerciseId,
        liftKey: anchor.liftKey,
        e1RM,
        ratio,
        tier: tierForRatio(ratio, thresholds),
        percent: percentOfIntermediate(ratio, thresholds),
        reps: set.reps,
        daysAgo,
        dateISO,
      });
    }
  }

  return samples;
}

/** The current value of one anchor exercise. */
interface AnchorCurrent {
  exerciseId: string;
  liftKey: LiftKey;
  e1RM: number;
  ratio: number;
  tier: StrengthTier;
  percent: number;
  reps: number;
  daysAgo: number;
  dateISO: string;
  fromOlderPR: boolean;
}

/**
 * Reduces each anchor exercise to one current value: the best e1RM of the last
 * 90 days, or — when there is none — the best historical value flagged
 * `fromOlderPR` (§3.1 step 6). A three-year-old PR is never presented as a
 * current strength level.
 */
function currentAnchors(samples: readonly AnchorSample[]): AnchorCurrent[] {
  const byExercise = new Map<string, AnchorSample[]>();
  for (const sample of samples) {
    const group = byExercise.get(sample.exerciseId);
    if (group === undefined) byExercise.set(sample.exerciseId, [sample]);
    else group.push(sample);
  }

  const currents: AnchorCurrent[] = [];
  byExercise.forEach((group) => {
    const recent = group.filter((sample) => sample.daysAgo <= STALE_PR_DAYS);
    const fromOlderPR = recent.length === 0;
    const pool = fromOlderPR ? group : recent;
    let best = pool[0];
    for (const sample of pool) {
      if (sample.e1RM > best.e1RM) best = sample;
    }
    currents.push({
      exerciseId: best.exerciseId,
      liftKey: best.liftKey,
      e1RM: best.e1RM,
      ratio: best.ratio,
      tier: best.tier,
      percent: best.percent,
      reps: best.reps,
      daysAgo: best.daysAgo,
      dateISO: best.dateISO,
      fromOlderPR,
    });
  });

  return currents;
}

/**
 * Distributes the currents to muscles by **primary target only** (§3.1 step 7):
 * the deadlift credits lower back, gluteal and hamstring but not quadriceps,
 * and the bench press credits chest only. Secondary involvement is real
 * stimulus but is not a strength measurement.
 *
 * Per muscle the entry with the **highest** `percentOfIntermediate` wins
 * (§3.1 step 8), not the lowest: a muscle's capability is best evidenced by the
 * best evidence available.
 */
function strengthBySlug(params: {
  currents: readonly AnchorCurrent[];
  weightsByExercise: ReadonlyMap<string, ReadonlyMap<MuscleSlug, number>>;
}): Map<MuscleSlug, MuscleStrength> {
  const bySlug = new Map<MuscleSlug, MuscleStrength>();

  for (const current of params.currents) {
    const weights = params.weightsByExercise.get(current.exerciseId);
    if (weights === undefined) continue;
    const confidence = confidenceFor({
      reps: current.reps,
      daysAgo: current.daysAgo,
      fromOlderPR: current.fromOlderPR,
    });

    weights.forEach((weight, slug) => {
      if (weight !== 1) return;
      const previous = bySlug.get(slug);
      if (previous !== undefined && previous.percentOfIntermediate >= current.percent) return;
      bySlug.set(slug, {
        tier: current.tier,
        liftKey: current.liftKey,
        liftName: LIFT_STANDARDS[current.liftKey].name,
        exerciseId: current.exerciseId,
        ratio: round(current.ratio, 3),
        percentOfIntermediate: current.percent,
        confidence,
        fromOlderPR: current.fromOlderPR,
        achievedAtISO: current.dateISO,
      });
    });
  }

  return bySlug;
}

// ---------------------------------------------------------------------------
// Volume (§3.2)
// ---------------------------------------------------------------------------

/** Weighted-set totals per muscle for the two windows. */
interface VolumeTotals {
  within28: number;
  within7: number;
}

function collectVolume(params: {
  sessions: readonly WorkoutSession[];
  weightsByExercise: ReadonlyMap<string, ReadonlyMap<MuscleSlug, number>>;
  today: Date;
}): Map<MuscleSlug, VolumeTotals> {
  const totals = new Map<MuscleSlug, VolumeTotals>();

  for (const session of params.sessions) {
    const daysAgo = daysAgoOf(session.date, params.today);
    if (daysAgo === undefined || daysAgo < 0) continue; // future-dated: ignore
    const inWindow = daysAgo <= VOLUME_WINDOW_DAYS - 1;
    if (!inWindow) continue;
    const inShortWindow = daysAgo <= SHORT_WINDOW_DAYS - 1;

    for (const set of session.sets) {
      if (!isVolumeSet(set)) continue;
      const weights = params.weightsByExercise.get(set.exerciseId);
      if (weights === undefined) continue;

      weights.forEach((weight, slug) => {
        const entry = totals.get(slug) ?? { within28: 0, within7: 0 };
        entry.within28 += weight;
        if (inShortWindow) entry.within7 += weight;
        totals.set(slug, entry);
      });
    }
  }

  return totals;
}

function volumeFor(totals: VolumeTotals | undefined): MuscleVolume {
  const within28 = totals?.within28 ?? 0;
  const within7 = totals?.within7 ?? 0;
  const avgWeeklySets = round(within28 / VOLUME_WINDOW_WEEKS, 2);
  return {
    avgWeeklySets,
    last7Days: round(within7, 2),
    band: volumeBandFor(avgWeeklySets),
  };
}

// ---------------------------------------------------------------------------
// Development (§3.3)
// ---------------------------------------------------------------------------

/**
 * Strength trend per muscle.
 *
 * Per exercise: the best e1RM of each session (1–12 reps, done, not a warmup),
 * then `medianHalfChange` over the last 12 weeks. Per muscle: the **median** of
 * those per-exercise changes, restricted to exercises where the muscle is
 * primary. The median is the load-bearing choice — otherwise a muscle would
 * "develop fast" purely because one of its exercises moved.
 */
function collectStrengthDevelopment(params: {
  sessions: readonly WorkoutSession[];
  exercises: readonly Exercise[];
  weightsByExercise: ReadonlyMap<string, ReadonlyMap<MuscleSlug, number>>;
  now: Date;
}): Map<MuscleSlug, MuscleDevelopment> {
  /** Per muscle, the per-exercise percentage changes. */
  const changesBySlug = new Map<MuscleSlug, number[]>();

  for (const exercise of params.exercises) {
    const points: { date: string; value: number }[] = [];

    for (const session of params.sessions) {
      const daysAgo = daysAgoOf(session.date, params.now);
      if (daysAgo === undefined || daysAgo < 0) continue;
      let best = 0;
      for (const set of session.sets) {
        if (set.exerciseId !== exercise.id) continue;
        if (!isEstimatedSet(set)) continue;
        const value = estimateOneRepMax(set.weightKg, set.reps);
        if (value > best) best = value;
      }
      if (best <= 0) continue;
      const dateISO = dayKey(session.date);
      if (dateISO === undefined) continue;
      points.push({ date: dateISO, value: best });
    }

    if (points.length < 2) continue;
    const trend = medianHalfChange(points, DEVELOPMENT_WINDOW_WEEKS, params.now);
    if (trend === undefined) continue;

    const weights = params.weightsByExercise.get(exercise.id);
    if (weights === undefined) continue;
    weights.forEach((weight, slug) => {
      if (weight !== 1) return;
      const list = changesBySlug.get(slug);
      if (list === undefined) changesBySlug.set(slug, [trend.changePct]);
      else list.push(trend.changePct);
    });
  }

  const development = new Map<MuscleSlug, MuscleDevelopment>();
  changesBySlug.forEach((changes, slug) => {
    const centre = median(changes);
    if (centre === undefined) return;
    const changePct = round(centre, 1);
    development.set(slug, {
      changePct,
      status: developmentStatusFor(changePct),
      basis: 'strength',
      exerciseCount: changes.length,
    });
  });
  return development;
}

// ---------------------------------------------------------------------------
// Girth (§3.4)
// ---------------------------------------------------------------------------

/** One site's cleaned history plus its latest reading. */
interface SiteSeries {
  definition: GirthSiteDefinition;
  points: { date: string; cm: number }[];
  lastCm: number;
  leftCm?: number;
  rightCm?: number;
}

/** Mean of the values that exist, rounded to 0.1 cm; undefined when none does. */
function meanOfPresent(values: readonly (number | undefined)[]): number | undefined {
  const present = values.filter(
    (value): value is number => value !== undefined && Number.isFinite(value) && value > 0,
  );
  if (present.length === 0) return undefined;
  return round(present.reduce((sum, value) => sum + value, 0) / present.length, 1);
}

/**
 * A read value that can be trusted as a circumference, or `undefined`.
 *
 * `sanitizeReadings` in the repository already enforces the 10–250 cm window on
 * read and on write, so this is the second line of defence for a caller that
 * passes entries straight in (a test, a future import path). It is a guard, not
 * a sanitiser: nothing is clamped or repaired here.
 */
function usableCm(value: number | undefined): number | undefined {
  if (value === undefined || !Number.isFinite(value) || value <= 0) return undefined;
  return value;
}

/**
 * Builds the per-site history from the measurement entries.
 *
 * A paired site's charted value is the mean of the two sides, matching the
 * repository's per-side series while giving the trend one number to follow; the
 * two sides are reported separately alongside it. Future-dated entries are
 * ignored, exactly like future-dated sessions.
 */
function collectSiteSeries(params: {
  measurements: readonly BodyMeasurementEntry[];
  today: Date;
}): SiteSeries[] {
  const entries = params.measurements
    .map((entry) => ({ entry, date: dayKey(entry.date) }))
    .filter((candidate): candidate is { entry: BodyMeasurementEntry; date: string } => {
      if (candidate.date === undefined) return false;
      const daysAgo = daysAgoOf(candidate.date, params.today);
      return daysAgo !== undefined && daysAgo >= 0;
    })
    .sort((a, b) => a.date.localeCompare(b.date));

  const series: SiteSeries[] = [];
  for (const definition of GIRTH_SITES) {
    const points: { date: string; cm: number }[] = [];
    let leftCm: number | undefined;
    let rightCm: number | undefined;
    let midlineCm: number | undefined;

    for (const { entry, date } of entries) {
      const reading = entry.readings.find((candidate) => candidate.site === definition.site);
      if (reading === undefined) continue;
      if (definition.paired) {
        const left = Number.isFinite(reading.leftCm) ? reading.leftCm : undefined;
        const right = Number.isFinite(reading.rightCm) ? reading.rightCm : undefined;
        const cm = meanOfPresent([left, right]);
        if (cm === undefined) continue;
        points.push({ date, cm });
        leftCm = left ?? leftCm;
        rightCm = right ?? rightCm;
      } else {
        const cm = usableCm(reading.cm);
        if (cm === undefined) continue;
        points.push({ date, cm });
        midlineCm = cm;
      }
    }

    if (points.length === 0) continue;
    const latest = points[points.length - 1];
    const lastCm = definition.paired ? latest.cm : midlineCm ?? latest.cm;
    series.push({
      definition,
      points,
      lastCm: round(lastCm, 1),
      ...(leftCm === undefined ? {} : { leftCm: round(leftCm, 1) }),
      ...(rightCm === undefined ? {} : { rightCm: round(rightCm, 1) }),
    });
  }
  return series;
}

/**
 * Latest size per muscle, plus the left/right flag input.
 *
 * A muscle appears under exactly one site in {@link GIRTH_SITES}; should that
 * ever change, the first site in form order wins, so the output stays
 * deterministic.
 */
function collectGirth(params: {
  measurements: readonly BodyMeasurementEntry[];
  now: Date;
}): Map<MuscleSlug, MuscleGirth> {
  const bySlug = new Map<MuscleSlug, MuscleGirth>();
  const series = collectSiteSeries({ measurements: params.measurements, today: startOfDay(params.now) });

  for (const site of series) {
    const trend = girthTrend(site.points, GIRTH_TREND_MIN_WEEKS, site.definition.noiseCm, params.now);
    const paired =
      site.leftCm !== undefined && site.rightCm !== undefined
        ? asymmetry(site.leftCm, site.rightCm)
        : undefined;

    for (const slug of site.definition.muscles) {
      if (bySlug.has(slug)) continue;
      bySlug.set(slug, {
        site: site.definition.site,
        lastCm: site.lastCm,
        ...(trend === undefined ? {} : { deltaCm: trend.deltaCm }),
        ...(site.leftCm === undefined ? {} : { leftCm: site.leftCm }),
        ...(site.rightCm === undefined ? {} : { rightCm: site.rightCm }),
        ...(paired === undefined ? {} : { deltaLrCm: paired.deltaCm }),
      });
    }
  }

  return bySlug;
}

/**
 * Development for muscles with no strength trend but a girth trend, so a size
 * change still shows as *something* on the row.
 *
 * **`changePct` is a centimetre delta here, not a percentage** (documented on
 * {@link MuscleDevelopment}); the §3.3 bands are applied to it mechanically,
 * which means a 1 cm change reads `stable`. That is intentional and visibly
 * odd on purpose: the UI labels the cell by `basis`, and inventing a separate
 * girth-specific band table would be a second set of thresholds with no
 * evidence behind it.
 */
function applyGirthDevelopment(params: {
  development: Map<MuscleSlug, MuscleDevelopment>;
  girth: ReadonlyMap<MuscleSlug, MuscleGirth>;
}): void {
  params.girth.forEach((entry, slug) => {
    if (params.development.has(slug)) return;
    if (entry.deltaCm === undefined) return;
    params.development.set(slug, {
      changePct: entry.deltaCm,
      status: developmentStatusFor(entry.deltaCm),
      basis: 'girth',
      exerciseCount: 1,
    });
  });
}

// ---------------------------------------------------------------------------
// Flags and status (§4)
// ---------------------------------------------------------------------------

/**
 * The flags of §4, in the documented order, so the array can be rendered as-is:
 *
 *  1. `under-trained`       action  avg < 4 sets/week (and > 0: 0 is "no data")
 *  2. `weak-and-low-volume` action  tier ≤ 2 and avg < 10
 *  3. `strength-lag`        watch   tier ≤ 2 and avg ≥ 10
 *  4. `low-volume`          watch   avg 4–7.9
 *  5. `high-volume`         watch   avg > 20
 *  6. `side-imbalance`      action  girth Δ ≥ 1.0 cm
 *  7. `regressing`          action  development `declining`
 *  8. `strong`              info    tier ≥ 4
 *  9. `fast-development`    info    development `fast`
 * 10. `no-standard`         info    no anchor lift trains this muscle at all
 * 11. `insufficient-data`   info    no strength, no development, no girth
 *
 * `under-trained` requires a non-zero average because §2.2 rates 0 sets/week as
 * "no data": a muscle nobody has ever logged is not under-trained, it is
 * unmeasured, and flagging it as an action item would make every new install
 * open on sixteen red rows.
 *
 * `insufficient-data` looks at the three *stated* signals only — strength,
 * development and size — because it is the reason the strength and size cells
 * read "—". A muscle with plenty of volume but no standard and no measurement
 * still has nothing to say there, so the flag is honest rather than redundant.
 */
function flagsFor(params: {
  slug: MuscleSlug;
  strength: MuscleStrength | undefined;
  volume: MuscleVolume;
  development: MuscleDevelopment | undefined;
  girth: MuscleGirth | undefined;
  /** True when at least one of the three stated signals exists. */
  hasSignalData: boolean;
}): BalanceFlag[] {
  const flags: BalanceFlag[] = [];
  const avg = params.volume.avgWeeklySets;
  const tier = params.strength?.tier;

  if (avg > 0 && avg < VOLUME_BAND_EDGES.minimalMax) {
    flags.push({ key: 'under-trained', severity: 'action' });
  }
  if (tier !== undefined && tier <= 2 && avg < VOLUME_BAND_EDGES.lowMax) {
    flags.push({ key: 'weak-and-low-volume', severity: 'action' });
  }
  if (tier !== undefined && tier <= 2 && avg >= VOLUME_BAND_EDGES.lowMax) {
    flags.push({ key: 'strength-lag', severity: 'watch' });
  }
  if (avg >= VOLUME_BAND_EDGES.minimalMax && avg < 8) {
    flags.push({ key: 'low-volume', severity: 'watch' });
  }
  if (avg > VOLUME_BAND_EDGES.productiveMax) {
    flags.push({ key: 'high-volume', severity: 'watch' });
  }
  if (params.girth?.deltaLrCm !== undefined && params.girth.deltaLrCm >= SIDE_IMBALANCE_CM) {
    flags.push({
      key: 'side-imbalance',
      severity: 'action',
      detail: `${params.girth.deltaLrCm.toFixed(1)} cm left vs right`,
    });
  }
  if (params.development?.status === 'declining') {
    flags.push({ key: 'regressing', severity: 'action' });
  }
  if (tier !== undefined && tier >= 4) {
    flags.push({ key: 'strong', severity: 'info' });
  }
  if (params.development?.status === 'fast') {
    flags.push({ key: 'fast-development', severity: 'info' });
  }
  if (!ANCHOR_PRIMARY_SLUGS.has(params.slug)) {
    flags.push({ key: 'no-standard', severity: 'info' });
  }
  if (!params.hasSignalData) {
    flags.push({ key: 'insufficient-data', severity: 'info' });
  }

  return flags;
}

/**
 * The one-line verdict of §4, first match wins:
 *
 *  1. `lagging`  — any `action` flag;
 *  2. `strong`   — tier ≥ 4, or (tier ≥ 3 and development ≥ +5 and volume ≤ 20);
 *  3. `on-track` — any data at all;
 *  4. `no-data`.
 *
 * **Documented deviation.** §4 is read as "`strong` needs no `watch` flag":
 * a `low-volume` / `high-volume` / `strength-lag` muscle is a tier-4 muscle with
 * something to watch, and the §7 acceptance fixture requires exactly that — the
 * hamstrings at 6 sets/week with a deadlift tier of 4 are `on-track`, not
 * `strong`. The document contradicts itself there; §7 is the acceptance
 * contract, so the status rule follows it and a watch flag blocks the headline
 * verdict. Watch flags still never make a muscle `lagging`.
 */
function statusFor(params: {
  strength: MuscleStrength | undefined;
  volume: MuscleVolume;
  development: MuscleDevelopment | undefined;
  hasAnyData: boolean;
  flags: readonly BalanceFlag[];
}): MuscleBalanceStatus {
  if (params.flags.some((flag) => flag.severity === 'action')) return 'lagging';

  const tier = params.strength?.tier;
  const changePct = params.development?.changePct;
  const strongByTier = tier !== undefined && tier >= 4;
  const strongByTrend =
    tier !== undefined &&
    tier >= 3 &&
    changePct !== undefined &&
    changePct >= 5 &&
    params.volume.avgWeeklySets <= PRODUCTIVE_MAX_SETS;
  const hasWatch = params.flags.some((flag) => flag.severity === 'watch');

  if (!hasWatch && (strongByTier || strongByTrend)) return 'strong';
  return params.hasAnyData ? 'on-track' : 'no-data';
}

// ---------------------------------------------------------------------------
// Lift ratios (§4)
// ---------------------------------------------------------------------------

/** The three coaching-heuristic ratios, with their reference bands. */
const LIFT_RATIO_PAIRS: readonly {
  key: LiftRatioRow['key'];
  label: string;
  numerator: LiftKey;
  denominator: LiftKey;
  band: readonly [number, number];
}[] = [
  { key: 'ohpBench', label: 'OHP / Bench', numerator: 'overheadPress', denominator: 'benchPress', band: [0.6, 0.7] },
  { key: 'rowBench', label: 'Row / Bench', numerator: 'barbellRow', denominator: 'benchPress', band: [0.7, 0.8] },
  {
    key: 'deadliftSquat',
    label: 'Deadlift / Squat',
    numerator: 'deadlift',
    denominator: 'backSquat',
    band: [1.1, 1.25],
  },
];

/**
 * The lift-ratio card. A pair appears **only when both lifts have a current
 * (last-90-days) strength entry**, so a stale PR cannot invent a ratio. The
 * ratio is computed from the current e1RM values, rounded to three decimals,
 * and banded on the reported value so the number and the verdict agree.
 */
function liftRatiosFor(currentByLift: ReadonlyMap<LiftKey, number>): LiftRatioRow[] {
  const rows: LiftRatioRow[] = [];
  for (const pair of LIFT_RATIO_PAIRS) {
    const numerator = currentByLift.get(pair.numerator);
    const denominator = currentByLift.get(pair.denominator);
    if (numerator === undefined || denominator === undefined || denominator <= 0) continue;
    const ratio = round(numerator / denominator, 3);
    const verdict: LiftRatioRow['verdict'] =
      ratio < pair.band[0] ? 'below' : ratio > pair.band[1] ? 'above' : 'inside';
    rows.push({ key: pair.key, label: pair.label, ratio, band: pair.band, verdict });
  }
  return rows;
}

// ---------------------------------------------------------------------------
// Waist (§2.5)
// ---------------------------------------------------------------------------

/**
 * Waist and hip from the most recent measurement that carries either. Both are
 * midline sites and neither is part of any muscle ranking.
 */
function latestWaistAndHips(entries: readonly { entry: BodyMeasurementEntry; date: string }[]): {
  waistCm?: number;
  hipsCm?: number;
} {
  let waistCm: number | undefined;
  let hipsCm: number | undefined;

  for (let index = entries.length - 1; index >= 0; index -= 1) {
    const { entry } = entries[index];
    const waist = entry.readings.find((reading) => reading.site === 'waist');
    const hips = entry.readings.find((reading) => reading.site === 'hips');
    if (waistCm === undefined) waistCm = usableCm(waist?.cm);
    if (hipsCm === undefined) hipsCm = usableCm(hips?.cm);
    if (waistCm !== undefined && hipsCm !== undefined) break;
  }

  return {
    ...(waistCm === undefined ? {} : { waistCm }),
    ...(hipsCm === undefined ? {} : { hipsCm }),
  };
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

/**
 * Computes the whole report.
 *
 * `now` defaults to `new Date()` exactly once, at this entry point; everything
 * below receives it. Future-dated sessions and measurements are ignored
 * everywhere, and day maths always goes through `src/lib/dates.ts`, never raw
 * millisecond arithmetic.
 */
export function computeMuscleBalance(input: {
  sessions: readonly WorkoutSession[];
  exercises: readonly Exercise[];
  bodyWeights: readonly BodyWeightEntry[];
  measurements: readonly BodyMeasurementEntry[];
  settings: MuscleBalanceSettings;
  now?: Date;
}): MuscleBalanceReport {
  const now = input.now ?? new Date();
  const today = startOfDay(now);
  const referenceSex = input.settings.referenceSex;

  /** Per-exercise collapsed primary/secondary weights, shared by every signal. */
  const weightsByExercise = new Map<string, ReadonlyMap<MuscleSlug, number>>();
  for (const exercise of input.exercises) {
    weightsByExercise.set(exercise.id, collapseTargetWeights(resolveMuscleTargets(exercise)));
  }

  /** Anchor exercises present in the user's library, keyed by id. */
  const anchors = new Map<string, { liftKey: LiftKey; exercise: Exercise }>();
  for (const exercise of input.exercises) {
    const liftKey = anchorLiftForExerciseName(exercise.name);
    if (liftKey !== undefined) anchors.set(exercise.id, { liftKey, exercise });
  }

  // --- Signals -----------------------------------------------------------
  const bodyWeights = prepareBodyWeights(input.bodyWeights);
  const anchorSamples =
    referenceSex === undefined
      ? []
      : collectAnchorSamples({ sessions: input.sessions, anchors, bodyWeights, sex: referenceSex, today });
  const currents = currentAnchors(anchorSamples);
  const strength = strengthBySlug({ currents, weightsByExercise });

  /** The current e1RM per lift, for the ratio card; stale PRs are excluded. */
  const currentByLift = new Map<LiftKey, number>();
  for (const current of currents) {
    if (current.fromOlderPR) continue;
    const previous = currentByLift.get(current.liftKey);
    if (previous === undefined || current.e1RM > previous) {
      currentByLift.set(current.liftKey, current.e1RM);
    }
  }

  const volumeTotals = collectVolume({
    sessions: input.sessions,
    weightsByExercise,
    today,
  });
  const development = collectStrengthDevelopment({
    sessions: input.sessions,
    exercises: input.exercises,
    weightsByExercise,
    now,
  });
  const girth = collectGirth({ measurements: input.measurements, now });
  applyGirthDevelopment({ development, girth });

  // --- Waist -------------------------------------------------------------
  let waist: WaistSummary | undefined;
  if (referenceSex !== undefined) {
    const entries = input.measurements
      .map((entry) => ({ entry, date: dayKey(entry.date) }))
      .filter((candidate): candidate is { entry: BodyMeasurementEntry; date: string } => {
        if (candidate.date === undefined) return false;
        const daysAgo = daysAgoOf(candidate.date, today);
        return daysAgo !== undefined && daysAgo >= 0;
      })
      .sort((a, b) => a.date.localeCompare(b.date));

    const { waistCm, hipsCm } = latestWaistAndHips(entries);
    if (waistCm !== undefined || hipsCm !== undefined) {
      const assessment = waistBands({
        waistCm,
        hipsCm,
        heightCm: input.settings.heightCm,
        sex: referenceSex,
      });
      waist = { ...assessment, waistCm, hipsCm };
    }
  }

  // --- Rows --------------------------------------------------------------
  const rows: MuscleBalanceRow[] = MUSCLES.map((muscle) => {
    const strengthEntry = strength.get(muscle.slug);
    const volume = volumeFor(volumeTotals.get(muscle.slug));
    const developmentEntry = development.get(muscle.slug);
    const girthEntry = girth.get(muscle.slug);
    /** Any of the three stated signals, i.e. a non-empty strength/size cell. */
    const hasSignalData =
      strengthEntry !== undefined || developmentEntry !== undefined || girthEntry !== undefined;
    const hasAnyData = hasSignalData || volume.avgWeeklySets > 0;

    const flags = flagsFor({
      slug: muscle.slug,
      strength: strengthEntry,
      volume,
      development: developmentEntry,
      girth: girthEntry,
      hasSignalData,
    });
    const status = statusFor({
      strength: strengthEntry,
      volume,
      development: developmentEntry,
      hasAnyData,
      flags,
    });

    return {
      slug: muscle.slug,
      name: muscle.label,
      ...(strengthEntry === undefined ? {} : { strength: strengthEntry }),
      volume,
      ...(developmentEntry === undefined ? {} : { development: developmentEntry }),
      ...(girthEntry === undefined ? {} : { girth: girthEntry }),
      flags,
      status,
    };
  });

  const coverage = {
    strength: rows.filter((row) => row.strength !== undefined).length,
    volume: rows.filter((row) => row.volume.avgWeeklySets > 0).length,
    size: rows.filter((row) => row.girth !== undefined).length,
  };

  return {
    rows,
    coverage,
    liftRatios: liftRatiosFor(currentByLift),
    ...(waist === undefined ? {} : { waist }),
    hasBodyWeight: bodyWeights.length > 0,
    hasReferenceSex: referenceSex !== undefined,
  };
}
