/**
 * Muscle balance.
 *
 * The screen that answers "where do I stand?" — four times, deliberately not
 * once. `docs/MUSCLE_BALANCE.md` is the normative definition; this file is the
 * presentation of the report `@/domain/muscleBalance` computes and
 * `useMuscleBalance()` caches. Nothing here re-derives a signal: the rows, the
 * coverage counters, the lift ratios and the waist screen arrive finished, and
 * this screen decides only what to show, in what order, and with which words.
 *
 * Sections, in order:
 *   1. header bar — back, title, an info button that opens the methodology
 *   2. coverage strip — how many of the 16 muscles carry each signal
 *   3. reference-sex prompt — the "ask once" gate of §5/§10.1
 *   4. focus — the three muscles with an `action` flag
 *   5. all muscles — one row per muscle, sortable by attention or by name
 *   6. strength vs. intermediate — each anchor lift against the median lifter
 *   7. lift relationships — the three coaching-heuristic ratios of §4
 *   8. development — the within-user 12-week trend per muscle
 *   9. size and symmetry — latest tape values, noise-checked deltas, left/right
 *  10. waist and health — a SEPARATE card, never part of a muscle ranking
 *
 * Two omissions are design decisions, not gaps (§1): there is no single 0–100
 * "balance score" (no published weighting of four signals exists) and there is
 * no absolute size norm (no validated circumference norms exist). Both absences
 * are explained in the methodology sheet rather than papered over with a number.
 *
 * Everything metric is stored in centimetres and converted here, once, at the
 * screen boundary through `@/lib/units` — a value is never printed in centimetres
 * to an inches user.
 */

import { router } from 'expo-router';
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import {
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import {
  BalanceRow,
  FocusCard,
  HowToMeasureSheet,
  SignalBar,
} from '@/components/balance';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  BackIcon,
  InfoIcon,
} from '@/components/icons';
import {
  Button,
  Card,
  Divider,
  EmptyState,
  Screen,
  SectionHeader,
  SegmentedControl,
  Sheet,
} from '@/components/ui';
import type { SegmentedControlOption } from '@/components/ui';
import { GIRTH_SITES } from '@/domain/girth';
import type { WaistBand } from '@/domain/girth';
import type {
  DevelopmentStatus,
  LiftRatioRow,
  MuscleBalanceReport,
  MuscleBalanceRow,
  MuscleBalanceStatus,
  MuscleDevelopment,
  MuscleGirth,
  WaistSummary,
} from '@/domain/muscleBalance';
import { MUSCLES, type MuscleSlug } from '@/domain/muscles';
import { TIER_LABELS } from '@/domain/strengthStandards';
import type { LiftKey, StrengthTier } from '@/domain/strengthStandards';
import type { GirthSite } from '@/domain/types';
import {
  emptyMuscleBalanceReport,
  useMuscleBalance,
  useSettings,
} from '@/features';
import {
  displayLengthFromCm,
  formatLengthWithUnit,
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
  type ThemeColors,
} from '@/theme';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Size of the two header buttons and the icon between them, in points. */
const HEADER_ICON_SIZE = 18;

/** The sort modes of the full muscle list, in display order. */
const SORT_OPTIONS: SegmentedControlOption[] = [
  { label: 'Attention', value: 'attention' },
  { label: 'Name', value: 'name' },
];

/** The value `SegmentedControl` reports for "show what needs attention first". */
const SORT_ATTENTION = 'attention';

/**
 * Rank of each verdict for the attention sort (§4). A muscle with an `action`
 * flag leads; a muscle that is fine follows; an unmeasured muscle is last,
 * because "no data" is not a problem to fix, it is a gap in the log.
 */
const STATUS_ORDER: Record<MuscleBalanceStatus, number> = {
  lagging: 0,
  'on-track': 1,
  strong: 2,
  'no-data': 3,
};

/** The 16 scored muscles, from the taxonomy rather than from a literal. */
const MUSCLE_COUNT = MUSCLES.length;

/** §3.1 step 5: `percentOfIntermediate` is capped at this, so the bar is too. */
const STRENGTH_BAR_CAP = 250;

/** Where 100 % of intermediate sits on that bar — the marker. */
const INTERMEDIATE_MARKER = 100 / STRENGTH_BAR_CAP;

/** §2.6: a left/right difference at or above this is a notable asymmetry. */
const SIDE_IMBALANCE_CM = 1;

/** §2.5: waist-to-height at or above 0.5 is the screening flag. */
const WAIST_TO_HEIGHT_FLAG = 0.5;

/** A change below this magnitude is rounding noise, not a direction. */
const NOISE_FLOOR = 0.05;

/** The window the size trend is described with, in the card's own words. */
const SIZE_TREND_LABEL = '12-week Δ';

/** The middle-dot separator between the figures of one meta line. */
const SEPARATOR = '·';

/** Site labels, keyed the way the report keys girth. */
const SITE_LABELS: ReadonlyMap<GirthSite, string> = new Map(
  GIRTH_SITES.map((definition): [GirthSite, string] => [
    definition.site,
    definition.label,
  ]),
);

/** Which sites report a left and a right value (§2.4). */
const PAIRED_SITES: ReadonlySet<GirthSite> = new Set(
  GIRTH_SITES.filter((definition) => definition.paired).map(
    (definition) => definition.site,
  ),
);

/** The status word of §3.3, as it is printed next to the arrow. */
const STATUS_WORDS: Record<DevelopmentStatus, string> = {
  fast: 'Fast',
  steady: 'Steady',
  stable: 'Stable',
  declining: 'Declining',
};

/** The verdict of a lift ratio, in the "may be" register of §4. */
const RATIO_VERDICT_LABELS: Record<LiftRatioRow['verdict'], string> = {
  below: 'may lag',
  inside: 'balanced',
  above: 'relatively strong',
};

/** The WHO waist band (§2.5), worded as a reference and not as a verdict. */
const WAIST_BAND_WORDS: Record<WaistBand, string> = {
  low: 'below the WHO threshold',
  increased: 'increased',
  substantiallyIncreased: 'substantially increased',
};

