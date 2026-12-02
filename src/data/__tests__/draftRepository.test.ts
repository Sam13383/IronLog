/// <reference types="jest" />

/**
 * Tests for the draft envelope: round-trip, sanitization and expiry.
 *
 * The store-level behaviour (debounce, restore at startup, clear on finish) is
 * covered in `draftPersistence.test.ts`; this file treats the storage module as
 * a unit.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

import { STORAGE_KEYS } from '@/data/storage';
import {
  DRAFT_STORAGE_VERSION,
  draftRepository,
  parseStoredDraft,
} from '@/data/repositories/draftRepository';
import type { ActiveWorkout } from '@/domain/types';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

/** Now used by every test; timers are compared against it explicitly. */
const NOW = Date.parse('2026-12-02T12:00:00.000Z');

function makeWorkout(overrides: Partial<ActiveWorkout> = {}): ActiveWorkout {
  return {
    id: 'draft-1',
    startedAt: '2026-12-02T10:00:00.000Z',
    exercises: [
      {
        exerciseId: 'ex-bench',
        sets: [
          {
            id: 'set-1',
            reps: 8,
            weightKg: 80,
            isWarmup: false,
            isDone: true,
          },
        ],
      },
    ],
    restTimer: null,
    ...overrides,
  };
}

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe('draftRepository.save / load', () => {
  it('round-trips a draft with the schema version', async () => {
    await draftRepository.save(makeWorkout(), '2026-12-02T10:05:00.000Z');

    expect(await AsyncStorage.getItem(STORAGE_KEYS.activeWorkout)).toContain(
      `"version":${DRAFT_STORAGE_VERSION}`,
    );

    const restored = await draftRepository.load(NOW);
    expect(restored).toEqual(makeWorkout());
  });

  it('returns null when no draft is stored', async () => {
    expect(await draftRepository.load(NOW)).toBeNull();
  });

  it('clear removes the stored copy', async () => {
    await draftRepository.save(makeWorkout(), '2026-12-02T10:05:00.000Z');
    await draftRepository.clear();
    expect(await AsyncStorage.getItem(STORAGE_KEYS.activeWorkout)).toBeNull();
    expect(await draftRepository.load(NOW)).toBeNull();
  });

  it('removes an envelope that is not even an object', async () => {
    await AsyncStorage.setItem(STORAGE_KEYS.activeWorkout, '42');
    expect(await draftRepository.load(NOW)).toBeNull();
    expect(await AsyncStorage.getItem(STORAGE_KEYS.activeWorkout)).toBeNull();
  });
});

describe('parseStoredDraft', () => {
  it('rejects an unknown future version', () => {
    expect(
      parseStoredDraft(
        { version: DRAFT_STORAGE_VERSION + 1, savedAt: '', workout: makeWorkout() },
        NOW,
      ),
    ).toBeNull();
  });

  it('rejects a workout without a usable start timestamp', () => {
    expect(
      parseStoredDraft(
        {
          version: 1,
          savedAt: '',
          workout: makeWorkout({ startedAt: 'not-a-date' }),
        },
        NOW,
      ),
    ).toBeNull();
  });

  it('drops unreadable sets but keeps the exercise block', () => {
    const parsed = parseStoredDraft(
      {
        version: 1,
        savedAt: '',
        workout: {
          ...makeWorkout(),
          exercises: [
            {
              exerciseId: 'ex-bench',
              sets: [
                { id: 'bad', reps: 'eight', weightKg: 80, isDone: true },
                { id: 'good', reps: 5, weightKg: 100, isDone: true },
              ],
            },
          ],
        },
      },
      NOW,
    );

    expect(parsed?.exercises).toHaveLength(1);
    expect(parsed?.exercises[0].sets).toHaveLength(1);
    expect(parsed?.exercises[0].sets[0].id).toBe('good');
  });

  it('drops an exercise block without an exercise id', () => {
    const parsed = parseStoredDraft(
      {
        version: 1,
        savedAt: '',
        workout: {
          ...makeWorkout(),
          exercises: [{ sets: [] }, { exerciseId: 'ex-squat', sets: [] }],
        },
      },
      NOW,
    );

    expect(parsed?.exercises).toEqual([{ exerciseId: 'ex-squat', sets: [] }]);
  });

  it('drops a rest timer that already ended', () => {
    const parsed = parseStoredDraft(
      {
        version: 1,
        savedAt: '',
        workout: makeWorkout({
          restTimer: { endsAt: NOW - 1, durationSeconds: 90 },
        }),
      },
      NOW,
    );

    expect(parsed?.restTimer).toBeNull();
  });

  it('keeps a rest timer that is still running', () => {
    const parsed = parseStoredDraft(
      {
        version: 1,
        savedAt: '',
        workout: makeWorkout({
          restTimer: { endsAt: NOW + 30_000, durationSeconds: 90, exerciseId: 'ex-bench' },
        }),
      },
      NOW,
    );

    expect(parsed?.restTimer).toEqual({
      endsAt: NOW + 30_000,
      durationSeconds: 90,
      exerciseId: 'ex-bench',
    });
  });

  it('clamps an out-of-range RPE into 1..10', () => {
    const parsed = parseStoredDraft(
      {
        version: 1,
        savedAt: '',
        workout: {
          ...makeWorkout(),
          exercises: [
            {
              exerciseId: 'ex-bench',
              sets: [{ id: 's', reps: 5, weightKg: 100, isDone: true, rpe: 42 }],
            },
          ],
        },
      },
      NOW,
    );

    expect(parsed?.exercises[0].sets[0].rpe).toBe(10);
  });

  it('defaults missing set flags to a planned (not done) set', () => {
    const parsed = parseStoredDraft(
      {
        version: 1,
        savedAt: '',
        workout: {
          ...makeWorkout(),
          exercises: [{ exerciseId: 'ex-bench', sets: [{ id: 's', reps: 5, weightKg: 100 }] }],
        },
      },
      NOW,
    );

    expect(parsed?.exercises[0].sets[0].isDone).toBe(false);
    expect(parsed?.exercises[0].sets[0].isWarmup).toBe(false);
  });
});
