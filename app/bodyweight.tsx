/**
 * Body weight screen.
 *
 * Logs one measurement per calendar day and charts the trend over a selected
 * window. Storage is kilograms everywhere (see `src/lib/units.ts`); this screen
 * is the boundary where the user's unit is shown and typed, so every value is
 * converted on the way in and out — never stored in pounds.
 *
 * Scope note: there is no date picker. Only the last 30 days are offered as
 * chips, which covers the realistic case of logging a morning weigh-in that was
 * missed. Backfilling older weights deliberately requires no extra UI.
 */

import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { LineChart } from '@/components/charts';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  BackIcon,
  ScaleIcon,
  TrashIcon,
} from '@/components/icons';
import {
  Button,
  Card,
  Chip,
  Divider,
  ListRow,
  Screen,
  SectionHeader,
  SegmentedControl,
  Sheet,
  StatTile,
  Stepper,
} from '@/components/ui';
import type { BodyWeightEntry } from '@/domain/types';
import { useBodyWeight, useSettings } from '@/features';
import {
  addDays,
  formatRelativeDay,
  formatShortDate,
  parseISODate,
  todayISO,
  toISODate,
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

/** Range choices, in display order. `'0'` means "all time". */
const RANGE_OPTIONS = [
  { label: '7 days', value: '7' },
  { label: '30 days', value: '30' },
  { label: '90 days', value: '90' },
  { label: 'All', value: '0' },
] as const;

/** Bounds of the stepper, in the user's display unit. */
const MIN_DISPLAY_WEIGHT = 30;
const MAX_DISPLAY_WEIGHT = 300;

/** Stepper precision: 0.5 in display units, shown to one decimal. */
const WEIGHT_STEP = 0.5;
const WEIGHT_DECIMALS = 1;

/** How many missing days are offered as backfill chips. */
const BACKFILL_DAYS = 3;

/** How far back the missing-day scan looks before giving up. */
const BACKFILL_SCAN_DAYS = 30;

/** How long the inline "Saved" confirmation stays visible. */
const SAVED_VISIBLE_MS = 2000;

/** Dots are only useful while the points are far apart. */
const DOT_LIMIT = 30;

/** Chart height in points. */
const CHART_HEIGHT = 200;

/** Fallback starting weight when no measurement exists yet. */
const DEFAULT_DISPLAY_WEIGHT: Record<WeightUnit, number> = { kg: 75, lbs: 165 };

/** Maps a segmented-control value back to the hook's range type. */
function toRange(value: string): 7 | 30 | 90 | 0 {
  if (value === '30') return 30;
  if (value === '90') return 90;
  if (value === '0') return 0;
  return 7;
}

/** Chart y-axis caption: whole units keep the strip readable. */
function formatAxisValue(value: number): string {
  return String(Math.round(value));
}

/**
 * Body weight tracking: one entry card, a trend chart and the entry history.
 *
 * The stepper's value is local *display* state that falls back to the latest
 * stored entry, so a fresh measurement is prefilled without an effect copying
 * data into state.
 */
export default function BodyWeightScreen() {
  const theme = useTheme();
  const { colors } = theme;
  const { settings } = useSettings();
  const unit = settings.weightUnit;

  // ---- Range -------------------------------------------------------------
  const [rangeValue, setRangeValue] = useState<string>('30');
  const range = toRange(rangeValue);
  const { entries, series, loading, latest, average, trendKg, save, remove, reload } =
    useBodyWeight(range);

  // ---- Draft -------------------------------------------------------------
  const [typedWeight, setTypedWeight] = useState<number | null>(null);
  const [selectedDateISO, setSelectedDateISO] = useState<string>(todayISO());
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [deleteConfirming, setDeleteConfirming] = useState(false);

  const today = todayISO();
  // The chip row offers "Yesterday" explicitly; the remaining missing days come
  // from `backfillDays`. Both are plain `yyyy-mm-dd` keys.
  const yesterday = useMemo(() => toISODate(addDays(parseISODate(today), -1)), [today]);

  const defaultDisplayWeight = latest
    ? displayWeightFromKg(latest.weightKg, unit, WEIGHT_DECIMALS)
    : DEFAULT_DISPLAY_WEIGHT[unit];
  const displayWeight = typedWeight ?? defaultDisplayWeight;

  // Days without an entry, scanned backwards from the day before yesterday.
  //
  // The scan is bounded by the loaded window, not just by `BACKFILL_SCAN_DAYS`:
  // `entries` only holds the selected range, so a day outside it cannot be
  // checked for an existing measurement. Offering a day we cannot verify would
  // be dishonest — and saving it would silently overwrite that measurement.
  const backfillDays = useMemo(() => {
    const logged = new Set(entries.map((entry) => entry.date));
    const reach = range === 0 ? BACKFILL_SCAN_DAYS : Math.min(BACKFILL_SCAN_DAYS, range - 1);
    const missing: string[] = [];
    for (let offset = 2; offset <= reach; offset += 1) {
      const iso = toISODate(addDays(parseISODate(today), -offset));
      if (!logged.has(iso)) missing.push(iso);
      if (missing.length >= BACKFILL_DAYS) break;
    }
    return missing;
  }, [entries, range, today]);

  // Clear the inline confirmation. The timer lives in an effect so a second
  // save restarts it rather than racing the previous timeout.
  useEffect(() => {
    if (savedAt === null) return;
    const timer = setTimeout(() => {
      setSavedAt(null);
    }, SAVED_VISIBLE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [savedAt]);

  // ---- Derived -----------------------------------------------------------
  // Body weight is stored in kg; the chart, tiles and list all show the unit.
  const points = useMemo(
    () =>
      series.map((point) => ({
        x: point.x,
        y: displayWeightFromKg(point.y, unit, WEIGHT_DECIMALS),
        label: point.label,
      })),
    [series, unit],
  );

  const newestFirst = useMemo(() => [...entries].reverse(), [entries]);
  // An out-of-window index can survive a range change for one render, so the
  // touched index is validated against the current series before use.
  const activeIndex =
    selectedIndex !== null && selectedIndex >= 0 && selectedIndex < points.length
      ? selectedIndex
      : null;
  const activePoint = activeIndex === null ? undefined : points[activeIndex];

  // The caption follows the touched point and otherwise reports the latest one.
  const captionSource = activePoint ?? points[points.length - 1];
  const caption = captionSource
    ? `${captionSource.label} · ${captionSource.y.toFixed(WEIGHT_DECIMALS)} ${unit}`
    : undefined;

  const trendDisplay =
    trendKg === undefined
      ? undefined
      : displayWeightFromKg(Math.abs(trendKg), unit, WEIGHT_DECIMALS);

  /** `true` when the reading went up, `false` when it went down, else undefined. */
  const trendUp = trendKg === undefined || trendKg === 0 ? undefined : trendKg > 0;
  const trendSign =
    trendKg !== undefined && trendKg > 0 ? '+' : trendKg !== undefined && trendKg < 0 ? '-' : '';
  const trendDelta =
    trendUp === undefined
      ? trendKg === undefined
        ? undefined
        : 'Stable'
      : trendUp
        ? 'Gaining'
        : 'Losing';

  const rangeLabel = range === 0 ? 'All time' : `Last ${range} days`;

  // ---- Handlers ----------------------------------------------------------
  const handleBack = useCallback(() => {
    router.back();
  }, []);

  const handleRangeChange = useCallback((next: string) => {
    setRangeValue(next);
    // The old index refers to the previous window, so it is dropped.
    setSelectedIndex(null);
  }, []);

  const handleSave = useCallback(async () => {
    if (saving) return;
    setSaving(true);
    try {
      // The stepper works in display units; storage is always kilograms.
      await save(selectedDateISO, toKgFromDisplay(displayWeight, unit));
      setTypedWeight(null);
      setSavedAt(Date.now());
      successHaptic();
    } catch (error: unknown) {
      console.warn('[IronLog] Failed to save the body weight entry.', error);
    } finally {
      setSaving(false);
    }
  }, [displayWeight, save, saving, selectedDateISO, unit]);

  const handleAskDelete = useCallback((id: string) => {
    setPendingDelete(id);
    setDeleteConfirming(false);
  }, []);

  const handleCloseDelete = useCallback(() => {
    setPendingDelete(null);
    setDeleteConfirming(false);
  }, []);

  const handleDelete = useCallback(async () => {
    if (pendingDelete === null) return;
    try {
      await remove(pendingDelete);
    } catch (error: unknown) {
      console.warn('[IronLog] Failed to delete the body weight entry.', error);
    }
    setPendingDelete(null);
    setDeleteConfirming(false);
  }, [pendingDelete, remove]);

  const handleRefresh = useCallback(() => {
    void reload();
  }, [reload]);

  const pendingEntry: BodyWeightEntry | undefined = pendingDelete
    ? entries.find((entry) => entry.id === pendingDelete)
    : undefined;

  return (
    <Screen
      scroll
      edges={['top', 'bottom']}
      refreshControl={
        <RefreshControl
          refreshing={loading}
          onRefresh={handleRefresh}
          tintColor={colors.accent}
        />
      }
    >
      {/* Header ---------------------------------------------------------- */}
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
          Body weight
        </Text>
      </View>

      {/* Entry ----------------------------------------------------------- */}
      <Card style={styles.entryCard}>
        <View style={styles.entryHeader}>
          <SectionHeader title="Log weight" style={styles.entryHeaderText} />
          <Text
            accessibilityRole="header"
            style={[styles.entryDate, { color: colors.textMuted }]}
          >
            {formatRelativeDay(selectedDateISO)}
          </Text>
        </View>

        <View style={styles.readoutRow}>
          <Text
            accessible
            accessibilityRole="text"
            accessibilityLabel={`Weight ${formatWeightWithUnit(
              toKgFromDisplay(displayWeight, unit),
              unit,
              WEIGHT_DECIMALS,
            )}`}
            style={[styles.readoutValue, { color: colors.text }]}
          >
            {displayWeight.toFixed(WEIGHT_DECIMALS)}
          </Text>
          <Text style={[styles.readoutUnit, { color: colors.textSecondary }]}>{unit}</Text>
          {savedAt !== null ? (
            <Text style={[styles.savedLabel, { color: colors.success }]}>Saved</Text>
          ) : null}
        </View>

        <Stepper
          value={displayWeight}
          onChange={setTypedWeight}
          step={WEIGHT_STEP}
          decimals={WEIGHT_DECIMALS}
          min={MIN_DISPLAY_WEIGHT}
          max={MAX_DISPLAY_WEIGHT}
          label="weight"
          style={styles.stepper}
        />

        <View style={styles.chipRow}>
          <Chip
            label="Today"
            selected={selectedDateISO === today}
            onPress={() => {
              setSelectedDateISO(today);
            }}
          />
          <Chip
            label="Yesterday"
            selected={selectedDateISO === yesterday}
            onPress={() => {
              setSelectedDateISO(yesterday);
            }}
          />
          {backfillDays.map((iso) => (
            <Chip
              key={iso}
              label={formatShortDate(iso)}
              selected={selectedDateISO === iso}
              onPress={() => {
                setSelectedDateISO(iso);
              }}
            />
          ))}
        </View>

        <Button
          label="Save"
          onPress={() => {
            void handleSave();
          }}
          variant="primary"
          size="lg"
          fullWidth
          loading={saving}
          icon={<ScaleIcon size={18} color={colors.onAccent} />}
          style={styles.saveButton}
        />
      </Card>

      {/* Range ----------------------------------------------------------- */}
      <View style={styles.section}>
        <SegmentedControl
          options={RANGE_OPTIONS.map((option) => ({
            label: option.label,
            value: option.value,
          }))}
          value={rangeValue}
          onChange={handleRangeChange}
        />
      </View>

      {/* Chart ----------------------------------------------------------- */}
      <View style={styles.section}>
        <SectionHeader title="Trend" subtitle={rangeLabel} />
        <Card>
          {points.length > 1 ? (
            <>
              <LineChart
                data={points}
                height={CHART_HEIGHT}
                showArea
                showDots={points.length <= DOT_LIMIT}
                yFormatter={formatAxisValue}
                selectedIndex={activeIndex ?? undefined}
                onPointPress={setSelectedIndex}
                accessibilityLabel={`Body weight ${rangeLabel.toLowerCase()} in ${unit}, ${
                  points.length
                } entries`}
              />
              {caption ? (
                <Text style={[styles.chartCaption, { color: colors.textMuted }]}>
                  {caption}
                </Text>
              ) : null}
            </>
          ) : (
            <Text style={[styles.mutedNote, { color: colors.textMuted }]}>
              Log a second measurement to see a trend.
            </Text>
          )}
        </Card>
      </View>

      {/* Summary --------------------------------------------------------- */}
      <View style={styles.section}>
        <View style={styles.tileRow}>
          <StatTile
            label="Latest"
            value={latest ? displayWeightFromKg(latest.weightKg, unit, WEIGHT_DECIMALS).toFixed(1) : '—'}
            unit={latest ? unit : undefined}
          />
          <StatTile
            label="Average"
            value={
              average === undefined
                ? '—'
                : displayWeightFromKg(average, unit, WEIGHT_DECIMALS).toFixed(1)
            }
            unit={average === undefined ? undefined : unit}
          />
          <StatTile
            label="Trend"
            value={
              trendDisplay === undefined
                ? '—'
                : // The sign is written out so the direction survives even for
                  // a flat reading, where the arrow is omitted.
                  `${trendSign}${trendDisplay.toFixed(1)}`
            }
            unit={trendDisplay === undefined ? undefined : unit}
            delta={trendDelta}
            deltaPositive={trendUp}
            icon={
              trendUp === undefined ? undefined : trendUp ? (
                <ArrowUpIcon size={14} color={colors.success} />
              ) : (
                <ArrowDownIcon size={14} color={colors.danger} />
              )
            }
          />
        </View>
      </View>

      {/* History --------------------------------------------------------- */}
      <View style={styles.section}>
        <SectionHeader title="All entries" subtitle={rangeLabel} />
        {newestFirst.length > 0 ? (
          <Card padded={false}>
            {newestFirst.map((entry, index) => (
              <View key={entry.id}>
                {index > 0 ? <Divider inset={spacing.lg} /> : null}
                <ListRow
                  title={formatRelativeDay(entry.date)}
                  {...(entry.note === undefined || entry.note.trim() === ''
                    ? {}
                    : { subtitle: entry.note })}
                  // `ListRow` renders `right` *instead of* `value`, so the
                  // measurement and the remove button share one trailing slot.
                  right={
                    <View style={styles.rowTrailing}>
                      <Text style={[styles.rowValue, { color: colors.textSecondary }]}>
                        {formatWeightWithUnit(entry.weightKg, unit, WEIGHT_DECIMALS)}
                      </Text>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Remove entry from ${formatShortDate(
                          entry.date,
                        )}`}
                        onPress={() => {
                          handleAskDelete(entry.id);
                        }}
                        hitSlop={spacing.md}
                        style={({ pressed }) => [
                          styles.rowDelete,
                          pressed && styles.pressed,
                        ]}
                      >
                        <TrashIcon size={18} color={colors.textMuted} />
                      </Pressable>
                    </View>
                  }
                />
              </View>
            ))}
          </Card>
        ) : (
          <Card>
            <Text style={[styles.mutedNote, { color: colors.textMuted }]}>
              No measurements in this range yet.
            </Text>
          </Card>
        )}
      </View>

      <View style={styles.bottomSpacer} />

      {/* Delete confirmation -------------------------------------------- */}
      <Sheet
        visible={pendingDelete !== null}
        onClose={handleCloseDelete}
        title={deleteConfirming ? 'Confirm removal' : 'Remove entry'}
      >
        <Text style={[styles.sheetText, { color: colors.textSecondary }]}>
          {pendingEntry
            ? `${formatShortDate(pendingEntry.date)} · ${formatWeightWithUnit(
                pendingEntry.weightKg,
                unit,
                WEIGHT_DECIMALS,
              )}`
            : 'This measurement'}
        </Text>
        <View style={styles.sheetActions}>
          {deleteConfirming ? (
            <Button
              label="Remove permanently"
              onPress={() => {
                void handleDelete();
              }}
              variant="danger"
              size="lg"
              fullWidth
            />
          ) : (
            <Button
              label="Remove entry"
              onPress={() => {
                setDeleteConfirming(true);
              }}
              variant="danger"
              size="lg"
              fullWidth
            />
          )}
          <Button
            label={deleteConfirming ? 'Keep entry' : 'Cancel'}
            onPress={handleCloseDelete}
            variant="ghost"
            size="lg"
            fullWidth
          />
        </View>
      </Sheet>
    </Screen>
  );
}

/** Award a success haptic, ignoring platforms where haptics are unavailable. */
function successHaptic(): void {
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {
    /* ignore — haptics unavailable (simulator, web, low power mode) */
  });
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: layout.sectionGap,
    // The back arrow hangs a little left so its glyph aligns with the text.
    marginLeft: -spacing.sm,
  },
  iconButton: {
    minWidth: minTouchTarget,
    minHeight: minTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
  },
  headerTitle: {
    flex: 1,
    fontSize: fontSizes.largeTitle,
    lineHeight: 40,
    fontWeight: fontWeights.bold,
    letterSpacing: -0.8,
  },
  entryCard: {
    marginBottom: layout.sectionGap,
  },
  entryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  entryHeaderText: {
    flex: 1,
    marginBottom: 0,
  },
  entryDate: {
    fontSize: fontSizes.footnote,
    fontWeight: fontWeights.medium,
    marginLeft: spacing.md,
  },
  readoutRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginTop: spacing.md,
    gap: spacing.xs,
  },
  readoutValue: {
    fontSize: fontSizes.display,
    lineHeight: 46,
    fontWeight: fontWeights.bold,
    fontFamily: fontFamily.mono,
    ...tabularNums,
  },
  readoutUnit: {
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.medium,
  },
  savedLabel: {
    marginLeft: spacing.sm,
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.semibold,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  stepper: {
    marginTop: spacing.lg,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.lg,
  },
  saveButton: {
    marginTop: spacing.lg,
  },
  section: {
    marginBottom: layout.sectionGap,
  },
  chartCaption: {
    marginTop: spacing.sm,
    fontSize: fontSizes.footnote,
    fontWeight: fontWeights.medium,
    ...tabularNums,
  },
  mutedNote: {
    fontSize: fontSizes.footnote,
    lineHeight: lineHeights.normal,
    fontWeight: fontWeights.regular,
  },
  tileRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  rowTrailing: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  rowValue: {
    fontSize: fontSizes.body,
    fontWeight: fontWeights.regular,
    ...tabularNums,
  },
  rowDelete: {
    minWidth: minTouchTarget,
    minHeight: minTouchTarget,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  sheetText: {
    fontSize: fontSizes.subhead,
    lineHeight: lineHeights.normal,
    fontWeight: fontWeights.regular,
    ...tabularNums,
  },
  sheetActions: {
    marginTop: spacing.xl,
    gap: spacing.md,
  },
  bottomSpacer: {
    height: spacing.xxxl,
  },
  pressed: {
    opacity: 0.6,
  },
});
