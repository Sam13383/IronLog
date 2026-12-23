import {
  isGlassEffectAPIAvailable,
  isLiquidGlassAvailable,
} from 'expo-glass-effect';
import { Platform } from 'react-native';

/**
 * Safely determines whether native iOS 26+ Liquid Glass views can be rendered
 * at runtime.
 *
 * Checks `Platform.OS === 'ios'` plus both Expo runtime guards
 * (`isLiquidGlassAvailable` and `isGlassEffectAPIAvailable`) inside a try/catch
 * so web, Android, older iOS runtimes, and Jest environments always fall back
 * gracefully.
 */
export function canUseNativeLiquidGlass(): boolean {
  if (Platform.OS !== 'ios') {
    return false;
  }
  try {
    return (
      typeof isLiquidGlassAvailable === 'function' &&
      isLiquidGlassAvailable() === true &&
      typeof isGlassEffectAPIAvailable === 'function' &&
      isGlassEffectAPIAvailable() === true
    );
  } catch {
    return false;
  }
}
