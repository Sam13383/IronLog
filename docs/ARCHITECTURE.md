# Architecture

How IronLog is put together: the layers and the rules that keep them apart, the
state-management model, the data model, and what this project deliberately does
**not** do.

This document describes the code that exists in `app/` and `src/` today. File
paths are real; nothing here is aspirational.

---

## 1. Layers

```
┌──────────────────────────────────────────────────────────────────────┐
│  app/                       Expo Router routes — thin composition    │
│    _layout.tsx              splash, SafeAreaProvider, Stack, StatusBar│
│    index.tsx                entry gate                                │
│    (tabs)/index.tsx         the muscle body home screen              │
│    muscle/[slug].tsx        muscle detail                            │
└───────────────────────────────┬──────────────────────────────────────┘
                                │ imports
┌───────────────────────────────▼──────────────────────────────────────┐
│  src/features/              hooks + module stores = all app logic    │
│    app/ exercises/ workout/ history/ stats/ bodyweight/ body/         │
│    settings/ export/ internal/  →  index.ts is the public barrel      │
└───┬───────────────┬──────────────────────────┬───────────────────────┘
    │               │                          │
┌───▼──────────┐ ┌──▼──────────────┐ ┌─────────▼────────────────────┐
│ src/domain/  │ │ src/data/       │ │ src/components/ + src/theme/  │
│ types, calc  │ │ repositories →  │ │ UI kit, charts, theme tokens  │
│ bodyCompose, │ │ storage.ts →    │ │ + body/ (BodyMap, legend,     │
│ muscles,     │ │ AsyncStorage    │ │   muscle list, neglected,     │
│ muscleStatus │ │                 │ │   composition card)           │
│ (no I/O)     │ │                 │ │ (no data, no business rules)  │
└──────────────┘ └─────────────────┘ └───────────────────────────────┘
                        src/lib/  dates · units · id  (used by all)
```

### 1.1 `app/` — routes are thin

Every file in `app/` is a route (Expo Router, `experiments.typedRoutes: true`).

