/**
 * Statistics tab.
 *
 * Every aggregate on this screen comes from `useStats()`, which derives its
 * numbers through `src/domain/calc.ts` — the same functions the history screen
 * and the workout summary use — so the figures can never drift between screens.
 * The one series built locally is the eight-week training-frequency chart: it
 * buckets the session list by ISO week (Monday start) with `src/lib/dates.ts`,
 * a grouping `calc.ts` does not expose.
 *
 * Weights are stored in kilograms everywhere (`ExerciseSet.weightKg`,
 * `BodyWeightEntry.weightKg`) and are converted only for display, here at the
 * screen boundary.
 */

import { router } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { BarChart, LineChart } from '@/components/charts';
import type { BarChartDatum, LineChartPoint } from '@/components/charts';
import { ArrowDownIcon, ArrowUpIcon } from '@/components/icons';
import {
  Card,
  Divider,
  FadeIn,
  ListRow,
  Screen,
  SectionHeader,
  SegmentedControl,
  StatTile,
} from '@/components/ui';
import { averageSessionsPerWeek } from '@/domain/calc';
import type { BalanceFlagKey, MuscleBalanceRow } from '@/domain/muscleBalance';
import {
  MUSCLE_GROUPS,
  PR_TYPES,
  type MuscleGroup,
  type PersonalRecord,
  type PRType,
  type WorkoutSession,
} from '@/domain/types';
import {
  useBodyWeight,
  useHistory,
  useMuscleBalance,
  useSettings,
  useStats,
} from '@/features';
import {
  addDays,
  formatShortDate,
  parseISODate,
  startOfWeek,
  toISODate,
} from '@/lib/dates';
import {
  displayWeightFromKg,
  formatWeightWithUnit,
  type WeightUnit,
} from '@/lib/units';
import {
  fontFamily,
  fontSizes,
  fontWeights,
  layout,
  lineHeights,
  radius,
  spacing,
  tabularNums,
  useTheme,
} from '@/theme';

/** Aggregation window in days; the header subtitle repeats it verbatim. */
type StatsRangeKey = '30d' | '90d' | '365d' | 'all';

const STATS_RANGES: { key: StatsRangeKey; label: string; subtitle: string; days: number }[] = [
  { key: '30d', label: '30D', subtitle: 'Last 30 days', days: 30 },
  { key: '90d', label: '90D', subtitle: 'Last 90 days', days: 90 },
  { key: '365d', label: '1Y', subtitle: 'Last 12 months', days: 365 },
  { key: 'all', label: 'All', subtitle: 'All time', days: 0 },
];

const RANGE_OPTIONS = STATS_RANGES.map((r) => ({ label: r.label, value: r.key }));
/** Weeks covered by the local training-frequency chart. */
const FREQUENCY_WEEKS = 8;
/** How many personal records the list shows at most. */
const PR_LIMIT = 10;
/** How many muscles the balance card lists before it stops being a summary. */
const BALANCE_SUMMARY_ROWS = 3;
/** Totals above this many kilograms switch to tonnes. */
const TONNE_THRESHOLD_KG = 10000;
/** Delay between staggered section entrances. */
const STAGGER_MS = 60;

/** A pre-formatted number plus the unit that follows it. */
interface FormattedAmount {
  value: string;
  unit: string;
}

/** One weekly bucket of the local training-frequency chart. */
interface WeeklyCount {
  label: string;
  count: number;
}

/** Display label of a muscle group, sourced from the domain's ordered list. */
function muscleGroupLabel(group: MuscleGroup): string {
  const match = MUSCLE_GROUPS.find((entry) => entry.value === group);
  return match ? match.label : group;
}

/** Display label of a PR metric type, sourced from the domain's ordered list. */
function prTypeLabel(type: PRType): string {
  const match = PR_TYPES.find((entry) => entry.value === type);
  return match ? match.label : type;
}

/**
 * Formats a lifetime volume total.
 *
 * Above 10 000 kg the number stops being readable as a weight, so it is shown
 * in metric tonnes (1 t = 1000 kg) regardless of the user's display unit. The
 * threshold is deliberately expressed in the *stored* unit (kilograms) so the
 * switch point does not move when the user toggles kg/lbs.
 */
