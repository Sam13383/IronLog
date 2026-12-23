import { strengthTierProgress, thresholdsFor } from '@/domain/strengthStandards';
/**
 * Muscle detail.
 *
 * Reached by tapping a muscle on the body map (`app/(tabs)/index.tsx` pushes
 * `{ pathname: '/muscle/[slug]', params: { slug } }`). This is a real route and
 * not a modal sheet, so back navigation, deep links and the stack transition all
 * come from the router.
 *
 * Sections, in order:
 *   1. header bar — back button, the muscle label, a trailing spacer
 *   2. hero — label, level badge, region, "last trained" line
 *   3. three stat tiles — weighted sets (7d), days since, level
 *   3b. balance cards — strength (tier + position against the median standard),
 *       development (12-week trend) and size (a tape number, never a norm)
 *   4. seven-day activity chart + this-week summary
 *   5. exercises that train this muscle, primary first
 *   6. recent sessions that involved this muscle
 *   7. pinned "Train this muscle" call to action
 *
 * Every number is derived from the same domain layer as the rest of the app
 * (`resolveMuscleTargets`, `collapseTargetWeights`, `LEVEL_COLORS`,
 * `setVolume`, `computeMuscleBalance`), so this screen can never disagree with
 * the body map, the balance screen, the history list or the workout summary.
 * Weights are stored in kilograms and lengths in centimetres; both are
 * converted for display only, through `@/lib/units`.
 */

import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { HowToMeasureSheet, SignalBar, StrengthTierBadge } from '@/components/balance';
import { recencyLabel } from '@/components/body';
import { BarChart, type BarChartDatum } from '@/components/charts';
import { ArrowDownIcon, ArrowUpIcon, BackIcon } from '@/components/icons';
import {
  Button,
  Card,
  Divider,
  EmptyState,
  FadeIn,
  ListRow,
  SectionHeader,
  Sheet,
  StatTile,
} from '@/components/ui';
import { setVolume } from '@/domain/calc';
import { resolveMuscleTargets } from '@/domain/exerciseMuscles';
import { girthSite } from '@/domain/girth';
import type {
  BalanceFlag,
  BalanceFlagKey,
  MuscleDevelopment,
  StrengthConfidence,
} from '@/domain/muscleBalance';
import {
  isMuscleSlug,
  MUSCLES,
  type MuscleDefinition,
  type MuscleSlug,
} from '@/domain/muscles';
import {
  collapseTargetWeights,
  LEVEL_COLORS,
  type MuscleLevel,
} from '@/domain/muscleStatus';
import type { Exercise, ExerciseSet, WorkoutSession } from '@/domain/types';
import {
  useActiveWorkout,
  useExercises,
  useHistory,
  useMuscleBalance,
  useMuscleStatus,
  useSettings,
} from '@/features';
import {
  addDays,
  daysBetween,
  formatDuration,
  formatRelativeDay,
  parseISODate,
  startOfDay,
  toISODate,
} from '@/lib/dates';
import {
  displayLengthFromCm,
  formatLengthWithUnit,
  formatWeightWithUnit,
  type LengthUnit,
} from '@/lib/units';
import {
  darkTheme,
  fontFamily,
  fontSizes,
  fontWeights,
  layout,
  lightTheme,
  lineHeights,
  minTouchTarget,
  radius,
  spacing,
  tabularNums,
  useTheme,
} from '@/theme';

/** Delay between staggered section entrances (`FadeIn` honours Reduce Motion). */
const STAGGER_MS = 60;
/** Length of the activity window, in calendar days, today included. */
const WEEK_DAYS = 7;
/** Window used for the per-exercise "sets logged" figures and CTA ordering. */
const USAGE_WINDOW_DAYS = 30;
/** How many exercise rows the list renders before the "+N more" footer. */
const EXERCISE_ROW_LIMIT = 15;
/** How many recent sessions the list shows. */
const RECENT_SESSION_LIMIT = 5;
/** How many movements "Train this muscle" puts in the draft. */
const TRAIN_EXERCISE_LIMIT = 4;
/** Reserved vertical space for the pinned action bar (button + padding). */
const STICKY_BAR_HEIGHT = 52 + spacing.md * 2;
/** Highest level index, i.e. `LEVEL_COLORS.length - 1`. */
const TOP_LEVEL = LEVEL_COLORS.length - 1;

/**
 * Entrance delay for the three balance cards (strength, development, size).
 *
 * They are inserted between the stat tiles (`STAGGER_MS * 2`) and the seven-day
 * chart (`STAGGER_MS * 3`), so they take a half step of the existing ladder
 * instead of renumbering every later section.
 */
const BALANCE_DELAY_MS = STAGGER_MS * 2 + STAGGER_MS / 2;

/** Left/right difference at which a paired girth site is called out (§2.6). */
const SIDE_IMBALANCE_CM = 1.0;

/** How many action-flag chips the strip above the cards shows. */
const MAX_FLAG_CHIPS = 2;

/** The middle-dot separator, spelled with its spaces once. */
const SEPARATOR = ' · ';

/** A change smaller than this is rounding noise, not a direction. */
const NOISE_FLOOR = 0.05;

/** Arrow glyph size in points, matching the balance table's rows. */
const ARROW_SIZE = 12;

/**
 * Words for each §4 flag.
 *
 * The balance table keeps the same table in
 * `@/components/balance/BalanceRow`; the domain deliberately exports flag keys
 * and severities rather than copy, so each surface owns its own wording. This
 * screen shows at most two chips over a different layout, and the words are
 * always present — the tint is a second signal, never the message.
 */
const FLAG_LABELS: Record<BalanceFlagKey, string> = {
  'under-trained': 'Under-trained',
  'weak-and-low-volume': 'Weak for its volume',
  'strength-lag': 'Strength lag',
  'low-volume': 'Low volume',
  'high-volume': 'High volume',
  'side-imbalance': 'Side imbalance',
  regressing: 'Regressing',
  strong: 'Strong',
  'fast-development': 'Fast progress',
  'no-standard': 'No strength standard',
  'insufficient-data': 'Not enough data',
};

/** Wording under a strength rating, by its confidence (§3.1 step 9). */
const CONFIDENCE_NOTES: Record<StrengthConfidence, string> = {
  high: 'Based on a recent set',
  medium: 'Based on an older set',
  low: 'Estimate is rough — few reps logged recently',
};

/**
 * Weekday abbreviations, indexed by `Date#getDay()` (0 = Sunday).
 * A local constant rather than `toLocaleDateString`, so the label is
 * deterministic and does not vary with the device locale.
 */