| File | Responsibility |
| --- | --- |
| `app/_layout.tsx` | Module-scope `SplashScreen.preventAutoHideAsync()`, then `hideAsync()` in an effect once settings hydrate (plus a 4 s safety net); renders `SafeAreaProvider` → `ThemeProvider` → `AppBootstrap` → `Stack` (`headerShown: false`) → `StatusBar`. Mirrors `settings.themeMode` into the theme provider. |
| `app/index.tsx` | Entry gate. Redirects to `/onboarding` when `settings.onboardingCompleted` is false, otherwise to `/(tabs)`; until settings hydrate it renders a dark loading view with an accent `ActivityIndicator`. |
| `app/onboarding.tsx` | Three-slide welcome flow: a paged horizontal `ScrollView` with dots and Skip/Next, over an `expo-linear-gradient` background. Skip and "Get started" persist `onboardingCompleted` and `router.replace('/(tabs)')`. |
| `app/(tabs)/_layout.tsx` | The five-tab shell (`Body`, `Exercises`, `History`, `Stats`, `Settings`), each with an in-repo SVG icon, a themed tab bar and the bottom safe-area inset. |
| `app/(tabs)/index.tsx` | The muscle-body home screen. In render order: header; the active-workout banner (only when `hasContent`); `CompositionCard`; the always-available body-weight input; the Front/Back switch, `BodyMap` plus `HeatmapLegend` inside the primary card and the "Start workout" / "Continue workout" action; the neglected-muscles list; the accessible list of all 16 muscles; last workout, personal-record showcase, body-weight chart, quick actions, and the colour-mode and figure controls. Pull to refresh forces a re-read of every read model. |
| `app/(tabs)/exercises.tsx` | Exercise library: search, muscle-group and equipment filter chips, a virtualised `FlatList`, a create button, and a long-press action sheet to edit or delete. |
| `app/(tabs)/history.tsx` | History: a month calendar of trained days with prev/next paging, the selected day's sessions, and every session grouped by month. |
| `app/(tabs)/stats.tsx` | Statistics: lifetime KPIs, volume by muscle group, the **muscle-balance summary card** (the muscles carrying an `action` flag, with a "View" action into `/muscle-balance`, or a plain "Nothing needs attention right now"), the weekly volume trend, an eight-week frequency chart, top records and the body-weight card. |
| `app/(tabs)/settings.tsx` | Settings: units, appearance, body map (figure + colour mode), a **Body** section with the optional height and body-fat fields, a **Training** section with the default rest duration, the **reference sex for strength standards** (Male/Female, clearable, with an explicit "Not set — strength tiers are hidden." state, because `SegmentedControl` has no empty state) and the **measurement unit** (cm/in, display only), body-weight and library links, the Apple Health placeholder switch, the developer-export entry and version info. |
| `app/workout.tsx` | The live workout logger, a thin render of the draft in `useActiveWorkout()`. There is **no start gate**: a mount effect creates a draft when the store is idle and an unmount cleanup calls `discardIfEmpty()`, so opening and leaving the screen without logging anything leaves nothing behind. Inside: a "trained so far" muscle summary under the top bar, exercise cards each carrying the muscles they target, memoised set rows with warmup/RPE pills and steppers, a ~2 s banner naming the primary muscles a completed set just hit, a floating `BlurView` rest bar, finish and discard sheets. |
| `app/exercise-picker.tsx` | Multi-select modal that adds movements straight into the active draft, with search, group chips, a pinned footer and an inline create form. Its footer hint follows the store state ("Select an exercise to log it right away" with no draft, "Select an exercise to add" with one) because the first pick starts the session. |
| `app/developer-export.tsx` | Developer export: format choice, a live preview of the generated document, share/copy actions and the "What's included" section list parsed from the document. |
| `app/exercise/[id].tsx` | Exercise detail: the hero, its record set, the estimated-1RM trend, recent sessions and the per-session volume chart for one movement. |
| `app/muscle/[slug].tsx` | Muscle detail: level badge plus region and "last trained", three stat tiles (weighted sets in 7 days, days since, level), a 7-day weighted-set bar chart, the three balance cards — **Strength** (tier badge, the lift behind it, percent of intermediate on a `SignalBar`, confidence and an older-PR badge, or "No strength standard"), **Development** (the within-user 12-week trend, labelled as a strength trend and never as hypertrophy) and **Size** (latest value per site, the noise-checked delta, the left/right difference, and a shortcut into `/measurements`) — the exercises that train that muscle (primary movers first, 30-day set counts), the recent sessions that involved it, and a pinned "Train this muscle" action that appends to or replaces the current draft. Narrows the `slug` param with `isMuscleSlug` and renders a not-found state otherwise. |
| `app/muscle-balance.tsx` | Muscle balance: a coverage strip (how many of the 16 muscles carry a strength, volume and size signal); the **reference-sex prompt** when none is set; `FocusCard` (the three muscles with an `action` flag); the full 16-row table, sortable by attention or name, each row rendering all four signals and opening the muscle; strength vs. intermediate for each anchor lift; the three coaching-heuristic lift ratios; the development list; size and symmetry; and the **separate** waist/health card. An info button opens the methodology sheet. Builds nothing itself: the report arrives finished from `useMuscleBalance()`. |
| `app/measurements.tsx` | Tape measurements: the nine `GIRTH_SITES`, five midline and four paired, seeded from the chosen day's entry (or the latest) through React's adjust-state-while-rendering pattern; today/yesterday/recent-missed-day chips instead of a date picker; entry in the display unit and storage in centimetres; the `HowToMeasureSheet` protocol; per-site history and deletion. |
| `app/session/[id].tsx` | Session detail / report card for a finished workout: set list, comparison against the previous session, the PRs it produced, a "Muscles trained" rollup (a body map built from that session's sets only, per-muscle set and volume rows, and a per-muscle delta against the previous session), notes, plus repeat and delete actions. |
| `app/bodyweight.tsx` | Body weight: one measurement per day via a stepper and date chips, a range-switchable trend chart, latest/average/trend tiles and the deletable entry history. |

**Rules:**

- A route composes hooks and components. It does not read AsyncStorage, does not
  compute volume/1RM/streaks, and does not own state that other routes need.
- New routes are new files. Do not grow `_layout.tsx` or `index.tsx` into a
  screen component.
- Routes import from `@/features` (the barrel), not from individual feature
  folders, so internal helpers can be moved.

### 1.2 `src/features/` — all application logic

This is the only layer that knows how to combine the domain, the repositories
and the UI.

| Module | Kind | Responsibility |
| --- | --- | --- |
| `internal/store.ts` | primitive | `createStore<T>` / `useStore` — module-level observable value read through `useSyncExternalStore`. |
| `internal/dataVersion.ts` | primitive | `bumpDataVersion()` / `useDataVersion()` — the cross-feature invalidation signal. |
| `src/features/app/AppBootstrap.tsx` | component | Startup gate: awaits `initSettings()`, `exerciseRepository.ensureSeeded()` and `initActiveWorkout()` in parallel (`Promise.allSettled`), shows a dark splash until done, and swallows failures so a broken storage layer cannot hang the app. |
| `workout/activeWorkoutStore.ts` | store | The live workout state machine, and the home of the **implicit-session model** (see §2.4) and of draft persistence (see §2.5). `addExercise` / `addSet` auto-start through `ensureStarted`; `hasContent` and `discardIfEmpty()` distinguish a real draft from an untouched one; `start`, `updateSet`, `duplicateSet`, `toggleSetDone` (starts the rest timer), `startRest` / `stopRest` / `extendRest`, `finish`. Every mutation goes through `commit()`, which also schedules the debounced write. |
| `workout/useRestTimer.ts` | hook | 1 Hz countdown derived from the store's absolute `endsAt`. The interval exists only while a timer is active. |
| `workout/useWorkoutSummary.ts` | read model | The finished session plus volume, working sets, total reps, duration, per-exercise comparison with the previous session, and the PRs it produced. |
| `exercises/useExercises.ts` | store | Exercise library with a once-per-session load, sorted case-insensitively by name, plus `create` / `update` / `remove` / `search` / filter helpers. |
| `exercises/ExerciseFormSheet.tsx` | component | Create/edit form for a custom exercise. |
| `history/useHistory.ts` | read model | All sessions, `sessionsByDay` map, `monthSessions(month)` calendar filter, `remove`. |
| `stats/useStats.ts` | read model | `volumeByMuscle` (90-day default range), 12-week `weeklyVolume`, `frequency`, `streakWeeks`, lifetime `totalSessions` / `totalVolume`, top 5 `topPRs`. |
| `bodyweight/useBodyWeight.ts` | read model | Range windows (7/30/90/all), chart series, `latest`, `average`, `trendKg`, `save` / `remove`. |
| `body/useMuscleStatus.ts` | read model | The muscle-status snapshot for the body map: one cached storage read per data version, a snapshot cache keyed on `(dataVersion, mode, clock)`, deep-frozen results, and a `reload()` that distrusts the whole version. Also exports `computeAndCacheMuscleStatus()` and `resetMuscleStatusCacheForTests()` for non-React callers. |
| `balance/useMuscleBalance.ts` | read model | The muscle-balance report. **Two caches**: `listsCache` holds the raw `(sessions, exercises, bodyWeights, measurements)` tuple keyed on `dataVersion` **alone** (shared with any in-flight read), and `reports` maps `"<dataVersion>:<referenceSex>:<heightCm>:<lengthUnit>:<clock>"` to a deep-frozen `MuscleBalanceReport`. The split exists because a settings change must recompute the report **without re-reading storage**. Also exports `emptyMuscleBalanceReport()` (a frozen all-`no-data` singleton), `computeAndCacheMuscleBalance()` and `resetMuscleBalanceCacheForTests()`. |
| `balance/useMeasurements.ts` | read model | The tape-measure read model: `entries` oldest first, `latest` derived from the tail, `loading` derived from a settled data version plus a forced-read counter, and `save` / `remove` that write through `measurementRepository` and bump the data version exactly once. `readMeasurements`, `latestMeasurement`, `saveMeasurement` and `removeMeasurement` are exported as plain functions so the behaviour is testable without a renderer. |
| `settings/useSettings.ts` | store | Settings snapshot + `hydrated` flag, one setter per field (including `setBodyGender`, `setMuscleColorMode`, the validating `setHeightCm` / `setBodyFatPercent`, and the clearable `setReferenceSex` / `setLengthUnit`), `reset`, `reload`; also `initSettings()` and `getSettingsSnapshot()` for non-React callers (e.g. the workout store's default rest duration, and the balance report's settings). |
| `export/projectMeta.ts` | data | `PROJECT_META` — the single source of truth for the developer export (architecture, data model, feature status, limitations, changelog, roadmap, build steps, file tree). |
| `export/developerExport.ts` | formatter | Renders `PROJECT_META` as Markdown or plain text (a real line-based converter, not a regex strip), then shares it as a file (`expo-file-system` + `expo-sharing`) or copies it (`expo-clipboard`). |
| `export/useDeveloperExport.ts` | hook | Selected format, memoised document, `share()` / `copy()`. Reads `version` and `ios.buildNumber` from `expo-constants` at this edge only. |
| `backup/backup.ts` | service | Builds, serializes, parses, restores and CSV-renders training data. Validation is per row, restore goes through `backupRepository.replaceAll()`, and file transport falls back to the clipboard where a share sheet or filesystem is unavailable. |
| `backup/useBackup.ts` | hook | The sheet's state machine: `busy`, `message`, `error` and the two-step `pendingRestore` → `confirmRestore()` flow. |
| `backup/BackupSheet.tsx` | component | The "Data & backup" sheet opened from Settings. |
| `index.ts` | barrel | The only import surface for routes. |

**Rules:**

- Persistence goes through repositories. A feature never calls AsyncStorage or
  `src/data/storage.ts` directly.
- After a successful write, call `bumpDataVersion()`. Read-only hooks already
  depend on `useDataVersion()`, so every open list refreshes.
- Derived numbers come from `src/domain/calc.ts`. Features format and aggregate;
  they do not re-implement the maths.
- Feature state is a module-level store or plain `useState` inside the hook. No
  context provider is added for data flow.

### 1.3 `src/domain/` — pure and fully tested

`types.ts` — the single source of truth for the six persisted entities (section 3),
the draft types, the three measurement types (`GirthSite`, `GirthReading`,
`BodyMeasurementEntry`), their enums (`MuscleGroup`, `Equipment`, `PRType`) and
`DEFAULT_SETTINGS`.

`calc.ts` — deterministic, I/O-free, never mutates its inputs:

| Function | Result |
| --- | --- |
| `estimateOneRepMax(weightKg, reps)` | Epley: `weight * (1 + reps / 30)`, rounded to 2 dp; 0 for non-positive input. |
| `setVolume(set)` | `reps * weightKg`; 0 for warmups and sets that are not done. |
| `sessionVolume`, `sessionWorkingSetCount`, `sessionTotalReps` | Per-session aggregates over counting sets only. |
| `groupVolumeByMuscle(sessions, exercises)` | Volume per muscle group, descending; unknown exercise ids are skipped. |
| `bestSetForExercise(sets)` | Best set by estimated 1RM. |
| `detectPRs({ sessionId, sets, existing, exercises })` | New records for `maxWeight`, `maxReps`, `estimated1RM`, `maxVolume` — only when strictly better than the current best. |
| `compareWithPrevious({ current, previous })` | Per-exercise best-set comparison with `direction: 'up' \| 'down' \| 'same' \| 'new'` and `deltaPct`. |
| `sessionStreakWeeks(sessions, now)` | Consecutive Monday-start weeks with ≥1 session; an empty current week does not break the streak. |
| `trainingFrequency(sessions, days, now)` | Sessions inside the last N calendar days. |
| `weeklyVolumeSeries(sessions, weeks, now)` | Weekly volume buckets, oldest first, ending with the current week. |

Because every screen derives from this module, the history, stats and summary
screens cannot disagree about a number.

`bodyComposition.ts` — the other pure module, and the one the home screen's
composition band formats. Units are kilograms, centimetres and percent; every
function that can be handed nonsense returns `undefined` rather than `NaN` or `0`,
and every result is rounded to one decimal exactly once, at the end:

| Function | Result |
| --- | --- |
| `computeBmi(weightKg, heightCm)` | `weightKg / heightM²`, one decimal; `undefined` for a non-positive weight or a height outside `(0, 300]` cm. |
| `bmiCategory(bmi)` | WHO band, upper bound exclusive: `< 18.5` underweight, `< 25` normal, `< 30` overweight, else obese. |
| `leanMassKg(weightKg, bodyFatPercent)` | `weightKg × (1 − bodyFatPercent / 100)`, one decimal; `undefined` outside `[0, 100)` percent. |
| `computeFfmi(weightKg, heightCm, bodyFatPercent)` | `leanMassKg / heightM²`, one decimal. |
| `normalizeFfmi(ffmi, heightCm)` | `ffmi + 6.1 × (1.8 − heightM)` — Kouri-style shift to a 1.80 m reference frame. |
| `ffmiCategory(normalizedFfmi, gender)` | Male bands `<18 / <20 / <22 / <24 / <26`, female `<15 / <17 / <19 / <21 / <23`, else `exceptional`. A **fitness interpretation, not a medical classification.** |
| `computeBodyComposition({ weightKg, heightCm, bodyFatPercent, gender })` | Everything above in one object; `undefined` without a weight and a height, BMI-only without body fat. |

The module's window is deliberately wider than the settings layer's: `(0, 300]` cm
and `[0, 100)` percent here (imported or derived values must not be judged), versus
100–250 cm and 3–60 % in `setHeightCm` / `setBodyFatPercent`, which is where a human
typing a plausible body measurement is validated and where an out-of-range value is
*cleared* rather than clamped.

#### The four balance modules

`src/domain/muscleBalance.ts` is the aggregator; the other three are the pure parts
it is built from. Each has one responsibility, and none of them owns a threshold
that belongs to another:

| Module | Responsibility |
| --- | --- |
| `trend.ts` | The numeric base: `median`, `mean`, `percentChange`, `round`, `isNoise`, `splitWindow` and `medianHalfChange`. The half-window **median** is what stops one anomalous session from defining a trend, and the 28-day minimum span is what stops two neighbouring sessions from being called one. |
| `strengthStandards.ts` | The five anchor lifts and their male/female bodyweight-ratio tables in five tiers, plus `TIER_LABELS`, `anchorLiftForExerciseName`, `thresholdsFor`, `tierForRatio`, `percentOfIntermediate` and `STANDARDS_VERSION`. **This file is the single source of every strength threshold** — two screens must never read two copies — and a threshold change bumps `STANDARDS_VERSION`. |
| `girth.ts` | The nine tape sites with their landmark, paired flag and per-site noise threshold (`GIRTH_SITES`), first-versus-last `girthTrend`, `asymmetry` (notable at ≥ 1.0 cm) and the WHO `waistBands` screen. It deliberately does **not** sanitise readings: that is the repository's job. |
| `muscleBalance.ts` | `computeMuscleBalance({ sessions, exercises, bodyWeights, measurements, settings, now? })` → 16 rows in `MUSCLES` order, plus `coverage`, `liftRatios` and the separate `waist` card. Implements §3 (signals) and §4 (flags and status) of [`MUSCLE_BALANCE.md`](./MUSCLE_BALANCE.md) and is pinned by that document's §7 acceptance fixture. |

The waist card is deliberately **not** a muscle signal: `waistBands` reproduces the
WHO bands and the two ratios, and never contributes to a muscle's flag or status,
because a waist circumference is fat plus visceral mass plus skeletal frame plus gut
air rather than a muscle measurement.

**Derived versus persisted** — everything that looks alike does not sit on the same
side of that line, and mixing the two up is the most likely way to introduce a
migration nobody needed:

| Thing | Where it lives | Why |
| --- | --- | --- |
| Per-exercise muscle targets | Derived at read time (`exerciseMuscles.ts`) | Pure function of `(name, muscleGroup)`; storing it would need a migration and would go stale. |
| Muscle levels / weighted sets | Derived per data version and cached in memory (`useMuscleStatus.ts`) | Depends on a moving 7-day clock; a stored copy would be wrong the next day. |
| BMI, lean mass, FFMI | Derived on render (`bodyComposition.ts`) | Pure function of the latest weigh-in plus two settings. |
| Height and body-fat percentage | **Persisted** on `AppSettings` (`heightCm?`, `bodyFatPercent?`) | User-supplied inputs, not computations: nothing else can reconstruct them. |
| **Muscle targeting for the balance report** | **Derived** at read time (`resolveMuscleTargets` → `collapseTargetWeights`, one map per data version) | Same reason as the body map: a pure function of the exercise library, so it cannot go stale and needs no migration. |
| **Strength tiers** (`MuscleStrength`) | **Derived** on every report (`strengthStandards.ts` + `muscleBalance.ts`) | Depends on the 90-day "current value" window, the nearest weigh-in and the reference sex; a stored tier would be wrong the day the window slides. |
| **Flags and status** (`BalanceFlag[]`, `MuscleBalanceStatus`) | **Derived** on every report | Pure function of the four signals; storing a verdict would freeze a judgement the evidence may no longer support. |
| **Development** (`MuscleDevelopment`) | **Derived** on every report (`trend.ts` + `muscleBalance.ts`) | Depends on a moving 12-week window and a clock. |
| **Tape measurements** | **Persisted** (`ironlog.v1.measurements` via `measurementRepository`) | User-entered observations, in centimetres. The trend, the asymmetry and the waist assessment built from them are all derived. |
| **`referenceSex` and `lengthUnit`** | **Persisted** on `AppSettings` (`referenceSex?`, `lengthUnit?`) | Two user choices with no derivable source. `referenceSex` selects a table and must never be inferred from `bodyGender`; `lengthUnit` is a display preference, so nothing else can reconstruct either. |

### 1.3a The muscle-body subsystem

The body map is the largest feature added in 1.1, and it is deliberately split
across four layers so that no component owns a scoring rule and no route owns a
calculation.

```
src/domain/muscles.ts          the 23-slug taxonomy (16 scored + 7 decorative),
                               MUSCLE_GROUP_TO_SLUGS, musclesForView, isMuscleSlug
src/domain/exerciseMuscles.ts  per-exercise primary (1) / secondary (0.5) targets,
                               resolveMuscleTargets          <- DERIVED, not stored
src/domain/muscleStatus.ts     the scoring model: 6 levels, both threshold ladders,
                               LEVEL_COLORS, intensityForLevel, computeMuscleStatus
        ↓ pure data + pure functions, no React, no storage, no clock of its own
src/features/body/useMuscleStatus.ts
                               the cached read model: one storage read per data
                               version, snapshots keyed on (dataVersion, mode, clock)
        ↓ snapshot object + loading flag + reload()
src/components/body/           BodyMap, HeatmapLegend, MuscleListFallback, NeglectedList
                               presentational only; props in, drawing and rows out
        ↓
app/(tabs)/index.tsx           the home screen
app/muscle/[slug].tsx          the muscle detail screen
app/workout.tsx                per-set feedback
app/session/[id].tsx           per-session rollup
```

**`muscles.ts` owns the vocabulary.** It mirrors the `Slug` union the shipped SVG
assets declare (23 entries) and narrows it to the 16 skeletal muscles that can be
scored. The 7 decorative slugs (head, hair, neck, hands, feet, ankles, knees)
exist only so the figure reads as a human body; they are never scored, never
mapped from a `MuscleGroup`, and the map hides them. `MUSCLE_GROUP_TO_SLUGS` maps
the stored coarse group onto fine slugs, many-to-one, because the library has no
sub-groups.

**`exerciseMuscles.ts` is derived, never persisted — the single most surprising
decision in the feature.** `Exercise` still carries exactly one coarse
`muscleGroup`; nothing about targeting is stored. `resolveMuscleTargets(exercise)`
looks the movement up by NAME in a curated table of the 40 seeded exercises
(primary `1`, secondary `0.5`) and otherwise falls back to the coarse group's
slugs at full weight.

Why derived rather than stored:

- **No migration.** `Exercise` and `WorkoutSession` are byte-identical to v1.0.0,
  so an existing database opens with the body map fully working. Adding a
  `targets` field would have meant a migration for every install, for data that
  is a pure function of `(name, muscleGroup)`.
- **Names are stable, ids are not.** Exercise ids are generated at seed time, so
  they differ per install; a table keyed by id could not be shipped. A renamed
  seed exercise simply falls back to the group mapping — the feature degrades, it
  does not break.
- **One source of truth.** A stored copy would go stale the moment the taxonomy or
  a seed name changed.

**`muscleStatus.ts` owns every threshold.** It returns
`{ bySlug: Record<MuscleSlug, MuscleActivity>, neglected }`, where each activity
carries `weightedSets7d`, `daysSince`, `lastTrainedISO`, `level` and `intensity`.
The gates are exactly `isDone && !isWarmup`; a set is worth `1.0` to primary
targets and `0.5` to secondary ones, and a duplicated slug takes the maximum so
none can exceed `1.0`. Volume mode buckets weighted sets over the last 7 calendar
days; recency mode buckets days since the last qualifying set. `LEVEL_COLORS` is
a fixed six-entry array and `intensity = level + 1` is the library's 1-based
index. The clock is read only through the optional `now` parameter, which is what
makes every boundary testable.

**`useMuscleStatus.ts` owns the caching.** Three module-level pieces, no provider:

1. `storageCache` — the raw `(sessions, exercises)` pair plus the data version it
   was read at. One storage round trip per version.
2. `snapshots` — `Map<key, MuscleStatusSnapshot>` where the key is
   `"<dataVersion>:<mode>:<clock>"`. The clock component is the literal `live` on
   the app path and the injected timestamp in tests, so a fixed-clock test is
   never shadowed by a snapshot computed against a different clock. Returning to a
   mode already computed for the current version is instant.
3. `statusStore` — a `createStore` holding the last settled snapshot, read through
   `useSyncExternalStore`; `loading` is derived from the settled key plus a
   forced-read counter rather than held as a boolean.

Snapshots are deep-frozen, `bumpDataVersion()` makes every entry for the old
version unreachable, and `reload()` distrusts the whole version because storage
can change without a version bump.

**The components own presentation only.** `BodyMap` is the only module in the
repository that imports `react-native-body-highlighter`; it assembles `data` from
`musclesForView(side)` (so no rendered slug is ever omitted), computes `scale`
from a requested height and the measured width, hides the 7 decorative slugs, and
narrows press payloads with `isMuscleSlug` before calling `onMusclePress`. The
library's contract — `defaultFill` only reaches slugs present in `data`, a slug
absent from a view is silently ignored, there are no sub-groups, the wrapper
hardcodes a 200x400 point box, and per-path colour interpolation is impossible —
is documented in that file and pinned by `bodyHighlighter.probe.test.tsx`.

**Nothing here writes.** The subsystem is read-only by construction: no
repository methods, no new AsyncStorage keys (`useMuscleStatus` reads through the
existing `sessionRepository` and `exerciseRepository`), and the only write
anywhere near it is the muscle-detail screen's "Train this muscle" action, which
drives the existing `activeWorkoutStore`.

### 1.3b The muscle-balance subsystem

Four independent signals, one aggregator, and the same four-layer split the body map
uses — no component owns a threshold and no route owns a calculation:

```
src/domain/trend.ts            median / mean / percentChange / round / isNoise /
                               splitWindow / medianHalfChange
src/domain/strengthStandards.ts the five anchor lifts + their ratio tables (the SINGLE
                               source of every strength threshold, with STANDARDS_VERSION)
src/domain/girth.ts            GIRTH_SITES + girthTrend + asymmetry + waistBands
src/domain/muscleBalance.ts    computeMuscleBalance -> 16 rows, coverage, liftRatios, waist
        ↓ pure data + pure functions, no React, no storage, no clock of its own
src/features/balance/useMuscleBalance.ts
                               the cached read model: RAW LISTS keyed on dataVersion
                               alone, REPORTS keyed on version + settings + clock
src/features/balance/useMeasurements.ts
                               the tape-measure read model (save / remove + version bump)
        ↓
src/components/balance/        StrengthTierBadge, SignalBar, BalanceRow, FocusCard,
                               HowToMeasureSheet — presentational only
        ↓
app/muscle-balance.tsx         the analysis screen
app/measurements.tsx           tape-measure entry
app/(tabs)/stats.tsx           the summary card
app/muscle/[slug].tsx          the Strength / Development / Size cards
```

**Why `useMuscleBalance` has two caches, not one.** `listsCache` holds the raw
`(sessions, exercises, bodyWeights, measurements)` tuple tagged with the data version
it was read at, and is keyed on the **data version alone**. `reports` holds the
computed results, keyed on `"<dataVersion>:<referenceSex>:<heightCm>:<lengthUnit>:<clock>"`,
because every one of those settings changes the output. The split is the whole point:
changing the reference sex, the height or the display unit must **recompute the
report without re-reading storage**, since the stored lists did not change. A single
cache keyed on everything would turn a settings toggle into four storage round trips.
The clock component is the literal `live` on the app path and the injected timestamp
in tests, so a fixed clock is never shadowed by a report computed against another
one. `reload()` deliberately distrusts every entry for the current version, because
storage can change without a version bump.

**Nothing derived is stored.** Tiers, flags, statuses, development trends and the
waist assessment are all recomputed on a data-version change or a settings change;
the only persisted things the feature adds are the measurements themselves and the
two settings (see the derived-vs-persisted table above).

### 1.4 `src/data/` — persistence behind repositories

`storage.ts` is the only module that touches AsyncStorage:

- `readJSON(key, fallback)` — never throws; returns the fallback on missing keys,
  invalid JSON or storage failure.
- `writeJSON(key, value)` — serialized through a module-level promise chain, so
  two writes issued back to back are applied in call order.
- `removeKey`, `readAllSnapshot`, `clearAll`, `flushWrites` (tests).
- `STORAGE_KEYS` — versioned, one key per entity:
  `ironlog.v1.exercises`, `.sessions`, `.bodyWeights`, `.prs`, `.settings`,
  `.meta`, `.activeWorkout`, `.measurements`.

| Repository | Notes |
| --- | --- |
| `exerciseRepository` | Flat array; `list`/`getById`/`create`/`update`/`remove`/`search`; `ensureSeeded()` is idempotent and guarded by both an empty list and a `{ seeded: true }` flag in the `meta` key, so deleting every exercise does not reseed. |
| `sessionRepository` | `list` (newest first), `listInRange`, `getById`, `save` (upsert by id), `remove`, `getLastSessionForExercise`, `getPreviousSessionBefore`, `listForExercise`, `setMap`. |
| `bodyWeightRepository` | At most one entry per calendar day: `upsertForDate` replaces the same day's entry; `list`, `latest`, `remove`, `series(days?)` → `{ x, y, label }`. |
| `personalRecordRepository` | Flat array; `replaceForExercise` keeps one exercise atomic (highest value per type survives), so re-evaluating a session cannot duplicate records. |
| `settingsRepository` | One object merged over `DEFAULT_SETTINGS` (partial payloads never yield `undefined`), a synchronous `cached` mirror plus a listener set for the store. |
| `backupRepository` | `readAll()` and `replaceAll()` — the only bulk access in the layer, used by backup/restore. `replaceAll` also writes `meta.seeded = true`, so restoring an empty library does not re-seed it on the next launch. |
| `draftRepository` | The versioned in-progress draft under `activeWorkout`: `save`, `load`, `clear`, plus the sanitizing `parseStoredDraft` (exported for its suite). Unreadable sets and blocks are dropped individually, an expired rest timer is discarded, and an unusable envelope is removed. |
| `measurementRepository` | The tape-measure collection under `ironlog.v1.measurements`: at most one entry per calendar day, and `upsertForDate` **replaces** that day's readings wholesale rather than merging them, keeping the day's original id. `list` (oldest first), `latest`, `remove`, `seriesForSite(site, side?, days?)` → `{ x, y, label }`. Also exports `sanitizeReadings` and `sanitizeMeasurementEntry` for its suite. It is `measurementRepository` — never `bodyMeasurementRepository`. |
| `internal/cascade.ts` | `removeExerciseCascade(exerciseId)` strips that exercise's sets from every session and deletes its PRs, using the storage keys directly to avoid an import cycle. Sessions left with zero sets are kept on purpose. |

**The measurements sanitisation contract** — applied on read *and* on write, per
value and never per entry, because storage is user-editable in a backup file and can
be left behind by a future build:

1. the date must parse and round-trip to a `yyyy-mm-dd` day key;
2. the site must be one of the nine `GirthSite` values (an unknown site is dropped,
   the rest of the entry survives);
3. a kept value must be a finite number inside **10–250 cm** for a midline site or
   **10–120 cm** for a paired one;
4. kept values are rounded to **0.1 cm** once, at the point of storage;
5. the **site decides the legal fields**: a midline reading keeps `cm` and drops
   `leftCm`/`rightCm`; a paired reading keeps the two sides and drops `cm`;
6. an invalid reading is dropped **individually** — a 300 cm waist never discards a
   valid thigh measurement;
7. one reading per site, last wins, and readings come back in the form's canonical
   site order;
8. an entry is dropped only when its id or date is unusable, or when no reading
   survives; a stored array is deduplicated by day (last in storage order wins) and
   sorted oldest first.

`seed/exercises.ts` holds the 40 built-in movements (`SEED_EXERCISES`) as pure
data; ids and timestamps are assigned at seed time.

**Backup v2.** `BACKUP_VERSION` in `src/features/backup/backup.ts` is **2**. A v2
payload adds `measurements: BodyMeasurementEntry[]`, sanitised row by row with a
skipped count like every other collection. A v1 payload — the format that shipped
before this feature — still parses and restores with `measurements: []`, so an old
backup loses nothing it ever contained; a payload with `version > 2` is still
rejected. Restore replaces every collection, so a file without measurements
*removes* local measurements, which is why the restore preview names that count.
`backupRepository` gained the fifth collection (`readAll` / `replaceAll` both carry
`measurements`).

**Rules:**

- One repository per entity. The barrel `src/data/repositories/index.ts` is the
  import surface for features.
- No repository knows about React, features or the UI.
- Nothing in `src/data/` computes domain results — except
  `personalRecordRepository`, which delegates to `detectPRs` from the domain
  layer.

### 1.5 `src/components/` and `src/theme/` — presentation only

`src/theme/tokens.ts` — static tokens: 4-pt `spacing`, `radius`, the iOS-style
`fontSizes` / `fontWeights` / `lineHeights`, `durations`, `minTouchTarget` (44),
`layout` constants, `fontFamily` roles (system font; `mono` for numeric columns),
`tabularNums`, and the two concrete colour sets `darkTheme` / `lightTheme` (20
roles each: `bg`, `surface`, `border`, `text*`, `accent*`, `danger`, `warning`,
`success`, `info`, `overlay`, …).

`src/theme/ThemeProvider.tsx` — resolves `'dark' | 'light' | 'system'` against
`useColorScheme()`, persists the preference under
`ironlog.settings.themeMode`, mirrors the background colour into the native root
view via `expo-system-ui`, and exposes `useTheme()` (never undefined, defaults to
dark) and `useThemeMode()`.

`src/components/ui/` — 14 primitives, all re-exported from `index.ts`: `Screen`,
`Card`, `Button` (haptics), `SectionHeader`, `StatTile`, `Chip`, `EmptyState`,
`Stepper` (haptics), `ProgressRing`, `ListRow`, `SegmentedControl`, `Divider`,
`FadeIn`, `Sheet` (haptics + safe-area insets).

`src/components/charts/` — `BarChart` (220 lines) and `LineChart` (419 lines),
both `react-native-svg` components with their own gradients (SVG `LinearGradient`,
not `expo-linear-gradient`).

`src/components/body/` — the five body components, all re-exported from
`index.ts`:

| Component | Responsibility |
| --- | --- |
| `BodyMap` | The anatomy widget. The **only** importer of `react-native-body-highlighter`. Builds `data` from `musclesForView(side)` so every rendered slug carries a colour, computes `scale` via `bodyMapScale(requestedHeight, measuredWidth)` because the library's wrapper hardcodes a 200x400 point box, hides the 7 decorative slugs via `hiddenParts`, filters press payloads through `isMuscleSlug`, exposes one container-level accessibility label (the paths are anonymous), and cross-fades the whole figure on a status change because per-path colour interpolation is impossible. |
| `CompositionCard` | The BMI / normalised-FFMI / lean-mass band above the map. Receives the already-derived `BodyComposition` plus `hasHeight` / `hasBodyFat` flags and never computes maths itself, so its figures cannot drift from the domain's. Each column degrades independently: no height turns the whole card into the "Add your height…" tap target, no body fat turns the FFMI column into the "Add body fat %" call to action, no weigh-in renders "—" with a "Log your weight" caption. Carries the "not medical advice" footnote. |
| `HeatmapLegend` | The six `LEVEL_COLORS` swatches in level order, each labelled with its level number, a colour word and a plain-English meaning, plus the two end captions per mode. |
| `MuscleListFallback` | All 16 muscles as rows with a colour dot, name and recency. Always rendered — it is the real VoiceOver and colour-blind path through the map, not a hidden fallback. |
| `NeglectedList` | The up-to-three most neglected muscles as rows, or a single positive line when every group was hit in the last week. |

`src/components/balance/` — the five balance components, all re-exported from
`index.ts` and none of them importing a repository or a feature hook:

| Component | Responsibility |
| --- | --- |
| `StrengthTierBadge` | One muscle's tier pill, or "No standard". Tiers 1–2 wear a muted danger tint, 3 stays neutral and 4–5 use the accent — but the tier is **always spelled out in words** ("Novice", "Intermediate", "Advanced"), so the tint is a second signal and never the only one. The accessibility label reads "Strength level: Advanced, 4 of 5". |
| `SignalBar` | One 0..1 value as a single `accessibilityRole="progressbar"` (a lift's percent of intermediate, a volume band's position). The fill and marker use integer `flex` weights rather than percentage strings, and `signalBarPercent` is exported because that number is the only part worth asserting from markup. |
| `BalanceRow` | One muscle's four signals in a single accessible row: name, a dot for the verdict, volume, development (with the unit chosen by the trend's `basis`), size, an optional tier pill, `action`-flag chips with a `+N` overflow, and `describeBalanceRow()` composing the one spoken sentence. When `onPress` is omitted it renders as static text rather than a button with no destination. |
| `FocusCard` | The up-to-three rows that carry an `action` flag, in the caller's order, or a positive empty state ("Nothing needs attention. Every group is trained and progressing."). It re-filters defensively but never re-ranks. |
| `HowToMeasureSheet` | The nine sites with their landmark and side marker, the seven-step protocol and the "technical error is 0.5–1.0 cm" note. |

