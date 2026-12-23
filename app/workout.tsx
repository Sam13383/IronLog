/**
 * Live workout logger.
 *
 * The screen is a thin render of the draft held by `useActiveWorkout()`: every
 * control writes straight into the store, so nothing here duplicates state and
 * the draft survives navigation (opening the exercise picker, backgrounding the
 * app, ...). The only local state is presentational — the ticking clock, the
 * inline title editor, the sheets and the "last time" cache.
 *
 * Performance: `SetRow` and `ExerciseCard` are memoised and receive the store's
 * action *functions* directly. Those are module-level constants, so their
 * identity is stable and a stepper press only re-renders the card that owns the
 * changed set.
 */

import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Easing,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type AccessibilityActionEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CheckIcon, ChevronRightIcon, PlusIcon, LayersIcon, RefreshIcon, TrashIcon, TrophyIcon, XIcon } from '@/components/icons';
import { PlateCalculatorSheet } from '@/components/workout/PlateCalculatorSheet';
import {
  Button,
  Card,
  FadeIn,
  GlassSurface,
  ProgressRing,
  SectionHeader,
  Sheet,
} from '@/components/ui';
import { useReduceMotion } from '@/components/ui/useReduceMotion';
import { personalRecordRepository, sessionRepository } from '@/data/repositories';
import {
  computeHistoricalBestByExercise,
  extractPreviousSetsByExercise,
  isLivePersonalRecord,
  type ExerciseHistoricalBest,
  type LivePRKind,
  type PreviousSetHint,
} from '@/domain/workoutInsights';
import {
  WORKOUT_TEMPLATES,
  buildRepeatLastWorkoutPlan,
  resolveTemplatePlan,
  type WorkoutTemplate,
} from '@/domain/workoutTemplates';
import { resolveMuscleTargets, type MuscleTarget } from '@/domain/exerciseMuscles';
import { MUSCLES, type MuscleSlug } from '@/domain/muscles';
import { MUSCLE_GROUPS, type MuscleGroup, type WorkoutSession , type PersonalRecord } from '@/domain/types';
import {
  useActiveWorkout,
  useExercises,
  useRestTimer,
  useSettings,
  type ActiveWorkoutStore,
  type DraftExercise,
  type DraftSet,
} from '@/features';
import { formatDuration } from '@/lib/dates';
import {
  displayWeightFromKg,
  formatWeightWithUnit,
  toKgFromDisplay,
  type WeightUnit,
} from '@/lib/units';
import {
  fontFamily,
  fontSizes,
  fontWeights,
  layout,
  lineHeights,
  minTouchTarget,
  radius,
  spacing,
  tabularNums,
  useTheme,
} from '@/theme';

/** RPE values the pill cycles through, in order. */
const RPE_CYCLE = [6, 7, 8, 9, 10];

/** Upper bounds handed to the two steppers (display units for weight). */
const REPS_MAX = 100;
const WEIGHT_MAX_KG = 500;

/** How long the discard button stays armed, in milliseconds. */
const DISCARD_CONFIRM_MS = 3000;

/** Height of the floating rest bar, used to clear it in the scroll padding. */
const REST_BAR_HEIGHT = 72;

/** Extra scroll padding while the rest bar is visible. */

/** Delay before a long-press on a set row deletes it. */
const LONG_PRESS_MS = 400;

/** Accessibility action exposed on the set number for VoiceOver users. */
const REMOVE_ACTION = [{ name: 'remove', label: 'Remove set' }];

// ---------------------------------------------------------------------------
// Muscle targeting constants
// ---------------------------------------------------------------------------

/**
 * How many muscle labels the exercise card's tag line shows before collapsing
 * the tail into `+N`. Four fits on one line at the card's inner width even with
 * the longest labels ("Trapezius", "Quadriceps"), so it never wraps mid-card.
 */
const CARD_MUSCLE_LABELS_MAX = 4;

/** How many muscle labels the post-set confirmation banner names. */
const HIT_BANNER_LABELS_MAX = 5;

/**
 * How many distinct trained muscles the header summary line names. Five keeps
 * the line at a single row above the scroll view; the rest become `+N`.
 */
const HEADER_MUSCLES_MAX = 5;

/** How long the "Hit: …" confirmation stays visible, in milliseconds. */
const HIT_BANNER_MS = 2200;

/** Opacity ramp of the banner, in milliseconds. Both directions use this. */
const HIT_BANNER_FADE_MS = 160;

/** Slug → display label, resolved once. `MUSCLES` is static module data. */
const MUSCLE_LABELS: Map<MuscleSlug, string> = new Map(
  MUSCLES.map((muscle) => [muscle.slug, muscle.label] as const),
);

/**
 * Index of every slug in `MUSCLES`, used to keep derived muscle lists in the
 * taxonomy's stable order (core → upper → lower) instead of hit order.
 */
const MUSCLE_ORDER: Map<MuscleSlug, number> = new Map(
  MUSCLES.map((muscle, index) => [muscle.slug, index] as const),
);

/** Display label of one muscle slug, falling back to the raw slug. */
function muscleLabel(slug: MuscleSlug): string {
  return MUSCLE_LABELS.get(slug) ?? slug;
}

/** One capped label on a muscle line, plus whether it is a primary target. */
interface MuscleLineLabel {
  label: string;
  isPrimary: boolean;
}

/** A muscle line split into what fits and how many labels were left out. */
interface MuscleLine {
  /** At most the cap's worth of labels, primary movers first. */
  shown: MuscleLineLabel[];
  /** How many labels did not fit, rendered as `+N`. */
  overflow: number;
}

/**
 * Splits an exercise's target list into primary and secondary slug groups,
 * then caps the combined list.
 *
 * Primary slugs come first (in `MUSCLES` order), then secondary ones, so the
 * card paints the two groups differently while rendering one " · "-joined line.
 * `resolveMuscleTargets` happens to return primary entries before secondary
 * ones for the seeded library, but the group fallback is all-primary, so the
 * split is derived from `weight` rather than from position. A duplicated slug
 * keeps its strongest weight, mirroring `collapseTargetWeights`.
 */
function buildMuscleLine(
  targets: readonly MuscleTarget[],
  max: number,
): { line: MuscleLine; allSlugs: MuscleSlug[]; primarySlugs: MuscleSlug[] } {
  const weights = new Map<MuscleSlug, number>();
  for (const target of targets) {
    const previous = weights.get(target.slug);
    if (previous === undefined || target.weight > previous) {
      weights.set(target.slug, target.weight);
    }
  }

  const allSlugs = Array.from(weights.keys()).sort(
    (a, b) => (MUSCLE_ORDER.get(a) ?? 0) - (MUSCLE_ORDER.get(b) ?? 0),
  );
  const primarySlugs = allSlugs.filter((slug) => (weights.get(slug) ?? 0) >= 1);
  // Rank by weight, then by taxonomy order: a stable, human-sensible ordering
  // where the prime movers are never the ones hidden behind "+N".
  const ranked = [...primarySlugs, ...allSlugs.filter((slug) => !primarySlugs.includes(slug))];

  const labels: MuscleLineLabel[] = ranked.map((slug) => ({
    label: muscleLabel(slug),
    isPrimary: primarySlugs.includes(slug),
  }));

  return {
    line: {
      shown: labels.slice(0, max),
      overflow: Math.max(0, labels.length - max),
    },
    allSlugs,
    primarySlugs,
  };
}

/**
 * Precomputed muscle targeting for one exercise id.
 *
 * Built once per exercise library (`useMemo` in the screen) so a stepper press
 * never re-resolves `SEED_EXERCISE_MUSCLES` / `MUSCLE_GROUP_TO_SLUGS` for 40
 * exercises on every render.
 */
interface ExerciseMuscles {
  /** All slugs the exercise targets, primary and secondary, in `MUSCLES` order. */
  allSlugs: MuscleSlug[];
  /** Primary-only slugs, in `MUSCLES` order. */
  primarySlugs: MuscleSlug[];
  /** Capped labels for the card header line. */
  line: MuscleLine;
}

/** Display label of a muscle group, sourced from the domain's ordered list. */
function muscleGroupLabel(group: MuscleGroup | undefined): string | undefined {
  if (group === undefined) return undefined;
  const match = MUSCLE_GROUPS.find((entry) => entry.value === group);
  return match ? match.label : undefined;
}

/** Next RPE in the cycle: 6 → 7 → 8 → 9 → 10 → unset. */
function nextRpe(current: number | undefined): number | undefined {
  if (current === undefined) return RPE_CYCLE[0];
  const index = RPE_CYCLE.indexOf(current);
  if (index === -1) return RPE_CYCLE[0];
  if (index === RPE_CYCLE.length - 1) return undefined;
  return RPE_CYCLE[index + 1];
}

/** Whole seconds since an ISO timestamp, floored at zero. */
function elapsedSince(startedAtISO: string, nowMs: number): number {
  const startedMs = new Date(startedAtISO).getTime();
  if (!Number.isFinite(startedMs)) return 0;
  return Math.max(0, Math.round((nowMs - startedMs) / 1000));
}

