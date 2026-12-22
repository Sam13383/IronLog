/**
 * Muscle-status read model for the body map.
 *
 * `src/domain/muscleStatus.ts` is pure: it takes the session list, the exercise
 * library and a clock, and returns the status of all 16 muscles. This module is
 * the storage-facing half — it reads both lists exactly once per data version,
 * computes the snapshot, and caches it so the body map can toggle between the
 * `volume` and `recency` colour modes without touching storage again.
 *
 * Shape of the caching (three module-level pieces):
 *
 *  1. `storageCache` — the raw `(sessions, exercises)` pair, tagged with the
 *     data version it was read at. One storage round trip per data version.
 *  2. `snapshots` — `Map<key, MuscleStatusSnapshot>` where the key is
 *     `"<dataVersion>:<mode>:<clock>"`. Returning to a mode that was computed
 *     before for the same data version is therefore instant, and a write
 *     (`bumpDataVersion()`) makes every entry for the old version unreachable.
 *  3. `statusStore` — a `createStore` holding the last settled snapshot, so
 *     hooks re-render through `useSyncExternalStore` rather than through local
 *     state. `loading` is DERIVED from the settled cache key plus the count of
 *     forced re-reads, exactly like `useHistory`; the effect body never calls a
 *     setter synchronously (react-hooks/set-state-in-effect stays clean).
 *
 * Immutability: snapshots handed out are deep-frozen. The same frozen object
 * may be returned to several callers, but nothing can mutate it, and a genuine
 * recompute always produces a fresh reference.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';

import { MUSCLES, type MuscleSlug } from '@/domain/muscles';
import {
  computeMuscleStatus,
  intensityForLevel,
  type ColorMode,
  type MuscleActivity,
  type MuscleStatusSnapshot,
  type NeglectedMuscle,
} from '@/domain/muscleStatus';
import type { ActiveWorkout, Exercise, ExerciseSet, WorkoutSession } from '@/domain/types';
import { exerciseRepository, sessionRepository } from '@/data/repositories';
import { getDataVersion, useDataVersion } from '@/features/internal/dataVersion';
import { createStore, useStore } from '@/features/internal/store';
import { useActiveWorkout } from '@/features/workout/activeWorkoutStore';

/** Result shape of {@link useMuscleStatus}. */
export interface MuscleStatusApi {
  /** Never undefined: an all-level-0 snapshot while the first read is pending. */
  status: MuscleStatusSnapshot;
  loading: boolean;
  /** Forces a fresh storage read and recompute, ignoring every cache. */
  reload(): Promise<void>;
}

// ---------------------------------------------------------------------------
// Empty snapshot
// ---------------------------------------------------------------------------

/** One muscle with no training history at all. */
function zeroActivity(slug: MuscleSlug): MuscleActivity {
  return {
    slug,
    weightedSets7d: 0,
    lastTrainedISO: undefined,
    daysSince: undefined,
    level: 0,
    intensity: intensityForLevel(0),
  };
}

/**
 * Deep-freezes a snapshot: the two containers, every activity and every
 * neglected entry. `Object.freeze` is idempotent, so re-freezing is free.
 */
function freezeSnapshot(snapshot: MuscleStatusSnapshot): MuscleStatusSnapshot {
  MUSCLES.forEach((muscle) => {
    Object.freeze(snapshot.bySlug[muscle.slug]);
  });
  snapshot.neglected.forEach((entry) => {
    Object.freeze(entry);
  });
  Object.freeze(snapshot.neglected);
  Object.freeze(snapshot.bySlug);
  return Object.freeze(snapshot);
}

/**
 * A complete, always-valid status for "no data": all 16 slugs at level 0 and
 * the three never-trained muscles (`abs`, `obliques`, `lower-back`, i.e. the
 * head of `MUSCLES`) as the neglected list.
 *
 * Built as an exhaustive literal rather than with `Object.fromEntries`, so the
 * compiler proves that no slug is missing. Frozen and returned as a singleton,
 * which keeps the reference stable across renders and lets the UI skip an
 * `undefined` guard entirely.
 */
const EMPTY_SNAPSHOT: MuscleStatusSnapshot = freezeSnapshot({
  bySlug: {
    abs: zeroActivity('abs'),
    obliques: zeroActivity('obliques'),
    'lower-back': zeroActivity('lower-back'),
    chest: zeroActivity('chest'),
    'upper-back': zeroActivity('upper-back'),
    trapezius: zeroActivity('trapezius'),
    deltoids: zeroActivity('deltoids'),
    biceps: zeroActivity('biceps'),
    triceps: zeroActivity('triceps'),
    forearm: zeroActivity('forearm'),
    quadriceps: zeroActivity('quadriceps'),
    hamstring: zeroActivity('hamstring'),
    gluteal: zeroActivity('gluteal'),
    adductors: zeroActivity('adductors'),
    calves: zeroActivity('calves'),
    tibialis: zeroActivity('tibialis'),
  },
  neglected: MUSCLES.slice(0, 3).map(
    (muscle): NeglectedMuscle => ({ slug: muscle.slug, daysSince: undefined }),
  ),
});

