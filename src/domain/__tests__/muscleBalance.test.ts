/// <reference types="jest" />

import { computeMuscleBalance } from '@/domain/muscleBalance';
import type { MuscleBalanceReport, MuscleBalanceRow } from '@/domain/muscleBalance';
import { MUSCLES, type MuscleSlug } from '@/domain/muscles';
import type {
  BodyMeasurementEntry,
  BodyWeightEntry,
  Exercise,
  ExerciseSet,
  GirthReading,
  WorkoutSession,
} from '@/domain/types';
import { addDays, toISODate } from '@/lib/dates';

// ---------------------------------------------------------------------------
// Fixture helpers
// ---------------------------------------------------------------------------

/** A fixed Wednesday morning, so day boundaries are unambiguous. */
const NOW = new Date(2024, 2, 6, 9, 0, 0);

/** Local ISO date `daysAgo` days before {@link NOW}. */
function isoDaysAgo(daysAgo: number): string {
  return toISODate(addDays(NOW, -daysAgo));
}

let fixtureCounter = 0;

function nextSuffix(): string {
  fixtureCounter += 1;
  return String(fixtureCounter);
}

function makeSet(
  exerciseId: string,
  reps: number,
  weightKg: number,
  overrides: Partial<ExerciseSet> = {},
): ExerciseSet {
  return {
    id: `set-${nextSuffix()}`,
    exerciseId,
    setNumber: 1,
    reps,
    weightKg,
    isWarmup: false,
    isDone: true,
    ...overrides,
  };
}

/** `count` identical sets of one exercise. */
function repeatSets(
  exerciseId: string,
  count: number,
  reps: number,
  weightKg: number,
): ExerciseSet[] {
  return Array.from({ length: count }, (_, index) =>
    makeSet(exerciseId, reps, weightKg, { setNumber: index + 1 }),
  );
}

function makeSession(
  daysAgo: number,
  sets: ExerciseSet[],
  overrides: Partial<WorkoutSession> = {},
): WorkoutSession {
  const date = isoDaysAgo(daysAgo);
  return {
    id: `session-${nextSuffix()}`,
    date,
    durationSeconds: 3600,
    startedAt: `${date}T10:00:00.000Z`,
    sets,
    ...overrides,
  };
}

function makeExercise(
  id: string,
  name: string,
  muscleGroup: Exercise['muscleGroup'],
  equipment: Exercise['equipment'],
): Exercise {
  return { id, name, muscleGroup, equipment, isCustom: false, createdAt: '2024-01-01T00:00:00.000Z' };
}

function makeMeasurement(
  daysAgo: number,
  readings: GirthReading[],
  overrides: Partial<BodyMeasurementEntry> = {},
): BodyMeasurementEntry {
  return { id: `measurement-${nextSuffix()}`, date: isoDaysAgo(daysAgo), readings, ...overrides };
}

function makeWeighIn(daysAgo: number, weightKg: number): BodyWeightEntry {
  return { id: `bw-${nextSuffix()}`, date: isoDaysAgo(daysAgo), weightKg };
}

/** The row of one muscle; throws instead of returning a possibly-undefined row. */
function row(report: MuscleBalanceReport, slug: MuscleSlug): MuscleBalanceRow {
  const found = report.rows.find((candidate) => candidate.slug === slug);
  if (found === undefined) throw new Error(`no row for ${slug}`);
  return found;
}

/** Flag keys in the order they were produced. */
function flagKeys(current: MuscleBalanceRow): string[] {
  return current.flags.map((flag) => flag.key);
}

/** Asserts a numeric value is within an inclusive tolerance of the expectation. */
function expectWithin(value: number, expected: number, tolerance: number): void {
  expect(Math.abs(value - expected)).toBeLessThanOrEqual(tolerance);
}

/** Computes the report with everything but the overrides replaced by nothing. */
function computeEmpty(overrides: Partial<Parameters<typeof computeMuscleBalance>[0]> = {}) {
  return computeMuscleBalance({
    sessions: [],
    exercises: [],
    bodyWeights: [],
    measurements: [],
    settings: {},
    now: NOW,
    ...overrides,
  });
}

// ---------------------------------------------------------------------------
// The §7 acceptance fixture, verbatim
// ---------------------------------------------------------------------------

const BENCH = makeExercise('ex-bench', 'Barbell Bench Press', 'chest', 'barbell');
const SQUAT = makeExercise('ex-squat', 'Barbell Back Squat', 'legs', 'barbell');
const DEADLIFT = makeExercise('ex-deadlift', 'Deadlift', 'back', 'barbell');
const OHP = makeExercise('ex-ohp', 'Overhead Press', 'shoulders', 'barbell');
const ROW = makeExercise('ex-row', 'Barbell Row', 'back', 'barbell');
/** Hamstring volume: 1.0 per set and no calves credit, unlike the leg curl. */
const RDL = makeExercise('ex-rdl', 'Romanian Deadlift', 'legs', 'barbell');
const CALF_RAISE = makeExercise('ex-calf', 'Standing Calf Raise', 'legs', 'machine');

const FIXTURE_EXERCISES: Exercise[] = [BENCH, SQUAT, DEADLIFT, OHP, ROW, RDL, CALF_RAISE];

/**
 * Nine sessions, chosen so every line of the §7 table holds:
 *
 *  - 77 and 35 days ago: the two points of the bench (100×3 → 110, 110×3 → 121)
 *    and squat (190×1 → 190, 180×5 → 210) trends, both inside the 12-week
 *    window and one in each half;
 *  - the anchor lifts are logged once each (deadlift, press, row), 7 days ago;
 *  - 23 Romanian-deadlift sets plus the deadlift set make 24 hamstring sets in
 *    28 days = 6.0 sets/week;
 *  - 12 calf-raise sets make calves 3.0 sets/week;
 *  - bench and squat sit outside the 28-day volume window, so their only
 *    contribution is strength and trend.
 */
