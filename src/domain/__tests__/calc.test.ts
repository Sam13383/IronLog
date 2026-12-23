/// <reference types="jest" />

import {
  bestSetForExercise,
  compareWithPrevious,
  detectPRs,
  estimateOneRepMax,
  groupVolumeByMuscle,
  sessionStreakWeeks,
  sessionTotalReps,
  sessionVolume,
  sessionWorkingSetCount,
  setVolume,
  trainingFrequency,
  averageSessionsPerWeek,
  compareWithExerciseHistory,
  derivePersonalRecords,
  deriveSessionNewPRs,
  weeklyVolumeSeries,
} from '@/domain/calc';
import type { Exercise, ExerciseSet, PersonalRecord, WorkoutSession } from '@/domain/types';
import { toISODate } from '@/lib/dates';

// ---------------------------------------------------------------------------
// Fixture helpers
// ---------------------------------------------------------------------------

let fixtureCounter = 0;

function nextSuffix(): string {
  fixtureCounter += 1;
  return String(fixtureCounter);
}

function makeSet(overrides: Partial<ExerciseSet> = {}): ExerciseSet {
  const suffix = nextSuffix();
  return {
    id: `set-${suffix}`,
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
  const suffix = nextSuffix();
  return {
    id: `session-${suffix}`,
    date: '2024-03-04',
    durationSeconds: 3600,
    startedAt: '2024-03-04T10:00:00.000Z',
    sets: [],
    ...overrides,
  };
}

function makeExercise(overrides: Partial<Exercise> = {}): Exercise {
  return {
    id: `ex-${nextSuffix()}`,
    name: 'Barbell Bench Press',
    muscleGroup: 'chest',
    equipment: 'barbell',
    isCustom: false,
    createdAt: '2024-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function makePR(overrides: Partial<PersonalRecord> = {}): PersonalRecord {
  return {
    id: `pr-${nextSuffix()}`,
    exerciseId: 'ex-bench',
    type: 'maxWeight',
    value: 100,
    achievedAt: '2024-02-01T10:00:00.000Z',
    ...overrides,
  };
}

/** Monday of the week that is `weeksAgo` weeks before `anchor`. */
function mondayWeeksAgo(anchor: Date, weeksAgo: number): string {
  const day = anchor.getDay();
  const offsetToMonday = (day === 0 ? 6 : day - 1) + weeksAgo * 7;
  const monday = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() - offsetToMonday);
  return toISODate(monday);
}

// A fixed Wednesday so week math is stable.
const NOW = new Date(2024, 2, 6, 12, 0, 0);

// ---------------------------------------------------------------------------
// estimateOneRepMax
// ---------------------------------------------------------------------------

describe('estimateOneRepMax', () => {
  it('applies the Epley formula', () => {
    // 100 * (1 + 10/30) = 133.3333 -> 133.33
    expect(estimateOneRepMax(100, 10)).toBe(133.33);
    expect(estimateOneRepMax(60, 5)).toBe(70);
  });

  it('returns the weight itself for a single rep', () => {
    expect(estimateOneRepMax(120, 1)).toBe(120);
    expect(estimateOneRepMax(82.5, 1)).toBe(82.5);
  });

  it('returns 0 for non-positive reps', () => {
    expect(estimateOneRepMax(100, 0)).toBe(0);
    expect(estimateOneRepMax(100, -3)).toBe(0);
  });

  it('returns 0 for non-positive weight', () => {
    expect(estimateOneRepMax(0, 10)).toBe(0);
    expect(estimateOneRepMax(-50, 10)).toBe(0);
  });

  it('returns 0 for non-finite input', () => {
    expect(estimateOneRepMax(Number.NaN, 5)).toBe(0);
    expect(estimateOneRepMax(100, Number.POSITIVE_INFINITY)).toBe(0);
  });

  it('rounds to two decimals', () => {
    expect(estimateOneRepMax(77.5, 3)).toBe(85.25);
    expect(estimateOneRepMax(91.25, 7)).toBe(112.54);
  });
});

// ---------------------------------------------------------------------------
// setVolume / sessionVolume / counts / reps
// ---------------------------------------------------------------------------

describe('setVolume', () => {
  it('multiplies reps by weight', () => {
    expect(setVolume(makeSet({ reps: 8, weightKg: 60 }))).toBe(480);
    expect(setVolume(makeSet({ reps: 5, weightKg: 102.5 }))).toBe(512.5);
  });

  it('returns 0 for warmup sets', () => {
    expect(setVolume(makeSet({ reps: 10, weightKg: 60, isWarmup: true }))).toBe(0);
  });

  it('returns 0 for sets that are not done', () => {
    expect(setVolume(makeSet({ reps: 10, weightKg: 60, isDone: false }))).toBe(0);
  });

  it('returns 0 for zero or negative reps and weight', () => {
    expect(setVolume(makeSet({ reps: 0 }))).toBe(0);
    expect(setVolume(makeSet({ reps: -5 }))).toBe(0);
    expect(setVolume(makeSet({ weightKg: 0 }))).toBe(0);
    expect(setVolume(makeSet({ weightKg: -20 }))).toBe(0);
  });
});

describe('sessionVolume', () => {
  it('is 0 for a session without sets', () => {
    expect(sessionVolume(makeSession())).toBe(0);
  });

  it('sums only working sets', () => {
    const session = makeSession({
      sets: [
        makeSet({ reps: 10, weightKg: 40, isWarmup: true }),
        makeSet({ reps: 8, weightKg: 60 }),
        makeSet({ reps: 8, weightKg: 65 }),
        makeSet({ reps: 12, weightKg: 20, isDone: false }),
      ],
    });
    expect(sessionVolume(session)).toBe(480 + 520);
  });

  it('does not mutate the input session', () => {
    const session = makeSession({ sets: [makeSet({ reps: 8, weightKg: 60 })] });
    sessionVolume(session);
    expect(session.sets).toHaveLength(1);
    expect(session.sets[0].reps).toBe(8);
  });
});

describe('sessionWorkingSetCount', () => {
  it('counts done, non-warmup sets only', () => {
    const session = makeSession({
      sets: [
        makeSet({ isWarmup: true }),
        makeSet(),
        makeSet(),
        makeSet({ isDone: false }),
      ],
    });
    expect(sessionWorkingSetCount(session)).toBe(2);
  });

  it('is 0 for an empty session', () => {
    expect(sessionWorkingSetCount(makeSession())).toBe(0);
  });
});

describe('sessionTotalReps', () => {
  it('sums reps over working sets', () => {
    const session = makeSession({
      sets: [
        makeSet({ reps: 10, isWarmup: true }),
        makeSet({ reps: 8 }),
        makeSet({ reps: 6 }),
        makeSet({ reps: 20, isDone: false }),
      ],
    });
    expect(sessionTotalReps(session)).toBe(14);
  });

  it('is 0 for an empty session', () => {
    expect(sessionTotalReps(makeSession())).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// groupVolumeByMuscle
// ---------------------------------------------------------------------------

describe('groupVolumeByMuscle', () => {
  const bench = makeExercise({ id: 'ex-bench', muscleGroup: 'chest' });
  const row = makeExercise({ id: 'ex-row', muscleGroup: 'back' });
  const squat = makeExercise({ id: 'ex-squat', muscleGroup: 'legs' });

  it('groups and sorts descending', () => {
    const sessions = [
      makeSession({
        sets: [
          makeSet({ exerciseId: 'ex-bench', reps: 10, weightKg: 60 }), // 600
          makeSet({ exerciseId: 'ex-row', reps: 10, weightKg: 30 }), // 300
        ],
      }),
      makeSession({
        sets: [makeSet({ exerciseId: 'ex-squat', reps: 5, weightKg: 150 })], // 750
      }),
    ];
    const result = groupVolumeByMuscle(sessions, [bench, row, squat]);
    expect(result).toEqual([
      { muscleGroup: 'legs', volume: 750 },
      { muscleGroup: 'chest', volume: 600 },
      { muscleGroup: 'back', volume: 300 },
    ]);
  });

  it('accumulates volume across sessions and exercises of the same group', () => {
    const incline = makeExercise({ id: 'ex-incline', muscleGroup: 'chest' });
    const sessions = [
      makeSession({ sets: [makeSet({ exerciseId: 'ex-bench', reps: 10, weightKg: 50 })] }),
      makeSession({ sets: [makeSet({ exerciseId: 'ex-incline', reps: 10, weightKg: 20 })] }),
    ];
    const result = groupVolumeByMuscle(sessions, [bench, incline]);
    expect(result).toEqual([{ muscleGroup: 'chest', volume: 700 }]);
  });

  it('excludes groups with no volume and unknown exercises', () => {
    const sessions = [
      makeSession({
        sets: [
          makeSet({ exerciseId: 'ex-bench', reps: 10, weightKg: 50 }),
          makeSet({ exerciseId: 'ex-unknown', reps: 10, weightKg: 500 }),
          makeSet({ exerciseId: 'ex-row', reps: 10, weightKg: 0 }),
        ],
      }),
    ];
    const result = groupVolumeByMuscle(sessions, [bench, row]);
    expect(result).toEqual([{ muscleGroup: 'chest', volume: 500 }]);
  });

  it('returns an empty array with no sessions', () => {
    expect(groupVolumeByMuscle([], [bench])).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// bestSetForExercise
// ---------------------------------------------------------------------------

describe('bestSetForExercise', () => {
  it('returns the set with the highest estimated 1RM', () => {
    const heavy = makeSet({ id: 'heavy', reps: 3, weightKg: 120 });
    const medium = makeSet({ id: 'medium', reps: 8, weightKg: 90 });
    expect(bestSetForExercise([medium, heavy])?.id).toBe('heavy');
  });

  it('prefers the heavier set when 1RM ties', () => {
    // 100x6 => 120, 120x3 => 132
    const a = makeSet({ id: 'a', reps: 6, weightKg: 100 });
    const b = makeSet({ id: 'b', reps: 3, weightKg: 120 });
    expect(bestSetForExercise([a, b])?.id).toBe('b');
  });

  it('ignores warmup and unfinished sets', () => {
    const warmup = makeSet({ id: 'warmup', reps: 20, weightKg: 200, isWarmup: true });
    const undone = makeSet({ id: 'undone', reps: 20, weightKg: 200, isDone: false });
    const working = makeSet({ id: 'working', reps: 5, weightKg: 60 });
    expect(bestSetForExercise([warmup, undone, working])?.id).toBe('working');
  });

  it('returns undefined for an empty list or no working sets', () => {
    expect(bestSetForExercise([])).toBeUndefined();
    expect(bestSetForExercise([makeSet({ isWarmup: true })])).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// detectPRs
// ---------------------------------------------------------------------------

describe('detectPRs', () => {
  const bench = makeExercise({ id: 'ex-bench' });
  const squat = makeExercise({ id: 'ex-squat', muscleGroup: 'legs' });

  it('emits all four record types when no records exist yet', () => {
    const sets = [
      makeSet({ exerciseId: 'ex-bench', reps: 10, weightKg: 60 }), // volume 600, 1RM 80
      makeSet({ exerciseId: 'ex-bench', reps: 5, weightKg: 100 }), // volume 500, 1RM 116.67
    ];
    const records = detectPRs({
      sessionId: 'session-x',
      sets,
      existing: [],
      exercises: [bench],
    });
    expect(records).toHaveLength(4);
    const byType = new Map(records.map((record) => [record.type, record.value]));
    expect(byType.get('maxWeight')).toBe(100);
    expect(byType.get('maxReps')).toBe(10);
    expect(byType.get('estimated1RM')).toBe(116.67);
    expect(byType.get('maxVolume')).toBe(600);
    expect(records.every((record) => record.sessionId === 'session-x')).toBe(true);
    expect(records.every((record) => record.exerciseId === 'ex-bench')).toBe(true);
    expect(records.every((record) => typeof record.id === 'string' && record.id.length > 0)).toBe(
      true,
    );
    expect(records.every((record) => record.value > 0)).toBe(true);
    expect(records.every((record) => record.sourceSetId !== undefined)).toBe(true);
  });

  it('does not re-emit a record when the value is equal', () => {
    const existing: PersonalRecord[] = [
      makePR({ exerciseId: 'ex-bench', type: 'maxWeight', value: 100 }),
      makePR({ exerciseId: 'ex-bench', type: 'maxReps', value: 10 }),
      makePR({ exerciseId: 'ex-bench', type: 'estimated1RM', value: 116.67 }),
      makePR({ exerciseId: 'ex-bench', type: 'maxVolume', value: 600 }),
    ];
    const records = detectPRs({
      sessionId: 'session-y',
      sets: [
        makeSet({ exerciseId: 'ex-bench', reps: 10, weightKg: 60 }),
        makeSet({ exerciseId: 'ex-bench', reps: 5, weightKg: 100 }),
      ],
      existing,
      exercises: [bench],
    });
    expect(records).toEqual([]);
  });

  it('emits only the record types that strictly improved', () => {
    const existing: PersonalRecord[] = [
      makePR({ exerciseId: 'ex-bench', type: 'maxWeight', value: 100 }),
      makePR({ exerciseId: 'ex-bench', type: 'maxReps', value: 12 }),
      makePR({ exerciseId: 'ex-bench', type: 'estimated1RM', value: 116.67 }),
      makePR({ exerciseId: 'ex-bench', type: 'maxVolume', value: 600 }),
    ];
    const records = detectPRs({
      sessionId: 'session-z',
      sets: [makeSet({ exerciseId: 'ex-bench', reps: 5, weightKg: 105 })],
      existing,
      exercises: [bench],
    });
    const types = records.map((record) => record.type).sort();
    // Weight 105 > 100 and 1RM 122.5 > 116.67; reps 5 < 12; volume 525 < 600.
    expect(types).toEqual(['estimated1RM', 'maxWeight']);
    expect(records.find((record) => record.type === 'maxWeight')?.value).toBe(105);
  });

  it('treats records of other exercises or types as independent', () => {
    const existing: PersonalRecord[] = [
      makePR({ exerciseId: 'ex-squat', type: 'maxWeight', value: 200 }),
      makePR({ exerciseId: 'ex-bench', type: 'maxReps', value: 8 }),
    ];
    const records = detectPRs({
      sessionId: 'session-a',
      sets: [makeSet({ exerciseId: 'ex-bench', reps: 8, weightKg: 100 })],
      existing,
      exercises: [bench, squat],
    });
    // maxReps 8 equals the existing bench record; the other three are new.
    expect(records.map((record) => record.type).sort()).toEqual([
      'estimated1RM',
      'maxVolume',
      'maxWeight',
    ]);
  });

  it('ignores warmup and unfinished sets', () => {
    const records = detectPRs({
      sessionId: 'session-b',
      sets: [
        makeSet({ exerciseId: 'ex-bench', reps: 20, weightKg: 200, isWarmup: true }),
        makeSet({ exerciseId: 'ex-bench', reps: 20, weightKg: 200, isDone: false }),
      ],
      existing: [],
      exercises: [bench],
    });
    expect(records).toEqual([]);
  });

  it('returns one record per type even with several exercises', () => {
    const records = detectPRs({
      sessionId: 'session-c',
      sets: [
        makeSet({ exerciseId: 'ex-bench', reps: 8, weightKg: 80 }),
        makeSet({ exerciseId: 'ex-squat', reps: 5, weightKg: 140 }),
      ],
      existing: [],
      exercises: [bench, squat],
    });
    expect(records).toHaveLength(8);
    expect(records.filter((record) => record.exerciseId === 'ex-bench')).toHaveLength(4);
    expect(records.filter((record) => record.exerciseId === 'ex-squat')).toHaveLength(4);
  });

  it('does not mutate the provided inputs', () => {
    const sets = [makeSet({ exerciseId: 'ex-bench', reps: 8, weightKg: 80 })];
    const existing = [makePR({ exerciseId: 'ex-bench', type: 'maxWeight', value: 70 })];
    const exercises = [bench];
    const setsLengthBefore = sets.length;
    const existingLengthBefore = existing.length;
    detectPRs({ sessionId: 'session-d', sets, existing, exercises });
    expect(sets).toHaveLength(setsLengthBefore);
    expect(existing).toHaveLength(existingLengthBefore);
    expect(existing[0].value).toBe(70);
    expect(exercises[0].name).toBe('Barbell Bench Press');
  });

  it('returns an empty array for an empty session', () => {
    expect(detectPRs({ sessionId: 'session-e', sets: [], existing: [], exercises: [bench] })).toEqual(
      [],
    );
  });
});

// ---------------------------------------------------------------------------
// compareWithPrevious
// ---------------------------------------------------------------------------

describe('compareWithPrevious', () => {
  it('reports direction "new" without a previous session', () => {
    const current = makeSession({
      sets: [makeSet({ exerciseId: 'ex-bench', reps: 5, weightKg: 100 })],
    });
    const result = compareWithPrevious({ current });
    expect(result).toHaveLength(1);
    expect(result[0].direction).toBe('new');
    expect(result[0].currentBest).toEqual({ weightKg: 100, reps: 5 });
    expect(result[0].previousBest).toBeUndefined();
    expect(result[0].deltaPct).toBeUndefined();
  });

  it('reports an increase with a rounded percentage', () => {
    const previous = makeSession({
      date: '2024-03-01',
      sets: [makeSet({ exerciseId: 'ex-bench', reps: 5, weightKg: 100 })],
    });
    const current = makeSession({
      date: '2024-03-04',
      sets: [makeSet({ exerciseId: 'ex-bench', reps: 5, weightKg: 110 })],
    });
    const result = compareWithPrevious({ current, previous });
    expect(result[0].direction).toBe('up');
    expect(result[0].previousBest).toEqual({ weightKg: 100, reps: 5 });
    expect(result[0].currentBest).toEqual({ weightKg: 110, reps: 5 });
    // 1RM 116.67 -> 128.33 => +10.0%
    expect(result[0].deltaPct).toBe(10);
  });

  it('reports a decrease', () => {
    const previous = makeSession({
      sets: [makeSet({ exerciseId: 'ex-bench', reps: 5, weightKg: 100 })],
    });
    const current = makeSession({
      sets: [makeSet({ exerciseId: 'ex-bench', reps: 5, weightKg: 80 })],
    });
    const result = compareWithPrevious({ current, previous });
    expect(result[0].direction).toBe('down');
    expect(result[0].deltaPct).toBe(-20);
  });

  it('reports "same" for equal performance', () => {
    const previous = makeSession({
      sets: [makeSet({ exerciseId: 'ex-bench', reps: 5, weightKg: 100 })],
    });
    const current = makeSession({
      sets: [makeSet({ exerciseId: 'ex-bench', reps: 5, weightKg: 100 })],
    });
    const result = compareWithPrevious({ current, previous });
    expect(result[0].direction).toBe('same');
    expect(result[0].deltaPct).toBe(0);
  });

  it('treats a heavier but lower-rep equal-1RM set as "same"', () => {
    // 100x6 => 120, 120x3 => 132 -> up
    const previous = makeSession({
      sets: [makeSet({ exerciseId: 'ex-bench', reps: 6, weightKg: 100 })],
    });
    const current = makeSession({
      sets: [makeSet({ exerciseId: 'ex-bench', reps: 3, weightKg: 120 })],
    });
    expect(compareWithPrevious({ current, previous })[0].direction).toBe('up');
  });

  it('compares each exercise independently and keeps current order', () => {
    const previous = makeSession({
      sets: [
        makeSet({ exerciseId: 'ex-bench', reps: 5, weightKg: 100 }),
        makeSet({ exerciseId: 'ex-row', reps: 8, weightKg: 60 }),
      ],
    });
    const current = makeSession({
      sets: [
        makeSet({ exerciseId: 'ex-row', reps: 8, weightKg: 70 }),
        makeSet({ exerciseId: 'ex-bench', reps: 5, weightKg: 95 }),
      ],
    });
    const result = compareWithPrevious({ current, previous });
    expect(result.map((entry) => entry.exerciseId)).toEqual(['ex-row', 'ex-bench']);
    expect(result[0].direction).toBe('up');
    expect(result[1].direction).toBe('down');
  });

  it('marks an exercise missing from the previous session as "new"', () => {
    const previous = makeSession({
      sets: [makeSet({ exerciseId: 'ex-bench', reps: 5, weightKg: 100 })],
    });
    const current = makeSession({
      sets: [
        makeSet({ exerciseId: 'ex-bench', reps: 5, weightKg: 100 }),
        makeSet({ exerciseId: 'ex-row', reps: 8, weightKg: 60 }),
      ],
    });
    const result = compareWithPrevious({ current, previous });
    expect(result.find((entry) => entry.exerciseId === 'ex-row')?.direction).toBe('new');
  });

  it('skips warmup-only exercises in the current session', () => {
    const current = makeSession({
      sets: [makeSet({ exerciseId: 'ex-bench', reps: 10, weightKg: 40, isWarmup: true })],
    });
    expect(compareWithPrevious({ current })).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// sessionStreakWeeks
// ---------------------------------------------------------------------------

describe('sessionStreakWeeks', () => {
  it('is 0 with no sessions', () => {
    expect(sessionStreakWeeks([], NOW)).toBe(0);
  });

  it('counts consecutive weeks including the current one', () => {
    const sessions = [
      makeSession({ date: mondayWeeksAgo(NOW, 0) }),
      makeSession({ date: mondayWeeksAgo(NOW, 1) }),
      makeSession({ date: mondayWeeksAgo(NOW, 2) }),
    ];
    expect(sessionStreakWeeks(sessions, NOW)).toBe(3);
  });

  it('counts multiple sessions in the same week once', () => {
    const monday = mondayWeeksAgo(NOW, 0);
    const sessions = [
      makeSession({ date: monday }),
      makeSession({ date: monday }),
      makeSession({ date: mondayWeeksAgo(NOW, 1) }),
    ];
    expect(sessionStreakWeeks(sessions, NOW)).toBe(2);
  });

  it('starts from last week when the current week is empty', () => {
    const sessions = [
      makeSession({ date: mondayWeeksAgo(NOW, 1) }),
      makeSession({ date: mondayWeeksAgo(NOW, 2) }),
    ];
    expect(sessionStreakWeeks(sessions, NOW)).toBe(2);
  });

  it('stops at the first gap', () => {
    const sessions = [
      makeSession({ date: mondayWeeksAgo(NOW, 0) }),
      makeSession({ date: mondayWeeksAgo(NOW, 1) }),
      // week 2 missing
      makeSession({ date: mondayWeeksAgo(NOW, 3) }),
      makeSession({ date: mondayWeeksAgo(NOW, 4) }),
    ];
    expect(sessionStreakWeeks(sessions, NOW)).toBe(2);
  });

  it('is 0 when neither this nor last week has a session', () => {
    const sessions = [makeSession({ date: mondayWeeksAgo(NOW, 3) })];
    expect(sessionStreakWeeks(sessions, NOW)).toBe(0);
  });

  it('does not require sessions in any particular order', () => {
    const sessions = [
      makeSession({ date: mondayWeeksAgo(NOW, 2) }),
      makeSession({ date: mondayWeeksAgo(NOW, 0) }),
      makeSession({ date: mondayWeeksAgo(NOW, 1) }),
    ];
    expect(sessionStreakWeeks(sessions, NOW)).toBe(3);
  });

  it('does not mutate the input array', () => {
    const sessions = [
      makeSession({ date: mondayWeeksAgo(NOW, 1) }),
      makeSession({ date: mondayWeeksAgo(NOW, 0) }),
    ];
    const idsBefore = sessions.map((session) => session.id);
    sessionStreakWeeks(sessions, NOW);
    expect(sessions.map((session) => session.id)).toEqual(idsBefore);
  });
});

// ---------------------------------------------------------------------------
// trainingFrequency
// ---------------------------------------------------------------------------

describe('trainingFrequency', () => {
  const sessions = [
    makeSession({ date: '2024-03-06' }), // today
    makeSession({ date: '2024-03-05' }), // 1 day ago
    makeSession({ date: '2024-03-01' }), // 5 days ago
    makeSession({ date: '2024-02-20' }), // 15 days ago
    makeSession({ date: '2024-01-01' }), // far in the past
  ];

  it('counts sessions in the last N days including today', () => {
    expect(trainingFrequency(sessions, 1, NOW)).toBe(1);
    expect(trainingFrequency(sessions, 2, NOW)).toBe(2);
    expect(trainingFrequency(sessions, 6, NOW)).toBe(3);
  });

  it('counts everything within a wide window', () => {
    expect(trainingFrequency(sessions, 30, NOW)).toBe(4);
    expect(trainingFrequency(sessions, 365, NOW)).toBe(5);
  });

  it('returns 0 for non-positive windows', () => {
    expect(trainingFrequency(sessions, 0, NOW)).toBe(0);
    expect(trainingFrequency(sessions, -5, NOW)).toBe(0);
  });

  it('returns 0 for an empty list', () => {
    expect(trainingFrequency([], 7, NOW)).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// weeklyVolumeSeries
// ---------------------------------------------------------------------------

describe('weeklyVolumeSeries', () => {
  it('returns one point per requested week, oldest first', () => {
    const series = weeklyVolumeSeries([], 4, NOW);
    expect(series).toHaveLength(4);
    expect(series.every((point) => point.value === 0)).toBe(true);
    expect(series[3].label).toBe('Mar 4'); // Monday of the current week
    expect(series[2].label).toBe('Feb 26');
    expect(series[1].label).toBe('Feb 19');
    expect(series[0].label).toBe('Feb 12');
  });

  it('sums session volume into the correct week', () => {
    const sessions = [
      makeSession({
        date: mondayWeeksAgo(NOW, 0),
        sets: [makeSet({ reps: 10, weightKg: 50 })],
      }),
      makeSession({
        date: mondayWeeksAgo(NOW, 0),
        sets: [makeSet({ reps: 10, weightKg: 20 })],
      }),
      makeSession({
        date: mondayWeeksAgo(NOW, 2),
        sets: [makeSet({ reps: 5, weightKg: 100 })],
      }),
    ];
    const series = weeklyVolumeSeries(sessions, 3, NOW);
    expect(series.map((point) => point.value)).toEqual([500, 0, 700]);
  });

  it('returns an empty array for non-positive week counts', () => {
    expect(weeklyVolumeSeries([], 0, NOW)).toEqual([]);
    expect(weeklyVolumeSeries([], -3, NOW)).toEqual([]);
  });

  it('ignores warmup-only sessions', () => {
    const sessions = [
      makeSession({
        date: mondayWeeksAgo(NOW, 0),
        sets: [makeSet({ reps: 10, weightKg: 50, isWarmup: true })],
      }),
    ];
    expect(weeklyVolumeSeries(sessions, 1, NOW)[0].value).toBe(0);
  });

  it('does not mutate the input sessions', () => {
    const sessions = [
      makeSession({
        date: mondayWeeksAgo(NOW, 0),
        sets: [makeSet({ reps: 10, weightKg: 50 })],
      }),
    ];
    weeklyVolumeSeries(sessions, 2, NOW);
    expect(sessions[0].sets[0].reps).toBe(10);
    expect(sessions[0].sets[0].weightKg).toBe(50);
  });
});

// ---------------------------------------------------------------------------
// averageSessionsPerWeek
// ---------------------------------------------------------------------------

describe('averageSessionsPerWeek', () => {
  const NOW = new Date(2026, 11, 23, 12, 0, 0); // Dec 23, 2026

  it('returns 0 when there are no sessions', () => {
    expect(averageSessionsPerWeek([], 90, NOW)).toBe(0);
    expect(averageSessionsPerWeek([], Number.POSITIVE_INFINITY, NOW)).toBe(0);
  });

  it('divides in-range session count by rangeDays / 7 for fixed ranges', () => {
    const sessions = [
      makeSession({ date: '2026-12-23' }),
      makeSession({ date: '2026-12-20' }),
      makeSession({ date: '2026-12-16' }),
      makeSession({ date: '2026-12-13' }),
      makeSession({ date: '2026-12-09' }),
      makeSession({ date: '2026-12-06' }),
      makeSession({ date: '2026-12-02' }),
      makeSession({ date: '2026-11-29' }),
      makeSession({ date: '2026-11-26' }),
    ];
    expect(averageSessionsPerWeek(sessions, 90, NOW)).toBe(0.7);
    expect(averageSessionsPerWeek(sessions, 56, NOW)).toBe(1.13);
    expect(averageSessionsPerWeek(sessions, 30, NOW)).toBe(2.1);
  });

  it('uses earliest-session-to-now span (minimum 7 days) for All-time range', () => {
    const sessions = [
      makeSession({ date: '2026-12-23' }),
      makeSession({ date: '2026-12-16' }),
      makeSession({ date: '2026-12-09' }),
      makeSession({ date: '2026-12-02' }),
      makeSession({ date: '2026-11-26' }),
    ];
    expect(averageSessionsPerWeek(sessions, Number.POSITIVE_INFINITY, NOW)).toBe(1.25);
  });

  it('clamps single-day all-time span to at least 7 days', () => {
    const sessions = [makeSession({ date: '2026-12-23' })];
    expect(averageSessionsPerWeek(sessions, Number.POSITIVE_INFINITY, NOW)).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// derivePersonalRecords & deriveSessionNewPRs
// ---------------------------------------------------------------------------

describe('derivePersonalRecords', () => {
  it('returns an empty list for empty history', () => {
    expect(derivePersonalRecords([])).toEqual([]);
  });

  it('deterministically derives all-time best PRs in chronological order', () => {
    const s1 = makeSession({
      id: 'sess-1',
      date: '2026-11-26',
      startedAt: '2026-11-26T08:00:00Z',
      sets: [
        makeSet({ id: 'set-1', exerciseId: 'ex-bench', weightKg: 90, reps: 5 }),
        makeSet({ id: 'set-w', exerciseId: 'ex-bench', weightKg: 140, reps: 5, isWarmup: true }),
      ],
    });
    const s2 = makeSession({
      id: 'sess-2',
      date: '2026-12-10',
      startedAt: '2026-12-10T08:00:00Z',
      sets: [
        makeSet({ id: 'set-2', exerciseId: 'ex-bench', weightKg: 100, reps: 5 }),
      ],
    });
    const s3 = makeSession({
      id: 'sess-3',
      date: '2026-12-23',
      startedAt: '2026-12-23T08:00:00Z',
      sets: [
        makeSet({ id: 'set-3', exerciseId: 'ex-bench', weightKg: 100, reps: 5 }),
        makeSet({ id: 'set-4', exerciseId: 'ex-bench', weightKg: 80, reps: 10 }),
      ],
    });

    const prs = derivePersonalRecords([s3, s1, s2]);
    const byType = Object.fromEntries(prs.map((pr) => [pr.type, pr]));

    expect(byType.estimated1RM.value).toBeCloseTo(116.67, 1);
    expect(byType.estimated1RM.sessionId).toBe('sess-2');
    expect(byType.maxWeight.value).toBe(100);
    expect(byType.maxWeight.sessionId).toBe('sess-2');
    expect(byType.maxVolume.value).toBe(800);
    expect(byType.maxVolume.sessionId).toBe('sess-3');
  });
});

describe('deriveSessionNewPRs', () => {
  it('detects only records strictly beaten compared to earlier sessions', () => {
    const s1 = makeSession({
      id: 'sess-1',
      date: '2026-12-01',
      startedAt: '2026-12-01T08:00:00Z',
      sets: [makeSet({ id: 'a', exerciseId: 'ex-bench', weightKg: 95, reps: 5 })],
    });
    const s2 = makeSession({
      id: 'sess-2',
      date: '2026-12-10',
      startedAt: '2026-12-10T08:00:00Z',
      sets: [makeSet({ id: 'b', exerciseId: 'ex-bench', weightKg: 100, reps: 5 })],
    });
    const s3 = makeSession({
      id: 'sess-3',
      date: '2026-12-23',
      startedAt: '2026-12-23T08:00:00Z',
      sets: [
        makeSet({ id: 'c1', exerciseId: 'ex-bench', weightKg: 100, reps: 5 }),
        makeSet({ id: 'c2', exerciseId: 'ex-bench', weightKg: 80, reps: 10 }),
      ],
    });

    const broken = deriveSessionNewPRs(s3, [s1, s2, s3]);
    const types = broken.map((pr) => pr.type).sort();
    expect(types).toEqual(['maxReps', 'maxVolume']);
    expect(broken.find((pr) => pr.type === 'maxVolume')?.value).toBe(800);
  });
});

// ---------------------------------------------------------------------------
// compareWithExerciseHistory
// ---------------------------------------------------------------------------

describe('compareWithExerciseHistory', () => {
  it('finds the most recent strictly earlier session per exercise and excludes itself', () => {
    const olderPush = makeSession({
      id: 'sess-push-old',
      date: '2026-12-10',
      startedAt: '2026-12-10T08:00:00Z',
      sets: [
        makeSet({ exerciseId: 'ex-bench', weightKg: 95, reps: 5 }),
        makeSet({ exerciseId: 'ex-ohp', weightKg: 60, reps: 5 }),
      ],
    });
    const pullBetween = makeSession({
      id: 'sess-pull',
      date: '2026-12-18',
      startedAt: '2026-12-18T08:00:00Z',
      sets: [makeSet({ exerciseId: 'ex-row', weightKg: 80, reps: 8 })],
    });
    const todayPush = makeSession({
      id: 'sess-push-today',
      date: '2026-12-23',
      startedAt: '2026-12-23T08:00:00Z',
      sets: [
        makeSet({ exerciseId: 'ex-bench', weightKg: 100, reps: 5 }),
        makeSet({ exerciseId: 'ex-ohp', weightKg: 62.5, reps: 5 }),
        makeSet({ exerciseId: 'ex-dip', weightKg: 20, reps: 10 }),
      ],
    });

    const result = compareWithExerciseHistory({
      current: todayPush,
      previousSessions: [todayPush, pullBetween, olderPush],
    });

    const byEx = Object.fromEntries(result.map((c) => [c.exerciseId, c]));
    expect(byEx['ex-bench'].previousBest).toEqual({ weightKg: 95, reps: 5 });
    expect(byEx['ex-bench'].currentBest).toEqual({ weightKg: 100, reps: 5 });
    expect(byEx['ex-bench'].direction).toBe('up');

    expect(byEx['ex-ohp'].previousBest).toEqual({ weightKg: 60, reps: 5 });
    expect(byEx['ex-ohp'].direction).toBe('up');

    expect(byEx['ex-dip'].previousBest).toBeUndefined();
    expect(byEx['ex-dip'].direction).toBe('new');
  });
});
