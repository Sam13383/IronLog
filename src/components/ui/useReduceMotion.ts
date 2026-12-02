import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

/** Result of {@link useReduceMotion}. */
export interface ReduceMotionState {
  /** `true` when the OS "Reduce Motion" setting is on. */
  reduceMotion: boolean;
  /**
   * `false` while the very first query is still in flight.
   *
   * Callers that must paint an animation's *end* state on the first frame (such
   * as `FadeIn`, which would otherwise show nothing) use this to know the answer
   * is not yet trustworthy.
   */
  resolved: boolean;
}

/**
 * Tracks the OS "Reduce Motion" accessibility setting.
 *
 * Every animation in the app must consult this: a sliding pill or a growing
 * progress arc is exactly the kind of motion that triggers discomfort for
 * people who have asked the system for less of it. The subscription keeps a
 * running animation in sync if the setting is toggled while the app is open.
 */
export function useReduceMotion(): ReduceMotionState {
  const [state, setState] = useState<ReduceMotionState>({
    reduceMotion: false,
    resolved: false,
  });

  useEffect(() => {
    let cancelled = false;

    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (!cancelled) {
          setState({ reduceMotion: enabled, resolved: true });
        }
      })
      .catch(() => {
        // The query is unimplemented on some platforms. Treat that as "motion
        // allowed" rather than as "reduced", so a platform gap does not silently
        // disable every transition in the app.
        if (!cancelled) {
          setState({ reduceMotion: false, resolved: true });
        }
      });

    const subscription = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      (enabled: boolean) => {
        setState({ reduceMotion: enabled, resolved: true });
      },
    );

    return () => {
      cancelled = true;
      subscription.remove();
    };
  }, []);

  return state;
}
