import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BarChart, LineChart, type BarChartDatum, type LineChartPoint } from '@/components/charts';
import { BackIcon, PencilIcon, TrophyIcon } from '@/components/icons';
import {
  Button,
  Card,
  EmptyState,
  FadeIn,
  SectionHeader,
  StatTile,
} from '@/components/ui';
import {
  exerciseRepository,
  personalRecordRepository,
  sessionRepository,
} from '@/data/repositories';
import {
  bestSetForExercise,
  estimateOneRepMax,
  setVolume,
} from '@/domain/calc';
import {
  EQUIPMENT,
  MUSCLE_GROUPS,
  PR_TYPES,
  type Exercise,
  type ExerciseSet,
  type PersonalRecord,
  type PRType,
  type WorkoutSession,
} from '@/domain/types';
import {
  ExerciseFormSheet,
  useActiveWorkout,
  useExercise,
  useHistory,
  useSettings,
} from '@/features';
import {
  formatDuration,
  formatRelativeDay,
  formatShortDate,
} from '@/lib/dates';
import { displayWeightFromKg, type WeightUnit } from '@/lib/units';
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

/** Delay between staggered section entrances. */
const STAGGER_MS = 60;
/** How many sessions the "recent sessions" list shows. */
const RECENT_SESSION_COUNT = 5;
/** How many sessions the per-exercise volume chart shows. */
const VOLUME_SESSION_COUNT = 8;
/** Reserved vertical space for the pinned action bar (button + padding). */
const STICKY_BAR_HEIGHT = 52 + spacing.md * 2;

/** One exercise plus the records and sessions that reference it. */
interface DetailData {
  exerciseId: string;
  /**
   * The stored exercise, or `undefined` when storage has no movement with this
   * id (deleted, or a hand-written link). Holding it here gives the screen a
   * definitive answer even before the shared library store finishes loading.
   */
  exercise?: Exercise;
  records: PersonalRecord[];
  sessions: WorkoutSession[];
}

/** Display label of a muscle group, sourced from the domain's ordered list. */
function muscleGroupLabel(group: Exercise['muscleGroup']): string {
  const match = MUSCLE_GROUPS.find((entry) => entry.value === group);
  return match ? match.label : group;
}

/** Display label of an equipment type, sourced from the domain's list. */
function equipmentLabel(equipment: Exercise['equipment']): string {
  const match = EQUIPMENT.find((entry) => entry.value === equipment);
  return match ? match.label : equipment;
}

/** Display label of a PR metric type, sourced from the domain's ordered list. */
function prTypeLabel(type: PRType): string {
  const match = PR_TYPES.find((entry) => entry.value === type);
  return match ? match.label : type;
}

/**
 * Formats a stored kg value as a numeric string in the user's unit, keeping one
 * decimal only when the value actually has one. Weights are converted here and
 * only here: nothing but kilograms is ever stored.
 */
