/// <reference types="jest" />

/**
 * Tests for the settings store.
 *
 * ## What is reachable without a renderer
 *
 * `useSettings()` is a hook: it reads the module-level snapshot through
 * `useSyncExternalStore`, which throws outside a React render. Neither
 * `react-test-renderer` (dropped from React 19) nor
 * `@testing-library/react-native` is installed, so the hook itself is not
 * mounted here.
 *
 * `src/features/settings/useSettings.ts` does export the non-React surface that
 * matters, and that is what this suite drives:
 *
 *   - `initSettings()`              hydrates the store from persistence
 *   - `getSettingsSnapshot()`       synchronous read of the current settings
 *   - `resetSettingsStoreForTests()` drops the module state between tests
 *
 * The store's *mutators* (`setWeightUnit`, `setDefaultRestSeconds`, `reset`, …)
 * are only created inside `useSettings()`, so most of them are covered here
 * through `settingsRepository` — the single thing those mutators wrap — followed
 * by a genuine cold start that proves the value comes back through the store.
 * `settingsRepository` has its own exhaustive suite in
 * `src/data/__tests__/repositories.test.ts`.
 *
 * The height and body-fat setters are the exception: their range guard lives in
 * the setter rather than in the repository, so they are driven through a real
 * `useSettings()` call with React's two hooks stubbed (see the `react` mock
 * below). That also exercises `commit()`'s per-field diff, which is the thing
 * that decides whether the UI re-renders at all.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

import { settingsRepository } from '@/data/repositories';
import { STORAGE_KEYS } from '@/data/storage';
import { DEFAULT_SETTINGS, type AppSettings } from '@/domain/types';
import {
  getSettingsSnapshot,
  initSettings,
  resetSettingsStoreForTests,
  useSettings,
} from '@/features/settings/useSettings';

// The official AsyncStorage mock is shipped as a CommonJS module, so it is
// resolved through `jest.requireActual` (which keeps the factory hoisting rule
// satisfied) rather than a bare `require()`.
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

/**
 * Runs `useSettings()` without a renderer.
 *
 * `useSyncExternalStore` and `useEffect` are the only React surface the store
 * touches. Replacing them with synchronous stand-ins means the hook body — the
 * real setters, the real `patch()` and the real `commit()` field diff — can be
 * driven directly in Node. Everything else (module state, the repository, the
 * AsyncStorage mock) stays real, which is what makes the setter tests below
 * meaningful rather than a re-test of the repository.
 */
jest.mock('react', () => {
  const actual = jest.requireActual<typeof import('react')>('react');
  return {
    ...actual,
    useSyncExternalStore: (
      _subscribe: (onStoreChange: () => void) => () => void,
      getSnapshot: () => unknown,
    ) => getSnapshot(),
    useEffect: () => undefined,
  };
});

/** Writes a raw (possibly malformed) payload under the settings key. */
async function writeRawSettings(payload: string): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEYS.settings, payload);
}

/** The raw, serialized settings payload currently on disk. */
async function readRawSettings(): Promise<string | null> {
  return AsyncStorage.getItem(STORAGE_KEYS.settings);
}

/**
 * Simulates a cold process start.
 *
 * `settingsRepository.clear()` is the only way to drop the repository's
 * synchronous cache, and it also deletes the stored key — so the raw payload is
 * snapshotted first and re-written afterwards. The subsequent `initSettings()`
 * therefore has an empty cache and must read from storage, exercising the real
 * `primeCache()` → `readJSON()` path rather than the in-memory fast path.
 */
async function coldStart(): Promise<void> {
  const raw = await readRawSettings();
  resetSettingsStoreForTests();
  await settingsRepository.clear();
  if (raw !== null) {
    await writeRawSettings(raw);
  }
  await initSettings();
}

beforeEach(async () => {
  resetSettingsStoreForTests();
  settingsRepository.clearSubscribers();
  await settingsRepository.clear();
  await AsyncStorage.clear();
});

afterEach(() => {
  resetSettingsStoreForTests();
  settingsRepository.clearSubscribers();
});

// ---------------------------------------------------------------------------
// Hydration
// ---------------------------------------------------------------------------