`src/components/dev/ComponentGallery.tsx` — a design-QA surface that renders
every primitive. It is not wired to a route.

**Rules:**

- Only colours come from `useTheme()`. Everything else may live in a
  module-scope `StyleSheet.create`.
- Components receive data through props. They never import a repository or a
  feature hook.
- Interactive elements respect `minTouchTarget` and set an accessibility role
  and label.

### 1.6 `src/lib/` — dependency-free helpers

| File | Contents |
| --- | --- |
| `dates.ts` | `parseISODate` (builds dates from parts so `yyyy-mm-dd` never shifts across time zones), `toISODate`, `todayISO` (the only clock read), `startOfDay`/`endOfDay`, `startOfWeek` (Monday default), `startOfMonth`/`endOfMonth`, `addDays`, `addMonths` (clamps the day-of-month), `isSameDay`/`isSameMonth`, `daysBetween`, `formatDuration`, `formatWeight`, `formatShortDate`, `formatRelativeDay`, `monthGrid` (42 cells). |
| `units.ts` | `WeightUnit`, `KG_PER_LB`, `kgToLbs`, `lbsToKg`, `displayWeightFromKg`, `toKgFromDisplay`, `formatWeightWithUnit`, `roundTo`. |
| `id.ts` | `createId()` — `${timestampBase36}-${counter}${randomBase36}`. No `uuid` dependency. |

