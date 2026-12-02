# Testing

How the test suite is organised, how to run it, what it measures, and what it
deliberately does **not** cover.

Everything below is measured from this repository, not aspirational.

---

## 1. Running the tests

| Command | What it does |
| --- | --- |
| `npm test` | Watch-mode-free local run (`jest`). Fastest feedback loop while writing a test. |
| `npx jest --ci` | The CI gate. Fails on a missing snapshot instead of writing one, so a snapshot can never be "created" by CI. |
| `npx jest --coverage` | Adds the coverage report and enforces the thresholds in `jest.config.js`. |
| `npx jest --ci --coverage` | What CI runs: deterministic + coverage gate. |
| `npx jest <path>` | One file, e.g. `npx jest src/theme/__tests__/tokens.test.ts`. |
| `npx jest -t "<name>"` | One test by name. |

Before declaring any change done:

```bash
npx tsc --noEmit && npx eslint src && npx jest --ci
```

### Configuration

`jest.config.js` is the whole configuration (there is no `jest` key in
`package.json`):

- `preset: 'jest-expo'` — the Expo/React Native runtime mocks. This is what makes
  `expo-clipboard`, `expo-file-system`, `expo-system-ui` and `react-native-svg`
  importable in a Node test process.
- `moduleNameMapper` — `^@/(.*)$` → `<rootDir>/src/$1`, so tests import through
  the same alias as app code. Never use a relative `../../` import to reach
  `src/`; use `@/`.
- `collectCoverageFrom` — the *business-logic* surface only (see §4).
- `coverageThreshold` — the gate (see §4).

---

## 2. Suite inventory

27 suites, **1007 tests**.

