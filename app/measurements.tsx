/**
 * Body measurements screen.
 *
 * Logs tape measurements for the nine `GIRTH_SITES`, at most one entry per
 * calendar day (`measurementRepository` owns that rule). Storage is ALWAYS
 * centimetres (`@/lib/units`); this screen is the boundary where the user's unit
 * is typed and shown, so every value is converted on the way in (`inToCm` when
 * the unit is inches) and on the way out (`displayLengthFromCm`). An inch is
 * never stored.
 *
 * Scope note: there is no date picker. The chip row offers today, yesterday and
 * up to two recent days that still have no entry, which covers the realistic
 * case of backfilling a missed measuring morning without a calendar modal.
 *
 * Seeding note: the inputs hold display-unit TEXT seeded from the entry being
 * edited — the chosen day's entry when it has one, otherwise the latest entry —
 * through React's "adjust state while rendering" pattern (the same one
 * `src/features/exercises/ExerciseFormSheet.tsx` uses). A `useEffect` would
 * commit the stale values first and trip `react-hooks/set-state-in-effect`.
 */

import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { HowToMeasureSheet } from '@/components/balance';
import { BackIcon, CheckIcon, InfoIcon, TrashIcon } from '@/components/icons';
import {
  Button,
  Card,
  Chip,
  Divider,
  ListRow,
  Screen,
  SectionHeader,
  Sheet,
} from '@/components/ui';
import {
  GIRTH_SITES,
  asymmetry,
  waistBands,
  type GirthSiteDefinition,
} from '@/domain/girth';
import type { BodyMeasurementEntry, GirthReading, GirthSite } from '@/domain/types';
import { useMeasurements, useSettings } from '@/features';
import {
  addDays,
  formatRelativeDay,
  formatShortDate,
  parseISODate,
  todayISO,
  toISODate,
} from '@/lib/dates';
import {
  displayLengthFromCm,
  formatLengthWithUnit,
  inToCm,
  type LengthUnit,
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

/** How many missing days are offered as backfill chips. */
const BACKFILL_DAYS = 2;

/** How far back the missing-day scan looks before giving up. */
const BACKFILL_SCAN_DAYS = 30;

/** How long the inline "Saved" confirmation stays visible. */
const SAVED_VISIBLE_MS = 2000;

/** The acceptance windows `measurementRepository` enforces, in words. */
const PLAUSIBLE_RANGE = '10–250 cm, 10–120 cm for a limb';

/**
 * The three body regions the sites sort into, in the order the form shows them.
 * `upper` first because that is where the tape starts, so the form is filled in
 * the same direction the body is measured.
 */
const REGION_ORDER = ['upper', 'torso', 'lower'] as const;

/** Visible name of each region group. */
const REGION_LABELS: Record<GirthSiteDefinition['region'], string> = {
  upper: 'Upper body',
  torso: 'Torso',
  lower: 'Lower body',
};

/**
 * The one-line landmark under each label.
 *
 * Deliberately shorter than the copy in `HowToMeasureSheet`, which carries the
 * full protocol and the error band: the form needs a reminder of *where* the
 * tape goes, not a second read of the instructions.
 */
const SITE_LANDMARKS: Record<GirthSite, string> = {
  neck: 'Below the larynx, tape level.',
  shoulders: 'Widest point of the shoulders.',
  chest: 'At nipple height, arms down.',
  waist: 'Narrowest point, after a normal exhale.',
  hips: 'Widest point of the glutes.',
  upperArm: 'Midway between shoulder and elbow.',
  forearm: 'Widest point below the elbow.',
  thigh: 'Midway between hip crease and knee.',
  calf: 'Widest point of the calf.',
};

/** Which limb of a paired site a field holds. */
type Side = 'left' | 'right';

/** One site's typed text: `left` is the midline value or the left limb. */
interface SiteDraft {
  left: string;
  right: string;
}

/** The whole form's text, one entry per site. */
type MeasurementDraft = Record<GirthSite, SiteDraft>;

/** One field's typed text resolved into a display-unit value. */
interface FieldValue {
  /** Display-unit value, or `undefined` when the field is empty. */
  display: number | undefined;
  /** True when the text is not a number, so the seeded value is kept. */
  invalid: boolean;
}

/** An empty form. Lists all nine keys so a new site breaks the build here. */
function emptyDraft(): MeasurementDraft {
  return {
    neck: { left: '', right: '' },
    shoulders: { left: '', right: '' },
    chest: { left: '', right: '' },
    waist: { left: '', right: '' },
    hips: { left: '', right: '' },
    upperArm: { left: '', right: '' },
    forearm: { left: '', right: '' },
    thigh: { left: '', right: '' },
    calf: { left: '', right: '' },
  };
}

/**
 * The seeding value of one site in DISPLAY units, per side.
 *
 * Midline sites seed `left` only; a paired site seeds whichever limbs the entry
 * carries, so a half-measured day stays half-measured.
 */
function seedValues(
  definition: GirthSiteDefinition,
  entry: BodyMeasurementEntry | undefined,
  unit: LengthUnit,
): { left: number | undefined; right: number | undefined } {
  const reading = entry?.readings.find((candidate) => candidate.site === definition.site);
  if (reading === undefined) return { left: undefined, right: undefined };
  if (!definition.paired) {
    return {
      left: reading.cm === undefined ? undefined : displayLengthFromCm(reading.cm, unit),
      right: undefined,
    };
  }
  return {
    left: reading.leftCm === undefined ? undefined : displayLengthFromCm(reading.leftCm, unit),
    right: reading.rightCm === undefined ? undefined : displayLengthFromCm(reading.rightCm, unit),
  };
}

/** A seeded display value as the text an input shows, or `''` for absent. */
function seedText(value: number | undefined): string {
  return value === undefined ? '' : value.toFixed(1);
}

/** The form text seeded from `entry`; anything unmeasured stays empty. */
function draftFromEntry(
  entry: BodyMeasurementEntry | undefined,
  unit: LengthUnit,
): MeasurementDraft {
  const draft = emptyDraft();
  GIRTH_SITES.forEach((definition) => {
    const seed = seedValues(definition, entry, unit);
    draft[definition.site] = { left: seedText(seed.left), right: seedText(seed.right) };
  });
  return draft;
}

/**
 * Resolves one draft field against the value it was seeded with.
 *
 * An empty field means "not measured" and yields no value at all. Text that is
 * not a number yields the SEEDED value plus `invalid`, so a typo never erases a
 * stored measurement — the screen shows the hint and the old number is kept.
 */
function resolveField(text: string, seeded: number | undefined): FieldValue {
  const trimmed = text.trim();
  if (trimmed === '') return { display: undefined, invalid: false };
  // A comma is the decimal separator on most keyboards that show one.
  const parsed = Number(trimmed.replace(',', '.'));
  return Number.isFinite(parsed)
    ? { display: parsed, invalid: false }
    : { display: seeded, invalid: true };
}

/** Display units to the storage unit. Never the other way round. */
function toCm(value: number, unit: LengthUnit): number {
  return unit === 'in' ? inToCm(value) : value;
}

/**
 * Turns the form into `GirthReading[]` in CENTIMETRES.
 *
 * An empty field is "not measured" and contributes nothing; a paired site with
 * neither side filled is dropped rather than stored as an empty reading. Values
 * are NOT range-checked here: `sanitizeReadings` owns the acceptance windows,
 * and the screen reports whatever it refused (see `droppedLabels`).
 */
function buildReadings(
  draft: MeasurementDraft,
  seedEntry: BodyMeasurementEntry | undefined,
  unit: LengthUnit,
): GirthReading[] {
  const readings: GirthReading[] = [];

  GIRTH_SITES.forEach((definition) => {
    const values = draft[definition.site];
    const seed = seedValues(definition, seedEntry, unit);
    const left = resolveField(values.left, seed.left);
    const right = resolveField(values.right, seed.right);

    if (definition.paired) {
      if (left.display === undefined && right.display === undefined) return;
      readings.push({
        site: definition.site,
        ...(left.display === undefined ? {} : { leftCm: toCm(left.display, unit) }),
        ...(right.display === undefined ? {} : { rightCm: toCm(right.display, unit) }),
      });
      return;
    }

    if (left.display === undefined) return;
    readings.push({ site: definition.site, cm: toCm(left.display, unit) });
  });

  return readings;
}

/**
 * Names the values the repository's sanitizer refused, by comparing what was
 * sent with what the stored entry actually carries.
 *
 * Presence is compared rather than the number itself: a kept reading is
 * rounded to 0.1 cm, so equality would report every value as "changed". A
 * missing value is exactly what a drop looks like from here.
 */
function droppedLabels(
  sent: readonly GirthReading[],
  stored: readonly GirthReading[],
): string[] {
  const labels: string[] = [];

  sent.forEach((reading) => {
    const definition = GIRTH_SITES.find((candidate) => candidate.site === reading.site);
    const storedReading = stored.find((candidate) => candidate.site === reading.site);
    const label = definition === undefined ? reading.site : definition.label;

    if (definition !== undefined && definition.paired) {
      if (reading.leftCm !== undefined && storedReading?.leftCm === undefined) {
        labels.push(`${label} left`);
      }
      if (reading.rightCm !== undefined && storedReading?.rightCm === undefined) {
        labels.push(`${label} right`);
      }
      return;
    }

    if (reading.cm !== undefined && storedReading?.cm === undefined) labels.push(label);
  });

  return labels;
}

/** A reading as one compact line: `84.0 cm`, or `L 34.0 · R 34.6 · Δ 0.6 cm`. */
function readingValueText(reading: GirthReading, unit: LengthUnit): string {
  const one = (cm: number): string => displayLengthFromCm(cm, unit).toFixed(1);
  const left = reading.leftCm;
  const right = reading.rightCm;

  if (left !== undefined || right !== undefined) {
    const parts: string[] = [];
    if (left !== undefined) parts.push(`L ${one(left)}`);
    if (right !== undefined) parts.push(`R ${one(right)}`);
    if (left !== undefined && right !== undefined) {
      parts.push(`Δ ${one(asymmetry(left, right).deltaCm)}`);
    }
    return `${parts.join(' · ')} ${unit}`;
  }

  return reading.cm === undefined ? '—' : `${one(reading.cm)} ${unit}`;
}

/** A midline site's stored value in centimetres, if the entry carries one. */
function midlineCm(
  entry: BodyMeasurementEntry | undefined,
  site: GirthSite,
): number | undefined {
  return entry?.readings.find((reading) => reading.site === site)?.cm;
}

/** The waist value of an entry, formatted, or `undefined` when not measured. */
function waistValueText(
  entry: BodyMeasurementEntry | undefined,
  unit: LengthUnit,
): string | undefined {
  const cm = midlineCm(entry, 'waist');
  return cm === undefined ? undefined : formatLengthWithUnit(cm, unit);
}

/** Spoken name of the display unit, used in input labels. */
function unitName(unit: LengthUnit): string {
  return unit === 'in' ? 'inches' : 'centimetres';
}

/**
 * Tape measurements: the nine-site form for one day, the latest summary and the
 * entry history.
 *
 * The form is display-unit text state seeded from the entry being edited, so a
 * fresh day starts from the last body measured rather than from nine blanks.
 */
export default function MeasurementsScreen() {
  const theme = useTheme();
  const { colors } = theme;
  const { settings } = useSettings();
  const unit = settings.lengthUnit ?? 'cm';

  const { entries, latest, loading, save, remove, reload } = useMeasurements();

  // ---- Draft -------------------------------------------------------------
  const [dateISO, setDateISO] = useState<string>(todayISO());
  const [draft, setDraft] = useState<MeasurementDraft>(emptyDraft);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [dropNotice, setDropNotice] = useState<string | undefined>(undefined);
  const [infoOpen, setInfoOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [deleteConfirming, setDeleteConfirming] = useState(false);

  const today = todayISO();
  // The chip row offers "Yesterday" explicitly; the remaining missing days come
  // from `backfillDays`. Both are plain `yyyy-mm-dd` keys.
  const yesterday = useMemo(() => toISODate(addDays(parseISODate(today), -1)), [today]);

  // The entry the chosen day already has, or the latest one as a prefill:
  // measuring a body that has not changed is the common case, and retyping nine
  // numbers to record "same as last week" is how a log gets abandoned.
  const entryForDate = useMemo(
    () => entries.find((entry) => entry.date === dateISO),
    [entries, dateISO],
  );
  const seedEntry = entryForDate ?? latest;

  // Re-seed whenever the day, the seeded entry or the display unit changes. The
  // key holds primitives only, so a re-render that recreates an equal entry does
  // not wipe what the user has already typed.
  const seedKey = JSON.stringify([dateISO, seedEntry?.id ?? '', unit]);
  const [seededKey, setSeededKey] = useState<string | null>(null);
  if (seedKey !== seededKey) {
    setSeededKey(seedKey);
    setDraft(draftFromEntry(seedEntry, unit));
    setNote(seedEntry?.note ?? '');
  }

  // Days without an entry, scanned backwards from the day before yesterday. The
  // whole history is loaded, so every offered day can be verified as unlogged
  // first: a chip must never promise "free" and then overwrite a measurement.
  const backfillDays = useMemo(() => {
    const logged = new Set(entries.map((entry) => entry.date));
    const missing: string[] = [];
    for (let offset = 2; offset <= BACKFILL_SCAN_DAYS; offset += 1) {
      const iso = toISODate(addDays(parseISODate(today), -offset));
      if (!logged.has(iso)) missing.push(iso);
      if (missing.length >= BACKFILL_DAYS) break;
    }
    return missing;
  }, [entries, today]);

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
  // Every field resolved once per render, so the inputs, the inline hints and
  // the save button all read the same numbers.
  const resolvedSites = GIRTH_SITES.map((definition) => {
    const values = draft[definition.site];
    const seed = seedValues(definition, seedEntry, unit);
    return {
      definition,
      values,
      left: resolveField(values.left, seed.left),
      right: resolveField(values.right, seed.right),
    };
  });

  const regionGroups = REGION_ORDER.map((region) => ({
    region,
    label: REGION_LABELS[region],
    sites: resolvedSites.filter((site) => site.definition.region === region),
  }));

  const hasAnyValue = resolvedSites.some(
    (site) => site.left.display !== undefined || site.right.display !== undefined,
  );

  const newestFirst = useMemo(() => [...entries].reverse(), [entries]);

  // The waist ratios are the §2.5 health screen, never a muscle score, so they
  // are reported on the latest entry only and only for what was measured.
  const latestWaistCm = midlineCm(latest, 'waist');
  const latestHipsCm = midlineCm(latest, 'hips');
  const assessment =
    latest === undefined
      ? undefined
      : waistBands({
          ...(latestWaistCm === undefined ? {} : { waistCm: latestWaistCm }),
          ...(latestHipsCm === undefined ? {} : { hipsCm: latestHipsCm }),
          ...(settings.heightCm === undefined ? {} : { heightCm: settings.heightCm }),
          // Reference sex selects the cut-offs, defaulting the way `waistBands`
          // does when the user has never chosen one.
          sex: settings.referenceSex ?? 'male',
        });

  // ---- Handlers ----------------------------------------------------------
  const handleBack = useCallback(() => {
    // A screen opened as the first route has nothing to go back to; settings is
    // where this screen is reached from.
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace('/(tabs)/settings');
  }, []);

  const handleSelectDate = useCallback((iso: string) => {
    setDateISO(iso);
    // The notice and the confirmation describe the day that was just saved, not
    // the one being opened.
    setDropNotice(undefined);
    setSavedAt(null);
  }, []);

  const handleFieldChange = useCallback((site: GirthSite, side: Side, text: string) => {
    setDraft((previous) => {
      const next: MeasurementDraft = { ...previous };
      const current = previous[site];
      next[site] =
        side === 'left'
          ? { left: text, right: current.right }
          : { left: current.left, right: text };
      return next;
    });
  }, []);

  const handleSave = useCallback(async () => {
    if (saving) return;
    setSaving(true);
    setDropNotice(undefined);
    try {
      const readings = buildReadings(draft, seedEntry, unit);

      // Writing an empty list would erase the day's stored readings, and the
      // entry would be dropped by the sanitizer on the next read anyway. Say so
      // instead of destroying what is there.
      if (readings.length === 0) {
        setDropNotice(
          `Nothing saved: no value was inside the plausible range (${PLAUSIBLE_RANGE}).`,
        );
        return;
      }

      // Passing the note even when it is empty is what makes clearing it work:
      // `upsertForDate` keeps the stored note only when the argument is omitted.
      const entry = await save(dateISO, readings, note.trim());
      const dropped = droppedLabels(readings, entry.readings);
      if (dropped.length > 0) {
        setDropNotice(
          `Not stored: ${dropped.join(', ')} — outside the plausible range (${PLAUSIBLE_RANGE}).`,
        );
      }
      setSavedAt(Date.now());
      successHaptic();
    } catch (error: unknown) {
      console.warn('[IronLog] Failed to save the measurements.', error);
    } finally {
      setSaving(false);
    }
  }, [dateISO, draft, note, save, saving, seedEntry, unit]);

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
      warningHaptic();
    } catch (error: unknown) {
      console.warn('[IronLog] Failed to delete the measurements.', error);
    }
    setPendingDelete(null);
    setDeleteConfirming(false);
  }, [pendingDelete, remove]);

  const handleRefresh = useCallback(() => {
    void reload();
  }, [reload]);

  const pendingEntry: BodyMeasurementEntry | undefined = pendingDelete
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
          Measurements
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="How to measure"
          onPress={() => {
            setInfoOpen(true);
          }}
          hitSlop={spacing.sm}
          style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
        >
          <InfoIcon size={22} color={colors.textSecondary} />
        </Pressable>
      </View>

      {/* Date ------------------------------------------------------------ */}
      <Card style={styles.section}>
        <View style={styles.dateRow}>
          <Text
            accessibilityRole="header"
            numberOfLines={1}
            style={[styles.dateTitle, { color: colors.text }]}
          >
            {formatRelativeDay(dateISO)}
          </Text>
          <Text style={[styles.dateValue, { color: colors.textMuted }]}>
            {formatShortDate(dateISO)}
          </Text>
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
          keyboardShouldPersistTaps="handled"
        >
          <Chip
            label="Today"
            selected={dateISO === today}
            onPress={() => {
              handleSelectDate(today);
            }}
          />
          <Chip
            label="Yesterday"
            selected={dateISO === yesterday}
            onPress={() => {
              handleSelectDate(yesterday);
            }}
          />
          {backfillDays.map((iso) => (
            <Chip
              key={iso}
              label={formatShortDate(iso)}
              selected={dateISO === iso}
              onPress={() => {
                handleSelectDate(iso);
              }}
            />
          ))}
        </ScrollView>
      </Card>

      {/* Entry form ------------------------------------------------------ */}
      {regionGroups.map((group) => (
        <Card key={group.region} style={styles.section}>
          <SectionHeader title={group.label} />
          {group.sites.map((site, index) => (
            <View key={site.definition.site}>
              {index > 0 ? <Divider style={styles.rowDivider} /> : null}
              <SiteField
                definition={site.definition}
                left={site.left}
                onChange={handleFieldChange}
                right={site.right}
                unit={unit}
                values={site.values}
              />
            </View>
          ))}
        </Card>
      ))}

      {/* Note ------------------------------------------------------------ */}
      <Card style={styles.section}>
        <SectionHeader title="Note" />
        <TextInput
          accessibilityLabel="Measurement note"
          multiline
          numberOfLines={3}
          onChangeText={setNote}
          placeholder="Conditions, time of day, anything worth remembering…"
          placeholderTextColor={colors.textMuted}
          style={[
            styles.noteInput,
            {
              backgroundColor: colors.surfaceElevated,
              borderColor: colors.border,
              color: colors.text,
            },
          ]}
          textAlignVertical="top"
          value={note}
        />
      </Card>

      {/* Save ------------------------------------------------------------ */}
      <View style={styles.section}>
        <Button
          disabled={!hasAnyValue}
          fullWidth
          icon={<CheckIcon size={18} color={colors.onAccent} />}
          label="Save measurements"
          loading={saving}
          onPress={() => {
            void handleSave();
          }}
          size="lg"
          variant="primary"
        />
        {savedAt !== null ? (
          <Text style={[styles.savedLabel, { color: colors.success }]}>Saved</Text>
        ) : null}
        {dropNotice === undefined ? null : (
          <Text accessibilityRole="alert" style={[styles.notice, { color: colors.danger }]}>
            {dropNotice}
          </Text>
        )}
      </View>

      {/* Latest ---------------------------------------------------------- */}
      <View style={styles.section}>
        <Card>
          <SectionHeader
            title="Latest"
            {...(latest === undefined ? {} : { subtitle: formatRelativeDay(latest.date) })}
          />
          {latest === undefined ? (
            <Text style={[styles.mutedNote, { color: colors.textMuted }]}>
              No measurements yet.
            </Text>
          ) : (
            <>
              {latest.readings.map((reading, index) => {
                const definition = GIRTH_SITES.find(
                  (candidate) => candidate.site === reading.site,
                );
                const label = definition === undefined ? reading.site : definition.label;
                const value = readingValueText(reading, unit);
                return (
                  <View key={reading.site}>
                    {index > 0 ? <Divider style={styles.rowDivider} /> : null}
                    <MeasurementSummaryRow label={label} value={value} />
                  </View>
                );
              })}

              {assessment !== undefined && assessment.waistToHip !== undefined ? (
                <>
                  <Divider style={styles.rowDivider} />
                  <MeasurementSummaryRow
                    label="Waist-to-hip"
                    value={assessment.waistToHip.toFixed(3)}
                  />
                </>
              ) : null}
              {assessment !== undefined && assessment.waistToHeight !== undefined ? (
                <>
                  <Divider style={styles.rowDivider} />
                  <MeasurementSummaryRow
                    label="Waist-to-height"
                    value={assessment.waistToHeight.toFixed(3)}
                  />
                </>
              ) : null}
            </>
          )}
        </Card>
      </View>

      {/* History --------------------------------------------------------- */}
      <View style={styles.section}>
        <SectionHeader title="History" />
        {newestFirst.length > 0 ? (
          <Card padded={false}>
            {newestFirst.map((entry, index) => {
              const waist = waistValueText(entry, unit);
              const siteCount = entry.readings.length;
              return (
                <View key={entry.id}>
                  {index > 0 ? <Divider inset={spacing.lg} /> : null}
                  <ListRow
                    title={formatRelativeDay(entry.date)}
                    subtitle={`${siteCount} ${siteCount === 1 ? 'site' : 'sites'}`}
                    // `ListRow` renders `right` *instead of* `value`, so the
                    // waist reading and the remove button share one trailing
                    // slot.
                    right={
                      <View style={styles.rowTrailing}>
                        {waist === undefined ? null : (
                          <Text style={[styles.rowValue, { color: colors.textSecondary }]}>
                            {waist}
                          </Text>
                        )}
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Remove measurements from ${formatShortDate(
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
              );
            })}
          </Card>
        ) : (
          <Card>
            <Text style={[styles.mutedNote, { color: colors.textMuted }]}>
              No measurements yet.
            </Text>
          </Card>
        )}
      </View>

      <View style={styles.bottomSpacer} />

      {/* Protocol -------------------------------------------------------- */}
      <HowToMeasureSheet
        visible={infoOpen}
        onClose={() => {
          setInfoOpen(false);
        }}
      />

      {/* Delete confirmation -------------------------------------------- */}
      <Sheet
        visible={pendingDelete !== null}
        onClose={handleCloseDelete}
        title={deleteConfirming ? 'Confirm removal' : 'Remove measurements'}
      >
        <Text style={[styles.sheetText, { color: colors.textSecondary }]}>
          {pendingEntry
            ? `${formatShortDate(pendingEntry.date)} · ${pendingEntry.readings.length} ${
                pendingEntry.readings.length === 1 ? 'site' : 'sites'
              }`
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

/** Props of one site's row(s) in the entry form. */
interface SiteFieldProps {
  definition: GirthSiteDefinition;
  /** The typed text, so the inputs stay controlled. */
  values: SiteDraft;
  left: FieldValue;
  right: FieldValue;
  unit: LengthUnit;
  onChange: (site: GirthSite, side: Side, text: string) => void;
}

/**
 * One site in the entry form: label, landmark and one input (midline) or two
 * side-by-side inputs (paired).
 *
 * A midline row is a single line with the input trailing, because five of those
 * stack up and a taller shape would turn the form into a scroll. A paired row
 * puts the two inputs underneath so neither side is narrower than a 44pt
 * target with a thumb on it.
 */
function SiteField({ definition, values, left, right, unit, onChange }: SiteFieldProps) {
  const { colors } = useTheme();
  const invalid = left.invalid || right.invalid;
  const unitWord = unitName(unit);

  const hint = invalid ? (
    <Text accessibilityRole="alert" style={[styles.fieldHint, { color: colors.danger }]}>
      Not a number — the previous value is kept.
    </Text>
  ) : null;

  if (!definition.paired) {
    return (
      <View style={styles.siteBlock}>
        <View style={styles.siteRow}>
          <View style={styles.siteText}>
            <Text style={[styles.siteLabel, { color: colors.text }]}>
              {definition.label}
            </Text>
            <Text style={[styles.landmark, { color: colors.textMuted }]}>
              {SITE_LANDMARKS[definition.site]}
            </Text>
          </View>
          <MeasurementInput
            accessibilityLabel={`${definition.label} in ${unitWord}`}
            invalid={left.invalid}
            onChangeText={(text) => {
              onChange(definition.site, 'left', text);
            }}
            unit={unit}
            value={values.left}
          />
        </View>
        {hint}
      </View>
    );
  }

  return (
    <View style={styles.siteBlock}>
      <Text style={[styles.siteLabel, { color: colors.text }]}>{definition.label}</Text>
      <Text style={[styles.landmark, { color: colors.textMuted }]}>
        {SITE_LANDMARKS[definition.site]}
      </Text>
      <View style={styles.pairedRow}>
        <MeasurementInput
          accessibilityLabel={`${definition.label} left in ${unitWord}`}
          invalid={left.invalid}
          onChangeText={(text) => {
            onChange(definition.site, 'left', text);
          }}
          side="L"
          unit={unit}
          value={values.left}
        />
        <MeasurementInput
          accessibilityLabel={`${definition.label} right in ${unitWord}`}
          invalid={right.invalid}
          onChangeText={(text) => {
            onChange(definition.site, 'right', text);
          }}
          side="R"
          unit={unit}
          value={values.right}
        />
      </View>
      {hint}
    </View>
  );
}

/** Props of one numeric measurement input. */
interface MeasurementInputProps {
  /** Visible side marker ("L"/"R"); omitted for a midline site. */
  side?: 'L' | 'R';
  accessibilityLabel: string;
  value: string;
  invalid: boolean;
  unit: LengthUnit;
  onChangeText: (text: string) => void;
}

/**
 * One numeric field: the tape reading in the user's display unit.
 *
 * `decimal-pad` is the keyboard that shows a separator; the comma it produces
 * on a European locale is normalised in `resolveField`, so both separators work.
 */
function MeasurementInput({
  side,
  accessibilityLabel,
  value,
  invalid,
  unit,
  onChangeText,
}: MeasurementInputProps) {
  const { colors } = useTheme();

  return (
    <View style={styles.fieldRow}>
      {side === undefined ? null : (
        <Text style={[styles.sideLabel, { color: colors.textMuted }]}>{side}</Text>
      )}
      <TextInput
        accessibilityHint="Leave empty if this site was not measured"
        accessibilityLabel={accessibilityLabel}
        inputMode="decimal"
        keyboardType="decimal-pad"
        onChangeText={onChangeText}
        placeholder="—"
        placeholderTextColor={colors.textMuted}
        returnKeyType="done"
        selectTextOnFocus
        textAlign="right"
        value={value}
        style={[
          styles.input,
          {
            backgroundColor: colors.surfaceElevated,
            borderColor: invalid ? colors.danger : colors.border,
            color: colors.text,
          },
        ]}
      />
      <Text style={[styles.inputUnit, { color: colors.textSecondary }]}>{unit}</Text>
    </View>
  );
}

/** One compact line of the latest summary: site on the left, value on the right. */
function MeasurementSummaryRow({ label, value }: { label: string; value: string }) {
  const { colors } = useTheme();

  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={`${label}, ${value}`}
      style={styles.summaryRow}
    >
      <Text numberOfLines={1} style={[styles.summaryLabel, { color: colors.textSecondary }]}>
        {label}
      </Text>
      <Text style={[styles.summaryValue, { color: colors.text }]}>{value}</Text>
    </View>
  );
}

/** Award a success haptic, ignoring platforms where haptics are unavailable. */
function successHaptic(): void {
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {
    /* ignore — haptics unavailable (simulator, web, low power mode) */
  });
}

/** Warn that an entry was removed, ignoring platforms without haptics. */
function warningHaptic(): void {
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {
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
  section: {
    marginBottom: layout.sectionGap,
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  dateTitle: {
    flexShrink: 1,
    fontSize: fontSizes.title3,
    fontWeight: fontWeights.bold,
  },
  dateValue: {
    marginLeft: spacing.md,
    fontSize: fontSizes.footnote,
    fontWeight: fontWeights.medium,
    ...tabularNums,
  },
  chipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.md,
    paddingRight: spacing.sm,
  },
  rowDivider: {
    marginVertical: spacing.md,
  },
  siteBlock: {
    paddingVertical: spacing.xs,
  },
  siteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  siteText: {
    flex: 1,
  },
  siteLabel: {
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.semibold,
  },
  landmark: {
    marginTop: spacing.xxs,
    fontSize: fontSizes.caption2,
    lineHeight: lineHeights.tight,
    fontWeight: fontWeights.regular,
  },
  pairedRow: {
    flexDirection: 'row',
    gap: spacing.lg,
    marginTop: spacing.sm,
  },
  fieldRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  sideLabel: {
    width: spacing.md,
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.semibold,
  },
  input: {
    width: 90,
    minHeight: minTouchTarget,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    fontSize: fontSizes.body,
    fontFamily: fontFamily.mono,
    ...tabularNums,
  },
  inputUnit: {
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.medium,
  },
  fieldHint: {
    marginTop: spacing.xs,
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.medium,
  },
  noteInput: {
    minHeight: 88,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    fontSize: fontSizes.body,
    lineHeight: lineHeights.normal,
  },
  savedLabel: {
    marginTop: spacing.sm,
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.semibold,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  notice: {
    marginTop: spacing.sm,
    fontSize: fontSizes.footnote,
    lineHeight: lineHeights.normal,
    fontWeight: fontWeights.medium,
  },
  mutedNote: {
    fontSize: fontSizes.footnote,
    lineHeight: lineHeights.normal,
    fontWeight: fontWeights.regular,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 32,
    gap: spacing.md,
  },
  summaryLabel: {
    flexShrink: 1,
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.regular,
  },
  summaryValue: {
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.medium,
    fontFamily: fontFamily.mono,
    ...tabularNums,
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