**Rules:** no React, no storage, no network. Only `todayISO()` and the optional
`now` parameters read the clock, which is what makes the date layer testable.

---

## 2. State management

No state library. Three cooperating primitives:

### 2.1 `createStore` + `useSyncExternalStore`

```ts
// src/features/internal/store.ts
const store = createStore<ActiveWorkout | null>(null);   // module-level
const { workout, addSet } = useActiveWorkout();          // useStore(store)
```

- The value lives in a module-level closure, so every component that reads it
  sees the same object without prop drilling or a provider.
- Snapshots are **replaced, never mutated**. `set` / `update` bail out on
  `Object.is(next, previous)`, so a no-op write cannot trigger a render.
- `useStore` passes `store.get` as both the client and the server snapshot. The
  value is a plain in-memory object, so identity is stable and
  `useSyncExternalStore` cannot loop.
- Stores used today: `activeWorkoutStore` (the workout), the module state inside
  `useSettings` and `useExercises` (built on the same pattern), and the settled
  snapshot inside `useMuscleStatus`. Every user preference — including the body
  map's figure and colour mode and the optional height and body-fat inputs — is a
  field of `AppSettings`, so there is exactly one persisted preference path.

**The single most important invariant:** never construct a new object inside a
`getSnapshot` function. Return the stored reference; replace it only when a
value actually changed.

