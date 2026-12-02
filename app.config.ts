import type { ExpoConfig, ConfigContext } from 'expo/config';

/**
 * `newArchEnabled` is still read by the Expo config resolver and EAS, but it is
 * no longer present on the `ExpoConfig` type in SDK 58 (the New Architecture is
 * the only runtime). Extending the type keeps the explicit flag type-safe.
 */
type IronLogConfig = ExpoConfig & { newArchEnabled?: boolean };

/**
 * IronLog — offline-first iOS fitness tracking.
 *
 * Dynamic Expo config (replaces app.json). Keep this file side-effect free:
 * it must evaluate without throwing when EAS_PROJECT_ID is unset (local dev,
 * CI, and the plain `expo config` / `expo-doctor` runs).
 */
const config = (_ctx: ConfigContext): IronLogConfig => ({
  name: 'IronLog',
  slug: 'ironlog',
  version: '1.3.0',
  scheme: 'ironlog',
  orientation: 'portrait',
  userInterfaceStyle: 'dark',
  platforms: ['ios', 'android', 'web'],
  newArchEnabled: true,

  web: {
    // Metro is the only bundler in SDK 58, and `single` emits one static
    // index.html + JS bundle — the right shape for a browser preview target.
    bundler: 'metro',
    output: 'single',
  },

  icon: './assets/images/icon.png',

  assetBundlePatterns: ['**/*'],

  ios: {
    bundleIdentifier: 'com.ironlog.app',
    buildNumber: '1',
    supportsTablet: false,
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
    },
  },

  android: {
    package: 'com.ironlog.app',
    // Adaptive icon art is supplied: the lime mark on a transparent 1024x1024
    // canvas, sized so it stays inside the central 66% safe zone. Android
    // composites it over `backgroundColor`, and the OS applies its own mask
    // (circle / squircle / rounded square), so the foreground is never masked
    // by us.
    adaptiveIcon: {
      foregroundImage: './assets/images/adaptive-icon.png',
      backgroundColor: '#0A0A0F',
    },
  },

  plugins: [
    'expo-router',
    [
      'expo-splash-screen',
      {
        backgroundColor: '#0A0A0F',
        image: './assets/images/splash-icon.png',
        imageWidth: 200,
        resizeMode: 'contain',
        dark: {
          backgroundColor: '#0A0A0F',
          image: './assets/images/splash-icon.png',
        },
      },
    ],
    'expo-dev-client',
  ],

  experiments: {
    typedRoutes: true,
  },

  updates: {
    fallbackToCacheTimeout: 0,
  },

  extra: {
    eas: {
      // Populated by `eas init` / EAS Build. Empty string keeps config valid when unset.
      projectId: process.env.EAS_PROJECT_ID ?? '',
    },
  },
});

export default config;
