import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  ChartIcon,
  DocumentIcon,
  DumbbellIcon,
  type IconComponent,
} from '@/components/icons';
import { Button } from '@/components/ui';
import { useSettings } from '@/features';
import {
  fontSizes,
  fontWeights,
  layout,
  lineHeights,
  minTouchTarget,
  radius,
  spacing,
  useTheme,
} from '@/theme';

/** One onboarding slide. */
interface Slide {
  key: string;
  title: string;
  body: string;
  Icon: IconComponent;
}

/** The three things IronLog is for, in the order they matter. */
const SLIDES: Slide[] = [
  {
    key: 'track',
    title: 'Track every set',
    body: 'Reps, weight and RPE go in with your thumb — big targets, zero scrolling hunts. A rest timer starts itself the moment a set is done.',
    Icon: DumbbellIcon,
  },
  {
    key: 'progress',
    title: 'See real progress',
    body: 'Personal records are detected for you, estimated 1RM is derived from every set, and each exercise is compared with the last time you trained it.',
    Icon: ChartIcon,
  },
  {
    key: 'handoff',
    title: 'Hand off to any AI agent',
    body: 'The built-in developer export writes a complete handoff document — data model, features, limitations and next steps — ready to paste into any agent.',
    Icon: DocumentIcon,
  },
];

const SLIDE_COUNT = SLIDES.length;

/**
 * Three-slide welcome flow.
 *
 * A paged horizontal `ScrollView` (no gesture library required) with a ref for
 * programmatic paging, so the "Next" button and the dots stay in sync with a
 * swipe. Both "Skip" and the final call to action persist
 * `onboardingCompleted` and replace the route with the tab shell.
 */
export default function OnboardingScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { completeOnboarding } = useSettings();

  const scrollRef = useRef<ScrollViewInstance | null>(null);
  const [index, setIndex] = useState(0);
  const [finishing, setFinishing] = useState(false);

  const finish = useCallback(async () => {
    if (finishing) return;
    setFinishing(true);
    Haptics.selectionAsync().catch(() => {
      /* ignore — haptics unavailable (simulator, web, low power) */
    });
    try {
      await completeOnboarding();
    } catch {
      /* ignore — navigation must not be blocked by a storage failure */
    }
    router.replace('/(tabs)');
  }, [completeOnboarding, finishing]);

  const goTo = useCallback(
    (next: number) => {
      const clamped = Math.min(Math.max(next, 0), SLIDE_COUNT - 1);
      scrollRef.current?.scrollTo({ x: clamped * width, animated: true });
      if (clamped !== index) {
        setIndex(clamped);
        Haptics.selectionAsync().catch(() => {
          /* ignore — haptics unavailable */
        });
      }
    },
    [index, width],
  );

  const handleNext = useCallback(() => {
    if (index >= SLIDE_COUNT - 1) {
      void finish();
      return;
    }
    goTo(index + 1);
  }, [finish, goTo, index]);

  const handleScrollEnd = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const page = Math.round(event.nativeEvent.contentOffset.x / Math.max(width, 1));
      const clamped = Math.min(Math.max(page, 0), SLIDE_COUNT - 1);
      if (clamped !== index) {
        setIndex(clamped);
        Haptics.selectionAsync().catch(() => {
          /* ignore — haptics unavailable */
        });
      }
    },
    [index, width],
  );

  const isLast = index === SLIDE_COUNT - 1;

  return (
    <LinearGradient
      colors={[theme.colors.surfaceSunken, theme.colors.bg]}
      start={{ x: 0.5, y: 0 }}
      end={{ x: 0.5, y: 1 }}
      style={styles.root}
    >
      <View style={[styles.topBar, { paddingTop: insets.top + spacing.sm }]}>
        <Text style={[styles.wordmark, { color: theme.colors.accent }]}>IronLog</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Skip onboarding"
          onPress={() => {
            void finish();
          }}
          hitSlop={spacing.md}
          style={({ pressed }) => [styles.skip, pressed && styles.pressed]}
        >
          <Text style={[styles.skipLabel, { color: theme.colors.textSecondary }]}>
            Skip
          </Text>
        </Pressable>
      </View>

      <ScrollView
        ref={scrollRef}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={handleScrollEnd}
        style={styles.pager}
        contentContainerStyle={styles.pagerContent}
      >
        {SLIDES.map(({ key, title, body, Icon }) => (
          <View key={key} style={[styles.slide, { width }]}>
            <View
              style={[
                styles.iconCircle,
                { backgroundColor: theme.colors.accentMuted },
              ]}
            >
              <Icon size={56} color={theme.colors.accent} strokeWidth={1.6} />
            </View>
            <Text
              accessibilityRole="header"
              style={[styles.title, { color: theme.colors.text }]}
            >
              {title}
            </Text>
            <Text style={[styles.body, { color: theme.colors.textSecondary }]}>
              {body}
            </Text>
          </View>
        ))}
      </ScrollView>

      <View
        style={[
          styles.footer,
          { paddingBottom: insets.bottom + spacing.xxl },
        ]}
      >
        <View style={styles.dots} accessibilityRole="tablist">
          {SLIDES.map((slide, slideIndex) => {
            const active = slideIndex === index;
            return (
              <Pressable
                key={slide.key}
                accessibilityRole="tab"
                accessibilityLabel={`Page ${slideIndex + 1} of ${SLIDE_COUNT}`}
                accessibilityState={{ selected: active }}
                onPress={() => goTo(slideIndex)}
                hitSlop={spacing.sm}
                style={styles.dotHit}
              >
                <View
                  style={[
                    styles.dot,
                    {
                      backgroundColor: active
                        ? theme.colors.accent
                        : theme.colors.borderStrong,
                      width: active ? 22 : 8,
                    },
                  ]}
                />
              </Pressable>
            );
          })}
        </View>

        <Button
          label={isLast ? 'Get started' : 'Next'}
          onPress={handleNext}
          variant="primary"
          size="lg"
          fullWidth
          loading={finishing}
        />
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: layout.screenPadding,
    paddingBottom: spacing.sm,
  },
  wordmark: {
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.bold,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  skip: {
    minHeight: minTouchTarget,
    minWidth: minTouchTarget,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  skipLabel: {
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.medium,
  },
  pressed: {
    opacity: 0.6,
  },
  pager: {
    flex: 1,
  },
  pagerContent: {
    alignItems: 'stretch',
  },
  slide: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: layout.screenPadding + 8,
    paddingBottom: spacing.xxxl,
  },
  iconCircle: {
    width: 132,
    height: 132,
    borderRadius: 66,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.huge,
  },
  title: {
    fontSize: fontSizes.largeTitle,
    lineHeight: 40,
    fontWeight: fontWeights.bold,
    letterSpacing: -0.6,
    textAlign: 'center',
  },
  body: {
    marginTop: spacing.lg,
    maxWidth: 340,
    fontSize: fontSizes.body,
    lineHeight: lineHeights.relaxed,
    fontWeight: fontWeights.regular,
    textAlign: 'center',
  },
  footer: {
    paddingHorizontal: layout.screenPadding,
    paddingTop: spacing.lg,
    gap: spacing.xl,
  },
  dots: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  dotHit: {
    minHeight: minTouchTarget,
    minWidth: minTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    height: 8,
    borderRadius: radius.pill,
  },
});