describe('initSettings', () => {
  it('yields the defaults on empty storage', async () => {
    await coldStart();
    expect(getSettingsSnapshot()).toEqual(DEFAULT_SETTINGS);
  });

  it('flips the store from unhydrated to hydrated', async () => {
    // Before the first hydration the snapshot still *is* the defaults object
    // and no commit has happened.
    const before = getSettingsSnapshot();
    expect(before).toBe(DEFAULT_SETTINGS);

    await coldStart();

    // Same values, fresh reference: the hydration commit happened. This is the
    // reference change `useSyncExternalStore` observes as `hydrated`.
    const after = getSettingsSnapshot();
    expect(after).toEqual(DEFAULT_SETTINGS);
    expect(after).not.toBe(before);
  });

  it('is idempotent: a second call is a no-op', async () => {
    await initSettings();
    const first = getSettingsSnapshot();
    await initSettings();
    expect(getSettingsSnapshot()).toBe(first);
  });

  it('reads persisted settings instead of the defaults', async () => {
    await settingsRepository.update({ weightUnit: 'lbs', defaultRestSeconds: 120 });
    await coldStart();

    const settings = getSettingsSnapshot();
    expect(settings.weightUnit).toBe('lbs');
    expect(settings.defaultRestSeconds).toBe(120);
    expect(settings).not.toEqual(DEFAULT_SETTINGS);
  });

  it('fills every default for a partial stored payload', async () => {
    await writeRawSettings(JSON.stringify({ weightUnit: 'lbs', onboardingCompleted: true }));
    await coldStart();

    const settings = getSettingsSnapshot();
    expect(settings.weightUnit).toBe('lbs');
    expect(settings.onboardingCompleted).toBe(true);
    expect(settings.themeMode).toBe(DEFAULT_SETTINGS.themeMode);
    expect(settings.healthKitEnabled).toBe(DEFAULT_SETTINGS.healthKitEnabled);
    expect(settings.defaultRestSeconds).toBe(DEFAULT_SETTINGS.defaultRestSeconds);
  });

  it('never throws on corrupt stored JSON and falls back to the defaults', async () => {
    await writeRawSettings('{ this is not json');
    await expect(coldStart()).resolves.toBeUndefined();
    expect(getSettingsSnapshot()).toEqual(DEFAULT_SETTINGS);
    // The corrupt payload is left alone rather than rewritten mid-failure.
    expect(await readRawSettings()).toBe('{ this is not json');
  });

  it('falls back to the defaults for a truncated payload', async () => {
    await writeRawSettings('{"weightUnit":"lb');
    await expect(coldStart()).resolves.toBeUndefined();
    expect(getSettingsSnapshot().weightUnit).toBe(DEFAULT_SETTINGS.weightUnit);
  });

  it('falls back to the defaults for an empty stored string', async () => {
    await writeRawSettings('');
    await expect(coldStart()).resolves.toBeUndefined();
    expect(getSettingsSnapshot()).toEqual(DEFAULT_SETTINGS);
  });

  it('falls back to the defaults when the stored value is a JSON scalar', async () => {
    await writeRawSettings('42');
    await expect(coldStart()).resolves.toBeUndefined();
    expect(getSettingsSnapshot()).toEqual(DEFAULT_SETTINGS);
  });
});

// ---------------------------------------------------------------------------
// Persistence
// ---------------------------------------------------------------------------

