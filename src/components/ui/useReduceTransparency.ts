import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

/**
 * Tracks the OS "Reduce Transparency" accessibility setting.
 *
 * Liquid Glass and frosted blur surfaces must fall back to opaque elevated
 * backgrounds whenever the user has enabled Reduce Transparency so text and
 * chrome remain crisp and high-contrast.
 */
export function useReduceTransparency(): boolean {
  const [reduceTransparency, setReduceTransparency] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const query = AccessibilityInfo.isReduceTransparencyEnabled;
    if (typeof query === 'function') {
      query()
        .then((enabled) => {
          if (!cancelled) {
            setReduceTransparency(Boolean(enabled));
          }
        })
        .catch(() => {
          if (!cancelled) {
            setReduceTransparency(false);
          }
        });
    }

    const subscription =
      typeof AccessibilityInfo.addEventListener === 'function'
        ? AccessibilityInfo.addEventListener(
            'reduceTransparencyChanged',
            (enabled: boolean) => {
              setReduceTransparency(Boolean(enabled));
            },
          )
        : null;

    return () => {
      cancelled = true;
      subscription?.remove();
    };
  }, []);

  return reduceTransparency;
}
