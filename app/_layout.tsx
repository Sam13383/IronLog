import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AppBootstrap, useSettings } from '@/features';
import { ThemeProvider, useTheme, useThemeMode } from '@/theme';

// Keep the native splash screen up until the first render is committed.
// Guarded with `.catch` because in some environments (tests, web, fast refresh)
// the call can reject or run after the splash has already been hidden.
SplashScreen.preventAutoHideAsync().catch(() => {
  /* ignore — splash screen already hidden or unavailable */
});

/** Safety net: the splash must never stick if hydration never reports ready. */
const SPLASH_FALLBACK_MS = 4000;

/**
 * Root providers.
 *
 * `ThemeProvider` from `@/theme` owns the theme mode itself: its props are
 * `{ children }` only. It reads the persisted preference from its own
 * AsyncStorage key, resolves `'system'` against the device colour scheme and
 * pushes the background colour to the native root view. `RootNavigator` below
 * mirrors `settings.themeMode` into it once settings are hydrated, so the
 * settings store stays the single source of truth for the user's preference.
 *
 * Order matters: `SafeAreaProvider` → `ThemeProvider` → `AppBootstrap` → router.
 */
export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AppBootstrap>
          <RootNavigator />
        </AppBootstrap>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

/**
 * The navigator itself. Split out of `RootLayout` so `useTheme()` and
 * `useSettings()` are called from a component that already sits *inside* the
 * theme provider (the layout that renders the provider cannot consume it).
 */
function RootNavigator() {
  const theme = useTheme();
  const { mode, setMode, resolvedMode } = useThemeMode();
  const { settings, hydrated } = useSettings();

  // Keep the theme provider aligned with the persisted settings preference.
  // `setMode` is stable, and the effect no-ops once both agree, so there is no
  // feedback loop between the two stores.
  useEffect(() => {
    if (!hydrated) return;
    if (mode !== settings.themeMode) {
      setMode(settings.themeMode);
    }
  }, [hydrated, mode, settings.themeMode, setMode]);

  // Hand off from the native splash once the persisted settings are known.
  useEffect(() => {
    if (!hydrated) return;
    SplashScreen.hideAsync().catch(() => {
      /* ignore — splash screen already hidden or unavailable */
    });
  }, [hydrated]);

  useEffect(() => {
    const timeout = setTimeout(() => {
      SplashScreen.hideAsync().catch(() => {
        /* ignore — splash screen already hidden or unavailable */
      });
    }, SPLASH_FALLBACK_MS);
    return () => {
      clearTimeout(timeout);
    };
  }, []);

  return (
    <>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: theme.colors.bg },
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen
          name="onboarding"
          options={{ animation: 'fade', gestureEnabled: false }}
        />
        <Stack.Screen
          name="workout"
          options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }}
        />
        <Stack.Screen name="exercise-picker" options={{ presentation: 'modal' }} />
        <Stack.Screen name="developer-export" options={{ presentation: 'card' }} />
        <Stack.Screen name="exercise/[id]" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="session/[id]" options={{ animation: 'slide_from_right' }} />
      </Stack>
      <StatusBar style={resolvedMode === 'dark' ? 'light' : 'dark'} />
    </>
  );
}
