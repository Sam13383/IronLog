/**
 * Thin, typed AsyncStorage JSON layer.
 *
 * Every repository goes through this module so persistence behaviour (error
 * handling, write ordering) lives in exactly one place. Reads never throw,
 * writes are serialized through a module level promise chain so concurrent
 * writes to the same key cannot interleave.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

/** Canonical storage keys. The version segment allows future migrations. */
export const STORAGE_KEYS = {
  exercises: 'ironlog.v1.exercises',
  sessions: 'ironlog.v1.sessions',
  bodyWeights: 'ironlog.v1.bodyWeights',
  measurements: 'ironlog.v1.measurements',
  prs: 'ironlog.v1.prs',
  settings: 'ironlog.v1.settings',
  meta: 'ironlog.v1.meta',
  /**
   * The in-progress workout. Kept separate from finished sessions so clearing
   * the draft can never touch real training history.
   */
  activeWorkout: 'ironlog.v1.activeWorkout',
} as const;

/** A storage key, either one of {@link STORAGE_KEYS} or an ad-hoc string. */
export type StorageKey = (typeof STORAGE_KEYS)[keyof typeof STORAGE_KEYS];

/**
 * Module level write queue. Each write chains onto the previous one, so two
 * `writeJSON` calls issued back to back are applied in call order.
 */
let writeQueue: Promise<void> = Promise.resolve();

/** Enqueues `task` so that it runs after every previously enqueued task. */
function enqueue(task: () => Promise<void>): Promise<void> {
  const next = writeQueue.then(task, task);
  // Keep the chain alive even if a task rejects; callers get the real result.
  writeQueue = next.catch(() => undefined);
  return next;
}

/**
 * Reads and parses a JSON value.
 *
 * Returns `fallback` when the key is missing, the payload is not valid JSON,
 * or the storage layer itself fails. Never throws.
 */
export async function readJSON<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (raw === null || raw === undefined || raw === '') return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/**
 * Serializes `value` to JSON and writes it. Rejects only when the underlying
 * storage write fails, so callers can surface a real persistence error.
 */
export function writeJSON<T>(key: string, value: T): Promise<void> {
  return enqueue(async () => {
    const serialized = JSON.stringify(value);
    if (serialized === undefined) {
      throw new Error(`Unable to serialize value for storage key "${key}"`);
    }
    await AsyncStorage.setItem(key, serialized);
  });
}

/** Removes a single key. Resolves even when the key does not exist. */
export function removeKey(key: string): Promise<void> {
  return enqueue(async () => {
    await AsyncStorage.removeItem(key);
  });
}

/**
 * Reads every known key into a plain object, skipping missing entries.
 *
 * Debug helper with no caller in the shipped app; the backup feature reads
 * through the repositories (`backupRepository.readAll`). It is still keyed off
 * `STORAGE_KEYS`, so it picks up the active workout draft automatically.
 */
export async function readAllSnapshot(): Promise<Record<string, unknown>> {
  const snapshot: Record<string, unknown> = {};
  const keys = Object.values(STORAGE_KEYS);
  await Promise.all(
    keys.map(async (key) => {
      const value = await readJSON<unknown>(key, undefined);
      if (value !== undefined) snapshot[key] = value;
    }),
  );
  return snapshot;
}

/** Waits until every queued write has settled. Intended for tests. */
export async function flushWrites(): Promise<void> {
  await writeQueue;
}

/** Removes every key this app owns. Settings are reset to defaults. */
export async function clearAll(): Promise<void> {
  await Promise.all(Object.values(STORAGE_KEYS).map((key) => removeKey(key)));
}
