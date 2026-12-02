/**
 * Cross-feature data invalidation signal.
 *
 * Repositories persist data without telling anyone. Instead of threading
 * callbacks through every screen, mutating features call
 * {@link bumpDataVersion} and read-only hooks subscribe via
 * {@link useDataVersion}; their effect dependencies include the version, so a
 * write anywhere in the app refreshes every open list.
 *
 * The snapshot is a plain number, so `useSyncExternalStore` identity checks are
 * trivially satisfied and cannot loop.
 */

import { useSyncExternalStore } from 'react';

let version = 0;

const listeners = new Set<() => void>();

/** Current version. Stable between mutations. */
export function getDataVersion(): number {
  return version;
}

/** Signals that persisted data changed. Call after every successful write. */
export function bumpDataVersion(): void {
  version += 1;
  listeners.forEach((listener) => {
    listener();
  });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Subscribes a component to data-version changes. */
export function useDataVersion(): number {
  return useSyncExternalStore(subscribe, getDataVersion, getDataVersion);
}