| Suite | Tests | Covers |
| --- | ---: | --- |
| `src/components/icons/__tests__/icons.test.tsx` | 187 | The SVG icon set: barrel surface (exactly 44 icons, no leaked internals), default and forwarded props, decorative vs. labelled accessibility, and well-formed on-grid path data for every icon (a real path-data parser, so a typo fails loudly). |
| `src/domain/__tests__/muscleStatus.test.ts` | 71 | The scoring model: the saturation curve, both level ladders at every boundary, `LEVEL_COLORS` order, `intensity === level + 1`, the warmup/done gates, primary/secondary weights and the duplicate-slug maximum, the rolling 7-day window on local day boundaries, future-dated sessions, and the neglected ordering. |
| `src/domain/__tests__/muscleBalance.test.ts` | 60 | The balance aggregator, and **the project's reference example of a table-driven domain test** (see §2.1). 14 tests are the §7 acceptance fixture; the rest cover empty and degenerate input, the strength pipeline (weigh-in lookup and fallbacks, the 180-day and 90-day windows, confidence, warmups/incomplete/high-rep exclusion, the female table, older PRs, primary-only distribution, highest-percent-wins), the volume bands and the flags that read them, development, girth, the waist card and the flag order. |
| `src/domain/__tests__/calc.test.ts` | 58 | Every pure calculation: Epley 1RM, set/session volume, working-set and rep counts, volume by muscle group, best set by 1RM, PR detection across the four metrics, session-to-session progression (`up` / `down` / `same` / `new`), weekly streaks, training frequency, 12-week volume series. Includes no-mutation and edge/empty-input cases. |
| `src/features/settings/__tests__/useSettings.test.ts` | 52 | The settings store without a renderer: hydration from empty storage, defaults, the hydrated reference change, corrupt/truncated/empty/scalar payloads falling back to defaults, persistence of `weightUnit` / `defaultRestSeconds` / `themeMode` across a cold start, subscriber notification, `reset()`, the two body-map preferences, the height / body-fat validation, the reference-sex and measurement-unit setters (including clearing the reference sex, which hides every tier) and the upgrade path from a payload written before those fields existed. |
| `src/data/__tests__/repositories.test.ts` | 44 | The AsyncStorage JSON layer (fallbacks for missing/invalid/rejecting storage, serialized write queue, stable versioned keys) plus all five repositories: exercise CRUD + search + seed idempotency, session upsert/range/last-for-exercise/previous-before, body-weight upsert-per-day and chart series, PR recalculation and replace/remove, settings merge-over-defaults and subscribers. Also the exercise-deletion cascade. |
| `src/features/export/__tests__/developerExport.test.ts` | 42 | The in-app developer export generator. All ten required sections in order, the version/build/timestamp header, every `PROJECT_META` item surviving into the document, the feature-status table's row/status mapping, the fenced file tree, and the `txt` variant carrying the same information with no Markdown decoration left behind. Also purity/determinism and structural validation of `PROJECT_META` itself. |
| `src/lib/__tests__/dates.test.ts` | 41 | Dependency-free date maths: ISO parsing without a timezone shift, `startOf`/`endOf` day/week/month, `addDays`/`addMonths` with month-end clamping, `daysBetween`, duration formatting, relative day labels, and the 42-cell month grid. |
| `src/domain/__tests__/bodyComposition.test.ts` | 39 | The body-composition maths at its exact boundaries: BMI, lean mass, FFMI and the height-normalised FFMI (one decimal, computed from unrounded intermediates), the WHO BMI band edges, both gender FFMI ladders including the `exceptional` cap, `undefined` for every unusable weight/height/body-fat input, and `computeBodyComposition` degrading to BMI-only when the body-fat input is absent. |
| `src/domain/__tests__/trend.test.ts` | 36 | The numeric base of the four balance signals: `median` and `mean` for odd/even/empty/non-finite input, `percentChange` (including a zero base), `round` to 0–10 places with `-0` normalised, `isNoise` as a **strict** comparison so a change exactly at the threshold is reported, `splitWindow`'s midpoint split on local day boundaries with future-dated items dropped, and `medianHalfChange`'s 28-day minimum span. |
| `src/domain/__tests__/girth.test.ts` | 33 | The nine sites and their two noise thresholds, `girthTrend` (the 8-week span requirement, 0.1 cm rounding, future-dated readings ignored), `asymmetry` (`notable` at ≥ 1.0 cm, `info` at 0.5–0.9, `within-noise` below) and `waistBands` at every WHO cut-off — including the three-decimal rounding that keeps waist-to-height at 0.467 rather than 0.47. |
| `src/lib/__tests__/units.test.ts` | 33 | kg ⇄ lbs with the exact avoirdupois pound and cm ⇄ in with the exact international inch, `roundTo` semantics, display conversion for both families, `formatWeightWithUnit` / `formatLengthWithUnit`, and round-trip stability within `1e-6`. |
| `src/domain/__tests__/exerciseMuscles.test.ts` | 32 | Per-exercise targeting: an explicit entry for all 40 seeded movements, primary/secondary weights, the coarse-group fallback for custom exercises, and `resolveMuscleTargets` never returning an empty list. |
| `src/domain/__tests__/muscles.test.ts` | 32 | The taxonomy: 23 body slugs (16 scored + 7 decorative), `isMuscleSlug`, `musclesForView` per side, and the `MUSCLE_GROUP_TO_SLUGS` table. |
| `src/features/__tests__/activeWorkoutStore.test.ts` | 32 | The live workout state machine driven through its non-React test facade: start, add/remove exercise, add/duplicate/remove set, value normalisation, set completion and rest-timer interaction, timer start/extend/stop, metadata, `finish()` persistence (including dropping empty blocks), `discard()`, and no-ops on an idle store. The `auto-start` block covers the implicit-session model: `addExercise`/`addSet` creating a draft with a real timestamp, `addSet` creating a missing exercise block, `hasContent` vs `workout !== null`, `isDraftEmpty`, and `discardIfEmpty` keeping a draft that holds an exercise. |
| `src/theme/__tests__/tokens.test.ts` | 31 | The design-token layer: dark/light colour-role parity (identical key sets), every colour value is `#rrggbb` or `rgba(...)`, the documented near-black background and lime accent, WCAG 2.1 contrast for the text-bearing pairs, strictly ascending spacing/radius/line-height/duration scales, the documented font weights, and `minTouchTarget === 44`. |
| `src/components/body/__tests__/BodyMap.test.tsx` | 29 | The body components, rendered through `react-dom/server` with `react-native-svg` mocked: the real per-path fill colours for the current snapshot, `bodyMapScale` maths, decorative-slug press filtering, `levelForMuscle` defaults, the container accessibility label, every list row and every legend swatch. |
| `src/features/backup/__tests__/backup.test.ts` | 28 | The backup document at format version **2**: a JSON round-trip with no loss, rejection of non-JSON / wrong-format / newer-version files, per-row sanitization with a skipped count, missing metadata and unknown settings values falling back, **the measurements collection (and a v1 file parsing to `measurements: []`)**, CSV quoting (commas, quotes, newlines) plus the BOM and warmup-excluded volume, a payload assembled from every repository, and a restore that replaces every collection and settings, marks the library seeded, discards the draft and bumps the data version. |
| `src/domain/__tests__/strengthStandards.test.ts` | 26 | The five anchor lifts: name matching (case-insensitive, trimmed, and an unknown name producing no standard rather than a guess), both ratio tables quoted verbatim, `tierForRatio` clamping to 1–5 at every threshold and never returning the `0` "no data" sentinel, `percentOfIntermediate`'s 250 % cap, and the `TIER_LABELS` order. |
| `src/data/__tests__/measurementRepository.test.ts` | 23 | The measurements collection: the `ironlog.v1.measurements` key, round-trip, one entry per calendar day replacing readings wholesale (and deduping across timestamps), note handling, `latest`, `remove`, corrupt JSON, and the sanitizer — unknown site, out-of-range and non-finite values, midline vs. paired fields, last-wins, 0.1 cm rounding, date normalisation, dedupe by day — plus `seriesForSite` for midline and per-side series and isolation from the body-weight keys. Raw payloads are written straight to AsyncStorage and read back through `list()`, so untrusted input arrives exactly as production would see it. |
| `src/components/balance/__tests__/balance.test.tsx` | 20 | The five balance components, rendered through `react-dom/server` with `react-native-svg`, `react-native-safe-area-context` and AsyncStorage mocked: `describeBalanceRow`'s composed spoken sentence (including a size trend in centimetres that must never be spoken as a percent), action-flag chips with the watch flag deliberately omitted, the `+N` overflow, the static-text vs. button role, the tier pill with and without a standard, `signalBarPercent` clamping, `FocusCard`'s three-row cap and positive empty state, and `HowToMeasureSheet`'s nine sites, protocol and error band. |
| `src/components/body/__tests__/bodyHighlighter.probe.test.tsx` | 14 | The `react-native-body-highlighter` contract, measured rather than assumed: the 23 shipped slugs, colour precedence (`styles.fill` > `color` > `intensity`), the `defaultFill`-only-for-present-slugs caveat, a slug absent from a view being silently ignored, `hiddenParts` / `disabledParts`, and the press callback. |
| `src/data/__tests__/draftRepository.test.ts` | 12 | The stored draft envelope: the version tag, save/load round-trip, removal of an unreadable payload, rejection of an unknown version or a bad start timestamp, unreadable sets and blocks being dropped individually, RPE clamping into 1–10, `isDone`/`isWarmup` defaults, and rest-timer expiry against an injected clock. |
| `src/features/balance/__tests__/useMuscleBalance.test.ts` | 9 | The balance read model driven through its non-React surface: the frozen all-`no-data` singleton (and that a write through it is refused), a report derived from real stored sessions, the `(dataVersion, settings, clock)` report cache, **the separate raw-lists cache that survives a settings change without a storage round trip**, switching back to a computed combination returning the identical object, and a fresh report after a data-version bump. |
| `src/features/body/__tests__/useMuscleStatus.test.ts` | 10 | The muscle-status read model driven through its non-React surface: the complete empty snapshot, a snapshot derived from real stored sessions, the `(dataVersion, mode)` cache gating storage reads, and a new snapshot after a data-version bump. |
| `src/features/balance/__tests__/useMeasurements.test.ts` | 8 | The tape-measure read model driven through its non-React surface: reading oldest-first and taking `latest` from the tail, saving (including replacing the same day and dropping an out-of-range reading before it reaches storage), removing, a no-op remove for an unknown id, and exactly one data-version bump per write. |
| `src/features/workout/__tests__/draftPersistence.test.ts` | 5 | The store's debounced writes driven through the real actions: a cold start restoring the draft, a newer draft not being clobbered by a slow restore, clearing on `discard()` and on `finish()`, and `discardIfEmpty()` keeping a restored session that holds an exercise. |

