# IronLog

**An offline-first strength-training log for iOS.** Log exercises and sets, follow
progression and personal records, track body weight, read BMI / FFMI / lean mass
off your latest weigh-in, check which muscles are strong, under-trained or lagging
against realistic strength standards, log tape measurements and their left/right
difference, and review history and statistics — on top of an
**anatomical muscle body that is the home screen**, shaded by how much work each of
your 16 muscle groups has actually received.
Everything stays on the phone: no account, no backend, no network calls, no
analytics. It is built with Expo SDK 58 (managed workflow, Continuous Native
Generation — there is no `ios/` or `android/` folder in the repository), React
Native, TypeScript in strict mode and Expo Router, developed on Windows and
shipped as an iOS binary through EAS Build. One feature is unusual enough to
mention up front: the app contains a **developer export** that generates a
complete handoff document — architecture, data model, feature status, known
limitations, changelog, roadmap, file tree — as Markdown or plain text, intended
to be pasted into another AI agent.

---

## Status

The app is **feature-complete against its own v1.3 scope, and it runs**: 18 route
files in `app/`, all seven tabs-and-modals flows wired, **27 test suites holding
1007 tests**, `npx tsc --noEmit` clean in strict mode and `npx eslint src app`
clean. Everything listed as "Done" below exists in this repository today.