/**
 * Projects an in-progress workout draft into a synthetic "today" session so
 * exercises and sets added mid-workout immediately reflect on the body map and
 * muscle list without forcing the user to finish the session first.
 */
export function draftToSyntheticSession(workout: ActiveWorkout | null): WorkoutSession | null {
  if (!workout || workout.exercises.length === 0) return null;
  const nowIso = new Date().toISOString();
  const sets: ExerciseSet[] = [];
  for (const block of workout.exercises) {
    const nonWarmups = block.sets.filter((s) => !s.isWarmup);
    const doneNonWarmups = nonWarmups.filter((s) => s.isDone);
    const sourceSets = doneNonWarmups.length > 0 ? doneNonWarmups : nonWarmups;
    if (sourceSets.length > 0) {
      sourceSets.forEach((s, index) => {
        sets.push({
          id: `draft-${block.exerciseId}-${s.id}`,
          exerciseId: block.exerciseId,
          setNumber: index + 1,
          reps: Math.max(1, s.reps),
          weightKg: Math.max(0, s.weightKg),
          isWarmup: false,
          isDone: true,
          completedAt: s.completedAt ?? nowIso,
        });
      });
    } else {
      // Even an exercise added without sets yet lights up its target muscles for today.
      sets.push({
        id: `draft-${block.exerciseId}-pending`,
        exerciseId: block.exerciseId,
        setNumber: 1,
        reps: 1,
        weightKg: 0,
        isWarmup: false,
        isDone: true,
        completedAt: nowIso,
      });
    }
  }
  if (sets.length === 0) return null;
  return {
    id: `synthetic-${workout.id}`,
    date: nowIso,
    title: workout.title ?? 'Active Workout',
    durationSeconds: 0,
    startedAt: workout.startedAt,
    finishedAt: nowIso,
    sets,
  };
}

/** The all-level-0 snapshot, for precomputation and as the loading placeholder. */
export function emptyMuscleStatusSnapshot(): MuscleStatusSnapshot {
  return EMPTY_SNAPSHOT;
}

// ---------------------------------------------------------------------------
// Caches
// ---------------------------------------------------------------------------

/** The raw storage read for one data version. */
interface StorageSnapshot {
  version: number;
  sessions: WorkoutSession[];
  exercises: Exercise[];
}

let storageCache: StorageSnapshot | null = null;

/** In-flight read, shared so concurrent mounts issue a single storage round trip. */
let pendingRead: Promise<StorageSnapshot> | null = null;
let pendingVersion: number | null = null;

/** Computed snapshots, keyed by {@link snapshotCacheKey}. */
const snapshots = new Map<string, MuscleStatusSnapshot>();

/**
 * Cache key: data version, colour mode, and the clock the snapshot was
 * computed against. `live` marks the app path, where `now` defaults to
 * `new Date()` at compute time; an injected clock (tests) gets its own entry so
 * a fixed `now` is never shadowed by a snapshot computed against another one.
 */
function snapshotCacheKey(version: number, mode: ColorMode, now?: Date): string {
  const clock = now === undefined ? 'live' : String(now.getTime());
  return `${version}:${mode}:${clock}`;
}

/** Reads both lists for `version`, reusing an in-flight or cached read. */
function readStorage(version: number, force: boolean): Promise<StorageSnapshot> {
  const cached = storageCache;
  if (!force && cached !== null && cached.version === version) {
    return Promise.resolve(cached);
  }
  if (!force && pendingRead !== null && pendingVersion === version) {
    return pendingRead;
  }

  const reading = Promise.all([sessionRepository.list(), exerciseRepository.list()]).then(
    ([sessions, exercises]): StorageSnapshot => {
      const snapshot: StorageSnapshot = { version, sessions, exercises };
      storageCache = snapshot;
      return snapshot;
    },
  );

  pendingRead = reading;
  pendingVersion = version;
  // Clear the in-flight marker once it settles, whether it resolved or failed.
  const clearPending = (): void => {
    if (pendingVersion === version) {
      pendingRead = null;
      pendingVersion = null;
    }
  };
  void reading.then(clearPending, clearPending);

  return reading;
}

/** A settled snapshot together with the cache key it is filed under. */
interface SettledSnapshot {
  snapshot: MuscleStatusSnapshot;
  key: string;
}