const FIXTURE_SESSIONS: WorkoutSession[] = [
  makeSession(77, [makeSet(BENCH.id, 3, 100), makeSet(SQUAT.id, 1, 190)]),
  makeSession(35, [makeSet(BENCH.id, 3, 110), makeSet(SQUAT.id, 5, 180)]),
  makeSession(21, repeatSets(RDL.id, 6, 8, 100)),
  makeSession(14, repeatSets(RDL.id, 6, 8, 100)),
  makeSession(10, repeatSets(CALF_RAISE.id, 4, 12, 100)),
  makeSession(7, [
    makeSet(DEADLIFT.id, 2, 220),
    makeSet(OHP.id, 3, 70),
    makeSet(ROW.id, 6, 95),
    ...repeatSets(RDL.id, 6, 8, 100),
  ]),
  makeSession(5, repeatSets(CALF_RAISE.id, 4, 12, 100)),
  makeSession(2, repeatSets(RDL.id, 5, 8, 100)),
  makeSession(1, repeatSets(CALF_RAISE.id, 4, 12, 100)),
];

const FIXTURE_WEIGHTS: BodyWeightEntry[] = [makeWeighIn(84, 80)];

const FIXTURE_MEASUREMENTS: BodyMeasurementEntry[] = [
  makeMeasurement(3, [
    { site: 'waist', cm: 84 },
    { site: 'hips', cm: 100 },
    { site: 'upperArm', leftCm: 38, rightCm: 36.5 },
  ]),
];

function fixtureReport(
  overrides: Partial<Parameters<typeof computeMuscleBalance>[0]> = {},
): MuscleBalanceReport {
  return computeMuscleBalance({
    sessions: FIXTURE_SESSIONS,
    exercises: FIXTURE_EXERCISES,
    bodyWeights: FIXTURE_WEIGHTS,
    measurements: FIXTURE_MEASUREMENTS,
    settings: { referenceSex: 'male', lengthUnit: 'cm', heightCm: 180 },
    now: NOW,
    ...overrides,
  });
}