### 2.2 The data-version invalidation counter

```ts
// src/features/internal/dataVersion.ts
let version = 0;                       // bumped by every successful write
export function bumpDataVersion(): void
export function useDataVersion(): number
```

Repositories persist silently — they do not notify anyone. Instead:

1. A mutating feature (`useBodyWeight.save`, `useHistory.remove`,
   `activeWorkoutStore.finish`, …) writes through its repository and then calls
   `bumpDataVersion()`.
2. Every read-only hook puts `useDataVersion()` in its `useEffect` dependency
   list (`useHistory`, `useStats`, `useBodyWeight`, `useWorkoutSummary`, …).
3. The version changes → the effect re-runs → the hook reloads from storage.

One write anywhere refreshes every open list. The snapshot is a plain number, so
identity checks are trivially satisfied and cannot loop.

### 2.3 Local component state

Short-lived UI state (a sheet being open, a selected tab, the text of a search
field) is plain `useState` in the component or hook. It is not lifted into a
store unless another screen genuinely needs it.

**What is deliberately absent:** zustand, redux, jotai, mobx, React context for
data, `useReducer`-based global stores, and any event bus. The draft workout is
the one piece of state that is also persisted: every mutating action goes through
`commit()`, which updates the snapshot and schedules a debounced write (see
section 2.5). Persistence there is a side effect of the store, not a second source
of truth — storage is only read once, at startup.