The two suites added in 1.2 follow the pattern this repository already uses: the
pure module (`bodyComposition.ts`) is exercised directly — no renderer needed, every
boundary is a table entry — and the store's new behaviour (implicit start, optional
settings that are cleared when out of range) is driven through the non-React
surfaces the hooks are built on, `getActiveWorkoutStoreForTests()` and
`resetSettingsStoreForTests()` plus a real cold start.

The three Unreleased suites follow the same split: `backup.ts` and the draft
envelope are pure modules exercised directly (`backup.test.ts`,
`draftRepository.test.ts`), and `draftPersistence.test.ts` drives the real store
actions, flushes the debounce with `flushActiveWorkoutPersistence()`, and then
simulates a cold start with `initActiveWorkout()` instead of mounting a component.

The eight v1.3.0 suites follow it too, at three levels. The four domain modules are
exercised directly with no renderer (`trend.test.ts`, `strengthStandards.test.ts`,
`girth.test.ts`, `muscleBalance.test.ts`); the measurement collection is exercised
through the real repository and the official AsyncStorage mock
(`measurementRepository.test.ts`); and the two hooks are driven through their
non-React surfaces — `computeAndCacheMuscleBalance()`,
`emptyMuscleBalanceReport()`, `resetMuscleBalanceCacheForTests()`,
`readMeasurements()`, `saveMeasurement()`, `removeMeasurement()` — rather than
mounted (`useMuscleBalance.test.ts`, `useMeasurements.test.ts`). The five balance
components are the exception that needs real markup, and they use the
`react-dom/server` harness from §3.1 (`balance.test.tsx`).

