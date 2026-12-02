/**
 * Backup, restore and CSV export of training data.
 *
 * The app is offline-only: AsyncStorage is the single copy of every session,
 * weigh-in and record. Until now there was no way to get that data out, so a
 * lost or replaced phone meant a lost training history. This module builds a
 * self-describing JSON document, validates one on the way back in, and renders
 * the sessions as CSV for spreadsheet users.
 *
 * Design:
 * - The backup envelope carries a `format` tag and a `version`, so a random
 *   JSON file is rejected with a readable message instead of half-restoring.
 * - Every entity is sanitized on import. Unreadable rows are skipped and
 *   counted, rather than failing the whole restore or writing invalid data.
 * - Restoring is a replace, not a merge: it writes each storage key once and
 *   bumps the data version so every open screen reloads.
 * - File I/O lives behind small helpers with a clipboard fallback, because the
 *   browser preview has no filesystem and `expo-sharing` has no share target on
 *   a simulator.
 */

import * as Clipboard from 'expo-clipboard';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import {
  backupRepository,
  measurementRepository,
  sanitizeMeasurementEntry,
  settingsRepository,
} from '@/data/repositories';
import {
  DEFAULT_SETTINGS,
  EQUIPMENT,
  MUSCLE_GROUPS,
  PR_TYPES,
  type AppSettings,
  type BodyMeasurementEntry,
  type BodyWeightEntry,
  type Exercise,
  type ExerciseSet,
  type PersonalRecord,
  type PRType,
  type WorkoutSession,
} from '@/domain/types';
import { bumpDataVersion } from '@/features/internal/dataVersion';
import { discardActiveWorkout } from '@/features/workout/activeWorkoutStore';
import { kgToLbs } from '@/lib/units';

/** Marker that identifies a file as an IronLog backup. */
export const BACKUP_FORMAT = 'ironlog-backup';

/**
 * Schema version of the backup envelope. Bump when the shape changes.
 *
 * - 1: exercises, sessions, body weights, personal records, settings.
 * - 2: adds `measurements` (tape-measure sessions). A version 1 file is still
 *   accepted and simply restores with no measurements.
 */
export const BACKUP_VERSION = 2;

/** The `data` section of a backup. */
export interface BackupData {
  exercises: Exercise[];
  sessions: WorkoutSession[];
  bodyWeights: BodyWeightEntry[];
  measurements: BodyMeasurementEntry[];
  personalRecords: PersonalRecord[];
  settings: AppSettings;
}

/** A complete backup document. */
export interface BackupPayload {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: string;
  appVersion?: string;
  data: BackupData;
}

/** Counts shown to the user before and after a restore. */
export interface BackupCounts {
  exercises: number;
  sessions: number;
  bodyWeights: number;
  measurements: number;
  personalRecords: number;
  /** Rows that were present in the file but could not be read. */
  skipped: number;
}

/** Result of parsing a backup file. */
export interface ParsedBackup {
  payload: BackupPayload;
  counts: BackupCounts;
}

/** Raised for a file that is not a usable IronLog backup. */
export class BackupError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message);
    this.name = 'BackupError';
    if (options && options.cause !== undefined) {
      this.cause = options.cause;
    }
  }
}

// ---------------------------------------------------------------------------
// Validation helpers
// ---------------------------------------------------------------------------

/** The allowed muscle groups and equipment values, for import validation. */
const MUSCLE_GROUP_VALUES = new Set(MUSCLE_GROUPS.map((entry) => entry.value));
const EQUIPMENT_VALUES = new Set(EQUIPMENT.map((entry) => entry.value));
const PR_TYPE_VALUES = new Set(PR_TYPES.map((entry) => entry.value));

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value : undefined;
}

function optionalString(value: unknown): string | undefined {
  return nonEmptyString(value);
}

function finiteNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function nonNegativeNumber(value: unknown): number | undefined {
  const parsed = finiteNumber(value);
  return parsed === undefined || parsed < 0 ? undefined : parsed;
}

function nonNegativeInt(value: unknown): number | undefined {
  const parsed = nonNegativeNumber(value);
  return parsed === undefined ? undefined : Math.round(parsed);
}

function sanitizeRpe(value: unknown): number | undefined {
  const parsed = finiteNumber(value);
  return parsed === undefined ? undefined : Math.min(10, Math.max(1, Math.round(parsed)));
}

/** Reads a list, returning `[]` for anything that is not an array. */
function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function isMuscleGroup(value: unknown): value is Exercise['muscleGroup'] {
  return typeof value === 'string' && MUSCLE_GROUP_VALUES.has(value as Exercise['muscleGroup']);
}