### 2.4 The implicit-session lifecycle (`activeWorkoutStore`)

There is no "start a workout" step in the UI, and the store is what makes that
work. The lifecycle is four members:

| Member | Kind | Behaviour |
| --- | --- | --- |
| `createDraft(options?)` | module-private factory | Builds a new draft with a fresh `id`, `startedAt: new Date().toISOString()` and `restTimer: null`. Only `ensureStarted` and `start` call it. |
| `ensureStarted(options?)` | module-private | Returns the current draft untouched, or creates one and writes it to the store. This is the whole mechanism: logging calls it. |
| `hasContent` | derived, on the snapshot | `!isDraftEmpty(workout)`, i.e. the draft holds **at least one exercise block**. Computed on every snapshot construction, never stored, so it cannot go stale. |
| `discardIfEmpty()` | action | Drops the draft when it has no exercise block at all and does nothing otherwise. Called from the workout screen's unmount cleanup. |

**Which actions may create a session is deliberate, not incidental:**

- **Content-adding actions auto-start.** `addExercise` and `addSet` both go through
  `ensureStarted()`, so a user who logs something gets a session stamped with the
  moment they logged it. `addSet` additionally creates the exercise block when the
  draft does not hold it, which is why a set logged from a stale list can no longer
  vanish. `start()` stays public for deliberate entry points (exercise detail,
  muscle detail, "Repeat this workout") and always replaces whatever was in the
  store.
