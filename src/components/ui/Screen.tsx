import { memo, type ComponentProps, type ReactNode } from 'react';
import {
  ScrollView,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets, type Edge } from 'react-native-safe-area-context';

import { layout, useTheme } from '@/theme';

/** The element type the `ScrollView` `refreshControl` prop accepts. */
type ScrollRefreshControl = ComponentProps<typeof ScrollView>['refreshControl'];

export interface ScreenProps {
  children: ReactNode;
  /** Render inside a `ScrollView` (default) or a plain `View`. */
  scroll?: boolean;
  /** Apply horizontal screen padding + bottom breathing room. Default `true`. */
  padded?: boolean;
  contentContainerStyle?: StyleProp<ViewStyle>;
  refreshControl?: ScrollRefreshControl;
  /** Safe-area edges whose insets are added as padding. Default `['bottom']`. */
  edges?: Edge[];
}

const DEFAULT_EDGES: Edge[] = ['bottom'];
const BOTTOM_GUTTER = 32;

/**
 * Page-level container: safe-area aware, themed background, and either a
 * scrolling or fixed body. All screens should be built on top of this.
 */
function ScreenComponent({
  children,
  scroll = true,
  padded = true,
  contentContainerStyle,
  refreshControl,
  edges = DEFAULT_EDGES,
}: ScreenProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  const paddingStyle: ViewStyle = {
    paddingLeft:
      (padded ? layout.screenPadding : 0) +
      (edges.includes('left') ? insets.left : 0),
    paddingRight:
      (padded ? layout.screenPadding : 0) +
      (edges.includes('right') ? insets.right : 0),
    paddingTop: edges.includes('top') ? insets.top : 0,
    paddingBottom:
      (padded ? BOTTOM_GUTTER : 0) +
      (edges.includes('bottom') ? insets.bottom : 0),
  };

  if (!scroll) {
    return (
      <View
        style={[
          styles.flex,
          { backgroundColor: theme.colors.bg },
          paddingStyle,
          contentContainerStyle,
        ]}
      >
        {children}
      </View>
    );
  }

  return (
    <ScrollView
      style={[styles.flex, { backgroundColor: theme.colors.bg }]}
      contentContainerStyle={[paddingStyle, contentContainerStyle]}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      showsVerticalScrollIndicator={false}
      refreshControl={refreshControl}
    >
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
});

export const Screen = memo(ScreenComponent);
