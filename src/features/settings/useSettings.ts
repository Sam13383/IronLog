/**
 * Settings feature store.
 *
 * A tiny module-level store read through `useSyncExternalStore`. The snapshot
 * object identity only changes when a persisted value actually changes, which
 * is what keeps `useSyncExternalStore` from re-rendering in a loop.
 *
 * Theme wiring: `settings.themeMode` is the single source of truth for the
 * theme preference. The root layout reads it
 * (`useSettings().settings.themeMode`) and passes it to `ThemeProvider`, which
 * resolves 'system' against the device colour scheme. This module never talks
 * to the theme layer directly, so there is no import cycle.
 */

import { useEffect, useSyncExternalStore } from 'react';

import { DEFAULT_SETTINGS, type AppSettings } from '@/domain/types';
import { settingsRepository } from '@/data/repositories';
import type { ThemeMode } from '@/theme';
import type { WeightUnit } from '@/lib/units';

/** Shape returned by {@link useSettings}. */
export interface SettingsStore {
  /** Current settings; {@link DEFAULT_SETTINGS} until `initSettings` resolves. */
  settings: AppSettings;
  /** True once the persisted settings have been read at least once. */
  hydrated: boolean;
  setWeightUnit(u: WeightUnit): Promise<void>;
  setThemeMode(m: ThemeMode): Promise<void>;
  setHealthKitEnabled(v: boolean): Promise<void>;
  setDefaultRestSeconds(n: number): Promise<void>;
  /** Picks the silhouette the body map draws. */
  setBodyGender(g: 'male' | 'female'): Promise<void>;
  /** Picks whether the body map's colours answer volume or recency. */
  setMuscleColorMode(m: 'volume' | 'recency'): Promise<void>;
  /**
   * Stores the body height in centimetres. Values outside 100..250 cm, and
   * non-finite values, CLEAR the setting instead of storing nonsense.
   */
  setHeightCm(cm: number | undefined): Promise<void>;
  /**
   * Stores the body-fat percentage. Values outside 3..60 %, and non-finite
   * values, CLEAR the setting instead of storing nonsense.
   */
  setBodyFatPercent(percent: number | undefined): Promise<void>;
  /**
   * Picks the sex the strength-standard reference tables are looked up in.
   * Deliberately independent of `setBodyGender`, which only picks a silhouette.
   */
  setReferenceSex(sex: 'male' | 'female' | undefined): Promise<void>;
  /**
   * Picks the unit girth measurements are displayed in. Storage stays in
   * centimetres either way; `undefined` falls back to the default.
   */
  setLengthUnit(unit: 'cm' | 'in' | undefined): Promise<void>;
  completeOnboarding(): Promise<void>;
  reset(): Promise<void>;
  reload(): Promise<void>;
}

/** Immutable snapshot consumed by `useSyncExternalStore`. */
interface Snapshot {
  settings: AppSettings;
  hydrated: boolean;
}

let snapshot: Snapshot = { settings: DEFAULT_SETTINGS, hydrated: false };

const listeners = new Set<() => void>();

/** One-shot guard so a lazy prime never races itself. */
let priming: Promise<void> | null = null;

/** True once the repository cache has been primed for this process. */
let primed = false;

/** Inclusive bounds of a plausible adult height, in centimetres. */
const MIN_HEIGHT_CM = 100;
const MAX_HEIGHT_CM = 250;

/** Inclusive bounds of a plausible body-fat percentage. */
const MIN_BODY_FAT_PERCENT = 3;
const MAX_BODY_FAT_PERCENT = 60;

/** Rounds to one decimal, matching the precision BMI/FFMI are derived at. */
function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Sanitizes a height before it is persisted.
 *
 * Returns `undefined` — which CLEARS the setting rather than storing a bad
 * number — for anything non-finite or outside 100..250 cm. The domain layer
 * deliberately has a wider window (0..300 cm) because it also serves values
 * imported from elsewhere and must not judge plausibility; this layer is where
 * a human typing a height is validated. A plausible-but-imprecise value is kept
 * to one decimal.
 */