- **Every other action is a no-op on an idle store.** `removeExercise`,
  `removeSet`, `duplicateSet`, `updateSet`, `toggleSetDone`, the rest-timer actions
  and the metadata setters (`setTitle`, `setNotes`, `setBodyWeight`) all go through
  a `mutate()` helper that returns early when `store.get()` is `null`. You cannot
  edit a session that does not exist, and a stray `removeSet` from a stale list can
  never resurrect one. Only *adding content* begins a session.

**`workout !== null` is not "a session is in progress".** Opening the logger creates
a draft immediately, so a non-null `workout` can be an untouched placeholder. That
is exactly why `hasContent` exists and why the home banner keys on it: an abandoned
draft must not advertise a workout with nothing in it. The corollary is the
`discardIfEmpty()` rule — a draft with no exercise block is throwaway, while a block
with no sets yet is real work (the user picked a movement) and survives leaving the
screen.

**Timestamps are preserved, never rebuilt.** `startedAt` is stamped when the draft
is created (i.e. at the first logged thing, or at deliberate entry), and
`finish()` derives `durationSeconds` from that timestamp, `date` from the day it
started (so a session crossing midnight stays on the training day) and `finishedAt`
from the save moment. Per set, `completedAt` is written when the set is marked done
and deleted when it is un-marked. Nothing recomputes `startedAt` at save time, which
is what keeps a two-hour session from claiming a zero-second duration.

### 2.5 Draft persistence (`src/data/repositories/draftRepository.ts`)

The draft is the only state the user creates continuously, so it is the only state
that is also persisted — and persistence is a side effect of the store, not a
second source of truth. Storage is read exactly once, at startup.

- **One write path.** Every action mutates through a module-private `commit(next)`
  that sets the snapshot and schedules a save 400 ms later. A burst of stepper taps
  therefore produces one write, not twenty. `commit(null)` clears storage
  immediately and is chained after any pending save, so a clear cannot be overtaken.
- **Flush on background.** An `AppState` listener flushes the pending save when the
  app leaves the foreground, which is the moment an app kill is most likely.
- **Restore once.** `initActiveWorkout()` (called by `AppBootstrap`) reads the
  envelope, sanitizes it and only writes to the store when it is still empty. A
  draft created while the restore was in flight wins.
- **Sanitize on read.** A draft is user-generated local state, not trusted input:
  `parseStoredDraft` validates the version and the start timestamp, drops unreadable
  sets and exercise blocks individually, clamps RPE, defaults the flags and drops a
  rest timer whose `endsAt` has passed. An envelope that is not an object at all is
  removed, so the app cannot restart into the same bad state.
- **Cleared by its own lifecycle.** `finish()`, `discard()`, and a successful backup
  restore all remove the stored copy.

---

## 3. Data model

Six entities in `src/domain/types.ts`, plus the three measurement types the balance
feature added (`GirthSite`, `GirthReading`, `BodyMeasurementEntry`). **Sets are
embedded inside sessions**, so a session is written and deleted atomically and a set
can never be orphaned. All timestamps are ISO strings; **all weights are kilograms**
and **all lengths are centimetres** — `lbs` and `in` exist only as display
conversions in `src/lib/units.ts`.

```
Exercise ──┬──< ExerciseSet (embedded in WorkoutSession)
           └──< PersonalRecord

WorkoutSession 1──* ExerciseSet (embedded array `sets`)

BodyWeightEntry        (independent, 1 per calendar day)
BodyMeasurementEntry   (independent, 1 per calendar day, centimetres)
AppSettings            (independent, single object)
```

| Entity | Fields | Notes |
| --- | --- | --- |
| **Exercise** | `id`, `name`, `muscleGroup`, `equipment`, `notes?`, `isCustom`, `createdAt` | `muscleGroup`: chest, back, legs, shoulders, arms, core, fullBody. `equipment`: barbell, dumbbell, machine, cable, bodyweight, other. 40 seeded (`isCustom: false`) + user-created. |
| **ExerciseSet** | `id`, `exerciseId`, `setNumber`, `reps`, `weightKg`, `rpe?`, `isWarmup`, `isDone`, `restSeconds?`, `completedAt?`, `notes?` | Embedded in `WorkoutSession.sets`; never stored alone. Warmup sets and sets with `isDone: false` contribute nothing to volume or PRs. |
| **WorkoutSession** | `id`, `date`, `title?`, `durationSeconds`, `bodyWeightKg?`, `notes?`, `sets[]`, `startedAt`, `finishedAt?` | `date` is `yyyy-mm-dd`, the day the session started. `sets` is stored atomically with the session. |
| **BodyWeightEntry** | `id`, `date`, `weightKg`, `note?` | At most one per calendar day; a second write updates the existing entry. |
| **BodyMeasurementEntry** | `id`, `date`, `readings[]`, `note?` | A tape-measure session. At most one per calendar day, and a second write **replaces** that day's readings rather than merging them. `readings` is `GirthReading[]` — `{ site, cm? }` for the five midline sites (`neck`, `shoulders`, `chest`, `waist`, `hips`) and `{ site, leftCm?, rightCm? }` for the four paired ones (`upperArm`, `forearm`, `thigh`, `calf`). Every value is centimetres, rounded to 0.1 cm, sanitised on read and on write (see §1.4). |
| **PersonalRecord** | `id`, `exerciseId`, `type`, `value`, `achievedAt`, `sourceSetId?`, `sessionId?` | `type`: `maxWeight`, `maxReps`, `estimated1RM`, `maxVolume`. One record per `(exerciseId, type)`; the highest value wins. |
| **AppSettings** | `weightUnit`, `themeMode`, `healthKitEnabled`, `onboardingCompleted`, `defaultRestSeconds`, `bodyGender`, `muscleColorMode`, `heightCm?`, `bodyFatPercent?`, `referenceSex?`, `lengthUnit?` | Stored as one object, merged over `DEFAULT_SETTINGS` (kg, dark, false, false, 90, male, volume, then four `undefined`). The four optional fields are **optional on purpose**: `undefined` means "not provided" and is a legal stored value, so `withDefaults()` must coalesce them and never require them. `referenceSex` selects the strength-standard table and is **never** derived from `bodyGender` (which only picks the silhouette and the FFMI band set); `lengthUnit` is display only. `healthKitEnabled` is a placeholder — HealthKit is not implemented. |

**Storage keys** (from `src/data/storage.ts`, versioned for future migrations):

```
ironlog.v1.exercises     Exercise[]
ironlog.v1.sessions      WorkoutSession[]  (sets embedded)
ironlog.v1.bodyWeights   BodyWeightEntry[]
ironlog.v1.prs           PersonalRecord[]
ironlog.v1.measurements  BodyMeasurementEntry[]  (centimetres, one per calendar day)
ironlog.v1.settings      AppSettings       (every preference, incl. heightCm, bodyFatPercent,
                                            referenceSex and lengthUnit)
ironlog.v1.meta          { seeded: boolean }
ironlog.v1.activeWorkout { version, savedAt, workout } — the in-progress draft
```