function isEquipment(value: unknown): value is Exercise['equipment'] {
  return typeof value === 'string' && EQUIPMENT_VALUES.has(value as Exercise['equipment']);
}

function isPrType(value: unknown): value is PRType {
  return typeof value === 'string' && PR_TYPE_VALUES.has(value as PRType);
}

function sanitizeExercise(value: unknown): Exercise | undefined {
  if (!isRecord(value)) return undefined;

  const id = nonEmptyString(value.id);
  const name = nonEmptyString(value.name);
  const createdAt = nonEmptyString(value.createdAt);
  if (id === undefined || name === undefined || createdAt === undefined) return undefined;
  if (!isMuscleGroup(value.muscleGroup) || !isEquipment(value.equipment)) return undefined;

  const notes = optionalString(value.notes);
  return {
    id,
    name,
    muscleGroup: value.muscleGroup,
    equipment: value.equipment,
    isCustom: value.isCustom === true,
    createdAt,
    ...(notes === undefined ? {} : { notes }),
  };
}

function sanitizeSet(value: unknown): ExerciseSet | undefined {
  if (!isRecord(value)) return undefined;

  const id = nonEmptyString(value.id);
  const exerciseId = nonEmptyString(value.exerciseId);
  const setNumber = nonNegativeInt(value.setNumber);
  const reps = nonNegativeInt(value.reps);
  const weightKg = finiteNumber(value.weightKg);
  if (
    id === undefined ||
    exerciseId === undefined ||
    setNumber === undefined ||
    setNumber < 1 ||
    reps === undefined ||
    weightKg === undefined ||
    weightKg < 0
  ) {
    return undefined;
  }

  const rpe = sanitizeRpe(value.rpe);
  const restSeconds = nonNegativeInt(value.restSeconds);
  const completedAt = optionalString(value.completedAt);
  const notes = optionalString(value.notes);

  return {
    id,
    exerciseId,
    setNumber,
    reps,
    weightKg,
    isWarmup: value.isWarmup === true,
    isDone: value.isDone === true,
    ...(rpe === undefined ? {} : { rpe }),
    ...(restSeconds === undefined ? {} : { restSeconds }),
    ...(completedAt === undefined ? {} : { completedAt }),
    ...(notes === undefined ? {} : { notes }),
  };
}

function sanitizeSession(value: unknown): WorkoutSession | undefined {
  if (!isRecord(value)) return undefined;

  const id = nonEmptyString(value.id);
  const date = nonEmptyString(value.date);
  const startedAt = nonEmptyString(value.startedAt);
  const durationSeconds = nonNegativeInt(value.durationSeconds);
  if (id === undefined || date === undefined || startedAt === undefined) return undefined;
  if (durationSeconds === undefined) return undefined;

  const finishedAt = optionalString(value.finishedAt);
  const title = optionalString(value.title);
  const notes = optionalString(value.notes);
  const bodyWeightKg = finiteNumber(value.bodyWeightKg);

  return {
    id,
    date,
    startedAt,
    durationSeconds,
    sets: asArray(value.sets)
      .map((set) => sanitizeSet(set))
      .filter((set): set is ExerciseSet => set !== undefined),
    ...(finishedAt === undefined ? {} : { finishedAt }),
    ...(title === undefined ? {} : { title }),
    ...(notes === undefined ? {} : { notes }),
    ...(bodyWeightKg === undefined || bodyWeightKg <= 0 ? {} : { bodyWeightKg }),
  };
}

function sanitizeBodyWeight(value: unknown): BodyWeightEntry | undefined {
  if (!isRecord(value)) return undefined;

  const id = nonEmptyString(value.id);
  const date = nonEmptyString(value.date);
  const weightKg = finiteNumber(value.weightKg);
  if (id === undefined || date === undefined || weightKg === undefined || weightKg <= 0) {
    return undefined;
  }

  const note = optionalString(value.note);
  return { id, date, weightKg, ...(note === undefined ? {} : { note }) };
}

/**
 * Sanitizes a list of tape-measure entries.
 *
 * Every entry is validated by the repository's own sanitizer, so a restore can
 * never write readings the repository would reject on the next read. Entries
 * are deduplicated by day — the last one in file order wins — because the
 * repository keeps at most one entry per calendar day.
 */
