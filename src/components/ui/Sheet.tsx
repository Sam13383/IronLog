import * as Haptics from 'expo-haptics';
import { memo, type ReactNode } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { GlassSurface } from './GlassSurface';

import {
  fontSizes,
  fontWeights,
  minTouchTarget,
  radius,
  spacing,
  useTheme,
} from '@/theme';

export interface SheetProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** Hide the trailing close button. Default `false`. */
  hideCloseButton?: boolean;
  contentContainerStyle?: StyleProp<ViewStyle>;
}

/**
 * Page-sheet modal presented with the native `Modal` slide animation.
 * Includes a drag handle affordance, a title row, and a scrolling body.
 */
function SheetComponent({
  visible,
  onClose,
  title,
  children,
  hideCloseButton = false,
  contentContainerStyle,
}: SheetProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  const handleClose = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {
      /* ignore — haptics unavailable */
    });
    onClose();
  };

  return (
    <Modal
      visible={visible}
      onRequestClose={handleClose}
      animationType="slide"
      presentationStyle="pageSheet"
      transparent={false}
      allowSwipeDismissal
    >
      <GlassSurface
        styleVariant="regular"
        elevated
        bordered={false}
        style={styles.root}
        accessibilityViewIsModal
      >
        <View style={styles.handleContainer} accessible={false}>
          <View
            style={[styles.handle, { backgroundColor: theme.colors.borderStrong }]}
          />
        </View>

        <View style={[styles.header, { borderBottomColor: theme.colors.border }]}>
          <Text
            accessibilityRole="header"
            numberOfLines={1}
            style={[styles.title, { color: theme.colors.text }]}
          >
            {title}
          </Text>
          {!hideCloseButton ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close"
              onPress={handleClose}
              hitSlop={spacing.md}
              style={({ pressed }) => [
                styles.closeButton,
                {
                  backgroundColor: theme.colors.surfaceElevated,
                  borderColor: theme.colors.border,
                },
                pressed && styles.pressed,
              ]}
            >
              <Svg width={12} height={12} viewBox="0 0 12 12" accessible={false}>
                <Path
                  d="M1 1L11 11M11 1L1 11"
                  stroke={theme.colors.textSecondary}
                  strokeWidth={2}
                  strokeLinecap="round"
                />
              </Svg>
            </Pressable>
          ) : null}
        </View>

        <ScrollView
          style={styles.bodyScroll}
          contentContainerStyle={[
            styles.body,
            { paddingBottom: insets.bottom + spacing.xxl },
            contentContainerStyle,
          ]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>
      </GlassSurface>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    overflow: 'hidden',
  },
  handleContainer: {
    alignItems: 'center',
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
  },
  handle: {
    width: 36,
    height: 5,
    borderRadius: radius.pill,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: {
    flex: 1,
    fontSize: fontSizes.title3,
    fontWeight: fontWeights.semibold,
    marginRight: spacing.md,
  },
  closeButton: {
    // Exactly the HIG minimum rather than "36pt + hitSlop", so the target is
    // verifiably 44x44 from the style sheet alone.
    width: minTouchTarget,
    height: minTouchTarget,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bodyScroll: {
    flex: 1,
  },
  body: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.lg,
  },
  pressed: {
    opacity: 0.6,
  },
});

export const Sheet = memo(SheetComponent);
