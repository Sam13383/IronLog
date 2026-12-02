/**
 * App startup gate.
 *
 * Runs the two one-time initialisations the app needs before any screen can
 * trust its data — persisted settings and the seeded exercise library — and
 * shows a minimal dark splash while they settle. Failures are logged and
 * swallowed on purpose: an unreachable storage layer must never leave the user
 * staring at a spinner forever, so the app renders with defaults instead.
 *
 * Mount once, inside `ThemeProvider` and around the router.
 */

import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { exerciseRepository } from '@/data/repositories';
import { initSettings } from '@/features/settings/useSettings';
import { initActiveWorkout } from '@/features/workout/activeWorkoutStore';
import { darkTheme, fontSizes, fontWeights, spacing } from '@/theme';

/** Boot phases. `ready` renders the app; anything else shows the splash. */
type BootPhase = 'booting' | 'ready';

export interface AppBootstrapProps {
  children: ReactNode;
}

/** Runs every startup task, logging and swallowing any failure. */
async function bootstrap(): Promise<void> {
  const results = await Promise.allSettled([
    initSettings(),
    exerciseRepository.ensureSeeded(),
    // Restores a workout that was interrupted by an app kill or a crash.
    initActiveWorkout(),
  ]);

  for (const result of results) {
    if (result.status === 'rejected') {
      console.warn('[IronLog] Startup task failed, continuing with defaults.', result.reason);
    }
  }
}

/**
 * Blocks rendering until settings are hydrated, the exercise library is seeded
 * and an interrupted workout has been restored. Double invocation under strict
 * mode is harmless: the tasks are idempotent and the second run is skipped by the
 * `cancelled` guard.
 */
export function AppBootstrap({ children }: AppBootstrapProps) {
  const [phase, setPhase] = useState<BootPhase>('booting');

  useEffect(() => {
    let cancelled = false;

    bootstrap()
      .catch((error: unknown) => {
        console.warn('[IronLog] Bootstrap failed, continuing with defaults.', error);
      })
      .finally(() => {
        if (!cancelled) setPhase('ready');
      });

    return () => {
      cancelled = true;
    };
  }, []);

  if (phase === 'ready') {
    return <>{children}</>;
  }

  return (
    <View
      accessibilityLabel="Loading IronLog"
      accessibilityRole="progressbar"
      style={styles.container}
    >
      <Text style={styles.wordmark}>IronLog</Text>
      <ActivityIndicator color={darkTheme.colors.accent} size="large" />
      <Text style={styles.hint}>Preparing your training data…</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    // The splash is intentionally theme-independent: it matches the native
    // splash background (#0A0A0F) so the hand-off is invisible.
    backgroundColor: darkTheme.colors.bg,
    gap: spacing.lg,
  },
  wordmark: {
    fontSize: fontSizes.title,
    fontWeight: fontWeights.bold,
    letterSpacing: 1,
    color: darkTheme.colors.accent,
  },
  hint: {
    fontSize: fontSizes.footnote,
    color: darkTheme.colors.textMuted,
  },
});
