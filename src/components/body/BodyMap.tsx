import * as Haptics from 'expo-haptics';
import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Animated,
  Easing,
  StyleSheet,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import Body from 'react-native-body-highlighter';
import type { ExtendedBodyPart, Slug } from 'react-native-body-highlighter';

import { useReduceMotion } from '@/components/ui/useReduceMotion';
import {
  DECORATIVE_SLUGS,
  MUSCLES,
  isMuscleSlug,
  musclesForView,
  type BodySide,
  type MuscleSlug,
} from '@/domain/muscles';
import {
  LEVEL_COLORS,
  type ColorMode,
  type MuscleActivity,
  type MuscleLevel,
  type MuscleStatusSnapshot,
} from '@/domain/muscleStatus';
import { durations, spacing, useTheme } from '@/theme';

export type { BodySide };

/**
 * The part of a snapshot {@link levelForMuscle} needs.
 *
 * Deliberately looser than `MuscleStatusSnapshot.bySlug`: a snapshot persisted
 * by an older build and rehydrated from JSON can genuinely arrive with a slug
 * missing, and the lookup below has to survive that. A real snapshot is
 * assignable to this type, so component callers are unaffected.
 */
export interface MuscleActivityLookup {
  bySlug: Partial<Record<MuscleSlug, MuscleActivity>>;
}

export interface BodyMapProps {
  /** Current state of all 16 muscles; drives every path colour. */
  status: MuscleStatusSnapshot;
  /** Which silhouette to draw. */
  side: BodySide;
  /** Figure geometry only — the slug vocabulary is identical. Default `'male'`. */
  gender?: 'male' | 'female';
  /**
   * Which question the colours answer. It does not change them (the snapshot
   * already holds the level for the chosen mode) but it does change the spoken
   * description. Default `'volume'`.
   */
  mode?: ColorMode;
  /** Invoked with the pressed muscle. Decorative parts are filtered out. */
  onMusclePress?: (slug: MuscleSlug) => void;
  /** Requested on-screen height of the figure in points. Default `340`. */
  height?: number;
  /** Cross-fade the figure when `status` changes. Default `true`. */
  animated?: boolean;
}

/**
 * Height of the library's SVG wrapper at `scale` 1 — `SvgMaleWrapper` and
 * `SvgFemaleWrapper` both hardcode `height={400 * scale}`.
 */
const NATIVE_HEIGHT = 400;
/** Width of the same wrapper at `scale` 1 (`width={200 * scale}`). */
const NATIVE_WIDTH = 200;

/** Smallest scale we will draw at — below this the paths stop reading. */
const MIN_SCALE = 0.5;
/** Largest scale we will draw at — keeps the figure from ballooning on tablets. */
const MAX_SCALE = 3;

/** Default requested height, matching the Home card's vertical rhythm. */
const DEFAULT_HEIGHT = 340;

/** Opacity the cross-fade restarts from on every status change. */
const FADE_FROM = 0.85;

/**
 * Works out the library's `scale` argument so the figure fills the requested
 * height without ever overflowing the card width.
 *
 * The wrapper always draws a fixed 200 x 400 point box, so:
 *
 *   byHeight = requestedHeight / 400   → 400 * byHeight = the height asked for
 *   byWidth  = measuredWidth  / 200    → 200 * byWidth <= the width available
 *   scale    = clamp(min(byHeight, byWidth), MIN_SCALE, MAX_SCALE)
 *
 * `measuredWidth` is 0 on the first layout pass; the width term is then skipped
 * so the figure never renders at a squashed guess before `onLayout` reports the
 * real width. The clamp is what guarantees the drawing cannot overflow the card
 * (a tiny height would otherwise shrink it to an unreadable smear, a huge one
 * would grow past the surface).
 */
export function bodyMapScale(requestedHeight: number, measuredWidth: number): number {
  const byHeight = requestedHeight / NATIVE_HEIGHT;
  const byWidth = measuredWidth > 0 ? measuredWidth / NATIVE_WIDTH : Number.POSITIVE_INFINITY;
  const raw = Math.min(byHeight, byWidth);
  if (!Number.isFinite(raw) || raw <= 0) return MIN_SCALE;
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, raw));
}

/**
 * Level of one muscle, defaulting to `0` (grey, "no data") when the snapshot is
 * missing that slug. Every colour decision in this file goes through here, so a
 * half-built snapshot degrades to an all-grey body instead of throwing.
 */
export function levelForMuscle(status: MuscleActivityLookup, slug: MuscleSlug): MuscleLevel {
  return status.bySlug[slug]?.level ?? 0;
}

/**
 * Narrows a press payload to one of our 16 scored slugs.
 *
 * Exported because this guard is the whole safety story of the press path: the
 * library hands back whatever `slug` the pressed SVG part declares, which
 * includes the seven decorative landmarks (`head`, `hair`, `neck`, …) and could
 * include anything a stale `data` entry carried. Only the result of this
 * function is ever allowed to reach `onMusclePress`.
 */
export function resolvePressedMuscle(part: { slug?: string }): MuscleSlug | undefined {
  const slug = part.slug;
  if (slug !== undefined && isMuscleSlug(slug)) return slug;
  return undefined;
}

/**
 * The container-level summary read out by VoiceOver.
 *
 * The library exposes no per-path labels — the male front silhouette alone is
 * 58 anonymous `<Path>`s across 12 slugs — so a single sentence about the whole
 * drawing is the only honest description, and it explicitly points at the list
 * for the details.
 */
