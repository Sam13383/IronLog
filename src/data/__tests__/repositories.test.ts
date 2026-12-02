/// <reference types="jest" />

import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  bodyWeightRepository,
  exerciseRepository,
  personalRecordRepository,
  sessionRepository,
  settingsRepository,
} from '@/data/repositories';
import { SEED_EXERCISES } from '@/data/seed/exercises';
import { STORAGE_KEYS, readJSON, removeKey, writeJSON } from '@/data/storage';
import { DEFAULT_SETTINGS, type Exercise, type ExerciseSet, type WorkoutSession } from '@/domain/types';
import { toISODate } from '@/lib/dates';

// The official AsyncStorage mock is shipped as a CommonJS module, so it is
// resolved through `jest.requireActual` (which keeps the factory hoisting rule
// satisfied) rather than a bare `require()`.
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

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
    weightKg: 80,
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

/** Creates a custom exercise through the repository. */
async function createExercise(name: string, overrides: Partial<Exercise> = {}): Promise<Exercise> {
  return exerciseRepository.create({
    name,
    muscleGroup: 'chest',
    equipment: 'barbell',
    isCustom: true,
    ...overrides,
  });
}

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
  settingsRepository.clearSubscribers();
  // The settings module keeps a synchronous cache across tests; drop it too.
  await settingsRepository.clear();
});

// ---------------------------------------------------------------------------
// storage
// ---------------------------------------------------------------------------

describe('storage', () => {
  it('round-trips JSON values', async () => {
    await writeJSON('test.key', { a: 1, b: ['x'] });
    await expect(readJSON('test.key', null)).resolves.toEqual({ a: 1, b: ['x'] });
  });

  it('returns the fallback for a missing key', async () => {
    await expect(readJSON('missing.key', { fallback: true })).resolves.toEqual({ fallback: true });
  });

  it('returns the fallback for invalid JSON instead of throwing', async () => {
    await AsyncStorage.setItem('broken.key', '{not json');
    await expect(readJSON('broken.key', 42)).resolves.toBe(42);
  });

  it('returns the fallback when storage itself rejects', async () => {
    // Only a one-shot rejection is queued: calling mockRestore() here would
    // reset the shared mock implementation and break every later test.
    jest.spyOn(AsyncStorage, 'getItem').mockRejectedValueOnce(new Error('storage unavailable'));
    await expect(readJSON('any.key', 'fallback')).resolves.toBe('fallback');
  });

  it('removes keys', async () => {
    await writeJSON('remove.me', 1);
    await removeKey('remove.me');
    await expect(readJSON('remove.me', 'gone')).resolves.toBe('gone');
  });

  it('serializes concurrent writes so the last call wins', async () => {
    await Promise.all([
      writeJSON('race.key', { value: 1 }),
      writeJSON('race.key', { value: 2 }),
      writeJSON('race.key', { value: 3 }),
    ]);
    await expect(readJSON('race.key', null)).resolves.toEqual({ value: 3 });
  });

  it('exposes stable versioned storage keys', () => {
    expect(STORAGE_KEYS.exercises).toBe('ironlog.v1.exercises');
    expect(STORAGE_KEYS.sessions).toBe('ironlog.v1.sessions');
    expect(STORAGE_KEYS.bodyWeights).toBe('ironlog.v1.bodyWeights');
    expect(STORAGE_KEYS.prs).toBe('ironlog.v1.prs');
    expect(STORAGE_KEYS.settings).toBe('ironlog.v1.settings');
    expect(STORAGE_KEYS.meta).toBe('ironlog.v1.meta');
  });
});

// ---------------------------------------------------------------------------
// exerciseRepository
// ---------------------------------------------------------------------------

