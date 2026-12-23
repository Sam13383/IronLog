/**
 * Session detail.
 *
 * The read-only report card for one finished workout: what was lifted, how it
 * compares with the previous session, and which records it produced. Every
 * number comes from `useWorkoutSummary`, which delegates to `src/domain/calc.ts`,
 * so this screen can never disagree with the history or statistics tabs.
 *
 * Layout note: unlike most screens this one does not use the shared `Screen`
 * component. The "Repeat this workout" action is pinned to the bottom, and
 * `Screen` owns its whole body with a `ScrollView`; a footer has to be a sibling
 * of that scroll view, so the safe-area insets are applied here directly (the
 * same approach the exercise picker takes for its pinned footer).
 */

import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BodyMap, HeatmapLegend, type BodySide } from '@/components/body';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  BackIcon,
  CheckIcon,
  PencilIcon,
  ScaleIcon,
  TrashIcon,
  TrophyIcon,
} from '@/components/icons';
import {
  Button,
  Card,
  Divider,
  EmptyState,
  ListRow,
  SectionHeader,
  SegmentedControl,
  Sheet,
  StatTile,
  type SegmentedControlOption,
} from '@/components/ui';
import { setVolume } from '@/domain/calc';
import { resolveMuscleTargets } from '@/domain/exerciseMuscles';
import { MUSCLES, type MuscleSlug } from '@/domain/muscles';
import {
  intensityForLevel,
  levelForWeightedSets,
  type MuscleActivity,
  type MuscleStatusSnapshot,
} from '@/domain/muscleStatus';
import {
  MUSCLE_GROUPS,
  PR_TYPES,
  type Exercise,
  type ExerciseSet,
  type WorkoutSession,
} from '@/domain/types';
import {
  useActiveWorkout,
  useExercises,
  useSettings,
  useWorkoutSummary,
} from '@/features';
import { sessionRepository } from '@/data/repositories';
import {
  formatRelativeDay,
  formatShortDate,
  parseISODate,
} from '@/lib/dates';
import {
  displayWeightFromKg,
  roundTo,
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

/** Kept short so the delta chip never wraps inside a narrow row. */
const CHIP_PADDING_H = spacing.sm;

/** Sets grouped under the exercise they belong to, in first-appearance order. */
interface SetGroup {
  exerciseId: string;
  sets: ExerciseSet[];
}

/** A number with thousands separators, e.g. `1240` → `1,240`. */
function groupThousands(value: number): string {
  const rounded = Math.round(value);
  const digits = String(Math.abs(rounded));
  let grouped = '';
  for (let index = 0; index < digits.length; index += 1) {
    if (index > 0 && (digits.length - index) % 3 === 0) grouped += ',';
    grouped += digits[index];
  }
  return rounded < 0 ? `-${grouped}` : grouped;
}

/** Weight in the user's unit without a trailing `.0`, e.g. `80 kg`. */
function compactWeight(kg: number, unit: WeightUnit): string {
  const value = displayWeightFromKg(kg, unit, 1);
  const text = Number.isInteger(value) ? String(value) : value.toFixed(1);
  return `${text} ${unit}`;
}

/** Grouped volume in the user's unit, e.g. `1,240 kg`. */
function compactVolume(kg: number, unit: WeightUnit): string {
  return `${groupThousands(displayWeightFromKg(kg, unit, 0))} ${unit}`;
}

/** Display label of a personal-record metric. */
function prTypeLabel(type: string): string {
  const match = PR_TYPES.find((entry) => entry.value === type);
  return match ? match.label : 'Record';
}

/** Formats one PR value: rep counts stay unitless, everything else is a weight. */
function prValueLabel(record: { type: string; value: number }, unit: WeightUnit): string {
  if (record.type === 'maxReps') return `${Math.round(record.value)} reps`;
  return compactWeight(record.value, unit);
}

/** Groups sets by exercise, preserving the order the exercises were performed. */
function groupSetsByExercise(sets: ExerciseSet[]): SetGroup[] {
  const order: string[] = [];
  const buckets = new Map<string, ExerciseSet[]>();
  for (const set of sets) {
    const bucket = buckets.get(set.exerciseId);
    if (bucket) {
      bucket.push(set);
    } else {
      buckets.set(set.exerciseId, [set]);
      order.push(set.exerciseId);
    }
  }
  return order.map((exerciseId) => ({ exerciseId, sets: buckets.get(exerciseId) ?? [] }));
}

/** Distinct exercise ids of a session, in the order they first appear. */
function uniqueExerciseIds(session: WorkoutSession): string[] {
  const ids: string[] = [];
  for (const set of session.sets) {
    if (!ids.includes(set.exerciseId)) ids.push(set.exerciseId);
  }
  return ids;
}

// ---------------------------------------------------------------------------
// Per-session muscle rollup (a LOCAL adapter — not the 7-day heatmap)
// ---------------------------------------------------------------------------
//
// IMPORTANT — this is NOT the rolling heatmap the home screen shows.
//
// `src/features/body/useMuscleStatus.ts` builds a `MuscleStatusSnapshot` from
// every session in a rolling 7-day window. `BodyMap` only knows how to paint
// that shape, so to draw "what THIS session hit" we fabricate a snapshot-shaped
// object from this session's sets alone and hand it to the same component.
//
// The two numbers therefore mean different things in the two places:
//   home screen  → weighted sets across the last 7 days
//   this screen  → weighted sets inside this one session
//
// The weighting and the level thresholds are NOT reimplemented: they come
// straight from `src/domain/muscleStatus.ts`, which exports both
// `levelForWeightedSets` and `intensityForLevel`. Keeping the thresholds in one
// place is what makes this picture agree with the home screen about how a given
// amount of work is coloured.

/** Secondary muscles earn this share of a set, mirroring `SCORE_CONFIG`. */
const SESSION_SECONDARY_WEIGHT = 0.5;

/** The two silhouettes the map offers. */
const SESSION_SIDE_OPTIONS: SegmentedControlOption[] = [
  { label: 'Front', value: 'front' },
  { label: 'Back', value: 'back' },
];

/** Height of the compact session figure; the home screen's is 340. */
const SESSION_BODY_MAP_HEIGHT = 220;

/** One muscle's contribution inside the session being viewed. */
interface SessionMuscleRow {
  slug: MuscleSlug;
  label: string;
  /** Completed, non-warmup sets that credited this muscle (primary or assist). */
  sets: number;
  /** Sum of those sets' volumes (`reps × weightKg`), in kg. */
  volumeKg: number;
  /** Weighted sets: 1.0 per primary set, 0.5 per assisting set. */
  weightedSets: number;
}

/** Everything this screen derives about the session's muscles. */
interface SessionMuscles {
  /** Snapshot-shaped rollup for `BodyMap` / the level palette. */
  snapshot: MuscleStatusSnapshot;
  /** Only the muscles this session trained, in `MUSCLES` order. */
  rows: SessionMuscleRow[];
}

/** Rounds to two decimals, matching `calc.ts` and `muscleStatus.ts`. */
function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Builds a `MuscleStatusSnapshot` from ONE session.
 *
 * Same gates as `computeMuscleStatus`: warmup sets never count, only `isDone`
 * sets count, and a set is worth 1.0 for its primary muscles and
 * `SESSION_SECONDARY_WEIGHT` for its secondary ones (a duplicated slug keeps
 * the stronger weight, so it never exceeds 1.0).
 *
 * Unlike the rolling version, `lastTrainedISO`, `daysSince` and `neglected` are
 * left empty/undefined: "3 days ago" is not a meaningful statement about a
 * single session, and the map does not read those fields for colour.
 */
function buildSessionMuscles(
  sets: readonly ExerciseSet[],
  exerciseById: ReadonlyMap<string, Exercise>,
): SessionMuscles {
  const weightsByExercise = new Map<string, ReadonlyMap<MuscleSlug, number>>();
  const ensureWeights = (exerciseId: string): ReadonlyMap<MuscleSlug, number> | undefined => {
    const cached = weightsByExercise.get(exerciseId);
    if (cached !== undefined) return cached;

    const exercise = exerciseById.get(exerciseId);
    if (exercise === undefined) return undefined;

    const weights = new Map<MuscleSlug, number>();
    for (const target of resolveMuscleTargets(exercise)) {
      const weight = target.weight === 1 ? 1 : SESSION_SECONDARY_WEIGHT;
      const previous = weights.get(target.slug);
      if (previous === undefined || weight > previous) {
        weights.set(target.slug, weight);
      }
    }
    weightsByExercise.set(exerciseId, weights);
    return weights;
  };

  const weightedBySlug = new Map<MuscleSlug, number>();
  const setsBySlug = new Map<MuscleSlug, number>();
  const volumeBySlug = new Map<MuscleSlug, number>();

  for (const set of sets) {
    if (!set.isDone || set.isWarmup) continue;
    const weights = ensureWeights(set.exerciseId);
    if (weights === undefined) continue;

    const volume = setVolume(set);
    weights.forEach((weight, slug) => {
      weightedBySlug.set(slug, (weightedBySlug.get(slug) ?? 0) + weight);
      setsBySlug.set(slug, (setsBySlug.get(slug) ?? 0) + 1);
      if (volume > 0) volumeBySlug.set(slug, (volumeBySlug.get(slug) ?? 0) + volume);
    });
  }

  const rows: SessionMuscleRow[] = [];

  /** Status of one muscle from this session's aggregates. */
  const activityFor = (slug: MuscleSlug): MuscleActivity => {
    const weightedSets = round2(weightedBySlug.get(slug) ?? 0);
    const level = levelForWeightedSets(weightedSets);
    return {
      slug,
      // Named `weightedSets7d` for shape compatibility with the rolling
      // snapshot; here it is the weighted sets of THIS session only.
      weightedSets7d: weightedSets,
      // Deliberately absent: this snapshot describes one session, not recency.
      lastTrainedISO: undefined,
      daysSince: undefined,
      level,
      intensity: intensityForLevel(level),
    };
  };

  for (const muscle of MUSCLES) {
    const row = activityFor(muscle.slug);
    if (row.weightedSets7d > 0) {
      rows.push({
        slug: muscle.slug,
        label: muscle.label,
        sets: setsBySlug.get(muscle.slug) ?? 0,
        volumeKg: round2(volumeBySlug.get(muscle.slug) ?? 0),
        weightedSets: row.weightedSets7d,
      });
    }
  }

  // Written as an exhaustive literal rather than an `Object.fromEntries` cast,
  // so the compiler proves that no slug is missing from the record — the same
  // reason `computeMuscleStatus` spells its record out.
  const bySlug: Record<MuscleSlug, MuscleActivity> = {
    abs: activityFor('abs'),
    obliques: activityFor('obliques'),
    'lower-back': activityFor('lower-back'),
    chest: activityFor('chest'),
    'upper-back': activityFor('upper-back'),
    trapezius: activityFor('trapezius'),
    deltoids: activityFor('deltoids'),
    biceps: activityFor('biceps'),
    triceps: activityFor('triceps'),
    forearm: activityFor('forearm'),
    quadriceps: activityFor('quadriceps'),
    hamstring: activityFor('hamstring'),
    gluteal: activityFor('gluteal'),
    adductors: activityFor('adductors'),
    calves: activityFor('calves'),
    tibialis: activityFor('tibialis'),
  };

  return {
    // `BodyMap` reads `bySlug` only, so `neglected` is honestly empty here
    // rather than populated with a meaningless "never trained in this session".
    snapshot: { bySlug, neglected: [] },
    rows,
  };
}

/** A per-muscle delta between this session and the previous one. */
interface MuscleDelta {
  slug: MuscleSlug;
  label: string;
  weightedSets: number;
  previousWeightedSets: number;
  direction: 'up' | 'down' | 'same';
}

/**
 * Compares the session's weighted sets per muscle with the previous session's.
 *
 * The list walks THIS session's trained muscles (in `MUSCLES` order), so it
 * answers exactly the question the section asks — "for each muscle I trained
 * today, is that more or less than last time?". A muscle that was trained last
 * time but not today is deliberately absent: this is not a "what did you skip"
 * report, and inventing a negative row for every untouched muscle would bury
 * the ones that did change.
 *
 * A muscle with no previous work reads as `up` from 0, which is honest for a
 * first-time stimulus. Returns an empty list when there is no previous session,
 * so the caller omits the line rather than fabricating a before/after.
 */
function buildMuscleDeltas(
  current: SessionMuscles,
  previous: SessionMuscles | undefined,
): MuscleDelta[] {
  if (previous === undefined) return [];

  const previousBySlug = new Map(previous.rows.map((row) => [row.slug, row.weightedSets]));
  return current.rows.map((row) => {
    const previousWeightedSets = round2(previousBySlug.get(row.slug) ?? 0);
    let direction: 'up' | 'down' | 'same' = 'same';
    if (row.weightedSets > previousWeightedSets) direction = 'up';
    else if (row.weightedSets < previousWeightedSets) direction = 'down';
    return {
      slug: row.slug,
      label: row.label,
      weightedSets: row.weightedSets,
      previousWeightedSets,
      direction,
    };
  });
}

/**
 * Text of one muscle delta, e.g. `Chest +2 sets` or `Biceps −0.5 sets`.
 *
 * The unit is named explicitly because a bare "Chest +2" next to a volume list
 * reads as kilograms. Weighted sets can be fractional (a secondary muscle earns
 * 0.5 per set), so halves are shown and whole numbers are not padded.
 */
function muscleDeltaLabel(delta: MuscleDelta): string {
  if (delta.direction === 'same') return `${delta.label} same`;
  const amount = Math.abs(delta.weightedSets - delta.previousWeightedSets);
  const sign = delta.direction === 'up' ? '+' : '−';
  return `${delta.label} ${sign}${amount.toFixed(amount % 1 === 0 ? 0 : 1)} sets`;
}

/** Direction colour of a progression chip. */
function directionColor(
  direction: 'up' | 'down' | 'same' | 'new',
  colors: { success: string; danger: string; textMuted: string; accent: string },
): string {
  if (direction === 'up') return colors.success;
  if (direction === 'down') return colors.danger;
  if (direction === 'new') return colors.accent;
  return colors.textMuted;
}

/** Delta text of a progression chip. */
function deltaLabel(entry: {
  direction: 'up' | 'down' | 'same' | 'new';
  deltaPct?: number;
}): string {
  if (entry.direction === 'new') return 'New';
  if (entry.direction === 'same') return 'Same';
  if (entry.deltaPct === undefined) return entry.direction === 'up' ? 'Up' : 'Down';
  const sign = entry.deltaPct > 0 ? '+' : '';
  return `${sign}${entry.deltaPct.toFixed(1)} %`;
}

export default function SessionDetailScreen() {
  const theme = useTheme();
  const { colors } = theme;
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ id: string }>();
  const sessionId = params.id ?? '';
  const { settings } = useSettings();
  const unit = settings.weightUnit;
  const { exercises, loading: exercisesLoading } = useExercises();
  const { workout, start, addExercise } = useActiveWorkout();
  const summary = useWorkoutSummary(sessionId);

  // ---- Local state -------------------------------------------------------
  /**
   * Edit mode scope, deliberately restricted.
   *
   * Only the session `title`, `notes` and `bodyWeightKg` are editable here.
   * Correcting an individual set (reps/weight/RPE) is out of scope: a set row
   * would need its own stepper pair, and a wrong value is far more safely fixed
   * by repeating the workout than by editing stored history in place. Adding
   * that editor is a UI-only change on top of `sessionRepository.save`, which
   * already accepts a whole session.
   */
  const [editing, setEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftNotes, setDraftNotes] = useState('');
  const [draftWeight, setDraftWeight] = useState('');
  const [saving, setSaving] = useState(false);
  /**
   * The object returned by the last save. `useWorkoutSummary` only re-reads on
   * the shared data-version signal, which a repository write does not bump, so
   * keeping the stored result here is what makes the three editable fields
   * truthful immediately. They are the only fields the editor can touch, so
   * the derived volume/set/rep numbers stay correct.
   */
  const [savedSession, setSavedSession] = useState<WorkoutSession | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirming, setDeleteConfirming] = useState(false);
  const [repeatOpen, setRepeatOpen] = useState(false);

  // `summary.session` is the authority: if the session disappears (deleted from
  // another screen), the local copy must not keep rendering it.
  const session =
    summary.session === undefined
      ? undefined
      : savedSession !== null && savedSession.id === summary.session.id
        ? savedSession
        : summary.session;

  const nameById = useMemo(
    () => new Map(exercises.map((exercise) => [exercise.id, exercise.name])),
    [exercises],
  );
  const muscleById = useMemo(
    () => new Map(exercises.map((exercise) => [exercise.id, exercise.muscleGroup])),
    [exercises],
  );

  const setGroups = useMemo(
    () => groupSetsByExercise(session?.sets ?? []),
    [session],
  );

  const exerciseIdsToRepeat = useMemo(
    () => (session ? uniqueExerciseIds(session) : []),
    [session],
  );

  // ---- Per-session muscle summary ----------------------------------------
  /** Which silhouette the mini map draws. Defaults to the front view. */
  const [bodySide, setBodySide] = useState<BodySide>('front');

  const handleBodySideChange = useCallback((value: string) => {
    setBodySide(value === 'back' ? 'back' : 'front');
  }, []);

  /**
   * The previous session for the per-muscle comparison, read straight from the
   * repository inside this file.
   *
   * `useWorkoutSummary` already calls `sessionRepository.getPreviousSessionBefore`
   * internally but does not expose the result, and `src/**` is off limits for
   * this change, so the comparison loads it here through the screen's own load
   * path instead.
   */
  const [previousLoaded, setPreviousLoaded] = useState<{
    /** Id of the session this answer was computed for; `null` = nothing yet. */
    key: string | null;
    session: WorkoutSession | undefined;
  }>({ key: null, session: undefined });

  /**
   * The session as the *store* sees it, which is what the previous-session
   * lookup must be keyed on.
   *
   * `session` above prefers the locally edited copy (`savedSession`), whose
   * identity changes on every title/notes/body-weight save. Which session came
   * before this one cannot change because a note was edited, so the effect keys
   * on `summary.session` — a reference the hook only replaces when the data
   * version changes — instead of on the merged object.
   *
   * `loading`-style derivation instead of a synchronous `setState` in the
   * effect body: the stored answer only counts while it matches the current
   * session id, so a stale read can never decorate the wrong session. This is
   * the same pattern `useWorkoutSummary` uses (`settledKey` vs `requestKey`).
   */
  const storedSession = summary.session;
  const previousKey = storedSession === undefined ? null : storedSession.id;
  const previousSession =
    previousKey !== null && previousLoaded.key === previousKey
      ? previousLoaded.session
      : undefined;

  useEffect(() => {
    if (storedSession === undefined) return;
    const key = storedSession.id;

    let cancelled = false;
    sessionRepository
      .getPreviousSessionBefore(storedSession)
      .then((previous) => {
        if (cancelled) return;
        setPreviousLoaded({ key, session: previous });
      })
      .catch((error: unknown) => {
        // The comparison is a bonus, not the point of the screen: a read failure
        // simply hides the delta line.
        console.warn('[IronLog] Failed to read the previous session.', error);
        if (!cancelled) setPreviousLoaded({ key, session: undefined });
      });

    return () => {
      cancelled = true;
    };
  }, [storedSession]);

  const exerciseById = useMemo(
    () => new Map(exercises.map((exercise) => [exercise.id, exercise])),
    [exercises],
  );

  /** This session's muscles, from its own completed working sets. */
  const sessionMuscles = useMemo(
    () => (session === undefined ? undefined : buildSessionMuscles(session.sets, exerciseById)),
    [exerciseById, session],
  );

  /** The previous session's muscles, for the per-muscle delta only. */
  const previousSessionMuscles = useMemo(
    () =>
      previousSession === undefined
        ? undefined
        : buildSessionMuscles(previousSession.sets, exerciseById),
    [exerciseById, previousSession],
  );

  /**
   * Per-muscle change against the previous session. Empty when there is no
   * previous session, so the UI omits the line instead of fabricating a
   * before/after from a single snapshot.
   */
  const muscleDeltas = useMemo(
    () =>
      sessionMuscles === undefined
        ? []
        : buildMuscleDeltas(sessionMuscles, previousSessionMuscles),
    [previousSessionMuscles, sessionMuscles],
  );

  // ---- Handlers ----------------------------------------------------------
  const handleBack = useCallback(() => {
    router.back();
  }, []);

  const handleBeginEdit = useCallback(() => {
    if (!session) return;
    setDraftTitle(session.title ?? '');
    setDraftNotes(session.notes ?? '');
    setDraftWeight(
      session.bodyWeightKg === undefined
        ? ''
        : String(displayWeightFromKg(session.bodyWeightKg, unit, 1)),
    );
    setEditing(true);
  }, [session, unit]);

  const handleCancelEdit = useCallback(() => {
    setEditing(false);
  }, []);

  const handleSave = useCallback(async () => {
    if (!session || saving) return;
    setSaving(true);

    // Optional fields are rebuilt from scratch: spreading `session` first would
    // resurrect a value the user just cleared. The three stripped keys are
    // re-added below only when they still have a value.
    const {
      title: _previousTitle,
      notes: _previousNotes,
      bodyWeightKg: _previousBodyWeight,
      ...rest
    } = session;

    const title = draftTitle.trim();
    const notes = draftNotes.trim();
    const typedWeight = Number(draftWeight.trim().replace(',', '.'));
    const hasWeight = draftWeight.trim() !== '' && Number.isFinite(typedWeight) && typedWeight > 0;

    // Storage is always kilograms; the typed number is in the user's unit.
    const next: WorkoutSession = {
      ...rest,
      ...(title === '' ? {} : { title }),
      ...(notes === '' ? {} : { notes }),
      ...(hasWeight ? { bodyWeightKg: roundTo(toKgFromDisplay(typedWeight, unit), 2) } : {}),
    };

    try {
      const saved = await sessionRepository.save(next);
      setSavedSession(saved);
      setEditing(false);
    } catch (error: unknown) {
      console.warn('[IronLog] Failed to save the session.', error);
    } finally {
      setSaving(false);
    }
  }, [draftNotes, draftTitle, draftWeight, saving, session, unit]);

  const handleAskDelete = useCallback(() => {
    setDeleteConfirming(false);
    setDeleteOpen(true);
  }, []);

  const handleCloseDelete = useCallback(() => {
    setDeleteOpen(false);
    setDeleteConfirming(false);
  }, []);

  const handleDelete = useCallback(async () => {
    if (!session) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {
      /* ignore — haptics unavailable (simulator, web, low power mode) */
    });
    try {
      await sessionRepository.remove(session.id);
    } catch (error: unknown) {
      console.warn('[IronLog] Failed to delete the session.', error);
    }
    setDeleteOpen(false);
    router.back();
  }, [session]);

  const launchRepeat = useCallback(() => {
    if (!session) return;
    const title = session.title;
    start(title === undefined || title.trim() === '' ? undefined : { title });
    for (const exerciseId of exerciseIdsToRepeat) {
      addExercise(exerciseId);
    }
    router.replace('/workout');
  }, [addExercise, exerciseIdsToRepeat, session, start]);

  const handleRepeat = useCallback(() => {
    if (!session) return;
    // A live draft holds unsaved sets, so replacing it always needs a prompt.
    if (workout !== null) {
      setRepeatOpen(true);
      return;
    }
    launchRepeat();
  }, [launchRepeat, session, workout]);

  const handleConfirmRepeat = useCallback(() => {
    setRepeatOpen(false);
    launchRepeat();
  }, [launchRepeat]);

  const handleCloseRepeat = useCallback(() => {
    setRepeatOpen(false);
  }, []);

  // ---- Not found ---------------------------------------------------------
  if (!session) {
    return (
      <View
        style={[
          styles.root,
          { backgroundColor: colors.bg, paddingTop: insets.top + spacing.sm },
        ]}
      >
        <View style={styles.headerRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Go back"
            onPress={handleBack}
            hitSlop={spacing.sm}
            style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
          >
            <BackIcon size={22} color={colors.text} />
          </Pressable>
          <Text
            accessibilityRole="header"
            numberOfLines={1}
            style={[styles.headerTitle, { color: colors.text }]}
          >
            Session
          </Text>
          <View style={styles.iconButton} />
        </View>
        <EmptyState
          title={summary.loading ? 'Loading session' : 'Session not found'}
          message={
            summary.loading
              ? 'Reading the session from storage.'
              : 'This workout is no longer stored on this device.'
          }
          actionLabel="Back to history"
          onAction={handleBack}
        />
      </View>
    );
  }

  const sessionTitle = session.title ?? 'Workout';
  const comparisonRows = summary.comparison;

  return (
    <View style={[styles.root, { backgroundColor: colors.bg }]}>
      {/* Header --------------------------------------------------------- */}
      <View style={[styles.headerRow, { paddingTop: insets.top + spacing.sm }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={handleBack}
          hitSlop={spacing.sm}
          style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
        >
          <BackIcon size={22} color={colors.text} />
        </Pressable>

        <Text
          accessibilityRole="header"
          numberOfLines={1}
          style={[styles.headerTitle, { color: colors.text }]}
        >
          {editing ? 'Edit session' : sessionTitle}
        </Text>

        {editing ? (
          <View style={styles.headerActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Cancel editing"
              onPress={handleCancelEdit}
              hitSlop={spacing.sm}
              style={({ pressed }) => [styles.textButton, pressed && styles.pressed]}
            >
              <Text style={[styles.textButtonLabel, { color: colors.textSecondary }]}>
                Cancel
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Save changes"
              accessibilityState={{ disabled: saving, busy: saving }}
              disabled={saving}
              onPress={() => {
                void handleSave();
              }}
              hitSlop={spacing.sm}
              style={({ pressed }) => [
                styles.textButton,
                saving && styles.disabled,
                pressed && !saving && styles.pressed,
              ]}
            >
              <Text style={[styles.textButtonLabel, { color: colors.accent }]}>
                {saving ? 'Saving' : 'Save'}
              </Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.headerActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Edit session"
              onPress={handleBeginEdit}
              hitSlop={spacing.sm}
              style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
            >
              <PencilIcon size={20} color={colors.textSecondary} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Delete session"
              onPress={handleAskDelete}
              hitSlop={spacing.sm}
              style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
            >
              <TrashIcon size={20} color={colors.danger} />
            </Pressable>
          </View>
        )}
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: spacing.xxxl },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        {/* Hero --------------------------------------------------------- */}
        <View style={styles.section}>
          <Text style={[styles.heroDate, { color: colors.textSecondary }]}>
            {`${formatRelativeDay(session.date)} · ${formatShortDate(
              parseISODate(session.date),
            )}, ${parseISODate(session.date).getFullYear()}`}
          </Text>
          <View style={styles.tileRow}>
            <StatTile label="Duration" value={summary.duration} />
            <StatTile
              label="Volume"
              value={groupThousands(displayWeightFromKg(summary.volume, unit, 0))}
              unit={unit}
            />
          </View>
          <View style={styles.tileRow}>
            <StatTile label="Working sets" value={String(summary.workingSets)} />
            <StatTile label="Total reps" value={String(summary.totalReps)} />
          </View>
        </View>

        {/* Editing ----------------------------------------------------- */}
        {editing ? (
          <View style={styles.section}>
            <SectionHeader title="Details" />
            <Card>
              <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>
                Title
              </Text>
              <TextInput
                accessibilityLabel="Session title"
                value={draftTitle}
                onChangeText={setDraftTitle}
                placeholder="Workout"
                placeholderTextColor={colors.textMuted}
                returnKeyType="done"
                maxLength={80}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.surfaceSunken,
                    borderColor: colors.border,
                    color: colors.text,
                  },
                ]}
              />

              <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>
                Notes
              </Text>
              <TextInput
                accessibilityLabel="Session notes"
                value={draftNotes}
                onChangeText={setDraftNotes}
                placeholder="How did it feel?"
                placeholderTextColor={colors.textMuted}
                multiline
                numberOfLines={4}
                style={[
                  styles.input,
                  styles.inputMultiline,
                  {
                    backgroundColor: colors.surfaceSunken,
                    borderColor: colors.border,
                    color: colors.text,
                  },
                ]}
              />

              <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>
                {`Body weight (${unit})`}
              </Text>
              <TextInput
                accessibilityLabel={`Body weight in ${unit}`}
                value={draftWeight}
                onChangeText={setDraftWeight}
                placeholder="Optional"
                placeholderTextColor={colors.textMuted}
                keyboardType="decimal-pad"
                returnKeyType="done"
                maxLength={6}
                style={[
                  styles.input,
                  styles.inputNumeric,
                  {
                    backgroundColor: colors.surfaceSunken,
                    borderColor: colors.border,
                    color: colors.text,
                  },
                ]}
              />
            </Card>
          </View>
        ) : null}

        {/* Progression ------------------------------------------------- */}
        <View style={styles.section}>
          <SectionHeader title="Compared to last time" />
          {comparisonRows.length > 0 ? (
            <Card padded={false}>
              {comparisonRows.map((entry, index) => {
                const accent = directionColor(entry.direction, colors);
                const name =
                  entry.exerciseName ?? nameById.get(entry.exerciseId) ?? 'Exercise';
                const previous = entry.previousBest;
                const current = entry.currentBest;

                return (
                  <View key={entry.exerciseId}>
                    {index > 0 ? <Divider inset={spacing.lg} /> : null}
                    <View style={styles.compareRow}>
                      <View style={styles.compareText}>
                        <Text
                          numberOfLines={1}
                          style={[styles.compareName, { color: colors.text }]}
                        >
                          {name}
                        </Text>
                        <Text style={[styles.compareValues, { color: colors.textMuted }]}>
                          {previous
                            ? `${compactWeight(previous.weightKg, unit)} × ${previous.reps}`
                            : '—'}
                          {'  →  '}
                          {current
                            ? `${compactWeight(current.weightKg, unit)} × ${current.reps}`
                            : '—'}
                        </Text>
                      </View>
                      <View
                        accessible
                        accessibilityLabel={`Change ${deltaLabel(entry)}, ${name}`}
                        style={[
                          styles.deltaChip,
                          {
                            backgroundColor:
                              entry.direction === 'new'
                                ? colors.accentMuted
                                : colors.surfaceSunken,
                          },
                        ]}
                      >
                        {entry.direction === 'up' ? (
                          <ArrowUpIcon size={12} color={accent} />
                        ) : entry.direction === 'down' ? (
                          <ArrowDownIcon size={12} color={accent} />
                        ) : null}
                        <Text style={[styles.deltaLabel, { color: accent }]}>
                          {deltaLabel(entry)}
                        </Text>
                      </View>
                    </View>
                  </View>
                );
              })}
            </Card>
          ) : (
            <Card>
              <Text style={[styles.mutedNote, { color: colors.textMuted }]}>
                First time logging these movements.
              </Text>
            </Card>
          )}
        </View>

        {/* Personal records -------------------------------------------- */}
        {summary.newPRs.length > 0 ? (
          <View style={styles.section}>
            <Card
              style={[
                styles.prCard,
                { backgroundColor: colors.accentMuted, borderColor: colors.accent },
              ]}
            >
              <View style={styles.prHeader}>
                <TrophyIcon size={18} color={colors.accent} />
                <Text style={[styles.prTitle, { color: colors.accent }]}>
                  {summary.newPRs.length === 1
                    ? 'New personal record'
                    : `${summary.newPRs.length} new personal records`}
                </Text>
              </View>
              {summary.newPRs.map((record) => (
                <Text
                  key={record.id}
                  style={[styles.prLine, { color: colors.text }]}
                >
                  {`${nameById.get(record.exerciseId) ?? 'Exercise'} · ${prTypeLabel(
                    record.type,
                  )} ${prValueLabel(record, unit)}`}
                </Text>
              ))}
            </Card>
          </View>
        ) : null}

        {/* Muscles trained ---------------------------------------------- */}
        {sessionMuscles !== undefined ? (
          <View style={styles.section}>
            <SectionHeader
              title="Muscles trained"
              subtitle="This session only — not the rolling weekly map."
            />
            <Card style={styles.muscleCard}>
              <SegmentedControl
                options={SESSION_SIDE_OPTIONS}
                value={bodySide}
                onChange={handleBodySideChange}
              />
              {/*
                A per-session picture, NOT the home screen's rolling heatmap:
                `sessionMuscles.snapshot` is built from this session's sets only
                (see `buildSessionMuscles`), so a level here means "how much of
                this workout landed on that muscle", not "how much of the last
                seven days".
              */}
              <BodyMap
                status={sessionMuscles.snapshot}
                side={bodySide}
                height={SESSION_BODY_MAP_HEIGHT}
                animated={false}
              />
              <HeatmapLegend mode="volume" labels={['Untrained', 'Most worked']} />

              {sessionMuscles.rows.length > 0 ? (
                <View style={styles.muscleList}>
                  {sessionMuscles.rows.map((row, index) => (
                    <View key={row.slug}>
                      {index > 0 ? <Divider /> : null}
                      <View style={styles.muscleRow}>
                        <Text style={[styles.muscleName, { color: colors.text }]}>
                          {row.label}
                        </Text>
                        <Text style={[styles.muscleSets, { color: colors.textMuted }]}>
                          {row.sets === 1 ? '1 set' : `${row.sets} sets`}
                        </Text>
                        <Text style={[styles.muscleVolume, { color: colors.textSecondary }]}>
                          {compactVolume(row.volumeKg, unit)}
                        </Text>
                      </View>
                    </View>
                  ))}
                </View>
              ) : (
                // While the exercise library is still loading there are no
                // targets to resolve yet, so an empty list here would be a lie:
                // say that it is loading instead of "nothing was trained".
                <Text style={[styles.mutedNote, { color: colors.textMuted }]}>
                  {exercisesLoading
                    ? 'Reading the exercise library to resolve muscle targets.'
                    : 'No completed working sets were recorded in this session.'}
                </Text>
              )}
            </Card>

            {/*
              Per-muscle change vs the previous session. Rendered only when a
              previous session exists AND produced muscle data — there is no
              honest "before" otherwise, so the line is omitted rather than
              filled with zeros.
            */}
            {muscleDeltas.length > 0 ? (
              <View style={styles.deltaLineWrap}>
                <Text style={[styles.deltaLineTitle, { color: colors.textMuted }]}>
                  Compared with the previous session:
                </Text>
                <Text style={[styles.deltaLineBody, { color: colors.textSecondary }]}>
                  {muscleDeltas.map((delta, index) => (
                    <Text key={delta.slug}>
                      {index > 0 ? <Text style={{ color: colors.textMuted }}>{' · '}</Text> : null}
                      <Text
                        style={{
                          color:
                            delta.direction === 'up'
                              ? colors.success
                              : delta.direction === 'down'
                                ? colors.danger
                                : colors.textMuted,
                        }}
                      >
                        {muscleDeltaLabel(delta)}
                      </Text>
                    </Text>
                  ))}
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {/* Sets --------------------------------------------------------- */}
        <View style={styles.section}>
          <SectionHeader title="Sets" />
          {setGroups.length > 0 ? (
            <View style={styles.stack}>
              {setGroups.map((group) => {
                const groupName = nameById.get(group.exerciseId) ?? 'Exercise';
                const muscle = muscleById.get(group.exerciseId);
                const muscleLabel = muscle
                  ? MUSCLE_GROUPS.find((entry) => entry.value === muscle)?.label
                  : undefined;
                const workingSets = group.sets.filter((set) => !set.isWarmup && set.isDone)
                  .length;
                const groupVolume = group.sets.reduce(
                  (total, set) => total + setVolume(set),
                  0,
                );

                return (
                  <Card key={group.exerciseId}>
                    <View style={styles.setGroupHeader}>
                      <Text
                        numberOfLines={1}
                        style={[styles.setGroupName, { color: colors.text }]}
                      >
                        {groupName}
                      </Text>
                      {muscleLabel ? (
                        <View
                          style={[
                            styles.muscleChip,
                            { backgroundColor: colors.surfaceSunken },
                          ]}
                        >
                          <Text
                            style={[styles.muscleChipLabel, { color: colors.textSecondary }]}
                          >
                            {muscleLabel}
                          </Text>
                        </View>
                      ) : null}
                    </View>

                    {group.sets.map((set) => (
                      <View
                        key={set.id}
                        style={[styles.setRow, set.isWarmup && styles.setRowWarmup]}
                      >
                        <Text
                          style={[
                            styles.setNumber,
                            {
                              color: set.isWarmup ? colors.accent : colors.textMuted,
                              backgroundColor: set.isWarmup
                                ? colors.accentMuted
                                : 'transparent',
                            },
                          ]}
                        >
                          {set.isWarmup ? 'W' : set.setNumber}
                        </Text>
                        <Text style={[styles.setValue, { color: colors.text }]}>
                          {`${set.reps} × ${compactWeight(set.weightKg, unit)}`}
                        </Text>
                        {set.rpe !== undefined ? (
                          <View
                            style={[styles.rpeBadge, { borderColor: colors.borderStrong }]}
                          >
                            <Text style={[styles.rpeLabel, { color: colors.textSecondary }]}>
                              {`RPE ${set.rpe}`}
                            </Text>
                          </View>
                        ) : null}
                        <View style={styles.setDone}>
                          {set.isDone ? (
                            <CheckIcon size={16} color={colors.success} />
                          ) : (
                            <Text style={[styles.setSkipped, { color: colors.textMuted }]}>
                              –
                            </Text>
                          )}
                        </View>
                      </View>
                    ))}

                    <Text style={[styles.setGroupFooter, { color: colors.textMuted }]}>
                      {`${workingSets === 1 ? '1 set' : `${workingSets} sets`} · ${compactVolume(
                        groupVolume,
                        unit,
                      )} volume`}
                    </Text>
                  </Card>
                );
              })}
            </View>
          ) : (
            <Card>
              <Text style={[styles.mutedNote, { color: colors.textMuted }]}>
                No sets were stored with this session.
              </Text>
            </Card>
          )}
        </View>

        {/* Notes ------------------------------------------------------- */}
        {session.notes !== undefined && session.notes.trim() !== '' ? (
          <View style={styles.section}>
            <SectionHeader title="Notes" />
            <Card>
              <Text style={[styles.notesText, { color: colors.textSecondary }]}>
                {session.notes}
              </Text>
            </Card>
          </View>
        ) : null}

        {/* Body weight ------------------------------------------------- */}
        {session.bodyWeightKg !== undefined ? (
          <View style={styles.section}>
            <Card padded={false}>
              <ListRow
                title="Body weight"
                right={
                  <View style={styles.bodyWeightValue}>
                    <ScaleIcon size={18} color={colors.textMuted} />
                    {session.bodyWeightKg === undefined ? null : (
                      <Text style={[styles.bodyWeightText, { color: colors.text }]}>
                        {compactWeight(session.bodyWeightKg, unit)}
                      </Text>
                    )}
                  </View>
                }
              />
            </Card>
          </View>
        ) : null}
      </ScrollView>

      {/* Sticky footer -------------------------------------------------- */}
      <View
        style={[
          styles.footer,
          {
            paddingBottom: insets.bottom + spacing.md,
            backgroundColor: colors.surface,
            borderTopColor: colors.border,
          },
        ]}
      >
        <Button
          label="Repeat this workout"
          onPress={handleRepeat}
          variant="primary"
          size="lg"
          fullWidth
        />
      </View>

      {/* Delete confirmation -------------------------------------------- */}
      <Sheet
        visible={deleteOpen}
        onClose={handleCloseDelete}
        title={deleteConfirming ? 'Confirm delete' : 'Delete session'}
      >
        <Text style={[styles.sheetText, { color: colors.textSecondary }]}>
          {deleteConfirming
            ? `${sessionTitle} and all of its sets will be removed. This cannot be undone.`
            : `${sessionTitle} and every set in it will be deleted.`}
        </Text>
        <View style={styles.sheetActions}>
          {deleteConfirming ? (
            <Button
              label="Delete permanently"
              onPress={() => {
                void handleDelete();
              }}
              variant="danger"
              size="lg"
              fullWidth
            />
          ) : (
            <Button
              label="Delete session"
              onPress={() => {
                setDeleteConfirming(true);
              }}
              variant="danger"
              size="lg"
              fullWidth
            />
          )}
          <Button
            label={deleteConfirming ? 'Keep session' : 'Cancel'}
            onPress={handleCloseDelete}
            variant="ghost"
            size="lg"
            fullWidth
          />
        </View>
      </Sheet>

      {/* Repeat confirmation -------------------------------------------- */}
      <Sheet visible={repeatOpen} onClose={handleCloseRepeat} title="Workout in progress">
        <Text style={[styles.sheetText, { color: colors.textSecondary }]}>
          A workout is already in progress. Starting this one replaces the current draft,
          including any sets you have not finished.
        </Text>
        <View style={styles.sheetActions}>
          <Button
            label="Discard and repeat"
            onPress={handleConfirmRepeat}
            variant="danger"
            size="lg"
            fullWidth
          />
          <Button
            label="Keep current workout"
            onPress={handleCloseRepeat}
            variant="ghost"
            size="lg"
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
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: layout.screenPadding,
    paddingBottom: spacing.sm,
    gap: spacing.sm,
  },
  headerTitle: {
    flex: 1,
    fontSize: fontSizes.title3,
    fontWeight: fontWeights.semibold,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  iconButton: {
    minWidth: minTouchTarget,
    minHeight: minTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
  },
  textButton: {
    minHeight: minTouchTarget,
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
  },
  textButtonLabel: {
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.semibold,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: layout.screenPadding,
    paddingTop: spacing.md,
  },
  section: {
    marginBottom: layout.sectionGap,
  },
  stack: {
    gap: spacing.md,
  },
  heroDate: {
    fontSize: fontSizes.footnote,
    fontWeight: fontWeights.medium,
    marginBottom: spacing.md,
  },
  tileRow: {
    flexDirection: 'row',
    gap: spacing.md,
    marginBottom: spacing.md,
  },
  fieldLabel: {
    fontSize: fontSizes.caption2,
    fontWeight: fontWeights.semibold,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    marginBottom: spacing.xs,
  },
  input: {
    borderRadius: radius.sm,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    fontSize: fontSizes.body,
    marginBottom: spacing.lg,
  },
  inputMultiline: {
    minHeight: 96,
    lineHeight: lineHeights.normal,
    textAlignVertical: 'top',
  },
  inputNumeric: {
    fontFamily: fontFamily.mono,
    ...tabularNums,
  },
  compareRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    gap: spacing.md,
  },
  compareText: {
    flex: 1,
  },
  compareName: {
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.medium,
  },
  compareValues: {
    marginTop: spacing.xxs,
    fontSize: fontSizes.footnote,
    fontWeight: fontWeights.regular,
    ...tabularNums,
  },
  deltaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xxs,
    paddingHorizontal: CHIP_PADDING_H,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
  },
  deltaLabel: {
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.semibold,
    ...tabularNums,
  },
  prCard: {
    borderWidth: 1,
  },
  prHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  prTitle: {
    fontSize: fontSizes.footnote,
    fontWeight: fontWeights.semibold,
    letterSpacing: 0.2,
  },
  prLine: {
    marginTop: spacing.xs,
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.medium,
  },
  /** The mini body-map card: control on top, figure, then the trained list. */
  muscleCard: {
    gap: spacing.sm,
  },
  muscleList: {
    marginTop: spacing.xs,
  },
  muscleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    gap: spacing.sm,
  },
  muscleName: {
    flex: 1,
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.medium,
  },
  muscleSets: {
    fontSize: fontSizes.footnote,
    fontWeight: fontWeights.regular,
    ...tabularNums,
  },
  muscleVolume: {
    minWidth: 84,
    textAlign: 'right',
    fontSize: fontSizes.footnote,
    fontWeight: fontWeights.medium,
    fontFamily: fontFamily.mono,
    ...tabularNums,
  },
  deltaLineWrap: {
    marginTop: spacing.sm,
  },
  deltaLineTitle: {
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.semibold,
    letterSpacing: 0.3,
  },
  deltaLineBody: {
    marginTop: spacing.xxs,
    fontSize: fontSizes.footnote,
    lineHeight: lineHeights.tight,
    fontWeight: fontWeights.medium,
    ...tabularNums,
  },
  setGroupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
    gap: spacing.sm,
  },
  setGroupName: {
    flex: 1,
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.semibold,
  },
  muscleChip: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xxs,
    borderRadius: radius.pill,
  },
  muscleChipLabel: {
    fontSize: fontSizes.caption2,
    fontWeight: fontWeights.medium,
  },
  setRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    gap: spacing.sm,
  },
  setRowWarmup: {
    opacity: 0.55,
  },
  setNumber: {
    minWidth: 22,
    textAlign: 'center',
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.semibold,
    borderRadius: radius.xs,
    overflow: 'hidden',
    ...tabularNums,
  },
  setValue: {
    flex: 1,
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.medium,
    fontFamily: fontFamily.mono,
    ...tabularNums,
  },
  rpeBadge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xxs,
    borderRadius: radius.xs,
    borderWidth: 1,
  },
  rpeLabel: {
    fontSize: fontSizes.caption2,
    fontWeight: fontWeights.semibold,
    ...tabularNums,
  },
  setDone: {
    width: 20,
    alignItems: 'flex-end',
  },
  setSkipped: {
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.medium,
  },
  setGroupFooter: {
    marginTop: spacing.sm,
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.medium,
    ...tabularNums,
  },
  notesText: {
    fontSize: fontSizes.subhead,
    lineHeight: lineHeights.relaxed,
    fontWeight: fontWeights.regular,
  },
  bodyWeightValue: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  bodyWeightText: {
    fontSize: fontSizes.body,
    fontWeight: fontWeights.medium,
    fontFamily: fontFamily.mono,
    ...tabularNums,
  },
  mutedNote: {
    fontSize: fontSizes.footnote,
    lineHeight: lineHeights.tight,
    fontWeight: fontWeights.regular,
  },
  footer: {
    paddingHorizontal: layout.screenPadding,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  sheetText: {
    fontSize: fontSizes.subhead,
    lineHeight: lineHeights.normal,
    fontWeight: fontWeights.regular,
  },
  sheetActions: {
    marginTop: spacing.xl,
    gap: spacing.md,
  },
  disabled: {
    opacity: 0.5,
  },
  pressed: {
    opacity: 0.6,
  },
});