/**
 * Formats a stored kg weight for the "last time" line: one decimal only when
 * the converted value actually has one, so `80` never renders as `80.0`.
 */
function formatWeightCompact(kg: number, unit: WeightUnit): string {
  const display = displayWeightFromKg(kg, unit, 1);
  const decimals = Number.isInteger(display) ? 0 : 1;
  return formatWeightWithUnit(kg, unit, decimals);
}

/**
 * One-line summary of the last time an exercise was performed, using its
 * heaviest completed working set. Returns `undefined` when there is no history.
 */
function describeLastTime(
  session: WorkoutSession | undefined,
  exerciseId: string,
  unit: WeightUnit,
): string | undefined {
  if (!session) return undefined;
  const sets = session.sets.filter((set) => set.exerciseId === exerciseId);
  if (sets.length === 0) return undefined;

  const working = sets.filter((set) => set.isDone && !set.isWarmup);
  const pool = working.length > 0 ? working : sets;
  let best = pool[0];
  for (const candidate of pool) {
    if (candidate.weightKg > best.weightKg) best = candidate;
  }
  return `Last time: ${formatWeightCompact(best.weightKg, unit)} × ${best.reps}`;
}

/** Total volume of the completed working sets in the draft. */
function draftVolumeKg(exercises: DraftExercise[]): number {
  let total = 0;
  for (const exercise of exercises) {
    for (const set of exercise.sets) {
      if (!set.isDone || set.isWarmup) continue;
      if (set.reps <= 0 || set.weightKg <= 0) continue;
      total += set.reps * set.weightKg;
    }
  }
  return total;
}

interface SetRowProps {
  exerciseId: string;
  set: DraftSet;
  setNumber: number;
  unit: WeightUnit;
  previousSet?: PreviousSetHint;
  livePr?: LivePRKind | null;
  /**
   * Called with the exercise's primary slugs when this row's done-toggle
   * completes a set. A stable callback from the screen; `SetRow` never resolves
   * muscles itself, so it stays a pure presentational leaf.
   */
  onSetCompleted: (exerciseId: string) => void;
  updateSet: ActiveWorkoutStore['updateSet'];
  toggleSetDone: ActiveWorkoutStore['toggleSetDone'];
  removeSet: ActiveWorkoutStore['removeSet'];
}

/**
 * One editable set rendered as a flat, airy table row with hairline dividers:
 *   Line 1: SET badge | PREV hint | KG input | REPS input | Done checkmark
 *   Line 2: Quiet inline utility strip (W, RPE, live PR badge, subtle remove)
 */