function displayNumber(kg: number, unit: WeightUnit): string {
  const value = displayWeightFromKg(kg, unit, 1);
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

/**
 * Trims a value that is *already* in the display unit. Used for chart points,
 * which are converted once when the series is built — re-converting them here
 * would square the unit change.
 */
function unitNumber(value: number): string {
  const rounded = Math.round(value);
  return Number.isInteger(value) ? String(rounded) : value.toFixed(1);
}

/** Numeric + unit pair used by a `StatTile`. */
interface TileValue {
  value: string;
  unit?: string;
}

/** Formats one PR for display. `maxReps` is a rep count, everything else is kg. */
function tileValueFor(record: PersonalRecord, unit: WeightUnit): TileValue {
  if (record.type === 'maxReps') {
    return { value: String(Math.round(record.value)), unit: 'reps' };
  }
  return { value: displayNumber(record.value, unit), unit };
}

/** RPE rendered without a trailing ".0" for whole values. */
function formatRpe(rpe: number): string {
  return Number.isInteger(rpe) ? String(rpe) : rpe.toFixed(1);
}

/** "80 kg × 8 @ RPE 8" for one set, in the user's weight unit. */
function formatSetLine(set: ExerciseSet, unit: WeightUnit): string {
  const base = `${displayNumber(set.weightKg, unit)} ${unit} × ${set.reps}`;
  return set.rpe === undefined ? base : `${base} @ RPE ${formatRpe(set.rpe)}`;
}

/** Completed working-set volume of one exercise inside one session, in kg. */
function exerciseVolumeKg(session: WorkoutSession, exerciseId: string): number {
  return session.sets.reduce(
    (total, set) => (set.exerciseId === exerciseId ? total + setVolume(set) : total),
    0,
  );
}

/** Completed work sets of one exercise inside one session. */
function exerciseSets(session: WorkoutSession, exerciseId: string): ExerciseSet[] {
  return session.sets.filter((set) => set.exerciseId === exerciseId);
}

/**
 * Loads the records, sessions and existence flag of one exercise. Pure I/O, no
 * React state.
 *
 * `exerciseRepository.getById` is read here rather than relying on the cached
 * library alone: the library store treats "loaded, but empty" and "still
 * loading" the same way, so a deep link to a deleted exercise would otherwise
 * wait forever instead of falling through to the not-found state.
 */
async function loadDetail(exerciseId: string): Promise<DetailData> {
  const [stored, records, sessions] = await Promise.all([
    exerciseRepository.getById(exerciseId),
    personalRecordRepository.listForExercise(exerciseId),
    sessionRepository.listForExercise(exerciseId),
  ]);
  return {
    exerciseId,
    ...(stored === undefined ? {} : { exercise: stored }),
    records,
    sessions,
  };
}

/** A non-interactive metadata pill used in the hero. */
function HeroTag({ label }: { label: string }) {
  const theme = useTheme();

  return (
    <View
      style={[
        styles.heroTag,
        {
          backgroundColor: theme.colors.surfaceElevated,
          borderColor: theme.colors.border,
        },
      ]}
    >
      <Text style={[styles.heroTagLabel, { color: theme.colors.textSecondary }]}>
        {label}
      </Text>
    </View>
  );
}

interface HeaderBarProps {
  onBack: () => void;
  /** Omitted while the exercise is still loading or does not exist. */
  onEdit?: () => void;
}

/**
 * The screen's own header row: back, a small centred label, and the edit
 * affordance. Drawn by hand because the stack hides its native header for this
 * route group; the label is decorative context, so it is not a heading role.
 */
function HeaderBar({ onBack, onEdit }: HeaderBarProps) {
  const theme = useTheme();

  const buttonStyle = (pressed: boolean) => [
    styles.iconButton,
    {
      backgroundColor: theme.colors.surfaceElevated,
      borderColor: theme.colors.border,
    },
    pressed && styles.pressed,
  ];

  return (
    <View style={styles.header}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Go back"
        hitSlop={spacing.md}
        onPress={onBack}
        style={({ pressed }) => buttonStyle(pressed)}
      >
        <BackIcon size={18} color={theme.colors.text} />
      </Pressable>

      <Text
        numberOfLines={1}
        style={[styles.headerTitle, { color: theme.colors.textSecondary }]}
      >
        Exercise
      </Text>

      {onEdit ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Edit exercise"
          hitSlop={spacing.md}
          onPress={onEdit}
          style={({ pressed }) => buttonStyle(pressed)}
        >
          <PencilIcon size={18} color={theme.colors.text} />
        </Pressable>
      ) : (
        // Keeps the title optically centred while the edit action is absent.
        <View style={styles.headerSpacer} />
      )}
    </View>
  );
}

/**
 * Exercise detail: the hero, the record set, the 1RM trend, recent sessions and
 * the per-session volume chart for one movement.
 *
 * All arithmetic comes from `src/domain/calc.ts` so the numbers here match the
 * workout summary, the history list and the statistics screen exactly. Weights
 * arrive from storage in kilograms and are converted for display only.
 */
