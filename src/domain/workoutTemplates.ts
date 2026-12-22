/**
 * Curated 1-tap workout templates and "Repeat Last Workout" plan builder.
 *
 * Templates reference exercises by canonical seed name and resolve cleanly
 * against whatever exercises exist in the user's library (case-insensitive),
 * so deleting or renaming an exercise never breaks a template.
 */

import type { Exercise, WorkoutSession } from '@/domain/types';

export interface TemplateExerciseSpec {
  /** Exercise name in the built-in library. */
  name: string;
  defaultSets: number;
  defaultReps: number;
}

export interface WorkoutTemplate {
  id: string;
  title: string;
  subtitle: string;
  estimatedMinutes: number;
  exercises: readonly TemplateExerciseSpec[];
}

export interface PlannedSet {
  weightKg: number;
  reps: number;
  isWarmup: boolean;
}

export interface PlannedExercise {
  exerciseId: string;
  sets: PlannedSet[];
}

export interface WorkoutPlan {
  title: string;
  exercises: PlannedExercise[];
}

/** Curated strength templates matched to IronLog's built-in exercise catalog. */
export const WORKOUT_TEMPLATES: readonly WorkoutTemplate[] = [
  {
    id: 'push',
    title: 'Push Day',
    subtitle: 'Chest · Shoulders · Triceps',
    estimatedMinutes: 55,
    exercises: [
      { name: 'Barbell Bench Press', defaultSets: 4, defaultReps: 6 },
      { name: 'Incline Dumbbell Press', defaultSets: 3, defaultReps: 10 },
      { name: 'Overhead Press', defaultSets: 3, defaultReps: 8 },
      { name: 'Dumbbell Lateral Raise', defaultSets: 3, defaultReps: 14 },
      { name: 'Triceps Pushdown', defaultSets: 3, defaultReps: 12 },
    ],
  },
  {
    id: 'pull',
    title: 'Pull Day',
    subtitle: 'Back · Rear Delts · Biceps',
    estimatedMinutes: 55,
    exercises: [
      { name: 'Deadlift', defaultSets: 3, defaultReps: 5 },
      { name: 'Pull-Up', defaultSets: 3, defaultReps: 8 },
      { name: 'Barbell Row', defaultSets: 3, defaultReps: 8 },
      { name: 'Face Pull', defaultSets: 3, defaultReps: 15 },
      { name: 'Barbell Curl', defaultSets: 3, defaultReps: 10 },
    ],
  },
  {
    id: 'legs',
    title: 'Leg Day',
    subtitle: 'Quads · Hamstrings · Calves',
    estimatedMinutes: 60,
    exercises: [
      { name: 'Barbell Back Squat', defaultSets: 4, defaultReps: 5 },
      { name: 'Romanian Deadlift', defaultSets: 3, defaultReps: 8 },
      { name: 'Leg Press', defaultSets: 3, defaultReps: 10 },
      { name: 'Leg Curl', defaultSets: 3, defaultReps: 12 },
      { name: 'Standing Calf Raise', defaultSets: 3, defaultReps: 15 },
    ],
  },
  {
    id: 'upper',
    title: 'Upper Body',
    subtitle: 'Balanced Push & Pull',
    estimatedMinutes: 50,
    exercises: [
      { name: 'Barbell Bench Press', defaultSets: 3, defaultReps: 6 },
      { name: 'Barbell Row', defaultSets: 3, defaultReps: 8 },
      { name: 'Overhead Press', defaultSets: 3, defaultReps: 8 },
      { name: 'Pull-Up', defaultSets: 3, defaultReps: 8 },
      { name: 'Dumbbell Hammer Curl', defaultSets: 3, defaultReps: 12 },
    ],
  },
  {
    id: 'full-body',
    title: 'Full Body',
    subtitle: 'Compound Foundations',
    estimatedMinutes: 50,
    exercises: [
      { name: 'Barbell Back Squat', defaultSets: 3, defaultReps: 5 },
      { name: 'Barbell Bench Press', defaultSets: 3, defaultReps: 6 },
      { name: 'Barbell Row', defaultSets: 3, defaultReps: 8 },
      { name: 'Romanian Deadlift', defaultSets: 3, defaultReps: 8 },
      { name: 'Hanging Leg Raise', defaultSets: 3, defaultReps: 12 },
    ],
  },
];

/** Resolves a template against the user's library, pre-filling last-used weights if available. */
export function resolveTemplatePlan(
  template: WorkoutTemplate,
  exercises: readonly Exercise[],
  sessions: readonly WorkoutSession[] = [],
): WorkoutPlan {
  const byLowerName = new Map<string, Exercise>();
  for (const ex of exercises) {
    byLowerName.set(ex.name.trim().toLowerCase(), ex);
  }

  // Optional lookup of the most recent working weight per exercise
  const lastWeightById = new Map<string, number>();
  const newestFirst = [...sessions].sort((a, b) =>
    (b.finishedAt ?? b.date).localeCompare(a.finishedAt ?? a.date),
  );
  for (const session of newestFirst) {
    for (const s of session.sets) {
      if (lastWeightById.has(s.exerciseId)) continue;
      if (!s.isDone || s.isWarmup || s.weightKg <= 0) continue;
      lastWeightById.set(s.exerciseId, s.weightKg);
    }
  }

  const planned: PlannedExercise[] = [];
  for (const spec of template.exercises) {
    const match = byLowerName.get(spec.name.trim().toLowerCase());
    if (!match) continue;
    const seedWeight = lastWeightById.get(match.id) ?? 0;
    const sets: PlannedSet[] = Array.from({ length: spec.defaultSets }, () => ({
      weightKg: seedWeight,
      reps: spec.defaultReps,
      isWarmup: false,
    }));
    planned.push({ exerciseId: match.id, sets });
  }

  return {
    title: template.title,
    exercises: planned,
  };
}

/** Builds a ready-to-run workout plan mirroring the user's last finished session. */
export function buildRepeatLastWorkoutPlan(
  lastSession: WorkoutSession,
  exercises: readonly Exercise[],
): WorkoutPlan | null {
  const validIds = new Set(exercises.map((e) => e.id));
  const grouped = new Map<string, PlannedSet[]>();
  const order: string[] = [];

  for (const s of lastSession.sets) {
    if (!validIds.has(s.exerciseId)) continue;
    let list = grouped.get(s.exerciseId);
    if (!list) {
      list = [];
      grouped.set(s.exerciseId, list);
      order.push(s.exerciseId);
    }
    list.push({
      weightKg: s.weightKg,
      reps: s.reps,
      isWarmup: s.isWarmup,
    });
  }

  if (order.length === 0) return null;

  return {
    title: lastSession.title?.trim() || 'Workout',
    exercises: order.map((exerciseId) => ({
      exerciseId,
      sets: grouped.get(exerciseId) ?? [],
    })),
  };
}
