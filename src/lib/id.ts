/**
 * Local, offline-only identifier generation.
 *
 * No `uuid` dependency is installed, so ids are derived from the current
 * timestamp plus a per-session counter and random base36 characters. The
 * counter guarantees uniqueness for ids created within the same millisecond,
 * while the random suffix keeps ids collision resistant across sessions and
 * devices.
 */

/** Number of random base36 characters appended to every id. */
const RANDOM_LENGTH = 8;

/** Counter space used for the deterministic part of the suffix (36^2). */
const SEQUENCE_MODULO = 36 * 36;

let sequence = 0;

/**
 * Returns a deterministic, incrementing two character base36 sequence value.
 * Cycles after 1296 ids, which is far beyond what can realistically be
 * created inside a single millisecond.
 */
function nextSequenceBase36(): string {
  sequence = (sequence + 1) % SEQUENCE_MODULO;
  return sequence.toString(36).padStart(2, '0');
}

/**
 * Returns `length` random characters from the base36 alphabet.
 * Uses `Math.random` only, so it is available on every JS runtime.
 */
function randomBase36(length: number): string {
  let out = '';
  while (out.length < length) {
    out += Math.random().toString(36).slice(2, 12);
  }
  return out.slice(0, length);
}

/**
 * Creates a collision-resistant local id such as `lz3k9f1a-3f0k9d81qx`.
 * Shape: `${timestampBase36}-${10 character suffix}` where the suffix starts
 * with a per-session counter and ends with random base36 characters.
 */
export function createId(): string {
  const timestamp = Date.now().toString(36);
  const suffix = `${nextSequenceBase36()}${randomBase36(RANDOM_LENGTH)}`;
  return `${timestamp}-${suffix}`;
}
