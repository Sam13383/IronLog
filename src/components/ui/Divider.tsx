import { memo } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme';

export interface DividerProps {
  /** Left inset in points; content lines up with padded rows. */
  inset?: number;
  style?: StyleProp<ViewStyle>;
}

/** 1px hairline rule. Use instead of borders when separating rows. */
function DividerComponent({ inset = 0, style }: DividerProps) {
  const theme = useTheme();

  return (
    <View
      accessible={false}
      style={[
        styles.base,
        { backgroundColor: theme.colors.border, marginLeft: inset },
        style,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  base: {
    height: StyleSheet.hairlineWidth,
    alignSelf: 'stretch',
  },
});

export const Divider = memo(DividerComponent);
