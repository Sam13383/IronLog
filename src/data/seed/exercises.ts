/**
 * Curated starter exercise library.
 *
 * Seeded once on first launch by `exerciseRepository.ensureSeeded()`. Ids and
 * timestamps are assigned at seed time, so this list stays a pure data
 * constant that can be compared and tested without side effects.
 */

import type { Exercise } from '@/domain/types';

/** The 40 built-in exercises every new install starts with. */
export const SEED_EXERCISES: Omit<Exercise, 'id' | 'createdAt' | 'isCustom'>[] = [
  // Chest
  {
    name: 'Barbell Bench Press',
    muscleGroup: 'chest',
    equipment: 'barbell',
    notes: 'Elbows tucked, bar to mid-chest.',
  },
  {
    name: 'Incline Dumbbell Press',
    muscleGroup: 'chest',
    equipment: 'dumbbell',
    notes: 'Bench at 30 degrees, press up and slightly inward.',
  },
  { name: 'Cable Fly', muscleGroup: 'chest', equipment: 'cable' },
  { name: 'Push-Up', muscleGroup: 'chest', equipment: 'bodyweight' },
  { name: 'Machine Chest Press', muscleGroup: 'chest', equipment: 'machine' },

  // Back
  { name: 'Barbell Row', muscleGroup: 'back', equipment: 'barbell' },
  { name: 'Lat Pulldown', muscleGroup: 'back', equipment: 'cable' },
  { name: 'Pull-Up', muscleGroup: 'back', equipment: 'bodyweight' },
  { name: 'Seated Cable Row', muscleGroup: 'back', equipment: 'cable' },
  { name: 'Deadlift', muscleGroup: 'back', equipment: 'barbell' },
  { name: 'Chest-Supported Row', muscleGroup: 'back', equipment: 'machine' },
  { name: 'Back Extension', muscleGroup: 'back', equipment: 'bodyweight' },

  // Legs
  { name: 'Barbell Back Squat', muscleGroup: 'legs', equipment: 'barbell' },
  { name: 'Front Squat', muscleGroup: 'legs', equipment: 'barbell' },
  { name: 'Leg Press', muscleGroup: 'legs', equipment: 'machine' },
  { name: 'Romanian Deadlift', muscleGroup: 'legs', equipment: 'barbell' },
  { name: 'Leg Extension', muscleGroup: 'legs', equipment: 'machine' },
  { name: 'Leg Curl', muscleGroup: 'legs', equipment: 'machine' },
  { name: 'Walking Lunge', muscleGroup: 'legs', equipment: 'dumbbell' },
  { name: 'Standing Calf Raise', muscleGroup: 'legs', equipment: 'machine' },
  { name: 'Hip Thrust', muscleGroup: 'legs', equipment: 'barbell' },
  { name: 'Bulgarian Split Squat', muscleGroup: 'legs', equipment: 'dumbbell' },
  { name: 'Smith Machine Squat', muscleGroup: 'legs', equipment: 'machine' },

  // Shoulders
  { name: 'Overhead Press', muscleGroup: 'shoulders', equipment: 'barbell' },
  { name: 'Dumbbell Lateral Raise', muscleGroup: 'shoulders', equipment: 'dumbbell' },
  { name: 'Face Pull', muscleGroup: 'shoulders', equipment: 'cable' },
  { name: 'Arnold Press', muscleGroup: 'shoulders', equipment: 'dumbbell' },

  // Arms
  { name: 'Barbell Curl', muscleGroup: 'arms', equipment: 'barbell' },
  { name: 'Dumbbell Hammer Curl', muscleGroup: 'arms', equipment: 'dumbbell' },
  { name: 'Triceps Pushdown', muscleGroup: 'arms', equipment: 'cable' },
  { name: 'Skull Crusher', muscleGroup: 'arms', equipment: 'barbell' },
  { name: 'Dips', muscleGroup: 'arms', equipment: 'bodyweight' },
  { name: 'Preacher Curl', muscleGroup: 'arms', equipment: 'barbell' },

  // Core
  { name: 'Plank', muscleGroup: 'core', equipment: 'bodyweight' },
  { name: 'Hanging Leg Raise', muscleGroup: 'core', equipment: 'bodyweight' },
  { name: 'Cable Crunch', muscleGroup: 'core', equipment: 'cable' },
  { name: 'Russian Twist', muscleGroup: 'core', equipment: 'bodyweight' },
  { name: 'Ab Wheel Rollout', muscleGroup: 'core', equipment: 'other' },

  // Full body
  { name: "Farmer's Carry", muscleGroup: 'fullBody', equipment: 'dumbbell' },
  { name: 'Kettlebell Swing', muscleGroup: 'fullBody', equipment: 'other' },
];