One key lives outside that map by design: `ironlog.settings.themeMode` is written by
`src/theme/ThemeProvider.tsx` (`THEME_MODE_STORAGE_KEY`) so the theme can be resolved
before the settings store hydrates.

One AsyncStorage JSON blob per entity — fine for thousands of sessions, not
designed for millions. There is no migration path yet; the `v1` segment reserves
the room for one.

---

## 4. Startup sequence

```
app/_layout.tsx  (module scope)
  └─ SplashScreen.preventAutoHideAsync()

RootLayout effect
  └─ SplashScreen.hideAsync()
       ↓
AppBootstrap  (startup gate, mounted around the router)
  ├─ initSettings()               → settingsRepository.primeCache() → settings store
  ├─ exerciseRepository.ensureSeeded() → 40 seed exercises on first launch only
  ├─ initActiveWorkout()          → restores the persisted draft, if any
  └─ ready → renders children
```

All three startup tasks are idempotent and wrapped so that a storage failure is
logged (`console.warn`) and the app continues with defaults instead of hanging on
a spinner. `initActiveWorkout()` deliberately does not overwrite a draft the user
created while the restore was still in flight.

---

## 5. Non-goals

These are design decisions, not missing pieces:

| Non-goal | Why |
| --- | --- |
| **No backend** | The app is a personal training log. There is no server, no API client, no auth, no session tokens, and no network permission requirement. |
| **No network calls at all** | Not even for fonts or assets — everything is bundled. The app works offline forever, and an airplane-mode device behaves identically. |
| **No analytics, crash reporting or telemetry** | No tracking SDK, no user identifiers, no event pipeline. Nothing leaves the device except what the user explicitly shares: a backup or CSV file, or the developer export document. |
| **No accounts / cloud sync / multi-device restore** | Would require a backend plus conflict resolution. Deliberately out of scope for v1. |
| **No state or data-fetching library** | `useSyncExternalStore` plus repositories covers every case at a fraction of the surface area. |
| **No third-party UI kit, Tailwind, chart library, icon font or date library** | Each adds native or build surface for something already implemented in-repo. See [`DEPENDENCIES.md`](./DEPENDENCIES.md#intentionally-avoided). The single exception is `react-native-body-highlighter`, because four anatomical silhouettes cannot sensibly be hand-authored; it is wrapped once, in `src/components/body/BodyMap.tsx`. |
| **No `ios/` or `android/` directory in git** | Continuous Native Generation: native projects are produced by `expo prebuild` / EAS Build from `app.config.ts` and its config plugins. Never create or edit them by hand. |
| **No supported web target** | `react-dom`, `react-native-web` and `@expo/metro-runtime` are declared so the bundle can be previewed in a browser (`npm run web`), and `app.config.ts` carries a `web` block for that, with `platforms` set to `['ios', 'android', 'web']` and `web.output: 'single'`. Nothing is tested in a browser, and the share sheet, file system and haptics degrade there. A web render is a composition check, not a target. |
| **No assertions about unimplemented features** | The planned items in `PROJECT_META.roadmap` (HealthKit, local notifications, workout templates, per-exercise progression detail, localisation and body-composition history at medium priority, then Apple Watch, cloud sync and plate calculator at low priority) stay listed as planned in `PROJECT_META` and in the README until they ship. Draft persistence and CSV/JSON backup shipped in the Unreleased work and were removed from the roadmap. |
| **No composite "muscle balance score"** | The four balance signals are reported separately on purpose: any single 0–100 number would have to weight strength against volume against trend against symmetry, and no published weighting exists. The same reasoning excludes absolute circumference norms, ANSUR-II percentiles, Navy body-fat from girth and any diagnosis from the waist card. See [`MUSCLE_BALANCE.md`](./MUSCLE_BALANCE.md) §1 and §8. |

### Known limitations worth knowing before extending the app

- **Offline-only means no cloud copy.** A manual JSON backup can be written and
  restored, but deleting the app without one deletes all training data, and there
  is no automatic backup.
- **Draft recovery is best-effort.** The active workout is written on a 400 ms
  debounce and flushed when the app backgrounds; a hard kill inside that window
  can still lose the last edit.
- **The rest timer is JS-side.** iOS pauses JS timers while the app is
  suspended, so the countdown jumps on return; the absolute `endsAt` stays
  correct, but no local notification is scheduled.
- **Exercise deletion cascades with no undo** (sets removed from every session,
  PRs deleted).
- **Weights are kg with limited precision.** Repeated kg↔lbs switches can drift
  by a few hundredths of a pound.
- **Charts have no zoom, pan or value tooltips.**
- **The body map cannot animate per path.** The library owns its SVG paths, so the
  only available transition is a whole-figure cross-fade.
- **Body composition is a snapshot, not a history.** `computeBodyComposition` runs on
  the latest weigh-in plus the current settings and nothing is stored, so there is no
  BMI/FFMI trend over time. Correcting a weight or the height changes today's band
  retroactively.
- **Two body-composition inputs are optional.** `heightCm` and `bodyFatPercent` are
  `undefined` until the user sets them, and the store *clears* a value outside
  100–250 cm / 3–60 % instead of clamping it, so a mistyped height silently returns
  the card to its "Add your height…" state. That is deliberate: a stored nonsense
  number would be worse than no number.
- **iOS first in practice.** `platforms` is `['ios', 'android', 'web']` and nothing is
  iOS-locked in code, but the layout and safe-area work were tuned on iOS.
- **Strength standards cover 7 of the 16 muscles.** Only the five anchor lifts have a
  ratio table, so arms, core, calves, tibialis, adductors and trapezius report
  `no-standard` — a coverage limit, not a finding about the user. The standards are
  community percentiles rather than clinical norms, there is no age correction, and
  bodyweight ratios systematically under-rank heavier lifters.
- **Tape measurements include fat, bone and water**, so the ISAK technical error of
  0.5–1.0 cm governs every delta. There is no per-set side, so only girth asymmetry
  is computable, and the waist card is a screening prompt rather than a diagnosis.
- **The balance report is recomputed, not stored.** A settings change (reference
  sex, height, display unit) re-derives every tier and flag from the same stored
  lists, which is why the report cache is keyed on the settings as well as the data
  version.
- **No VoiceOver audit yet**, although interactive elements set accessibility
  roles and labels. The body map is the screen where this matters most: it is one
  `accessibilityRole="image"` with a summary label, and the detail lives in
  `MuscleListFallback`.

---

## 6. Working rules (short form)

1. Read `src/domain/types.ts` and `src/domain/calc.ts` first — every number on
   screen comes from there.
2. Never write to AsyncStorage outside `src/data/`. Add a repository method.
3. Call `bumpDataVersion()` after every successful write.
4. Never build an object inside a `getSnapshot` function.
5. Weights are kg in storage; convert only for display.
6. All dates are ISO strings; use `src/lib/dates.ts`, never a date library.
7. Routes stay thin; logic goes in `src/features/`.
8. Do not create or edit `ios/` or `android/` by hand.
9. `npx tsc --noEmit` and `npx jest --ci` before declaring a change done.

The same rules appear, in more detail, in [`AGENTS.md`](../AGENTS.md) and
`PROJECT_META.notesForNextAgent` (`src/features/export/projectMeta.ts`).
