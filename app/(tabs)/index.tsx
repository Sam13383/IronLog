/**
 * Home — the muscle body.
 *
 * The anatomy map IS the home screen: it owns the first viewport, and every
 * number that used to live on the old dashboard (last workout, personal
 * records, body weight, quick actions) is still here, just re-hierarchised
 * underneath it. Nothing was dropped — only the order changed.
 *
 * Above the map sit the two things that answer "where am I today?" without a
 * navigation: the BMI / FFMI / lean-mass band (`CompositionCard`, derived by
 * `computeBodyComposition` from the latest weigh-in plus the height and
 * body-fat settings) and an always-available weight field, so logging today's
 * weight never costs a trip to another screen.
 *
 * Where the data comes from:
 *  - muscle shading  → `useMuscleStatus`, which caches one snapshot per
 *                      (data version, colour mode) so a re-render never
 *                      recomputes the map;
 *  - the rest        → `useHistory` / `useStats` / `useBodyWeight`, i.e. the
 *                      same domain functions the history and statistics
 *                      screens use, so the figures cannot drift.
 *
 * The two body-map preferences (`bodyGender`, `muscleColorMode`) live in
 * `AppSettings`, so this screen reads them from `useSettings()` and writes
 * through `setBodyGender` / `setMuscleColorMode`. They used to have a local
 * AsyncStorage store here; that layer is gone — persistence, defaults and the
 * `commit` diff all belong to the settings store.
 *
 * MUSCLE DETAIL — the real route now exists:
 *
 *   app/muscle/[slug].tsx
 *
 * Tapping any muscle (on the map, in the neglected list or in the accessible
 * fallback list) pushes that route with the slug as a param. The screen owns the
 * level badge, the 7-day volume chart, the exercise drill-down and the "Train
 * this muscle" action, so this file no longer carries any detail UI of its own.
 */

import * as Haptics from 'expo-haptics';
import { router, useFocusEffect, useIsFocused } from 'expo-router';
import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import {
  BodyMap,
  CompositionCard,
  HeatmapLegend,
  MuscleListFallback,
  NeglectedList,
  type BodySide,
} from '@/components/body';
import { LineChart } from '@/components/charts';
import type { LineChartPoint } from '@/components/charts';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  DumbbellIcon,
  PlusIcon,
  SettingsIcon,
  TimerIcon,
} from '@/components/icons';
import {
  Button,
  Card,
  Chip,
  Divider,
  EmptyState,
  FadeIn,
  GlassGroup,
  GlassSurface,
  ListRow,
  Screen,
  SectionHeader,
  SegmentedControl,
  type SegmentedControlOption,
} from '@/components/ui';
import { sessionVolume, sessionWorkingSetCount } from '@/domain/calc';
import { computeBodyComposition } from '@/domain/bodyComposition';
import type { MuscleSlug } from '@/domain/muscles';
import type { ColorMode, MuscleStatusSnapshot } from '@/domain/muscleStatus';
import {
  PR_TYPES,
  type AppSettings,
  type PersonalRecord,
  type PRType,
  type WorkoutSession,
} from '@/domain/types';
import {
  useActiveWorkout,
  useBodyWeight,
  useHistory,
  useMuscleStatus,
  useSettings,
  useStats,
  type ActiveWorkout,
} from '@/features';
import {
  formatDuration,
  formatRelativeDay,
  formatShortDate,
  todayISO,
} from '@/lib/dates';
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

/** Window (days) used by both the body-weight and the statistics read models. */
const RANGE_DAYS = 30;
/** Delay between staggered section entrances. */
const STAGGER_MS = 60;
/** Fixed width of one PR tile inside the horizontal showcase. */
const PR_TILE_WIDTH = 150;
/** How many personal records the showcase lists. */
const PR_TILE_COUNT = 5;
/** Height of the anatomy figure; the map is the point of this screen. */
const BODY_MAP_HEIGHT = 340;
/** How long the inline "Saved" confirmation on the weight input stays visible. */
const SAVED_VISIBLE_MS = 2000;

/** The two silhouettes the library ships. */
const SIDE_OPTIONS: SegmentedControlOption[] = [
  { label: 'Front', value: 'front' },
  { label: 'Back', value: 'back' },
];

/** The two questions the map's colours can answer. */
const COLOR_MODE_OPTIONS: SegmentedControlOption[] = [
  { label: 'Volume', value: 'volume' },
  { label: 'Recency', value: 'recency' },
];

// ---------------------------------------------------------------------------
// Navigation helpers
// ---------------------------------------------------------------------------
//
// Module-scope functions rather than inline arrows: they are referentially
// stable for free, which is what lets the memoised sections below skip work
// when an unrelated piece of state (the workout clock) ticks.

function openWorkout(): void {
  router.push('/workout');
}

function openQuickAdd(): void {
  router.push({ pathname: '/exercise-picker', params: { mode: 'quick' } });
}

function openSettings(): void {
  router.push('/(tabs)/settings');
}

function openExercisePicker(): void {
  router.push('/exercise-picker');
}

function openHistory(): void {
  router.push('/(tabs)/history');
}

function openStats(): void {
  router.push('/(tabs)/stats');
}

function openSession(id: string): void {
  router.push({ pathname: '/session/[id]', params: { id } });
}

// ---------------------------------------------------------------------------
// Pure display helpers
// ---------------------------------------------------------------------------

