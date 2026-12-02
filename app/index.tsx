import { Redirect } from 'expo-router';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { useSettings } from '@/features';
import { useTheme } from '@/theme';

/**
 * Entry gate.
 *
 * Decides where a cold start lands: the three-slide onboarding for a device
 * that has never finished it, otherwise the tab shell. The decision depends on
 * persisted settings, so nothing is rendered until they are hydrated — showing
 * the tabs first and bouncing to onboarding afterwards would flash the wrong
 * screen on every launch.
 */
export default function IndexScreen() {
  const theme = useTheme();
  const { settings, hydrated } = useSettings();

  if (!hydrated) {
    return (
      <View
        accessibilityLabel="Loading IronLog"
        accessibilityRole="progressbar"
        style={[styles.container, { backgroundColor: theme.colors.bg }]}
      >
        <ActivityIndicator color={theme.colors.accent} />
      </View>
    );
  }

  if (!settings.onboardingCompleted) {
    return <Redirect href="/onboarding" />;
  }

  return <Redirect href="/(tabs)" />;
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