export function sanitizeMeasurements(value: unknown): BodyMeasurementEntry[] {
  const byDay = new Map<string, BodyMeasurementEntry>();
  for (const raw of asArray(value)) {
    const entry = sanitizeMeasurementEntry(raw);
    if (entry !== undefined) byDay.set(entry.date, entry);
  }
  return [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Number of tape-measure sessions currently stored on this device.
 *
 * Used by the restore dialog: a file that carries fewer measurements than are
 * stored will remove the difference, and the user has to see that before
 * confirming a replace.
 */
export async function countStoredMeasurements(): Promise<number> {
  const entries = await measurementRepository.list();
  return entries.length;
}

function sanitizePersonalRecord(value: unknown): PersonalRecord | undefined {
  if (!isRecord(value)) return undefined;

  const id = nonEmptyString(value.id);
  const exerciseId = nonEmptyString(value.exerciseId);
  const achievedAt = nonEmptyString(value.achievedAt);
  const recordValue = finiteNumber(value.value);
  if (id === undefined || exerciseId === undefined || achievedAt === undefined) return undefined;
  if (recordValue === undefined || !isPrType(value.type)) return undefined;

  const sourceSetId = optionalString(value.sourceSetId);
  const sessionId = optionalString(value.sessionId);

  return {
    id,
    exerciseId,
    type: value.type,
    value: recordValue,
    achievedAt,
    ...(sourceSetId === undefined ? {} : { sourceSetId }),
    ...(sessionId === undefined ? {} : { sessionId }),
  };
}

/**
 * Sanitizes the settings object.
 *
 * Every field is validated individually and falls back to its default, which is
 * the same contract as `settingsRepository.withDefaults`; a backup written by a
 * newer build with extra keys simply loses those keys here.
 */
export function sanitizeSettings(value: unknown): AppSettings {
  const source = isRecord(value) ? value : {};

  const weightUnit = source.weightUnit === 'lbs' ? 'lbs' : DEFAULT_SETTINGS.weightUnit;
  const themeMode =
    source.themeMode === 'light' || source.themeMode === 'system' || source.themeMode === 'dark'
      ? source.themeMode
      : DEFAULT_SETTINGS.themeMode;
  const bodyGender = source.bodyGender === 'female' ? 'female' : DEFAULT_SETTINGS.bodyGender;
  const muscleColorMode =
    source.muscleColorMode === 'recency'
      ? 'recency'
      : DEFAULT_SETTINGS.muscleColorMode;
  const restSeconds = nonNegativeInt(source.defaultRestSeconds);
  const heightCm = finiteNumber(source.heightCm);
  const bodyFatPercent = finiteNumber(source.bodyFatPercent);
  const referenceSex =
    source.referenceSex === 'male' || source.referenceSex === 'female'
      ? source.referenceSex
      : undefined;
  const lengthUnit =
    source.lengthUnit === 'cm' || source.lengthUnit === 'in' ? source.lengthUnit : undefined;

  return {
    weightUnit,
    themeMode,
    healthKitEnabled:
      typeof source.healthKitEnabled === 'boolean'
        ? source.healthKitEnabled
        : DEFAULT_SETTINGS.healthKitEnabled,
    onboardingCompleted:
      typeof source.onboardingCompleted === 'boolean'
        ? source.onboardingCompleted
        : DEFAULT_SETTINGS.onboardingCompleted,
    defaultRestSeconds:
      restSeconds === undefined ? DEFAULT_SETTINGS.defaultRestSeconds : restSeconds,
    bodyGender,
    muscleColorMode,
    ...(heightCm === undefined ? {} : { heightCm }),
    ...(bodyFatPercent === undefined ? {} : { bodyFatPercent }),
    ...(referenceSex === undefined ? {} : { referenceSex }),
    ...(lengthUnit === undefined ? {} : { lengthUnit }),
  };
}

// ---------------------------------------------------------------------------
// Build / parse
// ---------------------------------------------------------------------------

/** Reads every user-owned repository into one payload. */
export async function buildBackupPayload(appVersion?: string): Promise<BackupPayload> {
  const [collections, settings] = await Promise.all([
    backupRepository.readAll(),
    settingsRepository.get(),
  ]);

  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    ...(appVersion === undefined ? {} : { appVersion }),
    data: { ...collections, settings },
  };
}

/** Renders a payload as the JSON document that is written to disk. */
export function serializeBackup(payload: BackupPayload): string {
  return JSON.stringify(payload, null, 2);
}

/**
 * Parses and validates a backup document.
 *
 * Throws {@link BackupError} with a user-facing message when the file is not an
 * IronLog backup at all or uses a newer schema. Invalid rows inside an otherwise
 * valid file are dropped and counted in {@link BackupCounts.skipped}.
 */
export function parseBackup(text: string): ParsedBackup {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new BackupError('This file is not valid JSON.');
  }

  if (!isRecord(parsed)) {
    throw new BackupError('This file is not an IronLog backup.');
  }
  if (parsed.format !== BACKUP_FORMAT) {
    throw new BackupError('This file is not an IronLog backup.');
  }

  const version = finiteNumber(parsed.version);
  if (version === undefined || version < 1) {
    throw new BackupError('This backup has no usable version.');
  }
  if (version > BACKUP_VERSION) {
    throw new BackupError(
      'This backup was written by a newer version of IronLog and cannot be restored.',
    );
  }

  if (!isRecord(parsed.data)) {
    throw new BackupError('This backup contains no data.');
  }

  const data = parsed.data;
  const rawExercises = asArray(data.exercises);
  const rawSessions = asArray(data.sessions);
  const rawBodyWeights = asArray(data.bodyWeights);
  // Absent in a version 1 file: `asArray` yields `[]`, which is exactly the
  // forward-compatible reading — an older backup restores with no measurements.
  const rawMeasurements = asArray(data.measurements);
  const rawRecords = asArray(data.personalRecords);

  const exercises = rawExercises
    .map((exercise) => sanitizeExercise(exercise))
    .filter((exercise): exercise is Exercise => exercise !== undefined);
  const sessions = rawSessions
    .map((session) => sanitizeSession(session))
    .filter((session): session is WorkoutSession => session !== undefined);
  const bodyWeights = rawBodyWeights
    .map((entry) => sanitizeBodyWeight(entry))
    .filter((entry): entry is BodyWeightEntry => entry !== undefined);
  const personalRecords = rawRecords
    .map((record) => sanitizePersonalRecord(record))
    .filter((record): record is PersonalRecord => record !== undefined);
  const measurements = sanitizeMeasurements(rawMeasurements);

  const skipped =
    rawExercises.length -
    exercises.length +
    (rawSessions.length - sessions.length) +
    (rawBodyWeights.length - bodyWeights.length) +
    (rawMeasurements.length - measurements.length) +
    (rawRecords.length - personalRecords.length);

  return {
    payload: {
      format: BACKUP_FORMAT,
      version,
      exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : '',
      ...(typeof parsed.appVersion === 'string' ? { appVersion: parsed.appVersion } : {}),
      data: {
        exercises,
        sessions,
        bodyWeights,
        measurements,
        personalRecords,
        settings: sanitizeSettings(data.settings),
      },
    },
    counts: {
      exercises: exercises.length,
      sessions: sessions.length,
      bodyWeights: bodyWeights.length,
      measurements: measurements.length,
      personalRecords: personalRecords.length,
      skipped,
    },
  };
}

