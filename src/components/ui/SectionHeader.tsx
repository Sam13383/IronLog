import { memo } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import {
  fontSizes,
  fontWeights,
  minTouchTarget,
  spacing,
  useTheme,
} from '@/theme';

export interface SectionHeaderAction {
  label: string;
  onPress: () => void;
}

export interface SectionHeaderProps {
  title: string;
  action?: SectionHeaderAction;
  subtitle?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Small-caps section label with an optional trailing action.
 * Used to break long screens into scannable groups.
 */
function SectionHeaderComponent({
  title,
  action,
  subtitle,
  style,
}: SectionHeaderProps) {
  const theme = useTheme();
  const { colors } = theme;

  return (
    <View style={[styles.container, style]}>
      <View style={styles.textColumn}>
        <Text
          accessibilityRole="header"
          style={[styles.title, { color: colors.textSecondary }]}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text style={[styles.subtitle, { color: colors.textMuted }]}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {action ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={action.label}
          onPress={action.onPress}
          hitSlop={spacing.sm}
          style={({ pressed }) => [styles.action, pressed && styles.pressed]}
        >
          <Text style={[styles.actionLabel, { color: colors.accent }]}>
            {action.label}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  textColumn: {
    flex: 1,
  },
  title: {
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.semibold,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  subtitle: {
    fontSize: fontSizes.footnote,
    fontWeight: fontWeights.regular,
    marginTop: spacing.xxs,
  },
  action: {
    // Full 44pt height: `hitSlop` alone left this 38pt tall, because a trailing
    // action sits in a row that does not grow with it.
    minHeight: minTouchTarget,
    justifyContent: 'center',
    paddingLeft: spacing.md,
  },
  actionLabel: {
    fontSize: fontSizes.footnote,
    fontWeight: fontWeights.semibold,
  },
  pressed: {
    opacity: 0.6,
  },
});

export const SectionHeader = memo(SectionHeaderComponent);