### 2.1 The acceptance fixture — this project's reference table-driven domain test

`src/domain/__tests__/muscleBalance.test.ts` is the model to copy when a feature has
a written specification. Its first block is a **verbatim transcription of §7 of
[`MUSCLE_BALANCE.md`](./MUSCLE_BALANCE.md)** — one fixed input, one fixed expected
output — and the rest of the file is organised around it:

- **One fixture, built from small factories.** `NOW` is a fixed Wednesday morning
  (`new Date(2024, 2, 6, 9, 0, 0)`), `isoDaysAgo(n)` derives every date from it, and
  `makeSet` / `makeSession` / `makeExercise` / `makeMeasurement` / `makeWeighIn`
  take `Partial<T>` overrides over a valid default with a counter for unique ids. The
  nine fixture sessions are chosen so that **each line of the §7 table is
  load-bearing**: two bench points and two squat points (one in each half of the
  12-week window), each anchor lift logged once, 24 hamstring sets in 28 days for
  6.0 sets/week, and 12 calf-raise sets for 3.0 sets/week.
- **One `it` per claimed number**, named after the claim: "ratifies calves at 3.0
  sets/week as under-trained and lagging", "rates hamstrings at 6.0 sets/week as
  low-volume but on-track", "reports the waist card as WHR 0.84, WHtR 0.467, band
  low". A failure therefore names the broken expectation instead of "expected true".
- **Numeric assertions carry an explicit tolerance** through `expectWithin(value,
  expected, tolerance)`, because 121 / 80 = 1.5125 and 234.67 / 80 = 2.9333 — the
  document quotes the rounded cell, and the test states how rounded.
- **The fixture is also the regression net.** If the Epley constant, the tier clamp,
  the weigh-in lookup, the primary-only distribution, the median trend or a band edge
  moves, at least one line changes — which is exactly why the document's §7 is
  treated as the acceptance contract wherever §3/§4 disagree with it (see §11 of that
  document).
- **A determinism test closes the block**: the report is computed twice and compared,
  and every input array is `JSON.stringify`-snapshotted before and after to prove the
  pure module never mutates its arguments.