function sanitizeHeightCm(cm: number | undefined): number | undefined {
  if (cm === undefined) return undefined;
  if (!Number.isFinite(cm)) return undefined;
  if (cm < MIN_HEIGHT_CM) return undefined;
  if (cm > MAX_HEIGHT_CM) return undefined;
  return round1(cm);
}

/**
 * Sanitizes a body-fat percentage before it is persisted.
 *
 * Returns `undefined` — which CLEARS the setting — for anything non-finite or
 * outside 3..60 %. The floor exists because 0 % or 1 % is a measurement error,
 * not a body composition, and the ceiling because anything above 60 % cannot
 * come from a consumer body-fat reading. Kept to one decimal.
 */
function sanitizeBodyFatPercent(percent: number | undefined): number | undefined {
  if (percent === undefined) return undefined;
  if (!Number.isFinite(percent)) return undefined;
  if (percent < MIN_BODY_FAT_PERCENT) return undefined;
  if (percent > MAX_BODY_FAT_PERCENT) return undefined;
  return round1(percent);
}

/**
 * Narrows a reference sex, clearing anything that is not exactly the union.
 *
 * The argument is typed `unknown` on purpose: the setter is the one place a
 * value from storage or a backup file can reach the settings object, and a
 * stray string there must clear the field instead of being persisted.
 */
function sanitizeReferenceSex(value: unknown): 'male' | 'female' | undefined {
  if (value === 'male' || value === 'female') return value;
  return undefined;
}

/** Narrows a length unit, clearing anything that is not exactly the union. */
function sanitizeLengthUnit(value: unknown): 'cm' | 'in' | undefined {
  if (value === 'cm' || value === 'in') return value;
  return undefined;
}

function emit(): void {
  listeners.forEach((listener) => {
    listener();
  });
}

/** Replaces the snapshot only when a value really changed. */
function commit(settings: AppSettings, hydrated: boolean): void {
  // Every `AppSettings` field is compared here. A field missing from this list
  // would make its setter update storage but never re-render — the snapshot
  // would keep the old value because the object identity is reused.
  const unchanged =
    snapshot.hydrated === hydrated &&
    snapshot.settings.weightUnit === settings.weightUnit &&
    snapshot.settings.themeMode === settings.themeMode &&
    snapshot.settings.healthKitEnabled === settings.healthKitEnabled &&
    snapshot.settings.onboardingCompleted === settings.onboardingCompleted &&
    snapshot.settings.defaultRestSeconds === settings.defaultRestSeconds &&
    snapshot.settings.bodyGender === settings.bodyGender &&
    snapshot.settings.muscleColorMode === settings.muscleColorMode &&
    snapshot.settings.heightCm === settings.heightCm &&
    snapshot.settings.bodyFatPercent === settings.bodyFatPercent &&
    snapshot.settings.referenceSex === settings.referenceSex &&
    snapshot.settings.lengthUnit === settings.lengthUnit;

  if (unchanged) return;

  // Build a fresh object so React sees a new reference, but only on change.
  snapshot = {
    settings: {
      weightUnit: settings.weightUnit,
      themeMode: settings.themeMode,
      healthKitEnabled: settings.healthKitEnabled,
      onboardingCompleted: settings.onboardingCompleted,
      defaultRestSeconds: settings.defaultRestSeconds,
      bodyGender: settings.bodyGender,
      muscleColorMode: settings.muscleColorMode,
      heightCm: settings.heightCm,
      bodyFatPercent: settings.bodyFatPercent,
      referenceSex: settings.referenceSex,
      lengthUnit: settings.lengthUnit,
    },
    hydrated,
  };
  emit();
}

/** Subscribes to snapshot changes. Exported shape is used by the hook below. */
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): Snapshot {
  return snapshot;
}

/**
 * Synchronous read of the current settings, for non-React code paths such as
 * the active workout store's default rest duration. Returns the defaults until
 * the store has hydrated.
 */
export function getSettingsSnapshot(): AppSettings {
  return snapshot.settings;
}