It is **not shipped**. There is no App Store listing, no TestFlight build in this
repository, no CI run history (the git repository has no commits yet), and no
VoiceOver audit has been performed. The distribution-only paths — signing,
device registration, sideloading — are documented but have not been executed from
this checkout. Anything not implemented is listed under
[Known limitations](#known-limitations--not-implemented) instead of being claimed.

---

## Features

Every row below is implemented in the file(s) named. Status vocabulary matches
the app's own self-description in `src/features/export/projectMeta.ts`, which is
the source of truth for the in-app developer export.

| Feature | Status | Where |
| --- | --- | --- |
| **Muscle balance** — `/muscle-balance` answers four separate questions per muscle instead of one score: strength against bodyweight standards, training volume, within-user development, and (optionally) size. A "needs attention" card lists the three muscles with an action flag. | Done | `app/muscle-balance.tsx`, `src/domain/muscleBalance.ts`, `src/features/balance/useMuscleBalance.ts`, `src/components/balance/` |
| **Strength tiers vs. bodyweight standards** — five anchor lifts (bench, squat, deadlift, overhead press, barbell row) rated Beginner → Elite against male or female ratio tables, from the best e1RM of the last 90 days over the nearest weigh-in. Seven of the sixteen muscles have a standard; the rest read "no strength standard" rather than "weak". | Done | `src/domain/strengthStandards.ts`, `src/domain/muscleBalance.ts`, `app/muscle/[slug].tsx` |
| **Tape measurements with symmetry** — nine girth sites, one entry per calendar day, five midline and four measured on both sides, with the left/right difference flagged at 1.0 cm and every trend compared against the 0.5–1.0 cm technical error. | Done | `app/measurements.tsx`, `src/domain/girth.ts`, `src/data/repositories/measurementRepository.ts`, `src/features/balance/useMeasurements.ts` |
| **Waist/hip health reference** — waist-to-hip, waist-to-height and the WHO waist bands on their own card, never part of a muscle ranking and never a diagnosis. | Done | `src/domain/girth.ts`, `app/muscle-balance.tsx` |
| **Muscle body home screen** — the anatomy figure owns the first viewport: front/back silhouettes, male/female figures, legend and primary CTA, with the body-composition band, the weight input, the active-workout banner, last workout, records, body weight and quick actions re-hierarchised underneath. | Done | `app/(tabs)/index.tsx`, `src/components/body/BodyMap.tsx`, `src/features/body/useMuscleStatus.ts` |
| **Log a set without starting a workout** — logging the first exercise or set creates the session implicitly, stamped with a real `startedAt`; there is no start button to find and no empty "workout in progress" banner. | Done | `src/features/workout/activeWorkoutStore.ts`, `app/workout.tsx`, `app/exercise-picker.tsx` |
| **Body-composition readout (BMI / FFMI / lean mass)** — one band above the muscle map, derived from the latest weigh-in plus the height and body-fat settings, each figure with its category label and a "not medical advice" footnote; every column degrades on its own. | Done | `src/domain/bodyComposition.ts`, `src/components/body/CompositionCard.tsx`, `app/(tabs)/index.tsx` |
| **Height and body-fat settings** — optional `heightCm` / `bodyFatPercent`, editable in the Settings "Body" section, validated to 100–250 cm and 3–60 % and cleared when out of range. | Done | `app/(tabs)/settings.tsx`, `src/features/settings/useSettings.ts`, `src/domain/types.ts` |
| **Heatmap scoring** — 6 discrete levels over a fixed grey → red → orange → yellow → yellow-green → green palette, from 16 muscles scored as weighted sets in a rolling 7-day window (primary `1`, secondary `0.5`, warmups excluded). | Done | `src/domain/muscleStatus.ts`, `src/components/body/HeatmapLegend.tsx` |
| **Volume / Recency colour mode** — the same six colours answer either "how much this week" or "how long since"; switchable on the home screen and persisted. | Done | `src/domain/muscleStatus.ts`, `app/(tabs)/index.tsx` |
| **Muscle detail screen** — level badge, three stat tiles, 7-day weighted-set chart, exercises that train the muscle (primary movers first, 30-day usage counts), recent sessions, a **Strength** card with the anchor-lift tier and the lift behind it, a **Development** card with the within-user strength trend, a **Size** card with the latest girth values and the left/right difference, and a "Train this muscle" action that builds a workout from its primary movers. | Done | `app/muscle/[slug].tsx` |
| **Neglected list** — the up-to-three least recently trained muscles, with a positive empty state when everything was hit this week. | Done | `src/components/body/NeglectedList.tsx` |
| **Per-exercise muscle targeting** — curated primary (`1`) / secondary (`0.5`) targets for all 40 seeded movements, derived at read time from the exercise name, with the coarse muscle group as a fallback for custom exercises. | Done | `src/domain/exerciseMuscles.ts`, `src/domain/muscles.ts` |
| **Per-set muscle feedback** — each exercise card names the muscles it targets, the workout header summarises everything trained so far, and completing a set shows a banner naming the primary muscles it just hit. | Done | `app/workout.tsx` |
| **Per-session muscle summary** — a body map built from that session's sets only, per-muscle set/volume rows, and a per-muscle delta against the previous session. | Done | `app/session/[id].tsx` |
| **Accessible muscle list** — all 16 muscles as plain rows with a colour dot, name and recency; always rendered, and the colour-blind and VoiceOver path through the map. Every legend swatch is spelled out in words too. | Done | `src/components/body/MuscleListFallback.tsx`, `src/components/body/HeatmapLegend.tsx` |
| **Exercise library** — 40 seeded movements, create/edit/delete custom exercises with muscle group and equipment, case-insensitive search, muscle-group and equipment filters. Deleting an exercise cascades to its sets and records. | Done | `app/(tabs)/exercises.tsx`, `src/features/exercises/useExercises.ts`, `src/data/seed/exercises.ts`, `src/data/repositories/internal/cascade.ts` |
| **Live workout and set tracking** — add exercises, add/edit/duplicate/delete sets, reps, weight and RPE 1–10, warmup flag, done flag; a new set inherits reps and weight from the previous one. | Done | `app/workout.tsx`, `src/features/workout/activeWorkoutStore.ts` |
| **Exercise picker** — multi-select modal over the library with search and filters, grouped by muscle group, inline "create exercise". | Done | `app/exercise-picker.tsx` |
| **Rest timer** — starts automatically when a work set is completed, uses the configured default duration, can be skipped or extended by 15 s, survives navigation, and is derived from an absolute `endsAt` so it cannot drift. | Done | `src/features/workout/useRestTimer.ts`, `app/workout.tsx` |
| **Interrupted-workout recovery** — the live draft is written to AsyncStorage on a 400 ms debounce and restored at startup, so an app kill, a crash or a low-memory termination no longer loses the session; the write is flushed when the app backgrounds. | Done | `src/data/repositories/draftRepository.ts`, `src/features/workout/activeWorkoutStore.ts`, `src/features/app/AppBootstrap.tsx` |
| **Backup, restore and CSV export** — a versioned, self-describing JSON backup of exercises, sessions with every set, body weight, records and settings; validated restore from the system file picker that previews row counts and replaces all data only after confirmation; sessions/sets as RFC-4180 CSV for spreadsheets. Share sheet with clipboard fallback. | Done | `src/features/backup/`, `src/data/repositories/backupRepository.ts`, `app/(tabs)/settings.tsx` |
| **Workout sessions and summary** — sessions persist on finish with duration and their embedded sets; the summary compares each exercise against the previous session and lists the records it produced. | Done | `app/session/[id].tsx`, `src/features/workout/useWorkoutSummary.ts` |
| **Body weight tracking** — one entry per calendar day, 7 / 30 / 90 / all-time windows, line chart, latest / average / trend, backfill chips for recent missed days. | Done | `app/bodyweight.tsx`, `src/features/bodyweight/useBodyWeight.ts` |
| **Progression and personal records** — detects max weight, max reps, estimated 1RM (Epley) and max set volume; recalculated when a session is finished. | Done | `src/domain/calc.ts`, `src/data/repositories/personalRecordRepository.ts` |
| **History and calendar** — sessions grouped by day, a six-week month calendar with session dots, month-grouped session list, session deletion. | Done | `app/(tabs)/history.tsx`, `src/features/history/useHistory.ts` |
| **Statistics** — volume by muscle group, a **muscle-balance summary** (the muscles with an action flag, with a "View" link into `/muscle-balance`), 12-week volume trend, training frequency, weekly streak, lifetime totals, top personal records, body-weight trend. | Done | `app/(tabs)/stats.tsx`, `src/features/stats/useStats.ts`, `src/features/balance/useMuscleBalance.ts` |
| **Exercise detail** — per-movement hero, current records, estimated-1RM trend, recent sessions, per-session volume chart, edit sheet. | Done | `app/exercise/[id].tsx` |
| **Onboarding** — three paged slides (no gesture library, plain paging `ScrollView`), sets the `onboardingCompleted` flag. | Done | `app/onboarding.tsx`, `app/index.tsx` |
| **Settings** — units (kg/lbs display), appearance (dark/light/system), body map (figure and colour mode), a **Body** section with the optional height and body-fat inputs the BMI/FFMI band needs, default rest duration, the **reference sex for strength standards** and the **measurement unit**, HealthKit placeholder, version/about block, developer-export entry. | Done | `app/(tabs)/settings.tsx`, `src/features/settings/useSettings.ts`, `src/theme/ThemeProvider.tsx` |
| **Reference-sex setting** — `referenceSex` (`male` / `female`, optional) picks the strength-standard table. Deliberately independent of the body-map *Figure*: it is asked once, may be cleared (which hides every strength tier), and is never inferred from `bodyGender`. | Done | `app/(tabs)/settings.tsx`, `src/domain/types.ts`, `src/features/settings/useSettings.ts` |
| **Measurement-unit setting** — `lengthUnit` (`cm` / `in`, optional) is a display preference only: every measurement is stored in centimetres and converted once, at the screen edge, through `src/lib/units.ts`. | Done | `app/(tabs)/settings.tsx`, `src/lib/units.ts` |
| **In-app developer export** — generates the complete project brief as Markdown or plain text; share as a file or copy to the clipboard; preview with a section list. | Done | `app/developer-export.tsx`, `src/features/export/projectMeta.ts`, `src/features/export/developerExport.ts`, `src/features/export/useDeveloperExport.ts` |
| **Design system** — 14 UI primitives, 2 SVG chart primitives, 5 body components, 5 balance components, 44 hand-written SVG icons, dark/light token sets with WCAG-AA-checked text pairs. | Done | `src/components/ui/`, `src/components/charts/`, `src/components/body/`, `src/components/balance/`, `src/components/icons/`, `src/theme/tokens.ts` |
| **HealthKit sync** — a settings toggle exists as a placeholder only | Planned — not implemented | `app/(tabs)/settings.tsx` (`healthKitEnabled`), no native code |
| **Apple Watch app** | Planned — not implemented | — |
| **Cloud sync / accounts** | Planned — not implemented | — |

---

## Tech stack

Versions are copied from `package.json` exactly as declared. A full account of
every package, its role and what is deliberately absent is in
[`docs/DEPENDENCIES.md`](./docs/DEPENDENCIES.md).

| Layer | Choice | Version (from `package.json`) |
| --- | --- | --- |
| SDK | `expo` — managed workflow / Continuous Native Generation | `~58.1.1` |
| Runtime | `react-native` | `0.88.1` |
| UI runtime | `react` | `19.3.0` |
| Language | `typescript`, `strict: true`, `@/*` → `src/*` | `~6.0.3` |
| Routing | `expo-router` — file-based, `experiments.typedRoutes: true` | `~58.0.34` |
| Persistence | `@react-native-async-storage/async-storage` behind typed repositories | `2.2.0` |
| Vector drawing | `react-native-svg` — charts, icons, body map | `15.16.0` |
| Anatomy | `react-native-body-highlighter` — the four body SVG assets and the `Body` component (MIT; see [`ACKNOWLEDGEMENTS.md`](./ACKNOWLEDGEMENTS.md)) | `3.2.0` |
| Web preview | `react-dom`, `react-native-web`, `@expo/metro-runtime` — a browser preview target only, **not** a product target | `19.3.0` / `^0.21.4` / `~58.0.17` |
| Native screens | `react-native-screens` / `react-native-safe-area-context` | `~4.30.1` / `~5.11.1` |
| State | Module-level stores + `useSyncExternalStore` + a data-version counter. No state library. | — |
| Styling | `StyleSheet` + design tokens in `src/theme`. No NativeWind, no Tailwind. | — |
| Dates | `src/lib/dates.ts`, dependency-free. No date library. | — |
| Tests | `jest` with the `jest-expo` preset | `~30.5.2` / `~58.0.16` |
| Lint | `eslint` + `eslint-config-expo` (flat config) | `^9.39.5` / `~58.0.4` |
| Build | EAS Build (cloud macOS), profiles in `eas.json` | — |

Supporting Expo modules, all pinned to the SDK 58 range: `expo-blur ~58.0.6`,
`expo-clipboard ~58.0.4`, `expo-constants ~58.0.16`, `expo-dev-client ~58.0.22`,
`expo-file-system ~58.0.15`, `expo-font ~58.0.12`, `expo-haptics ~58.0.8`,
`expo-linear-gradient ~58.0.4`, `expo-linking ~58.0.17`, `expo-sharing ~58.0.24`,
`expo-splash-screen ~58.0.15`, `expo-status-bar ~58.0.5`,
`expo-system-ui ~58.0.7`.

The ranges above are the declared ones; the SDK-58 patch releases installed in
`node_modules` are `expo` 58.1.1, `expo-file-system` 58.0.16,
`@expo/metro-runtime` 58.0.18 and `expo-router` 58.0.34. All four satisfy their
declared range, `npx expo-doctor` reports 20/20 checks passing, and
`expo-router` 58.0.34 peers on `@expo/metro-runtime ^58.0.18` — which is exactly
why that patch is present.

**Web is a preview only.** `react-dom`, `react-native-web` and
`@expo/metro-runtime` are declared so the JS bundle can be opened in a browser
(`npm run web`) for a quick layout check on the machine you are developing on.
That target is *not* supported, tested or shipped: `app.config.ts` keeps
`platforms: ['ios', 'android', 'web']` with `web.output: 'single'` for exactly this
preview, no screen has a browser-specific layout, and every product decision —
safe areas, haptics, the share sheet, the file system — assumes iOS. Treat a
web render as a cheap way to see the composition, nothing more.

---

## Project structure

```
app/                          Expo Router routes — every file here is a screen or a navigator
  _layout.tsx                 Root: SafeAreaProvider -> ThemeProvider -> AppBootstrap -> Stack + StatusBar
  index.tsx                   Entry gate: onboarding vs tab shell (redirect only)
  onboarding.tsx              Three-slide welcome flow
  workout.tsx                 Live workout logger (sets, RPE, rest timer, finish, muscle feedback)
  exercise-picker.tsx         Modal multi-select over the exercise library
  developer-export.tsx        Developer export: format, preview, share, copy
  bodyweight.tsx              Body-weight entry, trend chart, entry history
  (tabs)/_layout.tsx          Five-tab bar: Body, Exercises, History, Stats, Settings
  (tabs)/index.tsx            Muscle body home screen (composition band, weight input, map, dashboard)
  (tabs)/exercises.tsx        Exercise library with search and filters
  (tabs)/history.tsx          Calendar plus month-grouped session list
  (tabs)/stats.tsx            Volume, frequency, streak, records, body weight
  (tabs)/settings.tsx         Units, appearance, body map, body, training, data, health, developer, about
  exercise/[id].tsx           Per-exercise detail and records
  muscle/[slug].tsx           Muscle detail: level, 7-day chart, Strength / Development / Size, train action
  muscle-balance.tsx          Muscle balance: coverage, focus, all 16 rows, lift ratios, development, size, waist
  measurements.tsx            Tape measurements: nine girth sites, one entry per day, left/right
  session/[id].tsx            Finished-session report card, muscles trained, repeat, delete

src/                          Everything reusable (non-route)
  components/
    ui/                       14 primitives: Screen, Card, Button, SectionHeader, StatTile,
                              Chip, EmptyState, Stepper, ProgressRing, ListRow,
                              SegmentedControl, Divider, FadeIn, Sheet (+ barrel, useReduceMotion)
    charts/                   BarChart, LineChart — react-native-svg (+ barrel)
    body/                     BodyMap, HeatmapLegend, MuscleListFallback, NeglectedList,
                              CompositionCard (+ barrel)
    balance/                  StrengthTierBadge, SignalBar, BalanceRow, FocusCard,
                              HowToMeasureSheet (+ barrel)
    icons/                    44 inline SVG icons + IconBase, types, defaults (+ barrel)
    dev/                      ComponentGallery — design-QA surface, not wired to a route
  data/
    storage.ts                Typed AsyncStorage JSON layer with a serialized write queue
    repositories/
      exerciseRepository.ts   Library CRUD, idempotent seeding, search
      sessionRepository.ts    Session upsert/list/range, previous-session lookups
      bodyWeightRepository.ts One entry per day, chart-point mapping
      personalRecordRepository.ts  PR persistence, per-exercise replacement
      settingsRepository.ts   Settings object with a synchronous cache and listeners
      backupRepository.ts     Bulk read / replace used by backup and restore
      draftRepository.ts      Versioned in-progress draft envelope + sanitization
      measurementRepository.ts  Tape measurements, one entry per day, sanitized per value
      index.ts                The import surface for the repository layer
      internal/cascade.ts     Referential cleanup when an exercise is deleted
    seed/exercises.ts         The 40 built-in movements
  domain/
    types.ts                  The six persisted entities (+ the draft types), GirthSite,
                              GirthReading and BodyMeasurementEntry, enums, DEFAULT_SETTINGS
    calc.ts                   Pure maths: volume, 1RM, PRs, progression, streaks, weekly series
    bodyComposition.ts        BMI, lean mass, FFMI, height-normalised FFMI and their bands
    muscles.ts                Anatomy taxonomy: 23 body slugs, the 16 scored muscles, group mapping
    exerciseMuscles.ts        Derived per-exercise primary (1) / secondary (0.5) targeting
    muscleStatus.ts           Scoring model: 6 levels, volume + recency thresholds, LEVEL_COLORS
    trend.ts                  median / mean / percentChange / round / isNoise / splitWindow /
                              medianHalfChange — the numeric base of the four balance signals
    strengthStandards.ts      The five anchor lifts, their male/female ratio tables, TIER_LABELS
                              and STANDARDS_VERSION (the single source of every threshold)
    girth.ts                  The nine tape sites, girthTrend, asymmetry and the WHO waistBands
    muscleBalance.ts          The aggregator: computeMuscleBalance -> 16 rows + coverage,
                              liftRatios and the separate waist card
  features/
    index.ts                  Public barrel — the only import surface for routes
    internal/store.ts         createStore / useStore (useSyncExternalStore primitive)
    internal/dataVersion.ts   bumpDataVersion / useDataVersion invalidation counter
    app/                      AppBootstrap.tsx — startup gate: settings hydration,
                              library seeding, draft restore
    backup/                   backup/restore/CSV service, useBackup, BackupSheet
    balance/                  useMuscleBalance (report cache keyed on dataVersion + settings + clock),
                              useMeasurements (tape-measure read model)
    body/useMuscleStatus.ts   Cached muscle-status read model, keyed on (dataVersion, mode, clock)
    exercises/                useExercises, useExercise, ExerciseFormSheet
    workout/                  activeWorkoutStore (implicit-session state machine, draft persistence), useRestTimer, useWorkoutSummary
    history/useHistory.ts     Sessions by day, month filter, deletion
    stats/useStats.ts         Volume, frequency, streak, top PRs
    bodyweight/useBodyWeight.ts  Range windows, series, latest/average/trend
    settings/useSettings.ts   Settings store, initSettings, snapshot accessor
    export/                   projectMeta, developerExport, useDeveloperExport
  lib/
    dates.ts                  Dependency-free date maths and formatting
    units.ts                  kg <-> lbs and cm <-> in conversion (storage is always kg / cm)
    id.ts                     Offline id generation
  theme/
    tokens.ts                 Spacing, radius, type scale, durations, touch target, colour roles
    ThemeProvider.tsx         dark / light / system resolution + native root background
    index.ts                  Barrel

assets/images/                App icon, splash icon, adaptive icon, favicon
docs/                         ARCHITECTURE, BUILD_IOS, DEPENDENCIES, INSTALLATION, IOS_READINESS, TESTING, MUSCLE_BALANCE
ACKNOWLEDGEMENTS.md           Third-party licences and the asset-provenance note
CHANGELOG.md                  1.0.0 – 1.3.0 history, plus the Unreleased gaps
.github/workflows/            ios-build.yml
```

`app/` holds routes only; everything reusable lives in `src/`. The layer rules are
in [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md).

---

## Screens

Every route below exists as a file under `app/`. Routes are the URL paths; the
`(tabs)` group is not part of the visible URL (`/(tabs)/history` is `/history`).

| Route | File | What it does |
| --- | --- | --- |
| `/` | `app/index.tsx` | Entry gate. Shows a spinner until settings hydrate, then redirects to `/onboarding` (first launch) or `/(tabs)`. Never renders UI of its own. |
| `/onboarding` | `app/onboarding.tsx` | Three paged slides (track, progress, agent handoff) with dots, Skip and a final "Get started" that persists `onboardingCompleted` and replaces the route with the tab shell. |
| `/(tabs)` | `app/(tabs)/index.tsx` | **Muscle body map (Home).** In this order: the header (wordmark, date, settings button); the active-workout banner — only when the draft actually holds an exercise; the **body-composition band** (BMI, normalised FFMI, lean mass, each with its category label and the "not medical advice" footnote, or the "Add your height…" call to action); the **always-available body-weight input** (comma or dot decimals, unit conversion, inline "Saved"); the Front/Back switch, male/female body map with the 6-level heatmap and its legend, and the Start/Continue workout action; the neglected-muscles list; the accessible list of all 16 muscles under the greeting; last workout; personal-record carousel; the 30-day body-weight chart; quick-action rows; and the colour-mode + figure controls. Pull to refresh forces a re-read of every read model. |
| `/(tabs)/exercises` | `app/(tabs)/exercises.tsx` | **Exercise library.** Search field, muscle-group chips, equipment chips, virtualised list, long-press sheet to edit or delete, round create button. |
| `/(tabs)/history` | `app/(tabs)/history.tsx` | **History.** Six-week month calendar with dots on training days, month navigation capped at the current month, the selected day's sessions, and a month-grouped list of the 20 most recent sessions. |
| `/(tabs)/stats` | `app/(tabs)/stats.tsx` | **Statistics.** Four KPI tiles, volume by muscle group, the **muscle-balance summary** (the muscles carrying an action flag, with a "View" action into `/muscle-balance`, or "Nothing needs attention right now"), 12-week volume line, 8-week frequency bars, top records, body-weight trend. |
| `/(tabs)/settings` | `app/(tabs)/settings.tsx` | **Settings.** kg/lbs; dark/light/system; the body map's figure and colour mode; a **Body** section with the optional height (100–250 cm) and body-fat (3–60 %) fields — out-of-range input is cleared and reported inline; the **Training** section with default rest chips, the **reference sex for strength standards** (Male/Female, clearable, with an explicit "Not set — strength tiers are hidden." state) and the **measurement unit** (cm/in, display only); body-weight and library shortcuts; a **Backup & restore** sheet (share/copy JSON, export CSV, restore with a parsed-count preview and a warning when a restore would remove local measurements); HealthKit placeholder switch; developer-export card; version/build/about. |
| `/workout` | `app/workout.tsx` | **Live workout.** Full-screen modal with **no start gate**: arriving creates a draft (and leaving discards it again when nothing was logged). The draft is persisted, so the session survives an app kill. A "trained so far" muscle summary under the top bar, exercise blocks each carrying the muscles they target, set rows with reps/weight steppers, RPE and warmup pills, duplicate and delete, a ~2 s banner naming the primary muscles a completed set just hit, floating rest-timer bar, editable title and notes, finish into a summary, discard with confirmation. |
| `/exercise/[id]` | `app/exercise/[id].tsx` | **Exercise detail.** Muscle/equipment hero, current records, estimated-1RM trend line, recent sessions, per-session volume bars, edit sheet, deep-link-safe not-found state. |
| `/muscle/[slug]` | `app/muscle/[slug].tsx` | **Muscle detail.** Level badge, region and "last trained", three stat tiles (weighted sets in 7 days, days since, level), a 7-day weighted-set bar chart with this-week and peak-day summary, the **Strength** card (the anchor-lift tier, the lift behind it, percent of intermediate on a `SignalBar`, confidence, an older-PR badge, or "No strength standard"), the **Development** card (the within-user 12-week strength trend, labelled as a trend and not as hypertrophy), the **Size** card (latest value, the noise-checked delta and the left/right difference for paired sites, with a shortcut into `/measurements`), the exercises that train this muscle (primary movers first, 30-day set counts, tap opens the exercise), the recent sessions that involved it, and a pinned "Train this muscle" action that starts a workout from its primary movers (append-to-current or replace when a draft exists). Unknown or missing slugs render a not-found state. |
| `/muscle-balance` | `app/muscle-balance.tsx` | **Muscle balance.** In order: the header with an info button that opens the methodology sheet; the **coverage strip** (how many of the 16 muscles carry a strength, volume and size signal); the **reference-sex prompt** when none is set; the **focus card** (the three muscles with an action flag, or a positive empty state); the **full 16-row table**, sortable by attention or name, each row carrying all four signals and opening the muscle; **strength vs. intermediate** for each anchor lift on a `SignalBar`; the three **coaching-heuristic lift ratios**; the **development** list; **size and symmetry**; and the separate **waist and health** card. Pull to refresh recomputes the report from storage. |
| `/measurements` | `app/measurements.tsx` | **Tape measurements.** The nine `GIRTH_SITES`, five midline and four paired (left and right), entered in the user's display unit and stored in centimetres; today / yesterday / recent-missed-day chips instead of a date picker; one entry per calendar day, replacing that day's readings wholesale; a "How to measure" sheet with the nine landmarks, the protocol and the 0.5–1.0 cm technical error; per-site history and deletion. |
| `/session/[id]` | `app/session/[id].tsx` | **Session report.** Totals, per-exercise breakdown with the comparison against the previous session, records produced, a "Muscles trained" section (a body map built from this session's sets only, per-muscle set and volume rows, and a per-muscle delta against the previous session), editable title/notes/body weight, "Repeat this workout", delete. |
| `/exercise-picker` | `app/exercise-picker.tsx` | **Picker modal.** Search, filters, library grouped by muscle group, rows write straight into the active draft (the first one starts the session), inline create-exercise sheet, pinned footer with the added count and a hint that follows the state ("Select an exercise to log it right away" with no draft, "Select an exercise to add" with one). |
| `/bodyweight` | `app/bodyweight.tsx` | **Body weight.** Stepper readout, today/yesterday/backfill chips, 7/30/90/all segmented range, trend chart with point selection, latest/average/trend tiles, editable entry list. |
| `/developer-export` | `app/developer-export.tsx` | **Developer export.** Format toggle (Markdown / plain text), live preview with character and byte size, share sheet, clipboard, and a list of the document's sections. |

Two navigators own the routing and are not screens themselves:
`app/_layout.tsx` (root `Stack`: splash hand-off, `SafeAreaProvider`,
`ThemeProvider`, `AppBootstrap`, `StatusBar`, per-route presentation options) and
`app/(tabs)/_layout.tsx` (the five-tab bar with explicit SVG icons: **Body**,
Exercises, History, Stats, Settings).

---

## Architecture

Five layers with a strict one-way import rule:

```
app/            routes: thin composition, no persistence, no maths
  -> src/features/       hooks + module stores = all application logic
       -> src/domain/    pure types and calculations, no I/O
       -> src/data/      repositories -> storage.ts -> AsyncStorage
       -> src/lib/       dates, units, ids (dependency-free helpers)
  -> src/components/ + src/theme/   shared presentation, usable from anywhere
```

**The rule:** routes may import features; features may import domain, data, lib,
components and theme. `components/` and `theme/` are shared and may be imported by
any layer. Nothing imports *upward* or sideways-inward: `domain/`, `data/` and
`components/` know nothing about `features/`, and no layer knows anything about
`app/`. That keeps the dependency graph acyclic.

| Layer | Rule |
| --- | --- |
| `app/` | Routes only. Compose hooks and components. No AsyncStorage, no volume/1RM/streak arithmetic, no shared state. Import from `@/features` (the barrel), not from individual feature folders. |
| `src/features/` | All app logic: read models, the live workout state machine, settings, the developer export. Calls `bumpDataVersion()` after every successful write. |
| `src/domain/` | Pure. `types.ts` defines the entities, `calc.ts` derives every training number, `bodyComposition.ts` derives BMI / lean mass / FFMI, `muscles.ts` / `exerciseMuscles.ts` / `muscleStatus.ts` define the anatomy taxonomy, the derived per-exercise targeting and the heatmap scoring, and `trend.ts` / `strengthStandards.ts` / `girth.ts` / `muscleBalance.ts` carry the four muscle-balance signals. No I/O, never mutates inputs, fully unit tested. |
| `src/data/` | One repository per entity; all writes funnelled through `storage.ts`'s serialized write queue. No React, no knowledge of features. |
| `src/lib/` | No React, no storage, no network. Only `todayISO()` and explicit `now` parameters read the clock, which is what makes dates testable. |
| `src/components/`, `src/theme/` | Presentational only. Data arrives through props; no repository or feature-hook imports. Colours come from `useTheme()`. |

**State** is hand-rolled in three parts:

1. `src/features/internal/store.ts` — a minimal observable store
   (`createStore` / `useStore`) read through `useSyncExternalStore`. The value
   lives in a module-level closure, so no provider and no prop drilling.
   Snapshots are **replaced, never mutated**, and `set` bails out on an unchanged
   reference. Never construct a new object inside `getSnapshot`, or React loops.
2. `src/features/internal/dataVersion.ts` — a global counter. Mutating features
   call `bumpDataVersion()` after a successful write; read-only hooks include
   `useDataVersion()` in their effect dependencies, so one write refreshes every
   open list.
3. Repositories stay dumb: they persist, they do not notify.

Details and invariants: [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md).

### Scoring model

The map answers one question at a time, and every muscle is reduced to one of six
discrete levels. The thresholds below are the ones implemented in
`src/domain/muscleStatus.ts`; they are quoted exactly, not rounded for prose.

**What is counted.** A set contributes only if it is `isDone` and **not**
`isWarmup`. Each contributing set is worth `1.0` for a muscle that is the primary
driver of the movement and `0.5` for a muscle that assists it
(`resolveMuscleTargets` in `src/domain/exerciseMuscles.ts`). If the same muscle is
somehow listed twice for one exercise, the higher weight wins, so one set can
never be worth more than `1.0` to a single muscle. Reps and weight do not affect
the score: a logged bodyweight set is real stimulus even though `setVolume`
scores it `0`.

**Volume mode** (the default) counts weighted sets in a rolling window of the
last 7 calendar days, today included.

| Weighted sets in 7 days | Level | Colour |
| --- | --- | --- |
| `0` (no data) | 0 | `#3F3F46` grey |
| `0 < sets < 2` | 1 | `#EF4444` red |
| `2 ≤ sets < 5` | 2 | `#F97316` orange |
| `5 ≤ sets < 10` | 3 | `#EAB308` yellow |
| `10 ≤ sets < 16` | 4 | `#84CC16` yellow-green |
| `sets ≥ 16` | 5 | `#22C55E` green |

**Recency mode** reuses the same six colours with inverted meaning: green means
*trained recently*, red and grey mean *neglected*.

| Days since the last qualifying set | Level | Meaning |
| --- | --- | --- |
| never trained | 0 | grey — no data at all |
| `days ≥ 8` | 1 | red — over a week ago |
| `6 ≤ days < 8` | 2 | orange — six to seven days ago |
| `4 ≤ days < 6` | 3 | yellow — four to five days ago |
| `2 ≤ days < 4` | 4 | yellow-green — two to three days ago |
| `days < 2` | 5 | green — today or yesterday |

**The colour modes do not change the palette, only its meaning.** `LEVEL_COLORS`
is a fixed six-entry array (grey, red, orange, yellow, yellow-green, green) in
level order, and the snapshot's `intensity` is `level + 1` — a 1-based index, which
is exactly what the SVG library expects. The legend reuses the same array and adds
the level number and a colour word to every swatch, so colour is never the only
signal.

**The neglected list** is the up-to-three muscles with the largest `daysSince`
across the whole supplied history, never-trained first. A muscle trained today is
not neglected at all; ties keep the `MUSCLES` order, so the list is deterministic.

### Body composition

`src/domain/bodyComposition.ts` is pure and dependency-free; `CompositionCard` on
the home screen only formats what it returns. The exact formulas, as implemented:

| Value | Formula | Rounded |
| --- | --- | --- |
| BMI | `weightKg / heightM²` | one decimal |
| Lean mass | `weightKg × (1 − bodyFatPercent / 100)` | one decimal |
| FFMI | `leanMassKg / heightM²` | one decimal |
| Normalised FFMI | `ffmi + 6.1 × (1.8 − heightM)` | one decimal |

`heightM` is `heightCm / 100`, and each result is rounded exactly once, at the end —
the normalised FFMI is computed from the *unrounded* FFMI, so no rounding error is
carried through the chain.

**BMI bands** (WHO, upper bound exclusive): `< 18.5` underweight, `< 25` normal,
`< 30` overweight, otherwise obese.

**Normalised FFMI bands.** These are a *fitness interpretation*, not a medical
classification — they say nothing about health and are not diagnostic:

| Normalised FFMI | Male | Female |
| --- | --- | --- |
| `< 18` / `< 15` | below average | below average |
| `< 20` / `< 17` | average | average |
| `< 22` / `< 19` | above average | above average |
| `< 24` / `< 21` | excellent | excellent |
| `< 26` / `< 23` | superior | superior |
| `≥ 26` / `≥ 23` | exceptional | exceptional |

**Inputs.** Body weight comes from the newest body-weight entry and height from
`AppSettings.heightCm`; both are required for BMI, so without either the card
offers the missing input instead of a number. Body fat
(`AppSettings.bodyFatPercent`) is optional: without it BMI still populates and the
FFMI / lean-mass fields stay `undefined`, which the card renders as a "Add body
fat %" call to action. Both settings are **optional by design** — `undefined` means
"not provided", never `0` — and the store **clears** a value that falls outside
100–250 cm or 3–60 % (or is non-finite) rather than storing it. The domain module
deliberately has a wider window (`(0, 300]` cm, `[0, 100)` percent) because it also
serves values that did not come from the Settings field; plausibility is the
settings layer's job, arithmetic is the domain's.

Nothing here is persisted as a derived number: BMI, FFMI and lean mass are
recomputed from the latest weigh-in plus the two settings on every render, so a
new weigh-in or a corrected height updates the band immediately.

### Muscle balance

`/muscle-balance` answers four questions separately, because they have different
evidence, different confidence and different consequences when they are wrong. The
full evidence record — every threshold, every caveat, the acceptance fixture and
the sources — is [`docs/MUSCLE_BALANCE.md`](./docs/MUSCLE_BALANCE.md); this is the
summary. The maths lives in `src/domain/muscleBalance.ts` and is pure; the screen
only formats what it returns.

1. **Strength** — five anchor lifts (Barbell Bench Press, Barbell Back Squat,
   Deadlift, Overhead Press, Barbell Row) are rated against male or female
   bodyweight-ratio tables in five tiers (Beginner, Novice, Intermediate, Advanced,
   Elite), from the best estimated 1RM of the last 90 days divided by the nearest
   weigh-in on or before the set date. Ratings reach muscles through primary
   targets only, so the bench press rates the chest and not the triceps or delts.
   **Seven of the sixteen muscles have an anchor lift**; the other nine report
   `no-standard`, which means "no statement is possible", never "weak".
2. **Volume** — weighted sets per muscle over a rolling 28 days, divided by 4, using
   the same primary `1` / secondary `0.5` weighting as the heatmap. The bands are
   the ones the volume evidence supports: `0` is **no data** (not "minimal"),
   `>0–3.9` **minimal**, `4–9.9` **low**, `10–20` **productive**, `>20` **high**.
   The top of the productive band is the same `SCORE_CONFIG.saturatingSets = 20`
   the body map saturates at, so the two features cannot disagree about what "a
   lot of weekly work" means.
3. **Development** — a **within-user** strength trend per muscle: per exercise, the
   median change between the two halves of the last twelve weeks, and per muscle
   the median of those. "Fast development" means fast relative to this user's other
   muscles, never relative to other people, and it is a strength trend — not a
   hypertrophy measurement.
4. **Size** (optional) — nine tape sites, latest value, the delta against the ISAK
   technical error (**0.5 cm** for neck, arm, forearm and calf; **1.0 cm** for
   shoulder, chest, waist, hips and thigh) and the left/right difference, which is
   flagged at **≥ 1.0 cm**. The waist, hip and height ratios live on their own card
   and never enter a muscle ranking.

Every muscle gets one verdict, first match wins: **`lagging`** on any `action`
flag, otherwise **`strong`**, otherwise **`on-track`**, otherwise **`no-data`**. A
`watch` flag blocks the `strong` headline but never causes `lagging`, so a tier-4
muscle carrying `low-volume` reads `on-track`.

**Three non-goals, stated so they are not mistaken for gaps:**

- **No 0–100 "overall muscle balance score".** Any single number would have to
  weight strength against volume against trend against symmetry, and no published
  weighting exists. Four honest answers beat one arbitrary one.
- **No absolute circumference norms.** No "your arms should be 38 cm": there are no
  validated circumference norms for a general population, so a target in
  centimetres would be fiction with a progress bar attached.
- **No diagnosis.** Nothing here identifies a pathology, an injury or a training
  error, the strength standards are **community percentiles rather than clinical
  norms**, and the waist card reproduces WHO population thresholds as a screening
  prompt. Flags describe the log, not the person.

---

## Getting started (Windows)

Requirements: **Node.js 20 or newer** and npm. No Mac and no Xcode are needed for
development — the native project is generated in the cloud by EAS Build.

```powershell
npm install
npx expo start
```

Then pick one of two runtimes:

- **Expo Go** (`npx expo start --go`) — the App Store app from Expo. It bundles a
  fixed set of native modules, and every package in `package.json` is either an
  Expo first-party module or one of the community modules Expo Go ships, so the
  current JavaScript loads. It cannot load anything outside that set, and it is
  not a release path.
- **A development build** — the supported path. `expo-dev-client` is registered as
  a config plugin, so this project is configured for development builds:

  ```powershell
  npx eas-cli@latest build --platform ios --profile development
  npx expo start --dev-client
  ```

**The caveat that matters:** any new library with native code — and any change to
`app.config.ts` plugins — immediately requires a **new development build**. Expo
Go will not pick it up, and neither will an existing dev client binary. JavaScript
changes alone never need a rebuild.

`npm run ios` / `npx expo start --ios` needs the iOS Simulator, which exists only
on macOS; on Windows it cannot work. Use a physical iPhone plus a development
build. Full walkthrough, including device registration and sideloading:
[`docs/BUILD_IOS.md`](./docs/BUILD_IOS.md) and
[`docs/INSTALLATION.md`](./docs/INSTALLATION.md).

Add packages with Expo's resolver, never with a bare `npm install`, so versions
stay SDK-compatible:

```powershell
npx expo install <package>
```

---

## Scripts

| Script | Command | What it does |
| --- | --- | --- |
| `npm start` | `expo start` | Start the Metro dev server (QR code, shortcuts, device picker). |
| `npm run ios` | `expo start --ios` | Start Metro and open the iOS Simulator — **macOS only**; fails on Windows. |
| `npm run android` | `expo start --android` | Start Metro and open an Android emulator (the project is configured for Android too, but the UI was tuned on iOS and there is no Android artifact in this repo). |
| `npm run typecheck` | `tsc --noEmit` | Full type check in `strict` mode across `app/`, `src/`, tests and the generated route types. |
| `npm test` | `jest` | Run the unit test suite with the `jest-expo` preset. |
| `npm run lint` | `expo lint` | ESLint over the project via `eslint-config-expo/flat`. |
| `npm run doctor` | `npx expo-doctor` | Dependency, config-plugin and project health check (~20 checks). |

One-offs worth knowing:

```powershell
npx jest --ci                 # the CI gate: fails on a missing snapshot instead of writing one
npx jest --ci --coverage      # adds the coverage report and enforces jest.config.js thresholds
npx expo install --check      # list SDK-incompatible dependency versions
npx expo export --platform ios  # prove the iOS JS bundle compiles (no signing needed)
```

---

## Testing

Jest 30 with the `jest-expo` preset; `jest.config.js` is the whole configuration
and maps `@/*` to `src/*` so tests import exactly like app code.

**Current state: 27 suites, 1007 tests, 0 snapshots, all passing.**
Coverage from `npx jest --ci --coverage`: statements 93.92 %, branches 90.41 %,
functions 92.60 %, lines 94.65 % against thresholds of 80 / 75 / 80 / 80.

| Suite | Tests | Covers |
| --- | ---: | --- |
| `src/components/icons/__tests__/icons.test.tsx` | 187 | The SVG icon set: barrel surface (exactly 44 icons), default and forwarded props, decorative vs labelled accessibility, and well-formed on-grid path data for every icon. |
| `src/domain/__tests__/muscleStatus.test.ts` | 71 | The scoring model: saturation curve, both level ladders at every boundary, `LEVEL_COLORS` order, `intensity === level + 1`, warmup/done gates, primary/secondary weights, the rolling 7-day window on local day boundaries, future-dated sessions, the neglected ordering. |
| `src/domain/__tests__/muscleBalance.test.ts` | 60 | The balance aggregator. 14 of these are the **§7 acceptance fixture** of `docs/MUSCLE_BALANCE.md`: one fixed input (male, 80 kg, 180 cm, frozen clock) and one fixed expected output — the five anchor lifts at tiers 4, 4, 4, 3, 3, their percent-of-intermediate, the lift behind each rating, primary-only credit, calves `under-trained`, hamstrings `low-volume` but `on-track`, the 1.5 cm arm asymmetry, both development trends, the three lift ratios, WHR 0.84 / WHtR 0.467 and the coverage counters. The rest covers empty and degenerate input, the strength pipeline (weigh-in lookup, 180-day and 90-day windows, confidence, warmups/high reps excluded, female table, older PRs), the volume bands and their flags, development, girth, waist and the flag order. |
| `src/domain/__tests__/calc.test.ts` | 58 | Epley 1RM, set/session volume, working-set and rep counts, volume by muscle group, best set, PR detection across all four metrics, session-to-session progression, streaks, frequency, weekly series, no-mutation cases. |
| `src/features/settings/__tests__/useSettings.test.ts` | 52 | The settings store without a renderer: hydration, defaults, corrupt payload fallbacks, persistence across a cold start, subscriber notification, `reset()`, the two body-map preferences, the height / body-fat validation, the reference-sex and measurement-unit setters (including clearing the reference sex), and the upgrade path from payloads written before those fields existed. |
| `src/data/__tests__/repositories.test.ts` | 44 | Storage layer (fallbacks, write queue, versioned keys), all five repositories, seeding idempotency, one-entry-per-day body weight, cascade deletion. |
| `src/features/export/__tests__/developerExport.test.ts` | 42 | All ten export sections in order, header version/build/timestamp, every `PROJECT_META` item round-tripping, table mapping, fenced file tree, the plain-text variant, purity/determinism, `PROJECT_META` structural validation. |
| `src/lib/__tests__/dates.test.ts` | 41 | ISO parsing without timezone shift, day/week/month boundaries, `addMonths` clamping, duration and relative formatting, the 42-cell month grid. |
| `src/domain/__tests__/bodyComposition.test.ts` | 39 | BMI, lean mass, FFMI and normalised FFMI at their exact boundaries and one-decimal rounding, both gender band ladders, `undefined` for every unusable input, and `computeBodyComposition` degrading to BMI-only without body fat. |
| `src/domain/__tests__/trend.test.ts` | 36 | The numeric base of the balance signals: `median`/`mean` (odd, even, empty, non-finite), `percentChange`, `round` to 0–10 places with `-0` normalised, `isNoise` as a strict comparison, `splitWindow`'s midpoint split on local day boundaries, and `medianHalfChange`'s 28-day minimum span. |
| `src/domain/__tests__/girth.test.ts` | 33 | The nine sites and their noise thresholds, `girthTrend` (span requirement, 0.1 cm rounding, future-dated readings ignored), `asymmetry` (`notable` ≥ 1.0, `info` 0.5–0.9, `within-noise` below), and `waistBands` at every WHO cut-off with three-decimal ratios. |
| `src/lib/__tests__/units.test.ts` | 33 | kg ⇄ lbs with the exact avoirdupois pound, cm ⇄ in with the exact international inch, display rounding, `roundTo` semantics, round-trip stability, and the two formatters. |
| `src/domain/__tests__/exerciseMuscles.test.ts` | 32 | Explicit targeting for all 40 seeded movements, primary/secondary weights, the coarse-group fallback for custom exercises, `resolveMuscleTargets` never returning an empty list. |
| `src/domain/__tests__/muscles.test.ts` | 32 | The 23-slug taxonomy: 16 scored muscles + 7 decorative, `isMuscleSlug`, `musclesForView`, and the `MUSCLE_GROUP_TO_SLUGS` table. |
| `src/features/__tests__/activeWorkoutStore.test.ts` | 32 | The draft workout state machine: start, add/remove exercise, add/duplicate/remove set, normalisation, done + rest timing, extend/stop, finish persistence, discard, idle no-ops, and the implicit-session suite. |
| `src/theme/__tests__/tokens.test.ts` | 31 | Dark/light colour-role parity, colour format, documented background/accent values, WCAG 2.1 contrast for text pairs, ascending scales, `minTouchTarget === 44`. |
| `src/components/body/__tests__/BodyMap.test.tsx` | 29 | The body components rendered through `react-dom/server` with `react-native-svg` mocked: the real per-path fill colours, scale maths, decorative-slug press filtering, the accessibility label, every list row and legend swatch. |
| `src/features/backup/__tests__/backup.test.ts` | 28 | The backup document: JSON round-trip, rejection of non-JSON/wrong-format/newer-version files, per-row sanitization with a skipped count, settings fallback, CSV quoting and BOM, a payload built from every repository, the v2 measurements collection (including a v1 file parsing to `measurements: []`), and a restore that replaces every collection, marks the library seeded, discards the draft and bumps the data version. |
| `src/domain/__tests__/strengthStandards.test.ts` | 26 | The five anchor lifts: name matching (case-insensitive, trimmed, unknown names yielding `undefined`), both ratio tables verbatim, `tierForRatio`'s clamp to 1–5 at every threshold, `percentOfIntermediate`'s 250 % cap, and the `TIER_LABELS` order. |
| `src/data/__tests__/measurementRepository.test.ts` | 23 | The measurements collection: the `ironlog.v1.measurements` key, round-trip, one entry per day replacing readings wholesale, note handling, `latest`, `remove`, corrupt JSON, the sanitizer (unknown site, out-of-range and non-finite values, midline vs paired fields, last-wins, 0.1 cm rounding, date normalisation, dedupe by day), `seriesForSite` for midline and per-side series, and isolation from the body-weight keys. |
| `src/components/balance/__tests__/balance.test.tsx` | 20 | The five balance components through `react-dom/server`: the composed spoken sentence of a row (including a size trend in centimetres and a strength trend in percent), action-flag chips with the watch flag omitted, the `+N` overflow, the static-vs-button role, the tier pill with and without a standard, `signalBarPercent` clamping, the focus card's three-row cap and empty state, and the measurement sheet's nine sites, protocol and error band. |
| `src/components/body/__tests__/bodyHighlighter.probe.test.tsx` | 14 | The library contract, measured rather than assumed: the 23 shipped slugs, colour precedence (`styles.fill` > `color` > `intensity`), the `defaultFill` caveat, silent ignoring of slugs absent from a view, `hiddenParts` / `disabledParts`, the press callback. |
| `src/data/__tests__/draftRepository.test.ts` | 12 | The stored draft envelope: version tag, round-trip, removal of an unreadable payload, rejection of an unknown version or a bad start timestamp, per-set and per-block filtering, RPE clamping, flag defaults, and rest-timer expiry against an injected clock. |
| `src/features/balance/__tests__/useMuscleBalance.test.ts` | 9 | The balance read model without a renderer: the frozen all-`no-data` singleton, a report derived from real stored sessions, the `(dataVersion, settings, clock)` report cache, the separate raw-lists cache that survives a settings change without a storage round trip, and a new report after a data-version bump. |
| `src/features/body/__tests__/useMuscleStatus.test.ts` | 10 | The muscle-status read model without a renderer: the empty snapshot, real stored sessions, the `(dataVersion, mode)` cache, and invalidation on a version bump. |
| `src/features/balance/__tests__/useMeasurements.test.ts` | 8 | The tape-measure read model without a renderer: reading oldest-first and taking `latest` from the tail, saving (including replacing the same day and dropping an out-of-range reading before it reaches storage), removing, and exactly one data-version bump per write. |
| `src/features/workout/__tests__/draftPersistence.test.ts` | 5 | The store's debounced writes driven through the real actions: a cold start restoring the draft, a newer draft not being clobbered by a slow restore, clearing on `discard()` and on finish, and `discardIfEmpty()` keeping a restored session with exercises. |

**Coverage policy:** coverage is collected from the *business-logic* surface only
(`src/domain`, `src/lib`, `src/data/repositories`, `src/data/storage.ts`,
`src/features/export`). Thresholds are floors, not targets, and may only be raised
to a number that was actually measured. Screens, presentational components and
render-bound hooks are mostly out of scope — no test renderer is installed
(React 19 dropped `react-test-renderer`) — so component functions and store
facades are invoked directly, and the body components are rendered through
`react-dom/server` with `react-native-svg` mocked so their real fill colours can
be asserted. Zero snapshots, on purpose.

Full conventions, the per-file coverage table and what is not covered and why:
[`docs/TESTING.md`](./docs/TESTING.md).

---

## Building for iOS

The reality of this repository: **development happens on Windows, and every signed
iOS artifact comes from EAS Build's cloud macOS runners.** There is no `ios/` or
`android/` folder to build from, `eas build --platform ios --local` cannot work on
Windows (it needs `xcodebuild` and `codesign`), and Metro plus the whole JS
toolchain otherwise work fine locally.

```powershell
npx eas-cli@latest login
npx eas-cli@latest build --platform ios --profile development   # dev client, connects to Metro
npx eas-cli@latest build --platform ios --profile preview       # ad hoc, for registered testers
npx eas-cli@latest build --platform ios --profile production    # App Store / TestFlight
npx eas-cli@latest submit --platform ios --profile production   # upload to App Store Connect
```

| Profile | Distribution | Channel | Use |
| --- | --- | --- | --- |
| `development` | `internal` | `development` | Dev client with the dev menu; needs a registered device. |
| `preview` | `internal` | `preview` | Ad-hoc release build for registered devices. |
| `production` | `store` | `production` | App Store / TestFlight, `autoIncrement: true`. |

`ios.bundleIdentifier` is `com.ironlog.app`; `ios.supportsTablet` is `false`;
`orientation` is portrait and `userInterfaceStyle` is dark. `extra.eas.projectId`
is read from `process.env.EAS_PROJECT_ID` and falls back to `''`, so the config
resolves cleanly on a fresh clone — which is also why `eas build` needs that
variable (or the id written into `app.config.ts`) before it will run.

- Full workflow, device registration, sideloading and the EAS troubleshooting
  table: [`docs/BUILD_IOS.md`](./docs/BUILD_IOS.md).
- **End-user installation** (EAS internal distribution, Sideloadly/AltStore with a
  free Apple ID, Xcode) with a prerequisites table, a troubleshooting table and a
  "what data lives where" note: [`docs/INSTALLATION.md`](./docs/INSTALLATION.md).
- Release checklist and iOS-specific readiness notes:
  [`docs/IOS_READINESS.md`](./docs/IOS_READINESS.md).
- CI: `.github/workflows/ios-build.yml` runs on `macos-14` — typecheck, Jest,
  `expo-doctor`, an unsigned `expo export --platform ios` bundle check (no Apple
  account needed), and the EAS build itself when an `EXPO_TOKEN` secret is
  present (skipped with a notice when it is not).

---

## Data & privacy

- **Local only.** All persistence is AsyncStorage JSON behind
  `src/data/storage.ts`, one versioned key per entity:
  `ironlog.v1.exercises`, `.sessions`, `.bodyWeights`, `.prs`, `.settings`,
  `.meta`, `.activeWorkout` (the in-progress draft) and `.measurements` (the tape
  measurements); plus `ironlog.settings.themeMode` for the theme preference. Every
  preference — including the body map's figure and colour mode, the optional height
  and body-fat inputs, the strength-standard reference sex and the measurement
  display unit — lives inside the single `ironlog.v1.settings` object. All weights
  are stored in kilograms and all lengths in centimetres; pounds and inches are
  display conversions only.
- **No network calls.** There is no `fetch`, no HTTP client, no API layer and no
  remote asset loading; fonts are the system font and every asset is bundled. An
  airplane-mode device behaves identically.
- **No telemetry.** No analytics SDK, no crash reporting, no user identifiers, no
  event pipeline.
- **No accounts.** Nothing to sign in to, nothing to sync, no server.
- **Backup is a file you own.** *Settings → Data → Backup & restore* writes a
  versioned JSON document (`format: "ironlog-backup"`, `version: 2`: exercises,
  sessions with every set, weigh-ins, records, settings and tape measurements)
  through the system share sheet, copies it to the clipboard where no share sheet
  exists, and exports sessions/sets as CSV. Restoring reads a file through the
  system picker, previews what it contains — including a warning naming how many
  local measurements the file would remove — and replaces all local data only after
  confirmation. A version 1 file still restores, with no measurements. Deleting the
  app still deletes local data, so the backup file is the only way back — nothing
  is uploaded anywhere.
- **No cloud, no automatic backup.** A backup is a manual action; there is no
  scheduled upload and no hidden copy on a server.
- Nothing leaves the device unless the user explicitly opens the share sheet from
  *Backup & restore* or *Settings → Developer export*. The developer document is
  project metadata, not training data.

---

## Documentation

| Document | Contents |
| --- | --- |
| [`ACKNOWLEDGEMENTS.md`](./ACKNOWLEDGEMENTS.md) | Third-party licences with real attribution — the verbatim `react-native-body-highlighter` copyright line, a package-by-package licence table, and the note that every icon in this repo is hand-authored. |
| [`CHANGELOG.md`](./CHANGELOG.md) | Keep-a-Changelog history: 1.0.0 (the initial tracker), 1.1.0 (the anatomical muscle body), 1.2.0 (log anywhere, body composition, no forced start), 1.3.0 (muscle balance: strength, volume, development, size), and an Unreleased section describing draft recovery, backup/restore and the remaining gaps. |
| [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) | Layers and their rules, the state-management model, the muscle-body and balance subsystems, the data model and storage keys, derived-vs-persisted, startup sequence, non-goals. |
| [`docs/BUILD_IOS.md`](./docs/BUILD_IOS.md) | Prerequisites, EAS setup, the three profiles, device registration, sideloading without a paid Apple account, EAS troubleshooting, what Windows cannot do. |
| [`docs/DEPENDENCIES.md`](./docs/DEPENDENCIES.md) | Every direct dependency with its role and native-module status, the intentionally avoided libraries and why, how to re-verify compatibility. |
| [`docs/INSTALLATION.md`](./docs/INSTALLATION.md) | End-user installation: EAS internal distribution, Sideloadly/AltStore with a free Apple ID, Xcode; prerequisites and troubleshooting tables; where data lives. |
| [`docs/IOS_READINESS.md`](./docs/IOS_READINESS.md) | iOS release-readiness checklist for this build. |
| [`docs/MUSCLE_BALANCE.md`](./docs/MUSCLE_BALANCE.md) | The evidence record and normative definition of the muscle-balance feature: what each of the four signals measures, the exact thresholds, the evidence tag behind every input, the coverage limits, the §7 acceptance fixture, the resolved ambiguities (§11) and the explicit non-goals. |
| [`docs/TESTING.md`](./docs/TESTING.md) | How the suite is organised, how to run it, the measured coverage table, what is deliberately not covered, conventions for a new test. |
| [`AGENTS.md`](./AGENTS.md) | Working rules for AI agents and contributors on this repo (Expo docs-first, `expo install`, CNG). |
| [`LICENSE`](./LICENSE) | License terms. |

---

## Known limitations / NOT implemented

- **HealthKit sync** — not integrated. `AppSettings.healthKitEnabled` exists as a
  placeholder and the Settings switch only records intent; there are no
  entitlements and no native code. Nothing is read from or written to the Health
  app.
- **Cloud sync, accounts, multi-device restore** — not implemented and out of
  scope for v1. Would need a backend plus conflict resolution.
- **Apple Watch app** — not started. Would need a separate watchOS target.
- **No automatic backup or cloud copy** — export and restore are manual. There is
  no scheduled upload, no server-side copy and no merge: restoring replaces the
  local database. Two devices cannot be kept in sync.
- **Notifications** — no local notifications at all. The rest timer does not post
  one, and there are no workout reminders. Because iOS pauses JS timers while the
  app is suspended, the countdown visually jumps on return (the absolute `endsAt`
  stays correct, so it resyncs rather than drifts).
- **Draft recovery is best-effort** — the active workout is written on a 400 ms
  debounce and flushed when the app backgrounds, so a hard kill within that window
  can still lose the last edit. A draft left unopened for weeks is not expired
  automatically.
- **Localization** — English only. All UI copy is hardcoded English strings; there
  is no i18n layer, no translation files and no locale-aware formatting.
- **iPad** — disabled (`ios.supportsTablet: false`). Layout was designed for a
  phone in portrait; there is no split view or regular-width layout.
- **Body-composition history** — BMI, lean mass and FFMI are derived from the
  latest weigh-in plus the current height and body-fat settings. No derived value
  is stored, so there is no BMI/FFMI chart over time; correcting a stored weight
  or the height immediately changes today's band.
- **Strength standards cover 7 of the 16 muscles** — only the five anchor lifts
  (bench, squat, deadlift, overhead press, barbell row) have a ratio table, so
  arms, core, calves, tibialis, adductors and trapezius report `no-standard`. That
  is a coverage limit, not a finding about the user, and those cells read "no
  strength standard" rather than "weak". The standards themselves are **community
  percentiles, not clinical norms**, there is no age correction, and bodyweight
  ratios systematically under-rank heavier lifters.
- **Tape measurements include fat, bone and water** — a larger arm is not
  automatically a larger biceps, and a waist reading is not a body-fat measurement.
  The ISAK technical error is 0.5–1.0 cm, so smaller changes are labelled noise
  rather than progress.
- **No strength asymmetry** — the app records no side per set, so only girth
  asymmetry is computable in v1.
- **No waist-based diagnosis** — the waist/hip card reproduces WHO population
  thresholds as a screening prompt; it identifies no condition.
- **No 0–100 muscle-balance score** — the four signals are reported separately on
  purpose, and there is no absolute circumference norm anywhere in the app.
- **Workout templates** — none. "Repeat this workout" replays a finished session's
  exercises, which is not a saved plan.
- **Editing individual sets of a finished session** — not supported. Title, notes
  and body weight are editable on the session screen; correcting a set is expected
  to happen by repeating the workout.
- **Charts** — custom `react-native-svg` components with no zoom, pan or value
  tooltips beyond point selection.
- **VoiceOver** — every interactive element sets an accessibility role and label,
  `minTouchTarget` is respected and Reduce Motion is honoured, but **no formal
  VoiceOver audit has been performed**.
- **Web** — **preview only, never a product target.** `platforms` is
  `['ios', 'android']` plus a `web` block with `output: 'single'`, and the
  `react-dom` / `react-native-web` / `@expo/metro-runtime` trio is declared for a
  browser layout check. Nothing is tuned for the browser: the share sheet, the
  file system and haptics all degrade, and no screen has a web-specific layout.
- **Per-path colour animation on the body map** — not possible. The library owns
  the SVG paths, so there is no per-path handle to interpolate; the map's only
  transition is a whole-figure opacity cross-fade (and it is skipped when Reduce
  Motion is on).
- **Android** — configured and unsupported in practice: no Android artifact has
  ever been built, and the safe-area and layout work was tuned on iOS.

---

## Conventions

- **No `react-native-reanimated`, no `react-native-gesture-handler`, no
  NativeWind/Tailwind, no chart library, no icon font, no date library, no state
  or data-fetching library.** Animation is the core `Animated` API plus
  `FadeIn`; charts, the 44 icons and the body map are `react-native-svg`; dates
  are `src/lib/dates.ts`; state is `useSyncExternalStore`. The one drawing library
  that is allowed is `react-native-body-highlighter`, because hand-authoring four
  anatomical silhouettes is not a reasonable thing to ask of this repository. Do
  not add any others.
- **Design tokens only.** Spacing, radius, type scale, durations, the 44 pt
  `minTouchTarget` and both colour sets live in `src/theme/tokens.ts`. Colours
  reach components through `useTheme()`; hardcoded hex values outside
  `src/theme/tokens.ts` and the splash config in `app.config.ts` are not
  acceptable.
- **Repository layer for persistence.** Nothing outside `src/data/` touches
  AsyncStorage or `storage.ts` directly — add a repository method. Call
  `bumpDataVersion()` after every successful write.
- **Named exports.** Components, hooks, helpers and repositories are named
  exports; there is not a single `export default` in `src/` (only Expo Router's
  route files need defaults). Barrels (`src/features/index.ts`,
  `src/data/repositories/index.ts`, `src/components/ui/index.ts`) are the import
  surfaces.
- **No force unwraps, no `as any`, no `@ts-ignore`.** Strict TypeScript throughout,
  including tests. Narrow with a guard and throw a descriptive error instead of
  asserting non-null.
- **Metric storage.** All weights are stored in kilograms (`weightKg`); pounds
  exist only as a display conversion through `src/lib/units.ts`. All timestamps
  and dates are ISO strings.
- **English UI copy.** User-facing strings are English, sentence case, and written
  as if explaining to a lifter rather than to a developer.
- **Accessibility.** 44 pt minimum touch targets, an accessibility role and label
  on every interactive element, Dynamic Type-safe layout (no fixed heights around
  text), and Reduce Motion respected through
  `src/components/ui/useReduceMotion.ts`.
- **Comments explain decisions, not mechanics** — why a `FlatList` is not inside
  `Screen`, why two modals need a hand-off delay, why a snapshot must not be
  rebuilt. StyleSheets are created once at module scope.

---

## License

See [`LICENSE`](./LICENSE) for the project's own terms, and
[`ACKNOWLEDGEMENTS.md`](./ACKNOWLEDGEMENTS.md) for every third-party licence and
its attribution — in particular the MIT notice for
`react-native-body-highlighter`, whose anatomical SVG assets the body map draws.
