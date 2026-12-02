/// <reference types="jest" />

import {
  LEVEL_COLORS,
  SCORE_CONFIG,
  activityScore,
  collapseTargetWeights,
  computeMuscleStatus,
  intensityForLevel,
  levelForDaysSince,
  levelForWeightedSets,
  type MuscleActivity,
  type MuscleLevel,
  type MuscleStatusSnapshot,
} from '@/domain/muscleStatus';
import { MUSCLES, type MuscleSlug } from '@/domain/muscles';
import type { Exercise, ExerciseSet, WorkoutSession } from '@/domain/types';
import { addDays, toISODate } from '@/lib/dates';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

let fixtureCounter = 0;

function nextSuffix(): string {
  fixtureCounter += 1;
  return String(fixtureCounter);
}

/** A fixed Wednesday late morning, so day boundaries are unambiguous. */
const NOW = new Date(2024, 2, 6, 11, 30, 0);

/** Local ISO date `daysAgo` days before {@link NOW}. */
function isoDaysAgo(daysAgo: number): string {
  return toISODate(addDays(NOW, -daysAgo));
}

function makeSet(overrides: Partial<ExerciseSet> = {}): ExerciseSet {
  return {
    id: `set-${nextSuffix()}`,
    exerciseId: 'ex-bench',
    setNumber: 1,
    reps: 8,
    weightKg: 60,
    isWarmup: false,
    isDone: true,
    ...overrides,
  };
}

function makeSession(overrides: Partial<WorkoutSession> = {}): WorkoutSession {
  return {
    id: `session-${nextSuffix()}`,
    date: isoDaysAgo(0),
    durationSeconds: 3600,
    startedAt: '2024-03-06T10:00:00.000Z',
    sets: [],
    ...overrides,
  };
}

function makeExercise(overrides: Partial<Exercise> = {}): Exercise {
  return {
    id: 'ex-bench',
    name: 'Barbell Bench Press',
    muscleGroup: 'chest',
    equipment: 'barbell',
    isCustom: false,
    createdAt: '2024-01-01T00:00:00.000Z',
    ...overrides,
  };
}

/** Bench press: chest 1.0, triceps 0.5, deltoids 0.5. */
const BENCH = makeExercise();

/** Barbell Back Squat: quadriceps 1.0, gluteal 0.5, hamstring 0.5, abs 0.5, lower-back 0.5. */
const SQUAT = makeExercise({
  id: 'ex-squat',
  name: 'Barbell Back Squat',
  muscleGroup: 'legs',
  equipment: 'barbell',
});

/** A custom exercise: falls back to all `core` slugs at weight 1. */
const CUSTOM_CORE = makeExercise({
  id: 'ex-custom-core',
  name: 'My Own Crunch Thing',
  muscleGroup: 'core',
  equipment: 'bodyweight',
  isCustom: true,
});

/** A custom exercise per coarse group, always hitting the fallback path. */
function customFor(group: Exercise['muscleGroup']): Exercise {
  return makeExercise({
    id: `ex-custom-${group}`,
    name: `Custom ${group} movement`,
    muscleGroup: group,
    equipment: 'machine',
    isCustom: true,
  });
}

/** Face Pull: deltoids 1.0, trapezius 1.0, upper-back 0.5, biceps 0.5. */
const FACE_PULL = makeExercise({
  id: 'ex-face-pull',
  name: 'Face Pull',
  muscleGroup: 'shoulders',
  equipment: 'cable',
});

/** Leg Curl: hamstring 1.0, calves 0.5. */
const LEG_CURL = makeExercise({
  id: 'ex-leg-curl',
  name: 'Leg Curl',
  muscleGroup: 'legs',
  equipment: 'machine',
});

/** Standing Calf Raise: calves 1.0, tibialis 0.5. */
const CALF_RAISE = makeExercise({
  id: 'ex-calf-raise',
  name: 'Standing Calf Raise',
  muscleGroup: 'legs',
  equipment: 'machine',
});

/** Hip Thrust: gluteal 1.0, hamstring/quadriceps/abs 0.5. */
const HIP_THRUST = makeExercise({
  id: 'ex-hip-thrust',
  name: 'Hip Thrust',
  muscleGroup: 'legs',
  equipment: 'barbell',
});

/** Leg Press: quadriceps 1.0, gluteal/hamstring/adductors 0.5. */
const LEG_PRESS = makeExercise({
  id: 'ex-leg-press',
  name: 'Leg Press',
  muscleGroup: 'legs',
  equipment: 'machine',
});

/** Triceps Pushdown: triceps 1.0, forearm 0.5. */
const PUSHDOWN = makeExercise({
  id: 'ex-pushdown',
  name: 'Triceps Pushdown',
  muscleGroup: 'arms',
  equipment: 'cable',
});

const EXERCISES: readonly Exercise[] = [BENCH, SQUAT, CUSTOM_CORE];

function status(
  sessions: readonly WorkoutSession[],
  options: { now?: Date; mode?: 'volume' | 'recency'; exercises?: readonly Exercise[] } = {},
): MuscleStatusSnapshot {
  return computeMuscleStatus({
    sessions,
    exercises: options.exercises ?? EXERCISES,
    now: options.now ?? NOW,
    ...(options.mode === undefined ? {} : { mode: options.mode }),
  });
}

function activityOf(snapshot: MuscleStatusSnapshot, slug: MuscleSlug): MuscleActivity {
  return snapshot.bySlug[slug];
}

/** `n` probably-working sets of `exerciseId` in one session on `date`. */
function sessionOf(
  exerciseId: string,
  count: number,
  date: string,
  overrides: Partial<ExerciseSet> = {},
): WorkoutSession {
  return makeSession({
    date,
    sets: Array.from({ length: count }, (_unused, index) =>
      makeSet({ exerciseId, setNumber: index + 1, ...overrides }),
    ),
  });
}