const SetRow = memo(function SetRow({
  exerciseId,
  set,
  setNumber,
  unit,
  previousSet,
  livePr,
  onSetCompleted,
  updateSet,
  toggleSetDone,
  removeSet,
}: SetRowProps) {
  const theme = useTheme();
  const { colors } = theme;

  const isDone = set.isDone;
  const isWarmup = set.isWarmup;

  const weightDisplay = displayWeightFromKg(set.weightKg, unit, 1);
  const weightMax = displayWeightFromKg(WEIGHT_MAX_KG, unit, 1);

  const [weightDraft, setWeightDraft] = useState<string | null>(null);
  const [repsDraft, setRepsDraft] = useState<string | null>(null);

  const weightText = weightDraft ?? (weightDisplay === 0 ? '' : String(weightDisplay));
  const repsText = repsDraft ?? (set.reps === 0 ? '' : String(set.reps));

  const handleWeightFocus = useCallback(() => {
    setWeightDraft(weightDisplay === 0 ? '' : String(weightDisplay));
  }, [weightDisplay]);

  const handleWeightTextChange = useCallback(
    (raw: string) => {
      const normalized = raw.replace(',', '.');
      setWeightDraft(normalized);
      if (normalized.trim() === '') {
        updateSet(exerciseId, set.id, { weightKg: 0 });
        return;
      }
      const parsed = Number.parseFloat(normalized);
      if (Number.isFinite(parsed) && parsed >= 0) {
        const clamped = Math.min(weightMax, Math.round(parsed * 10) / 10);
        updateSet(exerciseId, set.id, { weightKg: toKgFromDisplay(clamped, unit) });
      }
    },
    [exerciseId, set.id, unit, updateSet, weightMax],
  );

  const handleWeightBlur = useCallback(() => {
    setWeightDraft(null);
  }, []);

  const handleRepsFocus = useCallback(() => {
    setRepsDraft(set.reps === 0 ? '' : String(set.reps));
  }, [set.reps]);

  const handleRepsTextChange = useCallback(
    (raw: string) => {
      const digits = raw.replace(/[^0-9]/g, '');
      setRepsDraft(digits);
      if (digits === '') {
        updateSet(exerciseId, set.id, { reps: 0 });
        return;
      }
      const parsed = Number.parseInt(digits, 10);
      if (Number.isFinite(parsed) && parsed >= 0) {
        updateSet(exerciseId, set.id, { reps: Math.min(REPS_MAX, parsed) });
      }
    },
    [exerciseId, set.id, updateSet],
  );

  const handleRepsBlur = useCallback(() => {
    setRepsDraft(null);
  }, []);

  const handleCycleRpe = useCallback(() => {
    updateSet(exerciseId, set.id, { rpe: nextRpe(set.rpe) });
  }, [exerciseId, set.id, set.rpe, updateSet]);

  const handleToggleWarmup = useCallback(() => {
    updateSet(exerciseId, set.id, { isWarmup: !isWarmup });
  }, [exerciseId, isWarmup, set.id, updateSet]);

  const handleToggleDone = useCallback(() => {
    const wasWarmup = set.isWarmup;
    const nowDone = toggleSetDone(exerciseId, set.id);
    if (nowDone) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {
        /* ignore - haptics unavailable (simulator, web, low power mode) */
      });
      if (!wasWarmup) onSetCompleted(exerciseId);
    }
  }, [exerciseId, onSetCompleted, set.id, set.isWarmup, toggleSetDone]);

  const handleRemove = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {
      /* ignore - haptics unavailable */
    });
    removeSet(exerciseId, set.id);
  }, [exerciseId, set.id, removeSet]);

  const handleAccessibilityAction = useCallback(
    (event: AccessibilityActionEvent) => {
      if (event.nativeEvent.actionName === 'remove') {
        handleRemove();
      }
    },
    [handleRemove],
  );

  const rpeLabel = set.rpe === undefined ? 'RPE' : `RPE ${set.rpe}`;
  const doneBg =
    theme.mode === 'dark'
      ? 'rgba(249, 115, 22, 0.08)'
      : 'rgba(194, 65, 12, 0.06)';

  const prevLabel =
    previousSet && !isWarmup
      ? `${formatWeightCompact(previousSet.weightKg, unit)} × ${previousSet.reps}`
      : '—';

  return (
    <Pressable
      accessible={false}
      onLongPress={handleRemove}
      delayLongPress={LONG_PRESS_MS}
      style={[
        styles.setRow,
        { borderTopColor: colors.border },
        isDone && {
          backgroundColor: doneBg,
          borderLeftWidth: 3,
          borderLeftColor: colors.accent,
        },
      ]}
    >
      <View style={styles.setMainRow}>
        <View
          style={[
            styles.setNumberCell,
            isWarmup && { backgroundColor: colors.accentMuted },
          ]}
        >
          <Text
            accessibilityLabel={`Set ${setNumber}${isWarmup ? ', warmup' : ''}`}
            accessibilityActions={REMOVE_ACTION}
            onAccessibilityAction={handleAccessibilityAction}
            style={[
              styles.setNumber,
              { color: isWarmup ? colors.accent : colors.textSecondary },
            ]}
          >
            {isWarmup ? 'W' : setNumber}
          </Text>
        </View>

        <View style={styles.prevCell}>
          <Text
            numberOfLines={1}
            style={[styles.prevHint, { color: colors.textMuted }]}
          >
            {prevLabel}
          </Text>
        </View>

        <TextInput
          value={weightText}
          onChangeText={handleWeightTextChange}
          onFocus={handleWeightFocus}
          onBlur={handleWeightBlur}
          keyboardType="decimal-pad"
          placeholder="0"
          placeholderTextColor={colors.textMuted}
          selectTextOnFocus
          accessibilityLabel={`weight of set ${setNumber}`}
          style={[
            styles.numInput,
            styles.weightInput,
            {
              color: colors.text,
              backgroundColor: colors.surfaceSunken,
              borderColor: weightDraft !== null ? colors.accent : colors.border,
            },
          ]}
        />

        <TextInput
          value={repsText}
          onChangeText={handleRepsTextChange}
          onFocus={handleRepsFocus}
          onBlur={handleRepsBlur}
          keyboardType="number-pad"
          placeholder="0"
          placeholderTextColor={colors.textMuted}
          selectTextOnFocus
          accessibilityLabel={`reps of set ${setNumber}`}
          style={[
            styles.numInput,
            styles.repsInput,
            {
              color: colors.text,
              backgroundColor: colors.surfaceSunken,
              borderColor: repsDraft !== null ? colors.accent : colors.border,
            },
          ]}
        />

        <Pressable
          accessibilityRole="checkbox"
          accessibilityLabel={`Mark set ${setNumber} as done`}
          accessibilityState={{ checked: isDone }}
          onPress={handleToggleDone}
          hitSlop={4}
          style={({ pressed }) => [
            styles.doneToggle,
            {
              backgroundColor: isDone ? colors.accent : 'transparent',
              borderColor: isDone ? colors.accent : colors.borderStrong,
            },
            pressed && styles.pressed,
          ]}
        >
          <CheckIcon
            size={18}
            color={isDone ? colors.onAccent : colors.borderStrong}
            strokeWidth={2.2}
          />
        </Pressable>
      </View>

      <View style={styles.setAuxRow}>
        <Pressable
          accessibilityRole="switch"
          accessibilityLabel="Warmup set"
          accessibilityState={{ checked: isWarmup }}
          onPress={handleToggleWarmup}
          hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
          style={[
            styles.auxPill,
            {
              backgroundColor: isWarmup ? colors.accentMuted : 'transparent',
              borderColor: isWarmup ? colors.accent : colors.border,
            },
          ]}
        >
          <Text
            style={[
              styles.auxPillLabel,
              { color: isWarmup ? colors.accent : colors.textMuted },
            ]}
          >
            W
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            set.rpe === undefined ? 'RPE not set' : `RPE ${set.rpe}, tap to change`
          }
          accessibilityState={{ selected: set.rpe !== undefined }}
          onPress={handleCycleRpe}
          hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
          style={[
            styles.auxPill,
            {
              backgroundColor:
                set.rpe === undefined ? 'transparent' : colors.accentMuted,
              borderColor: set.rpe === undefined ? colors.border : colors.accent,
            },
          ]}
        >
          <Text
            style={[
              styles.auxPillLabel,
              {
                color: set.rpe === undefined ? colors.textMuted : colors.accent,
                ...tabularNums,
              },
            ]}
          >
            {rpeLabel}
          </Text>
        </Pressable>

        {livePr ? (
          <View
            accessible
            accessibilityLabel={
              livePr === 'weight'
                ? 'New weight personal record'
                : 'New estimated 1RM personal record'
            }
            style={[styles.livePrBadge, { backgroundColor: colors.accent }]}
          >
            <TrophyIcon size={10} color={colors.onAccent} />
            <Text style={[styles.livePrText, { color: colors.onAccent }]}>
              {livePr === 'weight' ? 'NEW PR' : '1RM PR'}
            </Text>
          </View>
        ) : null}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Remove set ${setNumber}`}
          onPress={handleRemove}
          hitSlop={8}
          style={({ pressed }) => [
            styles.auxPill,
            {
              backgroundColor: 'transparent',
              borderColor: colors.border,
            },
            pressed && styles.pressed,
          ]}
        >
          <TrashIcon size={12} color={colors.textMuted} />
        </Pressable>

        <View style={styles.metaSpacer} />
      </View>
    </Pressable>
  );
});
interface ExerciseCardProps {
  exercise: DraftExercise;
  name: string;
  groupLabel?: string;
  lastTime?: string;
  previousSets?: PreviousSetHint[];
  historicalBest?: ExerciseHistoricalBest;
  unit: WeightUnit;
  /**
   * Precomputed muscle targeting for this exercise, resolved once for the whole
   * library by the screen. `undefined` while the library is still loading or
   * when the exercise was deleted — the card then renders no muscle line.
   */
  muscles: ExerciseMuscles | undefined;
  onRequestRemove: (exerciseId: string) => void;
  onSetCompleted: (exerciseId: string) => void;
  addSet: ActiveWorkoutStore['addSet'];
  updateSet: ActiveWorkoutStore['updateSet'];
  toggleSetDone: ActiveWorkoutStore['toggleSetDone'];
  removeSet: ActiveWorkoutStore['removeSet'];
  duplicateSet: ActiveWorkoutStore['duplicateSet'];
}

/**
 * The `Chest · Triceps · Deltoids` line under an exercise name.
 *
 * Primary slugs render in the accent colour, secondary ones in muted grey, all
 * on one `·`-joined line so the card header gains a single row. The cap is
 * applied to the combined list, so the `+N` count is honest about everything
 * that did not fit rather than about one group.
 *
 * This line is the persistent signal: the transient banner after a set repeats
 * the same information, so nothing in the feedback depends on catching a
 * 2.2-second animation.
 */
const MuscleTagLine = memo(function MuscleTagLine({
  muscles,
}: {
  muscles: ExerciseMuscles | undefined;
}) {
  const theme = useTheme();
  const { colors } = theme;

  if (muscles === undefined) return null;
  const { line, allSlugs, primarySlugs } = muscles;
  if (line.shown.length === 0) return null;

  const secondarySlugs = allSlugs.filter((slug) => !primarySlugs.includes(slug));
  const spoken = `Primarily targets ${primarySlugs.map(muscleLabel).join(', ')}`;
  const spokenFull =
    secondarySlugs.length === 0
      ? spoken
      : `${spoken}. Also works ${secondarySlugs.map(muscleLabel).join(', ')}`;

  return (
    <Text
      numberOfLines={1}
      accessibilityLabel={spokenFull}
      style={[styles.muscleTag, { color: colors.textMuted }]}
    >
      {line.shown.map((entry, index) => (
        <Text key={entry.label}>
          {index > 0 ? <Text style={styles.muscleTagSeparator}>{' · '}</Text> : null}
          <Text style={{ color: entry.isPrimary ? colors.accent : colors.textMuted }}>
            {entry.label}
          </Text>
        </Text>
      ))}
      {line.overflow > 0 ? (
        <Text style={styles.muscleTagSeparator}>{` +${line.overflow}`}</Text>
      ) : null}
    </Text>
  );
});

/**
 * The transient "Hit: Chest, Triceps" confirmation shown after a set lands.
 *
 * LAYOUT SHIFT: the component is mounted as a sibling of the rest bar inside
 * the single `position: 'absolute'` slot (`styles.overlayLayer`), and it is
 * only rendered while `hitFeedback` is non-null. An absolutely-positioned
 * element sits outside the flow of the set list, so it appearing and
 * disappearing underneath moves nothing. That slot's `bottom` inset is applied
 * unconditionally, so the rest bar keeps identical coordinates whether or not
 * the banner is present, and the banner likewise when rest is inactive.
 *
 * MOTION: a plain `Animated` opacity with `useNativeDriver`, driven by the
 * banner `id` so a repeated identical hit replays the ramp. With Reduce Motion
 * on, the pill simply paints at full opacity — no fade in or out.
 */
const HitBanner = memo(function HitBanner({
  id,
  labels,
}: {
  /** Monotonic id; a change re-triggers the fade even for identical labels. */
  id: number;
  labels: string[];
}) {
  const theme = useTheme();
  const { colors } = theme;
  const { reduceMotion } = useReduceMotion();

  // Lazy initialiser: a stable, render-safe `Animated.Value`.
  const [opacity] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (reduceMotion) {
      opacity.setValue(1);
      return;
    }
    // Ramp in, hold, ramp out — the whole sequence is exactly `HIT_BANNER_MS`
    // long, so the screen's dismissal timer and the visible fade end together
    // and the pill is already at opacity 0 when it leaves the tree.
    opacity.setValue(0);
    const animation = Animated.sequence([
      Animated.timing(opacity, {
        toValue: 1,
        duration: HIT_BANNER_FADE_MS,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.delay(HIT_BANNER_MS - HIT_BANNER_FADE_MS * 2),
      Animated.timing(opacity, {
        toValue: 0,
        duration: HIT_BANNER_FADE_MS,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }),
    ]);
    animation.start();
    return () => {
      animation.stop();
    };
    // `id` is the trigger, not a value read in the body: a new hit must replay
    // the ramp even when the label list is byte-identical.
  }, [id, opacity, reduceMotion]);

  const spoken = `Muscles hit: ${labels.join(', ')}`;

  /**
   * iOS has no live region, so the announcement is posted explicitly. Android
   * is driven by `accessibilityLiveRegion` below — announcing there as well
   * would read the same sentence twice.
   */
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    AccessibilityInfo.announceForAccessibility(spoken);
  }, [id, spoken]);

  return (
    <Animated.View
      // Android announces live-region changes on its own; iOS reads the label
      // when focus lands on it. Both are advisory — the persistent muscle line
      // on each exercise card carries the same fact.
      accessibilityLiveRegion="polite"
      accessible
      accessibilityLabel={spoken}
      accessibilityRole="text"
      pointerEvents="none"
      style={[styles.hitBanner, { opacity, backgroundColor: colors.surfaceElevated, borderColor: colors.accent }]}
    >
      <Text numberOfLines={1} style={[styles.hitBannerText, { color: colors.accent }]}>
        {'Hit: '}
        <Text style={{ color: colors.text }}>{labels.join(', ')}</Text>
      </Text>
    </Animated.View>
  );
});

/** One exercise block: header, last-time hint, column labels and set rows. */
const ExerciseCard = memo(function ExerciseCard({
  exercise,
  name,
  groupLabel,
  lastTime,
  previousSets,
  historicalBest,
  unit,
  muscles,
  onRequestRemove,
  onSetCompleted,
  addSet,
  updateSet,
  toggleSetDone,
  removeSet,
  duplicateSet,
}: ExerciseCardProps) {
  const theme = useTheme();
  const { colors } = theme;
  const exerciseId = exercise.exerciseId;

  const handleAddSet = useCallback(() => {
    addSet(exerciseId);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {
      /* ignore - haptics unavailable */
    });
  }, [addSet, exerciseId]);

  const lastSet = exercise.sets[exercise.sets.length - 1];

  const handleDuplicateLast = useCallback(() => {
    if (!lastSet) return;
    duplicateSet(exerciseId, lastSet.id);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {
      /* ignore - haptics unavailable */
    });
  }, [duplicateSet, exerciseId, lastSet]);

  const handleRemove = useCallback(() => {
    onRequestRemove(exerciseId);
  }, [exerciseId, onRequestRemove]);

  const weightColumnLabel = unit === 'kg' ? 'KG' : 'LBS';

  return (
    <Card style={styles.exerciseCard}>
      <View style={styles.exerciseHeader}>
        <View style={styles.exerciseHeaderText}>
          <Text
            accessibilityRole="header"
            style={[styles.exerciseName, { color: colors.text }]}
          >
            {name}
          </Text>
          {groupLabel ? (
            <View
              style={[
                styles.exerciseGroupPill,
                { backgroundColor: colors.surfaceElevated },
              ]}
            >
              <Text style={[styles.exerciseGroup, { color: colors.textMuted }]}>
                {groupLabel}
              </Text>
            </View>
          ) : null}
          {/*
            Directly under the name (and its coarse-group pill): the muscles this
            movement actually loads. Reads straight from the precomputed map, so
            it costs no lookup on this render.
          */}
          <MuscleTagLine muscles={muscles} />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Remove ${name} from this workout`}
          onPress={handleRemove}
          hitSlop={spacing.sm}
          style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
        >
          <TrashIcon size={18} color={colors.textMuted} />
        </Pressable>
      </View>

      {lastTime ? (
        <Text style={[styles.lastTime, { color: colors.textSecondary }]}>{lastTime}</Text>
      ) : null}

      {exercise.sets.length > 0 ? (
        <View style={styles.columnLabels}>
          <Text style={[styles.columnLabel, styles.setColumnLabel, { color: colors.textMuted }]}>
            SET
          </Text>
          <Text style={[styles.columnLabel, styles.prevColumnLabel, { color: colors.textMuted }]}>
            PREV
          </Text>
          <Text style={[styles.columnLabel, styles.weightColumnLabel, { color: colors.textMuted }]}>
            {weightColumnLabel}
          </Text>
          <Text style={[styles.columnLabel, styles.repsColumnLabel, { color: colors.textMuted }]}>
            REPS
          </Text>
          <Text style={[styles.columnLabel, styles.doneColumnLabel, { color: colors.textMuted }]}>
            ✓
          </Text>
        </View>
      ) : (
        <Text style={[styles.emptyHint, { color: colors.textMuted }]}>
          No sets yet — add one to start logging.
        </Text>
      )}

      {(() => {
        let workingIdx = 0;
        return exercise.sets.map((set, index) => {
          const prevHint = set.isWarmup ? undefined : previousSets?.[workingIdx++];
          const livePr = isLivePersonalRecord(set, historicalBest);
          return (
            <SetRow
              key={set.id}
              exerciseId={exerciseId}
              set={set}
              setNumber={index + 1}
              unit={unit}
              previousSet={prevHint}
              livePr={livePr}
              onSetCompleted={onSetCompleted}
              updateSet={updateSet}
              toggleSetDone={toggleSetDone}
              removeSet={removeSet}
            />
          );
        });
      })()}

      <View style={styles.cardFooter}>
        <Button
          label="Add set"
          onPress={handleAddSet}
          variant="secondary"
          size="md"
          fullWidth
          icon={<PlusIcon size={16} color={colors.text} />}
        />
        <Button
          label="Duplicate last"
          onPress={handleDuplicateLast}
          variant="ghost"
          size="md"
          fullWidth
          disabled={lastSet === undefined}
        />
      </View>
    </Card>
  );
});