/** Display label of a PR metric type, sourced from the domain's ordered list. */
function prTypeLabel(type: PRType): string {
  const match = PR_TYPES.find((entry) => entry.value === type);
  return match ? match.label : type;
}

/** Greeting that matches the device's local hour. */
function greetingFor(hour: number): string {
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

/**
 * Whole seconds between an ISO start timestamp and `nowMs`, floored at zero.
 * An unparsable timestamp yields 0 rather than `NaN`.
 */
function elapsedSince(startedAtISO: string, nowMs: number): number {
  const startedMs = new Date(startedAtISO).getTime();
  if (!Number.isFinite(startedMs)) return 0;
  return Math.max(0, Math.round((nowMs - startedMs) / 1000));
}

/**
 * Parses a typed weight, in the user's display unit.
 *
 * A German keyboard's decimal key produces a comma, so both separators are
 * accepted: the first `,` is normalised to a `.` before parsing. Empty, `NaN`
 * and non-positive input all return `undefined`, which is what greys out the
 * Save button instead of letting a nonsense value reach storage.
 */
function parseDisplayWeight(raw: string): number | undefined {
  const normalized = raw.replace(',', '.').trim();
  if (normalized === '') return undefined;
  const parsed = Number.parseFloat(normalized);
  if (!Number.isFinite(parsed)) return undefined;
  if (parsed <= 0) return undefined;
  return parsed;
}

/**
 * Formats a stored PR value for display.
 *
 * `maxReps` is a rep count and stays unitless; every other PR type stores
 * kilograms and is converted to the user's weight unit.
 */
function formatPrValue(record: PersonalRecord, unit: WeightUnit): string {
  if (record.type === 'maxReps') {
    return `${Math.round(record.value)} reps`;
  }
  return formatWeightWithUnit(record.value, unit, 1);
}

// ---------------------------------------------------------------------------
// Sections
// ---------------------------------------------------------------------------
//
// Each section is a local `memo` component with primitive/stable props. The
// screen re-renders once a second while a workout is running (the elapsed
// clock), and these boundaries are what keep that tick from re-rendering the
// map, the lists and the charts.

const BodySection = memo(function BodySection({
  status,
  side,
  gender,
  mode,
  showFirstSessionHint,
  onSideChange,
  onMusclePress,
}: {
  status: MuscleStatusSnapshot;
  side: BodySide;
  gender: AppSettings['bodyGender'];
  mode: ColorMode;
  showFirstSessionHint: boolean;
  onSideChange: (value: string) => void;
  onMusclePress: (slug: MuscleSlug) => void;
}) {
  const theme = useTheme();
  const { colors } = theme;

  return (
    <View style={styles.section}>
      <SegmentedControl
        options={SIDE_OPTIONS}
        value={side}
        onChange={onSideChange}
      />

      <Card style={styles.bodyCard} padded={false}>
        <View style={styles.bodyCardInner}>
          <BodyMap
            status={status}
            side={side}
            gender={gender}
            mode={mode}
            height={BODY_MAP_HEIGHT}
            onMusclePress={onMusclePress}
          />
          <HeatmapLegend mode={mode} />
        </View>
      </Card>

      {showFirstSessionHint ? (
        <Text style={[styles.bodyHint, { color: colors.textSecondary }]}>
          No sessions yet — your map fills in as you train.
        </Text>
      ) : null}

      <Button
        // The entry point for logging without starting: the picker's `addExercise`
        // creates the session on demand, so no prior "start" is required.
        label="Add exercise"
        onPress={openExercisePicker}
        variant="primary"
        size="lg"
        fullWidth
        icon={<PlusIcon size={18} color={colors.onAccent} />}
        style={styles.startButton}
      />
    </View>
  );
});

const ActiveWorkoutBanner = memo(function ActiveWorkoutBanner({
  workout,
  elapsedSeconds,
}: {
  workout: ActiveWorkout;
  elapsedSeconds: number;
}) {
  const theme = useTheme();
  const { colors } = theme;

  const exerciseCount = workout.exercises.length;
  const setCount = workout.exercises.reduce(
    (total, exercise) => total + exercise.sets.length,
    0,
  );

  return (
    <Card
      style={[
        styles.activeCard,
        { backgroundColor: colors.accentMuted, borderColor: colors.accent },
      ]}
    >
      <View style={styles.activeTopRow}>
        <View style={styles.activeLabelRow}>
          <TimerIcon size={16} color={colors.accent} />
          <Text style={[styles.activeLabel, { color: colors.accent }]}>
            Workout in progress
          </Text>
        </View>
        <Text style={[styles.activeElapsed, { color: colors.text }]}>
          {formatDuration(elapsedSeconds)}
        </Text>
      </View>
      <Text style={[styles.activeMeta, { color: colors.textSecondary }]}>
        {exerciseCount === 1 ? '1 exercise' : `${exerciseCount} exercises`}
        {' · '}
        {setCount === 1 ? '1 set' : `${setCount} sets`}
      </Text>
      <Button
        label="Resume"
        onPress={openWorkout}
        variant="primary"
        size="md"
        fullWidth
        style={styles.activeButton}
      />
    </Card>
  );
});

const NeglectedSection = memo(function NeglectedSection({
  status,
  mode,
  onMusclePress,
}: {
  status: MuscleStatusSnapshot;
  mode: ColorMode;
  onMusclePress: (slug: MuscleSlug) => void;
}) {
  const theme = useTheme();

  return (
    <View style={styles.section}>
      <SectionHeader title="Neglected" />
      <NeglectedList status={status} onMusclePress={onMusclePress} />
      {/*
        The prescribed copy names weekly volume, which is exactly what the
        default `volume` mode paints. In `recency` mode the same sentence would
        describe the wrong colours, so the wording follows the active mode.
      */}
      <Text style={[styles.sectionNote, { color: theme.colors.textMuted }]}>
        {mode === 'recency'
          ? 'Colour shows time since training. Tag any group to see its history.'
          : 'Colour shows weekly volume. Tag any group to see its history.'}
      </Text>
    </View>
  );
});

const MuscleListSection = memo(function MuscleListSection({
  status,
  mode,
  greeting,
  onMusclePress,
}: {
  status: MuscleStatusSnapshot;
  mode: ColorMode;
  greeting: string;
  onMusclePress: (slug: MuscleSlug) => void;
}) {
  const theme = useTheme();

  return (
    <View style={styles.section}>
      {/* The old screen's large greeting, re-homed above the full list. */}
      <Text
        accessibilityRole="header"
        numberOfLines={1}
        style={[styles.greeting, { color: theme.colors.text }]}
      >
        {greeting}
      </Text>
      <SectionHeader title="All muscle groups" />
      <Card padded={false}>
        {/*
          This is not a hidden fallback: it is the real VoiceOver and
          colour-blind path through the map, and it always renders.
        */}
        <MuscleListFallback
          status={status}
          mode={mode}
          onMusclePress={onMusclePress}
        />
      </Card>
    </View>
  );
});

const LastWorkoutSection = memo(function LastWorkoutSection({
  session,
  unit,
}: {
  session: WorkoutSession | undefined;
  unit: WeightUnit;
}) {
  const theme = useTheme();
  const { colors } = theme;

  return (
    <View style={styles.section}>
      <SectionHeader title="Last workout" />
      {session ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Open workout from ${formatRelativeDay(session.date)}: ${
            session.title ?? 'Workout'
          }`}
          onPress={() => {
            openSession(session.id);
          }}
        >
          <Card>
            <View style={styles.rowBetween}>
              <Text
                numberOfLines={1}
                style={[styles.cardTitle, { color: colors.text }]}
              >
                {session.title ?? 'Workout'}
              </Text>
              <Text style={[styles.cardCaption, { color: colors.textMuted }]}>
                {formatRelativeDay(session.date)}
              </Text>
            </View>
            <View style={styles.statsRow}>
              <View style={styles.statCell}>
                <Text style={[styles.statLabel, { color: colors.textMuted }]}>
                  Duration
                </Text>
                <Text style={[styles.statValue, { color: colors.text }]}>
                  {formatDuration(session.durationSeconds)}
                </Text>
              </View>
              <View style={styles.statCell}>
                <Text style={[styles.statLabel, { color: colors.textMuted }]}>
                  Working sets
                </Text>
                <Text style={[styles.statValue, { color: colors.text }]}>
                  {sessionWorkingSetCount(session)}
                </Text>
              </View>
              <View style={styles.statCell}>
                <Text style={[styles.statLabel, { color: colors.textMuted }]}>
                  Volume
                </Text>
                <Text
                  numberOfLines={1}
                  style={[styles.statValue, { color: colors.accent }]}
                >
                  {formatWeightWithUnit(sessionVolume(session), unit, 0)}
                </Text>
              </View>
            </View>
          </Card>
        </Pressable>
      ) : (
        <Card>
          <EmptyState
            title="No workouts yet"
            message="Start your first session and every set lands here."
            actionLabel="Start workout"
            onAction={openWorkout}
            glyph="+"
          />
        </Card>
      )}
    </View>
  );
});

const PrShowcaseSection = memo(function PrShowcaseSection({
  prs,
  exerciseNameById,
  unit,
}: {
  prs: PersonalRecord[];
  exerciseNameById: Map<string, string>;
  unit: WeightUnit;
}) {
  const theme = useTheme();
  const { colors } = theme;

  return (
    <View style={styles.section}>
      <SectionHeader title="Personal records" />
      {prs.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.prRow}
          style={styles.prScroll}
        >
          {prs.map((record) => (
            <Card key={record.id} style={styles.prCard}>
              <Text
                numberOfLines={2}
                style={[styles.prName, { color: colors.text }]}
              >
                {exerciseNameById.get(record.exerciseId) ?? 'Exercise'}
              </Text>
              <Text
                numberOfLines={1}
                style={[styles.prValue, { color: colors.text }]}
              >
                {formatPrValue(record, unit)}
              </Text>
              <Text
                numberOfLines={1}
                style={[styles.prType, { color: colors.accent }]}
              >
                {prTypeLabel(record.type)}
              </Text>
            </Card>
          ))}
        </ScrollView>
      ) : (
        <Card>
          <View style={styles.prEmptyRow}>
            <DumbbellIcon size={18} color={colors.textMuted} />
            <Text style={[styles.mutedNote, { color: colors.textMuted }]}>
              Your first PR is one session away.
            </Text>
          </View>
        </Card>
      )}
    </View>
  );
});

const BodyWeightSection = memo(function BodyWeightSection({
  latestWeightKg,
  trendKg,
  points,
  unit,
}: {
  latestWeightKg: number | undefined;
  trendKg: number | undefined;
  points: LineChartPoint[];
  unit: WeightUnit;
}) {
  const theme = useTheme();
  const { colors } = theme;

  return (
    <View style={styles.section}>
      <Card>
        <SectionHeader title="Body weight" />
        <View style={styles.rowBetween}>
          <Text style={[styles.weightValue, { color: colors.text }]}>
            {latestWeightKg === undefined
              ? '—'
              : formatWeightWithUnit(latestWeightKg, unit, 1)}
          </Text>
          {trendKg !== undefined && trendKg !== 0 ? (
            <View
              accessible
              accessibilityLabel={`Trend ${
                trendKg > 0 ? 'up' : 'down'
              } ${formatWeightWithUnit(Math.abs(trendKg), unit, 1)} over ${RANGE_DAYS} days`}
              style={[
                styles.trendChip,
                {
                  backgroundColor:
                    trendKg > 0 ? colors.successMuted : colors.dangerMuted,
                },
              ]}
            >
              {trendKg > 0 ? (
                <ArrowUpIcon size={14} color={colors.success} />
              ) : (
                <ArrowDownIcon size={14} color={colors.danger} />
              )}
              <Text
                style={[
                  styles.trendLabel,
                  { color: trendKg > 0 ? colors.success : colors.danger },
                ]}
              >
                {formatWeightWithUnit(Math.abs(trendKg), unit, 1)}
              </Text>
            </View>
          ) : null}
        </View>

        {points.length > 1 ? (
          <View style={styles.chartWrap}>
            <LineChart
              data={points}
              height={120}
              showDots={false}
              showArea
              // Axis labels are built into `LineChart`; passing a terse
              // formatter keeps the strip quiet while the touch bubble
              // still reports the real value in the user's unit.
              yFormatter={(value) => String(Math.round(value))}
              accessibilityLabel={`Body weight over the last ${RANGE_DAYS} days, ${points.length} entries`}
            />
          </View>
        ) : (
          <Text style={[styles.mutedNote, { color: colors.textMuted }]}>
            Add a second entry to see a trend
          </Text>
        )}
      </Card>
    </View>
  );
});

const BodyWeightInputSection = memo(function BodyWeightInputSection({
  latestId,
  latestWeightKg,
  trendKg,
  unit,
  onSave,
}: {
  /** Id of the newest entry; part of the seed key, so a save re-seeds. */
  latestId: string | undefined;
  /** Newest stored weight in kg, or `undefined` before the first weigh-in. */
  latestWeightKg: number | undefined;
  /** Trend over the screen's window in kg; `0`/`undefined` hides the chip. */
  trendKg: number | undefined;
  unit: WeightUnit;
  /** `useBodyWeight().save`, which upserts the entry for the given day. */
  onSave: (dateISO: string, weightKg: number) => Promise<void>;
}) {
  const theme = useTheme();
  const { colors } = theme;

  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);

  // Seeding, not syncing. The field is re-filled from storage only when the
  // *source* changed — a different latest entry, or another display unit — and
  // never while the field has focus, so a keystroke can never be overwritten by
  // a value the user is in the middle of replacing.
  //
  // Written as React's "adjust state while rendering" pattern (a `seedKey`
  // compared against the previously `seededKey`), never as an effect:
  // `react-hooks/set-state-in-effect` forbids writing state from an effect body,
  // and this render-time comparison is the documented alternative — React
  // re-runs the render immediately, so the stale value is never committed.
  const seedKey = `${latestId ?? 'none'}:${unit}`;
  const [seededKey, setSeededKey] = useState<string | null>(null);

  if (seedKey !== seededKey && !focused) {
    setSeededKey(seedKey);
    setText(
      latestWeightKg === undefined
        ? ''
        : displayWeightFromKg(latestWeightKg, unit, 1).toFixed(1),
    );
  }

  // Retire the inline confirmation. The timer lives in an effect (and is
  // cleared on unmount) so a second save restarts it instead of racing the
  // previous timeout; the setState runs from the timer callback, not from the
  // effect body.
  useEffect(() => {
    if (savedAt === null) return;
    const timer = setTimeout(() => {
      setSavedAt(null);
    }, SAVED_VISIBLE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [savedAt]);

  const parsed = parseDisplayWeight(text);
  const canSave = parsed !== undefined;

  const handleSave = useCallback(async () => {
    if (parsed === undefined || saving) return;
    setSaving(true);
    try {
      // The field is in display units; storage is always kilograms.
      await onSave(todayISO(), toKgFromDisplay(parsed, unit));
      setSavedAt(Date.now());
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {
        /* ignore — haptics unavailable (simulator, web, low power mode) */
      });
    } catch (error: unknown) {
      console.warn('[IronLog] Failed to save the body weight entry.', error);
    } finally {
      setSaving(false);
    }
  }, [onSave, parsed, saving, unit]);

  return (
    <View style={styles.section}>
      <Card>
        <SectionHeader title="Body weight" />
        <View style={styles.weightInputRow}>
          <TextInput
            accessibilityLabel="Body weight"
            keyboardType="decimal-pad"
            onBlur={() => {
              setFocused(false);
            }}
            onChangeText={setText}
            onFocus={() => {
              setFocused(true);
            }}
            onSubmitEditing={() => {
              void handleSave();
            }}
            placeholder="—"
            placeholderTextColor={colors.textMuted}
            returnKeyType="done"
            selectTextOnFocus
            style={[
              styles.weightInput,
              {
                backgroundColor: colors.surfaceElevated,
                borderColor: colors.border,
                color: colors.text,
              },
            ]}
            value={text}
          />
          <Text style={[styles.weightUnitSuffix, { color: colors.textSecondary }]}>
            {unit}
          </Text>
          <Button
            disabled={!canSave}
            label="Save"
            loading={saving}
            onPress={() => {
              void handleSave();
            }}
            size="md"
            variant="primary"
          />
        </View>

        <View style={styles.weightMetaRow}>
          <View style={styles.weightMetaLeft}>
            <Text style={[styles.weightMetaLabel, { color: colors.textMuted }]}>
              Today
            </Text>
            {savedAt !== null ? (
              <Text style={[styles.savedNote, { color: colors.success }]}>Saved</Text>
            ) : null}
          </View>
          {/*
            Same chip as the body-weight section below, so the two read as one
            component: arrow + absolute delta in the user's unit, green when the
            trend is up, red when it is down.
          */}
          {trendKg !== undefined && trendKg !== 0 ? (
            <View
              accessible
              accessibilityLabel={`Trend ${
                trendKg > 0 ? 'up' : 'down'
              } ${formatWeightWithUnit(Math.abs(trendKg), unit, 1)} over ${RANGE_DAYS} days`}
              style={[
                styles.trendChip,
                {
                  backgroundColor:
                    trendKg > 0 ? colors.successMuted : colors.dangerMuted,
                },
              ]}
            >
              {trendKg > 0 ? (
                <ArrowUpIcon size={14} color={colors.success} />
              ) : (
                <ArrowDownIcon size={14} color={colors.danger} />
              )}
              <Text
                style={[
                  styles.trendLabel,
                  { color: trendKg > 0 ? colors.success : colors.danger },
                ]}
              >
                {formatWeightWithUnit(Math.abs(trendKg), unit, 1)}
              </Text>
            </View>
          ) : null}
        </View>
      </Card>
    </View>
  );
});

/**
 * Secondary actions: the workout entry, history and statistics.
 *
 * Logging a set is no longer here — "Add exercise" is the primary CTA under the
 * muscle map, because adding an exercise starts the session on demand. This
 * card therefore carries the explicit "Start workout" / "Continue workout" path
 * for users who want a timed session from the first second.
 */
const QuickActionsSection = memo(function QuickActionsSection({
  hasWorkoutContent,
}: {
  hasWorkoutContent: boolean;
}) {
  return (
    <View style={styles.section}>
      <Card padded={false}>
        <ListRow
          title={hasWorkoutContent ? 'Continue workout' : 'Start workout'}
          subtitle={
            hasWorkoutContent
              ? 'Resume the session in progress'
              : 'Time your session from start to finish'
          }
          onPress={openWorkout}
          showChevron
        />
        <Divider inset={spacing.lg} />
        <ListRow
          title="History"
          subtitle="Every session you have logged"
          onPress={openHistory}
          showChevron
        />
        <Divider inset={spacing.lg} />
        <ListRow
          title="Statistics"
          subtitle="Volume, frequency and streaks"
          onPress={openStats}
          showChevron
        />
      </Card>
    </View>
  );
});

const ColorModeSection = memo(function ColorModeSection({
  value,
  gender,
  onChange,
  onGenderChange,
}: {
  value: AppSettings['muscleColorMode'];
  gender: AppSettings['bodyGender'];
  onChange: (value: string) => void;
  onGenderChange: (value: string) => void;
}) {
  const theme = useTheme();

  return (
    <View style={styles.section}>
      <SectionHeader title="Colour mode" />
      <SegmentedControl
        options={COLOR_MODE_OPTIONS}
        value={value}
        onChange={onChange}
      />
      <Text style={[styles.sectionNote, { color: theme.colors.textMuted }]}>
        Volume shades a muscle by this week&apos;s working sets; recency shades it
        by how long ago it was last trained.
      </Text>

      {/*
        `gender` only picks a silhouette geometry, so it is a two-chip row
        rather than a third section header: it belongs to the map, and this is
        the map's settings block.
      */}
      <Text style={[styles.subLabel, { color: theme.colors.textMuted }]}>
        FIGURE
      </Text>
      <View style={styles.chipRow}>
        <Chip
          label="Male"
          selected={gender === 'male'}
          onPress={() => {
            onGenderChange('male');
          }}
        />
        <Chip
          label="Female"
          selected={gender === 'female'}
          onPress={() => {
            onGenderChange('female');
          }}
        />
      </View>
    </View>
  );
});

// ---------------------------------------------------------------------------
// Screen
// ---------------------------------------------------------------------------

/**
 * The Home screen: an anatomy map that fills in as you train, then everything
 * the old dashboard showed — last session, records, body weight and the quick
 * actions — underneath it.
 */
export default function HomeScreen() {
  const theme = useTheme();
  const focused = useIsFocused();
  const { settings, setBodyGender, setMuscleColorMode } = useSettings();
  const { sessions, loading: historyLoading, reload: reloadHistory } = useHistory();
  const {
    latest: latestWeight,
    trendKg,
    series,
    save: saveWeight,
    reload: reloadWeight,
  } = useBodyWeight(RANGE_DAYS);
  const { topPRs, exerciseNameById } = useStats(RANGE_DAYS);
  const { workout, hasContent } = useActiveWorkout();

  // Primitive reads off the settings snapshot: `settings` is a stable object
  // that only changes identity when a value really changed, so these two stay
  // referentially stable too and the memoised sections below keep bailing out.
  const mode = settings.muscleColorMode;
  const gender = settings.bodyGender;
  const unit = settings.weightUnit;

  // `status` is served from the hook's cache: this read never recomputes the
  // snapshot on render, it only selects the entry for the current data version
  // and colour mode.
  const { status, reload: reloadMuscleStatus } = useMuscleStatus({ mode });

  // ---- Local UI state ----------------------------------------------------
  const [side, setSide] = useState<BodySide>('front');

  // ---- Greeting ----------------------------------------------------------
  const now = useMemo(() => new Date(), []);
  const greeting = useMemo(() => greetingFor(now.getHours()), [now]);

  // ---- Active workout elapsed clock -------------------------------------
  // The displayed value is derived from the workout's absolute `startedAt`
  // against a one-second tick, so a dropped frame can never make the clock
  // drift. The interval is created *only* while a session is running AND the
  // Home tab is focused: switching tabs or opening the workout screen tears it
  // down, so nothing ticks in the background.
  const startedAt = workout?.startedAt;
  const [clockMs, setClockMs] = useState(() => Date.now());

  useEffect(() => {
    if (startedAt === undefined || !focused) return;

    const interval = setInterval(() => {
      setClockMs(Date.now());
    }, 1000);

    return () => {
      clearInterval(interval);
    };
  }, [startedAt, focused]);

  const elapsedSeconds =
    startedAt === undefined ? 0 : elapsedSince(startedAt, clockMs);

  // ---- Derived view models ----------------------------------------------
  const lastSession = sessions[0];
  // Only meaningful once the first read has settled, otherwise the line would
  // flash for a beat on every cold start.
  const showFirstSessionHint = !historyLoading && sessions.length === 0;

  // BMI / FFMI / lean mass, from the latest weight plus the two body settings.
  //
  // The optional properties are spread conditionally rather than passed as
  // `undefined` so the domain sees "no input" instead of "an input whose value
  // is undefined", and the whole thing is memoised on the primitives so the
  // composition card's props stay referentially stable while the workout clock
  // ticks once a second.
  const composition = useMemo(
    () =>
      computeBodyComposition({
        ...(latestWeight ? { weightKg: latestWeight.weightKg } : {}),
        ...(settings.heightCm === undefined ? {} : { heightCm: settings.heightCm }),
        ...(settings.bodyFatPercent === undefined
          ? {}
          : { bodyFatPercent: settings.bodyFatPercent }),
        gender: settings.bodyGender,
      }),
    [latestWeight, settings.heightCm, settings.bodyFatPercent, settings.bodyGender],
  );

  // Body weight is stored in kg; the chart shows the user's unit.
  const weightPoints = useMemo(
    () =>
      series.map((point) => ({
        x: point.x,
        y: displayWeightFromKg(point.y, unit, 1),
        label: point.label,
      })),
    [series, unit],
  );

  const prs = useMemo(() => topPRs.slice(0, PR_TILE_COUNT), [topPRs]);

  // ---- Handlers ----------------------------------------------------------
  useFocusEffect(
    useCallback(() => {
      void reloadMuscleStatus();
    }, [reloadMuscleStatus]),
  );

  const handleRefresh = useCallback(() => {
    // `useStats` re-derives from the data-version signal whenever a write
    // lands, so refreshing the three read models is enough. The muscle status
    // is forced too, so pull-to-refresh always re-reads storage for the map.
    void Promise.all([reloadHistory(), reloadWeight(), reloadMuscleStatus()]);
  }, [reloadHistory, reloadWeight, reloadMuscleStatus]);

  const handleSideChange = useCallback((value: string) => {
    setSide(value === 'back' ? 'back' : 'front');
  }, []);

  const handleColorModeChange = useCallback(
    (value: string) => {
      void setMuscleColorMode(value === 'recency' ? 'recency' : 'volume');
    },
    [setMuscleColorMode],
  );

  const handleGenderChange = useCallback(
    (value: string) => {
      void setBodyGender(value === 'female' ? 'female' : 'male');
    },
    [setBodyGender],
  );

  /**
   * Every muscle entry point on this screen funnels through here: the map, the
   * neglected chips and the accessible muscle list all push the detail route.
   * A route (rather than a sheet) is what gives the detail its own back
   * gesture, deep link and stack transition.
   */
  const handleMusclePress = useCallback((slug: MuscleSlug) => {
    router.push({ pathname: '/muscle/[slug]', params: { slug } });
  }, []);

  return (
    <Screen
      edges={['top', 'bottom']}
      refreshControl={
        <RefreshControl
          refreshing={historyLoading}
          onRefresh={handleRefresh}
          tintColor={theme.colors.accent}
        />
      }
    >
      {/* 1. Header ------------------------------------------------------- */}
      <View style={styles.header}>
        <FadeIn style={styles.headerTextColumn}>
          <View style={styles.wordmarkRow}>
            <Text style={[styles.wordmark, { color: theme.colors.textMuted }]}>
              IRONLOG
            </Text>
            <View
              accessible={false}
              style={[styles.accentDot, { backgroundColor: theme.colors.accent }]}
            />
          </View>
          <Text style={[styles.headerDate, { color: theme.colors.textSecondary }]}>
            {formatShortDate(now)}
          </Text>
        </FadeIn>
        <GlassGroup spacing={spacing.sm} style={styles.headerActions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add exercise"
            onPress={openQuickAdd}
            style={({ pressed }) => [pressed && styles.glassPressed]}
          >
            <GlassSurface
              styleVariant="regular"
              tintColor={theme.colors.accent}
              interactive
              elevated
              borderRadius={radius.pill}
              contentStyle={styles.headerStartPill}
            >
              <PlusIcon size={15} color={theme.colors.onAccent} strokeWidth={2.4} />
              <Text style={[styles.headerStartText, { color: theme.colors.onAccent }]}>
                Add
              </Text>
            </GlassSurface>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Settings"
            onPress={openSettings}
            style={({ pressed }) => [pressed && styles.glassPressed]}
          >
            <GlassSurface
              styleVariant="regular"
              interactive
              elevated
              borderRadius={radius.pill}
              contentStyle={styles.headerAction}
            >
              <SettingsIcon size={20} color={theme.colors.textSecondary} />
            </GlassSurface>
          </Pressable>
        </GlassGroup>
      </View>

      {/* 2. Active workout banner --------------------------------------- */}
      {/*
        `hasContent`, not `workout !== null`: opening the logger creates a draft
        immediately, and an empty one is not a session in progress. This keeps
        an abandoned draft from advertising a workout that has nothing in it.
      */}
      {hasContent && workout !== null ? (
        <FadeIn delay={STAGGER_MS}>
          <ActiveWorkoutBanner workout={workout} elapsedSeconds={elapsedSeconds} />
        </FadeIn>
      ) : null}

      {/* 3. Body composition: BMI, FFMI, lean mass --------------------- */}
      {/*
        Sits directly above the map, as the one-line answer to "where am I
        today?" before the silhouette takes over the screen. It reuses the
        same 60ms stagger the body section used to own, so every section below
        simply moves one step down the ladder.
      */}
      <FadeIn delay={STAGGER_MS * 2}>
        <View style={styles.section}>
          <CompositionCard
            composition={composition}
            weightKg={latestWeight?.weightKg}
            hasHeight={settings.heightCm !== undefined}
            hasBodyFat={settings.bodyFatPercent !== undefined}
            unit={unit}
            onConfigure={openSettings}
          />
        </View>
      </FadeIn>

      {/* 4. Weight input: always available, one tap to log ------------- */}
      <FadeIn delay={STAGGER_MS * 3}>
        <BodyWeightInputSection
          latestId={latestWeight?.id}
          latestWeightKg={latestWeight?.weightKg}
          trendKg={trendKg}
          unit={unit}
          onSave={saveWeight}
        />
      </FadeIn>

      {/* 5. The body: map, legend, primary CTA ------------------------- */}
      <FadeIn delay={STAGGER_MS * 4}>
        <BodySection
          status={status}
          side={side}
          gender={gender}
          mode={mode}
          showFirstSessionHint={showFirstSessionHint}
          onSideChange={handleSideChange}
          onMusclePress={handleMusclePress}
        />
      </FadeIn>

      {/* 6. Neglected -------------------------------------------------- */}
      <FadeIn delay={STAGGER_MS * 5}>
        <NeglectedSection
          status={status}
          mode={mode}
          onMusclePress={handleMusclePress}
        />
      </FadeIn>

      {/* 7. All muscle groups (the accessible path) -------------------- */}
      <FadeIn delay={STAGGER_MS * 6}>
        <MuscleListSection
          status={status}
          mode={mode}
          greeting={greeting}
          onMusclePress={handleMusclePress}
        />
      </FadeIn>

      {/* 8. Last workout ----------------------------------------------- */}
      <FadeIn delay={STAGGER_MS * 7}>
        <LastWorkoutSection session={lastSession} unit={unit} />
      </FadeIn>

      {/* 9. Personal records ------------------------------------------- */}
      <FadeIn delay={STAGGER_MS * 8}>
        <PrShowcaseSection
          prs={prs}
          exerciseNameById={exerciseNameById}
          unit={unit}
        />
      </FadeIn>

      {/* 10. Body weight trend ----------------------------------------- */}
      <FadeIn delay={STAGGER_MS * 9}>
        <BodyWeightSection
          latestWeightKg={latestWeight?.weightKg}
          trendKg={trendKg}
          points={weightPoints}
          unit={unit}
        />
      </FadeIn>

      {/* 11. Quick actions --------------------------------------------- */}
      <FadeIn delay={STAGGER_MS * 10}>
        <QuickActionsSection hasWorkoutContent={hasContent} />
      </FadeIn>

      {/* 12. Colour mode + figure -------------------------------------- */}
      <FadeIn delay={STAGGER_MS * 11}>
        <ColorModeSection
          value={mode}
          gender={gender}
          onChange={handleColorModeChange}
          onGenderChange={handleGenderChange}
        />
      </FadeIn>

      <View style={styles.bottomSpacer} />
    </Screen>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.xl,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  headerStartPill: {
    minHeight: minTouchTarget,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  headerStartText: {
    fontSize: fontSizes.footnote,
    fontWeight: fontWeights.bold,
    letterSpacing: 0.2,
  },
  headerTextColumn: {
    flex: 1,
  },
  wordmarkRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  wordmark: {
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.semibold,
    letterSpacing: 1.2,
  },
  accentDot: {
    width: 6,
    height: 6,
    borderRadius: radius.pill,
    marginLeft: spacing.sm,
  },
  headerDate: {
    marginTop: spacing.xs,
    fontSize: fontSizes.footnote,
    fontWeight: fontWeights.regular,
  },
  headerAction: {
    // Exactly the HIG minimum rather than "36pt + hitSlop", so the target is
    // verifiably 44x44 from the style sheet alone.
    width: minTouchTarget,
    height: minTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.6,
  },
  glassPressed: {
    transform: [{ scale: 0.96 }],
  },
  activeCard: {
    marginBottom: layout.sectionGap,
  },
  activeTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  activeLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  activeLabel: {
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.semibold,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  activeElapsed: {
    fontSize: fontSizes.title3,
    fontWeight: fontWeights.bold,
    fontFamily: fontFamily.mono,
    ...tabularNums,
  },
  activeMeta: {
    marginTop: spacing.sm,
    fontSize: fontSizes.footnote,
    fontWeight: fontWeights.regular,
  },
  activeButton: {
    marginTop: spacing.lg,
  },
  section: {
    marginBottom: layout.sectionGap,
  },
  bodyCard: {
    marginTop: spacing.lg,
  },
  bodyCardInner: {
    padding: spacing.lg,
  },
  bodyHint: {
    marginTop: spacing.lg,
    fontSize: fontSizes.footnote,
    lineHeight: lineHeights.tight,
    fontWeight: fontWeights.medium,
    textAlign: 'center',
  },
  startButton: {
    marginTop: spacing.lg,
  },
  sectionNote: {
    marginTop: spacing.sm,
    fontSize: fontSizes.footnote,
    lineHeight: lineHeights.tight,
    fontWeight: fontWeights.regular,
  },
  subLabel: {
    marginTop: spacing.xl,
    marginBottom: spacing.sm,
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.semibold,
    letterSpacing: 0.6,
  },
  chipRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  greeting: {
    fontSize: fontSizes.largeTitle,
    lineHeight: 40,
    fontWeight: fontWeights.bold,
    letterSpacing: -0.8,
    marginBottom: spacing.xl,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardTitle: {
    flex: 1,
    fontSize: fontSizes.title3,
    fontWeight: fontWeights.semibold,
    marginRight: spacing.md,
  },
  cardCaption: {
    fontSize: fontSizes.footnote,
    fontWeight: fontWeights.medium,
  },
  statsRow: {
    flexDirection: 'row',
    marginTop: spacing.lg,
    gap: spacing.md,
  },
  statCell: {
    flex: 1,
  },
  statLabel: {
    fontSize: fontSizes.caption2,
    fontWeight: fontWeights.medium,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  statValue: {
    marginTop: spacing.xs,
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.semibold,
    fontFamily: fontFamily.mono,
    ...tabularNums,
  },
  weightValue: {
    fontSize: fontSizes.title2,
    fontWeight: fontWeights.bold,
    fontFamily: fontFamily.mono,
    ...tabularNums,
  },
  weightInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  weightInput: {
    flex: 1,
    minWidth: 0,
    // 44pt tall so the row matches the Save button beside it and the field is
    // a full-size touch target on its own.
    minHeight: minTouchTarget,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    textAlign: 'right',
    fontSize: fontSizes.title3,
    fontWeight: fontWeights.bold,
    fontFamily: fontFamily.mono,
    ...tabularNums,
  },
  weightUnitSuffix: {
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.medium,
  },
  weightMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  weightMetaLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexShrink: 1,
  },
  weightMetaLabel: {
    fontSize: fontSizes.footnote,
    fontWeight: fontWeights.medium,
  },
  savedNote: {
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.semibold,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  trendChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
  },
  trendLabel: {
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.semibold,
    ...tabularNums,
  },
  chartWrap: {
    marginTop: spacing.lg,
  },
  mutedNote: {
    fontSize: fontSizes.footnote,
    lineHeight: lineHeights.tight,
    fontWeight: fontWeights.regular,
  },
  prScroll: {
    marginHorizontal: -layout.screenPadding,
  },
  prRow: {
    paddingHorizontal: layout.screenPadding,
    gap: spacing.md,
  },
  prCard: {
    width: PR_TILE_WIDTH,
  },
  prName: {
    fontSize: fontSizes.footnote,
    lineHeight: lineHeights.tight,
    fontWeight: fontWeights.medium,
    minHeight: lineHeights.tight * 2,
  },
  prValue: {
    marginTop: spacing.sm,
    fontSize: fontSizes.title3,
    fontWeight: fontWeights.bold,
    fontFamily: fontFamily.mono,
    ...tabularNums,
  },
  prType: {
    marginTop: spacing.xs,
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.semibold,
    letterSpacing: 0.2,
  },
  prEmptyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  bottomSpacer: {
    height: spacing.xxxl,
  },
});
