import { GlassContainer } from 'expo-glass-effect';
import { memo, type ReactNode } from 'react';
import { View, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';

import { canUseNativeLiquidGlass } from './glassCapabilities';
import { useReduceTransparency } from './useReduceTransparency';

export interface GlassGroupProps extends Omit<ViewProps, 'style'> {
  children?: ReactNode;
  /**
   * Distance (in points) at which sibling glass surfaces begin merging on
   * iOS 26+. Defaults to `8`.
   */
  spacing?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * Groups sibling `GlassSurface` controls inside a single native
 * `GlassContainer` on iOS 26+ for shared rendering performance and fluid
 * morphing, falling back to a plain `View` elsewhere or when Reduce
 * Transparency is enabled.
 */
function GlassGroupComponent({
  children,
  spacing = 8,
  style,
  ...rest
}: GlassGroupProps) {
  const reduceTransparency = useReduceTransparency();
  const nativeGlassAvailable = canUseNativeLiquidGlass();

  if (nativeGlassAvailable && !reduceTransparency) {
    return (
      <GlassContainer {...rest} spacing={spacing} style={style}>
        {children}
      </GlassContainer>
    );
  }

  return (
    <View {...rest} style={style}>
      {children}
    </View>
  );
}

export const GlassGroup = memo(GlassGroupComponent);