- **Only after the fixture** do the general cases appear: empty input, degenerate
  input, the strength pipeline's edge conditions, the volume bands, development,
  girth, waist and the flag order.

The pattern generalises: when a document pins a number table, put the table in a
test file verbatim, drive it with a frozen clock, and give each row its own named
`it`.

---

## 3. How the harder cases are tested without a renderer

Neither `react-test-renderer` (React 19 dropped it — it does not resolve in this
tree) nor `@testing-library/react-native` is installed. The suite is designed
around that instead of fighting it:

- **Component functions are invoked directly.** `src/components/icons/__tests__/icons.test.tsx`
  calls each icon as a plain function and inspects the returned element tree. That
  covers props, defaults, accessibility wiring and every piece of path geometry
  without a mount.
- **Module-level stores are driven through their non-React surface.**
  `activeWorkoutStore` exposes a test facade; the settings store exposes
  `initSettings()`, `getSettingsSnapshot()` and `resetSettingsStoreForTests()`.
  The store's hook *mutators* are thin wrappers over `settingsRepository`, so they
  are covered through the repository plus a real cold start that reads the value
  back from storage — see the header comment in
  `src/features/settings/__tests__/useSettings.test.ts`.
- **The export builder is pure by design.** `buildDeveloperExportDocument` takes
  the version and build number as arguments, so everything except the
  generated-at timestamp is deterministic; the timestamp is normalised or the
  clock is frozen with `jest.useFakeTimers()`.

### 3.1 `react-dom/server` + a mocked `react-native-svg` — asserting real fill colours

The body components cannot be mounted (no renderer) and cannot be called as plain
functions for the parts that matter (they use hooks). The technique that gets
around both is in `src/components/body/__tests__/bodyHighlighter.probe.test.tsx`
and `src/components/body/__tests__/BodyMap.test.tsx`:

1. **Mock `react-native-svg` down to recorders.** `jest.mock('react-native-svg', …)`
   replaces `Svg`, `Path`, `G`, `Circle` and `Rect` with plain host elements. Each
   `Path` pushes its own props — `id`, `fill`, `stroke`, `strokeWidth`, whether it
   has an `onPress` — into a module-level array. The factory resolves `react` with
   `jest.requireActual` inside itself so Jest's hoisting rule is satisfied.
2. **Render through `react-dom/server`.** `renderToStaticMarkup(element)` runs the
   real function component and its real hook calls with no test renderer, no
   native runtime and no act(). `console.error` is spied to silence react-dom's
   DOM-prop warnings around the render, and the capture array is cleared at the
   start of each render helper.
3. **Assert on what the component actually decided.** The tests read the captured
   `<Path>` props — e.g. "the chest path's fill is `LEVEL_COLORS[3]`" — instead of
   re-deriving the expected colour with the same function the component uses. That
   is the whole point: a regression in the colour mapping cannot hide behind a
   duplicated expression.

`BodyMap.test.tsx` adds one refinement: it wraps the `react-native-body-highlighter`
module so the exact `onBodyPartPress` handler `BodyMap` built is captured and can
be invoked directly. Decorative slugs are hidden from the drawing, so their press
path does not exist in the output; calling the handler is the only way to prove
the `isMuscleSlug` guard rejects them.

`react-dom` is a declared dependency, so this harness needs no extra dev package —
it is the same `react-dom` the web preview uses.

### 3.2 `react-test-renderer` is unavailable under React 19, so hooks are tested through their stores

React 19 dropped `react-test-renderer`, and it does not resolve in this tree. Any
hook that reads a module store through `useSyncExternalStore` therefore throws
outside a render and cannot be exercised directly. The pattern the suite uses is
to test the **non-React surface the hook is built on**:

- `src/features/body/__tests__/useMuscleStatus.test.ts` never mounts
  `useMuscleStatus()`. It drives `computeAndCacheMuscleStatus()`,
  `emptyMuscleStatusSnapshot()` and `resetMuscleStatusCacheForTests()` against the
  real repositories and the official AsyncStorage mock. That proves everything
  that can be wrong: the empty snapshot is complete, a snapshot is derived from
  real stored sessions, the `(dataVersion, mode)` cache actually gates the storage
  reads, and a `bumpDataVersion()` produces a fresh snapshot.
