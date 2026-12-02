import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SystemUI from 'expo-system-ui';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useColorScheme } from 'react-native';

import {
  darkTheme,
  lightTheme,
  type Theme,
  type ThemeMode,
} from '@/theme/tokens';

/** AsyncStorage key used to persist the user's theme preference. */
export const THEME_MODE_STORAGE_KEY = 'ironlog.settings.themeMode';

const DEFAULT_MODE: ThemeMode = 'dark';

/** Values exposed by `useThemeMode()`. */
export interface ThemeModeContextValue {
  /** The stored preference: 'dark' | 'light' | 'system'. */
  mode: ThemeMode;
  /** Update + persist the preference. */
  setMode: (next: ThemeMode) => void;
  /** The concrete theme actually in effect ('dark' | 'light'). */
  resolvedMode: 'dark' | 'light';
}

const ThemeModeContext = createContext<ThemeModeContextValue | undefined>(
  undefined,
);
const ThemeContext = createContext<Theme | undefined>(undefined);

function isThemeMode(value: unknown): value is ThemeMode {
  return value === 'dark' || value === 'light' || value === 'system';
}

function themeFor(resolvedMode: 'dark' | 'light'): Theme {
  return resolvedMode === 'light' ? lightTheme : darkTheme;
}

/** Pushes the background colour to the native root view, ignoring failures. */
function applyRootBackground(color: string): void {
  try {
    SystemUI.setBackgroundColorAsync(color).catch(() => {
      /* ignore — unsupported on this platform or already disposed */
    });
  } catch {
    /* ignore — the native module is unavailable (tests, web) */
  }
}

/** Reads the stored preference, tolerating missing storage and bad JSON. */
function readStoredMode(): Promise<ThemeMode | undefined> {
  return new Promise<ThemeMode | undefined>((resolve) => {
    let request: Promise<string | null>;
    try {
      request = AsyncStorage.getItem(THEME_MODE_STORAGE_KEY);
    } catch {
      resolve(undefined);
      return;
    }
    request
      .then((raw) => {
        if (raw === null) {
          resolve(undefined);
          return;
        }
        // Accept both a bare value ("dark") and a JSON-encoded one ('"dark"').
        let parsed: unknown = raw;
        try {
          parsed = JSON.parse(raw);
        } catch {
          /* not JSON — the bare value is already assigned */
        }
        resolve(isThemeMode(parsed) ? parsed : undefined);
      })
      .catch(() => {
        resolve(undefined);
      });
  });
}

/** Writes the preference, ignoring any storage failure. */
function writeStoredMode(mode: ThemeMode): void {
  try {
    AsyncStorage.setItem(THEME_MODE_STORAGE_KEY, mode).catch(() => {
      /* ignore — persistence is best effort */
    });
  } catch {
    /* ignore — storage unavailable (tests, web) */
  }
}

export interface ThemeProviderProps {
  children: ReactNode;
}

/**
 * Provides the IronLog theme (dark by default) and persists the user's choice.
 * Mount once near the app root, inside the safe-area provider.
 */
export function ThemeProvider({ children }: ThemeProviderProps) {
  const systemScheme = useColorScheme();
  const [mode, setModeState] = useState<ThemeMode>(DEFAULT_MODE);

  // Restore the persisted preference once on mount.
  useEffect(() => {
    let cancelled = false;

    readStoredMode()
      .then((stored) => {
        if (!cancelled && stored !== undefined) {
          setModeState(stored);
        }
      })
      .catch(() => {
        /* ignore — keep the default */
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const resolvedMode: 'dark' | 'light' =
    mode === 'system' ? (systemScheme === 'light' ? 'light' : 'dark') : mode;

  const theme = useMemo(() => themeFor(resolvedMode), [resolvedMode]);

  // Keep the native root view in sync so overscroll/rubber-band areas match.
  useEffect(() => {
    applyRootBackground(theme.colors.bg);
  }, [theme.colors.bg]);

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next);
    writeStoredMode(next);
  }, []);

  const modeValue = useMemo<ThemeModeContextValue>(
    () => ({ mode, setMode, resolvedMode }),
    [mode, setMode, resolvedMode],
  );

  return (
    <ThemeModeContext.Provider value={modeValue}>
      <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>
    </ThemeModeContext.Provider>
  );
}

/** Returns the resolved theme (never undefined). Falls back to dark. */
export function useTheme(): Theme {
  const theme = useContext(ThemeContext);
  return theme ?? darkTheme;
}

/** Returns the theme preference plus a setter and the resolved mode. */
export function useThemeMode(): ThemeModeContextValue {
  const value = useContext(ThemeModeContext);
  if (value) {
    return value;
  }
  // Safe fallback so components can render outside the provider (e.g. tests).
  return {
    mode: DEFAULT_MODE,
    resolvedMode: 'dark',
    setMode: () => {
      /* no-op outside a provider */
    },
  };
}
