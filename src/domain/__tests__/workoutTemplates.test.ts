/// <reference types="jest" />

import {
  WORKOUT_TEMPLATES,
  buildRepeatLastWorkoutPlan,
  resolveTemplatePlan,
} from '@/domain/workoutTemplates';
import type { Exercise, WorkoutSession } from '@/domain/types';

const mkEx = (id: string, name: string): Exercise => ({
  id,
  name,
  muscleGroup: 'chest',
  equipment: 'barbell',
  isCustom: false,
  createdAt: '2026-01-01T00:00:00Z',
});

describe('workoutTemplates', () => {
  const library: Exercise[] = [
    mkEx('ex-bench', 'Barbell Bench Press'),
    mkEx('ex-incline', 'Incline Dumbbell Press'),
    mkEx('ex-ohp', 'Overhead Press'),
  ];

  const lastSession: WorkoutSession = {
    id: 'sess-1',
    date: '2026-12-21T18:00:00Z',
    title: 'Push Day — Heavy',
    durationSeconds: 3200,
    startedAt: '2026-12-21T17:00:00Z',
    finishedAt: '2026-12-21T18:00:00Z',
    sets: [
      { id: '1', exerciseId: 'ex-bench', setNumber: 1, weightKg: 60, reps: 10, isWarmup: true, isDone: true },
      { id: '2', exerciseId: 'ex-bench', setNumber: 2, weightKg: 100, reps: 5, isWarmup: false, isDone: true },
      { id: '3', exerciseId: 'ex-incline', setNumber: 1, weightKg: 32, reps: 10, isWarmup: false, isDone: true },
    ],
  };

  it('resolves template exercises and pre-fills last used working weights', () => {
    const push = WORKOUT_TEMPLATES.find((t) => t.id === 'push')!;
    const plan = resolveTemplatePlan(push, library, [lastSession]);
    expect(plan.title).toBe('Push Day');
    expect(plan.exercises.map((e) => e.exerciseId)).toEqual(['ex-bench', 'ex-incline', 'ex-ohp']);
    expect(plan.exercises[0].sets).toHaveLength(4);
    expect(plan.exercises[0].sets[0].weightKg).toBe(100);
    expect(plan.exercises[1].sets[0].weightKg).toBe(32);
    expect(plan.exercises[2].sets[0].weightKg).toBe(0);
  });

  it('builds a repeat-last-workout plan preserving exercise order, weights and warmups', () => {
    const plan = buildRepeatLastWorkoutPlan(lastSession, library);
    expect(plan).not.toBeNull();
    expect(plan!.title).toBe('Push Day — Heavy');
    expect(plan!.exercises).toHaveLength(2);
    expect(plan!.exercises[0].sets).toEqual([
      { weightKg: 60, reps: 10, isWarmup: true },
      { weightKg: 100, reps: 5, isWarmup: false },
    ]);
  });
});
