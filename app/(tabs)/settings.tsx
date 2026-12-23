/**
 * Settings tab.
 *
 * A thin composition layer over `useSettings()`: every control writes straight
 * through the settings store, which persists the change and re-renders through
 * `useSyncExternalStore`. Only the two numeric body fields (height, body-fat
 * percentage) keep a local draft string, because a field being typed into must
 * not be rounded or rejected under the user's fingers; that draft is committed
 * on blur and on submit, and every other control reads its value from the store
 * so two controls can never disagree with what is stored.
 *
 * Units are a *display* preference only. Every weight is persisted in
 * kilograms (`src/lib/units.ts`); switching to pounds re-renders the app with
 * converted values and never rewrites stored data.
 *
 * Apple Health has no integration in this build — no HealthKit module is
 * installed — so the row is explicitly labelled as not connected and its switch
 * only records the user's intent for a future version.
 */

import Constants from 'expo-constants';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { memo, useCallback, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';

import {
  DownloadIcon,
  HeartIcon,
  LibraryIcon,
  ScaleIcon,
  SparkleIcon,
} from '@/components/icons';
import {
  Button,
  Card,
  Chip,
  Divider,
  FadeIn,
  ListRow,
  Screen,
  SectionHeader,
  SegmentedControl,
} from '@/components/ui';
import type { AppSettings } from '@/domain/types';
import { BackupSheet, getSettingsSnapshot, useBodyWeight, useSettings } from '@/features';
import {
  formatWeightWithUnit,
  type LengthUnit,
  type WeightUnit,
} from '@/lib/units';
import {
  fontFamily,
  fontSizes,
  fontWeights,
  layout,
  lineHeights,
  minTouchTarget,
  spacing,
  tabularNums,
  useTheme,
  type ThemeMode,
} from '@/theme';

/** Fallback app version when the resolved Expo config is unavailable. */
const FALLBACK_VERSION = '1.0.0';
/** Fallback build number when the resolved Expo config is unavailable. */
const FALLBACK_BUILD = '1';
/** Delay between staggered section entrances. */
const STAGGER_MS = 60;

/** Weight-unit options, in display order. */
const UNIT_OPTIONS = [
  { label: 'kg', value: 'kg' },
  { label: 'lbs', value: 'lbs' },
] as const;

/** Theme options, in display order. */
const THEME_OPTIONS = [
  { label: 'Dark', value: 'dark' },
  { label: 'Light', value: 'light' },
  { label: 'System', value: 'system' },
] as const;

/** Body-map silhouette options, in display order. */
const FIGURE_OPTIONS = [
  { label: 'Male', value: 'male' },
  { label: 'Female', value: 'female' },
] as const;

/**
 * Sex the strength-standard tables are looked up in, in display order.
 *
 * Semantically distinct from {@link FIGURE_OPTIONS} even though the labels and
 * values coincide today: this one selects a table of bodyweight ratios
 * (`src/domain/strengthStandards.ts`), the other selects which silhouette the
 * body map draws. Merging them would make one setting silently change the
 * other, so they are two constants and two store fields.
 */
const REFERENCE_SEX_OPTIONS = [
  { label: 'Male', value: 'male' },
  { label: 'Female', value: 'female' },
] as const;

/** Girth display units, in display order. Storage is always centimetres. */
const LENGTH_OPTIONS = [
  { label: 'cm', value: 'cm' },
  { label: 'in', value: 'in' },
] as const;

/** What the body map's colours measure, in display order. */
const COLOR_MODE_OPTIONS = [
  { label: 'Volume', value: 'volume' },
  { label: 'Recency', value: 'recency' },
] as const;

/** Rest durations offered as chips, in seconds. */
const REST_OPTIONS = [60, 90, 120, 180] as const;

/** Left inset of a hairline inside a padded card, so rows line up. */
const DIVIDER_INSET = spacing.lg;

/** Fires a selection tick, ignoring platforms where haptics are unavailable. */
function selectionHaptic(): void {
  Haptics.selectionAsync().catch(() => {
    /* ignore — haptics unavailable (simulator, web, low power mode) */
  });
}

/** Narrows a segmented-control value back to a weight unit. */
function toWeightUnit(value: string): WeightUnit {
  return value === 'lbs' ? 'lbs' : 'kg';
}

/** Narrows a segmented-control value back to a theme mode. */
function toThemeMode(value: string): ThemeMode {
  if (value === 'light') return 'light';
  if (value === 'system') return 'system';
  return 'dark';
}

/** Narrows a segmented-control value back to a body-map silhouette. */
function toBodyGender(value: string): AppSettings['bodyGender'] {
  return value === 'female' ? 'female' : 'male';
}

/** Narrows a segmented-control value back to a body-map colour mode. */
function toMuscleColorMode(value: string): AppSettings['muscleColorMode'] {
  return value === 'recency' ? 'recency' : 'volume';
}

/** Narrows a segmented-control value back to a strength-standard reference sex. */
function toReferenceSex(value: string): 'male' | 'female' {
  return value === 'female' ? 'female' : 'male';
}

/** Narrows a segmented-control value back to a girth display unit. */
function toLengthUnit(value: string): LengthUnit {
  return value === 'in' ? 'in' : 'cm';
}

/** Reads `version` and the iOS build number from the resolved Expo config. */
function readVersionInfo(): { version: string; buildNumber: string } {
  const config = Constants.expoConfig;
  return {
    version: config?.version ?? FALLBACK_VERSION,
    buildNumber: config?.ios?.buildNumber ?? FALLBACK_BUILD,
  };
}

/** `90 s` style label for a rest duration in seconds. */
function restLabel(seconds: number): string {
  return `${seconds} s`;
}

/**
 * Parses a typed metric, accepting both `,` and `.` as the decimal separator.
 *
 * The decimal key of a German keyboard produces a comma, so the first one is
 * normalised to a `.` before parsing. An empty string, a non-numeric string and
 * a non-finite result all yield `undefined`; the caller decides whether that
 * means "clear the setting" (empty) or "that was not a number".
 */
function parseMetricInput(raw: string): number | undefined {
  const normalized = raw.replace(',', '.').trim();
  if (normalized === '') return undefined;
  const parsed = Number.parseFloat(normalized);
  if (!Number.isFinite(parsed)) return undefined;
  return parsed;
}

/** Rounds to one decimal, matching the precision the settings store persists. */
function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

interface BodyMetricRowProps {
  label: string;
  /** Persisted value; `undefined` means "not set" and shows the placeholder. */
  value: number | undefined;
  /** Suffix printed after the field, e.g. `cm`. */
  unitSuffix: string;
  /** The accepted range, already formatted, e.g. `100–250 cm`. */
  hint: string;
  /** Spoken label of the field itself. */
  accessibilityLabel: string;
  /**
   * Writes the parsed value (or `undefined` to clear it) and resolves with what
   * the store holds afterwards — the only way to tell a stored value from one
   * the store rejected, since the value prop has not re-rendered yet.
   */
  onCommit: (next: number | undefined) => Promise<number | undefined>;
}

/**
 * One numeric body-metric row: label, right-aligned field with a unit suffix,
 * and a hint line underneath.
 *
 * The field keeps a draft string rather than rendering the stored number, so a
 * half-typed `18` is never rounded, clamped or rejected under the user's
 * fingers. The draft is re-seeded only when the *stored* value changes, through
 * React's "adjust state while rendering" pattern: a `seedKey` compared against
 * the previously `seededKey`. That is deliberate — a seeding effect would write
 * state from an effect body, which `react-hooks/set-state-in-effect` forbids.
 */
const BodyMetricRow = memo(function BodyMetricRow({
  label,
  value,
  unitSuffix,
  hint,
  accessibilityLabel,
  onCommit,
}: BodyMetricRowProps) {
  const theme = useTheme();
  const { colors } = theme;

  const [text, setText] = useState('');
  /** Replaces the static hint after a rejected commit; cleared on the next edit. */
  const [problem, setProblem] = useState<string | undefined>(undefined);

  const seedKey = value === undefined ? '' : String(value);
  const [seededKey, setSeededKey] = useState<string | null>(null);

  if (seedKey !== seededKey) {
    setSeededKey(seedKey);
    setText(seedKey);
  }

  const handleCommit = useCallback(async () => {
    const trimmed = text.trim();

    // Nothing typed since the last commit: no write, no haptic, no hint.
    if (trimmed === seedKey) return;

    const parsed = parseMetricInput(trimmed);

    // Empty means "clear it"; a non-number means "leave it alone and say so".
    if (trimmed !== '' && parsed === undefined) {
      setProblem('Enter a number.');
      return;
    }

    const sent = trimmed === '' ? undefined : parsed;
    let stored: number | undefined;
    try {
      stored = await onCommit(sent);
    } catch (error: unknown) {
      console.warn('[IronLog] Failed to save the body metric.', error);
      setProblem('Could not save. Try again.');
      return;
    }

    // The store clamps to its own window and rounds to one decimal, so a
    // value it kept comes back as `sent` rounded; anything else was rejected.
    // The comparison happens here, after the await, because the `value` prop is
    // still the pre-commit one for this render.
    const expected = sent === undefined ? undefined : round1(sent);
    if (expected !== undefined && stored !== expected) {
      setProblem(`Out of range, so it was cleared. Use ${hint}.`);
      return;
    }

    // Committed: normalise what is shown (`,5` → `.5`, trailing zeros gone) and
    // confirm it the same way every other control on this screen does.
    setProblem(undefined);
    setText(stored === undefined ? '' : String(stored));
    selectionHaptic();
  }, [hint, onCommit, seedKey, text]);

  return (
    <View style={styles.controlRow}>
      <Text style={[styles.controlLabel, { color: colors.text }]}>{label}</Text>
      <View style={styles.metricInputRow}>
        <TextInput
          accessibilityLabel={accessibilityLabel}
          keyboardType="decimal-pad"
          onBlur={() => {
            void handleCommit();
          }}
          onChangeText={(next) => {
            setText(next);
            if (problem !== undefined) setProblem(undefined);
          }}
          onSubmitEditing={() => {
            void handleCommit();
          }}
          placeholder="—"
          placeholderTextColor={colors.textMuted}
          returnKeyType="done"
          selectTextOnFocus
          style={[styles.metricInput, { color: colors.text }]}
          value={text}
        />
        <Text style={[styles.metricUnit, { color: colors.textSecondary }]}>
          {unitSuffix}
        </Text>
      </View>
      <Text
        style={[
          styles.controlHint,
          { color: problem === undefined ? colors.textMuted : colors.danger },
        ]}
      >
        {problem ?? hint}
      </Text>
    </View>
  );
});

/**
 * Everything the user can change, grouped into cards.
 *
 * The screen scrolls. Every control reads its value from the settings snapshot
 * and writes through the store's setter; the only local state on the screen is
 * the draft string inside a `BodyMetricRow`, which is committed on blur/submit
 * and never written back to the store until then.
 */
export default function SettingsScreen() {
  const theme = useTheme();
  const { colors } = theme;
  const {
    settings,
    setWeightUnit,
    setThemeMode,
    setDefaultRestSeconds,
    setHealthKitEnabled,
    setBodyGender,
    setMuscleColorMode,
    setHeightCm,
    setBodyFatPercent,
    setReferenceSex,
    setLengthUnit,
  } = useSettings();

  // All-time window: only the newest measurement is shown on the row.
  const { latest: latestWeight } = useBodyWeight(0);

  // The backup/restore flow lives in a page sheet; nothing is written until the
  // user confirms a parsed file inside it.
  const [backupOpen, setBackupOpen] = useState(false);

  const { version, buildNumber } = readVersionInfo();
  const unit = settings.weightUnit;
  // Display only; `undefined` means the default, which is centimetres.
  const lengthUnit = settings.lengthUnit ?? 'cm';

  // ---- Handlers -----------------------------------------------------------
  const handleUnitChange = useCallback(
    (value: string) => {
      selectionHaptic();
      void setWeightUnit(toWeightUnit(value));
    },
    [setWeightUnit],
  );

  const handleThemeChange = useCallback(
    (value: string) => {
      selectionHaptic();
      void setThemeMode(toThemeMode(value));
    },
    [setThemeMode],
  );

  const handleRestChange = useCallback(
    (seconds: number) => {
      selectionHaptic();
      void setDefaultRestSeconds(seconds);
    },
    [setDefaultRestSeconds],
  );

  const handleHealthChange = useCallback(
    (enabled: boolean) => {
      selectionHaptic();
      void setHealthKitEnabled(enabled);
    },
    [setHealthKitEnabled],
  );

  const handleFigureChange = useCallback(
    (value: string) => {
      selectionHaptic();
      void setBodyGender(toBodyGender(value));
    },
    [setBodyGender],
  );

  const handleColorModeChange = useCallback(
    (value: string) => {
      selectionHaptic();
      void setMuscleColorMode(toMuscleColorMode(value));
    },
    [setMuscleColorMode],
  );

  const handleReferenceSexChange = useCallback(
    (value: string) => {
      selectionHaptic();
      void setReferenceSex(toReferenceSex(value));
    },
    [setReferenceSex],
  );

  /**
   * The third state of the reference sex: "not set".
   *
   * Clearing hides every strength tier instead of guessing a table (§2.1: the
   * thresholds are sex-specific, so there is no neutral answer to fall back on).
   */
  const handleReferenceSexClear = useCallback(() => {
    selectionHaptic();
    void setReferenceSex(undefined);
  }, [setReferenceSex]);

  const handleLengthUnitChange = useCallback(
    (value: string) => {
      selectionHaptic();
      void setLengthUnit(toLengthUnit(value));
    },
    [setLengthUnit],
  );

  /**
   * Commits a height and reports what the store kept.
   *
   * The store is the only validator — it clamps to 100..250 cm, rounds to one
   * decimal and clears anything outside that window — so this deliberately does
   * not duplicate the rule. `getSettingsSnapshot()` is the synchronous read of
   * the store and is already current by the time the promise resolves, which is
   * how the row can tell a stored value from a rejected one.
   */
  const commitHeight = useCallback(
    async (next: number | undefined) => {
      await setHeightCm(next);
      return getSettingsSnapshot().heightCm;
    },
    [setHeightCm],
  );

  /** Same contract as {@link commitHeight}, for the body-fat percentage. */
  const commitBodyFat = useCallback(
    async (next: number | undefined) => {
      await setBodyFatPercent(next);
      return getSettingsSnapshot().bodyFatPercent;
    },
    [setBodyFatPercent],
  );

  return (
    <Screen scroll edges={['top', 'bottom']}>
      {/* Header ----------------------------------------------------------- */}
      <FadeIn>
        <View style={styles.header}>
          <Text
            accessibilityRole="header"
            numberOfLines={1}
            style={[styles.headerTitle, { color: colors.text }]}
          >
            Settings
          </Text>
          <Text style={[styles.headerSubtitle, { color: colors.textSecondary }]}>
            Units, appearance and data
          </Text>
        </View>
      </FadeIn>

      {/* 1. Units --------------------------------------------------------- */}
      <FadeIn delay={STAGGER_MS}>
        <View style={styles.section}>
          <SectionHeader title="Units" />
          <Card>
            {/* `SegmentedControl` sets `accessibilityRole="button"`,
                `accessibilityLabel` and `accessibilityState.selected` on every
                segment. Wrapping it in a labelled group is deliberately avoided:
                on iOS a label is only announced for an *accessible* element, and
                making the wrapper accessible would collapse the segments into a
                single VoiceOver stop, hiding the very controls a user needs. */}
            <SegmentedControl
              options={UNIT_OPTIONS.map((option) => ({
                label: option.label,
                value: option.value,
              }))}
              value={unit}
              onChange={handleUnitChange}
            />
            <Text style={[styles.footnote, { color: colors.textMuted }]}>
              All data is stored in kilograms; this only changes what you see.
            </Text>
          </Card>
        </View>
      </FadeIn>

      {/* 2. Appearance ---------------------------------------------------- */}
      <FadeIn delay={STAGGER_MS * 2}>
        <View style={styles.section}>
          <SectionHeader title="Appearance" />
          <Card>
            <SegmentedControl
              options={THEME_OPTIONS.map((option) => ({
                label: option.label,
                value: option.value,
              }))}
              value={settings.themeMode}
              onChange={handleThemeChange}
            />
          </Card>
        </View>
      </FadeIn>

      {/* 3. Body map ------------------------------------------------------ */}
      <FadeIn delay={STAGGER_MS * 3}>
        <View style={styles.section}>
          <SectionHeader
            title="Body map"
            subtitle="How the muscle map is drawn and colored"
          />
          <Card padded={false}>
            {/*
              Each control keeps its own `Text` label above it instead of being
              wrapped in a labelled group. `SegmentedControl` already puts
              `accessibilityRole="button"`, a label and `accessibilityState`
              on every segment; an accessible wrapper would collapse them into a
              single VoiceOver stop and hide the very controls a user needs.
            */}
            <View style={styles.controlRow}>
              <Text style={[styles.controlLabel, { color: colors.text }]}>Figure</Text>
              <SegmentedControl
                options={FIGURE_OPTIONS.map((option) => ({
                  label: option.label,
                  value: option.value,
                }))}
                value={settings.bodyGender}
                onChange={handleFigureChange}
              />
              <Text style={[styles.controlHint, { color: colors.textMuted }]}>
                Applies to the muscle map on the Body tab.
              </Text>
            </View>
            <Divider inset={DIVIDER_INSET} />
            <View style={styles.controlRow}>
              <Text style={[styles.controlLabel, { color: colors.text }]}>
                Color by
              </Text>
              <SegmentedControl
                options={COLOR_MODE_OPTIONS.map((option) => ({
                  label: option.label,
                  value: option.value,
                }))}
                value={settings.muscleColorMode}
                onChange={handleColorModeChange}
              />
              <Text style={[styles.controlHint, { color: colors.textMuted }]}>
                Volume: warmer ember/red means more sets this week; slate means
                untrained. Recency: warmer ember/red means trained more
                recently; slate means longest ago.
              </Text>
            </View>
          </Card>
        </View>
      </FadeIn>

      {/* 4. Body ---------------------------------------------------------- */}
      {/*
        The two numbers the home screen's BMI/FFMI band needs. Each row carries
        its own `Text` label and the field carries a real `accessibilityLabel`;
        the rows are deliberately NOT wrapped in an accessible group, for the
        same reason as the Body map rows above: an accessible wrapper collapses
        the label, the field and the hint into one VoiceOver stop.
      */}
      <FadeIn delay={STAGGER_MS * 4}>
        <View style={styles.section}>
          <SectionHeader
            title="Body"
            subtitle="Used for BMI and FFMI on the home screen"
          />
          <Card padded={false}>
            <BodyMetricRow
              accessibilityLabel="Height in centimetres"
              hint="100–250 cm"
              label="Height"
              onCommit={commitHeight}
              unitSuffix="cm"
              value={settings.heightCm}
            />
            <Divider inset={DIVIDER_INSET} />
            <BodyMetricRow
              accessibilityLabel="Body fat percentage"
              hint="3–60 %"
              label="Body fat"
              onCommit={commitBodyFat}
              unitSuffix="%"
              value={settings.bodyFatPercent}
            />
          </Card>
        </View>
      </FadeIn>

      {/* 5. Training ------------------------------------------------------ */}
      <FadeIn delay={STAGGER_MS * 5}>
        <View style={styles.section}>
          <SectionHeader title="Training" />
          <Card>
            <ListRow
              subtitle="Used when a work set is completed"
              title="Default rest timer"
              value={restLabel(settings.defaultRestSeconds)}
            />
            {/* Each `Chip` is its own accessible button with a label and a
                `selected` state, so the row needs no group wrapper. */}
            <View style={styles.chipRow}>
              {REST_OPTIONS.map((seconds) => (
                <Chip
                  key={seconds}
                  label={restLabel(seconds)}
                  selected={settings.defaultRestSeconds === seconds}
                  onPress={() => {
                    handleRestChange(seconds);
                  }}
                />
              ))}
            </View>

            {/*
              Strength standards are looked up in a sex-specific table, so the
              reference sex is its own setting — deliberately independent of the
              body-map "Figure" control above, which only picks a drawing.
              The label is a plain `Text`, never an accessible wrapper around the
              control: see the note on the Units card for why.
            */}
            <Divider inset={DIVIDER_INSET} />
            <View style={styles.controlRow}>
              <View style={styles.controlHeader}>
                <Text
                  numberOfLines={2}
                  style={[styles.controlHeading, { color: colors.text }]}
                >
                  Reference for strength standards
                </Text>
                {settings.referenceSex === undefined ? null : (
                  <Pressable
                    accessibilityHint="Hides every strength tier until a reference is picked."
                    accessibilityLabel="Clear reference sex"
                    accessibilityRole="button"
                    hitSlop={spacing.sm}
                    onPress={handleReferenceSexClear}
                    style={({ pressed }) => [
                      styles.clearButton,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text style={[styles.clearLabel, { color: colors.accent }]}>
                      Clear
                    </Text>
                  </Pressable>
                )}
              </View>

              {/*
                `SegmentedControl` has no empty state: it clamps the selected
                index to the first segment when `value` matches no option, so an
                unset reference sex cannot be drawn as "nothing selected". The
                state is therefore carried in words, above the control, where it
                is also what a screen reader announces; the "Clear" button only
                appears once something is set, so the two never disagree.
              */}
              {settings.referenceSex === undefined ? (
                <Text style={[styles.controlStatus, { color: colors.textMuted }]}>
                  Not set — strength tiers are hidden.
                </Text>
              ) : null}

              <SegmentedControl
                onChange={handleReferenceSexChange}
                options={REFERENCE_SEX_OPTIONS.map((option) => ({
                  label: option.label,
                  value: option.value,
                }))}
                value={settings.referenceSex ?? REFERENCE_SEX_OPTIONS[0].value}
              />
              <Text style={[styles.controlHint, { color: colors.textMuted }]}>
                Used only for strength-standard tables. Independent of the
                body-map figure.
              </Text>
            </View>

            <Divider inset={DIVIDER_INSET} />
            <View style={styles.controlRow}>
              <Text style={[styles.controlLabel, { color: colors.text }]}>
                Measurement unit
              </Text>
              <SegmentedControl
                onChange={handleLengthUnitChange}
                options={LENGTH_OPTIONS.map((option) => ({
                  label: option.label,
                  value: option.value,
                }))}
                value={lengthUnit}
              />
              <Text style={[styles.controlHint, { color: colors.textMuted }]}>
                Display only. Measurements are always stored in centimetres.
              </Text>
            </View>
          </Card>
        </View>
      </FadeIn>

      {/* 6. Data ---------------------------------------------------------- */}
      <FadeIn delay={STAGGER_MS * 6}>
        <View style={styles.section}>
          <SectionHeader title="Data" />
          <Card padded={false}>
            <ListRow
              showChevron
              subtitle="Log your weight and follow the trend"
              title="Body weight"
              // `ListRow` renders `right` *instead of* `value`, so the icon and
              // the measurement share one trailing slot. The chevron still
              // follows, because `showChevron` is independent.
              right={
                <View style={styles.trailing}>
                  <ScaleIcon size={16} color={colors.textMuted} />
                  <Text style={[styles.trailingValue, { color: colors.textSecondary }]}>
                    {latestWeight
                      ? formatWeightWithUnit(latestWeight.weightKg, unit, 1)
                      : '—'}
                  </Text>
                </View>
              }
              onPress={() => {
                router.push('/bodyweight');
              }}
            />
            <Divider inset={DIVIDER_INSET} />
            <ListRow
              showChevron
              subtitle="Create, edit and remove movements"
              title="Exercise library"
              right={
                <View style={styles.trailing}>
                  <LibraryIcon size={16} color={colors.textMuted} />
                </View>
              }
              onPress={() => {
                router.push('/(tabs)/exercises');
              }}
            />
            <Divider inset={DIVIDER_INSET} />
            <ListRow
              showChevron
              subtitle="Back up, export or restore your training data"
              title="Backup & restore"
              right={
                <View style={styles.trailing}>
                  <DownloadIcon size={16} color={colors.textMuted} />
                </View>
              }
              onPress={() => {
                setBackupOpen(true);
              }}
            />
          </Card>
        </View>
      </FadeIn>

      {/* 7. Health -------------------------------------------------------- */}
      <FadeIn delay={STAGGER_MS * 7}>
        <View style={styles.section}>
          <SectionHeader title="Health" />
          <Card padded={false}>
            <ListRow
              subtitle="Not connected yet — sync arrives in a future version."
              title="Apple Health"
              right={
                <Switch
                  accessibilityLabel="Apple Health sync"
                  accessibilityHint="Not connected yet. Sync arrives in a future version."
                  accessibilityRole="switch"
                  accessibilityState={{ checked: settings.healthKitEnabled }}
                  ios_backgroundColor={colors.surfaceSunken}
                  onValueChange={handleHealthChange}
                  thumbColor={colors.textInverse}
                  trackColor={{ false: colors.surfaceSunken, true: colors.accent }}
                  value={settings.healthKitEnabled}
                />
              }
            />
          </Card>
          <View style={styles.healthNote}>
            <HeartIcon size={14} color={colors.textMuted} />
            <Text style={[styles.footnote, { color: colors.textMuted }]}>
              HealthKit is not integrated in this build; nothing is read from or
              written to the Health app.
            </Text>
          </View>
        </View>
      </FadeIn>

      {/* 8. Developer ----------------------------------------------------- */}
      <FadeIn delay={STAGGER_MS * 8}>
        <View style={styles.section}>
          <SectionHeader
            title="Developer"
            subtitle="Hand this app to any AI agent"
          />
          <Card
            style={[
              styles.developerCard,
              {
                backgroundColor: colors.accentMuted,
                borderColor: colors.accent,
              },
            ]}
          >
            <View style={styles.developerHeader}>
              <SparkleIcon size={20} color={colors.accent} />
              <Text style={[styles.developerTitle, { color: colors.text }]}>
                Developer export
              </Text>
            </View>
            <Text style={[styles.developerCopy, { color: colors.textSecondary }]}>
              Generates a complete handoff document with the architecture, data
              model, feature status and open TODOs — ready to paste into any AI
              agent.
            </Text>
            <Button
              fullWidth
              label="Open developer export"
              onPress={() => {
                router.push('/developer-export');
              }}
              size="md"
              style={styles.developerButton}
              variant="primary"
            />
          </Card>
        </View>
      </FadeIn>

      {/* 9. About --------------------------------------------------------- */}
      <FadeIn delay={STAGGER_MS * 9}>
        <View style={styles.section}>
          <SectionHeader title="About" />
          <Card padded={false}>
            <ListRow title="Version" value={`${version} (${buildNumber})`} />
            <Divider inset={DIVIDER_INSET} />
            <ListRow title="Platform" value="iOS" />
            <Divider inset={DIVIDER_INSET} />
            <ListRow title="Storage" value="On device only" />
          </Card>
        </View>
      </FadeIn>

      {/* Footer ---------------------------------------------------------- */}
      <Text style={[styles.footer, { color: colors.textMuted }]}>
        IronLog — no accounts, no telemetry, no network.
      </Text>

      <View style={styles.bottomSpacer} />

      <BackupSheet
        onClose={() => {
          setBackupOpen(false);
        }}
        visible={backupOpen}
      />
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
  section: {
    marginBottom: layout.sectionGap,
  },
  controlRow: {
    paddingHorizontal: layout.cardPadding,
    paddingVertical: spacing.md,
  },
  controlLabel: {
    fontSize: fontSizes.body,
    fontWeight: fontWeights.medium,
    marginBottom: spacing.sm,
  },
  controlHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  controlHeading: {
    flex: 1,
    fontSize: fontSizes.body,
    fontWeight: fontWeights.medium,
    marginRight: spacing.md,
  },
  /** The unset state of a control that has no way to draw "nothing selected". */
  controlStatus: {
    marginBottom: spacing.sm,
    fontSize: fontSizes.caption,
    lineHeight: lineHeights.tight,
    fontWeight: fontWeights.medium,
  },
  clearButton: {
    // A trailing action in a row that does not grow with it, so it reaches the
    // 44pt target itself rather than relying on `hitSlop` alone.
    minHeight: minTouchTarget,
    justifyContent: 'center',
    paddingLeft: spacing.md,
  },
  clearLabel: {
    fontSize: fontSizes.footnote,
    fontWeight: fontWeights.semibold,
  },
  pressed: {
    opacity: 0.6,
  },
  controlHint: {
    marginTop: spacing.sm,
    fontSize: fontSizes.caption,
    lineHeight: lineHeights.tight,
    fontWeight: fontWeights.regular,
  },
  metricInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  metricInput: {
    flex: 1,
    // 44pt so the field itself is the touch target; the number is right-aligned
    // against the unit suffix, which keeps the two columns vertically aligned
    // across rows.
    minHeight: minTouchTarget,
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.sm,
    textAlign: 'right',
    fontSize: fontSizes.body,
    fontWeight: fontWeights.medium,
    fontFamily: fontFamily.mono,
    ...tabularNums,
  },
  metricUnit: {
    marginLeft: spacing.xs,
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.medium,
  },
  footnote: {
    flexShrink: 1,
    marginTop: spacing.md,
    fontSize: fontSizes.caption,
    lineHeight: lineHeights.tight,
    fontWeight: fontWeights.regular,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  trailing: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  trailingValue: {
    fontSize: fontSizes.body,
    fontWeight: fontWeights.regular,
    ...tabularNums,
  },
  healthNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  developerCard: {
    borderWidth: 1,
  },
  developerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  developerTitle: {
    flex: 1,
    fontSize: fontSizes.headline,
    fontWeight: fontWeights.semibold,
  },
  developerCopy: {
    marginTop: spacing.sm,
    fontSize: fontSizes.footnote,
    lineHeight: lineHeights.normal,
    fontWeight: fontWeights.regular,
  },
  developerButton: {
    marginTop: spacing.lg,
  },
  footer: {
    marginTop: spacing.xs,
    fontSize: fontSizes.caption,
    lineHeight: lineHeights.tight,
    fontWeight: fontWeights.regular,
    textAlign: 'center',
  },
  bottomSpacer: {
    height: spacing.xxxl,
  },
});