- `activeWorkoutStore` exposes a dedicated facade for the same reason.
- The settings store exposes `initSettings()`, `getSettingsSnapshot()` and
  `resetSettingsStoreForTests()`.

When you add a store-backed hook, **add that surface** rather than reaching for a
renderer. It is a smaller dependency and it tests the logic where the bugs are.

---

## 4. Coverage policy

`jest.config.js` collects coverage from the **business-logic surface** only:

```js
collectCoverageFrom: [
  'src/domain/**/*.ts',
  'src/lib/**/*.ts',
  'src/data/repositories/**/*.ts',
  'src/data/storage.ts',
  'src/features/export/**/*.ts',
  '!**/__tests__/**',
  '!**/*.test.ts',
],
coverageThreshold: {
  global: { statements: 80, branches: 75, functions: 80, lines: 80 },
},
```

The thresholds are **floors, not targets**: they are set below the measured
numbers so an unrelated refactor does not fail CI, and they may only be raised to
a value that has actually been measured. Never edit a threshold upward to match a
number you have not run.

### Measured coverage

Current run of `npx jest --ci --coverage` on this tree. `src/data/repositories`
is Jest's roll-up row for that directory (its children are listed individually
beneath it); `src/data/storage.ts` is collected separately, which is why it sits
above the directory block:

| File | % Stmts | % Branch | % Funcs | % Lines |
| --- | ---: | ---: | ---: | ---: |
| **All files** | **93.92** | **90.41** | **92.6** | **94.65** |
| `src/data/storage.ts` | 58.62 | 66.66 | 50 | 64 |
| **`src/data/repositories` (directory roll-up)** | **97.85** | **87.98** | **100** | **98.59** |
| `src/data/repositories/backupRepository.ts` | 100 | 100 | 100 | 100 |
| `src/data/repositories/bodyWeightRepository.ts` | 100 | 75 | 100 | 100 |
| `src/data/repositories/draftRepository.ts` | 93.42 | 81.25 | 100 | 98.41 |
| `src/data/repositories/exerciseRepository.ts` | 98 | 83.33 | 100 | 97.77 |
| `src/data/repositories/measurementRepository.ts` | 100 | 100 | 100 | 100 |
| `src/data/repositories/personalRecordRepository.ts` | 100 | 70 | 100 | 100 |
| `src/data/repositories/sessionRepository.ts` | 95.31 | 72.72 | 100 | 94.54 |
| `src/data/repositories/settingsRepository.ts` | 100 | 100 | 100 | 100 |
| `src/data/repositories/index.ts` | 0 | 0 | 0 | 0 |
| `src/data/repositories/internal/cascade.ts` | 94.44 | 83.33 | 100 | 100 |
| **`src/domain` (directory roll-up)** | **98.15** | **94.97** | **99.31** | **99.85** |
| `src/domain/bodyComposition.ts` | 100 | 100 | 100 | 100 |
| `src/domain/calc.ts` | 98.2 | 86.17 | 100 | 99.24 |
| `src/domain/exerciseMuscles.ts` | 100 | 100 | 100 | 100 |
| `src/domain/girth.ts` | 100 | 100 | 100 | 100 |
| `src/domain/muscleBalance.ts` | 97.08 | 95.3 | 98.07 | 100 |
| `src/domain/muscleStatus.ts` | 100 | 100 | 100 | 100 |
| `src/domain/muscles.ts` | 100 | 100 | 100 | 100 |
| `src/domain/strengthStandards.ts` | 96.15 | 94.44 | 100 | 100 |
| `src/domain/trend.ts` | 98.55 | 98.24 | 100 | 100 |
| `src/domain/types.ts` | 100 | 100 | 100 | 100 |
| `src/features/export/developerExport.ts` | 79.26 | 67.5 | 73.17 | 78.52 |
| `src/features/export/projectMeta.ts` | 100 | 100 | 100 | 100 |
| `src/features/export/useDeveloperExport.ts` | 0 | 0 | 0 | 0 |
| `src/lib/dates.ts` | 96.05 | 94.28 | 95.23 | 97.14 |
| `src/lib/id.ts` | 100 | 100 | 100 | 100 |
| `src/lib/units.ts` | 100 | 100 | 100 | 100 |