describe('exerciseRepository', () => {
  it('ships exactly 40 seed exercises', () => {
    expect(SEED_EXERCISES).toHaveLength(40);
  });

  it('has unique seed names', () => {
    const names = SEED_EXERCISES.map((seed) => seed.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('ensureSeeded() is idempotent', async () => {
    const first = await exerciseRepository.ensureSeeded();
    expect(first).toHaveLength(40);
    const second = await exerciseRepository.ensureSeeded();
    expect(second).toHaveLength(40);
    const listed = await exerciseRepository.list();
    expect(listed).toHaveLength(40);
  });

  it('ensureSeeded() returns exercises sorted alphabetically', async () => {
    const seeded = await exerciseRepository.ensureSeeded();
    const names = seeded.map((exercise) => exercise.name);
    const sorted = [...names].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));
    expect(names).toEqual(sorted);
  });

  it('ensureSeeded() does not reseed after all exercises are deleted', async () => {
    await exerciseRepository.ensureSeeded();
    const seeded = await exerciseRepository.list();
    for (const exercise of seeded) {
      await exerciseRepository.remove(exercise.id);
    }
    const afterReseed = await exerciseRepository.ensureSeeded();
    expect(afterReseed).toHaveLength(0);
  });

  it('creates, reads, updates and removes a custom exercise', async () => {
    const created = await createExercise('Zercher Squat', {
      muscleGroup: 'legs',
      notes: 'Bar in the elbow crease.',
    });
    expect(created.id).toBeTruthy();
    expect(created.isCustom).toBe(true);
    expect(typeof created.createdAt).toBe('string');

    await expect(exerciseRepository.getById(created.id)).resolves.toEqual(created);

    const updated = await exerciseRepository.update(created.id, { name: 'Zercher Squat Heavy' });
    expect(updated?.name).toBe('Zercher Squat Heavy');
    expect(updated?.createdAt).toBe(created.createdAt);
    await expect(exerciseRepository.getById(created.id)).resolves.toMatchObject({
      name: 'Zercher Squat Heavy',
    });

    await exerciseRepository.remove(created.id);
    await expect(exerciseRepository.getById(created.id)).resolves.toBeUndefined();
    await expect(exerciseRepository.list()).resolves.toEqual([]);
  });

  it('returns undefined when updating an unknown id', async () => {
    await expect(exerciseRepository.update('nope', { name: 'x' })).resolves.toBeUndefined();
  });

  it('sorts custom and seed exercises together', async () => {
    await exerciseRepository.ensureSeeded();
    await createExercise('Aardvark Press');
    const listed = await exerciseRepository.list();
    expect(listed[0].name).toBe('Aardvark Press');
    expect(listed).toHaveLength(41);
  });

  it('searches case-insensitively by name', async () => {
    await exerciseRepository.ensureSeeded();
    const results = await exerciseRepository.search('squat');
    expect(results.length).toBeGreaterThan(1);
    expect(results.every((exercise) => exercise.name.toLowerCase().includes('squat'))).toBe(true);
    await expect(exerciseRepository.search('  ')).resolves.toHaveLength(40);
    await expect(exerciseRepository.search('zzzz')).resolves.toEqual([]);
  });

  it('remove() cascades to session sets and personal records', async () => {
    const exercise = await createExercise('Cascade Press');
    const other = await createExercise('Survivor Squat', { muscleGroup: 'legs' });

    await sessionRepository.save(
      makeSession({
        sets: [
          makeSet({ exerciseId: exercise.id, reps: 10, weightKg: 50 }),
          makeSet({ exerciseId: other.id, reps: 5, weightKg: 100 }),
        ],
      }),
    );
    await personalRecordRepository.recalculateForSession(
      makeSession({
        sets: [makeSet({ exerciseId: exercise.id, reps: 10, weightKg: 50 })],
      }),
    );
    await expect(personalRecordRepository.listForExercise(exercise.id)).resolves.toHaveLength(4);

    await exerciseRepository.remove(exercise.id);

    const [sessions, records] = await Promise.all([
      sessionRepository.list(),
      personalRecordRepository.list(),
    ]);
    const remainingSetExerciseIds = sessions.flatMap((session) =>
      session.sets.map((set) => set.exerciseId),
    );
    expect(remainingSetExerciseIds).toEqual([other.id]);
    expect(records.filter((record) => record.exerciseId === exercise.id)).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// sessionRepository
// ---------------------------------------------------------------------------

describe('sessionRepository', () => {
  it('saves and lists sessions newest first', async () => {
    await sessionRepository.save(makeSession({ id: 's1', date: '2024-03-01' }));
    await sessionRepository.save(makeSession({ id: 's2', date: '2024-03-08' }));
    await sessionRepository.save(makeSession({ id: 's3', date: '2024-02-20' }));
    const sessions = await sessionRepository.list();
    expect(sessions.map((session) => session.id)).toEqual(['s2', 's1', 's3']);
  });

  it('upserts by id instead of duplicating', async () => {
    const session = makeSession({ id: 'upsert', durationSeconds: 1000 });
    await sessionRepository.save(session);
    await sessionRepository.save({ ...session, durationSeconds: 2000 });
    const sessions = await sessionRepository.list();
    expect(sessions).toHaveLength(1);
    expect(sessions[0].durationSeconds).toBe(2000);
  });

  it('finds sessions in an inclusive date range', async () => {
    await sessionRepository.save(makeSession({ id: 'a', date: '2024-03-01' }));
    await sessionRepository.save(makeSession({ id: 'b', date: '2024-03-05' }));
    await sessionRepository.save(makeSession({ id: 'c', date: '2024-03-10' }));
    const inRange = await sessionRepository.listInRange('2024-03-05', '2024-03-10');
    expect(inRange.map((session) => session.id)).toEqual(['c', 'b']);
  });

  it('removes a session and its embedded sets atomically', async () => {
    const exercise = await createExercise('Bench');
    const session = makeSession({
      id: 'to-remove',
      sets: [
        makeSet({ exerciseId: exercise.id }),
        makeSet({ exerciseId: exercise.id }),
        makeSet({ exerciseId: exercise.id }),
      ],
    });
    await sessionRepository.save(session);
    expect((await sessionRepository.list())[0].sets).toHaveLength(3);

    await sessionRepository.remove('to-remove');
    const remaining = await sessionRepository.list();
    expect(remaining).toHaveLength(0);
    // No orphaned sets survive anywhere in storage.
    expect(remaining.flatMap((entry) => entry.sets)).toHaveLength(0);
  });

  it('finds the last session for an exercise', async () => {
    const bench = await createExercise('Bench');
    const row = await createExercise('Row', { muscleGroup: 'back' });
    await sessionRepository.save(
      makeSession({ id: 'older', date: '2024-03-01', sets: [makeSet({ exerciseId: bench.id })] }),
    );
    await sessionRepository.save(
      makeSession({ id: 'newer', date: '2024-03-08', sets: [makeSet({ exerciseId: bench.id })] }),
    );
    await sessionRepository.save(
      makeSession({ id: 'other', date: '2024-03-09', sets: [makeSet({ exerciseId: row.id })] }),
    );

    const last = await sessionRepository.getLastSessionForExercise(bench.id);
    expect(last?.id).toBe('newer');
    await expect(sessionRepository.getLastSessionForExercise('unknown')).resolves.toBeUndefined();
  });

  it('lists all sessions of an exercise', async () => {
    const bench = await createExercise('Bench');
    await sessionRepository.save(
      makeSession({ id: 'a', date: '2024-03-01', sets: [makeSet({ exerciseId: bench.id })] }),
    );
    await sessionRepository.save(
      makeSession({ id: 'b', date: '2024-03-08', sets: [makeSet({ exerciseId: bench.id })] }),
    );
    await sessionRepository.save(makeSession({ id: 'c', date: '2024-03-09' }));

    const list = await sessionRepository.listForExercise(bench.id);
    expect(list.map((session) => session.id)).toEqual(['b', 'a']);
  });

  it('finds the previous session before a given session', async () => {
    await sessionRepository.save(makeSession({ id: 'old', date: '2024-02-01' }));
    await sessionRepository.save(makeSession({ id: 'mid', date: '2024-03-01' }));
    const current = makeSession({ id: 'current', date: '2024-03-08' });
    await sessionRepository.save(current);

    const previous = await sessionRepository.getPreviousSessionBefore(current);
    expect(previous?.id).toBe('mid');

    const oldest = await sessionRepository.getById('old');
    expect(oldest).toBeDefined();
    const none = await sessionRepository.getPreviousSessionBefore(
      makeSession({ id: 'old-2', date: '2024-01-01' }),
    );
    expect(none).toBeUndefined();
  });

  it('groups sets by exercise id', () => {
    const session = makeSession({
      sets: [
        makeSet({ exerciseId: 'a', reps: 5 }),
        makeSet({ exerciseId: 'b', reps: 8 }),
        makeSet({ exerciseId: 'a', reps: 6 }),
      ],
    });
    const map = sessionRepository.setMap([session]);
    expect(map.get('a')).toHaveLength(2);
    expect(map.get('b')).toHaveLength(1);
    expect(map.get('a')?.map((set) => set.reps)).toEqual([5, 6]);
  });
});

// ---------------------------------------------------------------------------
// bodyWeightRepository
// ---------------------------------------------------------------------------

describe('bodyWeightRepository', () => {
  it('lists entries ascending by date', async () => {
    await bodyWeightRepository.upsertForDate('2024-03-10', 82);
    await bodyWeightRepository.upsertForDate('2024-03-01', 84);
    await bodyWeightRepository.upsertForDate('2024-03-05', 83);
    const entries = await bodyWeightRepository.list();
    expect(entries.map((entry) => entry.date)).toEqual([
      '2024-03-01',
      '2024-03-05',
      '2024-03-10',
    ]);
  });

  it('upserts one entry per calendar day', async () => {
    await bodyWeightRepository.upsertForDate('2024-03-04', 82);
    await bodyWeightRepository.upsertForDate('2024-03-04', 81.5);
    const entries = await bodyWeightRepository.list();
    expect(entries).toHaveLength(1);
    expect(entries[0].weightKg).toBe(81.5);
    expect(entries[0].date).toBe('2024-03-04');
  });

  it('dedupes when the timestamps differ but the day matches', async () => {
    await bodyWeightRepository.upsertForDate('2024-03-04T06:15:00.000Z', 82);
    await bodyWeightRepository.upsertForDate('2024-03-04T20:45:00.000Z', 82.4);
    const entries = await bodyWeightRepository.list();
    expect(entries).toHaveLength(1);
    expect(entries[0].weightKg).toBe(82.4);
  });

  it('keeps distinct days separate', async () => {
    await bodyWeightRepository.upsertForDate('2024-03-04', 82);
    await bodyWeightRepository.upsertForDate('2024-03-05', 82);
    await expect(bodyWeightRepository.list()).resolves.toHaveLength(2);
  });

  it('returns the latest entry', async () => {
    await bodyWeightRepository.upsertForDate('2024-03-01', 84);
    await bodyWeightRepository.upsertForDate('2024-03-08', 82);
    const latest = await bodyWeightRepository.latest();
    expect(latest?.weightKg).toBe(82);
    expect(latest?.date).toBe('2024-03-08');
  });

  it('returns undefined as latest when empty', async () => {
    await expect(bodyWeightRepository.latest()).resolves.toBeUndefined();
  });

  it('removes an entry by id', async () => {
    const entry = await bodyWeightRepository.upsertForDate('2024-03-04', 82);
    await bodyWeightRepository.remove(entry.id);
    await expect(bodyWeightRepository.list()).resolves.toEqual([]);
  });

  it('maps entries to chart points', async () => {
    await bodyWeightRepository.upsertForDate('2024-03-04', 82);
    await bodyWeightRepository.upsertForDate('2024-03-05', 81.5);
    const series = await bodyWeightRepository.series();
    expect(series).toEqual([
      { x: 0, y: 82, label: 'Mar 4' },
      { x: 1, y: 81.5, label: 'Mar 5' },
    ]);
  });

  it('filters chart points to the requested window', async () => {
    const today = toISODate(new Date());
    await bodyWeightRepository.upsertForDate('2000-01-01', 90);
    await bodyWeightRepository.upsertForDate(today, 80);
    const recent = await bodyWeightRepository.series(7);
    expect(recent).toHaveLength(1);
    expect(recent[0].y).toBe(80);
  });
});

// ---------------------------------------------------------------------------
// personalRecordRepository
// ---------------------------------------------------------------------------

describe('personalRecordRepository', () => {
  it('persists a record set once and does not duplicate on rerun', async () => {
    const exercise = await createExercise('Bench Press');
    const session = makeSession({
      id: 'pr-session',
      sets: [
        makeSet({ exerciseId: exercise.id, reps: 5, weightKg: 100 }),
        makeSet({ exerciseId: exercise.id, reps: 8, weightKg: 90 }),
      ],
    });
    await sessionRepository.save(session);

    const first = await personalRecordRepository.recalculateForSession(session);
    expect(first).toHaveLength(4);
    expect(await personalRecordRepository.list()).toHaveLength(4);

    const second = await personalRecordRepository.recalculateForSession(session);
    expect(second).toEqual([]);
    expect(await personalRecordRepository.list()).toHaveLength(4);
  });

  it('emits a new record only for the metric that improved', async () => {
    const exercise = await createExercise('Bench Press');
    const firstSession = makeSession({
      id: 'session-one',
      sets: [makeSet({ exerciseId: exercise.id, reps: 5, weightKg: 100 })],
    });
    await personalRecordRepository.recalculateForSession(firstSession);

    const secondSession = makeSession({
      id: 'session-two',
      date: '2024-03-11',
      sets: [makeSet({ exerciseId: exercise.id, reps: 5, weightKg: 105 })],
    });
    const improved = await personalRecordRepository.recalculateForSession(secondSession);

    // 105x5 beats the previous 100x5 on weight, 1RM and single-set volume,
    // but not on reps (both are 5).
    expect(improved.map((record) => record.type).sort()).toEqual([
      'estimated1RM',
      'maxVolume',
      'maxWeight',
    ]);
    const records = await personalRecordRepository.listForExercise(exercise.id);
    // Four originals plus the three improvements.
    expect(records).toHaveLength(7);
  });

  it('replaces and removes records for one exercise without touching others', async () => {
    const bench = await createExercise('Bench');
    const squat = await createExercise('Squat', { muscleGroup: 'legs' });

    await personalRecordRepository.recalculateForSession(
      makeSession({ id: 's-bench', sets: [makeSet({ exerciseId: bench.id })] }),
    );
    await personalRecordRepository.recalculateForSession(
      makeSession({ id: 's-squat', sets: [makeSet({ exerciseId: squat.id })] }),
    );
    await expect(personalRecordRepository.list()).resolves.toHaveLength(8);

    await personalRecordRepository.replaceForExercise(bench.id, []);
    const afterReplace = await personalRecordRepository.listForExercise(bench.id);
    expect(afterReplace).toHaveLength(0);
    await expect(personalRecordRepository.listForExercise(squat.id)).resolves.toHaveLength(4);

    await personalRecordRepository.removeForExercise(squat.id);
    await expect(personalRecordRepository.list()).resolves.toHaveLength(0);
  });

  it('keeps only the highest value when replacing with duplicates of a type', async () => {
    const exercise = await createExercise('Bench');
    await personalRecordRepository.replaceForExercise(exercise.id, [
      {
        id: 'pr-1',
        exerciseId: exercise.id,
        type: 'maxWeight',
        value: 90,
        achievedAt: '2024-03-01T10:00:00.000Z',
      },
      {
        id: 'pr-2',
        exerciseId: exercise.id,
        type: 'maxWeight',
        value: 100,
        achievedAt: '2024-03-08T10:00:00.000Z',
      },
    ]);
    const records = await personalRecordRepository.listForExercise(exercise.id);
    expect(records).toHaveLength(1);
    expect(records[0].value).toBe(100);
  });
});

// ---------------------------------------------------------------------------
// settingsRepository
// ---------------------------------------------------------------------------

describe('settingsRepository', () => {
  it('returns defaults when nothing is stored', async () => {
    await expect(settingsRepository.get()).resolves.toEqual(DEFAULT_SETTINGS);
  });

  it('persists a partial update and keeps untouched keys', async () => {
    await settingsRepository.update({ weightUnit: 'lbs' });
    const settings = await settingsRepository.get();
    expect(settings.weightUnit).toBe('lbs');
    expect(settings.defaultRestSeconds).toBe(DEFAULT_SETTINGS.defaultRestSeconds);
    expect(settings.onboardingCompleted).toBe(false);
  });

  it('merges over defaults when the stored payload is partial', async () => {
    await AsyncStorage.setItem(
      STORAGE_KEYS.settings,
      JSON.stringify({ weightUnit: 'lbs', onboardingCompleted: true }),
    );
    const settings = await settingsRepository.get();
    expect(settings.weightUnit).toBe('lbs');
    expect(settings.onboardingCompleted).toBe(true);
    expect(settings.themeMode).toBe(DEFAULT_SETTINGS.themeMode);
    expect(settings.healthKitEnabled).toBe(DEFAULT_SETTINGS.healthKitEnabled);
    expect(settings.defaultRestSeconds).toBe(DEFAULT_SETTINGS.defaultRestSeconds);
  });

  it('resets to defaults', async () => {
    await settingsRepository.update({ weightUnit: 'lbs', onboardingCompleted: true });
    const reset = await settingsRepository.reset();
    expect(reset).toEqual(DEFAULT_SETTINGS);
    await expect(settingsRepository.get()).resolves.toEqual(DEFAULT_SETTINGS);
  });

  it('caches settings for synchronous reads', async () => {
    expect(settingsRepository.getCached()).toBeUndefined();
    const primed = await settingsRepository.primeCache();
    expect(primed).toEqual(DEFAULT_SETTINGS);
    expect(settingsRepository.getCached()).toEqual(DEFAULT_SETTINGS);

    await settingsRepository.update({ themeMode: 'light' });
    expect(settingsRepository.getCached()?.themeMode).toBe('light');
  });

  it('notifies subscribers on update and reset', async () => {
    const listener = jest.fn();
    const unsubscribe = settingsRepository.subscribe(listener);

    await settingsRepository.update({ weightUnit: 'lbs' });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenLastCalledWith(expect.objectContaining({ weightUnit: 'lbs' }));

    await settingsRepository.reset();
    expect(listener).toHaveBeenCalledTimes(2);
    expect(listener).toHaveBeenLastCalledWith(DEFAULT_SETTINGS);

    unsubscribe();
    await settingsRepository.update({ weightUnit: 'kg' });
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
