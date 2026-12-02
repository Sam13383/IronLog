/**
 * Minimal observable store primitive.
 *
 * Every feature store in `src/features` is built from this: a module-level
 * value plus a listener set, read through `useSyncExternalStore`. Snapshots are
 * replaced (never mutated) so React can compare references; `set` bails out
 * when the reference is unchanged, which keeps renders loop-free.
 */

import { useSyncExternalStore } from 'react';

/** A tiny observable value container. */
export interface Store<T> {
  /** Current snapshot. Must be referentially stable while nothing changes. */
  get(): T;
  /** Replaces the snapshot. No-op when `next` is the same reference. */
  set(next: T): void;
  /** Replaces the snapshot with the result of `updater`. */
  update(updater: (previous: T) => T): void;
  /** Registers a listener, returns the unsubscribe function. */
  subscribe(listener: () => void): () => void;
}

/** Creates an observable store seeded with `initial`. */
export function createStore<T>(initial: T): Store<T> {
  let value = initial;
  const listeners = new Set<() => void>();

  return {
    get(): T {
      return value;
    },
    set(next: T): void {
      if (Object.is(next, value)) return;
      value = next;
      listeners.forEach((listener) => {
        listener();
      });
    },
    update(updater: (previous: T) => T): void {
      const next = updater(value);
      if (Object.is(next, value)) return;
      value = next;
      listeners.forEach((listener) => {
        listener();
      });
    },
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/**
 * Subscribes a component to `store`.
 *
 * `store.get` is passed as both the client and the server snapshot: the value
 * is a plain in-memory module object, so it is identical during hydration.
 */
export function useStore<T>(store: Store<T>): T {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}