/** Reads (or reuses) the raw lists, then computes and caches the snapshot. */
async function loadSnapshot(options: {
  mode: ColorMode;
  now?: Date;
  force: boolean;
}): Promise<SettledSnapshot> {
  const version = getDataVersion();
  const mode = options.mode;
  const key = snapshotCacheKey(version, mode, options.now);

  if (!options.force) {
    const cached = snapshots.get(key);
    if (cached !== undefined) return { snapshot: cached, key };
  } else {
    // A forced read distrusts everything computed for this version, in every
    // mode, because storage may have changed without a version bump.
    const prefix = `${version}:`;
    Array.from(snapshots.keys()).forEach((entry) => {
      if (entry.startsWith(prefix)) snapshots.delete(entry);
    });
  }

  const storage = await readStorage(version, options.force);

  // A concurrent caller may have settled this exact key while we waited.
  if (!options.force) {
    const settled = snapshots.get(key);
    if (settled !== undefined) return { snapshot: settled, key };
  }

  // The clock is read here, at compute time, and never earlier — an injected
  // `now` is used verbatim.
  const now = options.now ?? new Date();
  const snapshot = freezeSnapshot(
    computeMuscleStatus({ sessions: storage.sessions, exercises: storage.exercises, mode, now }),
  );
  snapshots.set(key, snapshot);
  return { snapshot, key };
}

/**
 * Computes the muscle status straight from storage and caches it, without any
 * React involvement. Intended for precomputation (e.g. warming the body map
 * before it is opened) and for tests.
 *
 * `now` defaults to `new Date()` at compute time; supplying it uses that exact
 * instant. Repeated calls for the same data version and mode reuse the cache
 * and perform no I/O.
 */
export function computeAndCacheMuscleStatus(input: {
  mode?: ColorMode;
  now?: Date;
}): Promise<MuscleStatusSnapshot> {
  return loadSnapshot({
    mode: input.mode ?? 'volume',
    now: input.now,
    force: false,
  }).then((settled) => settled.snapshot);
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

interface MuscleStatusState {
  status: MuscleStatusSnapshot;
  /** Cache key `status` was computed for; `null` until the first read settles. */
  key: string | null;
}

const statusStore = createStore<MuscleStatusState>({
  status: EMPTY_SNAPSHOT,
  key: null,
});

/**
 * Reads the muscle status for the body map.
 *
 * Recomputes when the data version changes (a session or exercise was written)
 * or when the colour mode changes, and is instant for a mode that was already
 * computed for the current data version.
 */
export function useMuscleStatus(options?: { mode?: ColorMode }): MuscleStatusApi {
  const mode: ColorMode = options?.mode ?? 'recency';
  const dataVersion = useDataVersion();
  const state = useStore(statusStore);
  const { workout: activeWorkout } = useActiveWorkout();
  // Counted rather than boolean-derived so overlapping reloads cannot clear the
  // pending flag early. Written from event handlers only, never from the effect.
  const [forcedReads, setForcedReads] = useState(0);

  const key = snapshotCacheKey(dataVersion, mode);
  const cached = snapshots.get(key);
  const baseStatus = state.key === key ? state.status : (cached ?? EMPTY_SNAPSHOT);
  const loading = (state.key !== key && cached === undefined) || forcedReads > 0;

  const status = useMemo(() => {
    const synthetic = draftToSyntheticSession(activeWorkout);
    if (!synthetic || !storageCache) return baseStatus;
    return freezeSnapshot(
      computeMuscleStatus({
        sessions: [...storageCache.sessions, synthetic],
        exercises: storageCache.exercises,
        mode,
      }),
    );
  }, [activeWorkout, baseStatus, mode]);

  useEffect(() => {
    let cancelled = false;

    loadSnapshot({ mode, force: false })
      .then((settled) => {
        if (cancelled) return;
        statusStore.set({ status: settled.snapshot, key: settled.key });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        console.warn('[IronLog] Failed to compute muscle status.', error);
        // Settle against the version the read started for, so `loading` clears
        // instead of spinning forever after a storage failure.
        statusStore.set({
          status: EMPTY_SNAPSHOT,
          key: snapshotCacheKey(dataVersion, mode),
        });
      });

    return () => {
      cancelled = true;
    };
  }, [dataVersion, mode]);

  const reload = useCallback(async () => {
    // Counting the forced read keeps `loading` true for its whole lifetime.
    setForcedReads((count) => count + 1);
    try {
      const settled = await loadSnapshot({ mode, force: true });
      statusStore.set({ status: settled.snapshot, key: settled.key });
    } catch (error: unknown) {
      console.warn('[IronLog] Failed to reload muscle status.', error);
    } finally {
      setForcedReads((count) => count - 1);
    }
  }, [mode]);

  return { status, loading, reload };
}

/** Test-only: empties both caches so each test starts from cold storage. */
export function resetMuscleStatusCacheForTests(): void {
  storageCache = null;
  pendingRead = null;
  pendingVersion = null;
  snapshots.clear();
  statusStore.set({ status: EMPTY_SNAPSHOT, key: null });
}
