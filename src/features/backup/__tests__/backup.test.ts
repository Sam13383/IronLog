/// <reference types="jest" />

/**
 * Tests for the backup document and the restore path.
 *
 * File transport (share sheet, clipboard, document picker) is deliberately not
 * exercised here — those are thin platform wrappers. What matters is that the
 * document round-trips, that malformed input is rejected or sanitized, and that
 * a confirmed restore writes every storage key and invalidates open screens.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  bodyWeightRepository,
  exerciseRepository,
  measurementRepository,
  personalRecordRepository,
  sessionRepository,
  settingsRepository,
} from '@/data/repositories';
import { STORAGE_KEYS, readJSON } from '@/data/storage';
import {
  BACKUP_FORMAT,
  BACKUP_VERSION,
  buildBackupPayload,
  buildSessionsCsv,
  countStoredMeasurements,
  parseBackup,
  restoreBackup,
  sanitizeMeasurements,
  sanitizeSettings,
  serializeBackup,
  type BackupPayload,
} from '@/features/backup/backup';
import { getDataVersion } from '@/features/internal/dataVersion';
import {
  getActiveWorkoutStoreForTests,
  resetActiveWorkoutForTests,
} from '@/features/workout/activeWorkoutStore';
import {
  DEFAULT_SETTINGS,
  type BodyMeasurementEntry,
  type BodyWeightEntry,
  type Exercise,
  type PersonalRecord,
  type WorkoutSession,
} from '@/domain/types';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

function makeExercise(overrides: Partial<Exercise> = {}): Exercise {
  return {
    id: 'ex-bench',
    name: 'Bench Press',
    muscleGroup: 'chest',
    equipment: 'barbell',
    isCustom: false,
    createdAt: '2026-01-01T10:00:00.000Z',
    ...overrides,
  };
}

function makeSession(overrides: Partial<WorkoutSession> = {}): WorkoutSession {
  return {
    id: 'session-1',
    date: '2026-12-01',
    startedAt: '2026-12-01T18:00:00.000Z',
    finishedAt: '2026-12-01T19:00:00.000Z',
    durationSeconds: 3600,
    title: 'Push',
    sets: [
      {
        id: 'set-1',
        exerciseId: 'ex-bench',
        setNumber: 1,
        reps: 8,
        weightKg: 80,
        isWarmup: false,
        isDone: true,
      },
      {
        id: 'set-2',
        exerciseId: 'ex-bench',
        setNumber: 2,
        reps: 10,
        weightKg: 40,
        isWarmup: true,
        isDone: true,
      },
    ],
    ...overrides,
  };
}

function makeBodyWeight(overrides: Partial<BodyWeightEntry> = {}): BodyWeightEntry {
  return { id: 'bw-1', date: '2026-12-01', weightKg: 82.5, ...overrides };
}

function makeMeasurement(overrides: Partial<BodyMeasurementEntry> = {}): BodyMeasurementEntry {
  return {
    id: 'bm-1',
    date: '2026-12-01',
    readings: [
      { site: 'waist', cm: 84 },
      { site: 'upperArm', leftCm: 38, rightCm: 38.5 },
    ],
    ...overrides,
  };
}

function makeRecord(overrides: Partial<PersonalRecord> = {}): PersonalRecord {
  return {
    id: 'pr-1',
    exerciseId: 'ex-bench',
    type: 'maxWeight',
    value: 100,
    achievedAt: '2026-12-01T18:30:00.000Z',
    sessionId: 'session-1',
    ...overrides,
  };
}

function makePayload(overrides: Partial<BackupPayload['data']> = {}): BackupPayload {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: '2026-12-02T09:00:00.000Z',
    appVersion: '1.2.0',
    data: {
      exercises: [makeExercise()],
      sessions: [makeSession()],
      bodyWeights: [makeBodyWeight()],
      measurements: [makeMeasurement()],
      personalRecords: [makeRecord()],
      settings: {
        ...DEFAULT_SETTINGS,
        weightUnit: 'lbs',
        heightCm: 182,
        referenceSex: 'female',
        lengthUnit: 'in',
      },
      ...overrides,
    },
  };
}

beforeEach(async () => {
  resetActiveWorkoutForTests();
  await AsyncStorage.clear();
  settingsRepository.clearSubscribers();
  await settingsRepository.clear();
  jest.restoreAllMocks();
});

describe('buildBackupPayload', () => {
  it('reads every repository and stamps the format, version and app version', async () => {
    await exerciseRepository.create({
      name: 'Row',
      muscleGroup: 'back',
      equipment: 'barbell',
      isCustom: false,
    });
    await sessionRepository.save(makeSession());
    await bodyWeightRepository.upsertForDate('2026-12-01', 82.5);
    await measurementRepository.upsertForDate(
      '2026-12-01',
      [
        { site: 'waist', cm: 84 },
        { site: 'upperArm', leftCm: 38, rightCm: 38.5 },
      ],
      'Fasted.',
    );
    await personalRecordRepository.replaceForExercise('ex-bench', [makeRecord()]);
    await settingsRepository.update({ weightUnit: 'lbs' });

    const payload = await buildBackupPayload('1.2.0');

    expect(payload.format).toBe(BACKUP_FORMAT);
    expect(payload.version).toBe(BACKUP_VERSION);
    expect(payload.appVersion).toBe('1.2.0');
    expect(Number.isFinite(Date.parse(payload.exportedAt))).toBe(true);
    expect(payload.data.exercises).toHaveLength(1);
    expect(payload.data.sessions).toEqual([makeSession()]);
    expect(payload.data.bodyWeights).toHaveLength(1);
    expect(payload.data.measurements).toHaveLength(1);
    expect(payload.data.measurements[0]).toMatchObject({
      date: '2026-12-01',
      readings: [
        { site: 'waist', cm: 84 },
        { site: 'upperArm', leftCm: 38, rightCm: 38.5 },
      ],
      note: 'Fasted.',
    });
    expect(payload.data.personalRecords).toEqual([makeRecord()]);
    expect(payload.data.settings.weightUnit).toBe('lbs');
  });

  it('emits a version 2 envelope that carries the measurements', async () => {
    await measurementRepository.upsertForDate('2026-12-01', [{ site: 'waist', cm: 84 }]);

    const payload = await buildBackupPayload();
    const serialized = serializeBackup(payload);

    expect(BACKUP_VERSION).toBe(2);
    expect(serialized).toContain('"measurements"');
    expect(parseBackup(serialized).payload.data.measurements).toHaveLength(1);
  });
});

describe('parseBackup', () => {
  it('round-trips a serialized payload without loss', () => {
    const payload = makePayload();
    const parsed = parseBackup(serializeBackup(payload));

    expect(parsed.payload.data).toEqual(payload.data);
    expect(parsed.counts).toEqual({
      exercises: 1,
      sessions: 1,
      bodyWeights: 1,
      measurements: 1,
      personalRecords: 1,
      skipped: 0,
    });
  });

  it('rejects text that is not JSON', () => {
    expect(() => parseBackup('not json')).toThrow('not valid JSON');
  });

  it('rejects JSON that is not an IronLog backup', () => {
    expect(() => parseBackup(JSON.stringify({ hello: 'world' }))).toThrow(
      'not an IronLog backup',
    );
  });

  it('rejects a backup from a newer schema version', () => {
    expect(() =>
      parseBackup(JSON.stringify({ ...makePayload(), version: BACKUP_VERSION + 1 })),
    ).toThrow('newer version');
  });

  it('skips unreadable rows and counts them', () => {
    const raw = {
      ...makePayload(),
      data: {
        ...makePayload().data,
        sessions: [
          makeSession({ id: 'good' }),
          { id: 'bad', date: '2026-12-01' },
          { title: 'no id' },
        ],
        exercises: [makeExercise(), { id: 'bad', name: 'No group' }],
      },
    };

    const parsed = parseBackup(JSON.stringify(raw));

    expect(parsed.counts.sessions).toBe(1);
    expect(parsed.counts.exercises).toBe(1);
    expect(parsed.counts.skipped).toBe(3);
  });

  it('drops unreadable sets but keeps the session', () => {
    const raw = {
      ...makePayload(),
      data: {
        ...makePayload().data,
        sessions: [
          makeSession({
            sets: [
              { id: 'bad', exerciseId: 'ex-bench', setNumber: 0, reps: 5, weightKg: 100 },
              {
                id: 'good',
                exerciseId: 'ex-bench',
                setNumber: 1,
                reps: 5,
                weightKg: 100,
                isDone: true,
              },
            ] as unknown as WorkoutSession['sets'],
          }),
        ],
      },
    };

    const parsed = parseBackup(JSON.stringify(raw));
    expect(parsed.payload.data.sessions[0].sets).toHaveLength(1);
    expect(parsed.payload.data.sessions[0].sets[0].id).toBe('good');
  });

  it('tolerates a missing exportedAt and unknown settings values', () => {
    const raw = {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      data: {
        ...makePayload().data,
        settings: { weightUnit: 'stone', themeMode: 'neon', defaultRestSeconds: '90' },
      },
    };

    const parsed = parseBackup(JSON.stringify(raw));

    expect(parsed.payload.exportedAt).toBe('');
    expect(parsed.payload.data.settings).toEqual(DEFAULT_SETTINGS);
  });
});

describe('sanitizeSettings', () => {
  it('keeps valid values', () => {
    expect(
      sanitizeSettings({
        weightUnit: 'lbs',
        themeMode: 'light',
        defaultRestSeconds: 180,
        heightCm: 180,
        bodyFatPercent: 15,
        bodyGender: 'female',
        muscleColorMode: 'recency',
        onboardingCompleted: true,
        healthKitEnabled: true,
      }),
    ).toEqual({
      weightUnit: 'lbs',
      themeMode: 'light',
      healthKitEnabled: true,
      onboardingCompleted: true,
      defaultRestSeconds: 180,
      bodyGender: 'female',
      muscleColorMode: 'recency',
      heightCm: 180,
      bodyFatPercent: 15,
    });
  });

  it('falls back to defaults for a non-object', () => {
    expect(sanitizeSettings(undefined)).toEqual(DEFAULT_SETTINGS);
  });
});

describe('buildSessionsCsv', () => {
  it('escapes commas, quotes and newlines and zeroes warmup volume', () => {
    const csv = buildSessionsCsv(
      [
        makeSession({
          notes: 'felt strong\nnext time +2.5kg',
          sets: [
            {
              id: 'set-1',
              exerciseId: 'ex-bench',
              setNumber: 1,
              reps: 8,
              weightKg: 80,
              isWarmup: false,
              isDone: true,
            },
            {
              id: 'set-2',
              exerciseId: 'ex-bench',
              setNumber: 2,
              reps: 8,
              weightKg: 80,
              isWarmup: true,
              isDone: true,
            },
          ],
        }),
      ],
      [makeExercise({ name: 'Incline, Bench "Pro"' })],
    );

    expect(csv.startsWith('\uFEFFsessionId,date')).toBe(true);
    expect(csv).toContain('"Incline, Bench ""Pro"""');
    expect(csv).toContain('"felt strong\nnext time +2.5kg"');
    // One work set of 8 x 80 -> 640 kg; the warmup contributes 0.
    expect(csv).toContain(',640,');
    expect(csv.split('\r\n')[0]).toContain('weightLbs');
  });

  it('emits only the header when there are no sessions', () => {
    const csv = buildSessionsCsv([], []);
    // Header plus the trailing newline.
    expect(csv.trim().split('\r\n')).toHaveLength(1);
  });
});

describe('restoreBackup', () => {
  it('replaces every stored collection and the settings', async () => {
    // Pre-existing state that must disappear.
    await exerciseRepository.create({
      name: 'Old Exercise',
      muscleGroup: 'legs',
      equipment: 'machine',
      isCustom: true,
    });
    await bodyWeightRepository.upsertForDate('2026-11-01', 99);

    const payload = makePayload();
    const counts = await restoreBackup(payload);

    expect(counts).toEqual({
      exercises: 1,
      sessions: 1,
      bodyWeights: 1,
      measurements: 1,
      personalRecords: 1,
      skipped: 0,
    });

    expect((await exerciseRepository.list()).map((exercise) => exercise.name)).toEqual([
      'Bench Press',
    ]);
    expect(await sessionRepository.list()).toEqual(payload.data.sessions);
    expect(await bodyWeightRepository.list()).toEqual(payload.data.bodyWeights);
    expect(await measurementRepository.list()).toEqual(payload.data.measurements);
    expect(await personalRecordRepository.list()).toEqual(payload.data.personalRecords);
    expect(await settingsRepository.get()).toEqual(payload.data.settings);
  });

  it('writes the measurements key and the muscle-balance settings', async () => {
    // Pre-existing data that the replace must remove.
    await measurementRepository.upsertForDate('2026-11-01', [{ site: 'waist', cm: 90 }]);

    await restoreBackup(makePayload());

    expect(await readJSON(STORAGE_KEYS.measurements, [])).toEqual([makeMeasurement()]);
    expect(await measurementRepository.list()).toEqual([makeMeasurement()]);
    // The version 2 settings keys survive the replace too.
    const settings = await settingsRepository.get();
    expect(settings.referenceSex).toBe('female');
    expect(settings.lengthUnit).toBe('in');
  });

  it('marks the library as seeded so a restore never re-seeds it', async () => {
    await restoreBackup(makePayload());
    expect(await readJSON(STORAGE_KEYS.meta, {})).toEqual({ seeded: true });
  });

  it('discards an in-progress workout and bumps the data version', async () => {
    const actions = getActiveWorkoutStoreForTests();
    actions.start({ title: 'Interrupted' });
    actions.addExercise('ex-bench');
    expect(getActiveWorkoutStoreForTests().workout).not.toBeNull();

    const before = getDataVersion();
    await restoreBackup(makePayload());

    expect(getActiveWorkoutStoreForTests().workout).toBeNull();
    expect(getDataVersion()).toBeGreaterThan(before);
  });

  it('keeps working when the backup contains no exercises at all', async () => {
    await restoreBackup(makePayload({ exercises: [] }));
    expect(await exerciseRepository.list()).toEqual([]);
    expect(await readJSON(STORAGE_KEYS.meta, {})).toEqual({ seeded: true });
  });
});

// ---------------------------------------------------------------------------
// Measurements (backup version 2)
// ---------------------------------------------------------------------------

/**
 * A version 1 document: every collection the first release wrote, and no
 * `measurements` key at all.
 */
