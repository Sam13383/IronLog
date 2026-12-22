/// <reference types="jest" />

import { clearAll } from '@/data/storage';
import { exerciseRepository, sessionRepository } from '@/data/repositories';
import { computeMuscleStatus } from '@/domain/muscleStatus';
import { draftToSyntheticSession } from '@/features/body/useMuscleStatus';
import { quickLogExercise } from '@/features/workout/quickLog';

const mockStore = new Map<string, string>();

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async (key: string) => mockStore.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => {
      mockStore.set(key, value);
    }),
    removeItem: jest.fn(async (key: string) => {
      mockStore.delete(key);
    }),
    clear: jest.fn(async () => {
      mockStore.clear();
    }),
  },
}));

describe('quickLogExercise & live active workout muscle sync', () => {
  beforeEach(async () => {
    mockStore.clear();
    await clearAll();
  });

  it('creates a Daily Log session for today and immediately lights up trained muscles in recency mode', async () => {
    const exercises = await exerciseRepository.ensureSeeded();
    const bench = exercises.find((e) => e.name === 'Barbell Bench Press')!;

    const result = await quickLogExercise({
      exerciseId: bench.id,
      setsCount: 3,
      reps: 8,
      weightKg: 80,
    });

    expect(result.session.title).toBe('Daily Log');
    expect(result.session.sets).toHaveLength(3);

    const sessions = await sessionRepository.list();
    const status = computeMuscleStatus({ sessions, exercises, mode: 'recency' });
    expect(status.bySlug.chest.daysSince).toBe(0);
    expect(status.bySlug.chest.level).toBe(5);
    expect(status.bySlug.triceps.daysSince).toBe(0);
    expect(status.bySlug.deltoids.daysSince).toBe(0);
  });

  it('merges a second quick-logged exercise into the same day session', async () => {
    const exercises = await exerciseRepository.ensureSeeded();
    const bench = exercises.find((e) => e.name === 'Barbell Bench Press')!;
    const squat = exercises.find((e) => e.name === 'Barbell Back Squat')!;

    const first = await quickLogExercise({ exerciseId: bench.id, setsCount: 3, reps: 8, weightKg: 80 });
    const second = await quickLogExercise({ exerciseId: squat.id, setsCount: 4, reps: 5, weightKg: 100 });

    expect(second.session.id).toBe(first.session.id);
    expect(second.session.sets).toHaveLength(7);

    const allSessions = await sessionRepository.list();
    expect(allSessions).toHaveLength(1);
  });

  it('projects active unsaved workout exercises into a synthetic today session for live Body Map updates', async () => {
    const exercises = await exerciseRepository.ensureSeeded();
    const bench = exercises.find((e) => e.name === 'Barbell Bench Press')!;
    const synthetic = draftToSyntheticSession({
      id: 'active-1',
      startedAt: new Date().toISOString(),
      exercises: [{ exerciseId: bench.id, sets: [] }],
      restTimer: null,
    });
    expect(synthetic).not.toBeNull();
    const status = computeMuscleStatus({
      sessions: [synthetic!],
      exercises,
      mode: 'recency',
    });
    expect(status.bySlug.chest.daysSince).toBe(0);
    expect(status.bySlug.chest.level).toBe(5);
  });
});
