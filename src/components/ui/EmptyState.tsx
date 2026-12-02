import { memo } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { Button } from '@/components/ui/Button';
import {
  fontSizes,
  fontWeights,
  lineHeights,
  spacing,
  useTheme,
} from '@/theme';

export interface EmptyStateProps {
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  /**
   * Optional character shown inside the motif instead of the default ring
   * (e.g. "+"). Rendered in the accent colour.
   */
  glyph?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Motivating empty state — a lime ring motif, a headline, a nudge, and one
 * clear call to action. Never worded as an error.
 */
function EmptyStateComponent({
  title,
  message,
  actionLabel,
  onAction,
  glyph,
  style,
}: EmptyStateProps) {
  const theme = useTheme();
  const { colors } = theme;

  return (
    <View style={[styles.container, style]}>
      <View style={[styles.motif, { backgroundColor: colors.accentMuted }]}>
        {glyph ? (
          <Text style={[styles.glyph, { color: colors.accent }]}>{glyph}</Text>
        ) : (
          <Svg width={56} height={56} viewBox="0 0 56 56" accessible={false}>
            <Circle
              cx={28}
              cy={28}
              r={20}
              stroke={colors.accent}
              strokeWidth={2}
              strokeDasharray={[4, 6]}
              fill="none"
              opacity={0.9}
            />
            <Circle cx={28} cy={28} r={7} fill={colors.accent} opacity={0.85} />
          </Svg>
        )}
      </View>
      <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
      <Text style={[styles.message, { color: colors.textSecondary }]}>
        {message}
      </Text>
      {actionLabel && onAction ? (
        <View style={styles.action}>
          <Button label={actionLabel} onPress={onAction} variant="primary" size="md" />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xxxl,
    paddingHorizontal: spacing.lg,
  },
  motif: {
    width: 88,
    height: 88,
    borderRadius: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  glyph: {
    fontSize: fontSizes.title,
    fontWeight: fontWeights.bold,
  },
  title: {
    marginTop: spacing.xl,
    fontSize: fontSizes.title3,
    lineHeight: lineHeights.normal,
    fontWeight: fontWeights.semibold,
    textAlign: 'center',
  },
  message: {
    marginTop: spacing.sm,
    fontSize: fontSizes.subhead,
    lineHeight: lineHeights.normal,
    fontWeight: fontWeights.regular,
    textAlign: 'center',
    maxWidth: 300,
  },
  action: {
    marginTop: spacing.xl,
  },
});

export const EmptyState = memo(EmptyStateComponent);