/** §5: the two reference tables. */
const REFERENCE_SEX_OPTIONS: readonly ('male' | 'female')[] = ['male', 'female'];

// --- Empty-state copy -------------------------------------------------------
// One sentence each, naming the missing input rather than saying "no data".

const STRENGTH_EMPTY =
  'Log a bench, squat, deadlift, press or row to unlock strength tiers.';
const RATIO_EMPTY = 'Needs both lifts of a pair logged in the last 90 days.';
const DEVELOPMENT_EMPTY =
  'Needs at least six weeks of history in two halves.';
const COVERAGE_NOTE =
  'Strength needs a bodyweight and an anchor lift; size needs tape measurements.';
const WAIST_NOTE = 'Waist is fat and visceral mass, not a muscle score.';

// --- Methodology sheet copy -------------------------------------------------

/** What each of the four signals actually measures (§3). */
const SIGNAL_EXPLANATIONS: readonly { term: string; text: string }[] = [
  {
    term: 'Strength',
    text: 'Your best estimated one-rep max on five anchor lifts, as a share of bodyweight and of community strength standards. Seven of the sixteen muscles have a standard; the rest say so instead of guessing.',
  },
  {
    term: 'Volume',
    text: 'Completed, non-warmup sets over the last four weeks. A muscle you drive counts fully, one you assist counts half.',
  },
  {
    term: 'Development',
    text: 'A strength trend over twelve weeks, split into two halves and ranked inside your own log. It is a trend, not a growth measurement.',
  },
  {
    term: 'Size',
    text: 'Optional tape measurements: the latest value, the change measured against tape error, and the left/right difference.',
  },
];

/** The volume bands of §2.2, as the sheet states them. */
const VOLUME_BAND_LINES: readonly { range: string; rating: string }[] = [
  { range: '0 sets', rating: 'no data' },
  { range: '1–3.9', rating: 'minimal' },
  { range: '4–9.9', rating: 'low' },
  { range: '10–20', rating: 'productive' },
  { range: 'above 20', rating: 'high' },
];

/** The honesty note about circumference norms (§2.7). */
const NO_NORMS_NOTE =
  'There are no validated circumference norms for a general population, so the size card shows trend and symmetry and never a target in centimetres.';

/** The position of the whole feature (§1). */
const NOT_MEDICAL_NOTE =
  'An estimate and a reference point, not medical advice. The flags describe your log, not your health.';

/** Where the normative definition lives. Plain text: the app cannot open it. */
const DOCS_NOTE = 'docs/MUSCLE_BALANCE.md';

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

/** Absolute value of a finite number; anything else reads as 0. */
function magnitude(value: number): number {
  return Number.isFinite(value) ? Math.abs(value) : 0;
}