function formatTotalVolume(totalKg: number, unit: WeightUnit): FormattedAmount {
  if (totalKg > TONNE_THRESHOLD_KG) {
    return { value: (totalKg / 1000).toFixed(1), unit: 't' };
  }
  return {
    value: String(Math.round(displayWeightFromKg(totalKg, unit, 0))),
    unit,
  };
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

/** Compact value label for a bar: `1240` becomes `1.2k`. */
function compactNumber(value: number): string {
  if (!Number.isFinite(value)) return '0';
  if (Math.abs(value) >= 1000) return `${(value / 1000).toFixed(1)}k`;
  return String(Math.round(value));
}

/** Whole-number label for a bar of session counts. */
function wholeNumber(value: number): string {
  return Number.isFinite(value) ? String(Math.round(value)) : '0';
}

/**
 * The words the balance card uses for a flag the user is meant to act on.
 *
 * Only the four `action`-severity flags are named: `watch` and `info` are
 * deliberately kept off the summary card (they belong on the balance screen,
 * where there is room to explain them), so an unknown key yields `undefined`
 * rather than a guess.
 */
function actionFlagLabel(key: BalanceFlagKey): string | undefined {
  switch (key) {
    case 'under-trained':
      return 'Under-trained';
    case 'weak-and-low-volume':
      return 'Weak for its volume';
    case 'side-imbalance':
      return 'Side imbalance';
    case 'regressing':
      return 'Regressing';
    default:
      return undefined;
  }
}

/**
 * One balance line: the muscle, why it is flagged and its volume.
 *
 * This is deliberately a plain string pair rather than a `BalanceRow`: the full
 * row carries a tier badge, a status dot and flag chips, which is three signals
 * too many for a summary card. `line` is what is drawn, `spoken` is the same
 * sentence with "sets/week" expanded so a screen reader does not say "slash".
 */
function balanceSummary(row: MuscleBalanceRow): { line: string; spoken: string } {
  const flag = row.flags.find((candidate) => candidate.severity === 'action');
  const flagWord = flag === undefined ? undefined : actionFlagLabel(flag.key);
  const verdict = flagWord ?? 'needs attention';
  const detail = flag?.detail;
  const sets = row.volume.avgWeeklySets.toFixed(1);
  return {
    line: `${row.name} — ${verdict}${detail === undefined ? '' : ` ${detail}`}, ${sets} sets/week`,
    spoken: `${row.name}, ${verdict}${detail === undefined ? '' : `, ${detail}`}, ${sets} sets per week`,
  };
}

/**
 * Counts sessions per ISO week (Monday start) for the last `weeks` weeks,
 * oldest first. The final bucket is always the week containing `now`, which is
 * the same convention `weeklyVolumeSeries` uses in the domain layer.
 */
function weeklySessionCounts(
  sessions: WorkoutSession[],
  weeks: number,
  now: Date,
): WeeklyCount[] {
  const currentWeekStart = startOfWeek(now, 1);
  const buckets: WeeklyCount[] = [];

  for (let index = weeks - 1; index >= 0; index -= 1) {
    const weekStart = addDays(currentWeekStart, -7 * index);
    const weekStartIso = toISODate(weekStart);
    const weekEndIso = toISODate(addDays(weekStart, 7));
    const count = sessions.filter((session) => {
      const dayKey = toISODate(parseISODate(session.date));
      return dayKey >= weekStartIso && dayKey < weekEndIso;
    }).length;
    buckets.push({ label: formatShortDate(weekStart), count });
  }

  return buckets;
}

/**
 * Training statistics: lifetime totals, volume split, trend, frequency,
 * records and body weight.
 *
 * Pull-to-refresh re-reads the two write-backed read models (history and body
 * weight); `useStats` re-derives itself whenever a write bumps the shared data
 * version, so it needs no reload of its own.
 */
export default function StatsScreen() {
  const theme = useTheme();
  const { colors } = theme;
  const { settings } = useSettings();
  const unit = settings.weightUnit;

  const [rangeKey, setRangeKey] = useState<StatsRangeKey>('90d');
  const activeRange = STATS_RANGES.find((r) => r.key === rangeKey) ?? STATS_RANGES[1];
  const activeDays = activeRange.days;
  const weightRangeDays: 30 | 90 | 0 = activeDays === 30 ? 30 : activeDays === 90 ? 90 : 0;

  const {
    volumeByMuscle,
    weeklyVolume,
    streakWeeks,
    totalSessions,
    totalVolume,
    topPRs,
    exerciseNameById,
    loading: statsLoading,
  } = useStats(activeDays);
  const {
    sessions,
    loading: historyLoading,
    reload: reloadHistory,
  } = useHistory();
  const {
    latest: latestWeight,
    trendKg,
    series: weightSeries,
    loading: weightLoading,
    reload: reloadWeight,
  } = useBodyWeight(weightRangeDays);
  // The report is cached by data version and by the settings that change its
  // output, so reading it here costs no extra storage round trip on a screen
  // that already reads three other models.
  const { report: balanceReport, loading: balanceLoading } = useMuscleBalance();

  // The clock is read once per render so every week bucket on the screen
  // describes the same moment.
  const now = useMemo(() => new Date(), []);

  const [selectedWeekIndex, setSelectedWeekIndex] = useState<number | null>(null);

  // ---- KPI row ------------------------------------------------------------
  const volumeTotal = formatTotalVolume(totalVolume, unit);
  const perWeek = averageSessionsPerWeek(sessions, activeDays, now).toFixed(1);

  // ---- Volume by muscle group --------------------------------------------
  const muscleData = useMemo<BarChartDatum[]>(
    () =>
      volumeByMuscle.map((entry) => ({
        label: muscleGroupLabel(entry.muscleGroup),
        value: displayWeightFromKg(entry.volume, unit, 0),
      })),
    [volumeByMuscle, unit],
  );

  // ---- Weekly volume trend ------------------------------------------------
  const volumePoints = useMemo<LineChartPoint[]>(
    () =>
      weeklyVolume.map((point, index) => ({
        x: index,
        y: displayWeightFromKg(point.value, unit, 0),
        label: point.label,
      })),
    [weeklyVolume, unit],
  );

  // An out-of-window index can survive for one render after a unit switch, so
  // the touched index is validated against the current series before use.
  const activeWeekIndex =
    selectedWeekIndex !== null &&
    selectedWeekIndex >= 0 &&
    selectedWeekIndex < volumePoints.length
      ? selectedWeekIndex
      : null;
  const touchedPoint =
    activeWeekIndex === null ? undefined : volumePoints[activeWeekIndex];
  const latestPoint = volumePoints[volumePoints.length - 1];
  // The caption follows the touched point and otherwise reports the latest one.
  const captionSource = touchedPoint ?? latestPoint;
  const caption = captionSource
    ? `${captionSource.label} · ${Math.round(captionSource.y).toLocaleString('en-US')} ${unit}`
    : undefined;

  // ---- Training frequency -------------------------------------------------
  const weeklyCounts = useMemo(
    () => weeklySessionCounts(sessions, FREQUENCY_WEEKS, now),
    [sessions, now],
  );
  const frequencyData = useMemo<BarChartDatum[]>(
    () => weeklyCounts.map((bucket) => ({ label: bucket.label, value: bucket.count })),
    [weeklyCounts],
  );
  const averagePerWeek = useMemo(() => {
    if (weeklyCounts.length === 0) return 0;
    const total = weeklyCounts.reduce((sum, bucket) => sum + bucket.count, 0);
    return total / weeklyCounts.length;
  }, [weeklyCounts]);

  // ---- Body weight --------------------------------------------------------
  // The chart shows the user's unit; storage stays in kilograms.
  const weightPoints = useMemo<LineChartPoint[]>(
    () =>
      weightSeries.map((point) => ({
        x: point.x,
        y: displayWeightFromKg(point.y, unit, 1),
        label: point.label,
      })),
    [weightSeries, unit],
  );

  const trendDisplay =
    trendKg === undefined ? undefined : displayWeightFromKg(Math.abs(trendKg), unit, 1);
  const trendUp = trendKg === undefined || trendKg === 0 ? undefined : trendKg > 0;

  const records = useMemo(() => topPRs.slice(0, PR_LIMIT), [topPRs]);

  // ---- Muscle balance -----------------------------------------------------
  // The muscles that carry an `action` flag — the ones the user is supposed to
  // do something about — in the report's own order, capped for the card.
  const balanceRows = useMemo(() => {
    const attention: MuscleBalanceRow[] = [];
    balanceReport.rows.forEach((row) => {
      if (attention.length >= BALANCE_SUMMARY_ROWS) return;
      if (row.flags.some((flag) => flag.severity === 'action')) attention.push(row);
    });
    return attention;
  }, [balanceReport]);

  // ---- Handlers -----------------------------------------------------------
  const handleRefresh = useCallback(() => {
    void Promise.all([reloadHistory(), reloadWeight()]);
  }, [reloadHistory, reloadWeight]);

  const openExercise = useCallback((exerciseId: string) => {
    router.push({ pathname: '/exercise/[id]', params: { id: exerciseId } });
  }, []);

  const openMuscleBalance = useCallback(() => {
    router.push('/muscle-balance');
  }, []);

  const refreshing = historyLoading || weightLoading;

  return (
    <Screen
      edges={['top', 'bottom']}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={handleRefresh}
          tintColor={colors.accent}
        />
      }
    >
      {/* 1. Header --------------------------------------------------------- */}
      <FadeIn>
        <View style={styles.header}>
          <Text
            accessibilityRole="header"
            numberOfLines={1}
            style={[styles.headerTitle, { color: colors.text }]}
          >
            Statistics
          </Text>
          <Text style={[styles.headerSubtitle, { color: colors.textSecondary }]}>
            {activeRange.subtitle}
          </Text>
          <View style={styles.rangePicker}>
            <SegmentedControl
              options={RANGE_OPTIONS}
              value={rangeKey}
              onChange={(val) => setRangeKey(val as StatsRangeKey)}
            />
          </View>
        </View>
      </FadeIn>

      {/* 2. KPI grid ------------------------------------------------------- */}
      <FadeIn delay={STAGGER_MS}>
        <View style={styles.kpiGrid}>
          <StatTile
            label="Total sessions"
            style={styles.kpiTile}
            value={String(totalSessions)}
          />
          <StatTile
            label="Total volume"
            style={styles.kpiTile}
            unit={volumeTotal.unit}
            value={volumeTotal.value}
          />
          <StatTile
            label="Current streak"
            style={styles.kpiTile}
            unit="weeks"
            value={String(streakWeeks)}
          />
          <StatTile
            label={`Sessions / wk (${activeRange.label})`}
            style={styles.kpiTile}
            unit="/ week"
            value={perWeek}
          />
        </View>
      </FadeIn>

      {/* 3. Volume by muscle group ----------------------------------------- */}
      <FadeIn delay={STAGGER_MS * 2}>
        <View style={styles.section}>
          <Card>
            <SectionHeader title="Volume by muscle group" />
            {muscleData.length > 0 ? (
              <BarChart
                accessibilityLabel={`Volume by muscle group in ${unit}, heaviest ${
                  muscleData[0]?.value ?? 0
                } ${unit}`}
                data={muscleData}
                valueFormatter={compactNumber}
              />
            ) : (
              <Text style={[styles.mutedNote, { color: colors.textMuted }]}>
                {statsLoading
                  ? 'Loading your training data…'
                  : 'Log a workout to see your split.'}
              </Text>
            )}
          </Card>
        </View>
      </FadeIn>

      {/* Muscle balance --------------------------------------------------- */}
      {/* Inserted after "Volume by muscle group": the split chart answers "how
          much per muscle" and this card answers "which one is behind", which is
          the question the reader has next. The sections below keep their own
          delays — renumbering them would be a larger diff than the card. */}
      <FadeIn delay={STAGGER_MS * 3}>
        <View style={styles.section}>
          <Card>
            <SectionHeader
              title="Muscle balance"
              action={{ label: 'View', onPress: openMuscleBalance }}
            />
            {balanceLoading ? (
              <Text style={[styles.mutedNote, { color: colors.textMuted }]}>
                Reading your history…
              </Text>
            ) : balanceRows.length > 0 ? (
              <View style={styles.balanceList}>
                {balanceRows.map((row, rowIndex) => {
                  const summary = balanceSummary(row);
                  const actionFlag =
                    row.flags.find((flag) => flag.severity === 'action') ?? row.flags[0];
                  const isDanger = actionFlag?.severity === 'action';
                  return (
                    <Pressable
                      key={row.slug}
                      accessibilityRole="button"
                      accessibilityLabel={summary.spoken}
                      onPress={openMuscleBalance}
                      style={({ pressed }) => [
                        styles.balanceItemRow,
                        rowIndex > 0 && {
                          borderTopWidth: StyleSheet.hairlineWidth,
                          borderTopColor: colors.border,
                        },
                        pressed && styles.pressed,
                      ]}
                    >
                      <View style={styles.balanceLeft}>
                        <View
                          style={[
                            styles.balanceDot,
                            { backgroundColor: isDanger ? colors.danger : colors.warning },
                          ]}
                        />
                        <View style={styles.balanceTextCol}>
                          <Text
                            numberOfLines={1}
                            style={[styles.balanceMuscle, { color: colors.text }]}
                          >
                            {row.name}
                          </Text>
                          <Text
                            numberOfLines={1}
                            style={[styles.balanceSets, { color: colors.textMuted }]}
                          >
                            {row.volume.avgWeeklySets.toFixed(1)} sets/wk
                          </Text>
                        </View>
                      </View>
                      {actionFlag ? (
                        <View
                          style={[
                            styles.balancePill,
                            {
                              backgroundColor: isDanger
                                ? colors.dangerMuted
                                : colors.warningMuted,
                            },
                          ]}
                        >
                          <Text
                            numberOfLines={1}
                            style={[
                              styles.balancePillText,
                              { color: isDanger ? colors.danger : colors.warning },
                            ]}
                          >
                            {actionFlagLabel(actionFlag.key) ?? 'Needs attention'}
                          </Text>
                        </View>
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
            ) : (
              <Text style={[styles.mutedNote, { color: colors.textMuted }]}>
                Nothing needs attention right now.
              </Text>
            )}
          </Card>
        </View>
      </FadeIn>

      {/* 4. Weekly volume trend -------------------------------------------- */}
      <FadeIn delay={STAGGER_MS * 3}>
        <View style={styles.section}>
          <Card>
            <SectionHeader title="Weekly volume" />
            <LineChart
              accessibilityLabel={`Weekly training volume in ${unit}, last 12 weeks`}
              data={volumePoints}
              selectedIndex={activeWeekIndex ?? undefined}
              showArea
              showDots={false}
              yFormatter={compactNumber}
              onPointPress={setSelectedWeekIndex}
            />
            {caption ? (
              <Text style={[styles.chartCaption, { color: colors.textMuted }]}>
                {caption}
              </Text>
            ) : null}
          </Card>
        </View>
      </FadeIn>

      {/* 5. Training frequency --------------------------------------------- */}
      <FadeIn delay={STAGGER_MS * 4}>
        <View style={styles.section}>
          <Card>
            <SectionHeader
              title="Training frequency"
              subtitle={`Last ${FREQUENCY_WEEKS} weeks · fixed window`}
            />
            <View style={styles.frequencyRow}>
              <Text
                accessible
                accessibilityLabel={`${averagePerWeek.toFixed(1)} sessions per week`}
                style={[styles.frequencyValue, { color: colors.text }]}
              >
                {averagePerWeek.toFixed(1)}
              </Text>
              <Text style={[styles.frequencyUnit, { color: colors.textSecondary }]}>
                / week
              </Text>
            </View>
            <BarChart
              accessibilityLabel={`Sessions per week, last ${FREQUENCY_WEEKS} weeks`}
              data={frequencyData}
              height={120}
              valueFormatter={wholeNumber}
            />
          </Card>
        </View>
      </FadeIn>

      {/* 6. Top personal records ------------------------------------------- */}
      <FadeIn delay={STAGGER_MS * 5}>
        <View style={styles.section}>
          <SectionHeader title="Top records" />
          {records.length > 0 ? (
            <Card padded={false}>
              {records.map((record, index) => (
                <View key={record.id}>
                  {index > 0 ? <Divider inset={spacing.lg} /> : null}
                  <ListRow
                    showChevron
                    subtitle={prTypeLabel(record.type)}
                    title={exerciseNameById.get(record.exerciseId) ?? 'Exercise'}
                    value={formatPrValue(record, unit)}
                    onPress={() => {
                      openExercise(record.exerciseId);
                    }}
                  />
                </View>
              ))}
            </Card>
          ) : (
            <Card>
              <Text style={[styles.mutedNote, { color: colors.textMuted }]}>
                {statsLoading ? 'Loading your records…' : 'No records yet.'}
              </Text>
            </Card>
          )}
        </View>
      </FadeIn>

      {/* 7. Body weight ----------------------------------------------------- */}
      <FadeIn delay={STAGGER_MS * 6}>
        <View style={styles.section}>
          <Card>
            <SectionHeader title="Body weight" />
            <View style={styles.weightRow}>
              <Text
                style={[styles.weightValue, { color: colors.text }]}
                numberOfLines={1}
              >
                {latestWeight
                  ? formatWeightWithUnit(latestWeight.weightKg, unit, 1)
                  : '—'}
              </Text>
              {trendDisplay === undefined || trendUp === undefined ? null : (
                <View
                  accessible
                  accessibilityLabel={`Trend ${
                    trendUp ? 'up' : 'down'
                  } ${formatWeightWithUnit(
                    Math.abs(trendKg ?? 0),
                    unit,
                    1,
                  )} over the last ${weightRangeDays} days`}
                  style={[
                    styles.trendChip,
                    { backgroundColor: colors.surfaceElevated },
                  ]}
                >
                  {trendUp ? (
                    <ArrowUpIcon size={14} color={colors.textSecondary} />
                  ) : (
                    <ArrowDownIcon size={14} color={colors.textSecondary} />
                  )}
                  <Text
                    style={[
                      styles.trendLabel,
                      { color: colors.textSecondary },
                    ]}
                  >
                    {`${trendUp ? '+' : '-'}${trendDisplay.toFixed(1)} ${unit}`}
                  </Text>
                </View>
              )}
            </View>

            {weightPoints.length > 1 ? (
              <View style={styles.chartWrap}>
                <LineChart
                  accessibilityLabel={`Body weight in ${unit}, ${
                    weightPoints.length
                  } entries over the last ${weightRangeDays} days`}
                  data={weightPoints}
                  height={140}
                  showArea
                  showDots={false}
                  yFormatter={(value) => String(Math.round(value))}
                />
              </View>
            ) : (
              <Text style={[styles.mutedNote, { color: colors.textMuted }]}>
                Log two measurements to see a trend.
              </Text>
            )}
          </Card>
        </View>
      </FadeIn>

      <View style={styles.bottomSpacer} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    marginBottom: layout.sectionGap,
  },
  headerTitle: {
    fontSize: fontSizes.largeTitle,
    lineHeight: 40,
    fontWeight: fontWeights.bold,
    letterSpacing: -0.8,
  },
  headerSubtitle: {
    marginTop: spacing.xs,
    fontSize: fontSizes.footnote,
    fontWeight: fontWeights.regular,
  },
  rangePicker: {
    marginTop: spacing.md,
  },
  balanceList: {
    marginTop: spacing.xs,
  },
  balanceItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
  },
  balanceLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flex: 1,
    minWidth: 0,
  },
  balanceDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  balanceTextCol: {
    flex: 1,
    minWidth: 0,
  },
  balanceMuscle: {
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.semibold,
  },
  balanceSets: {
    fontSize: fontSizes.caption,
    fontFamily: fontFamily.mono,
    ...tabularNums,
    marginTop: 1,
  },
  balancePill: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.xs,
  },
  balancePillText: {
    fontSize: fontSizes.caption2,
    fontWeight: fontWeights.semibold,
  },
  pressed: {
    opacity: 0.7,
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
    marginBottom: layout.sectionGap,
  },
  // `StatTile` ships with `flex: 1`; the explicit basis is what produces the
  // 2x2 grid rather than one row of four.
  kpiTile: {
    flexGrow: 1,
    flexShrink: 0,
    flexBasis: '47%',
  },
  section: {
    marginBottom: layout.sectionGap,
  },
  chartWrap: {
    marginTop: spacing.lg,
  },
  chartCaption: {
    marginTop: spacing.sm,
    fontSize: fontSizes.footnote,
    fontWeight: fontWeights.medium,
    ...tabularNums,
  },
  frequencyRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginTop: spacing.md,
    marginBottom: spacing.md,
  },
  frequencyValue: {
    fontSize: fontSizes.title,
    lineHeight: 34,
    fontWeight: fontWeights.bold,
    fontFamily: fontFamily.mono,
    ...tabularNums,
  },
  frequencyUnit: {
    marginLeft: spacing.xs,
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.medium,
  },
  weightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.sm,
  },
  weightValue: {
    flexShrink: 1,
    fontSize: fontSizes.title2,
    fontWeight: fontWeights.bold,
    fontFamily: fontFamily.mono,
    ...tabularNums,
  },
  trendChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginLeft: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
  },
  trendLabel: {
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.semibold,
    ...tabularNums,
  },
  mutedNote: {
    fontSize: fontSizes.footnote,
    lineHeight: lineHeights.normal,
    fontWeight: fontWeights.regular,
  },
  balanceLine: {
    marginTop: spacing.sm,
    fontSize: fontSizes.footnote,
    lineHeight: lineHeights.normal,
    fontWeight: fontWeights.regular,
    ...tabularNums,
  },
  bottomSpacer: {
    height: spacing.xxxl,
  },
});
