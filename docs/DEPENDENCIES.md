# Dependencies

This document is generated from the **actual** [`package.json`](../package.json)
in this repository. Every entry below is a direct dependency; transitive
packages are out of scope.

- Expo SDK: **58.1.1**
- React Native: **0.88.1**
- React: **19.3.0**
- TypeScript: **6.0.3**

**v1.3.0 added zero dependencies.** The muscle-balance release changed no dependency
line of `package.json` — the only edit in that file is the `version` field moving to
`1.3.0` for the release. No runtime package, no dev package, no config plugin and no
resolved version changed. The four new domain modules are plain TypeScript, the meters
and bars draw through the already-present `react-native-svg`, the tape measurements
persist through the existing `@react-native-async-storage/async-storage` layer, and
the two new screens reuse the existing UI kit, icons and token layer. That is a
deliberate property of the project, not a coincidence: the iOS bundle grew
(1417 → **1439** modules, both from this feature's own source) while the dependency
graph stayed exactly what v1.2.0 shipped.

The `Version` column below quotes the range declared in `package.json`. Where the
patch actually installed in `node_modules` is newer than the lower bound of that
range it is called out in the row, because the SDK-58 patch bumps matter when you
audit a build: `expo` 58.1.1, `expo-file-system` 58.0.16,
`@expo/metro-runtime` 58.0.18 and `expo-router` 58.0.34 are installed, and
`npx expo-doctor` reports 20/20 checks passing with them.

"Native module" means the package ships iOS/Android code (prebuilt framework,
CocoaPod or config plugin). Every such package must be compiled into the app
binary, so a change to one requires a **development build** or a **cloud build**.
Most of the Expo SDK modules and the four community modules here happen to be
bundled inside **Expo Go** as well, but Expo Go is fixed and cannot load anything
outside its own list — this project is configured for development builds
(`expo-dev-client` is a config plugin), which is the supported path. See
[`docs/BUILD_IOS.md`](./BUILD_IOS.md#23-expo-go-vs-a-development-build).

---

## Runtime dependencies

| Package | Version | Role in the app | Native module |
| --- | --- | --- | --- |
| `expo` | `~58.1.1` | Expo SDK core: runtime, Metro config, config resolution, `expo` CLI entry points (`start`, `export`, `lint`, `config`). | Yes (SDK) |
| `react` | `19.3.0` | UI runtime (function components, hooks, `useSyncExternalStore`). | No |
| `react-native` | `0.88.1` | Native renderer: `View`, `Text`, `StyleSheet`, `Animated`, `Pressable`. | Yes |
| `expo-router` | `~58.0.34` | File-based routing from `app/`; provides `Stack`, `Link`, `router`, `useLocalSearchParams` and the typed-routes experiment. Its peers are the reason for the SDK-58 patch bumps: it requires `@expo/metro-runtime ^58.0.18` (installed: 58.0.18), `expo-constants ^58.0.16` (58.0.16), `expo-linking ^58.0.17` (58.0.17) and `react-native-screens ^4.30.1 \|\| ^5.0.0-beta.1` (4.30.1). | Yes |
| `@react-native-async-storage/async-storage` | `2.2.0` | The only persistence layer. Every entity is a JSON blob behind `src/data/storage.ts` (`readJSON` / `writeJSON` + serialized write queue). | Yes |
| `react-native-svg` | `15.16.0` | All vector drawing: the `BarChart` and `LineChart` primitives, inline icons (`ListRow`, `EmptyState`, `ProgressRing`, `Sheet` chevrons), and — transitively — the body map, because `react-native-body-highlighter` renders through it. Replaces both a chart library and an icon font. | Yes |
| `react-native-body-highlighter` | `3.2.0` | The anatomical muscle map. Ships four body silhouettes as pure data modules (male/female × front/back, 23 body slugs) plus the `Body` component that paints them. Wrapped exactly once, by `src/components/body/BodyMap.tsx`; that wrapper is the only importer in the repo. MIT, author HichamELBSI — see [`ACKNOWLEDGEMENTS.md`](../ACKNOWLEDGEMENTS.md) for the verbatim copyright line. | No native code of its own; it renders through `react-native-svg`, so it needs no extra build step beyond the SDK modules. |
| `react-dom` | `19.3.0` | Web preview runtime only. Also the renderer the body-component tests use (`react-dom/server`) to assert real SVG path colours without a test renderer. | No |
| `react-native-web` | `^0.21.4` | Web preview only: maps `react-native` primitives to DOM elements so the JS bundle renders in a browser. **Not a supported target** — see [the web preview caveat](#the-web-preview-caveat). | No |
| `@expo/metro-runtime` | `~58.0.17` | Web preview only: the Metro runtime bootstrap that a `web.output: 'single'` export needs. Installed: **58.0.18**, the version `expo-router` 58.0.34 peers on. | No |
| `react-native-safe-area-context` | `~5.11.1` | `SafeAreaProvider` in `app/_layout.tsx`; `useSafeAreaInsets` in `Screen` and `Sheet` so content respects the notch and home indicator. | Yes |
| `react-native-screens` | `~4.30.1` | Native screen containers used by `expo-router`'s `Stack` navigator (screens are real native views, not JS overlays). | Yes |
| `expo-constants` | `~58.0.16` | Reads the resolved app config (`Constants.expoConfig.version` and `ios.buildNumber`) for the developer export header. Also a peer requirement of `expo-router` / `expo-linking`. | Yes |
| `expo-status-bar` | `~58.0.5` | Status bar style (`light`) in the root layout; dark-first design. | Yes |
| `expo-splash-screen` | `~58.0.15` | Native splash control: `preventAutoHideAsync()` at module load and `hideAsync()` once the root layout mounts, so there is no white flash; configured via its config plugin in `app.config.ts`. | Yes |
| `expo-system-ui` | `~58.0.7` | `setBackgroundColorAsync()` in `ThemeProvider` keeps the native root view in sync with the theme, so overscroll areas match. | Yes |
| `expo-haptics` | `~58.0.8` | Tactile feedback on `Button`, `Stepper` and `Sheet` interactions. | Yes |
| `expo-clipboard` | `~58.0.4` | "Copy to clipboard" transport for the developer export (`copyExportToClipboard`) and for the backup JSON when no share sheet exists (`copyBackupJson`). | Yes |
| `expo-file-system` | `~58.0.15` | Writes the developer export and the backup/CSV files to the cache directory (`File`, `Paths`) before handing them to the share sheet, and reads a chosen backup through `File.pickFileAsync()` — no `expo-document-picker` needed. Installed: **58.0.16**. | Yes |
| `expo-sharing` | `~58.0.24` | Opens the iOS share sheet for the generated export, backup JSON and CSV files; falls back to the clipboard when unavailable. | Yes |
| `expo-linking` | `~58.0.17` | Deep-link handling for `expo-router` (the `ironlog://` scheme declared in `app.config.ts`). Required peer of `expo-router`; not imported directly by app code. | Yes |
| `expo-dev-client` | `~58.0.22` | Development builds: the in-app dev menu and the "connect to Metro" launcher. Registered as a config plugin in `app.config.ts`; it is what makes `eas build --profile development` a usable dev client. | Yes |
| `expo-font` | `~58.0.12` | Font loading support. Present as an SDK peer for text rendering; the app deliberately uses the system font (`src/theme/tokens.ts` leaves every `fontFamily` role `undefined` — i.e. SF Pro — except `mono`, which selects Menlo/monospace for numeric columns), so no custom font file is loaded. | Yes |
| `expo-blur` | `~58.0.6` | `BlurView` in `app/workout.tsx` (line 16): the floating rest-timer bar is a blurred, theme-tinted panel over the workout list, so the running countdown stays readable without hiding the sets behind it. | Yes |
| `expo-linear-gradient` | `~58.0.4` | `LinearGradient` in `app/onboarding.tsx` (line 2): the full-screen background behind the three onboarding slides, fading from `surfaceSunken` to `bg`. Note the charts' gradients come from `react-native-svg`'s own `LinearGradient`, not from this package. | Yes |

## Development dependencies

| Package | Version | Role in the app | Native module |
| --- | --- | --- | --- |
| `typescript` | `~6.0.3` | Type checking (`npx tsc --noEmit`), strict mode, `@/*` path alias. | No |
| `jest` | `~30.5.2` | Test runner. 27 suites / 1007 tests across `src/**/__tests__`. | No |
| `jest-expo` | `~58.0.16` | Jest preset that mocks the Expo/React Native runtime (`package.json` has no `jest` key; `jest.config.js` sets `preset: 'jest-expo'`). | No (test only) |
| `@types/react` | `~19.3.0` | React 19 type definitions. | No |
| `@types/jest` | `^30.0.0` | Global `describe` / `it` / `expect` types for `tsc`. | No |

## Installed but intentionally minimal

One package is present without a direct importer in `src/` or `app/`:

- `expo-font` — the app renders with the system font only. Keeping it avoids a
  reinstall if a custom typeface is added later.

`expo-blur` and `expo-linear-gradient` are not in this group: both are imported
by real routes — `app/workout.tsx` (the rest-timer `BlurView`) and
`app/onboarding.tsx` (the onboarding gradient) — so they are ordinary runtime
dependencies.

`react-dom`, `react-native-web` and `@expo/metro-runtime` are a third category:
declared, but not imported by any app code. They exist solely for the web
preview, and one of them (`react-dom`) has a second, real job as the test
renderer. See the caveat below.

Everything else in the list is imported by real code; the mapping is verifiable
with a search for the package name under `src/` and `app/`.

### The web preview caveat

**The product target is iOS. Web is a preview, not a platform.**

`react-dom`, `react-native-web` and `@expo/metro-runtime` are declared so the JS
bundle can be opened in a browser (`npm run web`) to eyeball layout and
composition on the development machine. `app.config.ts` carries a matching `web`
block (`bundler: 'metro'`, `output: 'single'`, because Metro is the only bundler
in SDK 58 and `single` emits one static `index.html` plus a bundle).

What this does **not** mean:

- `platforms` includes `web` only for that preview: `app.config.ts` sets
  `['ios', 'android', 'web']` together with the `web` block above. No browser
  product is configured, supported or shipped.
- No screen has a web-specific layout, and nothing is tested in a browser.
- The features that need native code degrade there: the share sheet
  (`expo-sharing`), the file system (`expo-file-system`) and haptics
  (`expo-haptics`). `writeExportToCache` deliberately throws
  `"File export is not available on this platform"` on web and the export falls
  back to the clipboard.
- A web-only bug is not a release blocker, and a phone layout must never be tuned
  for the browser.

The trio adds no native surface: all three are JavaScript-only, none of them
changes the iOS bundle, and none is imported by `app/` or `src/`.

---

## Intentionally avoided

These libraries are **not declared** in [`package.json`](../package.json). The list
is a design constraint, not an oversight — adding any of them as a direct
dependency increases native surface area and EAS build risk for zero functional
gain in this app. Two of them (`react-native-reanimated`,
`react-native-gesture-handler`) do exist in `node_modules` as transitive peers of
`expo-router`; neither is imported anywhere in `app/` or `src/`. See
[Transitive peers and the iOS bundle](#transitive-peers-and-the-ios-bundle).

| Package / category | Why it is not used |
| --- | --- |
| `react-native-reanimated` | Requires the Babel plugin, a worklets runtime and native init ordering; it is one of the most common sources of EAS/CocoaPods build failures after an SDK bump. The app needs no worklet-driven gestures — animations are limited to the core `Animated` API and the `FadeIn` wrapper (`src/components/ui/FadeIn.tsx`). Reaches `node_modules` only as an optional peer of `expo-router`; never imported. **EAS build risk / unnecessary weight.** |
| `react-native-gesture-handler` | Transitive native dependency with its own `MainActivity`/root-view setup requirements; only needed for complex gesture-driven navigation. `expo-router`'s `Stack` plus plain `Pressable`/`PanResponder`-free interaction covers every screen, and `Sheet` is a plain animated modal. Present only as an optional peer of `expo-router`; never imported. **EAS build risk / unnecessary weight.** |
| **NativeWind / Tailwind CSS** | Adds a Babel transform, a Metro config change and a CSS runtime for styling that is already solved by `StyleSheet.create` plus the token layer in `src/theme/tokens.ts` (spacing, radius, type scale, colour roles, `minTouchTarget`). It also fights the typed theme API (`useTheme()`), which would have to be re-plumbed. **Replaced by in-repo implementation.** |
| Chart libraries (`react-native-chart-kit`, `victory-native`, `react-native-gifted-charts`, `@shopify/react-native-skia`, …) | Most pull in Skia, Reanimated or gesture-handler — three native dependencies for two charts. `BarChart` (220 lines) and `LineChart` (419 lines) are `react-native-svg` components in `src/components/charts/`, fully themeable and already the shape the screens consume. **Replaced by in-repo implementation.** |
| Icon fonts (`@expo/vector-icons`, `react-native-vector-icons`, FontAwesome, Lucide fonts) | Any icon font requires shipping and loading a font file, adds hundreds of unused glyphs, and cannot be tinted per-token as cleanly. Icons are inline SVG paths via `react-native-svg` (`ListRow`, `EmptyState`, `Sheet`, `ProgressRing`). **Unnecessary weight / replaced by in-repo implementation.** |
| Date libraries (`date-fns`, `dayjs`, `moment`, `luxon`) | `src/lib/dates.ts` already implements everything the app needs — `parseISODate`, `toISODate`, `startOfDay`, `startOfWeek` (Monday start), `startOfMonth`, `endOfMonth`, `addDays`, `addMonths` with day clamping, `daysBetween`, `formatDuration`, `formatShortDate`, `formatRelativeDay`, `monthGrid` — with dependency-free, unit-tested, local-time-safe behaviour. Bundling a library to duplicate it would be pure weight. **Replaced by in-repo implementation.** |
| A second drawing/anatomy library | `react-native-body-highlighter` is the one deliberate exception to "no third-party drawing" and is wrapped once, in `src/components/body/BodyMap.tsx`. Stacking another icon, anatomy or animation library on top of it would double the SVG surface for no gain. |

Also deliberately absent:

- **State-management libraries** (`zustand`, `redux`, `@reduxjs/toolkit`, `jotai`,
  `mobx`) — replaced by module-level stores + `useSyncExternalStore`
  (`src/features/internal/store.ts`) and a data-version invalidation counter
  (`src/features/internal/dataVersion.ts`).
- **Data-fetching libraries** (`@tanstack/react-query`, SWR) — there is no
  network layer at all. Data comes from AsyncStorage repositories.
- **`uuid`** — `src/lib/id.ts` generates collision-resistant ids from a
  timestamp, a counter and random base36 characters.

Note that `react-native-web` and `react-dom` are **not** in this list: they went
from "deliberately avoided" to "declared for the web preview only" in v1.1. The
distinction that still holds is that no supported web *product* exists — see
[the web preview caveat](#the-web-preview-caveat).

---

## Compatibility verification

Every installed package is **Expo-first-party or Expo-supported** and pinned to
the version range that Expo SDK 58 expects:

- First-party Expo modules: `expo`, `expo-blur`, `expo-clipboard`,
  `expo-constants`, `expo-dev-client`, `expo-file-system`, `expo-font`,
  `expo-haptics`, `expo-linear-gradient`, `expo-linking`, `expo-router`,
  `expo-sharing`, `expo-splash-screen`, `expo-status-bar`, `expo-system-ui`.
- Expo-versioned / SDK-supported community modules:
  `@react-native-async-storage/async-storage` (2.2.0 is the SDK 58 range),
  `react-native-safe-area-context`, `react-native-screens`, `react-native-svg`.
  These are the packages Expo itself lists as compatible with the SDK in its
  bundled-native-module table — none of them is an arbitrary third-party version.
- One third-party package outside that table: `react-native-body-highlighter`
  `3.2.0`. It is pure JavaScript, depends only on `react-native-svg`
  (`^15.9.0`, satisfied by the installed `15.16.0`) and declares `react` /
  `react-native` as wildcard peers, so it is SDK-agnostic by construction. It adds
  no config plugin, no CocoaPod and no prebuild step.
- The web preview trio: `react-dom` `19.3.0` (matched to the installed `react`
  19.3.0, which is required), `react-native-web` `^0.21.4` and
  `@expo/metro-runtime` `~58.0.17` declared / **58.0.18** installed (the version
  `expo-router` 58.0.34 peers on). All JavaScript-only.

The `~` ranges above are exactly what `npx expo install` resolves for SDK 58, so
an SDK-consistent install is the default outcome of a plain `npm install`.
There is no package in `package.json` that requires a config-plugin entry it
does not have: the only plugins in `app.config.ts` are `expo-router`,
`expo-splash-screen` and `expo-dev-client`.

### Transitive peers and the iOS bundle

Packages exist in `node_modules` without being declared in `package.json`, and
they are worth being exact about:

- `react-native-reanimated` (4.7.1) and `react-native-gesture-handler` (3.3.0)
  are installed **only** as optional peers of the navigation stack
  (`expo-router` → `react-native-drawer-layout`). Neither appears in
  `package.json`, and neither is imported anywhere in `app/` or `src/`.
  (`npm ls react-native-reanimated` and `npm ls react-native-gesture-handler`
  each report them under `expo-router` and never at the top level.)
- `@radix-ui/react-tabs` (1.2.1) arrives the same way, on `expo-router`'s web
  path. MIT, never imported by app code.

What changed in v1.1: `react-dom` (19.3.0), `react-native-web` (0.21.4) and
`@expo/metro-runtime` (58.0.17) are now **declared direct dependencies** rather
than transitive ones, because the web preview target needs them and a transitive
dependency is not a stable contract. They are still not imported by `app/` or
`src/`; `react-dom` is imported by two test files (`react-dom/server`) and by
nothing in the shipped bundle.

What changed in v1.2: only patch releases — `expo` 58.1.1, `expo-file-system`
58.0.16, `@expo/metro-runtime` 58.0.18 and `expo-router` 58.0.34. The peer graph
did not change shape; it moved one patch: `expo-router` 58.0.34 now requires
`@expo/metro-runtime ^58.0.18`, which the installed 58.0.18 satisfies.
`npm ls react-native-reanimated react-native-gesture-handler` still reports the
same two optional peers under `expo-router` only, and `npm ls` produces no unmet
peer warnings.

What changed in v1.3: **no dependency**. Every entry above is unchanged, and the
plugin list in `app.config.ts` is untouched; the only edits to `package.json` and
`app.config.ts` were the `version` field moving to `1.3.0` for the release. So the
peer graph above is still current. The only build-visible movement is the bundle
itself: 1417 → **1439** modules, all from this repository's own new source files.

None of the packages above reaches the iOS app bundle: nothing imports them, and
no browser *product* platform is configured. Run `npx expo export --platform ios`
to prove the bundle still compiles — that check needs no Apple account.

Required and optional peers, for completeness (the `expo-router` row was extended
in v1.2 when the patch bumps moved its requirements):

| Package | Peers | Satisfied by |
| --- | --- | --- |
| `react-native-body-highlighter` | `react` `*`, `react-native` `*`; depends on `react-native-svg` `^15.9.0` | `react` 19.3.0, `react-native` 0.88.1, `react-native-svg` 15.16.0 |
| `react-native-web` | `react` `^18 \|\| ^19`, `react-dom` `^18 \|\| ^19` | `react` 19.3.0, `react-dom` 19.3.0 |
| `react-dom` | `react` `^19.3.0` | `react` 19.3.0 |
| `@expo/metro-runtime` | `@expo/log-box` `^58.0.15`, `expo` `*`, `react` `*`, `react-dom` `*`, `react-native` `*` | `@expo/log-box` 58.0.15, all the rest installed |
| `expo-router` | `@expo/metro-runtime` `^58.0.18`, `expo-constants` `^58.0.16`, `expo-linking` `^58.0.17`, `react-native-safe-area-context` `>= 5.4.0`, `react-native-screens` `^4.30.1 \|\| ^5.0.0-beta.1`, plus optional peers (`@expo/ui`, `expo-symbols`, `react-native-gesture-handler`, `react-native-reanimated`, `react-native-worklets`, `@react-native-masked-view/masked-view`, `@testing-library/react-native`, `react-server-dom-webpack`) | installed 58.0.18 / 58.0.16 / 58.0.17 / 5.11.1 / 4.30.1; the optional peers are absent and unused, except `react-native-gesture-handler` and `react-native-reanimated`, which arrive as transitive peers |

No unmet peer warnings are produced by `npm ls` or `npx expo-doctor` on this tree.

### Re-verify at any time

Run both commands from the repository root:

```powershell
npx expo-doctor          # or: npm run doctor
npx expo install --check
```

- `npx expo-doctor` runs ~20 checks over the resolved config, dependency
  versions, config plugins and common project problems. On a clean checkout of
  this repository it reports **20/20 checks passed, no issues detected** (the
  empty `extra.eas.projectId` is not an error — only `eas build` needs it).
- `npx expo install --check` compares every dependency against the SDK 58
  compatibility table and lists anything that is out of range. Apply the fix
  with:

  ```powershell
  npx expo install --fix
  ```

Never resolve a mismatch with `npm install <pkg>@latest` — that is how an
SDK-incompatible native module gets in and breaks the next EAS build.