All four global thresholds pass (statements 93.92 ≥ 80, branches 90.41 ≥ 75,
functions 92.6 ≥ 80, lines 94.65 ≥ 80). Six of the ten collected domain modules are
at 100 % statements — `bodyComposition`, `exerciseMuscles`, `girth`, `muscleStatus`,
`muscles` and `types` — and the four that are not (`calc` 98.2, `trend` 98.55,
`muscleBalance` 97.08, `strengthStandards` 96.15) miss only defensive branches for
input the types already exclude. The `src/domain` roll-up therefore sits at
98.15 / 94.97 / 99.31 / 99.85 and is what carries the global numbers now that the
domain layer holds most of the business logic.
`src/data/repositories/measurementRepository.ts` is at 100 % on all four.

### Where the remainder sits, and why

| Gap | Reason |
| --- | --- |
| `developerExport.ts` lines 390–495 (`writeExportToCache`, `copyExportToClipboard`, `shareExport`) | These are transport, not formatting: they touch the device filesystem, the clipboard and the native share sheet. Exercising them would mean asserting on Expo native-module mocks rather than on app behaviour. The pure builder — the part with the product requirement — is covered in full. |
| `useDeveloperExport.ts` (0%) | A React hook: `useState`, `useDeferredValue`, `useMemo`. It cannot run without a renderer, and its only real logic is "read version from `expo-constants`, pass it to the pure builder", which the builder suite covers directly. |
| `src/data/repositories/index.ts` (0 %) | A re-export barrel with no statements of its own. It was 100 % while the settings suite imported through it; the balance suites now import the concrete modules (`@/data/repositories/measurementRepository`, …) so its 0 % is bookkeeping, not lost coverage. Nothing branches there, so it does not drag the roll-up's branch number. |
| `storage.ts` lines 63, 81–99 (`readAllSnapshot`, `flushWrites`, `clearAll`) | Debug and test helpers. `flushWrites` is the test hook for the write queue; `clearAll` and `readAllSnapshot` have no caller in the shipped app. |
| Remaining branch gaps in the repositories and `calc.ts` | Defensive branches for inputs the domain types already exclude (e.g. a `null` embedded array). They are intentionally kept and intentionally unpinned. |

Note what is deliberately **not** in `collectCoverageFrom`: `src/components/**`,
`src/features/body/**` and `src/features/balance/**`. The body and balance components
are well covered by real assertions (see §3.1), but collecting their percentage would
require the renderer harness to be counted as line coverage and would drag the global
gate down for files that are mostly JSX. The same reasoning applies to
`useMuscleStatus.ts`, `useMuscleBalance.ts` and `useMeasurements.ts`: their logic is
proved through `computeAndCacheMuscleStatus()`, `computeAndCacheMuscleBalance()` and
`readMeasurements()` / `saveMeasurement()`, but the hook wrappers themselves cannot
run without a renderer. `measurementRepository.ts` *is* collected, because it is
repository code.

---

## 5. What is NOT covered, and why

- **Screens and routes (`app/**`).** Expo Router screens need a React tree, and
  the renderer that would provide one is not installed. They also mostly compose
  hooks whose logic is unit-tested underneath.
- **Presentational components (`src/components/**`).** Same reason, with two
  exceptions: the icon set is tested by invoking components as plain functions,
  and the body components are rendered through `react-dom/server` with
  `react-native-svg` mocked — see §3.1.
- **Hooks that require a render.** `useSettings`, `useDeveloperExport`,
  `useTheme`, `useThemeMode`, `useHistory`, `useStats`, `useBodyWeight`,
  `useExercises`, `useRestTimer`, `useWorkoutSummary`, `useMuscleStatus`,
  `useMuscleBalance`, `useMeasurements`. Their *logic* is covered through the store,
  repository or pure module they delegate to; only the React binding itself is
  unexercised — see §3.2.
- **Native transport.** File writing, the clipboard and the share sheet are
  covered only by the types and error paths that the pure layer can see.
