/**
 * Rest timer countdown derived from the active workout's `restTimer`.
 *
 * The store only holds an absolute `endsAt` timestamp, so the countdown cannot
 * drift when the app is backgrounded or a render is delayed. This hook is the
 * only place that samples the clock, and its interval runs *only* while a timer
 * is active — no interval exists in the idle state.
 */

import { useCallback, useEffect, useState } from 'react';

import { useActiveWorkout } from '@/features/workout/activeWorkoutStore';

/** Result shape of {@link useRestTimer}. */
export interface RestTimerState {
  /** True while a rest period is running. */
  active: boolean;
  remainingSeconds: number;
  totalSeconds: number;
  /** Elapsed fraction of the timer, clamped to 0..1. */
  progress: number;
  /** Ends the rest period immediately. */
  skip(): void;
  /** Adds `seconds` to the remaining time (and to the total). */
  extend(seconds: number): void;
}

/** Milliseconds left on the timer, floored at zero. */
function remainingMs(endsAt: number, now: number): number {
  return Math.max(0, endsAt - now);
}

/**
 * Counts down the active rest timer at 1 Hz. The interval is created inside an
 * effect keyed on the timer's identity and cleared on unmount or when the timer
 * goes away, so nothing ticks in the idle state.
 */
export function useRestTimer(): RestTimerState {
  const { workout, stopRest, extendRest } = useActiveWorkout();
  const timer = workout?.restTimer ?? null;

  const endsAt = timer?.endsAt ?? 0;
  const totalSeconds = timer?.durationSeconds ?? 0;

  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!timer) return;

    const interval = setInterval(() => {
      setNow(Date.now());
    }, 1000);

    return () => {
      clearInterval(interval);
    };
  }, [timer]);

  // The clock is only sampled inside the interval callback, so a brand new timer
  // may be rendered against a sample taken before it started. Clamping to the
  // timer's own duration yields exactly the full duration in that case (a stale
  // sample is always earlier than the new `endsAt`), and is a no-op once the
  // sample is current — so no extra "resample now" effect is needed.
  const remaining = timer
    ? Math.min(totalSeconds, Math.ceil(remainingMs(endsAt, now) / 1000))
    : 0;
  const progress =
    timer && totalSeconds > 0
      ? Math.min(1, Math.max(0, 1 - remaining / totalSeconds))
      : 0;

  const skip = useCallback(() => {
    stopRest();
  }, [stopRest]);

  const extend = useCallback(
    (seconds: number) => {
      extendRest(seconds);
    },
    [extendRest],
  );

  return {
    active: timer !== null && remaining > 0,
    remainingSeconds: remaining,
    totalSeconds,
    progress,
    skip,
    extend,
  };
}