/**
 * Replaces every user-owned storage key with the backup's contents.
 *
 * The in-progress draft is discarded: it refers to exercise ids that may not
 * exist in the restored library, and the restore dialog says so. The data
 * version is bumped last, so hooks reload only after every write has landed.
 */
export async function restoreBackup(payload: BackupPayload): Promise<BackupCounts> {
  const { data } = payload;

  await backupRepository.replaceAll({
    exercises: data.exercises,
    sessions: data.sessions,
    bodyWeights: data.bodyWeights,
    measurements: data.measurements,
    personalRecords: data.personalRecords,
  });
  await settingsRepository.update(data.settings);

  discardActiveWorkout();
  bumpDataVersion();

  return {
    exercises: data.exercises.length,
    sessions: data.sessions.length,
    bodyWeights: data.bodyWeights.length,
    measurements: data.measurements.length,
    personalRecords: data.personalRecords.length,
    skipped: 0,
  };
}

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

/** Escapes one CSV cell: quotes, commas and newlines are wrapped in quotes. */
function csvCell(value: string | number | boolean | undefined): string {
  if (value === undefined) return '';
  const text =
    typeof value === 'number' ? String(value) : typeof value === 'boolean' ? (value ? '1' : '0') : value;
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

const CSV_HEADER = [
  'sessionId',
  'date',
  'startedAt',
  'finishedAt',
  'durationSeconds',
  'sessionTitle',
  'sessionNotes',
  'exerciseId',
  'exerciseName',
  'muscleGroup',
  'equipment',
  'setNumber',
  'reps',
  'weightKg',
  'weightLbs',
  'rpe',
  'isWarmup',
  'isDone',
  'setVolumeKg',
  'setNotes',
] as const;

/**
 * Renders every set of every session as one CSV row.
 *
 * A leading UTF-8 BOM is included because Excel on Windows otherwise reads
 * `ü`/`ä` in exercise names as mojibake. Session metadata is repeated per row so
 * each line stands alone when the file is filtered or pivoted.
 */
export function buildSessionsCsv(
  sessions: WorkoutSession[],
  exercises: Exercise[],
): string {
  const byId = new Map(exercises.map((exercise) => [exercise.id, exercise]));
  const lines: string[] = [CSV_HEADER.join(',')];

  for (const session of sessions) {
    for (const set of session.sets) {
      const exercise = byId.get(set.exerciseId);
      const volume = set.isDone && !set.isWarmup ? set.reps * set.weightKg : 0;
      lines.push(
        [
          csvCell(session.id),
          csvCell(session.date),
          csvCell(session.startedAt),
          csvCell(session.finishedAt),
          csvCell(session.durationSeconds),
          csvCell(session.title),
          csvCell(session.notes),
          csvCell(set.exerciseId),
          csvCell(exercise?.name),
          csvCell(exercise?.muscleGroup),
          csvCell(exercise?.equipment),
          csvCell(set.setNumber),
          csvCell(set.reps),
          csvCell(set.weightKg),
          csvCell(Math.round(kgToLbs(set.weightKg) * 100) / 100),
          csvCell(set.rpe),
          csvCell(set.isWarmup),
          csvCell(set.isDone),
          csvCell(volume),
          csvCell(set.notes),
        ].join(','),
      );
    }
  }

  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

// ---------------------------------------------------------------------------
// Transport
// ---------------------------------------------------------------------------

/** True when this platform has a real filesystem (false in the web preview). */
function isFileIoAvailable(): boolean {
  return Platform.OS !== 'web';
}

/** Two-digit zero padding for file names. */
function two(value: number): string {
  return String(value).padStart(2, '0');
}

/** `2026-12-02-1830` style stamp, local time. */
function fileTimestamp(now: Date = new Date()): string {
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}-${two(
    now.getHours(),
  )}${two(now.getMinutes())}`;
}

/** Writes `content` into the cache directory and returns its `file://` URI. */
async function writeToCache(content: string, fileName: string): Promise<string> {
  if (!isFileIoAvailable()) {
    throw new BackupError('File export is not available in the browser preview.');
  }
  try {
    const file = new File(Paths.cache, fileName);
    if (file.exists) {
      file.delete();
    }
    file.create({ overwrite: true });
    await file.write(content);
    return file.uri;
  } catch (error: unknown) {
    throw new BackupError('Could not write the backup file.', { cause: error });
  }
}

/**
 * Shares a text file, falling back to the clipboard.
 *
 * Returns how the content reached the user so the screen can say "shared" or
 * "copied" instead of claiming a share sheet appeared.
 */
async function shareOrCopy(
  content: string,
  fileName: string,
  mimeType: string,
  uti: string,
  dialogTitle: string,
): Promise<'shared' | 'copied'> {
  if (!isFileIoAvailable()) {
    await Clipboard.setStringAsync(content);
    return 'copied';
  }

  const available = await Sharing.isAvailableAsync().catch(() => false);
  if (!available) {
    await Clipboard.setStringAsync(content);
    return 'copied';
  }

  const uri = await writeToCache(content, fileName);
  await Sharing.shareAsync(uri, { mimeType, UTI: uti, dialogTitle });
  return 'shared';
}

/** Shares the JSON backup as a file, or copies it to the clipboard. */
export async function shareBackupJson(payload: BackupPayload): Promise<'shared' | 'copied'> {
  return shareOrCopy(
    serializeBackup(payload),
    `ironlog-backup-${fileTimestamp()}.json`,
    'application/json',
    'public.json',
    'IronLog backup',
  );
}

/** Shares the sessions CSV as a file, or copies it to the clipboard. */
export async function shareSessionsCsv(csv: string): Promise<'shared' | 'copied'> {
  return shareOrCopy(
    csv,
    `ironlog-sessions-${fileTimestamp()}.csv`,
    'text/csv',
    'public.comma-separated-values-text',
    'IronLog sessions',
  );
}

/** Copies the JSON backup to the clipboard. */
export async function copyBackupJson(payload: BackupPayload): Promise<void> {
  await Clipboard.setStringAsync(serializeBackup(payload));
}

/**
 * Opens the system file picker and returns the selected file's text.
 *
 * Resolves `null` when the user cancels. The system picker is part of
 * `expo-file-system` in SDK 58, so no extra native module is required.
 */
export async function pickBackupFile(): Promise<string | null> {
  if (!isFileIoAvailable()) {
    throw new BackupError('Restoring from a file is not available in the browser preview.');
  }

  try {
    const result = await File.pickFileAsync({
      mimeTypes: ['application/json', 'text/plain'],
    });
    if (result.canceled) return null;
    return await result.result.text();
  } catch (error: unknown) {
    if (error instanceof BackupError) throw error;
    throw new BackupError('Could not read the selected file.', { cause: error });
  }
}