describe('§7 acceptance fixture', () => {
  it('produces exactly 16 rows in MUSCLES order', () => {
    const report = fixtureReport();
    expect(report.rows).toHaveLength(16);
    expect(report.rows.map((candidate) => candidate.slug)).toEqual(
      MUSCLES.map((muscle) => muscle.slug),
    );
    expect(report.rows.map((candidate) => candidate.name)).toEqual(
      MUSCLES.map((muscle) => muscle.label),
    );
  });

  it('rates the five anchor lifts at tiers 4, 4, 4, 3, 3', () => {
    const report = fixtureReport();
    // Bench 110×3 → 121.0; squat 180×5 → 210.0; deadlift 220×2 → 234.67;
    // press 70×3 → 77.0; row 95×6 → 114.0 — all against 80 kg.
    expect(row(report, 'chest').strength?.tier).toBe(4);
    expect(row(report, 'quadriceps').strength?.tier).toBe(4);
    expect(row(report, 'lower-back').strength?.tier).toBe(4);
    expect(row(report, 'gluteal').strength?.tier).toBe(4);
    expect(row(report, 'hamstring').strength?.tier).toBe(4);
    expect(row(report, 'deltoids').strength?.tier).toBe(3);
    expect(row(report, 'upper-back').strength?.tier).toBe(3);
  });

  it('reports 151 / 175 / 147 / 120 / 143 percent of Intermediate', () => {
    const report = fixtureReport();
    expectWithin(row(report, 'chest').strength?.percentOfIntermediate ?? -1, 151, 0.5);
    expectWithin(row(report, 'quadriceps').strength?.percentOfIntermediate ?? -1, 175, 0.5);
    expectWithin(row(report, 'hamstring').strength?.percentOfIntermediate ?? -1, 147, 0.5);
    expectWithin(row(report, 'deltoids').strength?.percentOfIntermediate ?? -1, 120, 0.5);
    expectWithin(row(report, 'upper-back').strength?.percentOfIntermediate ?? -1, 143, 0.5);
  });

  it('names the lift behind each rating', () => {
    const report = fixtureReport();
    expect(row(report, 'chest').strength?.liftKey).toBe('benchPress');
    expect(row(report, 'chest').strength?.liftName).toBe('Bench Press');
    expect(row(report, 'quadriceps').strength?.liftKey).toBe('backSquat');
    expect(row(report, 'deltoids').strength?.liftKey).toBe('overheadPress');
    expect(row(report, 'upper-back').strength?.liftKey).toBe('barbellRow');
  });

  it('credits the deadlift to lower back, gluteal and hamstring only', () => {
    const report = fixtureReport();
    for (const slug of ['lower-back', 'gluteal', 'hamstring'] as const) {
      expect(row(report, slug).strength?.liftKey).toBe('deadlift');
      expect(row(report, slug).strength?.liftName).toBe('Deadlift');
    }
    // The deadlift lists quadriceps at weight 0.5; secondary involvement is not
    // a strength measurement, so the squat stays the quadriceps' evidence.
    expect(row(report, 'quadriceps').strength?.liftKey).toBe('backSquat');
  });

  it('ratifies calves at 3.0 sets/week as under-trained and lagging', () => {
    const calves = row(fixtureReport(), 'calves');
    expect(calves.volume.avgWeeklySets).toBe(3);
    expect(calves.volume.band).toBe('minimal');
    expect(flagKeys(calves)).toContain('under-trained');
    expect(calves.flags.find((flag) => flag.key === 'under-trained')?.severity).toBe('action');
    expect(calves.status).toBe('lagging');
  });

  it('rates hamstrings at 6.0 sets/week as low-volume but on-track', () => {
    const hamstrings = row(fixtureReport(), 'hamstring');
    expect(hamstrings.volume.avgWeeklySets).toBe(6);
    expect(hamstrings.volume.band).toBe('low');
    expect(flagKeys(hamstrings)).toContain('low-volume');
    expect(hamstrings.flags.find((flag) => flag.key === 'low-volume')?.severity).toBe('watch');
    // A watch flag never makes a muscle lagging, and it suppresses the headline
    // `strong` verdict of a tier-4 muscle (§7 overrides §4's ordering here).
    expect(hamstrings.status).toBe('on-track');
  });

  it('flags the 1.5 cm arm difference as a side imbalance for biceps and triceps', () => {
    const report = fixtureReport();
    for (const slug of ['biceps', 'triceps'] as const) {
      const current = row(report, slug);
      expect(current.girth?.site).toBe('upperArm');
      expect(current.girth?.leftCm).toBe(38);
      expect(current.girth?.rightCm).toBe(36.5);
      expect(current.girth?.deltaLrCm).toBe(1.5);
      expect(flagKeys(current)).toContain('side-imbalance');
      expect(current.flags.find((flag) => flag.key === 'side-imbalance')?.severity).toBe('action');
      expect(current.status).toBe('lagging');
      // Arms have no anchor lift, so `no-standard` sits alongside the action flag.
      expect(flagKeys(current)).toContain('no-standard');
      expect(current.strength).toBeUndefined();
    }
  });

  it('reports the bench press development trend as steady at about +10 %', () => {
    const chest = row(fixtureReport(), 'chest');
    expect(chest.development?.basis).toBe('strength');
    expect(chest.development?.status).toBe('steady');
    expectWithin(chest.development?.changePct ?? -1, 10, 0.05);
  });

  it('reports the squat development trend as steady at about +10.5 %', () => {
    const quadriceps = row(fixtureReport(), 'quadriceps');
    expect(quadriceps.development?.basis).toBe('strength');
    expect(quadriceps.development?.status).toBe('steady');
    expectWithin(quadriceps.development?.changePct ?? -1, 10.5, 0.05);
  });

  it('reports the three lift ratios with their verdicts', () => {
    const report = fixtureReport();
    expect(report.liftRatios).toHaveLength(3);

    const byKey = new Map(report.liftRatios.map((entry) => [entry.key, entry]));
    // OHP 77 / bench 121
    expectWithin(byKey.get('ohpBench')?.ratio ?? -1, 0.636, 0.0005);
    expect(byKey.get('ohpBench')?.verdict).toBe('inside');
    expect(byKey.get('ohpBench')?.band).toEqual([0.6, 0.7]);
    // Row 114 / bench 121
    expectWithin(byKey.get('rowBench')?.ratio ?? -1, 0.942, 0.0005);
    expect(byKey.get('rowBench')?.verdict).toBe('above');
    // Deadlift 234.67 / squat 210
    expectWithin(byKey.get('deadliftSquat')?.ratio ?? -1, 1.117, 0.0005);
    expect(byKey.get('deadliftSquat')?.verdict).toBe('inside');
    expect(byKey.get('deadliftSquat')?.label).toBe('Deadlift / Squat');
  });

  it('reports the waist card as WHR 0.84, WHtR 0.467, band low', () => {
    const waist = fixtureReport().waist;
    expect(waist?.waistCm).toBe(84);
    expect(waist?.hipsCm).toBe(100);
    expect(waist?.waistToHip).toBe(0.84);
    expect(waist?.waistToHeight).toBe(0.467);
    expect(waist?.waistBand).toBe('low');
    expect(waist?.waistToHipElevated).toBe(false);
  });

  it('reports coverage of 7 strength, 13 volume and 5 size cells', () => {
    const report = fixtureReport();
    expect(report.coverage).toEqual({ strength: 7, volume: 13, size: 5 });
    expect(report.hasBodyWeight).toBe(true);
    expect(report.hasReferenceSex).toBe(true);
  });

  it('is deterministic and does not mutate any input', () => {
    const sessionsBefore = JSON.stringify(FIXTURE_SESSIONS);
    const exercisesBefore = JSON.stringify(FIXTURE_EXERCISES);
    const weightsBefore = JSON.stringify(FIXTURE_WEIGHTS);
    const measurementsBefore = JSON.stringify(FIXTURE_MEASUREMENTS);

    const first = fixtureReport();
    const second = fixtureReport();
    expect(second).toEqual(first);

    expect(JSON.stringify(FIXTURE_SESSIONS)).toBe(sessionsBefore);
    expect(JSON.stringify(FIXTURE_EXERCISES)).toBe(exercisesBefore);
    expect(JSON.stringify(FIXTURE_WEIGHTS)).toBe(weightsBefore);
    expect(JSON.stringify(FIXTURE_MEASUREMENTS)).toBe(measurementsBefore);
  });
});

// ---------------------------------------------------------------------------
// Empty and degenerate input
// ---------------------------------------------------------------------------