const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

/** Spoken/formatted name of a body region. */
const REGION_LABELS: Record<MuscleDefinition['region'], string> = {
  upper: 'Upper body',
  lower: 'Lower body',
  core: 'Core',
};

/**
 * Ink used on the level badge, indexed by level.
 *
 * The badge fill is `LEVEL_COLORS[level]`, i.e. a fixed six-step palette that
 * does NOT follow the app theme, so the text colour has to be chosen against
 * that palette rather than against `theme.colors.text`. WCAG 2.1 contrast
 * ratios for the two candidate inks (`#0A0A0F` = {@link INK_DARK}, `#FFFFFF` =
 * {@link INK_LIGHT}), computed from relative luminance:
 *
 *   L0 #3F3F46 grey     dark  1.89:1   light 10.44:1
 *   L1 #EF4444 red      dark  5.25:1   light  3.76:1
 *   L2 #F97316 orange   dark  7.05:1   light  2.80:1
 *   L3 #EAB308 yellow   dark 10.30:1   light  1.92:1
 *   L4 #84CC16 lime     dark 10.00:1   light  1.98:1
 *   L5 #22C55E green    dark  8.67:1   light  2.28:1
 *
 * RULE: light ink on the one dark swatch (level 0, grey), dark ink on every
 * saturated swatch (levels 1–5). The worst pairing under this rule is 5.25:1
 * (dark on red), which clears AA for normal-size text. The inverse reading —
 * white on levels 1–3 — would have painted white on yellow at 1.92:1 and on
 * orange at 2.80:1, i.e. illegible, so it is deliberately not used.
 *
 * The badge never relies on colour alone: it always spells out "Level N of 5".
 */
const INK_DARK = darkTheme.colors.onAccent; // '#0A0A0F' — the dark theme's own ink
const INK_LIGHT = lightTheme.colors.textInverse; // '#FFFFFF'
const LEVEL_BADGE_INK: readonly [string, string, string, string, string, string] = [
  INK_LIGHT,
  INK_DARK,
  INK_DARK,
  INK_DARK,
  INK_DARK,
  INK_DARK,
];

/** Ink colour for the level badge fill. */
function levelBadgeInk(level: MuscleLevel): string {
  return LEVEL_BADGE_INK[level];
}

/** A set only counts when it was completed and is not a warmup (`calc.ts` rule). */
function countsAsWorkingSet(set: ExerciseSet): boolean {
  return set.isDone && !set.isWarmup;
}

/**
 * One day of the seven-day activity series.
 * `iso` is the local calendar key the sets were bucketed under.
 */
interface WeekDay {
  iso: string;
  /** Weekday abbreviation, e.g. `Mon`. */
  label: string;
  /** Weighted working sets: primary 1, secondary 0.5. */
  value: number;
}

/** One exercise that trains the muscle, with the weight it gives it. */
interface RankedExercise {
  exercise: Exercise;
  /** `1` when the muscle is a primary driver, `0.5` when it assists. */
  weight: number;
}

/** One session that contained work for the muscle. */
interface SessionRow {
  session: WorkoutSession;
  /** Completed, non-warmup sets of movements that target this muscle. */
  setCount: number;
  /** Volume of those sets, in kilograms. */
  volumeKg: number;
}

/**
 * Formats a weighted-set count for display, keeping one decimal only when the
 * value actually has one (so "12" rather than "12.0", but "12.5" intact).
 */