describe('persisting a setting', () => {
  it('stores weightUnit "lbs" and a reload returns it', async () => {
    await settingsRepository.update({ weightUnit: 'lbs' });
    await coldStart();
    expect(getSettingsSnapshot().weightUnit).toBe('lbs');

    // Really on disk, under the versioned key.
    const raw = await readRawSettings();
    expect(raw).not.toBeNull();
    expect(JSON.parse(raw ?? '{}')).toMatchObject({ weightUnit: 'lbs' });
  });

  it('stores defaultRestSeconds 120 and a reload returns it', async () => {
    await settingsRepository.update({ defaultRestSeconds: 120 });
    await coldStart();

    expect(getSettingsSnapshot().defaultRestSeconds).toBe(120);
    expect(getSettingsSnapshot().defaultRestSeconds).not.toBe(
      DEFAULT_SETTINGS.defaultRestSeconds,
    );
  });

  it('stores themeMode and a reload returns it', async () => {
    await settingsRepository.update({ themeMode: 'light' });
    await coldStart();
    expect(getSettingsSnapshot().themeMode).toBe('light');
  });

  it('keeps untouched values when one setting changes', async () => {
    await settingsRepository.update({ defaultRestSeconds: 120 });
    await settingsRepository.update({ weightUnit: 'lbs' });
    await coldStart();

    const settings = getSettingsSnapshot();
    expect(settings.weightUnit).toBe('lbs');
    expect(settings.defaultRestSeconds).toBe(120);
    expect(settings.themeMode).toBe(DEFAULT_SETTINGS.themeMode);
  });

  it('accepts the kg unit again after lbs', async () => {
    await settingsRepository.update({ weightUnit: 'lbs' });
    await settingsRepository.update({ weightUnit: 'kg' });
    await coldStart();
    expect(getSettingsSnapshot().weightUnit).toBe('kg');
  });

  it('notifies subscribers exactly once per write', async () => {
    const listener = jest.fn();
    const unsubscribe = settingsRepository.subscribe(listener);

    await settingsRepository.update({ weightUnit: 'lbs' });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenLastCalledWith(expect.objectContaining({ weightUnit: 'lbs' }));

    unsubscribe();
    await settingsRepository.update({ weightUnit: 'kg' });
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

// ---------------------------------------------------------------------------
// Body-map preferences (`bodyGender`, `muscleColorMode`)
// ---------------------------------------------------------------------------

describe('body-map preferences', () => {
  it('defaults to the male silhouette in volume mode', async () => {
    expect(DEFAULT_SETTINGS.bodyGender).toBe('male');
    expect(DEFAULT_SETTINGS.muscleColorMode).toBe('recency');

    await coldStart();
    expect(getSettingsSnapshot().bodyGender).toBe('male');
    expect(getSettingsSnapshot().muscleColorMode).toBe('recency');
  });

  it('stores bodyGender "female" and a reload returns it', async () => {
    // The store's `setBodyGender` is `patch({ bodyGender })`; without a renderer
    // the wrapped call is what this suite can drive, exactly like the other
    // mutators above.
    await settingsRepository.update({ bodyGender: 'female' });
    await coldStart();

    expect(getSettingsSnapshot().bodyGender).toBe('female');
    expect(getSettingsSnapshot().bodyGender).not.toBe(DEFAULT_SETTINGS.bodyGender);

    const raw = await readRawSettings();
    expect(JSON.parse(raw ?? '{}')).toMatchObject({ bodyGender: 'female' });
  });

  it('stores muscleColorMode "volume" and a reload returns it', async () => {
    await settingsRepository.update({ muscleColorMode: 'volume' });
    await coldStart();

    expect(getSettingsSnapshot().muscleColorMode).toBe('volume');
    expect(getSettingsSnapshot().muscleColorMode).not.toBe(
      DEFAULT_SETTINGS.muscleColorMode,
    );

    const raw = await readRawSettings();
    expect(JSON.parse(raw ?? '{}')).toMatchObject({ muscleColorMode: 'volume' });
  });

  it('keeps the two preferences independent of each other', async () => {
    await settingsRepository.update({ bodyGender: 'female' });
    await settingsRepository.update({ muscleColorMode: 'recency' });
    await settingsRepository.update({ bodyGender: 'male' });
    await coldStart();

    expect(getSettingsSnapshot().bodyGender).toBe('male');
    expect(getSettingsSnapshot().muscleColorMode).toBe('recency');
  });

  it('reset restores both to their defaults', async () => {
    await settingsRepository.update({ bodyGender: 'female', muscleColorMode: 'recency' });
    await coldStart();
    expect(getSettingsSnapshot().bodyGender).toBe('female');
    expect(getSettingsSnapshot().muscleColorMode).toBe('recency');

    const reset = await settingsRepository.reset();
    expect(reset.bodyGender).toBe('male');
    expect(reset.muscleColorMode).toBe('recency');

    await coldStart();
    expect(getSettingsSnapshot().bodyGender).toBe('male');
    expect(getSettingsSnapshot().muscleColorMode).toBe('recency');
  });
});

// ---------------------------------------------------------------------------
// Backwards compatibility
// ---------------------------------------------------------------------------

describe('upgrading from a build without the body-map preferences', () => {
  /** Exactly the five fields the previous `AppSettings` persisted. */
  const OLD_PAYLOAD = {
    weightUnit: 'lbs',
    themeMode: 'light',
    healthKitEnabled: true,
    onboardingCompleted: true,
    defaultRestSeconds: 120,
  };

  it('keeps the old values and fills the two new keys from the defaults', async () => {
    // Written straight to storage, as an existing install would have it.
    await writeRawSettings(JSON.stringify(OLD_PAYLOAD));
    await coldStart();

    const settings = getSettingsSnapshot();

    // The regression guard: an old payload must not leave the new keys undefined.
    expect(settings.bodyGender).toBe('male');
    expect(settings.muscleColorMode).toBe('recency');

    // …and nothing else may be lost on the way through the merge.
    expect(settings.weightUnit).toBe('lbs');
    expect(settings.themeMode).toBe('light');
    expect(settings.healthKitEnabled).toBe(true);
    expect(settings.onboardingCompleted).toBe(true);
    expect(settings.defaultRestSeconds).toBe(120);
  });

  it('adds only the two new keys, leaving the stored payload untouched on read', async () => {
    const raw = JSON.stringify(OLD_PAYLOAD);
    await writeRawSettings(raw);
    await coldStart();

    // Reading never rewrites storage, so the old payload is still exactly there.
    expect(await readRawSettings()).toBe(raw);
    expect(Object.keys(getSettingsSnapshot()).sort()).toEqual(
      Object.keys(DEFAULT_SETTINGS).sort(),
    );
  });

  it('persists the merged object once a preference is written', async () => {
    await writeRawSettings(JSON.stringify(OLD_PAYLOAD));
    await coldStart();

    await settingsRepository.update({ bodyGender: 'female' });

    const raw = await readRawSettings();
    expect(JSON.parse(raw ?? '{}')).toEqual({
      ...OLD_PAYLOAD,
      bodyGender: 'female',
      muscleColorMode: 'recency',
    });
  });
});

// ---------------------------------------------------------------------------
// reset
// ---------------------------------------------------------------------------

describe('reset', () => {
  it('restores every default value', async () => {
    const changed = await settingsRepository.update({
      weightUnit: 'lbs',
      themeMode: 'light',
      healthKitEnabled: true,
      onboardingCompleted: true,
      defaultRestSeconds: 150,
      bodyGender: 'female',
      muscleColorMode: 'recency',
    });
    expect(changed).not.toEqual(DEFAULT_SETTINGS);

    const reset = await settingsRepository.reset();
    expect(reset).toEqual(DEFAULT_SETTINGS);

    // Every key individually, so a setting added without a matching default is
    // caught rather than silently left at its previous value.
    expect(Object.keys(reset).sort()).toEqual(Object.keys(DEFAULT_SETTINGS).sort());
    for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof AppSettings)[]) {
      expect({ key, value: reset[key] }).toEqual({ key, value: DEFAULT_SETTINGS[key] });
    }
  });

  it('leaves the store at the defaults after a reload', async () => {
    await settingsRepository.update({ weightUnit: 'lbs', defaultRestSeconds: 150 });
    await settingsRepository.reset();
    await coldStart();

    expect(getSettingsSnapshot()).toEqual(DEFAULT_SETTINGS);
  });

  it('persists the defaults so a fresh launch reads them back', async () => {
    await settingsRepository.update({ weightUnit: 'lbs' });
    await settingsRepository.reset();

    const raw = await readRawSettings();
    expect(JSON.parse(raw ?? '{}')).toEqual(DEFAULT_SETTINGS);
  });
});

// ---------------------------------------------------------------------------
// Store isolation
// ---------------------------------------------------------------------------

describe('resetSettingsStoreForTests', () => {
  it('drops the module state back to the unhydrated defaults', async () => {
    await settingsRepository.update({ weightUnit: 'lbs' });
    await initSettings();
    expect(getSettingsSnapshot().weightUnit).toBe('lbs');

    resetSettingsStoreForTests();

    expect(getSettingsSnapshot()).toBe(DEFAULT_SETTINGS);
    expect(getSettingsSnapshot().weightUnit).toBe(DEFAULT_SETTINGS.weightUnit);
  });

  it('allows a fresh hydration afterwards', async () => {
    await settingsRepository.update({ weightUnit: 'lbs' });
    await initSettings();
    resetSettingsStoreForTests();
    await initSettings();
    expect(getSettingsSnapshot().weightUnit).toBe('lbs');
  });
});

// ---------------------------------------------------------------------------
// Body-composition inputs (`heightCm`, `bodyFatPercent`)
// ---------------------------------------------------------------------------

/**
 * The store as a consumer sees it. React's hooks are stubbed above, so this is
 * the hook body running for real: the setters, `patch()` and `commit()`. It is
 * named `use*` because it wraps `useSettings()` — and because the lint rule for
 * hook call sites requires it.
 */
function useStore() {
  return useSettings();
}

describe('body-composition inputs', () => {
  it('starts with both inputs unset', async () => {
    expect(DEFAULT_SETTINGS.heightCm).toBeUndefined();
    expect(DEFAULT_SETTINGS.bodyFatPercent).toBeUndefined();

    await coldStart();
    expect(getSettingsSnapshot().heightCm).toBeUndefined();
    expect(getSettingsSnapshot().bodyFatPercent).toBeUndefined();
  });

  it('persists a height and a cold start returns it', async () => {
    await useStore().setHeightCm(183);

    expect(getSettingsSnapshot().heightCm).toBe(183);
    expect(JSON.parse((await readRawSettings()) ?? '{}')).toMatchObject({ heightCm: 183 });

    await coldStart();
    expect(getSettingsSnapshot().heightCm).toBe(183);
    // Nothing else was disturbed on the way through.
    expect(getSettingsSnapshot().bodyFatPercent).toBeUndefined();
    expect(getSettingsSnapshot().weightUnit).toBe(DEFAULT_SETTINGS.weightUnit);
  });

  it('persists a body-fat percentage and a cold start returns it', async () => {
    await useStore().setBodyFatPercent(14.5);

    expect(getSettingsSnapshot().bodyFatPercent).toBe(14.5);
    expect(JSON.parse((await readRawSettings()) ?? '{}')).toMatchObject({
      bodyFatPercent: 14.5,
    });

    await coldStart();
    expect(getSettingsSnapshot().bodyFatPercent).toBe(14.5);
    expect(getSettingsSnapshot().heightCm).toBeUndefined();
  });

  it('re-renders when only a body-composition input changes', async () => {
    // This is the `commit()` guard: a field missing from its comparison would
    // persist the value but leave the snapshot identity untouched, so no
    // component would ever see the update.
    await coldStart();
    const before = getSettingsSnapshot();

    await useStore().setHeightCm(183);
    const afterHeight = getSettingsSnapshot();
    expect(afterHeight).not.toBe(before);
    expect(afterHeight.heightCm).toBe(183);

    // Writing the same value again is a no-op: the identity must survive, or
    // `useSyncExternalStore` would re-render on every save.
    await useStore().setHeightCm(183);
    expect(getSettingsSnapshot()).toBe(afterHeight);

    await useStore().setBodyFatPercent(12);
    const afterBodyFat = getSettingsSnapshot();
    expect(afterBodyFat).not.toBe(afterHeight);
    expect(afterBodyFat.bodyFatPercent).toBe(12);
  });

  it('clears the height when set to undefined', async () => {
    await useStore().setHeightCm(183);
    await useStore().setHeightCm(undefined);

    expect(getSettingsSnapshot().heightCm).toBeUndefined();
    // Cleared means gone from storage, not stored as null.
    expect(JSON.parse((await readRawSettings()) ?? '{}')).not.toHaveProperty('heightCm');

    await coldStart();
    expect(getSettingsSnapshot().heightCm).toBeUndefined();
  });

  it('clears the body fat when set to undefined', async () => {
    await useStore().setBodyFatPercent(18);
    await useStore().setBodyFatPercent(undefined);

    expect(getSettingsSnapshot().bodyFatPercent).toBeUndefined();
    expect(JSON.parse((await readRawSettings()) ?? '{}')).not.toHaveProperty('bodyFatPercent');

    await coldStart();
    expect(getSettingsSnapshot().bodyFatPercent).toBeUndefined();
  });

  it('accepts the inclusive height bounds of 100 and 250 cm', async () => {
    await useStore().setHeightCm(100);
    expect(getSettingsSnapshot().heightCm).toBe(100);

    await useStore().setHeightCm(250);
    expect(getSettingsSnapshot().heightCm).toBe(250);
  });

  it('clears the height for an out-of-range or non-finite value', async () => {
    // Each case starts from a stored value, so "cleared" is observable and not
    // simply "was never set".
    await useStore().setHeightCm(183);
    await useStore().setHeightCm(50);
    expect(getSettingsSnapshot().heightCm).toBeUndefined();

    await useStore().setHeightCm(183);
    await useStore().setHeightCm(500);
    expect(getSettingsSnapshot().heightCm).toBeUndefined();

    await useStore().setHeightCm(183);
    await useStore().setHeightCm(Number.NaN);
    expect(getSettingsSnapshot().heightCm).toBeUndefined();

    await useStore().setHeightCm(183);
    await useStore().setHeightCm(Number.POSITIVE_INFINITY);
    expect(getSettingsSnapshot().heightCm).toBeUndefined();
  });

  it('accepts the inclusive body-fat bounds of 3 and 60 %', async () => {
    await useStore().setBodyFatPercent(3);
    expect(getSettingsSnapshot().bodyFatPercent).toBe(3);

    await useStore().setBodyFatPercent(60);
    expect(getSettingsSnapshot().bodyFatPercent).toBe(60);
  });

  it('clears the body fat for an out-of-range or non-finite value', async () => {
    await useStore().setBodyFatPercent(18);
    await useStore().setBodyFatPercent(0);
    expect(getSettingsSnapshot().bodyFatPercent).toBeUndefined();

    await useStore().setBodyFatPercent(18);
    await useStore().setBodyFatPercent(99);
    expect(getSettingsSnapshot().bodyFatPercent).toBeUndefined();

    await useStore().setBodyFatPercent(18);
    await useStore().setBodyFatPercent(2.9);
    expect(getSettingsSnapshot().bodyFatPercent).toBeUndefined();

    await useStore().setBodyFatPercent(18);
    await useStore().setBodyFatPercent(60.1);
    expect(getSettingsSnapshot().bodyFatPercent).toBeUndefined();

    await useStore().setBodyFatPercent(18);
    await useStore().setBodyFatPercent(Number.NaN);
    expect(getSettingsSnapshot().bodyFatPercent).toBeUndefined();
  });

  it('keeps a plausible value to one decimal', async () => {
    await useStore().setBodyFatPercent(14.56);
    expect(getSettingsSnapshot().bodyFatPercent).toBe(14.6);

    await useStore().setHeightCm(183.44);
    expect(getSettingsSnapshot().heightCm).toBe(183.4);
  });

  it('keeps the two inputs independent of each other', async () => {
    await useStore().setHeightCm(183);
    await useStore().setBodyFatPercent(14.5);
    expect(getSettingsSnapshot().heightCm).toBe(183);
    expect(getSettingsSnapshot().bodyFatPercent).toBe(14.5);

    // Changing one leaves the other alone, in memory and on disk.
    await useStore().setHeightCm(180);
    expect(getSettingsSnapshot().heightCm).toBe(180);
    expect(getSettingsSnapshot().bodyFatPercent).toBe(14.5);
    expect(JSON.parse((await readRawSettings()) ?? '{}')).toMatchObject({
      heightCm: 180,
      bodyFatPercent: 14.5,
    });

    // Clearing one leaves the other alone.
    await useStore().setBodyFatPercent(undefined);
    expect(getSettingsSnapshot().heightCm).toBe(180);
    expect(getSettingsSnapshot().bodyFatPercent).toBeUndefined();

    await coldStart();
    expect(getSettingsSnapshot().heightCm).toBe(180);
    expect(getSettingsSnapshot().bodyFatPercent).toBeUndefined();
  });

  it('clears both on reset', async () => {
    await useStore().setHeightCm(183);
    await useStore().setBodyFatPercent(14.5);
    expect(getSettingsSnapshot().heightCm).toBe(183);
    expect(getSettingsSnapshot().bodyFatPercent).toBe(14.5);

    await useStore().reset();

    expect(getSettingsSnapshot().heightCm).toBeUndefined();
    expect(getSettingsSnapshot().bodyFatPercent).toBeUndefined();

    await coldStart();
    expect(getSettingsSnapshot().heightCm).toBeUndefined();
    expect(getSettingsSnapshot().bodyFatPercent).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Backwards compatibility, once more
// ---------------------------------------------------------------------------

describe('upgrading from a build without the body-composition inputs', () => {
  /** Exactly the seven fields the previous `AppSettings` persisted. */
  const PRE_BODY_COMPOSITION_PAYLOAD = {
    weightUnit: 'lbs',
    themeMode: 'light',
    healthKitEnabled: true,
    onboardingCompleted: true,
    defaultRestSeconds: 120,
    bodyGender: 'female',
    muscleColorMode: 'recency',
  };

  it('loads the old payload with both new inputs unset', async () => {
    await writeRawSettings(JSON.stringify(PRE_BODY_COMPOSITION_PAYLOAD));
    await coldStart();

    const settings = getSettingsSnapshot();

    // `withDefaults()` rebuilds the object field by field, so a key missing
    // from that coalesce would be dropped here instead of defaulted.
    expect(settings.heightCm).toBeUndefined();
    expect(settings.bodyFatPercent).toBeUndefined();

    // …and every previously stored value survives the merge.
    expect(settings.weightUnit).toBe('lbs');
    expect(settings.themeMode).toBe('light');
    expect(settings.healthKitEnabled).toBe(true);
    expect(settings.onboardingCompleted).toBe(true);
    expect(settings.defaultRestSeconds).toBe(120);
    expect(settings.bodyGender).toBe('female');
    expect(settings.muscleColorMode).toBe('recency');

    expect(Object.keys(settings).sort()).toEqual(Object.keys(DEFAULT_SETTINGS).sort());
  });

  it('keeps the old values when a body-composition input is written', async () => {
    await writeRawSettings(JSON.stringify(PRE_BODY_COMPOSITION_PAYLOAD));
    await coldStart();

    await useStore().setHeightCm(183);

    expect(JSON.parse((await readRawSettings()) ?? '{}')).toMatchObject({
      ...PRE_BODY_COMPOSITION_PAYLOAD,
      heightCm: 183,
    });
    expect(getSettingsSnapshot().bodyGender).toBe('female');
    expect(getSettingsSnapshot().muscleColorMode).toBe('recency');
  });
});

// ---------------------------------------------------------------------------
// Muscle-balance preferences (`referenceSex`, `lengthUnit`)
// ---------------------------------------------------------------------------

describe('muscle-balance preferences', () => {
  it('starts with both unset', async () => {
    expect(DEFAULT_SETTINGS.referenceSex).toBeUndefined();
    expect(DEFAULT_SETTINGS.lengthUnit).toBeUndefined();

    await coldStart();
    expect(getSettingsSnapshot().referenceSex).toBeUndefined();
    expect(getSettingsSnapshot().lengthUnit).toBeUndefined();
  });

  it('persists a reference sex and a length unit, and a cold start returns both', async () => {
    await useStore().setReferenceSex('female');
    await useStore().setLengthUnit('in');

    expect(getSettingsSnapshot().referenceSex).toBe('female');
    expect(getSettingsSnapshot().lengthUnit).toBe('in');
    expect(JSON.parse((await readRawSettings()) ?? '{}')).toMatchObject({
      referenceSex: 'female',
      lengthUnit: 'in',
    });

    await coldStart();
    expect(getSettingsSnapshot().referenceSex).toBe('female');
    expect(getSettingsSnapshot().lengthUnit).toBe('in');
    // Nothing else was disturbed on the way through.
    expect(getSettingsSnapshot().bodyGender).toBe(DEFAULT_SETTINGS.bodyGender);
    expect(getSettingsSnapshot().weightUnit).toBe(DEFAULT_SETTINGS.weightUnit);
  });

  it('re-renders when only a muscle-balance preference changes', async () => {
    // The `commit()` guard again: a field missing from its comparison would be
    // written to storage but never reach a component.
    await coldStart();
    const before = getSettingsSnapshot();

    await useStore().setLengthUnit('in');
    const afterUnit = getSettingsSnapshot();
    expect(afterUnit).not.toBe(before);
    expect(afterUnit.lengthUnit).toBe('in');

    // Writing the same value twice must not churn the snapshot identity.
    await useStore().setLengthUnit('in');
    expect(getSettingsSnapshot()).toBe(afterUnit);

    await useStore().setReferenceSex('female');
    const afterSex = getSettingsSnapshot();
    expect(afterSex).not.toBe(afterUnit);
    expect(afterSex.referenceSex).toBe('female');
    expect(afterSex.lengthUnit).toBe('in');
  });

  it('keeps the two preferences independent of each other', async () => {
    await useStore().setReferenceSex('female');
    await useStore().setLengthUnit('in');

    await useStore().setLengthUnit('cm');
    expect(getSettingsSnapshot().referenceSex).toBe('female');
    expect(getSettingsSnapshot().lengthUnit).toBe('cm');

    await useStore().setReferenceSex('male');
    expect(getSettingsSnapshot().referenceSex).toBe('male');
    expect(getSettingsSnapshot().lengthUnit).toBe('cm');
  });

  it('clears either preference when set to undefined', async () => {
    await useStore().setReferenceSex('female');
    await useStore().setLengthUnit('in');

    await useStore().setReferenceSex(undefined);
    expect(getSettingsSnapshot().referenceSex).toBeUndefined();
    expect(getSettingsSnapshot().lengthUnit).toBe('in');
    // Cleared means gone from storage, not stored as null.
    expect(JSON.parse((await readRawSettings()) ?? '{}')).not.toHaveProperty('referenceSex');

    await useStore().setLengthUnit(undefined);
    expect(getSettingsSnapshot().lengthUnit).toBeUndefined();
    expect(JSON.parse((await readRawSettings()) ?? '{}')).not.toHaveProperty('lengthUnit');

    await coldStart();
    expect(getSettingsSnapshot().referenceSex).toBeUndefined();
    expect(getSettingsSnapshot().lengthUnit).toBeUndefined();
  });

  it('clears both on reset', async () => {
    await useStore().setReferenceSex('female');
    await useStore().setLengthUnit('in');

    await useStore().reset();

    expect(getSettingsSnapshot().referenceSex).toBeUndefined();
    expect(getSettingsSnapshot().lengthUnit).toBeUndefined();
  });

  it('keeps the reference sex independent of the silhouette', async () => {
    // `referenceSex` only picks a strength-standard table; it must never move
    // the body map's silhouette (and vice versa).
    await useStore().setBodyGender('male');
    await useStore().setReferenceSex('female');

    expect(getSettingsSnapshot().bodyGender).toBe('male');
    expect(getSettingsSnapshot().referenceSex).toBe('female');
  });
});

describe('upgrading from a build without the muscle-balance preferences', () => {
  /** Exactly the nine fields the previous `AppSettings` persisted. */
  const PRE_MUSCLE_BALANCE_PAYLOAD = {
    weightUnit: 'lbs',
    themeMode: 'light',
    healthKitEnabled: true,
    onboardingCompleted: true,
    defaultRestSeconds: 120,
    bodyGender: 'female',
    muscleColorMode: 'recency',
    heightCm: 183,
    bodyFatPercent: 14.5,
  };

  it('loads the old payload with both new keys unset', async () => {
    await writeRawSettings(JSON.stringify(PRE_MUSCLE_BALANCE_PAYLOAD));
    await coldStart();

    const settings = getSettingsSnapshot();

    expect(settings.referenceSex).toBeUndefined();
    expect(settings.lengthUnit).toBeUndefined();

    // …and every previously stored value survives the merge.
    expect(settings.weightUnit).toBe('lbs');
    expect(settings.themeMode).toBe('light');
    expect(settings.healthKitEnabled).toBe(true);
    expect(settings.onboardingCompleted).toBe(true);
    expect(settings.defaultRestSeconds).toBe(120);
    expect(settings.bodyGender).toBe('female');
    expect(settings.muscleColorMode).toBe('recency');
    expect(settings.heightCm).toBe(183);
    expect(settings.bodyFatPercent).toBe(14.5);

    // `withDefaults()` rebuilds the object field by field, so a key missing
    // from that coalesce would be dropped rather than defaulted to undefined.
    expect(Object.keys(settings).sort()).toEqual(Object.keys(DEFAULT_SETTINGS).sort());
  });

  it('keeps the old values when a muscle-balance preference is written', async () => {
    await writeRawSettings(JSON.stringify(PRE_MUSCLE_BALANCE_PAYLOAD));
    await coldStart();

    await useStore().setLengthUnit('in');

    expect(JSON.parse((await readRawSettings()) ?? '{}')).toMatchObject({
      ...PRE_MUSCLE_BALANCE_PAYLOAD,
      lengthUnit: 'in',
    });
    expect(getSettingsSnapshot().bodyGender).toBe('female');
    expect(getSettingsSnapshot().bodyFatPercent).toBe(14.5);
  });
});