describe('computeMuscleBalance — empty input', () => {
  it('returns 16 rows, all no-data, without throwing', () => {
    const report = computeEmpty();
    expect(report.rows).toHaveLength(16);
    expect(report.rows.map((candidate) => candidate.slug)).toEqual(
      MUSCLES.map((muscle) => muscle.slug),
    );
    expect(report.rows.every((candidate) => candidate.status === 'no-data')).toBe(true);
    expect(report.rows.every((candidate) => candidate.strength === undefined)).toBe(true);
    expect(report.rows.every((candidate) => candidate.development === undefined)).toBe(true);
    expect(report.rows.every((candidate) => candidate.girth === undefined)).toBe(true);
    expect(report.rows.every((candidate) => candidate.volume.band === 'none')).toBe(true);
    expect(report.coverage).toEqual({ strength: 0, volume: 0, size: 0 });
    expect(report.liftRatios).toEqual([]);
    expect(report.waist).toBeUndefined();
    expect(report.hasBodyWeight).toBe(false);
    expect(report.hasReferenceSex).toBe(false);
  });

  it('never raises under-trained for a muscle nobody has logged', () => {
    const report = computeEmpty();
    expect(report.rows.every((candidate) => !flagKeys(candidate).includes('under-trained'))).toBe(
      true,
    );
    expect(report.rows.every((candidate) => flagKeys(candidate).includes('insufficient-data'))).toBe(
      true,
    );
  });

  it('marks exactly the nine muscles without an anchor lift as no-standard', () => {
    const report = computeEmpty();
    const uncovered = report.rows
      .filter((candidate) => flagKeys(candidate).includes('no-standard'))
      .map((candidate) => candidate.slug);
    expect(uncovered).toEqual([
      'abs',
      'obliques',
      'trapezius',
      'biceps',
      'triceps',
      'forearm',
      'adductors',
      'calves',
      'tibialis',
    ]);
    // The seven with a standard are the §3.1 coverage set.
    const covered = report.rows
      .filter((candidate) => !flagKeys(candidate).includes('no-standard'))
      .map((candidate) => candidate.slug);
    expect(covered).toEqual([
      'lower-back',
      'chest',
      'upper-back',
      'deltoids',
      'quadriceps',
      'hamstring',
      'gluteal',
    ]);
  });

  it('defaults the clock instead of requiring it', () => {
    const report = computeMuscleBalance({
      sessions: [],
      exercises: [],
      bodyWeights: [],
      measurements: [],
      settings: {},
    });
    expect(report.rows).toHaveLength(16);
  });
});

// ---------------------------------------------------------------------------
// Strength pipeline
// ---------------------------------------------------------------------------

