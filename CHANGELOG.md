# Changelog

All notable changes to IronLog. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[semantic versioning](https://semver.org/spec/v2.0.0.html).

The `version` in `package.json`, the `version` in `app.config.ts` and the version
reported by the in-app developer export (`src/features/export/projectMeta.ts`)
are meant to move together; the app itself has not been released, so no tag
exists in this repository yet.

---

## [Unreleased]

### Added

- **Interrupted-workout recovery.** The active workout is now persisted. Every
  mutation writes a versioned snapshot under `ironlog.v1.activeWorkout` on a
  400 ms debounce, `AppBootstrap` restores it on launch, and the pending write is
  flushed when the app moves to the background. Sets and exercise blocks are
  sanitized field by field on read, an expired rest timer is dropped, and an
  unreadable payload is removed instead of leaving the app stuck. Finishing or
  discarding a workout clears the draft. Storage access lives in the repository
  layer (`src/data/repositories/draftRepository.ts`); the draft types joined the
  other entities in `src/domain/types.ts` and are re-exported by the store.
- **Backup, restore and CSV export.** *Settings → Data → Backup & restore* opens a
  sheet that can share a versioned JSON backup (`format: "ironlog-backup"`,
  `version: 1`) containing exercises, sessions with every set, body weight,
  personal records and settings, copy it to the clipboard, or export
  sessions/sets as RFC-4180 CSV with a UTF-8 BOM. Restore opens the system file
  picker, validates the format, sanitizes each row, previews the row counts and
  replaces all local data only after confirmation; unreadable rows are skipped and
  counted. Restoring marks the library as seeded, discards the in-progress draft
  and bumps the data version so every open screen reloads. New:
  `src/features/backup/` (`backup.ts`, `useBackup.ts`, `BackupSheet.tsx`) and
  `src/data/repositories/backupRepository.ts`.
- **Tests.** Three new suites (33 tests): backup document round-trip, rejection and
  sanitization, CSV quoting, restore side effects; draft envelope validation and
  expiry; and store-level persistence across a simulated cold start. The suite is
  now 19 suites / 757 tests.

### Changed

- `activeWorkoutStore` mutates through a single `commit()` path that keeps memory
  and storage in step, and exposes `initActiveWorkout()` /
  `discardActiveWorkout()`.
- The Settings "Data" card has a **Backup & restore** row.

### Not implemented, and deliberately not claimed anywhere in the app

- **HealthKit sync.** `AppSettings.healthKitEnabled` exists as a placeholder and
  the Settings switch only records intent. There is no entitlement, no native
  module, and nothing is read from or written to the Health app.
- **Cloud sync, accounts, automatic backup.** Out of scope for v1: the design is
  offline-only, backup is a manual file the user owns, and there is no merge or
  multi-device sync.
- **Apple Watch app.** Not started; would need a separate watchOS target and a
  native bridge.
- **Localisation.** English only. All copy is hardcoded English strings; there is
  no i18n layer, no translation catalogue and no locale-aware formatting.
- Smaller gaps carried over from v1: no local notifications (so the rest timer
  cannot alert while the app is backgrounded), no workout templates, no iPad
  layout, and no formal VoiceOver audit.

---

## [1.3.0] — Muscle balance: strength, volume, development, size

### Added

- **Muscle balance, as four separate answers instead of one score.** A new
  **`/muscle-balance`** screen (`app/muscle-balance.tsx`) reports four independent
  signals per muscle: **strength** against bodyweight standards, **volume** over a
  rolling four-week window, **development** as a within-user strength trend, and
  **size** from optional tape measurements. There is deliberately no 0–100
  "balance score" — no published weighting of the four inputs exists — and no
  absolute circumference norm, because no validated population norms do. The
  evidence record, the exact thresholds and the acceptance fixture are
  `docs/MUSCLE_BALANCE.md`.
- **Four new domain modules**, all pure, I/O-free and unit tested:
  - `src/domain/trend.ts` — `median`, `mean`, `percentChange`, `round`, `isNoise`,
    `splitWindow`, `medianHalfChange`. The halves-of-a-window median is what makes
    the development signal resistant to one anomalous session.
  - `src/domain/strengthStandards.ts` — the five anchor lifts (`Barbell Bench
    Press`, `Barbell Back Squat`, `Deadlift`, `Overhead Press`, `Barbell Row`),
    their male and female bodyweight-ratio tables for the five tiers
    (Beginner / Novice / Intermediate / Advanced / Elite), `TIER_LABELS`,
    `anchorLiftForExerciseName`, `thresholdsFor`, `tierForRatio`,
    `percentOfIntermediate` and the `STANDARDS_VERSION` constant. This file is the
    single source of truth for every strength threshold; two screens must never
    read two copies.
  - `src/domain/girth.ts` — the nine tape sites with their landmark, paired flag
    and noise threshold (`GIRTH_SITES`), `girthTrend`, `asymmetry` and the WHO
    `waistBands` screen. The size card never feeds a muscle's flag or status
    except through the documented asymmetry flag.
  - `src/domain/muscleBalance.ts` — the aggregator: `computeMuscleBalance` returns
    the 16 `MuscleBalanceRow`s in `MUSCLES` order plus `coverage`, `liftRatios`
    and the separate `waist` card. It implements §3 (signals) and §4 (flags and
    status) of the methodology document and is pinned by the §7 acceptance
    fixture.
- **Strength tiers against bodyweight standards.** Each anchor-lift set with
  1–12 reps contributes `e1RM = weightKg × (1 + reps/30)` (the existing
  `estimateOneRepMax`, no second implementation) divided by the nearest weigh-in on
  or before the set date, at most 180 days old, falling back to
  `session.bodyWeightKg`. The best e1RM of the last 90 days is the current value;
  an older best is shown as an older PR and cannot invent a lift ratio. Ratings
  reach muscles through **primary targets only**, so the bench press credits the
  chest and not the triceps or delts, and a muscle takes the **highest** of its
  anchor lifts. Seven of the sixteen muscles have an anchor lift; the other nine
  read "no strength standard" with the `no-standard` flag — never "weak".
- **A flag and status system with defined severities and order.** Eleven flags
  (`under-trained`, `weak-and-low-volume`, `strength-lag`, `low-volume`,
  `high-volume`, `side-imbalance`, `regressing`, `strong`, `fast-development`,
  `no-standard`, `insufficient-data`) each carry a severity (`action`, `watch`,
  `info`) and are emitted in a documented order so the array can be rendered
  as-is. Every muscle gets one verdict, first match wins: `lagging` on any action
  flag, otherwise `strong`, otherwise `on-track`, otherwise `no-data`.
- **Tape measurements with left/right symmetry.** Three new types in
  `src/domain/types.ts` — `GirthSite` (five midline sites plus four paired ones),
  `GirthReading` (`cm` for midline, `leftCm`/`rightCm` for paired) and
  `BodyMeasurementEntry` (at most one per calendar day) — persisted under the new
  key **`ironlog.v1.measurements`** through the new
  `src/data/repositories/measurementRepository.ts` (`list`, `latest`,
  `upsertForDate`, `remove`, `seriesForSite`). Every read *and* write is sanitised
  per value: a known site, a finite number inside 10–250 cm (midline) or 10–120 cm
  (paired), rounded to 0.1 cm, one value per site, and an invalid reading dropped
  individually rather than discarding the rest of the entry. A new
  **`/measurements`** screen (`app/measurements.tsx`) logs them, with the
  measurement protocol in `HowToMeasureSheet`.
- **Waist and hip health reference, on its own card.** Waist-to-hip (elevated at
  ≥ 0.90 male / ≥ 0.85 female), waist-to-height and the WHO waist bands
  (> 94 / > 80 cm increased, > 102 / > 88 substantially increased) are shown
  separately from every muscle ranking, because a waist circumference is fat plus
  visceral mass plus skeletal frame plus gut air — it is not a muscle measurement.
- **Backup format v2.** `BACKUP_VERSION` is now 2 and adds
  `measurements: BodyMeasurementEntry[]`, sanitised row by row with a skipped
  count like every other collection. A version 1 file still parses and restores
  with `measurements: []`, so an old backup loses nothing it ever contained; a
  version above 2 is still rejected.
- **Two new settings.** `referenceSex` (`'male' | 'female'`, optional) selects the
  strength-standard table and is deliberately **not** derived from `bodyGender`,
  which only picks the body-map silhouette and the FFMI band set; silently reusing
  it would re-rate every strength score the moment the figure changed.
  `lengthUnit` (`'cm' | 'in'`, optional) is display only — storage is always
  centimetres. Both live in the Settings **Training** section with their own
  explanatory hint, and the reference sex can be cleared, which hides every
  strength tier.
- **Length helpers in `src/lib/units.ts`:** `LengthUnit`, `CM_PER_INCH`, `cmToIn`,
  `inToCm`, `displayLengthFromCm` and `formatLengthWithUnit`, mirroring the
  existing kg/lbs pattern.
- **Two feature hooks.**
  `src/features/balance/useMuscleBalance.ts` caches a raw-lists snapshot keyed on
  `dataVersion` alone and the computed report keyed on
  `(dataVersion, referenceSex, heightCm, lengthUnit, clock)`, so a settings change
  recomputes without a second storage round trip;
  `src/features/balance/useMeasurements.ts` is the tape-measure read model, with
  `save`/`remove` bumping the data version.
- **Five presentational components in `src/components/balance/`:**
  `StrengthTierBadge` (a tier pill that always spells the tier out in words),
  `SignalBar` (one 0–1 meter as a `progressbar`), `BalanceRow` (one muscle's four
  signals in a single accessible row, with a composed spoken sentence),
  `FocusCard` (the three muscles with an action flag, or a positive empty state)
  and `HowToMeasureSheet` (the nine sites, the protocol and the 0.5–1.0 cm error
  band).
- **Three cards on the muscle detail screen.** `app/muscle/[slug].tsx` gained
  **Strength** (the tier, the lift behind it, percent of intermediate, confidence
  and an older-PR badge), **Development** (the within-user trend, labelled as a
  strength trend and never as hypertrophy) and **Size** (latest value per site,
  the noise-checked delta and the left/right difference), each degrading on its
  own when the data is absent.
- **A muscle-balance summary card on Stats.** `app/(tabs)/stats.tsx` lists the
  muscles that carry an action flag, with a "View" action that opens
  `/muscle-balance`, and a plain "Nothing needs attention right now" state.
- **`docs/MUSCLE_BALANCE.md`** — the methodology and evidence record: what each
  signal measures, the exact thresholds, the evidence tag of every input, the
  coverage limits, the acceptance fixture and the non-goals.
- **Tests.** Eight new suites (231 tests): `trend` (36), `muscleBalance` (60, of
  which 14 are the §7 acceptance fixture), `girth` (33), `strengthStandards` (26),
  `measurementRepository` (23), `balance` components (20), `useMuscleBalance` (9)
  and `useMeasurements` (8). `units` grew from 19 to 33 tests, `backup` from 16 to
  28 and `useSettings` from 43 to 52. The suite is now **27 suites / 1007 tests**.

### Changed

- `AppSettings` gained `referenceSex?` and `lengthUnit?`, both optional on the same
  "`undefined` means not provided" rule as `heightCm` and `bodyFatPercent`; the
  settings store gained `setReferenceSex` and `setLengthUnit`, and
  `settingsRepository.withDefaults()` coalesces both so a stored payload without
  them still round-trips.
- The Settings **Training** section now holds "Reference for strength standards"
  (Male / Female, with a Clear action and an explicit "Not set — strength tiers are
  hidden." state, because `SegmentedControl` has no empty state) and "Measurement
  unit" (cm / in).
- `docs/ARCHITECTURE.md`, `docs/TESTING.md`, `docs/DEPENDENCIES.md`,
  `docs/IOS_READINESS.md`, `README.md`, `KI_EXPORT.txt` and
  `src/features/export/projectMeta.ts` were brought up to date in the same pass:
  18 route files in `app/`, 27 test suites / 1007 tests, a 1439-module iOS bundle.
- **No new runtime dependencies.** v1.3.0 added **zero** packages: the four domain
  modules are plain TypeScript, the charts still use `react-native-svg`, the
  measurement storage reuses the existing AsyncStorage layer, and the new screens
  reuse the existing UI kit and icons. The declared dependency list is exactly what
  v1.2.0 shipped.
- The test suite grew from 19 suites / 757 tests to **27 suites / 1007 tests**.

### Fixed

- **Four contradictions in the methodology document were resolved in the
  implementation and are now recorded as the normative semantics** (see
  `docs/MUSCLE_BALANCE.md` §11):
  - a **`watch` flag now blocks a `strong` verdict** (it never causes `lagging`),
    so a tier-4 muscle with `low-volume` reports `on-track`, which is what the §7
    acceptance fixture requires;
  - **`under-trained` now requires a non-zero average**, because §2.2 rates zero
    sets per week as "no data": a muscle nobody has ever logged reports `no-data`
    instead of an action flag, so a fresh install does not open on sixteen red
    rows;
  - **waist ratios are rounded to three decimals**, not two, because the fixture
    pins waist-to-height at 0.467 (two decimals would read 0.47);
  - the **girth trend uses a minimum span of eight weeks** (§3.3's own girth rule)
    and reports the delta over the full history, rather than §3.4's looser "over
    12 weeks".
- **`/measurements` is reachable from the two places that need it.** The balance
  screen's size section and the muscle detail screen's size card both open it, so
  the size signal is not a dead end when no measurement exists yet.
- Editing a stored measurement replaces that day's readings wholesale rather than
  merging them, so clearing a site in the form removes it from storage instead of
  leaving a stale value behind.

---

## [1.2.0] — Log anywhere, body composition, no forced start

### Added

- **Body-weight input on the home screen.** A weight field with a Save button now
  sits above the muscle map and is always available, so logging today's weight no
  longer costs a trip to `/bodyweight`. It accepts a comma or a dot as the decimal
  separator (`parseDisplayWeight` normalises the first `,` to a `.`), rejects
  empty, non-numeric and non-positive input by leaving Save disabled, converts the
  value from the display unit to kilograms before it is stored, and confirms a
  successful write with an inline "Saved" label for `SAVED_VISIBLE_MS` (2 s) plus a
  success haptic. The field seeds itself from the newest entry only when it is not
  focused, so a keystroke can never be overwritten mid-edit.
- **`src/domain/bodyComposition.ts`.** A pure, dependency-free module:
  `computeBmi`, `bmiCategory`, `leanMassKg`, `computeFfmi`, `normalizeFfmi`,
  `ffmiCategory` and `computeBodyComposition`, plus the display maps
  `BMI_CATEGORY_LABELS` and `FFMI_CATEGORY_LABELS`. Every value that can be
  derived from nonsense input is returned as `undefined` rather than `NaN` or `0`,
  and each result is rounded to one decimal exactly once, at the end of the
  computation.
- **`CompositionCard` on the home screen.** `src/components/body/CompositionCard.tsx`
  renders one band — BMI, normalised FFMI and lean mass, each with its category
  label — directly above the muscle map, with a "BMI and FFMI are estimates, not
  medical advice" footnote. Each column degrades on its own: without a height the
  whole card becomes the "Add your height to see BMI and FFMI" tap target, without
  body fat the FFMI column turns into the "Add body fat %" call to action, and
  without a weigh-in the values read "—" and the caption asks for one.
- **Height and body-fat settings.** `AppSettings` gained two optional numeric
  fields, `heightCm?: number` and `bodyFatPercent?: number`, both editable in a new
  "Body" section of `app/(tabs)/settings.tsx`. The store validates them
  (`setHeightCm`: 100–250 cm, `setBodyFatPercent`: 3–60 %) and **clears** an
  out-of-range or non-finite value instead of storing it; the row reports the
  rejection inline. Both are stored to one decimal.
- **A "Body" section in Settings**, subtitled "Used for BMI and FFMI on the home
  screen", sitting between "Body map" and "Training".

### Changed

- **Sessions are created implicitly.** `activeWorkoutStore` gained `createDraft` and
  `ensureStarted`, and `addExercise` / `addSet` now go through them: logging the
  first exercise or set starts the session with a real `startedAt` timestamp taken
  at that moment — not when the workout is saved. `start()` remains public for the
  screens that open the logger deliberately (exercise detail, muscle detail,
  session repeat) and still replaces an existing draft.
- **The workout screen no longer gates on an explicit start.** `app/workout.tsx`
  creates a draft on mount and discards it again on unmount when it is empty; the
  "No workout in progress / Start workout" gate is gone, replaced by a one-frame
  spinner while the draft is created and an in-session "Nothing logged yet" empty
  state.
- **The home banner reports real work, not an open screen.** It now renders on
  `hasContent` (the draft holds at least one exercise block) instead of
  `workout !== null`, so merely opening the logger cannot advertise a workout that
  contains nothing.
- **The exercise-picker footer hint follows the state.** With no draft it reads
  "Select an exercise to log it right away"; with a draft it reads "Select an
  exercise to add". Both do the same thing — the picker writes straight into the
  store and `addExercise` starts the session — but the copy no longer implies a
  start button that does not exist.
- **The two body-map preferences moved into `AppSettings`.** `bodyGender` and
  `muscleColorMode` are now ordinary settings fields with their own store setters
  (`setBodyGender`, `setMuscleColorMode`), read by the home screen from
  `useSettings()`. The separate preference store and its
  `ironlog.settings.gender` / `ironlog.settings.muscleColorMode` keys are gone, so
  a reset to defaults now clears them too. No migration was needed: a missing key
  falls back to the default.
- **Expo SDK 58 patch bumps:** `expo` 58.1.1, `expo-file-system` 58.0.16,
  `@expo/metro-runtime` 58.0.18 and `expo-router` 58.0.34. Two declared ranges
  moved (`expo` `~58.1.0` → `~58.1.1`, `expo-router` `~58.0.33` → `~58.0.34`);
  `expo-file-system` and `@expo/metro-runtime` kept their ranges and their
  installed patches sit inside them. `expo-router` 58.0.34 now peers on
  `@expo/metro-runtime ^58.0.18`, which is why that patch is installed.
  `npx expo-doctor` still reports 20/20 checks passing.
- The test suite grew from 15 suites / 658 tests to **16 suites / 724 tests**.

### Fixed

- **`addSet` for an exercise absent from the draft was silently dropped.**
  `addSet` now creates the exercise block when the draft does not hold it before
  adding the set, so a set logged from a stale list or a deep link always lands.
  Previously the internal `mapExercise` found no block and returned the workout
  unchanged.

---

## [1.1.0] — Anatomical muscle body as the home screen

### Added

- **Body-map home screen.** `app/(tabs)/index.tsx` is now the muscle body: the
  anatomy figure owns the first viewport and everything the old dashboard showed
  (last workout, personal records, body weight, quick actions) is re-hierarchised
  underneath it. Nothing was dropped, only re-ordered.
- **Front and back silhouettes, male and female figures.** A Front/Back switch
  sits above the map, and a Figure setting (Male/Female) picks the geometry. Both
  figures ship the same 23 body slugs, so the taxonomy is gender-independent.
- **6-level heatmap colouring.** One discrete palette shades all 16 muscles,
  grey → red → orange → yellow → yellow-green → green. In the default Volume
  mode green means *more* work in the last 7 days and red means *less*.
- **Volume / Recency colour-mode toggle.** The same six colours answer two
  different questions: how much volume a muscle received this week, or how long
  ago it was last trained (green = just trained).
- **Muscle detail screen.** `app/muscle/[slug].tsx` is a real route, reached from
  the map, the neglected list and the accessible list. It shows a level badge,
  three stat tiles, a 7-day weighted-set chart, the exercises that train that
  muscle (primary movers first, with a 30-day usage count), recent sessions that
  involved it, and a pinned "Train this muscle" action that builds a workout from
  its primary movers.
- **Neglected-muscles list.** The up-to-three least recently trained muscle groups
  are surfaced on the home screen, with a positive empty state when every group
  was hit in the last week.
- **Per-exercise primary/secondary muscle targeting.** 40 curated targets (one per
  seeded movement) assign weight `1` to primary drivers and `0.5` to assisting
  muscles, so a bench press and a cable fly no longer look identical on the map.
- **Per-set muscle feedback in the live workout.** Each exercise card carries the
  muscles it targets, the screen header summarises everything trained so far, and
  completing a set shows a short banner naming the primary muscles it just hit.
- **Per-session muscle summary.** The session report has a "Muscles trained"
  section: a body map built from that session's sets only, per-muscle set and
  volume rows, and a per-muscle delta against the previous session.
- **Accessible muscle list.** A plain list of all 16 muscles with a colour dot,
  the muscle name and how long ago it was trained. It is not a hidden fallback —
  it always renders, and it is the colour-blind and screen-reader path through the
  map. The heatmap legend spells out every swatch in words as well as colour.
- **Two new settings** on the home screen: Figure (male/female) and the colour
  mode (Volume/Recency). Both persist across launches.
- **Dependencies:** `react-native-body-highlighter@3.2.0` (MIT) for the
  anatomical assets and the `Body` component, plus `react-dom`,
  `react-native-web` and `@expo/metro-runtime` for a browser preview target. Web
  is a **preview only**; the product target remains iOS. See
  [`ACKNOWLEDGEMENTS.md`](./ACKNOWLEDGEMENTS.md).

### Changed

- The tab formerly titled "Home" is now titled "Body".
- The test suite grew from 9 suites / 462 tests to **15 suites / 658 tests**,
  covering the taxonomy, the exercise targeting, the scoring model, the
  muscle-status cache and the body components' real per-path fill colours.
- Per-exercise targeting is **derived at read time** and never persisted, so
  `Exercise` and `WorkoutSession` are unchanged and no storage migration was
  needed.

---

## [1.0.0] — Initial offline-first tracker

### Added

- Exercise library: 40 seeded movements, create/edit/delete custom exercises with
  muscle group and equipment, search and filtering, cascade delete.
- Live workout logging: exercises and sets, reps / weight / RPE, warmup and done
  flags, duplicate and delete, rest timer driven from an absolute end timestamp.
- Sessions and summary: atomic persistence on finish, per-exercise comparison
  against the previous session, repeat and delete.
- Body-weight tracking: one entry per calendar day, 7/30/90/all-time windows, line
  chart, latest / average / trend.
- Progression and personal records across four metrics (max weight, max reps,
  estimated 1RM, max set volume), plus a history calendar, a statistics screen and
  per-exercise detail.
- In-app developer export: the complete project brief as Markdown or plain text,
  shared as a file or copied to the clipboard.
- Settings: kg/lbs display unit, dark/light/system theme, default rest duration,
  plus a HealthKit placeholder flag.

No comparison links are published: the project has no public repository URL and
no tags yet.
