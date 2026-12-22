import { BlurView } from 'expo-blur';
import { Tabs } from 'expo-router';
import { Platform, StyleSheet, View, type ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  CalendarIcon,
  ChartIcon,
  LibraryIcon,
  SettingsIcon,
  TargetIcon,
} from '@/components/icons';
import { fontSizes, fontWeights, layout, useTheme } from '@/theme';

/** Height reserved for the icon + label row above the safe-area inset. */
const ICON_SIZE = 22;

/**
 * The tab bar hands `tabBarIcon` a `ColorValue`, which also allows `null` and
 * opaque platform colours. The in-repo SVG icons take a plain string, so the
 * value is narrowed here and falls back to the themed tint.
 */
function toStrokeColor(color: ColorValue, fallback: string): string {
  return typeof color === 'string' ? color : fallback;
}

/**
 * The five primary destinations, in tab-bar order:
 *
 *   1. Body      — the anatomy map home screen (`index`)
 *   2. Exercises — the library
 *   3. History   — every logged session
 *   4. Stats     — volume, frequency and streaks
 *   5. Settings  — units, theme, rest timer, data
 *
 * Every tab declares its own icon on purpose: the default tab renderer falls
 * back to an icon font, and this project ships no icon font — only the
 * in-repo SVG set.
 */
export default function TabsLayout() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.colors.accent,
        tabBarInactiveTintColor: theme.colors.textMuted,
        tabBarBackground: () =>
          Platform.OS === 'ios' ? (
            <BlurView
              intensity={80}
              tint={theme.mode === 'dark' ? 'systemChromeMaterialDark' : 'systemChromeMaterialLight'}
              style={StyleSheet.absoluteFill}
            />
          ) : (
            <View
              style={[
                StyleSheet.absoluteFill,
                {
                  backgroundColor:
                    theme.mode === 'dark'
                      ? 'rgba(19, 24, 34, 0.92)'
                      : 'rgba(255, 255, 255, 0.94)',
                },
              ]}
            />
          ),
        tabBarStyle: {
          backgroundColor: 'transparent',
          borderTopColor: theme.colors.border,
          borderTopWidth: StyleSheet.hairlineWidth,
          elevation: 0,
          // `minHeight`, not `height`: 56pt is the design intent at the default
          // text size, but a hard height clips the label once Dynamic Type grows
          // it. A minimum keeps the look and lets the bar expand instead.
          minHeight: layout.tabBarHeight + insets.bottom + 4,
          paddingBottom: Math.max(insets.bottom, 4),
          paddingTop: 4,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: fontWeights.semibold,
          letterSpacing: 0.1,
        },
        sceneStyle: { backgroundColor: theme.colors.bg },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          // "Body", not "Home": the tab IS the anatomy map, and `TargetIcon`
          // (concentric circles) reads as a body/measurement target rather
          // than a house. `HomeIcon` stays reserved for genuinely "home"
          // affordances elsewhere.
          title: 'Body',
          tabBarIcon: ({ color, focused }) => (
            <TargetIcon
              size={ICON_SIZE}
              color={toStrokeColor(
                color,
                focused ? theme.colors.accent : theme.colors.textMuted,
              )}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="exercises"
        options={{
          title: 'Exercises',
          tabBarIcon: ({ color, focused }) => (
            <LibraryIcon
              size={ICON_SIZE}
              color={toStrokeColor(
                color,
                focused ? theme.colors.accent : theme.colors.textMuted,
              )}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="history"
        options={{
          title: 'History',
          tabBarIcon: ({ color, focused }) => (
            <CalendarIcon
              size={ICON_SIZE}
              color={toStrokeColor(
                color,
                focused ? theme.colors.accent : theme.colors.textMuted,
              )}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="stats"
        options={{
          title: 'Stats',
          tabBarIcon: ({ color, focused }) => (
            <ChartIcon
              size={ICON_SIZE}
              color={toStrokeColor(
                color,
                focused ? theme.colors.accent : theme.colors.textMuted,
              )}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Settings',
          tabBarIcon: ({ color, focused }) => (
            <SettingsIcon
              size={ICON_SIZE}
              color={toStrokeColor(
                color,
                focused ? theme.colors.accent : theme.colors.textMuted,
              )}
            />
          ),
        }}
      />
    </Tabs>
  );
}