describe('computeMuscleBalance — strength', () => {
  it('rates a muscle with no anchor lift as no-standard and without strength', () => {
    const report = computeEmpty({
      sessions: [makeSession(5, repeatSets('ex-curl', 12, 10, 30))],
      exercises: [makeExercise('ex-curl', 'Barbell Curl', 'arms', 'barbell')],
      settings: { referenceSex: 'male' },
      bodyWeights: [makeWeighIn(10, 80)],
    });
    const biceps = row(report, 'biceps');
    expect(biceps.strength).toBeUndefined();
    expect(flagKeys(biceps)).toContain('no-standard');
    expect(biceps.volume.avgWeeklySets).toBe(3);
  });

  it('produces no tier anywhere without a reference sex', () => {
    const report = computeEmpty({
      sessions: [makeSession(5, [makeSet(BENCH.id, 3, 110)])],
      exercises: [BENCH],
      bodyWeights: [makeWeighIn(10, 80)],
      settings: { heightCm: 180 },
    });
    expect(report.hasReferenceSex).toBe(false);
    expect(report.rows.every((candidate) => candidate.strength === undefined)).toBe(true);
    expect(report.liftRatios).toEqual([]);
  });

  it('produces no tier anywhere without a bodyweight', () => {
    const report = computeEmpty({
      sessions: [makeSession(5, [makeSet(BENCH.id, 3, 110)])],
      exercises: [BENCH],
      settings: { referenceSex: 'male' },
    });
    expect(report.hasBodyWeight).toBe(false);
    expect(report.rows.every((candidate) => candidate.strength === undefined)).toBe(true);
  });

  it('falls back to the session bodyweight when no weigh-in qualifies', () => {
    const report = computeEmpty({
      sessions: [makeSession(5, [makeSet(BENCH.id, 3, 110)], { bodyWeightKg: 80 })],
      exercises: [BENCH],
      settings: { referenceSex: 'male' },
    });
    expect(report.hasBodyWeight).toBe(false);
    expect(row(report, 'chest').strength?.ratio).toBe(1.513);
    expect(row(report, 'chest').strength?.tier).toBe(4);
  });

  it('ignores a weigh-in more than 180 days old', () => {
    const report = computeEmpty({
      sessions: [makeSession(10, [makeSet(BENCH.id, 3, 110)])],
      exercises: [BENCH],
      bodyWeights: [makeWeighIn(300, 80)],
      settings: { referenceSex: 'male' },
    });
    expect(row(report, 'chest').strength).toBeUndefined();
  });

  it('accepts a weigh-in inside 180 days but not from the future', () => {
    const inside = computeEmpty({
      sessions: [makeSession(10, [makeSet(BENCH.id, 3, 110)])],
      exercises: [BENCH],
      bodyWeights: [makeWeighIn(170, 80)],
      settings: { referenceSex: 'male' },
    });
    expect(row(inside, 'chest').strength?.tier).toBe(4);

    const futureWeighIn = computeEmpty({
      sessions: [makeSession(10, [makeSet(BENCH.id, 3, 110)])],
      exercises: [BENCH],
      bodyWeights: [makeWeighIn(-2, 80)],
      settings: { referenceSex: 'male' },
    });
    expect(row(futureWeighIn, 'chest').strength).toBeUndefined();
  });

  it('uses the best e1RM of the last 90 days, not an older PR', () => {
    const report = computeEmpty({
      sessions: [
        makeSession(120, [makeSet(BENCH.id, 1, 130)]),
        makeSession(10, [makeSet(BENCH.id, 3, 100)]),
      ],
      exercises: [BENCH],
      bodyWeights: [makeWeighIn(125, 80)],
      settings: { referenceSex: 'male' },
    });
    const chest = row(report, 'chest');
    expect(chest.strength?.fromOlderPR).toBe(false);
    expect(chest.strength?.percentOfIntermediate).toBe(137.5);
    expect(chest.strength?.achievedAtISO).toBe(isoDaysAgo(10));
  });

  it('falls back to the best historical value, flagged as an older PR', () => {
    const report = computeEmpty({
      sessions: [makeSession(200, [makeSet(BENCH.id, 1, 130)])],
      exercises: [BENCH],
      bodyWeights: [makeWeighIn(200, 80)],
      settings: { referenceSex: 'male' },
    });
    const chest = row(report, 'chest');
    expect(chest.strength?.fromOlderPR).toBe(true);
    expect(chest.strength?.confidence).toBe('low');
    expect(chest.strength?.tier).toBe(4);
    // A stale PR cannot invent a lift ratio.
    expect(report.liftRatios).toEqual([]);
  });

  it('reports high confidence for a recent set of five reps or fewer', () => {
    const report = computeEmpty({
      sessions: [makeSession(3, [makeSet(BENCH.id, 3, 110)])],
      exercises: [BENCH],
      bodyWeights: [makeWeighIn(10, 80)],
      settings: { referenceSex: 'male' },
    });
    expect(row(report, 'chest').strength?.confidence).toBe('high');
  });

  it('reports medium confidence for six to eight reps or an older set', () => {
    const middleReps = computeEmpty({
      sessions: [makeSession(3, [makeSet(BENCH.id, 6, 90)])],
      exercises: [BENCH],
      bodyWeights: [makeWeighIn(10, 80)],
      settings: { referenceSex: 'male' },
    });
    expect(row(middleReps, 'chest').strength?.confidence).toBe('medium');

    const olderSet = computeEmpty({
      sessions: [makeSession(45, [makeSet(BENCH.id, 3, 110)])],
      exercises: [BENCH],
      bodyWeights: [makeWeighIn(50, 80)],
      settings: { referenceSex: 'male' },
    });
    expect(row(olderSet, 'chest').strength?.confidence).toBe('medium');
  });

  it('reports low confidence for nine or more reps', () => {
    const report = computeEmpty({
      sessions: [makeSession(3, [makeSet(BENCH.id, 10, 80)])],
      exercises: [BENCH],
      bodyWeights: [makeWeighIn(10, 80)],
      settings: { referenceSex: 'male' },
    });
    expect(row(report, 'chest').strength?.confidence).toBe('low');
  });

  it('excludes warmup sets, unfinished sets and sets above twelve reps', () => {
    const report = computeEmpty({
      sessions: [
        makeSession(4, [
          makeSet(BENCH.id, 1, 200, { isWarmup: true }),
          makeSet(BENCH.id, 1, 200, { isDone: false }),
          makeSet(BENCH.id, 20, 200),
          makeSet(BENCH.id, 3, 100),
        ]),
      ],
      exercises: [BENCH],
      bodyWeights: [makeWeighIn(10, 80)],
      settings: { referenceSex: 'male' },
    });
    // Only 100×3 counts: 110 / 80 = 1.375 → 137.5 %.
    expect(row(report, 'chest').strength?.percentOfIntermediate).toBe(137.5);
    // Volume still counts every done, non-warmup set, reps and weight aside.
    expect(row(report, 'chest').volume.avgWeeklySets).toBe(0.5);
  });

  it('ignores sessions dated in the future', () => {
    const report = computeEmpty({
      sessions: [makeSession(-5, [makeSet(BENCH.id, 1, 200)])],
      exercises: [BENCH],
      bodyWeights: [makeWeighIn(10, 80)],
      settings: { referenceSex: 'male' },
    });
    expect(row(report, 'chest').strength).toBeUndefined();
    expect(row(report, 'chest').volume.avgWeeklySets).toBe(0);
    expect(row(report, 'chest').status).toBe('no-data');
  });

  it('keeps the highest percent when two exercises share one anchor lift', () => {
    const secondBench = makeExercise('ex-bench-2', 'Barbell Bench Press', 'chest', 'barbell');
    const report = computeEmpty({
      // The stronger duplicate is processed first, so the weaker one has to be
      // rejected by the "highest percent wins" guard rather than by ordering.
      sessions: [makeSession(5, [makeSet(secondBench.id, 3, 110), makeSet(BENCH.id, 3, 100)])],
      exercises: [BENCH, secondBench],
      bodyWeights: [makeWeighIn(10, 80)],
      settings: { referenceSex: 'male' },
    });
    const chest = row(report, 'chest');
    expect(chest.strength?.percentOfIntermediate).toBe(151.3);
    expect(chest.strength?.exerciseId).toBe('ex-bench-2');
    // The ratio card takes the best current e1RM for the lift, not the last set.
    expect(report.liftRatios).toEqual([]);
  });

  it('uses the female table when the reference sex is female', () => {
    const sessions = [makeSession(5, [makeSet(BENCH.id, 3, 110)])];
    const exercises = [BENCH];
    const bodyWeights = [makeWeighIn(10, 80)];

    const male = computeEmpty({ sessions, exercises, bodyWeights, settings: { referenceSex: 'male' } });
    const female = computeEmpty({
      sessions,
      exercises,
      bodyWeights,
      settings: { referenceSex: 'female' },
    });
    // 121 / 80 = 1.5125: Advanced for male (1.50), Elite for female (1.50).
    expect(row(male, 'chest').strength?.tier).toBe(4);
    expect(row(male, 'chest').strength?.percentOfIntermediate).toBe(151.3);
    expect(row(female, 'chest').strength?.tier).toBe(5);
    expect(row(female, 'chest').strength?.percentOfIntermediate).toBe(201.7);
  });

  it('reports a ratio below its band', () => {
    const report = computeEmpty({
      sessions: [makeSession(5, [makeSet(BENCH.id, 3, 110), makeSet(OHP.id, 3, 40)])],
      exercises: [BENCH, OHP],
      bodyWeights: [makeWeighIn(10, 80)],
      settings: { referenceSex: 'male' },
    });
    // 44 / 121 = 0.364, below the 0.60–0.70 band; only this pair qualifies.
    expect(report.liftRatios).toHaveLength(1);
    expect(report.liftRatios[0].key).toBe('ohpBench');
    expect(report.liftRatios[0].ratio).toBe(0.364);
    expect(report.liftRatios[0].verdict).toBe('below');
  });

  it('omits a pair when one of the two lifts has no entry', () => {
    const report = computeEmpty({
      sessions: [makeSession(5, [makeSet(BENCH.id, 3, 110)])],
      exercises: [BENCH],
      bodyWeights: [makeWeighIn(10, 80)],
      settings: { referenceSex: 'male' },
    });
    expect(report.liftRatios).toEqual([]);
  });

  it('ignores entries whose dates cannot be parsed', () => {
    const report = computeEmpty({
      sessions: [
        { id: 'session-broken', date: 'not-a-date', durationSeconds: 60, startedAt: '', sets: [makeSet(BENCH.id, 3, 110)] },
      ],
      exercises: [BENCH],
      bodyWeights: [{ id: 'bw-broken', date: 'not-a-date', weightKg: 80 }],
      measurements: [{ id: 'm-broken', date: 'not-a-date', readings: [{ site: 'calf', cm: 36 }] }],
      settings: { referenceSex: 'male', heightCm: 180 },
    });
    expect(report.hasBodyWeight).toBe(false);
    expect(report.rows.every((candidate) => candidate.strength === undefined)).toBe(true);
    expect(report.rows.every((candidate) => candidate.volume.avgWeeklySets === 0)).toBe(true);
    expect(report.coverage.size).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Volume bands and the flags that read them
// ---------------------------------------------------------------------------

const LEG_EXTENSION = makeExercise('ex-leg-ext', 'Leg Extension', 'legs', 'machine');

/** `sessionCount` sessions of `setsPerSession` quadriceps-only sets, inside 28 days. */
function legExtensionSessions(setsPerSession: number, sessionCount: number): WorkoutSession[] {
  return Array.from({ length: sessionCount }, (_, index) =>
    makeSession(2 + index * 6, repeatSets(LEG_EXTENSION.id, setsPerSession, 10, 50)),
  );
}

describe('computeMuscleBalance — volume', () => {
  it('bands 4 sets/week as low and flags it low-volume without under-trained', () => {
    const report = computeEmpty({
      sessions: legExtensionSessions(4, 4),
      exercises: [LEG_EXTENSION],
      settings: { referenceSex: 'male' },
    });
    const quadriceps = row(report, 'quadriceps');
    expect(quadriceps.volume.avgWeeklySets).toBe(4);
    expect(quadriceps.volume.band).toBe('low');
    expect(flagKeys(quadriceps)).toContain('low-volume');
    expect(flagKeys(quadriceps)).not.toContain('under-trained');
    // Volume alone is not one of the three stated signals, so the strength and
    // size cells still have nothing to report.
    expect(flagKeys(quadriceps)).toEqual(['low-volume', 'insufficient-data']);
    expect(quadriceps.status).toBe('on-track');
  });

  it('flags 3.75 sets/week as under-trained', () => {
    const report = computeEmpty({
      sessions: legExtensionSessions(15, 1),
      exercises: [LEG_EXTENSION],
      settings: { referenceSex: 'male' },
    });
    const quadriceps = row(report, 'quadriceps');
    expect(quadriceps.volume.avgWeeklySets).toBe(3.75);
    expect(quadriceps.volume.band).toBe('minimal');
    expect(flagKeys(quadriceps)).toContain('under-trained');
    expect(quadriceps.status).toBe('lagging');
  });

  it('bands 20 sets/week as productive and 21 as high', () => {
    const productive = computeEmpty({
      sessions: legExtensionSessions(20, 4),
      exercises: [LEG_EXTENSION],
      settings: { referenceSex: 'male' },
    });
    expect(row(productive, 'quadriceps').volume.avgWeeklySets).toBe(20);
    expect(row(productive, 'quadriceps').volume.band).toBe('productive');
    expect(flagKeys(row(productive, 'quadriceps'))).not.toContain('high-volume');

    const high = computeEmpty({
      sessions: legExtensionSessions(21, 4),
      exercises: [LEG_EXTENSION],
      settings: { referenceSex: 'male' },
    });
    expect(row(high, 'quadriceps').volume.avgWeeklySets).toBe(21);
    expect(row(high, 'quadriceps').volume.band).toBe('high');
    expect(flagKeys(row(high, 'quadriceps'))).toContain('high-volume');
  });

  it('reports the last seven days alongside the four-week average', () => {
    const report = computeEmpty({
      sessions: [makeSession(20, repeatSets(LEG_EXTENSION.id, 8, 10, 50)), makeSession(1, repeatSets(LEG_EXTENSION.id, 4, 10, 50))],
      exercises: [LEG_EXTENSION],
      settings: { referenceSex: 'male' },
    });
    expect(row(report, 'quadriceps').volume.avgWeeklySets).toBe(3);
    expect(row(report, 'quadriceps').volume.last7Days).toBe(4);
  });

  it('weights a secondary muscle at 0.5', () => {
    const report = computeEmpty({
      sessions: [makeSession(3, repeatSets(BENCH.id, 8, 10, 60))],
      exercises: [BENCH],
      settings: { referenceSex: 'male' },
    });
    expect(row(report, 'chest').volume.avgWeeklySets).toBe(2);
    expect(row(report, 'triceps').volume.avgWeeklySets).toBe(1);
    expect(row(report, 'deltoids').volume.avgWeeklySets).toBe(1);
  });

  it('flags weak-and-low-volume for a tier-2 muscle with little work', () => {
    const report = computeEmpty({
      sessions: Array.from({ length: 4 }, (_, index) =>
        makeSession(2 + index * 6, repeatSets(BENCH.id, 2, 5, 60)),
      ),
      exercises: [BENCH],
      bodyWeights: [makeWeighIn(30, 80)],
      settings: { referenceSex: 'male' },
    });
    const chest = row(report, 'chest');
    expect(chest.strength?.tier).toBe(2);
    expect(chest.volume.avgWeeklySets).toBe(2);
    expect(flagKeys(chest)).toContain('under-trained');
    expect(flagKeys(chest)).toContain('weak-and-low-volume');
    expect(chest.status).toBe('lagging');
  });

  it('flags strength-lag for a tier-2 muscle with enough work', () => {
    const report = computeEmpty({
      sessions: Array.from({ length: 4 }, (_, index) =>
        makeSession(2 + index * 6, repeatSets(BENCH.id, 10, 5, 60)),
      ),
      exercises: [BENCH],
      bodyWeights: [makeWeighIn(30, 80)],
      settings: { referenceSex: 'male' },
    });
    const chest = row(report, 'chest');
    expect(chest.strength?.tier).toBe(2);
    expect(chest.volume.avgWeeklySets).toBe(10);
    expect(flagKeys(chest)).toContain('strength-lag');
    expect(flagKeys(chest)).not.toContain('weak-and-low-volume');
    expect(flagKeys(chest)).not.toContain('low-volume');
    expect(chest.status).toBe('on-track');
  });
});

// ---------------------------------------------------------------------------
// Development and its flags
// ---------------------------------------------------------------------------

describe('computeMuscleBalance — development', () => {
  it('flags a declining trend as regressing', () => {
    const report = computeEmpty({
      sessions: [
        makeSession(77, [makeSet(BENCH.id, 3, 110)]),
        makeSession(35, [makeSet(BENCH.id, 3, 100)]),
      ],
      exercises: [BENCH],
      bodyWeights: [makeWeighIn(84, 80)],
      settings: { referenceSex: 'male' },
    });
    const chest = row(report, 'chest');
    expect(chest.development?.status).toBe('declining');
    expect(chest.development?.changePct).toBe(-9.1);
    expect(flagKeys(chest)).toContain('regressing');
    expect(chest.status).toBe('lagging');
  });

  it('flags a fast trend as fast-development', () => {
    const report = computeEmpty({
      sessions: [
        makeSession(77, [makeSet(BENCH.id, 3, 90)]),
        makeSession(35, [makeSet(BENCH.id, 3, 110)]),
      ],
      exercises: [BENCH],
      bodyWeights: [makeWeighIn(84, 80)],
      settings: { referenceSex: 'male' },
    });
    const chest = row(report, 'chest');
    // 99 → 121 = +22.2 %
    expect(chest.development?.status).toBe('fast');
    expect(chest.development?.changePct).toBe(22.2);
    expect(flagKeys(chest)).toContain('fast-development');
  });

  it('reports stable for a change inside ±5 %', () => {
    const report = computeEmpty({
      sessions: [
        makeSession(77, [makeSet(BENCH.id, 3, 100)]),
        makeSession(35, [makeSet(BENCH.id, 3, 101)]),
      ],
      exercises: [BENCH],
      bodyWeights: [makeWeighIn(84, 80)],
      settings: { referenceSex: 'male' },
    });
    expect(row(report, 'chest').development?.status).toBe('stable');
  });

  it('takes the median across the exercises where the muscle is primary', () => {
    const incline = makeExercise('ex-incline', 'Incline Dumbbell Press', 'chest', 'dumbbell');
    const report = computeEmpty({
      sessions: [
        makeSession(77, [makeSet(BENCH.id, 3, 100), makeSet(incline.id, 8, 30)]),
        makeSession(35, [makeSet(BENCH.id, 3, 103), makeSet(incline.id, 8, 39)]),
      ],
      exercises: [BENCH, incline],
      bodyWeights: [makeWeighIn(84, 80)],
      settings: { referenceSex: 'male' },
    });
    const chest = row(report, 'chest');
    // Bench 110 → 113.3 (+3 %), incline 38 → 49.4 (+30 %) → median +16.5 %.
    expect(chest.development?.exerciseCount).toBe(2);
    expect(chest.development?.status).toBe('fast');
    expectWithin(chest.development?.changePct ?? -1, 16.5, 0.2);
  });

  it('needs both halves of the window before it reports a trend', () => {
    const report = computeEmpty({
      sessions: [makeSession(20, [makeSet(BENCH.id, 3, 100)]), makeSession(5, [makeSet(BENCH.id, 3, 110)])],
      exercises: [BENCH],
      bodyWeights: [makeWeighIn(30, 80)],
      settings: { referenceSex: 'male' },
    });
    expect(row(report, 'chest').development).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Girth
// ---------------------------------------------------------------------------

describe('computeMuscleBalance — girth', () => {
  const CALVES_READING: GirthReading[] = [{ site: 'calf', leftCm: 36, rightCm: 36 }];

  it('reports the latest value and the delta over a long enough history', () => {
    const report = computeEmpty({
      measurements: [
        makeMeasurement(100, CALVES_READING),
        makeMeasurement(10, [{ site: 'calf', leftCm: 37.5, rightCm: 37.5 }]),
      ],
      settings: { referenceSex: 'male' },
    });
    const calves = row(report, 'calves');
    expect(calves.girth?.site).toBe('calf');
    expect(calves.girth?.lastCm).toBe(37.5);
    expect(calves.girth?.deltaCm).toBe(1.5);
    // No strength trend exists, so the size trend carries the development cell.
    expect(calves.development?.basis).toBe('girth');
    expect(calves.development?.changePct).toBe(1.5);
    expect(calves.development?.status).toBe('stable');
  });

  it('omits the delta when the history is shorter than eight weeks', () => {
    const report = computeEmpty({
      measurements: [
        makeMeasurement(40, CALVES_READING),
        makeMeasurement(10, [{ site: 'calf', leftCm: 37.5, rightCm: 37.5 }]),
      ],
      settings: { referenceSex: 'male' },
    });
    expect(row(report, 'calves').girth?.lastCm).toBe(37.5);
    expect(row(report, 'calves').girth?.deltaCm).toBeUndefined();
    expect(row(report, 'calves').development).toBeUndefined();
  });

  it('reports a 0.5 cm difference as info without a flag', () => {
    const report = computeEmpty({
      measurements: [makeMeasurement(5, [{ site: 'upperArm', leftCm: 38, rightCm: 37.5 }])],
      settings: { referenceSex: 'male' },
    });
    const biceps = row(report, 'biceps');
    expect(biceps.girth?.deltaLrCm).toBe(0.5);
    expect(flagKeys(biceps)).not.toContain('side-imbalance');
    expect(biceps.status).toBe('on-track');
  });

  it('reports a paired site average as the latest value', () => {
    const report = computeEmpty({
      measurements: [makeMeasurement(5, [{ site: 'upperArm', leftCm: 38, rightCm: 36.5 }])],
      settings: { referenceSex: 'male' },
    });
    expect(row(report, 'biceps').girth?.lastCm).toBe(37.3);
  });

  it('accepts a reading with only one side', () => {
    const report = computeEmpty({
      measurements: [makeMeasurement(5, [{ site: 'thigh', leftCm: 60 }])],
      settings: { referenceSex: 'male' },
    });
    const quadriceps = row(report, 'quadriceps');
    expect(quadriceps.girth?.leftCm).toBe(60);
    expect(quadriceps.girth?.rightCm).toBeUndefined();
    expect(quadriceps.girth?.deltaLrCm).toBeUndefined();
    expect(quadriceps.girth?.lastCm).toBe(60);
  });

  it('ignores future-dated measurements', () => {
    const report = computeEmpty({
      measurements: [makeMeasurement(-3, CALVES_READING)],
      settings: { referenceSex: 'male' },
    });
    expect(row(report, 'calves').girth).toBeUndefined();
  });

  it('ignores readings that carry no usable value', () => {
    const report = computeEmpty({
      // A paired reading with neither side and a midline reading of 0 can only
      // arrive from a hand-edited file; both are skipped, not repaired.
      measurements: [makeMeasurement(5, [{ site: 'upperArm' }, { site: 'waist', cm: 0 }])],
      settings: { referenceSex: 'male', heightCm: 180 },
    });
    expect(report.coverage.size).toBe(0);
    expect(report.waist).toBeUndefined();
  });

  it('prefers a strength trend over a girth trend for the same muscle', () => {
    const report = computeEmpty({
      sessions: [
        makeSession(77, [makeSet(BENCH.id, 3, 100)]),
        makeSession(35, [makeSet(BENCH.id, 3, 105)]),
      ],
      exercises: [BENCH],
      bodyWeights: [makeWeighIn(84, 80)],
      measurements: [
        makeMeasurement(100, [{ site: 'chest', cm: 100 }]),
        makeMeasurement(10, [{ site: 'chest', cm: 104 }]),
      ],
      settings: { referenceSex: 'male' },
    });
    const chest = row(report, 'chest');
    expect(chest.girth?.deltaCm).toBe(4);
    expect(chest.development?.basis).toBe('strength');
    expect(chest.development?.status).toBe('steady');
  });

  it('reports the waist and hip card only when a reference sex is set', () => {
    const withSex = computeEmpty({
      measurements: [makeMeasurement(4, [{ site: 'waist', cm: 84 }, { site: 'hips', cm: 100 }])],
      settings: { referenceSex: 'female', heightCm: 170 },
    });
    // Female cut-offs: 84 cm is increased (> 80), 84/100 = 0.84 is not elevated.
    expect(withSex.waist?.waistBand).toBe('increased');
    expect(withSex.waist?.waistToHip).toBe(0.84);
    expect(withSex.waist?.waistToHipElevated).toBe(false);
    expect(withSex.waist?.waistToHeight).toBe(0.494);

    const withoutSex = computeEmpty({
      measurements: [makeMeasurement(4, [{ site: 'waist', cm: 84 }])],
      settings: { heightCm: 170 },
    });
    expect(withoutSex.waist).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Flag ordering
// ---------------------------------------------------------------------------

describe('computeMuscleBalance — flag order', () => {
  it('emits the action flags in the documented order', () => {
    // A tier-1 decliner with almost no volume:
    // under-trained (1), weak-and-low-volume (2), regressing (7).
    const report = computeEmpty({
      sessions: [
        makeSession(77, [makeSet(BENCH.id, 3, 50)]),
        makeSession(35, [makeSet(BENCH.id, 3, 46)]),
        makeSession(10, repeatSets(BENCH.id, 2, 5, 45)),
      ],
      exercises: [BENCH],
      measurements: [
        makeMeasurement(60, [{ site: 'upperArm', leftCm: 38, rightCm: 38 }]),
        makeMeasurement(2, [{ site: 'upperArm', leftCm: 38, rightCm: 36.5 }]),
      ],
      bodyWeights: [makeWeighIn(84, 80)],
      settings: { referenceSex: 'male' },
    });
    const chest = row(report, 'chest');
    expect(chest.strength?.tier).toBe(1);
    expect(chest.development?.status).toBe('declining');
    expect(flagKeys(chest)).toEqual(['under-trained', 'weak-and-low-volume', 'regressing']);
    // side-imbalance (6) comes before no-standard (10).
    expect(flagKeys(row(report, 'biceps'))).toEqual(['side-imbalance', 'no-standard']);
  });

  it('emits a watch flag before an info flag', () => {
    expect(flagKeys(row(fixtureReport(), 'hamstring'))).toEqual(['low-volume', 'strong']);
  });

  it('puts no-standard before insufficient-data', () => {
    const report = computeEmpty();
    expect(flagKeys(row(report, 'tibialis'))).toEqual(['no-standard', 'insufficient-data']);
  });
});