/** Ensures the repository cache is read, at most once per app session. */
function ensurePrimed(): Promise<void> {
  if (primed) return Promise.resolve();
  if (priming) return priming;

  // Fast path: something already primed the repository cache (AppBootstrap or
  // a previous write), so we can hydrate synchronously without an I/O round trip.
  const cached = settingsRepository.getCached();
  if (cached !== undefined) {
    primed = true;
    commit(cached, true);
    return Promise.resolve();
  }

  priming = settingsRepository
    .primeCache()
    .then((settings) => {
      primed = true;
      commit(settings, true);
    })
    .catch((error: unknown) => {
      // Storage failures must never break the UI: keep the defaults.
      console.warn('[IronLog] Failed to load settings, using defaults.', error);
      commit(DEFAULT_SETTINGS, true);
    })
    .then(() => {
      priming = null;
    });

  return priming;
}

/** Applies a partial update and mirrors the result into the snapshot. */
async function patch(partial: Partial<AppSettings>): Promise<void> {
  await ensurePrimed();
  try {
    const next = await settingsRepository.update(partial);
    commit(next, true);
  } catch (error: unknown) {
    console.warn('[IronLog] Failed to persist settings.', error);
    // Optimistically keep the new value in memory so the UI stays responsive.
    commit({ ...snapshot.settings, ...partial }, true);
  }
}

/**
 * Loads the persisted settings. Call exactly once at app start (see
 * `AppBootstrap`); the hook also primes lazily if that was skipped.
 */
export async function initSettings(): Promise<void> {
  await ensurePrimed();
}

/**
 * Reads the settings store. Safe to call from any component, including under
 * React 19 strict mode double invocation: the read is pure and the lazy prime
 * runs in an effect, so a double mount simply awaits the same promise.
 */
export function useSettings(): SettingsStore {
  const current = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  useEffect(() => {
    // The repository may already be primed (AppBootstrap); this is a no-op then.
    void ensurePrimed();
  }, []);

  return {
    settings: current.settings,
    hydrated: current.hydrated,
    setWeightUnit: (unit: WeightUnit) => patch({ weightUnit: unit }),
    setThemeMode: (mode: ThemeMode) => patch({ themeMode: mode }),
    setHealthKitEnabled: (enabled: boolean) => patch({ healthKitEnabled: enabled }),
    setDefaultRestSeconds: (seconds: number) =>
      patch({ defaultRestSeconds: Math.max(0, Math.round(seconds)) }),
    setBodyGender: (gender: 'male' | 'female') => patch({ bodyGender: gender }),
    setMuscleColorMode: (mode: 'volume' | 'recency') => patch({ muscleColorMode: mode }),
    setHeightCm: (cm: number | undefined) => patch({ heightCm: sanitizeHeightCm(cm) }),
    setBodyFatPercent: (percent: number | undefined) =>
      patch({ bodyFatPercent: sanitizeBodyFatPercent(percent) }),
    setReferenceSex: (sex: 'male' | 'female' | undefined) =>
      patch({ referenceSex: sanitizeReferenceSex(sex) }),
    setLengthUnit: (unit: 'cm' | 'in' | undefined) =>
      patch({ lengthUnit: sanitizeLengthUnit(unit) }),
    completeOnboarding: () => patch({ onboardingCompleted: true }),
    reset: async () => {
      await ensurePrimed();
      try {
        const next = await settingsRepository.reset();
        commit(next, true);
      } catch (error: unknown) {
        console.warn('[IronLog] Failed to reset settings.', error);
        commit(DEFAULT_SETTINGS, true);
      }
    },
    reload: async () => {
      try {
        const next = await settingsRepository.get();
        primed = true;
        commit(next, true);
      } catch (error: unknown) {
        console.warn('[IronLog] Failed to reload settings.', error);
        commit(DEFAULT_SETTINGS, true);
      }
    },
  };
}

/** Test-only: drops the module state so each test starts from defaults. */
export function resetSettingsStoreForTests(): void {
  snapshot = { settings: DEFAULT_SETTINGS, hydrated: false };
  primed = false;
  priming = null;
  emit();
}