function legacyVersion1Document(): Record<string, unknown> {
  return {
    format: BACKUP_FORMAT,
    version: 1,
    exportedAt: '2026-12-02T09:00:00.000Z',
    appVersion: '1.2.0',
    data: {
      exercises: [makeExercise()],
      sessions: [makeSession()],
      bodyWeights: [makeBodyWeight()],
      personalRecords: [makeRecord()],
      settings: { ...DEFAULT_SETTINGS, weightUnit: 'lbs' },
    },
  };
}

describe('measurement backup compatibility', () => {
  it('declares version 2', () => {
    expect(BACKUP_VERSION).toBe(2);
  });

  it('parses a version 1 file with an empty measurements list', () => {
    const parsed = parseBackup(JSON.stringify(legacyVersion1Document()));

    expect(parsed.payload.version).toBe(1);
    // Forward compatibility: a file written before measurements existed must
    // still restore, just without them.
    expect(parsed.payload.data.measurements).toEqual([]);
    expect(parsed.counts.measurements).toBe(0);
    expect(parsed.counts.skipped).toBe(0);

    // …and every legacy collection still came through.
    expect(parsed.payload.data.exercises).toHaveLength(1);
    expect(parsed.payload.data.sessions).toHaveLength(1);
    expect(parsed.payload.data.bodyWeights).toHaveLength(1);
    expect(parsed.payload.data.personalRecords).toHaveLength(1);
  });

  it('restores a version 1 file by clearing the stored measurements', async () => {
    await measurementRepository.upsertForDate('2026-11-01', [{ site: 'waist', cm: 90 }]);

    const parsed = parseBackup(JSON.stringify(legacyVersion1Document()));
    const counts = await restoreBackup(parsed.payload);

    expect(counts.measurements).toBe(0);
    expect(await measurementRepository.list()).toEqual([]);
  });

  it('rejects a version 3 file', () => {
    expect(() => parseBackup(JSON.stringify({ ...makePayload(), version: 3 }))).toThrow(
      'newer version',
    );
    expect(() =>
      parseBackup(JSON.stringify({ ...makePayload(), version: BACKUP_VERSION + 1 })),
    ).toThrow('newer version');
  });

  it('round-trips measurements and the muscle-balance settings through version 2', () => {
    const payload = makePayload();
    const parsed = parseBackup(serializeBackup(payload));

    expect(parsed.payload.version).toBe(2);
    expect(parsed.payload.data.measurements).toEqual([makeMeasurement()]);
    expect(parsed.counts.measurements).toBe(1);
    expect(parsed.payload.data.settings.referenceSex).toBe('female');
    expect(parsed.payload.data.settings.lengthUnit).toBe('in');
  });

  it('skips unreadable measurement entries and counts them', () => {
    const raw = {
      ...makePayload(),
      data: {
        ...makePayload().data,
        measurements: [
          makeMeasurement({ id: 'good' }),
          { id: 'unknown-site', date: '2026-12-02', readings: [{ site: 'tail', cm: 40 }] },
          { id: 'no-readings', date: '2026-12-03', readings: [] },
          { id: 'no-date', readings: [{ site: 'waist', cm: 84 }] },
          makeMeasurement({
            id: 'partly-bad',
            date: '2026-12-04',
            readings: [
              { site: 'waist', cm: 400 },
              { site: 'neck', cm: 40 },
            ],
          }),
        ],
      },
    };

    const parsed = parseBackup(JSON.stringify(raw));

    expect(parsed.counts.measurements).toBe(2);
    expect(parsed.counts.skipped).toBe(3);
    expect(parsed.payload.data.measurements.map((entry) => entry.id)).toEqual([
      'good',
      'partly-bad',
    ]);
    // The invalid waist reading never survives; the valid neck one does.
    expect(parsed.payload.data.measurements[1].readings).toEqual([{ site: 'neck', cm: 40 }]);
  });

  it('dedupes measurements by day, last one in the file wins', () => {
    const parsed = parseBackup(
      JSON.stringify({
        ...makePayload(),
        data: {
          ...makePayload().data,
          measurements: [
            makeMeasurement({ id: 'older', date: '2026-12-01', readings: [{ site: 'waist', cm: 85 }] }),
            makeMeasurement({ id: 'newer', date: '2026-12-01', readings: [{ site: 'waist', cm: 83 }] }),
            makeMeasurement({ id: 'other-day', date: '2026-11-30', readings: [{ site: 'waist', cm: 86 }] }),
          ],
        },
      }),
    );

    expect(parsed.payload.data.measurements.map((entry) => entry.id)).toEqual([
      'other-day',
      'newer',
    ]);
    expect(parsed.payload.data.measurements[1].readings).toEqual([{ site: 'waist', cm: 83 }]);
  });
});

describe('sanitizeMeasurements', () => {
  it('returns an empty list for anything that is not an array', () => {
    expect(sanitizeMeasurements(undefined)).toEqual([]);
    expect(sanitizeMeasurements('nope')).toEqual([]);
    expect(sanitizeMeasurements({ id: 'm-1' })).toEqual([]);
  });

  it('keeps valid entries and orders them oldest first', () => {
    expect(
      sanitizeMeasurements([
        makeMeasurement({ id: 'b', date: '2026-12-02' }),
        makeMeasurement({ id: 'a', date: '2026-12-01' }),
        'not an entry',
      ]).map((entry) => entry.id),
    ).toEqual(['a', 'b']);
  });
});

describe('countStoredMeasurements', () => {
  it('counts the stored entries', async () => {
    await expect(countStoredMeasurements()).resolves.toBe(0);

    await measurementRepository.upsertForDate('2026-12-01', [{ site: 'waist', cm: 84 }]);
    await measurementRepository.upsertForDate('2026-12-02', [{ site: 'waist', cm: 83.5 }]);

    await expect(countStoredMeasurements()).resolves.toBe(2);
  });
});