- **Web.** Nothing is verified in a browser. The web target is a preview only, so
  a browser-only failure is out of scope by design, not by omission.
- **Visual regression.** There is no screenshot testing; icon geometry is checked
  numerically instead, and the body map's colours are checked per `<Path>` prop
  rather than by pixels.

If a screen or hook ever needs real coverage, that is the one situation where
adding `@testing-library/react-native` as a dev dependency is justified. It is
dev-only and does not enter the EAS build, but it is still a dependency and
should be a deliberate decision backed by a test that genuinely cannot be written
any other way.

---

## 6. Conventions for a new test

1. **Location.** `src/<area>/__tests__/<subject>.test.ts` (or `.test.tsx` when
   the file must import JSX). One suite file per subject; the `__tests__`
   directory lives next to the code it tests.
2. **Header.** Start with `/// <reference types="jest" />`, then a short comment
   block saying *what decision this suite protects* and any non-obvious setup.
   See `src/features/settings/__tests__/useSettings.test.ts`.
3. **Imports.** Always through the `@/` alias — `import { sessionVolume } from '@/domain/calc'`.
4. **AsyncStorage.** If the subject persists anything, mock it with the official
   implementation and clear it between tests:
   ```ts
   jest.mock('@react-native-async-storage/async-storage', () =>
     jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
   );

   beforeEach(async () => {
     await AsyncStorage.clear();
   });
   ```
   Use `jest.requireActual` inside the factory (not a bare `require`) so Jest's
   hoisting rule is satisfied.
5. **Fixtures.** Build domain objects with small local factory helpers
   (`makeSet`, `makeSession`, `makeExercise`) that take `Partial<T>` overrides and
   default to a valid object, plus a counter for unique ids. See
   `src/domain/__tests__/calc.test.ts`. Never share fixtures across suite files.
6. **Time.** Never depend on the wall clock. Prefer an injected `now` parameter;
   otherwise freeze it with `jest.useFakeTimers()` + `jest.setSystemTime(...)` and
   restore with `jest.useRealTimers()` in a `finally`.
7. **Assertions.** Assert *behaviour and information*, not whole snapshots. This
   suite has zero snapshots, on purpose: an export document or a calculation
   should be pinned by its meaningful content (`indexOf` ordering, per-item
   substrings, table row parsing), so a legitimate wording change produces a
   readable diff instead of a 300-line snapshot churn.
8. **Prefer structured assertions on failure.** When looping over data, assert on
   an object that names the failing item:
   ```ts
   expect({ feature: feature.feature, present: doc.includes(feature.feature) }).toEqual({
     feature: feature.feature,
     present: true,
   });
   ```
   A bare `expect(bool).toBe(true)` inside a 14-item loop tells you nothing about
   which item failed.
9. **Type safety.** Tests are type-checked. No `any`, no `@ts-ignore`, no non-null
   assertions (`!`). Narrow with a guard and throw a descriptive `Error` instead:
   ```ts
   function block(exerciseId: string): DraftExercise {
     const found = store().workout?.exercises.find((e) => e.exerciseId === exerciseId);
     if (!found) throw new Error(`No block for exercise "${exerciseId}".`);
     return found;
   }
   ```
   When a helper accepts `unknown` (e.g. inspecting `element.props`), validate it
   with a `num(value: unknown, context: string): number`-style function.
10. **Isolation.** A suite must pass alone and in any order. Reset every piece of
    module-level state you touch in `beforeEach`, not just at the end of a test.
11. **Run it.** `npx jest <path>`, then `npx tsc --noEmit` and `npx eslint src`.

### Adding a test for a new `src/domain` or `src/lib` module

It is picked up by `collectCoverageFrom` automatically — no config change needed.
Add the suite and check that neither the module itself nor the global threshold
regresses.

### Adding a test for a new feature module

If the module is pure or exposes a non-React surface, add a suite and add its
directory to `collectCoverageFrom`. If it is hook-only or component-only, do
**not** add it to `collectCoverageFrom` — collecting 0% for a renderer-bound file
only drags the global number down for no signal. Document the exclusion in §5.
