import { memo, type ReactNode } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';

import {
  fontSizes,
  fontWeights,
  lineHeights,
  minTouchTarget,
  spacing,
  useTheme,
} from '@/theme';

export interface ListRowProps {
  title: string;
  subtitle?: string;
  /** Trailing value text shown before the chevron (tabular numerals). */
  value?: string;
  /** Fully custom trailing content; replaces `value` when provided. */
  right?: ReactNode;
  onPress?: () => void;
  showChevron?: boolean;
  /** Renders the title in the danger colour (e.g. delete actions). */
  destructive?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** Settings/selection row. 56pt tall, hairline-free, chevron drawn inline. */
function ListRowComponent({
  title,
  subtitle,
  value,
  right,
  onPress,
  showChevron = false,
  destructive = false,
  style,
}: ListRowProps) {
  const theme = useTheme();
  const { colors } = theme;
  const titleColor = destructive ? colors.danger : colors.text;

  const body = (
    <View style={styles.content}>
      <View style={styles.textColumn}>
        <Text
          numberOfLines={1}
          style={[styles.title, { color: titleColor }]}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text
            numberOfLines={2}
            style={[styles.subtitle, { color: colors.textMuted }]}
          >
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right ? (
        <View style={styles.right}>{right}</View>
      ) : value ? (
        <Text style={[styles.value, { color: colors.textSecondary }]}>
          {value}
        </Text>
      ) : null}
      {showChevron ? (
        <View style={styles.chevron}>
          <Svg
            width={8}
            height={14}
            viewBox="0 0 8 14"
            accessible={false}
            focusable={false}
          >
            <Path
              d="M1 1L7 7L1 13"
              stroke={colors.textMuted}
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          </Svg>
        </View>
      ) : null}
    </View>
  );

  if (!onPress) {
    return <View style={[styles.base, styles.staticRow, style]}>{body}</View>;
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        { backgroundColor: pressed ? colors.surfaceElevated : 'transparent' },
        style,
      ]}
    >
      {body}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: Math.max(56, minTouchTarget),
    justifyContent: 'center',
    borderRadius: 10,
  },
  staticRow: {
    backgroundColor: 'transparent',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  textColumn: {
    flex: 1,
  },
  title: {
    fontSize: fontSizes.body,
    fontWeight: fontWeights.medium,
  },
  subtitle: {
    marginTop: spacing.xxs,
    fontSize: fontSizes.footnote,
    lineHeight: lineHeights.tight,
    fontWeight: fontWeights.regular,
  },
  right: {
    marginLeft: spacing.md,
  },
  value: {
    marginLeft: spacing.md,
    fontSize: fontSizes.body,
    fontWeight: fontWeights.regular,
    fontVariant: ['tabular-nums'],
  },
  chevron: {
    marginLeft: spacing.md,
    justifyContent: 'center',
  },
});

export const ListRow = memo(ListRowComponent);