export function bodyMapAccessibilityLabel(side: BodySide, mode: ColorMode): string {
  const view = side === 'front' ? 'front view' : 'back view';
  const metric = mode === 'recency' ? 'time since each muscle was trained' : 'weekly volume';
  return (
    `Muscle map, ${view}. ${MUSCLES.length} muscle groups, shaded by ${metric}. ` +
    'Use the list below for details.'
  );
}

/**
 * The anatomy widget: one front or back silhouette, every muscle painted with
 * the level colour of the current snapshot.
 *
 * LIBRARY CONTRACT (measured in `bodyHighlighter.probe.test.tsx`, never assumed):
 *  - `data` must carry an entry for *every* muscle of the rendered view. A slug
 *    omitted from `data` falls back to the asset's own hardcoded grey, and
 *    `defaultFill` does not rescue it — `defaultFill` only reaches slugs that
 *    are present in `data`.
 *  - Colour is driven by `data[].color`, not `intensity`. `intensity` is a
 *    1-based index into the `colors` array, so our level 0 would have to become
 *    index 1 and every level would shift by one; `color` has no such offset and
 *    is the highest-priority channel after `styles.fill`.
 *  - Per-path colour interpolation is impossible (the library owns the paths),
 *    so the only honest transition is a cross-fade of the whole figure.
 */
function BodyMapComponent({
  status,
  side,
  gender = 'male',
  mode = 'volume',
  onMusclePress,
  height = DEFAULT_HEIGHT,
  animated = true,
}: BodyMapProps) {
  const theme = useTheme();
  const { reduceMotion } = useReduceMotion();

  const [measuredWidth, setMeasuredWidth] = useState(0);
  // The fade driver is created once through a lazy state initialiser, so it is
  // a stable, render-safe value rather than a ref read during render.
  const [fade] = useState(() => new Animated.Value(1));

  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    setMeasuredWidth(event.nativeEvent.layout.width);
  }, []);

  /**
   * One entry per muscle the current view can actually draw.
   *
   * Built from `musclesForView(side)` rather than from `status.bySlug`, so the
   * emitted slugs are exactly the ones the asset contains and no slug is ever
   * dropped — a dropped slug would render in the library's asset grey instead
   * of our palette.
   */
  const data = useMemo<ExtendedBodyPart[]>(
    () =>
      musclesForView(side).map((slug) => ({
        slug,
        color: LEVEL_COLORS[levelForMuscle(status, slug)],
      })),
    [side, status],
  );

  // The seven landmarks exist only so the figure reads as a human body. They are
  // hidden rather than filled, so the map shows muscle anatomy and nothing else.
  // Copied because the library types `hiddenParts` as a mutable `Slug[]`.
  const hiddenParts = useMemo<Slug[]>(() => [...DECORATIVE_SLUGS], []);

  const handleBodyPartPress = useCallback(
    (part: ExtendedBodyPart) => {
      const slug = resolvePressedMuscle(part);
      if (slug === undefined) return;
      Haptics.selectionAsync().catch(() => {
        /* ignore — haptics unavailable (simulator, web, low power) */
      });
      onMusclePress?.(slug);
    },
    [onMusclePress],
  );

  const shouldAnimate = animated && !reduceMotion;

  /**
   * A cheap fingerprint of the colours on screen.
   *
   * The fade must replay when the *picture* changes, not whenever the parent
   * happens to hand down a new snapshot object. Deriving the effect's dependency
   * from the levels themselves keeps an unrelated re-render from flashing the
   * figure for no reason.
   */
  const levelSignature = useMemo(
    () => musclesForView(side).map((slug) => levelForMuscle(status, slug)).join(''),
    [side, status],
  );

  // A status change re-paints the whole silhouette in one frame. Since the
  // library gives us no per-path handle, the transition is a short opacity ramp
  // (0.85 → 1) over the new colours rather than an interpolated colour sweep.
  // `levelSignature` is intentionally a dependency without being read in the
  // body: changing it *is* the trigger (see the fingerprint above).
  useEffect(() => {
    if (!shouldAnimate) {
      fade.setValue(1);
      return;
    }
    fade.setValue(FADE_FROM);
    const animation = Animated.timing(fade, {
      toValue: 1,
      duration: durations.fast,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    });
    animation.start();
    return () => {
      animation.stop();
    };
  }, [shouldAnimate, fade, levelSignature]);

  const scale = bodyMapScale(height, measuredWidth);

  return (
    // The SVG paths are unlabelled to a screen reader, so the drawing container
    // is hidden from assistive tech and one summary label sits on the wrapper
    // instead of a dozen anonymous paths.
    <View style={styles.container} onLayout={handleLayout} accessible={false}>
      <Animated.View
        accessible
        accessibilityRole="image"
        accessibilityLabel={bodyMapAccessibilityLabel(side, mode)}
        style={[
          styles.canvas,
          { height: NATIVE_HEIGHT * scale, opacity: fade },
        ]}
      >
        <Body
          data={data}
          side={side}
          gender={gender}
          scale={scale}
          border={theme.colors.borderStrong}
          defaultFill={theme.colors.surfaceSunken}
          hiddenParts={hiddenParts}
          onBodyPartPress={handleBodyPartPress}
        />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  canvas: {
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: spacing.xs,
  },
});

export const BodyMap = memo(BodyMapComponent);