/**
 * The live workout route.
 *
 * There is no "start a workout first" gate any more: arriving here is enough.
 * The screen guarantees a draft on mount (and drops it again on the way out
 * when nothing was logged), so the user can never be stopped by a button they
 * have to press before logging anything.
 *
 * Hooks are all called before the "draft not created yet" early return, so the
 * screen can safely render for the single frame in which the store is still
 * idle.
 */
export default function WorkoutScreen() {
  const theme = useTheme();
  const { colors } = theme;
  const insets = useSafeAreaInsets();

  const { settings } = useSettings();
  const unit = settings.weightUnit;

  const {
    workout,
    start,
    discard,
    discardIfEmpty,
    removeExercise,
    addSet,
    updateSet,
    removeSet,
    duplicateSet,
    toggleSetDone,
    setTitle,
    loadPlan,
    setNotes,
    finish,
  } = useActiveWorkout();

  const rest = useRestTimer();
  const { getById, exercises: exerciseLibrary } = useExercises();

  // ---- Guaranteed draft ---------------------------------------------------
  /**
   * The screen never asks the user to start: if the store is idle, a draft is
   * created here.
   *
   * `start()` *replaces* whatever is in the store, so it must only run while
   * the store is empty — a live session opened from the banner, the picker or a
   * deep link is continued, never reset. `isIdle` (rather than `workout`) is the
   * dependency the effect reads, which also keeps an unrelated re-render from
   * touching the store.
   *
   * The ref guard keeps React 19 StrictMode's double-invoked effect from
   * creating two drafts; the cleanup resets it, so after the rehearsal's
   * unmount cleanup has discarded the empty draft the guarded body can create
   * another one.
   */
  const draftEnsured = useRef(false);
  const isIdle = workout === null;

  useEffect(() => {
    if (!draftEnsured.current && isIdle) {
      draftEnsured.current = true;
      start();
    }
    return () => {
      draftEnsured.current = false;
    };
  }, [isIdle, start]);

  /**
   * Leaving the screen drops a draft the user never touched, so merely opening
   * the logger (or a stray tap on "Start workout") does not leave a phantom
   * session behind. The store decides what "untouched" means: an empty draft is
   * discarded, a draft with an exercise block survives — that is real work,
   * even before the first set exists.
   *
   * The dependency is a stable module-level action, so this is an unmount
   * cleanup and never re-runs on a render.
   */
  useEffect(
    () => () => {
      discardIfEmpty();
    },
    [discardIfEmpty],
  );

  // ---- Muscle targeting ---------------------------------------------------
  /**
   * Slug lookup per exercise id, resolved exactly once per library version.
   *
   * This screen re-renders on every stepper press and once a second while the
   * clock runs, so `resolveMuscleTargets` must never be called from the render
   * loop: `getById` is a linear scan over ~40 exercises and the resolver also
   * allocates. The map is keyed by exercise id and rebuilt only when the
   * library array identity changes (a create/edit/delete elsewhere).
   */
  const musclesByExerciseId = useMemo(() => {
    const map = new Map<string, ExerciseMuscles>();
    for (const exercise of exerciseLibrary) {
      const { line, allSlugs, primarySlugs } = buildMuscleLine(
        resolveMuscleTargets(exercise),
        CARD_MUSCLE_LABELS_MAX,
      );
      map.set(exercise.id, { line, allSlugs, primarySlugs });
    }
    return map;
  }, [exerciseLibrary]);

  // ---- Clock --------------------------------------------------------------
  // Derived from the draft's absolute `startedAt` on every tick, so a dropped
  // frame or a backgrounded app can never make the elapsed time drift. The
  // state holds the sampled wall-clock time and is only written from the
  // interval callback (never synchronously from the effect body).
  const startedAt = workout?.startedAt;
  const hasStartedWorkout = (workout?.exercises.length ?? 0) > 0;
  const [clockMs, setClockMs] = useState(() => Date.now());

  useEffect(() => {
    if (startedAt === undefined || !hasStartedWorkout) return;
    const immediate = setTimeout(() => setClockMs(Date.now()), 0);
    const interval = setInterval(() => {
      setClockMs(Date.now());
    }, 1000);
    return () => {
      clearTimeout(immediate);
      clearInterval(interval);
    };
  }, [startedAt, hasStartedWorkout]);

  const elapsedSeconds =
    !hasStartedWorkout || startedAt === undefined ? 0 : elapsedSince(startedAt, clockMs);

  // ---- Title editing ------------------------------------------------------
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');

  const handleStartTitleEdit = useCallback(() => {
    setTitleDraft(workout?.title ?? '');
    setEditingTitle(true);
  }, [workout?.title]);

  const handleCommitTitle = useCallback(() => {
    setEditingTitle(false);
    setTitle(titleDraft.trim());
  }, [setTitle, titleDraft]);

  // ---- Sheets -------------------------------------------------------------
  const [finishSheetVisible, setFinishSheetVisible] = useState(false);
  const [plateSheetVisible, setPlateSheetVisible] = useState(false);
  const [removeTargetId, setRemoveTargetId] = useState<string | null>(null);
  const [removeTargetName, setRemoveTargetName] = useState('');
  const [finishing, setFinishing] = useState(false);
  const [finishError, setFinishError] = useState<string | undefined>(undefined);
  const [discardArmed, setDiscardArmed] = useState(false);
  const discardTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearDiscardTimer = useCallback(() => {
    if (discardTimer.current !== null) {
      clearTimeout(discardTimer.current);
      discardTimer.current = null;
    }
  }, []);

  useEffect(() => clearDiscardTimer, [clearDiscardTimer]);

  const closeFinishSheet = useCallback(() => {
    clearDiscardTimer();
    setDiscardArmed(false);
    setFinishError(undefined);
    setFinishSheetVisible(false);
  }, [clearDiscardTimer]);

  const handleOpenFinishSheet = useCallback(() => {
    setFinishError(undefined);
    setDiscardArmed(false);
    setFinishSheetVisible(true);
  }, []);

  // ---- Last-time hints ----------------------------------------------------
  // One effect for the whole list, keyed by the joined exercise ids: opening
  // the screen with five exercises issues five reads, never one per render.
  const exerciseIdsKey =
    workout === null ? '' : workout.exercises.map((exercise) => exercise.exerciseId).join(',');

  const [lastTimeByExercise, setLastTimeByExercise] = useState<Record<string, string>>({});
  const [historySessions, setHistorySessions] = useState<WorkoutSession[]>([]);
  const [historyPrs, setHistoryPrs] = useState<PersonalRecord[]>([]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([sessionRepository.list(), personalRecordRepository.list()])
      .then(([loadedSessions, loadedPrs]) => {
        if (cancelled) return;
        setHistorySessions(loadedSessions);
        setHistoryPrs(loadedPrs);
      })
      .catch(() => {
        /* non-blocking history context */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const lastCompletedSession = useMemo(() => {
    if (historySessions.length === 0) return undefined;
    return [...historySessions].sort((a, b) =>
      (b.finishedAt ?? b.date).localeCompare(a.finishedAt ?? a.date),
    )[0];
  }, [historySessions]);

  const previousSetsByExercise = useMemo(() => {
    const ids = exerciseIdsKey === '' ? [] : exerciseIdsKey.split(',');
    return extractPreviousSetsByExercise(historySessions, ids);
  }, [exerciseIdsKey, historySessions]);

  const historicalBestByExercise = useMemo(() => {
    const ids = exerciseIdsKey === '' ? [] : exerciseIdsKey.split(',');
    return computeHistoricalBestByExercise(historySessions, historyPrs, ids);
  }, [exerciseIdsKey, historySessions, historyPrs]);

  const handleApplyTemplate = useCallback(
    (template: WorkoutTemplate) => {
      const plan = resolveTemplatePlan(template, exerciseLibrary, historySessions);
      if (plan.exercises.length === 0) {
        router.push('/exercise-picker');
        return;
      }
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      loadPlan(plan);
    },
    [exerciseLibrary, historySessions, loadPlan],
  );

  const handleRepeatLast = useCallback(() => {
    if (!lastCompletedSession) return;
    const plan = buildRepeatLastWorkoutPlan(lastCompletedSession, exerciseLibrary);
    if (!plan) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    loadPlan(plan);
  }, [exerciseLibrary, lastCompletedSession, loadPlan]);

  useEffect(() => {
    const ids = exerciseIdsKey === '' ? [] : exerciseIdsKey.split(',');
    if (ids.length === 0) return;

    let cancelled = false;

    void Promise.all(
      ids.map(async (exerciseId) => {
        try {
          const session = await sessionRepository.getLastSessionForExercise(exerciseId);
          return [exerciseId, describeLastTime(session, exerciseId, unit)] as const;
        } catch (error: unknown) {
          // History is a hint, never a blocker: a read failure just hides it.
          console.warn('[IronLog] Failed to read the last session for an exercise.', error);
          return [exerciseId, undefined] as const;
        }
      }),
    ).then((entries) => {
      if (cancelled) return;
      setLastTimeByExercise((previous) => {
        const next: Record<string, string> = { ...previous };
        for (const [exerciseId, text] of entries) {
          if (text === undefined) continue;
          next[exerciseId] = text;
        }
        return next;
      });
    });

    return () => {
      cancelled = true;
    };
  }, [exerciseIdsKey, unit]);

  // ---- Derived summary ----------------------------------------------------
  const exercises = workout?.exercises;
  const doneSetCount = useMemo(
    () =>
      exercises === undefined
        ? 0
        : exercises.reduce(
            (total, exercise) => total + exercise.sets.filter((set) => set.isDone).length,
            0,
          ),
    [exercises],
  );

  const totalVolumeKg = useMemo(
    () => (exercises === undefined ? 0 : draftVolumeKg(exercises)),
    [exercises],
  );

  const heaviestWeightDisplay = useMemo(() => {
    if (exercises === undefined) return undefined;
    let maxKg = 0;
    for (const block of exercises) {
      for (const s of block.sets) {
        if (s.weightKg > maxKg) maxKg = s.weightKg;
      }
    }
    return maxKg > 0 ? displayWeightFromKg(maxKg, unit, 1) : undefined;
  }, [exercises, unit]);

  const totalSetCount = useMemo(
    () =>
      exercises === undefined
        ? 0
        : exercises.reduce((total, exercise) => total + exercise.sets.length, 0),
    [exercises],
  );

  /**
   * Distinct muscles already hit in this workout: every slug (primary and
   * secondary) of every exercise that has at least one completed, non-warmup
   * set. Sorted by `MUSCLES` order, so the line reads core → upper → lower and
   * does not reshuffle as the user works through the list.
   *
   * Derived from the precomputed map, so the only per-render work is the set
   * scan — the same one `doneSetCount` already does, over the draft only.
   */
  const trainedMuscles = useMemo((): MuscleSlug[] => {
    if (exercises === undefined) return [];
    const hit = new Set<MuscleSlug>();
    for (const block of exercises) {
      const hasCompletedWork = block.sets.some((set) => set.isDone && !set.isWarmup);
      if (!hasCompletedWork) continue;
      const muscles = musclesByExerciseId.get(block.exerciseId);
      if (muscles === undefined) continue;
      for (const slug of muscles.allSlugs) hit.add(slug);
    }
    return Array.from(hit).sort((a, b) => (MUSCLE_ORDER.get(a) ?? 0) - (MUSCLE_ORDER.get(b) ?? 0));
  }, [exercises, musclesByExerciseId]);

  const trainedMuscleLabels = useMemo(
    () => trainedMuscles.map(muscleLabel),
    [trainedMuscles],
  );

  // ---- Transient set-completion banner ------------------------------------
  /**
   * The muscle confirmation shown for ~2.2 s after a set is completed.
   *
   * `id` is monotonic so completing the same exercise twice in a row still
   * changes the value and re-triggers the fade — a bare `{ labels }` object
   * would compare equal in the animation effect's dependency list.
   */
  const [hitFeedback, setHitFeedback] = useState<{ id: number; labels: string[] } | null>(null);
  const hitFeedbackId = useRef(0);
  const hitFeedbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearHitFeedbackTimer = useCallback(() => {
    if (hitFeedbackTimer.current !== null) {
      clearTimeout(hitFeedbackTimer.current);
      hitFeedbackTimer.current = null;
    }
  }, []);

  // One cleanup for the unmount case; the handler clears it on every replace.
  useEffect(() => clearHitFeedbackTimer, [clearHitFeedbackTimer]);

  const handleSetCompleted = useCallback(
    (exerciseId: string) => {
      const muscles = musclesByExerciseId.get(exerciseId);
      // No library entry yet (still loading, or the exercise was deleted): stay
      // silent rather than guessing. The card's muscle line is the durable cue.
      if (muscles === undefined || muscles.allSlugs.length === 0) return;

      hitFeedbackId.current += 1;
      const labels = muscles.allSlugs.slice(0, HIT_BANNER_LABELS_MAX).map(muscleLabel);
      setHitFeedback({ id: hitFeedbackId.current, labels });

      // Replace, never stack: a second completed set restarts the window.
      clearHitFeedbackTimer();
      hitFeedbackTimer.current = setTimeout(() => {
        setHitFeedback(null);
        hitFeedbackTimer.current = null;
      }, HIT_BANNER_MS);
    },
    [clearHitFeedbackTimer, musclesByExerciseId],
  );

  // ---- Actions ------------------------------------------------------------
  const handleRequestRemoveExercise = useCallback(
    (exerciseId: string) => {
      if (workout === null) return;
      const block = workout.exercises.find((exercise) => exercise.exerciseId === exerciseId);
      if (!block) return;
      if (block.sets.length === 0) {
        removeExercise(exerciseId);
        return;
      }
      setRemoveTargetName(getById(exerciseId)?.name ?? 'this exercise');
      setRemoveTargetId(exerciseId);
    },
    [getById, removeExercise, workout],
  );

  const handleConfirmRemoveExercise = useCallback(() => {
    if (removeTargetId !== null) {
      removeExercise(removeTargetId);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {
        /* ignore - haptics unavailable */
      });
    }
    setRemoveTargetId(null);
  }, [removeExercise, removeTargetId]);

  const handleCloseRemoveSheet = useCallback(() => {
    setRemoveTargetId(null);
  }, []);

  const handleSaveWorkout = useCallback(async () => {
    if (finishing) return;
    setFinishing(true);
    setFinishError(undefined);
    try {
      const result = await finish();
      if (result === null) {
        setFinishError('Add at least one set before saving.');
        return;
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {
        /* ignore - haptics unavailable */
      });
      setFinishSheetVisible(false);
      router.replace({ pathname: '/session/[id]', params: { id: result.session.id } });
    } catch (error: unknown) {
      console.warn('[IronLog] Failed to save the workout.', error);
      setFinishError('Could not save the workout. Please try again.');
    } finally {
      setFinishing(false);
    }
  }, [finish, finishing]);

  const handleDiscardWorkout = useCallback(() => {
    if (!discardArmed) {
      setDiscardArmed(true);
      clearDiscardTimer();
      discardTimer.current = setTimeout(() => {
        setDiscardArmed(false);
        discardTimer.current = null;
      }, DISCARD_CONFIRM_MS);
      return;
    }
    clearDiscardTimer();
    setDiscardArmed(false);
    setFinishSheetVisible(false);
    discard();
    router.back();
  }, [clearDiscardTimer, discard, discardArmed]);

  const handleOpenPicker = useCallback(() => {
    router.push('/exercise-picker');
  }, []);

  // ---- Draft not created yet ----------------------------------------------
  /**
   * Exactly one render can land here: the effect above creates the draft as
   * soon as the screen mounts. No copy and no button — asking the user to start
   * is the gate this screen no longer has — just a quiet placeholder so the
   * previous route's content never flashes through.
   */
  if (workout === null) {
    return (
      <View
        style={[styles.root, styles.loadingRoot, { backgroundColor: colors.bg }]}
        // The placeholder carries no information, so it stays out of the
        // accessibility tree; nothing is announced while it is on screen.
        accessible={false}
      >
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  const restActive = rest.active;
  const restProgress =
    rest.totalSeconds > 0 ? Math.min(1, Math.max(0, rest.remainingSeconds / rest.totalSeconds)) : 0;

  return (
    <View style={[styles.root, { backgroundColor: colors.bg, paddingTop: insets.top }]}>
      {/* 1. Custom top bar -------------------------------------------------- */}
      <View style={styles.topBar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close workout"
          onPress={handleOpenFinishSheet}
          hitSlop={spacing.sm}
          style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
        >
          <XIcon size={20} color={colors.textSecondary} />
        </Pressable>

        {editingTitle ? (
          <TextInput
            accessibilityLabel="Workout title"
            autoFocus
            maxLength={60}
            onBlur={handleCommitTitle}
            onChangeText={setTitleDraft}
            onSubmitEditing={handleCommitTitle}
            placeholder="Workout"
            placeholderTextColor={colors.textMuted}
            returnKeyType="done"
            style={[styles.titleInput, { color: colors.text, borderColor: colors.border }]}
            value={titleDraft}
          />
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${workout.title === undefined || workout.title === '' ? 'Workout' : workout.title}, tap to rename`}
            onPress={handleStartTitleEdit}
            style={({ pressed }) => [styles.titleButton, pressed && styles.pressed]}
          >
            <Text numberOfLines={1} style={[styles.topTitle, { color: colors.text }]}>
              {workout.title === undefined || workout.title.trim() === ''
                ? 'Workout'
                : workout.title}
            </Text>
          </Pressable>
        )}

        <View style={styles.topBarRight}>
          <Text
            accessibilityLabel={`Elapsed time ${formatDuration(elapsedSeconds)}`}
            style={[styles.elapsed, { color: colors.textSecondary }]}
          >
            {formatDuration(elapsedSeconds)}
          </Text>
          {hasStartedWorkout ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Finish workout"
              onPress={handleOpenFinishSheet}
              hitSlop={spacing.xs}
              style={({ pressed }) => [
                styles.finishPill,
                { backgroundColor: colors.accent },
                pressed && styles.pressed,
              ]}
            >
              <Text style={[styles.finishPillLabel, { color: colors.onAccent }]}>
                Finish
              </Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      {/*
        1b. Trained-muscles summary line, directly under the top bar.
        Deliberately a thin single row rather than a chip row: it is reference
        information, and anything taller would push the first exercise card
        below the fold. It keeps its height while empty (see `styles`) so
        finishing the first set does not nudge the list down.
      */}
      <View style={styles.summaryLineRow}>
        <Text
          numberOfLines={1}
          accessibilityLabel={
            trainedMuscleLabels.length === 0
              ? 'No muscles trained yet'
              : `Trained so far: ${trainedMuscleLabels.join(', ')}`
          }
          style={[styles.summaryLine, { color: colors.textMuted }]}
        >
          {trainedMuscleLabels.length === 0 ? (
            'No sets completed yet'
          ) : (
            <>
              <Text style={{ color: colors.accent, fontWeight: fontWeights.semibold }}>
                {doneSetCount} {doneSetCount === 1 ? 'set' : 'sets'}
              </Text>
              {totalVolumeKg > 0 ? (
                <Text style={{ color: colors.textSecondary }}>
                  {` · ${formatWeightWithUnit(totalVolumeKg, unit, 0)}`}
                </Text>
              ) : null}
              <Text style={{ color: colors.textMuted }}>
                {` · ${trainedMuscleLabels.slice(0, HEADER_MUSCLES_MAX).join(', ')}`}
              </Text>
            </>
          )}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open plate calculator"
          onPress={() => setPlateSheetVisible(true)}
          style={({ pressed }) => [pressed && styles.glassPressed]}
        >
          <GlassSurface
            styleVariant="clear"
            interactive
            borderRadius={radius.pill}
            contentStyle={styles.plateButton}
          >
            <LayersIcon size={14} color={colors.accent} />
            <Text style={[styles.plateButtonText, { color: colors.textSecondary }]}>
              Plates
            </Text>
          </GlassSurface>
        </Pressable>
      </View>

      {/* 1c. Transient set-completion confirmation (non-overlapping top slot) */}
      {hitFeedback !== null ? (
        <View style={styles.hitBannerSlot}>
          <HitBanner id={hitFeedback.id} labels={hitFeedback.labels} />
        </View>
      ) : null}

      {/* 2. Body ------------------------------------------------------------ */}
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingBottom: spacing.xxxl + (restActive ? spacing.md : insets.bottom),
          },
        ]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        showsVerticalScrollIndicator={false}
      >
        {workout.exercises.length === 0 ? (
          <View style={styles.quickStartStack}>
            {lastCompletedSession ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Repeat last workout: ${lastCompletedSession.title ?? 'Workout'}`}
                onPress={handleRepeatLast}
                style={({ pressed }) => [pressed && styles.pressed]}
              >
                <Card
                  style={[
                    styles.repeatCard,
                    { borderColor: colors.accent, backgroundColor: colors.surfaceElevated },
                  ]}
                >
                  <View style={styles.repeatLeft}>
                    <View style={[styles.repeatIconWrap, { backgroundColor: colors.accentMuted }]}>
                      <RefreshIcon size={18} color={colors.accent} />
                    </View>
                    <View style={styles.repeatTextCol}>
                      <Text style={[styles.repeatEyebrow, { color: colors.accent }]}>
                        REPEAT LAST WORKOUT
                      </Text>
                      <Text numberOfLines={1} style={[styles.repeatTitle, { color: colors.text }]}>
                        {lastCompletedSession.title ?? 'Workout'}
                      </Text>
                      <Text style={[styles.repeatSub, { color: colors.textSecondary }]}>
                        {lastCompletedSession.sets.length} sets · pre-fills weights & reps
                      </Text>
                    </View>
                  </View>
                  <ChevronRightIcon size={18} color={colors.accent} />
                </Card>
              </Pressable>
            ) : null}

            <View style={styles.templatesHeader}>
              <Text style={[styles.templatesEyebrow, { color: colors.textMuted }]}>
                QUICK-START TEMPLATES
              </Text>
            </View>

            <Card padded={false} style={styles.templatesCard}>
              {WORKOUT_TEMPLATES.map((template, idx) => (
                <Pressable
                  key={template.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Start ${template.title} template`}
                  onPress={() => handleApplyTemplate(template)}
                  style={({ pressed }) => [
                    styles.templateRow,
                    idx > 0 && {
                      borderTopWidth: StyleSheet.hairlineWidth,
                      borderTopColor: colors.border,
                    },
                    pressed && styles.pressed,
                  ]}
                >
                  <View style={styles.templateInfo}>
                    <Text style={[styles.templateTitle, { color: colors.text }]}>
                      {template.title}
                    </Text>
                    <Text numberOfLines={1} style={[styles.templateSubtitle, { color: colors.textSecondary }]}>
                      {template.subtitle}
                    </Text>
                  </View>
                  <View style={styles.templateMeta}>
                    <Text style={[styles.templateDuration, { color: colors.textMuted }]}>
                      ~{template.estimatedMinutes}m
                    </Text>
                    <ChevronRightIcon size={16} color={colors.textMuted} />
                  </View>
                </Pressable>
              ))}
            </Card>

            <Button
              label="Start blank · Add exercise"
              onPress={handleOpenPicker}
              variant="primary"
              size="lg"
              fullWidth
              icon={<PlusIcon size={18} color={colors.onAccent} />}
            />
          </View>
        ) : (
          // One `FadeIn` for the whole list: it runs once on mount. Wrapping
          // each row would replay the entrance animation on every stepper press.
          <FadeIn>
            <View style={styles.exerciseList}>
              {workout.exercises.map((exercise) => {
                const detail = getById(exercise.exerciseId);
                return (
                  <ExerciseCard
                    key={exercise.exerciseId}
                    exercise={exercise}
                    name={detail?.name ?? 'Exercise'}
                    groupLabel={muscleGroupLabel(detail?.muscleGroup)}
                    lastTime={lastTimeByExercise[exercise.exerciseId]}
                    previousSets={previousSetsByExercise[exercise.exerciseId]}
                    historicalBest={historicalBestByExercise[exercise.exerciseId]}
                    unit={unit}
                    muscles={musclesByExerciseId.get(exercise.exerciseId)}
                    onRequestRemove={handleRequestRemoveExercise}
                    onSetCompleted={handleSetCompleted}
                    addSet={addSet}
                    updateSet={updateSet}
                    toggleSetDone={toggleSetDone}
                    removeSet={removeSet}
                    duplicateSet={duplicateSet}
                  />
                );
              })}
            </View>
          </FadeIn>
        )}

        {/* 3. Add exercise ------------------------------------------------- */}
        {workout.exercises.length > 0 ? (
          <Button
            label="Add exercise"
            onPress={handleOpenPicker}
            variant="primary"
            size="lg"
            fullWidth
            style={styles.addExerciseButton}
            icon={<PlusIcon size={18} color={colors.onAccent} />}
          />
        ) : null}

        {/* 4. Session notes ------------------------------------------------ */}
        <Card style={styles.notesCard}>
          <SectionHeader title="Session notes" />
          <TextInput
            accessibilityLabel="Session notes"
            multiline
            onChangeText={setNotes}
            placeholder="How did it feel? Anything to remember next time?"
            placeholderTextColor={colors.textMuted}
            style={[
              styles.notesInput,
              {
                backgroundColor: colors.surfaceElevated,
                borderColor: colors.border,
                color: colors.text,
              },
            ]}
            textAlignVertical="top"
            value={workout.notes ?? ''}
          />
        </Card>
      </ScrollView>

      {/*
        5. Bottom overlay layer ------------------------------------------------
        ONE absolutely-positioned slot holds both the transient hit banner and
        the rest bar, stacked in that order. Because the slot is absolute, it is
        outside the flow of the set list: the banner appearing or disappearing
        moves nothing underneath. The slot's `bottom` inset is unconditional, so
        the rest bar sits at identical coordinates whether or not the banner is
        present, and the banner likewise when rest is inactive.
      */}
      {/* 5. Rest timer — solid non-overlapping bottom dock footer */}
      {restActive ? (
        <View
          style={[
            styles.restDock,
            {
              backgroundColor: colors.surface,
              borderTopColor: colors.border,
              paddingBottom: Math.max(insets.bottom, spacing.sm),
            },
          ]}
        >
          <ProgressRing size={44} strokeWidth={3.5} progress={restProgress}>
            <Text style={[styles.restSeconds, { color: colors.text }]}>
              {`${rest.remainingSeconds}s`}
            </Text>
          </ProgressRing>
          <View style={styles.restLabelBlock}>
            <Text style={[styles.restLabel, { color: colors.text }]}>
              {formatDuration(rest.remainingSeconds)}
            </Text>
            <Text style={[styles.restSubLabel, { color: colors.textMuted }]}>Rest</Text>
          </View>
          <View style={styles.restActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Subtract 15 seconds of rest"
              onPress={() => rest.extend(-15)}
              hitSlop={spacing.xs}
              style={({ pressed }) => [
                styles.restButton,
                {
                  backgroundColor: colors.surfaceElevated,
                  borderColor: colors.border,
                },
                pressed && styles.pressed,
              ]}
            >
              <Text style={[styles.restButtonLabel, { color: colors.text }]}>
                -15s
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Add 15 seconds of rest"
              onPress={() => rest.extend(15)}
              hitSlop={spacing.xs}
              style={({ pressed }) => [
                styles.restButton,
                {
                  backgroundColor: colors.surfaceElevated,
                  borderColor: colors.border,
                },
                pressed && styles.pressed,
              ]}
            >
              <Text style={[styles.restButtonLabel, { color: colors.text }]}>
                +15s
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Skip rest"
              onPress={rest.skip}
              hitSlop={spacing.xs}
              style={({ pressed }) => [
                styles.restButton,
                {
                  backgroundColor: colors.accentMuted,
                  borderColor: colors.accent,
                },
                pressed && styles.pressed,
              ]}
            >
              <Text style={[styles.restButtonLabel, { color: colors.accent }]}>
                Skip
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      <PlateCalculatorSheet
        visible={plateSheetVisible}
        onClose={() => setPlateSheetVisible(false)}
        unit={unit}
        initialTargetWeight={heaviestWeightDisplay}
      />

      {/* 6. Finish sheet ---------------------------------------------------- */}
      <Sheet
        visible={finishSheetVisible}
        onClose={closeFinishSheet}
        title="Finish workout"
      >
        <View style={styles.summaryGrid}>
          <View style={styles.summaryCell}>
            <Text style={[styles.summaryLabel, { color: colors.textMuted }]}>
              Exercises
            </Text>
            <Text style={[styles.summaryValue, { color: colors.text }]}>
              {workout.exercises.length}
            </Text>
          </View>
          <View style={styles.summaryCell}>
            <Text style={[styles.summaryLabel, { color: colors.textMuted }]}>
              Sets done
            </Text>
            <Text style={[styles.summaryValue, { color: colors.text }]}>
              {`${doneSetCount}/${totalSetCount}`}
            </Text>
          </View>
          <View style={styles.summaryCell}>
            <Text style={[styles.summaryLabel, { color: colors.textMuted }]}>
              Volume
            </Text>
            <Text
              numberOfLines={1}
              style={[styles.summaryValue, { color: colors.text }]}
            >
              {formatWeightWithUnit(totalVolumeKg, unit, 0)}
            </Text>
          </View>
          <View style={styles.summaryCell}>
            <Text style={[styles.summaryLabel, { color: colors.textMuted }]}>
              Duration
            </Text>
            <Text style={[styles.summaryValue, { color: colors.text }]}>
              {formatDuration(elapsedSeconds)}
            </Text>
          </View>
        </View>

        {finishError ? (
          <Text accessibilityRole="alert" style={[styles.finishError, { color: colors.danger }]}>
            {finishError}
          </Text>
        ) : null}

        {finishing ? (
          <Text style={[styles.finishNote, { color: colors.textMuted }]}>
            Saving your workout. The buttons are disabled until it finishes.
          </Text>
        ) : null}

        <View style={styles.sheetActions}>
          <Button
            label="Save workout"
            onPress={() => {
              void handleSaveWorkout();
            }}
            variant="primary"
            size="lg"
            fullWidth
            disabled={finishing}
            loading={finishing}
          />
          <Button
            label={discardArmed ? 'Tap again to discard' : 'Discard workout'}
            onPress={handleDiscardWorkout}
            variant="danger"
            size="md"
            fullWidth
            disabled={finishing}
          />
          <Button
            label="Keep training"
            onPress={closeFinishSheet}
            variant="ghost"
            size="md"
            fullWidth
            disabled={finishing}
          />
        </View>
      </Sheet>

      {/* 7. Remove-exercise confirmation (only when it has sets) ------------ */}
      <Sheet
        visible={removeTargetId !== null}
        onClose={handleCloseRemoveSheet}
        title="Remove exercise?"
      >
        <Text style={[styles.sheetCopy, { color: colors.textSecondary }]}>
          {`${removeTargetName} and all of its sets will be removed from this workout.`}
        </Text>
        <View style={styles.sheetActions}>
          <Button
            label="Remove exercise"
            onPress={handleConfirmRemoveExercise}
            variant="danger"
            size="lg"
            fullWidth
          />
          <Button
            label="Keep exercise"
            onPress={handleCloseRemoveSheet}
            variant="ghost"
            size="md"
            fullWidth
          />
        </View>
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  /**
   * The single-frame placeholder shown while the mount effect creates the
   * draft: a centred spinner on the plain background, no copy and no control.
   */
  loadingRoot: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: layout.screenPadding,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
    gap: spacing.sm,
  },
  iconButton: {
    width: minTouchTarget,
    height: minTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
  },
  titleButton: {
    flex: 1,
    minHeight: minTouchTarget,
    justifyContent: 'center',
    alignItems: 'center',
  },
  topTitle: {
    textAlign: 'center',
    fontSize: fontSizes.headline,
    fontWeight: fontWeights.semibold,
  },
  titleInput: {
    flex: 1,
    minHeight: minTouchTarget,
    textAlign: 'center',
    fontSize: fontSizes.headline,
    fontWeight: fontWeights.semibold,
    borderBottomWidth: 1,
  },
  elapsed: {
    minWidth: 64,
    textAlign: 'right',
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.semibold,
    fontFamily: fontFamily.mono,
    ...tabularNums,
  },
  /**
   * The thin trained-muscles row under the top bar.
   *
   * Fixed `minHeight` so the row reserves its space from the first frame: the
   * line goes from "No sets completed yet" to a list without moving the scroll
   * view's content down by a row.
   */
  summaryLineRow: {
    paddingHorizontal: layout.screenPadding,
    paddingBottom: spacing.sm,
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  plateButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    minHeight: 34,
  },
  plateButtonText: {
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.semibold,
  },
  summaryLine: {
    flex: 1,
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.medium,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: layout.screenPadding,
    paddingTop: spacing.sm,
    gap: layout.stackGap,
  },
  emptyCard: {
    paddingVertical: spacing.sm,
  },
  exerciseList: {
    gap: layout.stackGap,
  },
  exerciseCard: {
    gap: spacing.sm,
  },
  exerciseHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  exerciseHeaderText: {
    flex: 1,
  },
  exerciseName: {
    fontSize: fontSizes.title3,
    lineHeight: lineHeights.normal,
    fontWeight: fontWeights.semibold,
    letterSpacing: -0.2,
  },
  exerciseGroupPill: {
    alignSelf: 'flex-start',
    marginTop: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  exerciseGroup: {
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.semibold,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  /**
   * The muscles an exercise targets, under its name.
   *
   * `numberOfLines={1}` on the component plus this tight line height keeps the
   * card header at a fixed extra row: the line truncates rather than wraps, so
   * a long target list cannot change the card's height between exercises.
   */
  muscleTag: {
    marginTop: spacing.xxs,
    fontSize: fontSizes.caption,
    lineHeight: lineHeights.tight,
    fontWeight: fontWeights.medium,
  },
  /**
   * The ` · ` separators and ` +N` overflow. Static `opacity` instead of a
   * colour so it inherits whatever the parent `<Text>` is set to — the line is
   * themed through the parent's `color`, never through a hardcoded value.
   */
  muscleTagSeparator: {
    opacity: 0.7,
  },
  lastTime: {
    fontSize: fontSizes.footnote,
    lineHeight: lineHeights.tight,
    fontWeight: fontWeights.medium,
    ...tabularNums,
  },
  columnLabels: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.xs,
    paddingBottom: spacing.xs,
    paddingHorizontal: spacing.xs,
  },
  columnLabel: {
    fontSize: fontSizes.caption2,
    fontWeight: fontWeights.semibold,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  setColumnLabel: {
    width: 30,
    textAlign: 'center',
  },
  prevColumnLabel: {
    flex: 1,
    textAlign: 'left',
  },
  weightColumnLabel: {
    width: 74,
    textAlign: 'center',
  },
  repsColumnLabel: {
    width: 60,
    textAlign: 'center',
  },
  doneColumnLabel: {
    width: 36,
    textAlign: 'center',
  },
  emptyHint: {
    fontSize: fontSizes.footnote,
    lineHeight: lineHeights.tight,
    fontWeight: fontWeights.regular,
    paddingVertical: spacing.sm,
  },
  setRow: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    gap: spacing.xs,
  },
  setMainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  setNumberCell: {
    width: 30,
    height: 30,
    borderRadius: radius.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  setNumber: {
    fontSize: fontSizes.footnote,
    fontWeight: fontWeights.bold,
    ...tabularNums,
  },
  prevCell: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
  },
  prevHint: {
    fontSize: fontSizes.caption,
    fontFamily: fontFamily.mono,
    ...tabularNums,
  },
  numInput: {
    height: 38,
    borderRadius: radius.sm,
    borderWidth: 1,
    textAlign: 'center',
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.semibold,
    fontFamily: fontFamily.mono,
    paddingHorizontal: spacing.xs,
    ...tabularNums,
  },
  weightInput: {
    width: 74,
  },
  repsInput: {
    width: 60,
  },
  setAuxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingLeft: 38,
  },
  auxPill: {
    height: 24,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  auxPillLabel: {
    fontSize: 11,
    fontWeight: fontWeights.semibold,
    letterSpacing: 0.2,
  },
  auxRemove: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  livePrBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  livePrText: {
    fontSize: 10,
    fontWeight: fontWeights.bold,
    letterSpacing: 0.4,
  },
  quickStartStack: {
    gap: spacing.md,
  },
  repeatCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    borderWidth: 1,
  },
  repeatLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    flex: 1,
    minWidth: 0,
  },
  repeatIconWrap: {
    width: 38,
    height: 38,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  repeatTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  repeatEyebrow: {
    fontSize: 10,
    fontWeight: fontWeights.bold,
    letterSpacing: 0.8,
  },
  repeatTitle: {
    fontSize: fontSizes.headline,
    fontWeight: fontWeights.semibold,
  },
  repeatSub: {
    fontSize: fontSizes.caption,
  },
  templatesHeader: {
    marginTop: spacing.xs,
    paddingHorizontal: spacing.xs,
  },
  templatesEyebrow: {
    fontSize: fontSizes.caption2,
    fontWeight: fontWeights.semibold,
    letterSpacing: 0.9,
  },
  templatesCard: {
    overflow: 'hidden',
  },
  templateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    minHeight: 58,
    gap: spacing.md,
  },
  templateInfo: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  templateTitle: {
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.semibold,
  },
  templateSubtitle: {
    fontSize: fontSizes.caption,
  },
  templateMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  templateDuration: {
    fontSize: fontSizes.caption,
    fontFamily: fontFamily.mono,
    ...tabularNums,
  },
  metaSpacer: {
    flex: 1,
  },
  removeButton: {
    // A 28pt glyph in a 44pt target: the icon stays small, the hit area does not.
    width: minTouchTarget,
    height: minTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
  },
  doneToggle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardFooter: {
    marginTop: spacing.sm,
    gap: spacing.xs,
  },
  addExerciseButton: {
    marginTop: spacing.xs,
  },
  notesCard: {
    gap: spacing.sm,
  },
  notesInput: {
    minHeight: 88,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
    fontSize: fontSizes.body,
    lineHeight: lineHeights.normal,
  },
  /**
   * The transient "Hit: …" pill. Sized to its content and centred, so it never
   * spans the full width and never pushes the rest bar around.
   */
  hitBannerSlot: {
    paddingHorizontal: layout.screenPadding,
    paddingBottom: spacing.xs,
  },
  hitBanner: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    paddingHorizontal: spacing.md,
    paddingVertical: 5,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  hitBannerText: {
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.semibold,
    letterSpacing: 0.2,
  },
  restDock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: layout.screenPadding,
    paddingTop: spacing.sm,
    minHeight: REST_BAR_HEIGHT,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  restSeconds: {
    fontSize: fontSizes.caption2,
    fontWeight: fontWeights.bold,
    fontFamily: fontFamily.mono,
    ...tabularNums,
  },
  restLabel: {
    flex: 1,
    fontSize: fontSizes.footnote,
    fontWeight: fontWeights.semibold,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  restActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  restButton: {
    // 44pt tall: the rest controls are time-critical and were the shortest
    // targets on the screen at 36pt.
    minHeight: minTouchTarget,
    minWidth: minTouchTarget,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  restButtonLabel: {
    fontSize: fontSizes.footnote,
    fontWeight: fontWeights.semibold,
    ...tabularNums,
  },
  summaryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
    marginBottom: spacing.lg,
  },
  summaryCell: {
    flexBasis: '45%',
    flexGrow: 1,
  },
  summaryLabel: {
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.medium,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  summaryValue: {
    marginTop: spacing.xxs,
    fontSize: fontSizes.title3,
    fontWeight: fontWeights.semibold,
    fontFamily: fontFamily.mono,
    ...tabularNums,
  },
  finishError: {
    marginBottom: spacing.md,
    fontSize: fontSizes.footnote,
    lineHeight: lineHeights.tight,
    fontWeight: fontWeights.medium,
  },
  finishNote: {
    marginBottom: spacing.md,
    fontSize: fontSizes.footnote,
    fontWeight: fontWeights.regular,
  },
  sheetActions: {
    gap: spacing.sm,
  },
  sheetCopy: {
    marginBottom: spacing.xl,
    fontSize: fontSizes.subhead,
    lineHeight: lineHeights.normal,
    fontWeight: fontWeights.regular,
  },
  pressed: {
    opacity: 0.6,
  },
  glassPressed: {
    transform: [{ scale: 0.96 }],
  },
  topBarRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  finishPill: {
    minHeight: 34,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  finishPillLabel: {
    fontSize: fontSizes.footnote,
    fontWeight: fontWeights.semibold,
    letterSpacing: 0.2,
  },
  restLabelBlock: {
    flex: 1,
    justifyContent: 'center',
    gap: 1,
  },
  restSubLabel: {
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.medium,
    letterSpacing: 0.3,
    textTransform: 'uppercase',
  },
});