/** Up to one decimal without a trailing ".0": 11.2 → "11.2", 11 → "11". */
function trimDecimal(value: number): string {
  const rounded = Math.round(magnitude(value) * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

/**
 * A ratio to at least two decimals, dropping only a redundant trailing zero:
 * `0.840` → "0.84", `0.467` → "0.467", `0.900` → "0.90".
 *
 * Two decimals is the floor a waist ratio is worth reading at; the third is
 * kept when it is not noise, because §7 pins waist-to-height at 0.467.
 */
function ratioText(value: number): string {
  const fixed = (Number.isFinite(value) ? value : 0).toFixed(3);
  const trimmed = fixed.endsWith('0') ? fixed.slice(0, -1) : fixed;
  return trimmed.endsWith('.') ? `${trimmed}0` : trimmed;
}

/** A reference band as "0.60–0.70", exactly as §4 tabulates it. */
function bandText(band: readonly [number, number]): string {
  return `${band[0].toFixed(2)}–${band[1].toFixed(2)}`;
}

/** `+` / `-` / `''` for a change, so the sign is never inferred by the reader. */
function changeSign(value: number): string {
  if (value > 0) return '+';
  if (value < 0) return '-';
  return '';
}

/**
 * The visible form of one development trend.
 *
 * The unit follows `basis` and never a guess: a `strength` trend is a
 * percentage of estimated 1RM, a `girth` trend is a centimetre delta. Printing
 * a size change as a percentage would misdescribe what was measured.
 */
function developmentChangeText(
  development: MuscleDevelopment,
  unit: LengthUnit,
): string {
  const amount = magnitude(development.changePct);
  const formatted =
    development.basis === 'girth'
      ? formatLengthWithUnit(amount, unit)
      : `${amount.toFixed(1)} %`;
  return `${changeSign(development.changePct)}${formatted}`;
}

/**
 * The spoken form of the same trend, e.g. "strength change plus 11.2 percent".
 *
 * A change inside the noise floor is spoken as "unchanged" rather than
 * "plus 0.0 percent": the arrow is not drawn for it either, and reading out a
 * direction the eye cannot see would be a second, invisible claim.
 */
function spokenDevelopment(
  development: MuscleDevelopment,
  unit: LengthUnit,
): string {
  const word = development.basis === 'girth' ? 'size change' : 'strength change';
  const amount = magnitude(development.changePct);
  if (amount < NOISE_FLOOR) return `${word} unchanged`;
  const formatted =
    development.basis === 'girth'
      ? formatLengthWithUnit(amount, unit)
      : `${amount.toFixed(1)} percent`;
  return `${word} ${development.changePct > 0 ? 'plus' : 'minus'} ${formatted}`;
}

/**
 * True when the log holds nothing this screen can show.
 *
 * Derived from the report rather than from a second `useHistory()` /
 * `useMeasurements()` read: the balance hook already reads sessions, exercises,
 * body weight and measurements once per data version, and a second independent
 * read on the same screen would double the storage round trips
 * (`docs/MUSCLE_BALANCE.md` §8). Every reading those inputs produce surfaces as
 * one of the four signals below, so "all four are silent" is the same condition
 * as "nothing logged" — including a log whose only sessions are older than
 * every analysis window, where this screen genuinely has nothing to say.
 */
function isLogEmpty(report: MuscleBalanceReport): boolean {
  if (report.liftRatios.length > 0 || report.waist !== undefined) return false;
  return !report.rows.some(
    (row) =>
      row.strength !== undefined ||
      row.development !== undefined ||
      row.girth !== undefined ||
      row.volume.avgWeeklySets > 0,
  );
}

/** Rows that carry a tape measurement, narrowed so `girth` needs no guard. */
function withGirth(
  row: MuscleBalanceRow,
): row is MuscleBalanceRow & { girth: MuscleGirth } {
  return row.girth !== undefined;
}

/** Rows that carry a development trend, narrowed so `development` needs no guard. */
function withDevelopment(
  row: MuscleBalanceRow,
): row is MuscleBalanceRow & { development: MuscleDevelopment } {
  return row.development !== undefined;
}

/** Ink and tint of a lift-ratio verdict. Only the extremes are tinted. */
function verdictTone(
  verdict: LiftRatioRow['verdict'],
  colors: ThemeColors,
): { background: string; text: string } {
  switch (verdict) {
    case 'below':
      return { background: colors.surfaceElevated, text: colors.warning };
    case 'inside':
      return { background: colors.surfaceElevated, text: colors.textSecondary };
    case 'above':
      return { background: colors.accentMuted, text: colors.accent };
  }
}

/** One anchor lift reduced to what the strength section draws. */
interface LiftStanding {
  liftKey: LiftKey;
  liftName: string;
  /** §3.1 step 5 value, already capped at 250. */
  percent: number;
  tier: StrengthTier;
}

/** The rows and sentences of the separate waist card. */
function waistBandSentence(waist: WaistSummary): string {
  const sentences: string[] = [];
  if (waist.waistBand !== undefined) {
    sentences.push(`Waist circumference is ${WAIST_BAND_WORDS[waist.waistBand]}.`);
  }
  if (waist.waistToHipElevated !== undefined) {
    sentences.push(
      `Waist-to-hip is ${
        waist.waistToHipElevated ? 'at or above' : 'below'
      } the WHO threshold.`,
    );
  }
  if (waist.waistToHeight !== undefined) {
    sentences.push(
      `Waist-to-height is ${
        waist.waistToHeight >= WAIST_TO_HEIGHT_FLAG ? 'at or above' : 'below'
      } the ${WAIST_TO_HEIGHT_FLAG} screening flag.`,
    );
  }
  return sentences.join(' ');
}

// ---------------------------------------------------------------------------
// Presentational pieces
// ---------------------------------------------------------------------------

interface HeaderBarProps {
  title: string;
  onBack: () => void;
  onInfo: () => void;
}

/**
 * The screen's own header row: back, a centred label and the info button that
 * opens the methodology. Same construction as `app/muscle/[slug].tsx`, so the
 * two screens share a header rhythm.
 */
function HeaderBar({ title, onBack, onInfo }: HeaderBarProps) {
  const theme = useTheme();
  const { colors } = theme;

  return (
    <View style={styles.header}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Go back"
        hitSlop={spacing.md}
        onPress={onBack}
        style={({ pressed }) => [
          styles.iconButton,
          { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
          pressed && styles.pressed,
        ]}
      >
        <BackIcon size={HEADER_ICON_SIZE} color={colors.text} />
      </Pressable>

      <Text
        accessibilityRole="header"
        numberOfLines={1}
        style={[styles.headerTitle, { color: colors.text }]}
      >
        {title}
      </Text>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="How muscle balance is measured"
        hitSlop={spacing.md}
        onPress={onInfo}
        style={({ pressed }) => [
          styles.iconButton,
          { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
          pressed && styles.pressed,
        ]}
      >
        <InfoIcon size={HEADER_ICON_SIZE} color={colors.text} />
      </Pressable>
    </View>
  );
}

interface CoverageBlockProps {
  label: string;
  count: number;
}

/** One of the three coverage figures: a label, "N/16" and a thin meter. */
function CoverageBlock({ label, count }: CoverageBlockProps) {
  const theme = useTheme();
  const { colors } = theme;

  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={`${label} coverage, ${count} of ${MUSCLE_COUNT} muscles`}
      style={styles.coverageBlock}
    >
      <Text
        numberOfLines={1}
        style={[styles.coverageLabel, { color: colors.textMuted }]}
      >
        {label}
      </Text>
      <Text style={[styles.coverageValue, { color: colors.text }]}>
        {`${count}/${MUSCLE_COUNT}`}
      </Text>
      <SignalBar
        accessibilityLabel={`${label} coverage`}
        height={4}
        tone="neutral"
        value={count / MUSCLE_COUNT}
      />
    </View>
  );
}

interface MetricProps {
  label: string;
  value: string;
}

/** One labelled figure of the waist card. */
function Metric({ label, value }: MetricProps) {
  const theme = useTheme();
  const { colors } = theme;

  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={`${label}: ${value}`}
      style={styles.metric}
    >
      <Text
        numberOfLines={1}
        style={[styles.metricLabel, { color: colors.textMuted }]}
      >
        {label}
      </Text>
      <Text style={[styles.metricValue, { color: colors.text }]}>{value}</Text>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Screen
// ---------------------------------------------------------------------------

/**
 * Muscle balance: the whole report of §3 and §4, section by section.
 *
 * Pull-to-refresh re-reads storage through `reload()`; every other update
 * arrives on its own because the hook recomputes when the data version or one
 * of the settings the report reads changes.
 */
export default function MuscleBalanceScreen() {
  const theme = useTheme();
  const { colors } = theme;

  const { report, loading, reload } = useMuscleBalance();
  const { settings, setReferenceSex } = useSettings();

  /** Display unit for every length on this screen. Storage stays metric. */
  const unit: LengthUnit = settings.lengthUnit ?? 'cm';

  const [sortMode, setSortMode] = useState<string>(SORT_ATTENTION);
  const [promptDismissed, setPromptDismissed] = useState(false);
  const [methodologyOpen, setMethodologyOpen] = useState(false);
  const [measureOpen, setMeasureOpen] = useState(false);

  /**
   * The hook hands out this exact frozen singleton until the first read
   * settles. Telling that placeholder apart from a genuinely all-empty report
   * is what keeps the empty states from flashing on the very first frame.
   */
  const settled = report !== emptyMuscleBalanceReport();

  const logEmpty = settled && isLogEmpty(report);

  // ---- Header ------------------------------------------------------------
  const goBack = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace('/(tabs)/stats');
  }, []);

  const openMethodology = useCallback(() => {
    setMethodologyOpen(true);
  }, []);

  const closeMethodology = useCallback(() => {
    setMethodologyOpen(false);
  }, []);

  // ---- Navigation --------------------------------------------------------
  const openMuscle = useCallback((slug: MuscleSlug) => {
    router.push({ pathname: '/muscle/[slug]', params: { slug } });
  }, []);

  const openExercisePicker = useCallback(() => {
    router.push('/exercise-picker');
  }, []);

  const openMeasurements = useCallback(() => {
    router.push('/measurements');
  }, []);

  const openMeasureSheet = useCallback(() => {
    setMeasureOpen(true);
  }, []);

  const closeMeasureSheet = useCallback(() => {
    setMeasureOpen(false);
  }, []);

  // ---- Reference sex (§5, §10.1) -----------------------------------------
  /**
   * Stores the reference sex the strength tables are looked up in. Deliberately
   * its own setting: `bodyGender` picks the body-map silhouette, and reusing it
   * here would silently re-rate every strength score when the figure changes.
   */
  const handleReferenceSex = useCallback(
    (sex: 'male' | 'female') => {
      setReferenceSex(sex).catch((error: unknown) => {
        console.warn('[IronLog] Failed to store the reference sex.', error);
      });
    },
    [setReferenceSex],
  );

  /**
   * "Not now" dismisses the prompt for this visit only. Nothing is persisted:
   * the app asks once per screen opening and never guesses an answer.
   */
  const handleDismissPrompt = useCallback(() => {
    setPromptDismissed(true);
  }, []);

  // ---- Derived lists -----------------------------------------------------
  const focusRows = useMemo(
    () =>
      report.rows.filter((row) =>
        row.flags.some((flag) => flag.severity === 'action'),
      ),
    [report],
  );

  const focusSlugSet = useMemo(
    () => new Set(focusRows.slice(0, 3).map((r) => r.slug)),
    [focusRows],
  );

  const sortedRows = useMemo(() => {
    if (sortMode !== SORT_ATTENTION) return report.rows;
    // Exclude muscles already highlighted directly above in Focus so they do not
    // duplicate back-to-back; the Name tab always lists all 16 muscles.
    const remaining = report.rows.filter((row) => !focusSlugSet.has(row.slug));
    // `sort` is stable, so muscles of equal rank keep their MUSCLES order.
    return [...remaining].sort(
      (a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status],
    );
  }, [report, sortMode, focusSlugSet]);

  /**
   * The anchor lifts, one row each.
   *
   * A lift is credited to every muscle it drives as a primary target (§3.1 step
   * 7), so three muscles can carry the same Deadlift rating. The section is
   * about lifts, so the rows are collapsed by lift and the highest percentage
   * wins — the same rule the per-muscle reduction uses.
   */
  const strengthRows = useMemo<LiftStanding[]>(() => {
    const byLift = new Map<LiftKey, LiftStanding>();
    for (const row of report.rows) {
      const strength = row.strength;
      if (strength === undefined) continue;
      const previous = byLift.get(strength.liftKey);
      if (
        previous !== undefined &&
        previous.percent >= strength.percentOfIntermediate
      ) {
        continue;
      }
      byLift.set(strength.liftKey, {
        liftKey: strength.liftKey,
        liftName: strength.liftName,
        percent: strength.percentOfIntermediate,
        tier: strength.tier,
      });
    }
    return Array.from(byLift.values()).sort((a, b) => b.percent - a.percent);
  }, [report]);

  const developmentRows = useMemo(
    () =>
      report.rows
        .filter(withDevelopment)
        .sort((a, b) => b.development.changePct - a.development.changePct),
    [report],
  );

  const girthRows = useMemo(() => report.rows.filter(withGirth), [report]);

  const coverageBlocks = useMemo(
    () => [
      { key: 'strength', label: 'Strength', count: report.coverage.strength },
      { key: 'volume', label: 'Volume', count: report.coverage.volume },
      { key: 'size', label: 'Size', count: report.coverage.size },
    ],
    [report],
  );

  const waist = report.waist;
  /** The WHO reference sentences, empty when there is no ratio to describe. */
  const waistSentence = waist === undefined ? '' : waistBandSentence(waist);

  // ---- Handlers ----------------------------------------------------------
  const handleRefresh = useCallback(() => {
    void reload();
  }, [reload]);

  const handleSortChange = useCallback((next: string) => {
    setSortMode(next);
  }, []);

  const showPrompt = settled && !report.hasReferenceSex && !promptDismissed;

  return (
    <Screen
      edges={['top', 'bottom']}
      refreshControl={
        <RefreshControl
          refreshing={loading}
          onRefresh={handleRefresh}
          tintColor={colors.accent}
        />
      }
    >
      {/* 1. Header -------------------------------------------------------- */}
      <HeaderBar
        onBack={goBack}
        onInfo={openMethodology}
        title="Muscle balance"
      />

      {/* 2. Coverage strip ------------------------------------------------- */}
      <View style={styles.section}>
        <Card>
          <View style={styles.coverageRow}>
            {coverageBlocks.map((block) => (
              <CoverageBlock
                key={block.key}
                count={block.count}
                label={block.label}
              />
            ))}
          </View>
          <Text style={[styles.coverageNote, { color: colors.textMuted }]}>
            {COVERAGE_NOTE}
          </Text>
        </Card>
      </View>

      {/* 3. Reference sex -------------------------------------------------- */}
      {showPrompt ? (
        <View style={styles.section}>
          <Card style={{ borderColor: colors.accent }}>
            <Text
              accessibilityRole="header"
              style={[styles.promptTitle, { color: colors.text }]}
            >
              Pick a reference
            </Text>
            <Text style={[styles.promptBody, { color: colors.textSecondary }]}>
              Strength standards differ by sex. Pick a reference to unlock
              strength tiers.
            </Text>
            <View style={styles.promptActions}>
              {REFERENCE_SEX_OPTIONS.map((sex) => (
                <Button
                  key={sex}
                  label={sex === 'male' ? 'Male' : 'Female'}
                  onPress={() => {
                    handleReferenceSex(sex);
                  }}
                  size="md"
                  style={styles.promptButton}
                  variant="secondary"
                />
              ))}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Not now, continue without strength tiers"
              hitSlop={spacing.sm}
              onPress={handleDismissPrompt}
              style={({ pressed }) => [
                styles.promptDismiss,
                pressed && styles.pressed,
              ]}
            >
              <Text
                style={[styles.promptDismissLabel, { color: colors.textMuted }]}
              >
                Not now
              </Text>
            </Pressable>
          </Card>
        </View>
      ) : null}

      {/* Whole-screen empty state ------------------------------------------
          Replaces every section below, but never the coverage strip above or
          the reference-sex prompt: those two explain what the screen will need
          once something is logged. */}
      {logEmpty ? (
        <View style={styles.section}>
          <Card>
            <Text
              accessibilityRole="header"
              style={[styles.emptyTitle, { color: colors.text }]}
            >
              Nothing logged yet
            </Text>
            <Text style={[styles.emptyMessage, { color: colors.textSecondary }]}>
              Log a workout or take your measurements to see where you stand.
            </Text>
            <View style={styles.emptyActions}>
              <Button
                fullWidth
                label="Add exercise"
                onPress={openExercisePicker}
                size="lg"
                variant="primary"
              />
              <Button
                fullWidth
                label="Add measurements"
                onPress={openMeasurements}
                size="lg"
                variant="secondary"
              />
            </View>
          </Card>
        </View>
      ) : null}

      {logEmpty ? null : (
        <>
          {/* Coverage explanation */}
          <Text style={[styles.coverageCaption, { color: colors.textMuted }]}>
            Counts above show how many of 16 muscles have logged data for each signal (not how many are in target range).
          </Text>

          {/* 4. Focus ----------------------------------------------------- */}
          <View style={styles.section}>
            <SectionHeader
              subtitle="Muscles with an action flag"
              title="Focus"
            />
            <FocusCard onPress={openMuscle} rows={focusRows} unit={unit} />
          </View>

          {/* 5. All muscles ----------------------------------------------- */}
          <View style={styles.section}>
            <SectionHeader
              title="All muscles"
              subtitle={
                sortMode === SORT_ATTENTION && focusSlugSet.size > 0
                  ? 'Remaining muscles by attention (Focus shown above)'
                  : 'All 16 muscles · 4-wk avg volume'
              }
            />
            <SegmentedControl
              onChange={handleSortChange}
              options={SORT_OPTIONS}
              value={sortMode}
            />
            <View style={styles.listCard}>
              <Card padded={false}>
                {sortedRows.map((row, index) => (
                  <View key={row.slug}>
                    {/* Inset so the rule starts at the name, matching every
                        other inset divider in the app. */}
                    {index > 0 ? <Divider inset={layout.cardPadding} /> : null}
                    <BalanceRow onPress={openMuscle} row={row} unit={unit} />
                  </View>
                ))}
              </Card>
            </View>
          </View>

          {/* 6. Strength vs. intermediate --------------------------------- */}
          <View style={styles.section}>
            <SectionHeader
              subtitle="How far each lift is from the intermediate standard"
              title="Strength vs. intermediate"
            />
            {strengthRows.length === 0 ? (
              <Text style={[styles.mutedNote, { color: colors.textMuted }]}>
                {STRENGTH_EMPTY}
              </Text>
            ) : (
              <Card padded={false}>
                {strengthRows.map((lift, index) => {
                  const percent = trimDecimal(lift.percent);
                  const tier = TIER_LABELS[lift.tier];
                  return (
                    <View key={lift.liftKey}>
                      {index > 0 ? <Divider inset={layout.cardPadding} /> : null}
                      <View
                        accessible
                        accessibilityRole="text"
                        accessibilityLabel={`${lift.liftName}, ${percent} percent of intermediate, ${tier}`}
                        style={styles.liftRow}
                      >
                        <View style={styles.rowBetween}>
                          <Text
                            numberOfLines={1}
                            style={[styles.liftName, { color: colors.text }]}
                          >
                            {lift.liftName}
                          </Text>
                          <Text
                            style={[styles.liftPercent, { color: colors.text }]}
                          >
                            {`${percent} %`}
                          </Text>
                        </View>
                        <View style={styles.liftMeterRow}>
                          <View style={styles.liftMeter}>
                            <SignalBar
                              accessibilityLabel={`${percent} percent of intermediate`}
                              marker={INTERMEDIATE_MARKER}
                              tone={lift.percent >= 100 ? 'good' : 'neutral'}
                              value={Math.min(1, lift.percent / STRENGTH_BAR_CAP)}
                            />
                          </View>
                          <Text
                            numberOfLines={1}
                            style={[styles.liftTier, { color: colors.textMuted }]}
                          >
                            {tier}
                          </Text>
                        </View>
                      </View>
                    </View>
                  );
                })}
              </Card>
            )}
          </View>

          {/* 7. Lift relationships ---------------------------------------- */}
          <View style={styles.section}>
            <SectionHeader title="Lift relationships" />
            <Text style={[styles.caption, { color: colors.textMuted }]}>
              Coaching heuristic, not a rule.
            </Text>
            {report.liftRatios.length === 0 ? (
              <Text style={[styles.mutedNote, { color: colors.textMuted }]}>
                {RATIO_EMPTY}
              </Text>
            ) : (
              <Card padded={false}>
                {report.liftRatios.map((ratio, index) => {
                  const tone = verdictTone(ratio.verdict, colors);
                  const verdict = RATIO_VERDICT_LABELS[ratio.verdict];
                  const band = bandText(ratio.band);
                  return (
                    <View key={ratio.key}>
                      {index > 0 ? <Divider inset={layout.cardPadding} /> : null}
                      <View
                        accessible
                        accessibilityRole="text"
                        accessibilityLabel={`${ratio.label}, ${ratio.ratio.toFixed(
                          2,
                        )}, band ${band}, ${verdict}`}
                        style={styles.ratioRow}
                      >
                        <View style={styles.ratioText}>
                          <Text
                            numberOfLines={1}
                            style={[styles.ratioLabel, { color: colors.text }]}
                          >
                            {ratio.label}
                          </Text>
                          <Text
                            style={[styles.ratioBand, { color: colors.textMuted }]}
                          >
                            {`Band ${band}`}
                          </Text>
                        </View>
                        <Text
                          style={[styles.ratioValue, { color: colors.text }]}
                        >
                          {ratio.ratio.toFixed(2)}
                        </Text>
                        <View
                          style={[
                            styles.verdictChip,
                            { backgroundColor: tone.background },
                          ]}
                        >
                          <Text
                            style={[styles.verdictLabel, { color: tone.text }]}
                          >
                            {verdict}
                          </Text>
                        </View>
                      </View>
                    </View>
                  );
                })}
              </Card>
            )}
          </View>

          {/* 8. Development ----------------------------------------------- */}
          <View style={styles.section}>
            <SectionHeader title="Development" />
            {developmentRows.length === 0 ? (
              <Text style={[styles.mutedNote, { color: colors.textMuted }]}>
                {DEVELOPMENT_EMPTY}
              </Text>
            ) : (
              <Card padded={false}>
                {developmentRows.map((row, index) => {
                  const development = row.development;
                  const change = developmentChangeText(development, unit);
                  const direction =
                    magnitude(development.changePct) < NOISE_FLOOR
                      ? 'flat'
                      : development.changePct > 0
                        ? 'up'
                        : 'down';
                  const arrowColor =
                    direction === 'up'
                      ? colors.success
                      : direction === 'down'
                        ? colors.danger
                        : colors.textMuted;
                  const status = STATUS_WORDS[development.status];
                  return (
                    <View key={row.slug}>
                      {index > 0 ? <Divider inset={layout.cardPadding} /> : null}
                      <View
                        accessible
                        accessibilityRole="text"
                        accessibilityLabel={`${row.name}, ${spokenDevelopment(
                          development,
                          unit,
                        )}, ${status}`}
                        style={styles.developmentRow}
                      >
                        <Text
                          numberOfLines={1}
                          style={[styles.developmentName, { color: colors.text }]}
                        >
                          {row.name}
                        </Text>
                        <Text
                          style={[
                            styles.developmentChange,
                            { color: arrowColor },
                          ]}
                        >
                          {change}
                        </Text>
                        {direction === 'up' ? (
                          <ArrowUpIcon size={14} color={arrowColor} />
                        ) : direction === 'down' ? (
                          <ArrowDownIcon size={14} color={arrowColor} />
                        ) : null}
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.developmentStatus,
                            { color: colors.textSecondary },
                          ]}
                        >
                          {status}
                        </Text>
                      </View>
                    </View>
                  );
                })}
              </Card>
            )}
          </View>

          {/* 9. Size and symmetry ----------------------------------------- */}
          <View style={styles.section}>
            <SectionHeader
              action={{ label: 'How to measure', onPress: openMeasureSheet }}
              title="Size and symmetry"
            />
            {girthRows.length === 0 ? (
              <EmptyState
                actionLabel="Add measurements"
                message="Take a few tape readings to see size, trend and left/right symmetry next to the training signals."
                onAction={openMeasurements}
                title="No measurements yet"
              />
            ) : (
              <Card padded={false}>
                {girthRows.map((row, index) => {
                  const girth = row.girth;
                  const siteLabel = SITE_LABELS.get(girth.site) ?? row.name;
                  const last = formatLengthWithUnit(girth.lastCm, unit);

                  /** Figures for the meta line, each already unit-converted. */
                  const metaItems: { key: string; node: ReactNode }[] = [];

                  if (
                    PAIRED_SITES.has(girth.site) &&
                    girth.leftCm !== undefined &&
                    girth.rightCm !== undefined
                  ) {
                    const left = displayLengthFromCm(
                      girth.leftCm,
                      unit,
                    ).toFixed(1);
                    const right = displayLengthFromCm(
                      girth.rightCm,
                      unit,
                    ).toFixed(1);
                    metaItems.push({
                      key: 'sides',
                      node: (
                        <Text
                          style={[styles.metaText, { color: colors.textMuted }]}
                        >
                          {`L ${left} ${SEPARATOR} R ${right}`}
                        </Text>
                      ),
                    });

                    if (girth.deltaLrCm !== undefined) {
                      const imbalance = girth.deltaLrCm >= SIDE_IMBALANCE_CM;
                      const difference = displayLengthFromCm(
                        girth.deltaLrCm,
                        unit,
                      ).toFixed(1);
                      metaItems.push({
                        key: 'difference',
                        node: (
                          <Text
                            style={[
                              styles.metaText,
                              imbalance && styles.metaTextStrong,
                              {
                                color: imbalance
                                  ? colors.danger
                                  : colors.textMuted,
                              },
                            ]}
                          >
                            {`Δ ${difference} ${unit}`}
                          </Text>
                        ),
                      });
                    }
                  }

                  if (girth.deltaCm !== undefined) {
                    metaItems.push({
                      key: 'trend',
                      node: (
                        <Text
                          style={[styles.metaText, { color: colors.textMuted }]}
                        >
                          {`${SIZE_TREND_LABEL} ${changeSign(girth.deltaCm)}${formatLengthWithUnit(
                            magnitude(girth.deltaCm),
                            unit,
                          )}`}
                        </Text>
                      ),
                    });
                  }

                  const spoken = [
                    siteLabel,
                    last,
                    ...(girth.deltaLrCm === undefined
                      ? []
                      : [
                          `left to right difference ${displayLengthFromCm(
                            girth.deltaLrCm,
                            unit,
                          ).toFixed(1)} ${unit}`,
                        ]),
                    ...(girth.deltaCm === undefined
                      ? []
                      : [
                          `${SIZE_TREND_LABEL} ${changeSign(girth.deltaCm)}${formatLengthWithUnit(
                            magnitude(girth.deltaCm),
                            unit,
                          )}`,
                        ]),
                  ].join(', ');

                  return (
                    <View key={row.slug}>
                      {index > 0 ? <Divider inset={layout.cardPadding} /> : null}
                      <View
                        accessible
                        accessibilityRole="text"
                        accessibilityLabel={spoken}
                        style={styles.sizeRow}
                      >
                        <View style={styles.rowBetween}>
                          <Text
                            numberOfLines={1}
                            style={[styles.sizeLabel, { color: colors.text }]}
                          >
                            {siteLabel}
                          </Text>
                          <Text
                            style={[styles.sizeValue, { color: colors.text }]}
                          >
                            {last}
                          </Text>
                        </View>
                        {metaItems.length === 0 ? null : (
                          <View style={styles.metaRow}>
                            {metaItems.map((item, itemIndex) => (
                              <View key={item.key} style={styles.metaItem}>
                                {itemIndex > 0 ? (
                                  <Text
                                    style={[
                                      styles.metaSeparator,
                                      { color: colors.textMuted },
                                    ]}
                                  >
                                    {SEPARATOR}
                                  </Text>
                                ) : null}
                                {item.node}
                              </View>
                            ))}
                          </View>
                        )}
                      </View>
                    </View>
                  );
                })}
              </Card>
            )}
          </View>

          {/* 10. Waist and health ----------------------------------------- */}
          {waist === undefined ? null : (
            <View style={styles.section}>
              <Card>
                <SectionHeader title="Waist and health" />
                <View style={styles.metricGrid}>
                  <Metric
                    label="Waist"
                    value={
                      waist.waistCm === undefined
                        ? '—'
                        : formatLengthWithUnit(waist.waistCm, unit)
                    }
                  />
                  <Metric
                    label="Hips"
                    value={
                      waist.hipsCm === undefined
                        ? '—'
                        : formatLengthWithUnit(waist.hipsCm, unit)
                    }
                  />
                  <Metric
                    label="Waist-to-hip"
                    value={
                      waist.waistToHip === undefined
                        ? '—'
                        : ratioText(waist.waistToHip)
                    }
                  />
                  <Metric
                    label="Waist-to-height"
                    value={
                      waist.waistToHeight === undefined
                        ? '—'
                        : ratioText(waist.waistToHeight)
                    }
                  />
                </View>
                {waistSentence === '' ? null : (
                  <Text
                    style={[styles.waistBand, { color: colors.textSecondary }]}
                  >
                    {waistSentence}
                  </Text>
                )}
                <Text style={[styles.waistNote, { color: colors.textMuted }]}>
                  {WAIST_NOTE}
                </Text>
              </Card>
            </View>
          )}
        </>
      )}

      <View style={styles.bottomSpacer} />

      {/* Sheets ------------------------------------------------------------ */}
      <HowToMeasureSheet onClose={closeMeasureSheet} visible={measureOpen} />

      <Sheet
        onClose={closeMethodology}
        title="How muscle balance works"
        visible={methodologyOpen}
      >
        <Text
          accessibilityRole="header"
          style={[styles.sheetHeader, { color: colors.textSecondary }]}
        >
          Four signals
        </Text>
        {SIGNAL_EXPLANATIONS.map((entry) => (
          <View
            key={entry.term}
            accessible
            accessibilityRole="text"
            accessibilityLabel={`${entry.term}. ${entry.text}`}
            style={styles.sheetRow}
          >
            <Text style={[styles.sheetTerm, { color: colors.text }]}>
              {entry.term}
            </Text>
            <Text style={[styles.sheetText, { color: colors.textSecondary }]}>
              {entry.text}
            </Text>
          </View>
        ))}

        <Text
          accessibilityRole="header"
          style={[
            styles.sheetHeader,
            styles.sheetHeaderSpaced,
            { color: colors.textSecondary },
          ]}
        >
          Volume bands
        </Text>
        <View
          style={[
            styles.sheetTable,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          {VOLUME_BAND_LINES.map((line, index) => (
            <View
              key={line.range}
              accessible
              accessibilityRole="text"
              accessibilityLabel={`${line.range}, ${line.rating}`}
              style={[
                styles.sheetTableRow,
                index > 0 && {
                  borderTopWidth: StyleSheet.hairlineWidth,
                  borderTopColor: colors.border,
                },
              ]}
            >
              <Text style={[styles.sheetTableCell, { color: colors.text }]}>
                {line.range}
              </Text>
              <Text
                style={[styles.sheetTableCell, { color: colors.textSecondary }]}
              >
                {line.rating}
              </Text>
            </View>
          ))}
        </View>

        <View style={[styles.sheetNote, { backgroundColor: colors.surfaceElevated }]}>
          <Text style={[styles.sheetNoteText, { color: colors.textSecondary }]}>
            {NO_NORMS_NOTE}
          </Text>
        </View>

        <Text style={[styles.sheetFootnote, { color: colors.textMuted }]}>
          {NOT_MEDICAL_NOTE}
        </Text>
        <Text
          style={[styles.sheetFootnote, styles.sheetDocs, { color: colors.textSecondary }]}
        >
          {'Every definition, threshold and caveat: '}
          <Text style={[styles.sheetDocsPath, { color: colors.text }]}>
            {DOCS_NOTE}
          </Text>
        </Text>
      </Sheet>
    </Screen>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const styles = StyleSheet.create({
  // Header
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: layout.sectionGap,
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
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.semibold,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  pressed: {
    opacity: 0.7,
  },

  // Layout
  section: {
    marginBottom: layout.sectionGap,
  },
  coverageCaption: {
    fontSize: fontSizes.caption,
    lineHeight: lineHeights.tight,
    marginBottom: spacing.md,
    marginTop: -spacing.xs,
  },
  listCard: {
    marginTop: spacing.md,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  mutedNote: {
    fontSize: fontSizes.footnote,
    lineHeight: lineHeights.normal,
    fontWeight: fontWeights.regular,
  },
  caption: {
    marginBottom: spacing.md,
    fontSize: fontSizes.footnote,
    lineHeight: lineHeights.tight,
    fontWeight: fontWeights.regular,
  },
  bottomSpacer: {
    height: spacing.xxxl,
  },

  // Coverage strip
  coverageRow: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  coverageBlock: {
    flex: 1,
  },
  coverageLabel: {
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.medium,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  coverageValue: {
    marginTop: spacing.xxs,
    marginBottom: spacing.sm,
    fontSize: fontSizes.title3,
    fontWeight: fontWeights.semibold,
    fontFamily: fontFamily.mono,
    ...tabularNums,
  },
  coverageNote: {
    marginTop: spacing.lg,
    fontSize: fontSizes.footnote,
    lineHeight: lineHeights.tight,
    fontWeight: fontWeights.regular,
  },

  // Reference-sex prompt
  promptTitle: {
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.semibold,
  },
  promptBody: {
    marginTop: spacing.sm,
    fontSize: fontSizes.footnote,
    lineHeight: lineHeights.normal,
    fontWeight: fontWeights.regular,
  },
  promptActions: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.lg,
  },
  promptButton: {
    flex: 1,
  },
  promptDismiss: {
    minHeight: minTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.sm,
  },
  promptDismissLabel: {
    fontSize: fontSizes.footnote,
    fontWeight: fontWeights.medium,
  },

  // Whole-screen empty state
  emptyTitle: {
    fontSize: fontSizes.title3,
    lineHeight: lineHeights.normal,
    fontWeight: fontWeights.semibold,
  },
  emptyMessage: {
    marginTop: spacing.sm,
    fontSize: fontSizes.subhead,
    lineHeight: lineHeights.normal,
    fontWeight: fontWeights.regular,
  },
  emptyActions: {
    marginTop: spacing.xl,
    gap: spacing.md,
  },

  // Strength vs. intermediate
  liftRow: {
    paddingHorizontal: layout.cardPadding,
    paddingVertical: spacing.md,
  },
  liftName: {
    flex: 1,
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.semibold,
  },
  liftPercent: {
    marginLeft: spacing.md,
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.semibold,
    ...tabularNums,
  },
  liftMeterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginTop: spacing.sm,
  },
  liftMeter: {
    flex: 1,
  },
  liftTier: {
    minWidth: 88,
    textAlign: 'right',
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.medium,
  },

  // Lift relationships
  ratioRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: layout.cardPadding,
    paddingVertical: spacing.md,
  },
  ratioText: {
    flex: 1,
  },
  ratioLabel: {
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.semibold,
  },
  ratioBand: {
    marginTop: spacing.xxs,
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.regular,
    ...tabularNums,
  },
  ratioValue: {
    marginLeft: spacing.md,
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.semibold,
    ...tabularNums,
  },
  verdictChip: {
    marginLeft: spacing.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xxs,
    borderRadius: radius.xs,
  },
  verdictLabel: {
    fontSize: fontSizes.caption2,
    fontWeight: fontWeights.semibold,
  },

  // Development
  developmentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: layout.cardPadding,
    paddingVertical: spacing.md,
  },
  developmentName: {
    flex: 1,
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.semibold,
  },
  developmentChange: {
    fontSize: fontSizes.footnote,
    fontWeight: fontWeights.semibold,
    ...tabularNums,
  },
  developmentStatus: {
    minWidth: 68,
    textAlign: 'right',
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.medium,
  },

  // Size and symmetry
  sizeRow: {
    paddingHorizontal: layout.cardPadding,
    paddingVertical: spacing.md,
  },
  sizeLabel: {
    flex: 1,
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.semibold,
  },
  sizeValue: {
    marginLeft: spacing.md,
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.semibold,
    ...tabularNums,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    marginTop: spacing.xxs,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  metaText: {
    fontSize: fontSizes.caption,
    lineHeight: lineHeights.tight,
    fontWeight: fontWeights.regular,
    ...tabularNums,
  },
  metaTextStrong: {
    fontWeight: fontWeights.semibold,
  },
  metaSeparator: {
    marginHorizontal: spacing.xs,
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.regular,
  },

  // Waist and health
  metricGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
    marginTop: spacing.md,
  },
  metric: {
    flexGrow: 1,
    flexShrink: 0,
    flexBasis: '47%',
  },
  metricLabel: {
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.medium,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  metricValue: {
    marginTop: spacing.xxs,
    fontSize: fontSizes.title3,
    fontWeight: fontWeights.semibold,
    fontFamily: fontFamily.mono,
    ...tabularNums,
  },
  waistBand: {
    marginTop: spacing.lg,
    fontSize: fontSizes.footnote,
    lineHeight: lineHeights.normal,
    fontWeight: fontWeights.medium,
  },
  waistNote: {
    marginTop: spacing.sm,
    fontSize: fontSizes.footnote,
    lineHeight: lineHeights.tight,
    fontWeight: fontWeights.regular,
  },

  // Methodology sheet
  sheetHeader: {
    fontSize: fontSizes.caption,
    fontWeight: fontWeights.semibold,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    marginBottom: spacing.md,
  },
  sheetHeaderSpaced: {
    marginTop: layout.sectionGap,
  },
  sheetRow: {
    marginBottom: spacing.lg,
  },
  sheetTerm: {
    fontSize: fontSizes.subhead,
    fontWeight: fontWeights.semibold,
  },
  sheetText: {
    marginTop: spacing.xxs,
    fontSize: fontSizes.footnote,
    lineHeight: lineHeights.normal,
    fontWeight: fontWeights.regular,
  },
  sheetTable: {
    borderRadius: radius.md,
    borderWidth: 1,
    overflow: 'hidden',
  },
  sheetTableRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  sheetTableCell: {
    fontSize: fontSizes.footnote,
    fontWeight: fontWeights.medium,
    ...tabularNums,
  },
  sheetNote: {
    marginTop: layout.sectionGap,
    padding: spacing.lg,
    borderRadius: radius.md,
  },
  sheetNoteText: {
    fontSize: fontSizes.footnote,
    lineHeight: lineHeights.normal,
    fontWeight: fontWeights.medium,
  },
  sheetFootnote: {
    marginTop: spacing.lg,
    fontSize: fontSizes.footnote,
    lineHeight: lineHeights.normal,
    fontWeight: fontWeights.regular,
  },
  sheetDocs: {
    marginTop: spacing.md,
  },
  sheetDocsPath: {
    fontWeight: fontWeights.semibold,
    fontFamily: fontFamily.mono,
  },
});