// ---------------------------------------------------------------------------
// SCORE_CONFIG + activityScore
// ---------------------------------------------------------------------------

describe('muscleStatus — SCORE_CONFIG', () => {
  it('pins the documented constants', () => {
    expect(SCORE_CONFIG).toEqual({ windowDays: 7, saturatingSets: 20, secondaryWeight: 0.5 });
  });

  it('is a frozen const object at the type level', () => {
    expect(SCORE_CONFIG.windowDays).toBe(7);
    expect(SCORE_CONFIG.saturatingSets).toBe(20);
    expect(SCORE_CONFIG.secondaryWeight).toBe(0.5);
  });
});

describe('muscleStatus — activityScore', () => {
  it('is 0 for 0 sets', () => {
    expect(activityScore(0)).toBe(0);
  });

  it('is linear below saturation', () => {
    expect(activityScore(1)).toBeCloseTo(0.05, 10);
    expect(activityScore(2)).toBeCloseTo(0.1, 10);
    expect(activityScore(5)).toBeCloseTo(0.25, 10);
    expect(activityScore(10)).toBeCloseTo(0.5, 10);
    expect(activityScore(16)).toBeCloseTo(0.8, 10);
  });

  it('saturates at 1.0 from 20 sets onwards', () => {
    expect(activityScore(20)).toBe(1);
    expect(activityScore(40)).toBe(1);
    expect(activityScore(1000)).toBe(1);
  });

  it('clamps negatives and non-finite input to 0', () => {
    expect(activityScore(-5)).toBe(0);
    expect(activityScore(Number.NaN)).toBe(0);
    expect(activityScore(Number.POSITIVE_INFINITY)).toBe(0);
    expect(activityScore(Number.NEGATIVE_INFINITY)).toBe(0);
  });

  it('is monotonic', () => {
    let previous = 0;
    for (let sets = 0; sets <= 25; sets += 1) {
      const score = activityScore(sets);
      expect(score).toBeGreaterThanOrEqual(previous);
      previous = score;
    }
  });

  it('agrees with the level boundaries at the documented thresholds', () => {
    // Level L2 starts at 2 weighted sets, where the score is 0.10.
    expect(levelForWeightedSets(2)).toBe(2);
    expect(activityScore(2)).toBeCloseTo(0.1, 10);
    // Level L3 starts at 5 sets → 0.25.
    expect(levelForWeightedSets(5)).toBe(3);
    expect(activityScore(5)).toBeCloseTo(0.25, 10);
    // Level L4 starts at 10 sets → 0.50.
    expect(levelForWeightedSets(10)).toBe(4);
    expect(activityScore(10)).toBeCloseTo(0.5, 10);
    // Level L5 starts at 16 sets → 0.80.
    expect(levelForWeightedSets(16)).toBe(5);
    expect(activityScore(16)).toBeCloseTo(0.8, 10);
    // Full saturation at 20 sets is inside L5.
    expect(levelForWeightedSets(20)).toBe(5);
    expect(activityScore(20)).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// LEVEL_COLORS + intensity
// ---------------------------------------------------------------------------

describe('muscleStatus — LEVEL_COLORS', () => {
  it('is exactly the specified grey → green palette, in order', () => {
    expect([...LEVEL_COLORS]).toEqual([
      '#3F3F46',
      '#EF4444',
      '#F97316',
      '#EAB308',
      '#84CC16',
      '#22C55E',
    ]);
  });

  it('has 6 entries', () => {
    expect(LEVEL_COLORS).toHaveLength(6);
  });

  it('starts neutral grey and ends green', () => {
    expect(LEVEL_COLORS[0]).toBe('#3F3F46');
    expect(LEVEL_COLORS[5]).toBe('#22C55E');
  });

  it('has no duplicate colours', () => {
    expect(new Set(LEVEL_COLORS).size).toBe(6);
  });
});

describe('muscleStatus — intensityForLevel', () => {
  it('maps L0→1 … L5→6', () => {
    expect(intensityForLevel(0)).toBe(1);
    expect(intensityForLevel(1)).toBe(2);
    expect(intensityForLevel(2)).toBe(3);
    expect(intensityForLevel(3)).toBe(4);
    expect(intensityForLevel(4)).toBe(5);
    expect(intensityForLevel(5)).toBe(6);
  });

  it('is exactly the 1-based index the SVG library expects, for all 6 levels', () => {
    const levels: MuscleLevel[] = [0, 1, 2, 3, 4, 5];
    for (const level of levels) {
      const intensity = intensityForLevel(level);
      expect(intensity).toBe(level + 1);
      expect(intensity).toBeGreaterThanOrEqual(1);
      expect(intensity).toBeLessThanOrEqual(6);
      expect(LEVEL_COLORS[intensity - 1]).toBe(LEVEL_COLORS[level]);
    }
  });
});

describe('muscleStatus — level thresholds', () => {
  it('pins the volume-mode boundaries', () => {
    expect(levelForWeightedSets(0)).toBe(0);
    expect(levelForWeightedSets(0.5)).toBe(1);
    expect(levelForWeightedSets(1.999)).toBe(1);
    expect(levelForWeightedSets(2)).toBe(2);
    expect(levelForWeightedSets(4.999)).toBe(2);
    expect(levelForWeightedSets(5)).toBe(3);
    expect(levelForWeightedSets(9.999)).toBe(3);
    expect(levelForWeightedSets(10)).toBe(4);
    expect(levelForWeightedSets(15.999)).toBe(4);
    expect(levelForWeightedSets(16)).toBe(5);
    expect(levelForWeightedSets(500)).toBe(5);
  });

  it('treats negatives and NaN as level 0 in volume mode', () => {
    expect(levelForWeightedSets(-1)).toBe(0);
    expect(levelForWeightedSets(Number.NaN)).toBe(0);
  });

  it('pins the recency-mode boundaries', () => {
    expect(levelForDaysSince(undefined)).toBe(0);
    expect(levelForDaysSince(0)).toBe(5);
    expect(levelForDaysSince(1)).toBe(5);
    expect(levelForDaysSince(2)).toBe(4);
    expect(levelForDaysSince(3)).toBe(4);
    expect(levelForDaysSince(4)).toBe(3);
    expect(levelForDaysSince(5)).toBe(3);
    expect(levelForDaysSince(6)).toBe(2);
    expect(levelForDaysSince(7)).toBe(2);
    expect(levelForDaysSince(8)).toBe(1);
    expect(levelForDaysSince(365)).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Rule 1 + 2: warmups never count, only done sets count
// ---------------------------------------------------------------------------

describe('muscleStatus — rule 1: warmups never count', () => {
  it('a warmup-only session leaves chest at level 0', () => {
    const snapshot = status([
      makeSession({ sets: [makeSet({ isWarmup: true }), makeSet({ isWarmup: true })] }),
    ]);
    const chest = activityOf(snapshot, 'chest');
    expect(chest.weightedSets7d).toBe(0);
    expect(chest.level).toBe(0);
    expect(chest.intensity).toBe(1);
    expect(chest.daysSince).toBeUndefined();
    expect(chest.lastTrainedISO).toBeUndefined();
  });

  it('warmups of another exercise do not spill into the assisting muscles either', () => {
    const snapshot = status([makeSession({ sets: [makeSet({ isWarmup: true })] })]);
    expect(activityOf(snapshot, 'triceps').weightedSets7d).toBe(0);
    expect(activityOf(snapshot, 'deltoids').weightedSets7d).toBe(0);
  });

  it('counts only the working sets of a mixed session', () => {
    const snapshot = status([
      makeSession({
        sets: [
          makeSet({ isWarmup: true }),
          makeSet({ isWarmup: true }),
          makeSet(),
        ],
      }),
    ]);
    expect(activityOf(snapshot, 'chest').weightedSets7d).toBe(1);
  });
});

describe('muscleStatus — rule 2: only done sets count', () => {
  it('ignores unfinished sets', () => {
    const snapshot = status([
      makeSession({
        sets: [
          makeSet({ isDone: false }),
          makeSet({ isDone: false }),
          makeSet({ isDone: false }),
        ],
      }),
    ]);
    expect(activityOf(snapshot, 'chest').weightedSets7d).toBe(0);
    expect(activityOf(snapshot, 'chest').level).toBe(0);
  });

  it('counts the done subset of a session', () => {
    const snapshot = status([
      makeSession({
        sets: [makeSet({ isDone: true }), makeSet({ isDone: false }), makeSet({ isDone: true })],
      }),
    ]);
    expect(activityOf(snapshot, 'chest').weightedSets7d).toBe(2);
  });

  it('a not-done set does not register as "last trained"', () => {
    const snapshot = status([
      makeSession({ date: isoDaysAgo(3), sets: [makeSet({ isDone: false })] }),
    ]);
    expect(activityOf(snapshot, 'chest').daysSince).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Rule 3: secondary weighting, no double counting
// ---------------------------------------------------------------------------

describe('muscleStatus — rule 3: secondary weighting', () => {
  it('a primary set contributes 1.0 and a secondary set 0.5', () => {
    const snapshot = status([makeSession({ sets: [makeSet()] })]);
    expect(activityOf(snapshot, 'chest').weightedSets7d).toBe(1);
    expect(activityOf(snapshot, 'triceps').weightedSets7d).toBe(0.5);
    expect(activityOf(snapshot, 'deltoids').weightedSets7d).toBe(0.5);
  });

  it('all-secondary sets earn half credit', () => {
    // Four bench sets: chest 4.0, triceps 2.0, deltoids 2.0.
    const snapshot = status([makeSession({ sets: Array.from({ length: 4 }, () => makeSet()) })]);
    expect(activityOf(snapshot, 'chest').weightedSets7d).toBe(4);
    expect(activityOf(snapshot, 'triceps').weightedSets7d).toBe(2);
    expect(activityOf(snapshot, 'deltoids').weightedSets7d).toBe(2);
    // Half of 4 sets lands triceps on L2 while chest sits on L2 as well (>=2, <5).
    expect(activityOf(snapshot, 'chest').level).toBe(2);
    expect(activityOf(snapshot, 'triceps').level).toBe(2);
  });

  it('keeps primary and secondary visually distinct at the same set count', () => {
    // 10 bench sets: chest 10.0 → L4, triceps 5.0 → L3.
    const snapshot = status([
      makeSession({ sets: Array.from({ length: 10 }, () => makeSet()) }),
    ]);
    expect(activityOf(snapshot, 'chest').weightedSets7d).toBe(10);
    expect(activityOf(snapshot, 'chest').level).toBe(4);
    expect(activityOf(snapshot, 'triceps').weightedSets7d).toBe(5);
    expect(activityOf(snapshot, 'triceps').level).toBe(3);
  });

  it('never double counts a slug that is both primary and secondary — MAX wins', () => {
    // A deliberately malformed target list: the same slug listed as primary and
    // as secondary. The collapse must keep the MAXIMUM (1.0), never the sum.
    const collapsed = collapseTargetWeights([
      { slug: 'chest', weight: 1 },
      { slug: 'chest', weight: 0.5 },
    ]);
    expect(collapsed.get('chest')).toBe(1);
    expect(collapsed.size).toBe(1);

    // Order must not matter: secondary first, primary second.
    const reversed = collapseTargetWeights([
      { slug: 'chest', weight: 0.5 },
      { slug: 'chest', weight: 1 },
    ]);
    expect(reversed.get('chest')).toBe(1);

    // Two secondaries for the same slug still collapse to a single 0.5.
    const twiceSecondary = collapseTargetWeights([
      { slug: 'abs', weight: 0.5 },
      { slug: 'abs', weight: 0.5 },
    ]);
    expect(twiceSecondary.get('abs')).toBe(0.5);
  });

  it('never attributes more than one unit per set to any muscle', () => {
    // End-to-end guard on the same invariant: a set can be worth at most 1.0,
    // so a muscle's weighted total can never exceed the number of sets.
    const sets = Array.from({ length: 3 }, () => makeSet({ exerciseId: SQUAT.id }));
    const snapshot = status([makeSession({ sets })]);
    for (const muscle of MUSCLES) {
      const activity = activityOf(snapshot, muscle.slug);
      expect(activity.weightedSets7d).toBeLessThanOrEqual(sets.length);
    }
    // And the primaries get full credit: 3 sets → 3.0, not 3.5 or 6.
    expect(activityOf(snapshot, 'quadriceps').weightedSets7d).toBe(3);
  });

  it('does not double count a muscle shared by two exercises in one session', () => {
    // Bench + squat in one session: `abs` only comes from the squat (0.5 each),
    // while chest comes only from the bench (1.0 each).
    const sets = [
      makeSet({ exerciseId: BENCH.id }),
      makeSet({ exerciseId: SQUAT.id }),
    ];
    const snapshot = status([makeSession({ sets })]);
    expect(activityOf(snapshot, 'chest').weightedSets7d).toBe(1);
    expect(activityOf(snapshot, 'abs').weightedSets7d).toBe(0.5);
    expect(activityOf(snapshot, 'quadriceps').weightedSets7d).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Rule 4: rolling window on local day boundaries
// ---------------------------------------------------------------------------

describe('muscleStatus — rule 4: 7-day window', () => {
  it('counts today', () => {
    const snapshot = status([sessionOf(BENCH.id, 3, isoDaysAgo(0))]);
    expect(activityOf(snapshot, 'chest').weightedSets7d).toBe(3);
  });

  it('counts 6 days ago (the oldest day inside the window)', () => {
    const snapshot = status([sessionOf(BENCH.id, 3, isoDaysAgo(6))]);
    expect(activityOf(snapshot, 'chest').weightedSets7d).toBe(3);
  });

  it('excludes 7 days ago', () => {
    const snapshot = status([sessionOf(BENCH.id, 3, isoDaysAgo(7))]);
    expect(activityOf(snapshot, 'chest').weightedSets7d).toBe(0);
    expect(activityOf(snapshot, 'chest').level).toBe(0);
  });

  it('excludes a session 8 days ago', () => {
    const snapshot = status([sessionOf(BENCH.id, 12, isoDaysAgo(8))]);
    expect(activityOf(snapshot, 'chest').weightedSets7d).toBe(0);
    expect(activityOf(snapshot, 'chest').daysSince).toBe(8);
  });

  it('counts a session at 23:59 local on the boundary day', () => {
    // Boundary day = 6 days before NOW, which is inside the inclusive window.
    const boundary = addDays(NOW, -6);
    const lateSession = makeSession({
      // A timestamp at 23:59:59.999 local on that day. `parseISODate` keeps the
      // time, so a millisecond-based window would still have to land here.
      date: `${toISODate(boundary)}T23:59:59.999`,
      sets: [makeSet(), makeSet()],
    });
    const snapshot = status([lateSession]);
    expect(activityOf(snapshot, 'chest').weightedSets7d).toBe(2);
    expect(activityOf(snapshot, 'chest').daysSince).toBe(6);
    expect(activityOf(snapshot, 'chest').lastTrainedISO).toBe(toISODate(boundary));
  });

  it('excludes a session at 23:59 local on the day just outside the window', () => {
    // DISCRIMINATING CASE between calendar-day and raw-millisecond maths:
    // NOW is 2024-03-06 11:30 local, so the day 7 days back is 2024-02-28.
    // A session at 2024-02-28 23:59 is only 6 days 11.5 hours in the past —
    // *inside* a naive `now - 7*24h` window — yet it is 7 calendar days ago and
    // must therefore be excluded. Only local day boundaries give this answer.
    const outside = addDays(NOW, -7);
    expect(toISODate(outside)).toBe('2024-02-28');
    const msAgo = NOW.getTime() - new Date(2024, 1, 28, 23, 59, 59, 999).getTime();
    expect(msAgo).toBeLessThan(7 * 24 * 60 * 60 * 1000); // a ms window would wrongly include it

    const lateSession = makeSession({
      date: `${toISODate(outside)}T23:59:59.999`,
      sets: [makeSet(), makeSet()],
    });
    const snapshot = status([lateSession]);
    expect(activityOf(snapshot, 'chest').weightedSets7d).toBe(0);
    expect(activityOf(snapshot, 'chest').daysSince).toBe(7);
    expect(activityOf(snapshot, 'chest').lastTrainedISO).toBe('2024-02-28');
  });

  it('is insensitive to the time of day of `now`', () => {
    const justAfterMidnight = new Date(2024, 2, 6, 0, 1, 0);
    const justBeforeMidnight = new Date(2024, 2, 6, 23, 59, 0);
    const sessions = [sessionOf(BENCH.id, 4, '2024-02-28')]; // 7 days before Mar 6
    for (const now of [justAfterMidnight, justBeforeMidnight]) {
      const snapshot = computeMuscleStatus({ sessions, exercises: EXERCISES, now });
      expect(activityOf(snapshot, 'chest').weightedSets7d).toBe(0);
    }
    const inside = [sessionOf(BENCH.id, 4, '2024-02-29')]; // 6 days before
    for (const now of [justAfterMidnight, justBeforeMidnight]) {
      const snapshot = computeMuscleStatus({ sessions: inside, exercises: EXERCISES, now });
      expect(activityOf(snapshot, 'chest').weightedSets7d).toBe(4);
    }
  });

  it('ignores future-dated sessions', () => {
    const snapshot = status([sessionOf(BENCH.id, 5, isoDaysAgo(-3))]);
    expect(activityOf(snapshot, 'chest').weightedSets7d).toBe(0);
    expect(activityOf(snapshot, 'chest').daysSince).toBeUndefined();
  });

  it('sums several in-window sessions and skips out-of-window ones', () => {
    const snapshot = status([
      sessionOf(BENCH.id, 4, isoDaysAgo(0)),
      sessionOf(BENCH.id, 4, isoDaysAgo(3)),
      sessionOf(BENCH.id, 20, isoDaysAgo(9)), // outside the window
    ]);
    expect(activityOf(snapshot, 'chest').weightedSets7d).toBe(8);
    expect(activityOf(snapshot, 'chest').level).toBe(3);
    // Recency still sees the whole history, so `daysSince` is 0 (today's session).
    expect(activityOf(snapshot, 'chest').daysSince).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Rule 5: volume-mode levels end to end
// ---------------------------------------------------------------------------

describe('muscleStatus — rule 5: volume mode levels', () => {
  it('scales chest from L1 to L5 as sets accumulate', () => {
    const cases: { sets: number; level: MuscleLevel }[] = [
      { sets: 1, level: 1 },
      { sets: 2, level: 2 },
      { sets: 5, level: 3 },
      { sets: 10, level: 4 },
      { sets: 16, level: 5 },
    ];
    for (const { sets, level } of cases) {
      const snapshot = status([sessionOf(BENCH.id, sets, isoDaysAgo(2))]);
      expect({ sets, level: activityOf(snapshot, 'chest').level }).toEqual({ sets, level });
      expect(activityOf(snapshot, 'chest').intensity).toBe(level + 1);
    }
  });

  it('defaults to volume mode when `mode` is omitted', () => {
    const sets = Array.from({ length: 16 }, () => makeSet());
    const explicit = status([makeSession({ sets })], { mode: 'volume' });
    const implicit = status([makeSession({ sets })]);
    expect(implicit.bySlug).toEqual(explicit.bySlug);
    expect(activityOf(implicit, 'chest').level).toBe(5);
  });

  it('leaves untouched muscles at level 0 / intensity 1', () => {
    const snapshot = status([sessionOf(BENCH.id, 3, isoDaysAgo(0))]);
    const untouched = activityOf(snapshot, 'tibialis');
    expect(untouched.weightedSets7d).toBe(0);
    expect(untouched.level).toBe(0);
    expect(untouched.intensity).toBe(1);
    expect(LEVEL_COLORS[untouched.intensity - 1]).toBe('#3F3F46');
  });
});

// ---------------------------------------------------------------------------
// Rule 6: recency mode
// ---------------------------------------------------------------------------

describe('muscleStatus — rule 6: recency mode', () => {
  it('is the logical inverse of volume mode', () => {
    const sessions = [sessionOf(BENCH.id, 2, isoDaysAgo(0))];
    const volume = status(sessions, { mode: 'volume' });
    const recency = status(sessions, { mode: 'recency' });
    // 2 sets → L2 by volume, but trained today → L5 by recency.
    expect(activityOf(volume, 'chest').level).toBe(2);
    expect(activityOf(recency, 'chest').level).toBe(5);
    // The volume figure is identical; only the interpretation changes.
    expect(activityOf(recency, 'chest').weightedSets7d).toBe(2);
  });

  it('rewards recent training and punishes staleness', () => {
    const cases: { daysAgo: number; level: MuscleLevel }[] = [
      { daysAgo: 0, level: 5 },
      { daysAgo: 1, level: 5 },
      { daysAgo: 2, level: 4 },
      { daysAgo: 4, level: 3 },
      { daysAgo: 6, level: 2 },
      { daysAgo: 8, level: 1 },
      { daysAgo: 30, level: 1 },
    ];
    for (const { daysAgo, level } of cases) {
      // One set is enough: recency only looks at *when*, not how much.
      const snapshot = status([sessionOf(BENCH.id, 1, isoDaysAgo(daysAgo))], { mode: 'recency' });
      expect({ daysAgo, level: activityOf(snapshot, 'chest').level }).toEqual({ daysAgo, level });
      expect(activityOf(snapshot, 'chest').daysSince).toBe(daysAgo);
    }
  });

  it('keeps never-trained muscles grey (level 0)', () => {
    const snapshot = status([], { mode: 'recency' });
    for (const muscle of MUSCLES) {
      expect({ slug: muscle.slug, level: activityOf(snapshot, muscle.slug).level }).toEqual({
        slug: muscle.slug,
        level: 0,
      });
      expect(activityOf(snapshot, muscle.slug).intensity).toBe(1);
    }
  });

  it('uses the same 6-colour scale in both modes', () => {
    const sessions = [sessionOf(BENCH.id, 10, isoDaysAgo(12))];
    const volume = status(sessions, { mode: 'volume' });
    const recency = status(sessions, { mode: 'recency' });
    for (const muscle of MUSCLES) {
      const v = activityOf(volume, muscle.slug);
      const r = activityOf(recency, muscle.slug);
      expect(LEVEL_COLORS[v.intensity - 1]).toBe(LEVEL_COLORS[v.level]);
      expect(LEVEL_COLORS[r.intensity - 1]).toBe(LEVEL_COLORS[r.level]);
    }
    // Outside the 7-day window volume is 0 (grey) while recency still colours it.
    expect(activityOf(volume, 'chest').level).toBe(0);
    expect(activityOf(recency, 'chest').level).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Rule 7: intensity is the 1-based colour index
// ---------------------------------------------------------------------------

describe('muscleStatus — rule 7: intensity ↔ colour', () => {
  it('maps every level to the right palette entry', () => {
    const expected: Record<MuscleLevel, string> = {
      0: '#3F3F46',
      1: '#EF4444',
      2: '#F97316',
      3: '#EAB308',
      4: '#84CC16',
      5: '#22C55E',
    };
    const setsForLevel: Record<MuscleLevel, number> = { 0: 0, 1: 1, 2: 2, 3: 5, 4: 10, 5: 16 };
    for (const level of [0, 1, 2, 3, 4, 5] as MuscleLevel[]) {
      const sets = setsForLevel[level];
      const sessions = sets === 0 ? [] : [sessionOf(BENCH.id, sets, isoDaysAgo(1))];
      const activity = activityOf(status(sessions), 'chest');
      expect(activity.level).toBe(level);
      expect(activity.intensity).toBe(level + 1);
      expect(LEVEL_COLORS[activity.intensity - 1]).toBe(expected[level]);
    }
  });

  it('keeps intensity inside 1..6 for every muscle in every mode', () => {
    const sessions = [
      sessionOf(BENCH.id, 6, isoDaysAgo(0)),
      sessionOf(SQUAT.id, 3, isoDaysAgo(2)),
      sessionOf(CUSTOM_CORE.id, 1, isoDaysAgo(9)),
    ];
    for (const mode of ['volume', 'recency'] as const) {
      const snapshot = status(sessions, { mode });
      for (const muscle of MUSCLES) {
        const intensity = activityOf(snapshot, muscle.slug).intensity;
        expect(Number.isInteger(intensity)).toBe(true);
        expect(intensity).toBeGreaterThanOrEqual(1);
        expect(intensity).toBeLessThanOrEqual(6);
        expect(intensity).toBe(activityOf(snapshot, muscle.slug).level + 1);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// Rule 8: neglected ordering
// ---------------------------------------------------------------------------

describe('muscleStatus — rule 8: neglected', () => {
  it('never lists more than 3 muscles', () => {
    expect(status([]).neglected.length).toBeLessThanOrEqual(3);
    expect(status([]).neglected).toHaveLength(3);
  });

  it('lists never-trained muscles first when nothing is trained', () => {
    const neglected = status([]).neglected;
    expect(neglected.map((entry) => entry.slug)).toEqual(['abs', 'obliques', 'lower-back']);
    for (const entry of neglected) {
      expect(entry.daysSince).toBeUndefined();
    }
  });

  it('sorts never-trained ahead of stale muscles', () => {
    // Train only the chest long ago: the three never-trained muscles outrank it.
    const snapshot = status([sessionOf(BENCH.id, 3, isoDaysAgo(30))]);
    expect(snapshot.neglected.map((entry) => entry.slug)).toEqual([
      'abs',
      'obliques',
      'lower-back',
    ]);
    expect(snapshot.neglected.every((entry) => entry.daysSince === undefined)).toBe(true);
    expect(activityOf(snapshot, 'chest').daysSince).toBe(30);
  });

  it('orders stale muscles by longest-neglected first', () => {
    // Train chest 3 days ago and abs 9 days ago; everything else is never.
    const snapshot = status([
      sessionOf(BENCH.id, 2, isoDaysAgo(0)),
      sessionOf(BENCH.id, 2, isoDaysAgo(3)),
      sessionOf(BENCH.id, 2, isoDaysAgo(1)),
      sessionOf(CUSTOM_CORE.id, 1, isoDaysAgo(9)),
    ]);
    // chest/triceps/deltoids trained today → excluded. abs/obliques 9 days ago,
    // then never-trained muscles outrank them.
    const slugs = snapshot.neglected.map((entry) => entry.slug);
    expect(slugs).toHaveLength(3);
    expect(slugs[0]).toBe('lower-back'); // never trained, MUSCLES order after abs/obliques
    expect(slugs).not.toContain('chest');
    expect(slugs).not.toContain('abs');
    expect(slugs).not.toContain('obliques');
  });

  it('never includes a muscle trained today', () => {
    const snapshot = status([sessionOf(BENCH.id, 3, isoDaysAgo(0))]);
    const slugs = snapshot.neglected.map((entry) => entry.slug);
    expect(slugs).not.toContain('chest');
    expect(slugs).not.toContain('triceps');
    expect(slugs).not.toContain('deltoids');
  });

  it('excludes a muscle trained today but keeps one trained yesterday', () => {
    // Bench today credits chest/triceps/deltoids; the squat yesterday credits
    // quadriceps/gluteal/hamstring/abs/lower-back at 1 day since.
    const snapshot = status([
      sessionOf(BENCH.id, 3, isoDaysAgo(0)),
      sessionOf(SQUAT.id, 3, isoDaysAgo(1)),
    ]);
    const slugs = snapshot.neglected.map((entry) => entry.slug);
    expect(slugs).not.toContain('chest');
    expect(slugs).not.toContain('triceps');
    expect(slugs).not.toContain('deltoids');
    // Muscles trained yesterday are not neglected either — they only surface
    // once every never-trained muscle has been accounted for.
    expect(slugs).not.toContain('quadriceps');
    expect(slugs).not.toContain('abs');
    // The three most neglected are therefore never-trained muscles, in MUSCLES order.
    expect(slugs).toEqual(['obliques', 'upper-back', 'trapezius']);
    expect(snapshot.neglected.every((entry) => entry.daysSince === undefined)).toBe(true);
  });

  it('orders stale muscles by longest-neglected first', () => {
    // Every one of the 16 muscles is trained at least once, so no never-trained
    // entry can dominate the list and the stale ordering is observable.
    const plan: { exercise: Exercise; daysAgo: number }[] = [
      { exercise: customFor('chest'), daysAgo: 0 }, // chest
      { exercise: customFor('back'), daysAgo: 0 }, // upper-back, lower-back, trapezius
      { exercise: FACE_PULL, daysAgo: 0 }, // deltoids, trapezius, upper-back, biceps
      { exercise: customFor('core'), daysAgo: 0 }, // abs, obliques
      { exercise: LEG_CURL, daysAgo: 0 }, // hamstring, calves
      { exercise: CALF_RAISE, daysAgo: 0 }, // calves, tibialis
      { exercise: HIP_THRUST, daysAgo: 4 }, // gluteal, hamstring, quadriceps, abs
      { exercise: LEG_PRESS, daysAgo: 6 }, // quadriceps, gluteal, hamstring, adductors
      { exercise: PUSHDOWN, daysAgo: 11 }, // triceps, forearm
    ];
    const exercises: readonly Exercise[] = plan.map((entry) => entry.exercise);
    const sessions = plan.map((entry) => sessionOf(entry.exercise.id, 1, isoDaysAgo(entry.daysAgo)));
    const snapshot = computeMuscleStatus({ sessions, exercises, now: NOW });

    // Every muscle now has a `daysSince`; nothing is never-trained.
    const daysSinceAll = MUSCLES.map((muscle) => activityOf(snapshot, muscle.slug).daysSince);
    expect(daysSinceAll.every((value) => value !== undefined)).toBe(true);

    expect(activityOf(snapshot, 'triceps').daysSince).toBe(11);
    expect(activityOf(snapshot, 'forearm').daysSince).toBe(11);
    expect(activityOf(snapshot, 'adductors').daysSince).toBe(6);
    expect(activityOf(snapshot, 'quadriceps').daysSince).toBe(4);
    expect(activityOf(snapshot, 'gluteal').daysSince).toBe(4);
    expect(activityOf(snapshot, 'chest').daysSince).toBe(0);

    expect(snapshot.neglected).toHaveLength(3);
    expect(snapshot.neglected).toEqual([
      { slug: 'triceps', daysSince: 11 }, // MUSCLES order breaks the 11-vs-11 tie
      { slug: 'forearm', daysSince: 11 },
      { slug: 'adductors', daysSince: 6 },
    ]);

    // Generic property: strictly descending through the returned entries.
    const defined = snapshot.neglected.filter(
      (entry): entry is { slug: MuscleSlug; daysSince: number } => entry.daysSince !== undefined,
    );
    expect(defined).toHaveLength(3);
    for (let index = 1; index < defined.length; index += 1) {
      expect(defined[index - 1].daysSince).toBeGreaterThanOrEqual(defined[index].daysSince);
    }
  });

  it('drops already-fresh muscles out of the list as training accumulates', () => {
    const before = status([]).neglected.map((entry) => entry.slug);
    // Hit lower-back via a deadlift-style set (squat also credits lower-back).
    const after = status([sessionOf(SQUAT.id, 2, isoDaysAgo(0))]).neglected.map(
      (entry) => entry.slug,
    );
    expect(before).toContain('lower-back');
    expect(after).not.toContain('lower-back');
  });
});

// ---------------------------------------------------------------------------
// Rule 9: empty input
// ---------------------------------------------------------------------------

describe('muscleStatus — rule 9: empty input', () => {
  it('returns all 16 slugs at level 0 without throwing', () => {
    const snapshot = status([]);
    expect(Object.keys(snapshot.bySlug).sort()).toEqual([...MUSCLES.map((m) => m.slug)].sort());
    expect(Object.keys(snapshot.bySlug)).toHaveLength(16);
    for (const muscle of MUSCLES) {
      const activity = activityOf(snapshot, muscle.slug);
      expect(activity.slug).toBe(muscle.slug);
      expect(activity.weightedSets7d).toBe(0);
      expect(activity.level).toBe(0);
      expect(activity.intensity).toBe(1);
      expect(activity.daysSince).toBeUndefined();
      expect(activity.lastTrainedISO).toBeUndefined();
    }
  });

  it('lists 3 never-trained muscles', () => {
    expect(status([]).neglected).toEqual([
      { slug: 'abs', daysSince: undefined },
      { slug: 'obliques', daysSince: undefined },
      { slug: 'lower-back', daysSince: undefined },
    ]);
  });

  it('tolerates an empty exercise list', () => {
    const snapshot = status([sessionOf(BENCH.id, 4, isoDaysAgo(0))], { exercises: [] });
    expect(activityOf(snapshot, 'chest').weightedSets7d).toBe(0);
    expect(snapshot.neglected).toHaveLength(3);
  });

  it('tolerates sessions with no sets', () => {
    const snapshot = status([makeSession({ sets: [] })]);
    expect(activityOf(snapshot, 'chest').level).toBe(0);
  });

  it('tolerates sets of unknown exercises', () => {
    const snapshot = status([sessionOf('ex-does-not-exist', 4, isoDaysAgo(0))]);
    expect(activityOf(snapshot, 'chest').weightedSets7d).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Rule 10: deleted sessions stop contributing
// ---------------------------------------------------------------------------

describe('muscleStatus — rule 10: deleted sessions', () => {
  it('lowers the level when a session is dropped', () => {
    const first = sessionOf(BENCH.id, 8, isoDaysAgo(1));
    const second = sessionOf(BENCH.id, 8, isoDaysAgo(2));

    const both = status([first, second]);
    const onlyOne = status([first]);
    const neither = status([]);

    expect(activityOf(both, 'chest').weightedSets7d).toBe(16);
    expect(activityOf(both, 'chest').level).toBe(5);
    expect(activityOf(onlyOne, 'chest').weightedSets7d).toBe(8);
    expect(activityOf(onlyOne, 'chest').level).toBe(3);
    expect(activityOf(neither, 'chest').level).toBe(0);

    expect(activityOf(both, 'chest').level).toBeGreaterThan(activityOf(onlyOne, 'chest').level);
    expect(activityOf(onlyOne, 'chest').level).toBeGreaterThan(activityOf(neither, 'chest').level);
  });

  it('falls back to the older session for recency when the newest is deleted', () => {
    const recent = sessionOf(BENCH.id, 4, isoDaysAgo(0));
    const older = sessionOf(BENCH.id, 4, isoDaysAgo(5));

    const both = status([recent, older], { mode: 'recency' });
    const withoutRecent = status([older], { mode: 'recency' });

    expect(activityOf(both, 'chest').daysSince).toBe(0);
    expect(activityOf(both, 'chest').level).toBe(5);
    expect(activityOf(withoutRecent, 'chest').daysSince).toBe(5);
    expect(activityOf(withoutRecent, 'chest').level).toBe(3);
    expect(activityOf(withoutRecent, 'chest').level).toBeLessThan(
      activityOf(both, 'chest').level,
    );
  });

  it('makes a muscle neglected again once its only session is removed', () => {
    const squatSession = sessionOf(SQUAT.id, 3, isoDaysAgo(0));
    const withSquat = status([squatSession]);
    const withoutSquat = status([]);
    expect(withSquat.neglected.map((entry) => entry.slug)).not.toContain('lower-back');
    expect(withoutSquat.neglected.map((entry) => entry.slug)).toContain('lower-back');
    expect(activityOf(withoutSquat, 'quadriceps').daysSince).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Purity / determinism
// ---------------------------------------------------------------------------

describe('muscleStatus — purity', () => {
  it('does not mutate its inputs', () => {
    const sessions = [sessionOf(BENCH.id, 3, isoDaysAgo(0))];
    const exercises = [BENCH];
    const before = JSON.stringify({ sessions, exercises });
    computeMuscleStatus({ sessions, exercises, now: NOW });
    expect(JSON.stringify({ sessions, exercises })).toBe(before);
  });

  it('does not mutate the `now` date', () => {
    const now = new Date(2024, 2, 6, 23, 59, 59, 999);
    const before = now.getTime();
    computeMuscleStatus({ sessions: [], exercises: EXERCISES, now });
    expect(now.getTime()).toBe(before);
  });

  it('is deterministic for identical input', () => {
    const sessions = [
      sessionOf(BENCH.id, 5, isoDaysAgo(0)),
      sessionOf(SQUAT.id, 5, isoDaysAgo(3)),
    ];
    expect(status(sessions)).toEqual(status(sessions));
  });

  it('returns a fresh snapshot each call', () => {
    const first = status([]);
    const second = status([]);
    expect(first.bySlug).not.toBe(second.bySlug);
    expect(first.bySlug).toEqual(second.bySlug);
  });

  it('defaults `now` to the current clock when omitted', () => {
    const todaySession = sessionOf(BENCH.id, 3, toISODate(new Date()));
    const snapshot = computeMuscleStatus({ sessions: [todaySession], exercises: EXERCISES });
    expect(activityOf(snapshot, 'chest').weightedSets7d).toBe(3);
    expect(activityOf(snapshot, 'chest').daysSince).toBe(0);
  });

  it('accepts readonly arrays', () => {
    const sessions: readonly WorkoutSession[] = Object.freeze([
      sessionOf(BENCH.id, 2, isoDaysAgo(0)),
    ]);
    const exercises: readonly Exercise[] = Object.freeze([BENCH]);
    const snapshot = computeMuscleStatus({ sessions, exercises, now: NOW });
    expect(activityOf(snapshot, 'chest').weightedSets7d).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// Fallback resolution inside the scoring pipeline
// ---------------------------------------------------------------------------

describe('muscleStatus — custom-exercise fallback', () => {
  it('credits the whole coarse group at full weight for a custom exercise', () => {
    const snapshot = status([sessionOf(CUSTOM_CORE.id, 3, isoDaysAgo(0))]);
    // core → abs, obliques, both at weight 1.
    expect(activityOf(snapshot, 'abs').weightedSets7d).toBe(3);
    expect(activityOf(snapshot, 'obliques').weightedSets7d).toBe(3);
    // No bleed into unrelated muscles.
    expect(activityOf(snapshot, 'chest').weightedSets7d).toBe(0);
  });

  it('a full-body custom exercise credits all 16 muscles', () => {
    const fullBody = makeExercise({
      id: 'ex-custom-full',
      name: 'My Burpee Thing',
      muscleGroup: 'fullBody',
      equipment: 'bodyweight',
      isCustom: true,
    });
    const snapshot = status([sessionOf(fullBody.id, 2, isoDaysAgo(0))], {
      exercises: [fullBody],
    });
    for (const muscle of MUSCLES) {
      expect({ slug: muscle.slug, sets: activityOf(snapshot, muscle.slug).weightedSets7d }).toEqual({
        slug: muscle.slug,
        sets: 2,
      });
    }
  });
});