function decimalLabel(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

/**
 * A trend reduced to what a card draws: the visible text and which way it went.
 * Used for both a development trend and a size delta, which differ only in unit.
 */
interface TrendView {
  /** e.g. `+11.2 %` for a strength trend, `+0.5 cm` for a tape delta. */
  text: string;
  /** `flat` when the change is below {@link NOISE_FLOOR}. */
  direction: 'up' | 'down' | 'flat';
}

/** A stored centimetre value in the display unit, one decimal, no suffix. */
function sizeNumber(cm: number, unit: LengthUnit): string {
  return displayLengthFromCm(cm, unit, 1).toFixed(1);
}

/**
 * The visual form of a size delta: a centimetre value, converted for display.
 * Never a percentage — a tape reading is not a relative change.
 */
function sizeTrend(deltaCm: number, unit: LengthUnit): TrendView {
  const magnitude = Number.isFinite(deltaCm) ? Math.abs(deltaCm) : 0;
  if (magnitude < NOISE_FLOOR) return { text: 'no change', direction: 'flat' };
  return {
    text: `${deltaCm > 0 ? '+' : '-'}${sizeNumber(magnitude, unit)} ${unit}`,
    direction: deltaCm > 0 ? 'up' : 'down',
  };
}

/**
 * The visual form of a development trend (§3.3).
 *
 * The unit follows `basis`, never a guess: a `strength` trend is a percentage
 * change of the estimated 1RM, a `girth` trend is a centimetre delta carried in
 * `changePct` by the domain. Printing a tape change as a percentage would be a
 * lie about what was measured, so a percent sign can never appear for `girth`.
 */
function developmentTrend(development: MuscleDevelopment, unit: LengthUnit): TrendView {
  const change = development.changePct;
  const magnitude = Number.isFinite(change) ? Math.abs(change) : 0;
  if (magnitude < NOISE_FLOOR) return { text: 'no change', direction: 'flat' };
  const amount =
    development.basis === 'girth'
      ? `${sizeNumber(magnitude, unit)} ${unit}`
      : `${magnitude.toFixed(1)} %`;
  return {
    text: `${change > 0 ? '+' : '-'}${amount}`,
    direction: change > 0 ? 'up' : 'down',
  };
}

/** The sentence under a strength rating, from its confidence (§3.1 step 9). */
function confidenceNote(strength: { confidence: StrengthConfidence; fromOlderPR: boolean }): string {
  const base = CONFIDENCE_NOTES[strength.confidence];
  return strength.fromOlderPR ? `${base}${SEPARATOR}older PR` : base;
}

/** The chip text for one flag: its words, plus the domain's detail when given. */
function flagChipLabel(flag: BalanceFlag): string {
  const label = FLAG_LABELS[flag.key];
  return flag.detail === undefined ? label : `${label}${SEPARATOR}${flag.detail}`;
}

interface TrendArrowProps {
  /** `flat` draws nothing: a horizontal arrow would invent a direction. */
  direction: TrendView['direction'];
  /** Theme role the glyph takes. Never the only signal — the text says it too. */
  color: string;
  size?: number;
}

/** Direction glyph for a strength, development or size change. */
function TrendArrow({ direction, color, size = ARROW_SIZE }: TrendArrowProps) {
  if (direction === 'flat') return null;
  return direction === 'up' ? (
    <ArrowUpIcon color={color} size={size} />
  ) : (
    <ArrowDownIcon color={color} size={size} />
  );
}

/** Primary rows first, then alphabetically. */
function byWeightThenName(a: RankedExercise, b: RankedExercise): number {
  if (a.weight !== b.weight) return b.weight - a.weight;
  return a.exercise.name.localeCompare(b.exercise.name, 'en', { sensitivity: 'base' });
}

/** Primary (most-used) movements first, then alphabetically. */
function byUsageThenName(
  a: Exercise,
  b: Exercise,
  usage: ReadonlyMap<string, number>,
): number {
  const usedA = usage.get(a.id) ?? 0;
  const usedB = usage.get(b.id) ?? 0;
  if (usedA !== usedB) return usedB - usedA;
  return a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
}

interface HeaderBarProps {
  /** Title shown between the back button and the trailing spacer. */
  title: string;
  onBack: () => void;
}

/**
 * The screen's own header row: back, a centred label, and an empty spacer that
 * keeps the label optically centred (the same construction as
 * `app/exercise/[id].tsx`, which also hides the native header for this route).
 */
function HeaderBar({ title, onBack }: HeaderBarProps) {
  const theme = useTheme();

  return (
    <View style={styles.header}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Go back"
        hitSlop={spacing.md}
        onPress={onBack}
        style={({ pressed }) => [
          styles.iconButton,
          {
            backgroundColor: theme.colors.surfaceElevated,
            borderColor: theme.colors.border,
          },
          pressed && styles.pressed,
        ]}
      >
        <BackIcon size={18} color={theme.colors.text} />
      </Pressable>

      <Text
        accessibilityRole="header"
        numberOfLines={1}
        style={[styles.headerTitle, { color: theme.colors.text }]}
      >
        {title}
      </Text>

      {/* Decorative: balances the back button so the title stays centred. */}
      <View style={styles.headerSpacer} accessible={false} />
    </View>
  );
}

/**
 * Muscle detail: how much this muscle has been trained, when, by which
 * movements, and a one-tap path into a workout built for it.
 */
export default function MuscleDetailScreen() {
  const theme = useTheme();
  const { colors } = theme;
  const insets = useSafeAreaInsets();

  const params = useLocalSearchParams<{ slug: string }>();
  // The typed param is `string`, but a route can be opened without one (a
  // hand-written deep link), so narrow at runtime instead of trusting it.
  const rawSlug = typeof params.slug === 'string' ? params.slug : '';
  const slug: MuscleSlug | undefined = isMuscleSlug(rawSlug) ? rawSlug : undefined;

  const { settings } = useSettings();
  const { exercises } = useExercises();
  const { sessions } = useHistory();
  // The badge and the stat tiles show the *volume* level: the body map's default
  // mode. `weightedSets7d` is mode-independent, so the tiles are correct either
  // way; the level follows the volume scale this screen is built around.
  const { status } = useMuscleStatus();
  const { workout, start, discard, addExercise } = useActiveWorkout();
  // The four balance signals (strength, volume, development, optional size) come
  // from the same aggregator the balance screen will use, so this screen cannot
  // disagree with it about a tier or a trend.
  const { report: balanceReport, loading: balanceLoading } = useMuscleBalance();

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [measureSheetOpen, setMeasureSheetOpen] = useState(false);

  const unit = settings.weightUnit;
  // Display only — girth is stored in centimetres and converted on the way out.
  const lengthUnit: LengthUnit = settings.lengthUnit ?? 'cm';

  const definition: MuscleDefinition | undefined =
    slug === undefined ? undefined : MUSCLES.find((muscle) => muscle.slug === slug);

  // The window is anchored once per mount so every derivation below agrees on
  // "today". A visit to this screen is short-lived; a pull-to-refresh free
  // re-read is not needed because the read models are `dataVersion` driven.
  const today = useMemo(() => startOfDay(new Date()), []);

  // A snapshot rehydrated from storage can predate a slug; level 0 / no data is
  // the honest fallback and costs nothing to guard.
  const activity = slug === undefined ? undefined : status.bySlug[slug];
  const level = activity?.level ?? 0;
  const daysSince = activity?.daysSince;

  /**
   * Weight this muscle receives from each exercise: `1` for a primary driver,
   * `0.5` when it assists. Duplicate slugs collapse to the maximum weight, the
   * same rule `computeMuscleStatus` uses, so the chart here cannot disagree with
   * `weightedSets7d` on the body map.
   */
  const exerciseWeights = useMemo(() => {
    const weights = new Map<string, number>();
    if (slug === undefined) return weights;
    for (const exercise of exercises) {
      const weight = collapseTargetWeights(resolveMuscleTargets(exercise)).get(slug);
      if (weight !== undefined) weights.set(exercise.id, weight);
    }
    return weights;
  }, [exercises, slug]);

  /** Completed working sets per exercise over the last 30 calendar days. */
  const usageByExercise = useMemo(() => {
    const usage = new Map<string, number>();
    for (const session of sessions) {
      const daysAgo = daysBetween(session.date, today);
      if (daysAgo < 0 || daysAgo >= USAGE_WINDOW_DAYS) continue;
      for (const set of session.sets) {
        if (!countsAsWorkingSet(set)) continue;
        usage.set(set.exerciseId, (usage.get(set.exerciseId) ?? 0) + 1);
      }
    }
    return usage;
  }, [sessions, today]);

  /**
   * The seven-day series, oldest → newest.
   *
   * Per day: every completed, non-warmup set of an exercise that targets this
   * muscle adds its target weight (1 primary, 0.5 secondary). Sets are bucketed
   * on the local calendar day of the session with `toISODate`, the same key the
   * domain layer windows on, so a late-evening set never drifts to the next day.
   */
  const weekSeries = useMemo<WeekDay[]>(() => {
    const byDay = new Map<string, number>();

    for (const session of sessions) {
      const daysAgo = daysBetween(session.date, today);
      if (daysAgo < 0 || daysAgo >= WEEK_DAYS) continue;
      const key = toISODate(parseISODate(session.date));
      for (const set of session.sets) {
        if (!countsAsWorkingSet(set)) continue;
        const weight = exerciseWeights.get(set.exerciseId);
        if (weight === undefined) continue;
        byDay.set(key, (byDay.get(key) ?? 0) + weight);
      }
    }

    const series: WeekDay[] = [];
    for (let offset = WEEK_DAYS - 1; offset >= 0; offset -= 1) {
      // The date comes from `@/lib/dates`; the weekday abbreviation is a local
      // constant rather than a locale lookup, so the label never changes shape
      // with the device language.
      const date = addDays(today, -offset);
      const iso = toISODate(date);
      series.push({
        iso,
        label: WEEKDAY_LABELS[date.getDay()] ?? '',
        value: Math.round((byDay.get(iso) ?? 0) * 100) / 100,
      });
    }
    return series;
  }, [sessions, exerciseWeights, today]);

  const weekTotal = useMemo(
    () => weekSeries.reduce((total, day) => total + day.value, 0),
    [weekSeries],
  );

  const chartData = useMemo<BarChartDatum[]>(
    () => weekSeries.map((day) => ({ label: day.label, value: day.value })),
    [weekSeries],
  );

  /** Weekday of the best day; ties resolve to the most recent one. */
  const peakLabel = useMemo(() => {
    let peak: WeekDay | undefined;
    for (const day of weekSeries) {
      if (day.value <= 0) continue;
      if (peak === undefined || day.value >= peak.value) peak = day;
    }
    return peak === undefined ? '—' : peak.label;
  }, [weekSeries]);

  /** Every exercise that trains this muscle, primary first. */
  const rankedExercises = useMemo<RankedExercise[]>(() => {
    const ranked: RankedExercise[] = [];
    for (const exercise of exercises) {
      const weight = exerciseWeights.get(exercise.id);
      if (weight === undefined) continue;
      ranked.push({ exercise, weight });
    }
    return ranked.sort(byWeightThenName);
  }, [exercises, exerciseWeights]);

  const visibleExercises = useMemo(
    () => rankedExercises.slice(0, EXERCISE_ROW_LIMIT),
    [rankedExercises],
  );
  const hiddenExerciseCount = rankedExercises.length - visibleExercises.length;

  /** Recent sessions that contain at least one set of a movement for this muscle. */
  const sessionRows = useMemo<SessionRow[]>(() => {
    const rows: SessionRow[] = [];
    for (const session of sessions) {
      let setCount = 0;
      let volumeKg = 0;
      let touchesMuscle = false;

      for (const set of session.sets) {
        if (!exerciseWeights.has(set.exerciseId)) continue;
        touchesMuscle = true;
        if (!countsAsWorkingSet(set)) continue;
        setCount += 1;
        volumeKg += setVolume(set);
      }

      if (!touchesMuscle) continue;
      rows.push({ session, setCount, volumeKg });
      if (rows.length >= RECENT_SESSION_LIMIT) break;
    }
    return rows;
  }, [sessions, exerciseWeights]);

  /**
   * The movements "Train this muscle" adds: every exercise that has this muscle
   * as a PRIMARY driver, most-used in the last 30 days first, capped at four.
   * With no usage history the ordering degrades to alphabetical, which is what
   * gives "the first four alphabetically".
   *
   * Guard: if no exercise treats this muscle as primary (only assistors exist),
   * the assistors are used instead so the action is never a no-op.
   */
  const trainExerciseIds = useMemo<string[]>(() => {
    const primaries = exercises.filter((exercise) => (exerciseWeights.get(exercise.id) ?? 0) >= 1);
    const pool =
      primaries.length > 0
        ? primaries
        : exercises.filter((exercise) => exerciseWeights.has(exercise.id));
    return [...pool]
      .sort((a, b) => byUsageThenName(a, b, usageByExercise))
      .slice(0, TRAIN_EXERCISE_LIMIT)
      .map((exercise) => exercise.id);
  }, [exercises, exerciseWeights, usageByExercise]);

  const chartAccessibilityLabel = useMemo(() => {
    const label = definition === undefined ? 'this muscle' : definition.label;
    const days = weekSeries
      .map((day) => `${day.label} ${decimalLabel(day.value)}`)
      .join(', ');
    return `Weighted sets for ${label} on each of the last ${WEEK_DAYS} days: ${days}`;
  }, [definition, weekSeries]);

  // ---- Handlers -----------------------------------------------------------
  const goBack = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace('/(tabs)');
  }, []);

  /**
   * Fires the light haptic for the primary action exactly once.
   * `Button` is rendered with `haptic={false}` so the confirmation path — which
   * is the same press, just deferred by a sheet — does not buzz twice.
   */
  const pulse = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {
      /* ignore — haptics unavailable (simulator, web, low power mode) */
    });
  }, []);

  /** No draft in progress: begin one and fill it with this muscle's work. */
  const launchFreshWorkout = useCallback(() => {
    start();
    for (const exerciseId of trainExerciseIds) {
      addExercise(exerciseId);
    }
    router.replace('/workout');
  }, [addExercise, start, trainExerciseIds]);

  /**
   * Branch 1 — nothing is running: start a new draft immediately.
   * Branch 2 — a draft exists: ask first, because the two ways forward
   * (append vs. replace) have very different consequences.
   */
  const handleTrain = useCallback(() => {
    pulse();
    if (workout === null) {
      launchFreshWorkout();
      return;
    }
    setConfirmOpen(true);
  }, [launchFreshWorkout, pulse, workout]);

  /** Append, skipping movements the draft already holds (store guards too). */
  const handleAddToCurrent = useCallback(() => {
    setConfirmOpen(false);
    const present = new Set(
      (workout === null ? [] : workout.exercises).map((entry) => entry.exerciseId),
    );
    for (const exerciseId of trainExerciseIds) {
      if (present.has(exerciseId)) continue;
      addExercise(exerciseId);
    }
    router.replace('/workout');
  }, [addExercise, trainExerciseIds, workout]);

  /** Replace: drop the current draft, then build the fresh one. */
  const handleReplace = useCallback(() => {
    setConfirmOpen(false);
    discard();
    start();
    for (const exerciseId of trainExerciseIds) {
      addExercise(exerciseId);
    }
    router.replace('/workout');
  }, [addExercise, discard, start, trainExerciseIds]);

  const handleCloseConfirm = useCallback(() => {
    setConfirmOpen(false);
  }, []);

  const openExercise = useCallback((exerciseId: string) => {
    router.push({ pathname: '/exercise/[id]', params: { id: exerciseId } });
  }, []);

  const openSession = useCallback((sessionId: string) => {
    router.push({ pathname: '/session/[id]', params: { id: sessionId } });
  }, []);

  const openMeasureSheet = useCallback(() => {
    setMeasureSheetOpen(true);
  }, []);

  const closeMeasureSheet = useCallback(() => {
    setMeasureSheetOpen(false);
  }, []);

  /**
   * The tape-measure log is its own screen; the size card only links to it.
   *
   * NOTE: `/measurements` is created alongside this change, so the generated
   * typed-route union in `.expo/types/router.d.ts` may not know it yet. Nothing
   * here casts around that — the route name is written as the plain string the
   * router will receive once the file exists.
   */
  const openMeasurements = useCallback(() => {
    router.push('/measurements');
  }, []);

  // ---- Not found ---------------------------------------------------------
  if (slug === undefined || definition === undefined) {
    return (
      <View
        style={[
          styles.root,
          {
            backgroundColor: colors.bg,
            paddingTop: insets.top + spacing.sm,
            paddingLeft: insets.left + layout.screenPadding,
            paddingRight: insets.right + layout.screenPadding,
            paddingBottom: insets.bottom + spacing.xxl,
          },
        ]}
      >
        <HeaderBar title="Muscle" onBack={goBack} />
        <View style={styles.centeredBody}>
          <EmptyState
            actionLabel="Go back"
            message="This muscle is not part of the body map, or the link is incomplete."
            onAction={goBack}
            title="Muscle not found"
          />
        </View>
      </View>
    );
  }

  const hasWeekData = weekTotal > 0;

  // ---- Balance signals ----------------------------------------------------
  /**
   * This muscle's row in the balance report.
   *
   * The report always carries all sixteen rows, so a missing row means the slug
   * is not in the taxonomy — never that a read is still pending. `balanceReady`
   * is what distinguishes the two: while the first read settles the report is
   * the all-empty placeholder, which cannot tell "no data" from "not read yet",
   * so the "not yet" copy below waits for it.
   */
  const balanceRow = balanceReport.rows.find((entry) => entry.slug === slug);
  const balanceReady = !balanceLoading;

  const strength = balanceRow?.strength;
  const strengthProgress =
    strength === undefined
      ? undefined
      : strengthTierProgress(
          strength.ratio,
          thresholdsFor(
            strength.liftKey,
            settings.referenceSex === 'female' ? 'female' : 'male',
          ),
        );
  const development = balanceRow?.development;
  const girth = balanceRow?.girth;

  /** `action` severity only: the subset the user is meant to do something about. */
  const actionFlags = (balanceRow?.flags ?? []).filter((flag) => flag.severity === 'action');
  const visibleFlags = actionFlags.slice(0, MAX_FLAG_CHIPS);
  const hiddenFlagCount = actionFlags.length - visibleFlags.length;

  /**
   * The §4 `no-standard` flag says no anchor lift trains this muscle as a
   * primary target, i.e. there is nothing to rate it against at all — which is
   * a different statement from "you have not logged the lift yet".
   */
  const strengthHasNoStandard =
    balanceRow?.flags.some((flag) => flag.key === 'no-standard') ?? false;

  const developmentSignal =
    development === undefined ? undefined : developmentTrend(development, lengthUnit);
  const developmentDirection = developmentSignal === undefined ? 'flat' : developmentSignal.direction;
  const developmentTint =
    developmentDirection === 'flat'
      ? colors.textMuted
      : developmentDirection === 'up'
        ? colors.success
        : colors.danger;

  const girthDefinition = girth === undefined ? undefined : girthSite(girth.site);
  const girthDeltaCm = girth === undefined ? undefined : girth.deltaCm;
  const girthDelta = girthDeltaCm === undefined ? undefined : sizeTrend(girthDeltaCm, lengthUnit);
  const girthDirection = girthDelta === undefined ? 'flat' : girthDelta.direction;
  const girthDeltaTint =
    girthDirection === 'flat'
      ? colors.textMuted
      : girthDirection === 'up'
        ? colors.success
        : colors.danger;

  /**
   * What the headline number actually is. A paired site reports the mean of its
   * two sides (the domain's charted value), which is not a single measurement
   * off the tape, so the caption says so rather than calling it one.
   */
  const girthCaption =
    girthDefinition === undefined
      ? 'Latest measurement'
      : girth !== undefined && girth.leftCm !== undefined && girth.rightCm !== undefined
        ? `${girthDefinition.label} — mean of both sides`
        : `${girthDefinition.label} — latest measurement`;

  /**
   * A change smaller than the site's own technical error is measurement noise,
   * not growth (§2.4: ISAK error is 0.5–1.0 cm). Reported so a 0.3 cm wobble is
   * never read as a gain.
   */
  const girthWithinNoise =
    girthDeltaCm !== undefined &&
    girthDefinition !== undefined &&
    Math.abs(girthDeltaCm) < girthDefinition.noiseCm;

  return (
    <View style={[styles.root, { backgroundColor: colors.bg }]}>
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
        showsVerticalScrollIndicator={false}
        style={styles.scroll}
      >
        {/* 1. Header ------------------------------------------------------ */}
        <FadeIn>
          <HeaderBar title={definition.label} onBack={goBack} />
        </FadeIn>

        {/* 2. Hero -------------------------------------------------------- */}
        <FadeIn delay={STAGGER_MS}>
          <View style={styles.section}>
            <Text
              accessibilityRole="header"
              style={[styles.heroTitle, { color: colors.text }]}
            >
              {definition.label}
            </Text>

            <View style={styles.heroMetaRow}>
              <View
                accessible
                accessibilityLabel={settings.muscleColorMode === 'recency' ? `Recency level ${level} of ${TOP_LEVEL}` : `7-day volume level ${level} of ${TOP_LEVEL}`}
                style={[
                  styles.levelBadge,
                  { backgroundColor: LEVEL_COLORS[level] },
                ]}
              >
                <Text
                  style={[
                    styles.levelBadgeLabel,
                    { color: levelBadgeInk(level) },
                  ]}
                >
                  {settings.muscleColorMode === 'recency' ? `Recency · L${level}/${TOP_LEVEL}` : `7D Volume · L${level}/${TOP_LEVEL}`}
                </Text>
              </View>

              <Text style={[styles.heroRegion, { color: colors.textSecondary }]}>
                {REGION_LABELS[definition.region]}
              </Text>
            </View>

            <Text style={[styles.heroRecency, { color: colors.textMuted }]}>
              {`Last trained: ${recencyLabel(daysSince)}`}
            </Text>
          </View>
        </FadeIn>

        {/* 3. Stat tiles -------------------------------------------------- */}
        <FadeIn delay={STAGGER_MS * 2}>
          <View style={[styles.section, styles.tileRow]}>
            <StatTile
              label="Sets (7d)"
              style={styles.tile}
              value={weekTotal.toFixed(1)}
            />
            <StatTile
              label="Days since"
              style={styles.tile}
              unit={daysSince === undefined ? undefined : 'days'}
              value={daysSince === undefined ? '—' : String(Math.round(daysSince))}
            />
            <StatTile
              label={settings.muscleColorMode === 'recency' ? 'Recency' : '7D level'}
              style={styles.tile}
              unit={`/ ${TOP_LEVEL}`}
              value={String(level)}
            />
          </View>
        </FadeIn>

        {/*
          3b. Balance cards ------------------------------------------------
          Strength, development and size. Three independent signals, shown as
          three cards and never merged into one score: a tier is a comparison
          against a fixed table, a trend is a comparison against this user six
          weeks ago, and a tape measurement is not a measurement of muscle.
        */}
        <FadeIn delay={BALANCE_DELAY_MS}>
          {/* Action flags, in words. The tint is a second signal, never the
              message — a colour-blind reader gets the same information. */}
          {visibleFlags.length === 0 ? null : (
            <View style={styles.flagStrip}>
              {visibleFlags.map((flag) => (
                <View
                  key={flag.key}
                  style={[styles.flagChip, { backgroundColor: colors.dangerMuted }]}
                >
                  <Text
                    numberOfLines={1}
                    style={[styles.flagChipText, { color: colors.danger }]}
                  >
                    {flagChipLabel(flag)}
                  </Text>
                </View>
              ))}
              {hiddenFlagCount > 0 ? (
                <Text style={[styles.flagOverflow, { color: colors.textMuted }]}>
                  {`+${hiddenFlagCount}`}
                </Text>
              ) : null}
              {balanceRow &&
              visibleFlags.some((f) => f.key === 'under-trained' || f.key === 'low-volume') ? (
                <Text style={[styles.flagContextNote, { color: colors.textMuted }]}>
                  {`4-wk avg: ${balanceRow.volume.avgWeeklySets.toFixed(1)} sets/wk (target 10–20)`}
                </Text>
              ) : null}
            </View>
          )}

          {/* Strength --------------------------------------------------- */}
          {strength === undefined ? (
            !balanceReady ? null : (
              <View style={styles.section}>
                <SectionHeader title="Strength" />
                <Card>
                  <Text style={[styles.cardNote, { color: colors.textMuted }]}>
                    {strengthHasNoStandard
                      ? 'No barbell standard for this muscle yet.'
                      : 'Log a bench, squat, deadlift, press or row to rate this muscle.'}
                  </Text>
                  {/*
                    Honesty guard on the sentence above: with no reference sex
                    the tables are not looked up at all (§2.1 is sex-specific),
                    so "log the lift" would be advice that cannot work yet.
                  */}
                  {strengthHasNoStandard || balanceReport.hasReferenceSex ? null : (
                    <Text
                      style={[
                        styles.cardNote,
                        styles.cardNoteTight,
                        { color: colors.textMuted },
                      ]}
                    >
                      Set a reference sex in Settings to use the standards.
                    </Text>
                  )}
                </Card>
              </View>
            )
          ) : (
            <View style={styles.section}>
              <SectionHeader title="Strength" />
              <Card>
                {/* The badge spells the tier out ("Intermediate · 3/5"); the colour
                    of the pill only repeats it. */}
                <StrengthTierBadge size="md" showTierNumber tier={strengthProgress!.tier} />

                <Text style={[styles.strengthValue, { color: colors.text }]}>
                  {`${decimalLabel(strengthProgress!.percentOfTarget)}%`}
                </Text>
                <Text style={[styles.strengthCaption, { color: colors.textMuted }]}>
                  {`of ${strengthProgress!.targetTierLabel} standard (${strengthProgress!.targetRatio.toFixed(2)}× BW) · Current: ${strengthProgress!.ratio.toFixed(2)}× BW`}
                </Text>

                <Text style={[styles.strengthLift, { color: colors.textSecondary }]}>
                  {strength.liftName}
                </Text>

                <View style={styles.strengthBar}>
                  <SignalBar
                    accessibilityLabel={`${decimalLabel(
                      strengthProgress!.percentOfTarget,
                    )} percent of the ${strengthProgress!.targetTierLabel} standard for ${strength.liftName}`}
                    marker={strengthProgress!.currentTierMarker}
                    tone={
                      strengthProgress!.tier <= 2
                        ? 'warn'
                        : strengthProgress!.tier >= 4
                          ? 'good'
                          : 'neutral'
                    }
                    value={strengthProgress!.barFill}
                  />
                </View>

                {/* What the rating rests on: one set, how recent, how many reps. */}
                <Text style={[styles.cardNote, { color: colors.textMuted }]}>
                  {confidenceNote(strength)}
                </Text>
              </Card>
            </View>
          )}

          {/* Development ------------------------------------------------ */}
          {development === undefined ? (
            !balanceReady ? null : (
              <View style={styles.section}>
                <SectionHeader subtitle="Last 12 weeks" title="Development" />
                <Card>
                  <Text style={[styles.cardNote, { color: colors.textMuted }]}>
                    Needs at least six weeks of history in two halves.
                  </Text>
                </Card>
              </View>
            )
          ) : (
            <View style={styles.section}>
              <SectionHeader subtitle="Last 12 weeks" title="Development" />
              <Card>
                <View style={styles.developmentRow}>
                  <TrendArrow
                    color={developmentTint}
                    direction={developmentDirection}
                    size={ARROW_SIZE + 4}
                  />
                  <Text style={[styles.developmentValue, { color: developmentTint }]}>
                    {developmentSignal === undefined ? '—' : developmentSignal.text}
                  </Text>
                </View>

                {/* The band in words, so the arrow is never the whole message. */}
                <Text style={[styles.developmentStatus, { color: colors.text }]}>
                  {development.status}
                </Text>

                <Text style={[styles.cardNote, { color: colors.textMuted }]}>
                  {development.basis === 'girth'
                    ? 'Tape measurement — includes muscle, fat, bone and water.'
                    : 'Strength trend, not a hypertrophy measurement.'}
                </Text>
              </Card>
            </View>
          )}

          {/* Size ------------------------------------------------------- */}
          {girth === undefined ? (
            !balanceReady ? null : (
              <View style={styles.section}>
                <SectionHeader title="Size" />
                <Card>
                  <Text style={[styles.cardNote, { color: colors.textMuted }]}>
                    No measurements for this area yet.
                  </Text>
                  <Button
                    label="Add measurements"
                    onPress={openMeasurements}
                    size="md"
                    style={styles.sizeAddButton}
                    variant="ghost"
                  />
                </Card>
              </View>
            )
          ) : (
            <View style={styles.section}>
              <Card>
                <SectionHeader
                  action={{ label: 'How to measure', onPress: openMeasureSheet }}
                  title="Size"
                />
                <Text style={[styles.sizeCaption, { color: colors.textMuted }]}>
                  {girthCaption}
                </Text>
                {/* A tape number on its own. Deliberately not compared against
                    any target, norm or other user: there is no "should be". */}
                <Text style={[styles.sizeValue, { color: colors.text }]}>
                  {formatLengthWithUnit(girth.lastCm, lengthUnit, 1)}
                </Text>

                {girthDelta === undefined ? null : (
                  <View style={styles.sizeDeltaRow}>
                    <TrendArrow color={girthDeltaTint} direction={girthDirection} />
                    <Text style={[styles.sizeDelta, { color: girthDeltaTint }]}>
                      {girthDelta.text}
                    </Text>
                    <Text style={[styles.sizeDeltaNote, { color: colors.textMuted }]}>
                      over 12 weeks
                    </Text>
                  </View>
                )}

                {girth.leftCm === undefined || girth.rightCm === undefined ? null : (
                  <Text style={[styles.sizePaired, { color: colors.textSecondary }]}>
                    {`L ${sizeNumber(girth.leftCm, lengthUnit)}${SEPARATOR}R ${sizeNumber(
                      girth.rightCm,
                      lengthUnit,
                    )}${SEPARATOR}`}
                    <Text
                      style={{
                        color:
                          girth.deltaLrCm !== undefined && girth.deltaLrCm >= SIDE_IMBALANCE_CM
                            ? colors.danger
                            : colors.textMuted,
                      }}
                    >
                      {girth.deltaLrCm === undefined
                        ? 'Δ —'
                        : `Δ ${sizeNumber(girth.deltaLrCm, lengthUnit)}`}
                    </Text>
                    {` ${lengthUnit}`}
                  </Text>
                )}

                {girthWithinNoise && girthDefinition !== undefined ? (
                  <Text style={[styles.cardNote, { color: colors.textMuted }]}>
                    {`Within the tape's own error (±${sizeNumber(
                      girthDefinition.noiseCm,
                      lengthUnit,
                    )} ${lengthUnit}), so not a real change.`}
                  </Text>
                ) : null}
              </Card>
            </View>
          )}
        </FadeIn>

        {/* 4. Seven-day activity ------------------------------------------ */}
        <FadeIn delay={STAGGER_MS * 3}>
          <View style={styles.section}>
            <Card>
              <SectionHeader title="Last 7 days" />
              {hasWeekData ? (
                <View style={styles.chartWrap}>
                  <BarChart
                    accessibilityLabel={chartAccessibilityLabel}
                    data={chartData}
                    height={160}
                    valueFormatter={decimalLabel}
                  />
                </View>
              ) : (
                <Text style={[styles.mutedNote, { color: colors.textMuted }]}>
                  No sets in the last 7 days
                </Text>
              )}
            </Card>

            {/*
              `StatTile`-style summary under the chart, as its own row: a
              `StatTile` carries its own surface and border, so nesting it inside
              the `Card` above would double the hairline and read as a card in a
              card.
            */}
            <View style={styles.chartSummary}>
              <StatTile
                label="This week"
                style={styles.tile}
                unit="sets"
                value={decimalLabel(weekTotal)}
              />
              <StatTile label="Peak day" style={styles.tile} value={peakLabel} />
            </View>
          </View>
        </FadeIn>

        {/* 5. Exercises --------------------------------------------------- */}
        <FadeIn delay={STAGGER_MS * 4}>
          <View style={styles.section}>
            <SectionHeader
              subtitle="Primary movers first"
              title="Exercises"
            />
            {visibleExercises.length === 0 ? (
              <Text style={[styles.mutedNote, { color: colors.textMuted }]}>
                No exercise in your library targets this muscle yet.
              </Text>
            ) : (
              <>
                <Card padded={false}>
                  {visibleExercises.map((entry, index) => {
                    const sets = usageByExercise.get(entry.exercise.id) ?? 0;
                    return (
                      <View key={entry.exercise.id}>
                        {index > 0 ? <Divider inset={spacing.lg} /> : null}
                        <ListRow
                          onPress={() => openExercise(entry.exercise.id)}
                          showChevron
                          subtitle={entry.weight >= 1 ? 'Primary' : 'Secondary'}
                          title={entry.exercise.name}
                          value={sets === 1 ? '1 set' : `${sets} sets`}
                        />
                      </View>
                    );
                  })}
                </Card>
                {hiddenExerciseCount > 0 ? (
                  <Text style={[styles.moreNote, { color: colors.textMuted }]}>
                    {`+${hiddenExerciseCount} more not shown`}
                  </Text>
                ) : null}
              </>
            )}
          </View>
        </FadeIn>

        {/* 6. Recent sessions --------------------------------------------- */}
        <FadeIn delay={STAGGER_MS * 5}>
          <View style={styles.section}>
            <SectionHeader title="Recent sessions" />
            {sessionRows.length === 0 ? (
              <Text style={[styles.mutedNote, { color: colors.textMuted }]}>
                No sessions have trained this muscle yet.
              </Text>
            ) : (
              <View style={styles.sessionList}>
                {sessionRows.map((row) => {
                  const volumeText = formatWeightWithUnit(row.volumeKg, unit, 0);
                  const setsText =
                    row.setCount === 1 ? '1 set' : `${row.setCount} sets`;
                  return (
                    <Pressable
                      key={row.session.id}
                      accessibilityLabel={`Open session from ${formatRelativeDay(
                        row.session.date,
                      )}, ${formatDuration(row.session.durationSeconds)}, ${setsText} for ${definition.label}`}
                      accessibilityRole="button"
                      onPress={() => openSession(row.session.id)}
                      style={({ pressed }) => [pressed && styles.pressed]}
                    >
                      <Card>
                        <View style={styles.rowBetween}>
                          <Text
                            numberOfLines={1}
                            style={[styles.cardTitle, { color: colors.text }]}
                          >
                            {formatRelativeDay(row.session.date)}
                          </Text>
                          <Text
                            style={[styles.cardCaption, { color: colors.textMuted }]}
                          >
                            {formatDuration(row.session.durationSeconds)}
                          </Text>
                        </View>
                        <View style={styles.rowBetween}>
                          <Text
                            style={[
                              styles.sessionMeta,
                              { color: colors.textSecondary },
                            ]}
                          >
                            {`${setsText} for this group`}
                          </Text>
                          <Text
                            style={[styles.sessionVolume, { color: colors.accent }]}
                          >
                            {volumeText}
                          </Text>
                        </View>
                      </Card>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </View>
        </FadeIn>
      </ScrollView>

      {/* 7. Pinned call to action ----------------------------------------- */}
      <View
        style={[
          styles.stickyBar,
          {
            backgroundColor: colors.bg,
            borderTopColor: colors.border,
            paddingBottom: insets.bottom + spacing.md,
            paddingLeft: insets.left + layout.screenPadding,
            paddingRight: insets.right + layout.screenPadding,
          },
        ]}
      >
        <Button
          fullWidth
          haptic={false}
          label="Train this muscle"
          onPress={handleTrain}
          size="lg"
          variant="primary"
        />
      </View>

      {/* Draft confirmation ---------------------------------------------- */}
      <Sheet
        onClose={handleCloseConfirm}
        title="Workout in progress"
        visible={confirmOpen}
      >
        <Text style={[styles.sheetText, { color: colors.textSecondary }]}>
          {`A workout is in progress — add these exercises to it, or replace it? ${
            trainExerciseIds.length === 1 ? 'This movement' : `These ${trainExerciseIds.length} movements`
          } train ${definition.label}.`}
        </Text>
        <View style={styles.sheetActions}>
          <Button
            fullWidth
            label="Add to current workout"
            onPress={handleAddToCurrent}
            size="lg"
            variant="primary"
          />
          <Button
            fullWidth
            label="Replace it"
            onPress={handleReplace}
            size="lg"
            variant="danger"
          />
          <Button
            fullWidth
            label="Cancel"
            onPress={handleCloseConfirm}
            size="lg"
            variant="ghost"
          />
        </View>
      </Sheet>

      {/* Tape-measure protocol ------------------------------------------- */}
      <HowToMeasureSheet visible={measureSheetOpen} onClose={closeMeasureSheet} />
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
  centeredBody: {
    flex: 1,
    justifyContent: 'center',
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
    // Exactly the HIG minimum rather than "18pt glyph + hitSlop", so the target
    // is verifiably 44x44 from the style sheet alone.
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
  section: {
    marginBottom: layout.sectionGap,
  },
  heroTitle: {
    fontSize: fontSizes.largeTitle,
    lineHeight: 40,
    fontWeight: fontWeights.bold,
    letterSpacing: -0.8,
  },
  heroMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginTop: spacing.md,
  },
  levelBadge: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
  },
  levelBadgeLabel: {
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.semibold,
    letterSpacing: 0.2,
    ...tabularNums,
  },
  heroRegion: {
    fontSize: fontSizes.footnote,
    fontWeight: fontWeights.medium,
  },
  heroRecency: {
    marginTop: spacing.md,
    fontSize: fontSizes.footnote,
    lineHeight: lineHeights.tight,
    fontWeight: fontWeights.regular,
  },
  tileRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  tile: {
    flex: 1,
  },
  flagStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginBottom: spacing.sm,
  },
  flagChip: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xxs,
    borderRadius: radius.xs,
  },
  flagChipText: {
    fontSize: fontSizes.caption2,
    fontWeight: fontWeights.semibold,
  },
  flagOverflow: {
    fontSize: fontSizes.caption2,
    fontWeight: fontWeights.semibold,
  },
  strengthValue: {
    marginTop: spacing.md,
    fontSize: fontSizes.title,
    fontWeight: fontWeights.bold,
    fontFamily: fontFamily.mono,
    letterSpacing: -0.4,
    ...tabularNums,
  },
  strengthCaption: {
    marginTop: spacing.xxs,
    fontSize: fontSizes.footnote,
    fontWeight: fontWeights.regular,
  },
  strengthLift: {
    marginTop: spacing.md,
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.semibold,
  },
  strengthBar: {
    marginTop: spacing.sm,
  },
  developmentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  developmentValue: {
    fontSize: fontSizes.title3,
    fontWeight: fontWeights.semibold,
    fontFamily: fontFamily.mono,
    ...tabularNums,
  },
  developmentStatus: {
    marginTop: spacing.xxs,
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.medium,
  },
  sizeCaption: {
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.medium,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  sizeValue: {
    marginTop: spacing.xs,
    fontSize: fontSizes.title2,
    fontWeight: fontWeights.semibold,
    fontFamily: fontFamily.mono,
    ...tabularNums,
  },
  sizeDeltaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xxs,
    marginTop: spacing.xs,
  },
  sizeDelta: {
    fontSize: fontSizes.footnote,
    fontWeight: fontWeights.semibold,
    ...tabularNums,
  },
  sizeDeltaNote: {
    marginLeft: spacing.xs,
    fontSize: fontSizes.footnote,
    fontWeight: fontWeights.regular,
  },
  sizePaired: {
    marginTop: spacing.md,
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.medium,
    ...tabularNums,
  },
  sizeAddButton: {
    marginTop: spacing.md,
    alignSelf: 'flex-start',
  },
  cardNote: {
    marginTop: spacing.md,
    fontSize: fontSizes.footnote,
    lineHeight: lineHeights.tight,
    fontWeight: fontWeights.regular,
  },
  cardNoteTight: {
    marginTop: spacing.xs,
  },
  chartWrap: {
    marginTop: spacing.sm,
  },
  chartSummary: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.md,
  },
  sessionList: {
    gap: spacing.md,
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
    ...tabularNums,
  },
  sessionMeta: {
    marginTop: spacing.sm,
    fontSize: fontSizes.footnote,
    fontWeight: fontWeights.regular,
  },
  sessionVolume: {
    marginTop: spacing.sm,
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.semibold,
    fontFamily: fontFamily.mono,
    ...tabularNums,
  },
  moreNote: {
    marginTop: spacing.md,
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.medium,
  },
  mutedNote: {
    fontSize: fontSizes.footnote,
    lineHeight: lineHeights.tight,
    fontWeight: fontWeights.regular,
  },
  stickyBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: spacing.md,
  },
  sheetText: {
    fontSize: fontSizes.subhead,
    lineHeight: lineHeights.normal,
    fontWeight: fontWeights.regular,
  },
  flagContextNote: {
    marginTop: spacing.xs,
    fontSize: fontSizes.caption,
    lineHeight: lineHeights.tight,
    fontWeight: fontWeights.regular,
  },
  sheetActions: {
    marginTop: spacing.xl,
    gap: spacing.md,
  },
});