export default function ExerciseDetailScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  const params = useLocalSearchParams<{ id: string }>();
  // The typed param is `string`, but a route can still be opened without one
  // (a hand-written deep link) — narrow at runtime rather than trusting it.
  const id = typeof params.id === 'string' ? params.id : '';

  // The library hook supplies the live object (it re-reads after an edit); the
  // copy loaded next to the records totals is the fallback, so a deleted or
  // hand-written id resolves to "not found" instead of waiting on the store.
  const { exercise: libraryExercise } = useExercise(id);
  const { sessions: allSessions } = useHistory();
  const { settings } = useSettings();
  const { workout, start, addExercise } = useActiveWorkout();

  const unit = settings.weightUnit;

  const [detail, setDetail] = useState<DetailData | null>(null);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [formVisible, setFormVisible] = useState(false);

  // `allSessions` is the refresh trigger: `useHistory` re-reads storage whenever
  // a write bumps the shared data version, and a new array identity re-runs this
  // load — so a finished workout or a deleted session shows up immediately.
  useEffect(() => {
    if (id.length === 0) return;

    let cancelled = false;
    loadDetail(id)
      .then((next) => {
        if (cancelled) return;
        setDetail(next);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        console.warn('[IronLog] Failed to load the exercise detail.', error);
        setDetail({ exerciseId: id, records: [], sessions: [] });
      });

    return () => {
      cancelled = true;
    };
  }, [id, allSessions]);

  // Data of the current id only; a stale load from another id never renders.
  // Memoised so the two arrays keep their identity between renders — every
  // derivation below is keyed on them, and a fresh `[]` per render would
  // recompute the whole page on any unrelated state change (e.g. a chart tap).
  const data = useMemo(
    () => (detail !== null && detail.exerciseId === id ? detail : null),
    [detail, id],
  );
  const records = useMemo(() => data?.records ?? [], [data]);
  const sessions = useMemo(() => data?.sessions ?? [], [data]);

  // The hook's copy is the live one (it re-reads after an edit); the stored copy
  // read alongside the records/totals is the fallback that makes the not-found
  // state definitive instead of waiting on the library store.
  const exercise = libraryExercise ?? data?.exercise;

  // One local read answers both questions, so the page never flashes the "no
  // records yet" card for an exercise that does have records.
  const detailLoading = id.length > 0 && data === null;
  const notFound = id.length === 0 || (data !== null && exercise === undefined);

  // ---- Derived numbers ----------------------------------------------------
  const recordsByType = useMemo(() => {
    const map = new Map<PRType, PersonalRecord>();
    for (const record of records) {
      const current = map.get(record.type);
      if (!current || record.value > current.value) {
        map.set(record.type, record);
      }
    }
    return map;
  }, [records]);

  const existingRecords = useMemo(
    () =>
      PR_TYPES.map((entry) => recordsByType.get(entry.value)).filter(
        (record): record is PersonalRecord => record !== undefined,
      ),
    [recordsByType],
  );

  // 1RM trend: oldest → newest, converted to the display unit.
  const trendPoints = useMemo<LineChartPoint[]>(() => {
    const oldestFirst = [...sessions].reverse();
    const points: LineChartPoint[] = [];
    oldestFirst.forEach((session) => {
      const best = bestSetForExercise(exerciseSets(session, id));
      if (!best) return;
      const oneRmKg = estimateOneRepMax(best.weightKg, best.reps);
      points.push({
        x: points.length,
        y: displayWeightFromKg(oneRmKg, unit, 1),
        label: formatShortDate(session.date),
      });
    });
    return points;
  }, [sessions, id, unit]);

  // Per-session volume of this exercise, oldest of the last eight → newest.
  const volumePoints = useMemo<BarChartDatum[]>(() => {
    return sessions
      .slice(0, VOLUME_SESSION_COUNT)
      .reverse()
      .map((session) => ({
        label: formatShortDate(session.date),
        value: displayWeightFromKg(exerciseVolumeKg(session, id), unit, 0),
      }));
  }, [sessions, id, unit]);

  const formatBarValue = useCallback(
    (value: number) => {
      const rounded = Math.round(value);
      if (rounded >= 1000) {
        return `${(rounded / 1000).toFixed(1)}k ${unit}`;
      }
      return `${rounded} ${unit}`;
    },
    [unit],
  );

  const recentSessions = useMemo(
    () => sessions.slice(0, RECENT_SESSION_COUNT),
    [sessions],
  );

  // The chart is controlled: a press picks the nearest point, `null` means
  // "show the latest" so the caption is never empty while a trend exists.
  const activeIndex =
    selectedIndex !== null && selectedIndex < trendPoints.length
      ? selectedIndex
      : null;
  const activePoint =
    activeIndex !== null
      ? trendPoints[activeIndex]
      : trendPoints[trendPoints.length - 1];

  // ---- Handlers -----------------------------------------------------------
  const goBack = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace('/(tabs)/exercises');
  }, []);

  const openEdit = useCallback(() => {
    setFormVisible(true);
  }, []);

  const closeForm = useCallback(() => {
    setFormVisible(false);
  }, []);

  const openSession = useCallback((session: WorkoutSession) => {
    router.push({
      pathname: '/session/[id]',
      params: { id: session.id },
    });
  }, []);

  const startWorkout = useCallback(() => {
    // Light impact on the primary action. `Button` has its own haptic, so it is
    // disabled below to avoid firing twice for one press.
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {
      /* ignore — haptics unavailable (simulator, web, low power mode) */
    });
    //
    // No workout yet: begin one first. The store is module-level and its
    // mutations read the freshest snapshot, so blocks added right after
    // `start()` land on the fresh draft even though this render's `workout` is
    // still `null`.
    if (workout === null) {
      start();
    } else if (workout.exercises.some((entry) => entry.exerciseId === id)) {
      // Already in the active draft: never add a duplicate block. The store's
      // `addExercise` guards this too; the check keeps navigation honest and
      // documents the contract at the call site.
      router.push('/workout');
      return;
    }
    addExercise(id);
    router.push('/workout');
  }, [workout, start, addExercise, id]);

  // ---- Not found / loading ------------------------------------------------
  if (notFound) {
    return (
      <View
        style={[
          styles.root,
          {
            backgroundColor: theme.colors.bg,
            paddingTop: insets.top + spacing.sm,
            paddingLeft: insets.left + layout.screenPadding,
            paddingRight: insets.right + layout.screenPadding,
            paddingBottom: insets.bottom + spacing.xxl,
          },
        ]}
      >
        <HeaderBar onBack={goBack} />
        <View style={styles.centeredBody}>
          <EmptyState
            actionLabel="Go back"
            message="This movement may have been deleted, or the link is incomplete."
            onAction={goBack}
            title="Exercise not found"
          />
        </View>
      </View>
    );
  }

  if (detailLoading || exercise === undefined) {
    return (
      <View
        style={[
          styles.root,
          {
            backgroundColor: theme.colors.bg,
            paddingTop: insets.top + spacing.sm,
            paddingLeft: insets.left + layout.screenPadding,
            paddingRight: insets.right + layout.screenPadding,
          },
        ]}
      >
        <HeaderBar onBack={goBack} />
        <View style={styles.centeredBody}>
          <Text style={[styles.mutedNote, { color: theme.colors.textMuted }]}>
            Loading your training data…
          </Text>
        </View>
      </View>
    );
  }

  const heroTags = [
    muscleGroupLabel(exercise.muscleGroup),
    equipmentLabel(exercise.equipment),
    exercise.isCustom ? 'Custom' : 'Library',
  ];

  return (
    <View style={[styles.root, { backgroundColor: theme.colors.bg }]}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: insets.top + spacing.sm,
            paddingLeft: insets.left + layout.screenPadding,
            paddingRight: insets.right + layout.screenPadding,
            // Keep the pinned action bar from covering the last card.
            paddingBottom: STICKY_BAR_HEIGHT + insets.bottom + spacing.xxl,
          },
        ]}
        contentInsetAdjustmentBehavior="never"
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        style={styles.scroll}
      >
        {/* Header -------------------------------------------------------- */}
        <FadeIn>
          <HeaderBar onBack={goBack} onEdit={openEdit} />
        </FadeIn>

        {/* Hero ---------------------------------------------------------- */}
        <FadeIn delay={STAGGER_MS}>
          <View style={styles.section}>
            <Text
              accessibilityRole="header"
              style={[styles.heroTitle, { color: theme.colors.text }]}
            >
              {exercise.name}
            </Text>
            <View style={styles.heroTags}>
              {heroTags.map((tag) => (
                <HeroTag key={tag} label={tag} />
              ))}
            </View>
            {exercise.isCustom ? (
              <Text style={[styles.footnote, { color: theme.colors.textMuted }]}>
                Added {formatShortDate(exercise.createdAt)}
              </Text>
            ) : null}
          </View>
        </FadeIn>

        {/* Personal records --------------------------------------------- */}
        <FadeIn delay={STAGGER_MS * 2}>
          <View style={styles.section}>
            <SectionHeader title="Personal records" />
            {existingRecords.length > 0 ? (
              <View style={styles.tileWrap}>
                {existingRecords.map((record) => {
                  const tile = tileValueFor(record, unit);
                  return (
                    <StatTile
                      key={record.id}
                      label={prTypeLabel(record.type)}
                      style={styles.tile}
                      unit={tile.unit}
                      value={tile.value}
                    />
                  );
                })}
              </View>
            ) : (
              <Card>
                <View style={styles.noteRow}>
                  <TrophyIcon size={18} color={theme.colors.textMuted} />
                  <Text
                    style={[styles.mutedNote, { color: theme.colors.textMuted }]}
                  >
                    No records yet — your first logged set sets one.
                  </Text>
                </View>
              </Card>
            )}
          </View>
        </FadeIn>

        {/* 1RM trend ----------------------------------------------------- */}
        <FadeIn delay={STAGGER_MS * 3}>
          <View style={styles.section}>
            <Card>
              <SectionHeader title="Estimated 1RM over time" />
              {trendPoints.length > 1 ? (
                <View style={styles.chartWrap}>
                  <LineChart
                    accessibilityLabel={`Estimated one rep max over ${trendPoints.length} sessions`}
                    data={trendPoints}
                    height={180}
                    onPointPress={setSelectedIndex}
                    selectedIndex={activeIndex ?? undefined}
                    showArea
                    showDots
                    yFormatter={(value) => String(Math.round(value))}
                  />
                  {activePoint ? (
                    <Text
                      style={[styles.chartCaption, { color: theme.colors.text }]}
                    >
                      {activePoint.label ?? 'Latest'}
                      {'  ·  '}
                      {`${unitNumber(activePoint.y)} ${unit}`}
                    </Text>
                  ) : null}
                  <Text
                    style={[
                      styles.chartHint,
                      { color: theme.colors.textMuted },
                    ]}
                  >
                    Tap the line to inspect a session.
                  </Text>
                </View>
              ) : (
                <Text
                  style={[styles.mutedNote, { color: theme.colors.textMuted }]}
                >
                  Log this exercise twice to see a trend
                </Text>
              )}
            </Card>
          </View>
        </FadeIn>

        {/* Recent sessions ---------------------------------------------- */}
        <FadeIn delay={STAGGER_MS * 4}>
          <View style={styles.section}>
            <SectionHeader title="Recent sessions" />
            {recentSessions.length === 0 ? (
              <Text style={[styles.mutedNote, { color: theme.colors.textMuted }]}>
                No sessions yet.
              </Text>
            ) : (
              <View style={styles.sessionList}>
                {recentSessions.map((session) => {
                  const volumeKg = exerciseVolumeKg(session, id);
                  const best = bestSetForExercise(exerciseSets(session, id));
                  const volumeText = `${displayNumber(volumeKg, unit)} ${unit}`;
                  return (
                    <Pressable
                      key={session.id}
                      accessibilityRole="button"
                      accessibilityLabel={`Open session from ${formatRelativeDay(
                        session.date,
                      )}, ${formatDuration(session.durationSeconds)}, volume ${volumeText}`}
                      onPress={() => openSession(session)}
                      style={({ pressed }) => [
                        pressed && styles.pressed,
                      ]}
                    >
                      <Card>
                        <View style={styles.rowBetween}>
                          <View style={styles.sessionTitleColumn}>
                            <Text
                              numberOfLines={1}
                              style={[
                                styles.sessionTitle,
                                { color: theme.colors.text },
                              ]}
                            >
                              {formatRelativeDay(session.date)}
                            </Text>
                            <Text
                              style={[
                                styles.sessionMeta,
                                { color: theme.colors.textMuted },
                              ]}
                            >
                              {formatDuration(session.durationSeconds)}
                            </Text>
                          </View>
                          <Text
                            numberOfLines={1}
                            style={[
                              styles.sessionVolume,
                              { color: theme.colors.accent },
                            ]}
                          >
                            {volumeText}
                          </Text>
                        </View>
                        {best ? (
                          <Text
                            style={[
                              styles.sessionBest,
                              { color: theme.colors.textSecondary },
                            ]}
                          >
                            {formatSetLine(best, unit)}
                          </Text>
                        ) : null}
                      </Card>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </View>
        </FadeIn>

        {/* Volume by session -------------------------------------------- */}
        {volumePoints.length > 0 ? (
          <FadeIn delay={STAGGER_MS * 5}>
            <View style={styles.section}>
              <Card>
                <SectionHeader title="Volume by session" />
                <BarChart
                  accessibilityLabel={`Volume of this exercise across the last ${
                    volumePoints.length
                  } sessions, in ${unit}`}
                  data={volumePoints}
                  height={160}
                  valueFormatter={formatBarValue}
                />
              </Card>
            </View>
          </FadeIn>
        ) : null}
      </ScrollView>

      {/* Pinned action --------------------------------------------------- */}
      <View
        style={[
          styles.stickyBar,
          {
            backgroundColor: theme.colors.bg,
            borderTopColor: theme.colors.border,
            paddingBottom: insets.bottom + spacing.md,
            paddingLeft: insets.left + layout.screenPadding,
            paddingRight: insets.right + layout.screenPadding,
          },
        ]}
      >
        <Button
          fullWidth
          haptic={false}
          label="Start workout with this exercise"
          onPress={startWorkout}
          size="lg"
          variant="primary"
        />
      </View>

      <ExerciseFormSheet
        initial={exercise}
        onClose={closeForm}
        visible={formVisible}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.lg,
  },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.semibold,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  iconButton: {
    // 44pt regardless of the 18pt glyph inside it.
    width: minTouchTarget,
    height: minTouchTarget,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerSpacer: {
    width: minTouchTarget,
    height: minTouchTarget,
  },
  pressed: {
    opacity: 0.7,
  },
  centeredBody: {
    flex: 1,
    justifyContent: 'center',
  },
  section: {
    marginBottom: layout.sectionGap,
  },
  heroTitle: {
    fontSize: fontSizes.largeTitle,
    lineHeight: 40,
    fontWeight: fontWeights.bold,
    letterSpacing: -0.8,
  },
  heroTags: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  heroTag: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  heroTagLabel: {
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.medium,
  },
  footnote: {
    marginTop: spacing.md,
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.regular,
  },
  tileWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  tile: {
    flexBasis: '47%',
    flexGrow: 0,
  },
  noteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  mutedNote: {
    fontSize: fontSizes.footnote,
    lineHeight: lineHeights.tight,
    fontWeight: fontWeights.regular,
  },
  chartWrap: {
    marginTop: spacing.sm,
  },
  chartCaption: {
    marginTop: spacing.md,
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.semibold,
    fontFamily: fontFamily.mono,
    ...tabularNums,
  },
  chartHint: {
    marginTop: spacing.xs,
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.regular,
  },
  sessionList: {
    gap: spacing.md,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sessionTitleColumn: {
    flex: 1,
    marginRight: spacing.md,
  },
  sessionTitle: {
    fontSize: fontSizes.body,
    fontWeight: fontWeights.semibold,
  },
  sessionMeta: {
    marginTop: spacing.xxs,
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.regular,
    fontVariant: ['tabular-nums'],
  },
  sessionVolume: {
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.semibold,
    fontFamily: fontFamily.mono,
    ...tabularNums,
  },
  sessionBest: {
    marginTop: spacing.sm,
    fontSize: fontSizes.footnote,
    fontWeight: fontWeights.regular,
    fontVariant: ['tabular-nums'],
  },
  stickyBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: spacing.md,
  },
});
