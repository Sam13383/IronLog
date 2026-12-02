/**
 * Persistence for user settings.
 *
 * Settings are a single object merged over {@link DEFAULT_SETTINGS}, so a
 * partial stored payload or a newly added key never leaves the UI with an
 * undefined value. A module level cache lets `useSettings` read synchronously
 * after `primeCache()` has resolved.
 */

import { DEFAULT_SETTINGS, type AppSettings } from '@/domain/types';
import { readJSON, removeKey, STORAGE_KEYS, writeJSON } from '@/data/storage';

type SettingsListener = (settings: AppSettings) => void;

/** Synchronous mirror of the persisted settings, once primed. */
let cached: AppSettings | undefined;

/** Subscribers notified after every successful write. */
const listeners = new Set<SettingsListener>();

/**
 * Merges a partial payload over the defaults, dropping unknown keys.
 *
 * Every key is listed explicitly with `?? DEFAULT_SETTINGS.<key>`, so a stored
 * object written by an older build (which lacks any key added since) reads back
 * with that key's default instead of `undefined`. The exhaustive literal also
 * makes the compiler refuse a new `AppSettings` field that is not handled here,
 * which is what keeps the two in step.
 */
function withDefaults(patch: Partial<AppSettings> | undefined): AppSettings {
  return {
    weightUnit: patch?.weightUnit ?? DEFAULT_SETTINGS.weightUnit,
    themeMode: patch?.themeMode ?? DEFAULT_SETTINGS.themeMode,
    healthKitEnabled: patch?.healthKitEnabled ?? DEFAULT_SETTINGS.healthKitEnabled,
    onboardingCompleted: patch?.onboardingCompleted ?? DEFAULT_SETTINGS.onboardingCompleted,
    defaultRestSeconds: patch?.defaultRestSeconds ?? DEFAULT_SETTINGS.defaultRestSeconds,
    bodyGender: patch?.bodyGender ?? DEFAULT_SETTINGS.bodyGender,
    muscleColorMode: patch?.muscleColorMode ?? DEFAULT_SETTINGS.muscleColorMode,
    heightCm: patch?.heightCm ?? DEFAULT_SETTINGS.heightCm,
    bodyFatPercent: patch?.bodyFatPercent ?? DEFAULT_SETTINGS.bodyFatPercent,
    referenceSex: patch?.referenceSex ?? DEFAULT_SETTINGS.referenceSex,
    lengthUnit: patch?.lengthUnit ?? DEFAULT_SETTINGS.lengthUnit,
  };
}

/** Notifies every subscriber with the latest settings. */
function notify(settings: AppSettings): void {
  listeners.forEach((listener) => {
    listener(settings);
  });
}

export const settingsRepository = {
  /** Reads settings, filling any missing key from the defaults. */
  async get(): Promise<AppSettings> {
    const stored = await readJSON<Partial<AppSettings>>(STORAGE_KEYS.settings, {});
    const settings = withDefaults(stored);
    cached = settings;
    return settings;
  },

  /** Persists a partial update on top of the current settings. */
  async update(patch: Partial<AppSettings>): Promise<AppSettings> {
    const current = await settingsRepository.get();
    const next = withDefaults({ ...current, ...patch });
    await writeJSON(STORAGE_KEYS.settings, next);
    cached = next;
    notify(next);
    return next;
  },

  /** Restores and persists the defaults. */
  async reset(): Promise<AppSettings> {
    const defaults = withDefaults(undefined);
    await writeJSON(STORAGE_KEYS.settings, defaults);
    cached = defaults;
    notify(defaults);
    return defaults;
  },

  /** Removes the persisted settings entirely, so the next read uses defaults. */
  async clear(): Promise<void> {
    await removeKey(STORAGE_KEYS.settings);
    cached = undefined;
  },

  /** Last known settings, available synchronously after a load. */
  getCached(): AppSettings | undefined {
    return cached;
  },

  /**
   * Loads settings into the cache and returns them.
   * Safe to call from a root layout effect so screens can read synchronously.
   */
  async primeCache(): Promise<AppSettings> {
    return settingsRepository.get();
  },

  /** Subscribes to setting changes. Returns an unsubscribe function. */
  subscribe(listener: SettingsListener): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },

  /** Drops all subscribers. Intended for tests. */
  clearSubscribers(): void {
    listeners.clear();
  },
};
