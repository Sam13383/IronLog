/// <reference types="jest" />

import {
  computeHistoricalBestByExercise,
  extractPreviousSetsByExercise,
  isLivePersonalRecord,
} from '@/domain/workoutInsights';
import type { PersonalRecord, WorkoutSession } from '@/domain/types';

const mkSession = (id: string, date: string, sets: WorkoutSession['sets']): WorkoutSession => ({
  id,
  date,
  durationSeconds: 3000,
  startedAt: date,
  finishedAt: date,
  sets,
});

describe('workoutInsights', () => {
  const older = mkSession('s1', '2026-12-10T18:00:00Z', [
    { id: '1', exerciseId: 'bench', setNumber: 1, weightKg: 90, reps: 5, isWarmup: false, isDone: true },
  ]);
  const newer = mkSession('s2', '2026-12-20T18:00:00Z', [
    { id: '2', exerciseId: 'bench', setNumber: 1, weightKg: 60, reps: 10, isWarmup: true, isDone: true },
    { id: '3', exerciseId: 'bench', setNumber: 2, weightKg: 100, reps: 5, isWarmup: false, isDone: true },
    { id: '4', exerciseId: 'bench', setNumber: 3, weightKg: 102.5, reps: 4, isWarmup: false, isDone: true },
  ]);

  it('extracts ordered working sets from the most recent session for each exercise', () => {
    const map = extractPreviousSetsByExercise([older, newer], ['bench', 'squat']);
    expect(map.bench).toEqual([
      { weightKg: 100, reps: 5 },
      { weightKg: 102.5, reps: 4 },
    ]);
    expect(map.squat).toBeUndefined();
  });

  it('computes historical bests combining sessions and stored PRs', () => {
    const prs: PersonalRecord[] = [
      { id: 'pr1', exerciseId: 'bench', type: 'maxWeight', value: 105, achievedAt: '2026-12-20T18:00:00Z' },
    ];
    const best = computeHistoricalBestByExercise([older, newer], prs, ['bench']);
    expect(best.bench.maxWeightKg).toBe(105);
    expect(best.bench.maxEstimated1RM).toBeGreaterThan(115);
  });

  it('flags live weight and 1RM PRs on completed working sets only', () => {
    const best = { maxWeightKg: 100, maxEstimated1RM: 116.67 };
    expect(
      isLivePersonalRecord({ weightKg: 102.5, reps: 3, isDone: true, isWarmup: false }, best),
    ).toBe('weight');
    expect(
      isLivePersonalRecord({ weightKg: 100, reps: 7, isDone: true, isWarmup: false }, best),
    ).toBe('1rm');
    expect(
      isLivePersonalRecord({ weightKg: 100, reps: 5, isDone: true, isWarmup: false }, best),
    ).toBeNull();
    expect(
      isLivePersonalRecord({ weightKg: 120, reps: 5, isDone: false, isWarmup: false }, best),
    ).toBeNull();
    expect(
      isLivePersonalRecord({ weightKg: 120, reps: 5, isDone: true, isWarmup: true }, best),
    ).toBeNull();
  });
});
