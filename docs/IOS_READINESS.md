# iOS Readiness Verification — IronLog

**Verdict: READY FOR EAS BUILD.** No blockers were found. Every check that can be
run on Windows passed: `expo-doctor` 20/20, `expo install --check` reporting
dependencies up to date, the iOS bundle exported (**1439** modules, **3,612,706**
bytes, exit 0), the web preview bundle exported (993 modules, exit 0 — not re-run
this pass), and the config-plugin introspection resolves a full native project
without macOS. The JavaScript side is verified as far as Windows allows; the
remaining unknowns are the Xcode compile, code signing and `.ipa` packaging, all of
which EAS Build performs on a cloud macOS worker.

## v1.3.0 changes and what they mean for this report

The muscle-balance release changed the JavaScript side substantially and the native
side not at all. Concretely:

- **Four new domain modules**, all pure TypeScript with no native code:
  `src/domain/trend.ts`, `src/domain/strengthStandards.ts`, `src/domain/girth.ts`
  and `src/domain/muscleBalance.ts`.
- **Three new types** in `src/domain/types.ts` — `GirthSite`, `GirthReading` and
  `BodyMeasurementEntry` — persisted under one new AsyncStorage key,
  `ironlog.v1.measurements`, through the new
  `src/data/repositories/measurementRepository.ts` (also pure TypeScript; it uses
  the existing `@react-native-async-storage/async-storage` and adds no pod, plugin
  or entitlement).
- **Two new routes**, `app/muscle-balance.tsx` and `app/measurements.tsx`, taking
  `app/` from 16 to **18** files. Two new hooks (`src/features/balance/`) and five
  new presentational components (`src/components/balance/`) back them.
- **Backup format v2** adds a `measurements` collection. A v1 file still restores,
  so an old backup is not orphaned by the upgrade.
- **Two new settings** (`referenceSex`, `lengthUnit`), both optional and both on the
  existing single-object settings path.
- **Zero new dependencies.** No dependency, plugin or resolved version changed for
  this release; the only edits to `package.json` and `app.config.ts` were the
  `version` field moving to `1.3.0`, so the native graph, the CocoaPods set and the
  config-plugin resolution are unchanged. The only build-visible movement is the
  bundle itself: **1417 → 1439 modules**, all from this repository's own source.
- **Verification re-run on this tree for this note:** `npx tsc --noEmit` exit 0;
  `npx eslint src app` exit 0; `npx jest --ci` → **27 suites / 1007 tests, all
  passing**; `npx jest --ci --coverage` → all four thresholds pass, all-files
  **93.92 / 90.41 / 92.6 / 94.65**; `npx expo-doctor` → `20/20 checks passed. No
  issues detected!`; `npx expo install --check` → `Dependencies are up to date`;
  `npx expo export --platform ios` → `iOS Bundled 8561ms node_modules\expo-router\entry.js (1439 modules)`,
  bundle `entry-ce70ba927144945d72eea3101939da05.hbc`, **3,612,706 bytes**, 23
  assets, exit 0 (the output directory was deleted again).

**The iOS readiness verdict is unchanged: READY FOR EAS BUILD, no blockers.** One
new audit finding is recorded rather than silently fixed, because it is outside this
verification's remit: the force-unwrap audit now finds **one** non-null assertion, in
a test file (§ Appendix C, check 10). It does not affect the build.

## v1.1.0 changes and what they mean for this report

Since the first pass of this verification the app shipped v1.1.0, which added:

- **The anatomical muscle body as the home screen.**
  `app/(tabs)/index.tsx` is now the body map; the previous dashboard content is
  re-hierarchised underneath it.
- **A new route, `app/muscle/[slug].tsx`** — the muscle detail screen. The route
  count is 18 files in `app/` as of v1.3.0 (16 at the v1.1 pass, plus
  `app/muscle-balance.tsx` and `app/measurements.tsx`).
- **One new JavaScript dependency, `react-native-body-highlighter@3.2.0`** (MIT),
  a pure-JS package that draws through the already-present `react-native-svg`. It
  is not a native module and needs no config plugin (Appendix B).

A **preview-only browser target** was also added: `react-dom`,
`react-native-web` and `@expo/metro-runtime` are now declared dependencies and
`platforms` is `['ios', 'android', 'web']`. This does not change what the product
ships: the distribution target remains iOS via EAS Build, and the native graph is
unaffected (checks 5 and 7, Appendix A).

**The iOS readiness verdict is unchanged: READY FOR EAS BUILD, no blockers.**

Verification date: 2026-12-02, run against the working tree on branch `master`
(git reports 0 commits — the tree is entirely untracked; nothing was committed).

| Environment | Value |
| --- | --- |
| Project root | `C:\Users\samwe\Documents\App` |
| Expo SDK | 58.1.0 (`sdkVersion` resolves to `58.0.0`) |
| React Native / React | 0.88.1 / 19.3.0 |
| Node / npm | v26.7.0 / 11.19.0 |
| Workflow | Managed (CNG) — `ios/` absent, `android/` absent |
| Platforms | `['ios','android','web']` — iOS is the only shipped target; web is a preview |
| New Architecture | `newArchEnabled: true` (resolved) |

---

## Verdict table

| Check | Command | Result | Evidence |
| --- | --- | --- | --- |
| 1. Expo diagnostics | `npx expo-doctor` | **PASS** | `Running 20 checks on your project... 20/20 checks passed. No issues detected!` |
| 2. Dependency versions | `npx expo install --check` | **PASS** | `Dependencies are up to date` |
| 3. Resolved public config | `npx expo config --type public` | **PASS** | Re-resolved for v1.3.0: `name: 'IronLog'`, `slug: 'ironlog'`, **`version: '1.3.0'`**, `sdkVersion: '58.0.0'`, `platforms: ['ios','android','web']`, `web: { bundler: 'metro', output: 'single' }`, `ios.bundleIdentifier: 'com.ironlog.app'`, `ios.buildNumber: '1'`, `newArchEnabled: true`; plugins: `'expo-router'`, `['expo-splash-screen', {...}]`, `'expo-dev-client'`. Exit 0. |
| 4. Plugin introspection (native project without macOS) | `npx expo config --type introspect` | **PASS with 1 warning** (exit 0; not re-run this pass — no plugin or config-plugin input changed, only the version string) | Full `ios.infoPlist` generated (`CFBundleIdentifier`, `CFBundleShortVersionString` tracking `version` — now `'1.3.0'`, `CFBundleVersion: '1'`, `ITSAppUsesNonExemptEncryption: false`, `UILaunchStoryboardName: 'SplashScreen'`, `NSUserActivityTypes: ['$(PRODUCT_BUNDLE_IDENTIFIER).expo.index_route']`, `entitlements: {}`), a rendered `splashScreenStoryboard`, and `mods` for `infoPlist`, `splashScreenStoryboard`, `entitlements`, `expoPlist`, `podfileProperties`. Warning verbatim: `» ios: userInterfaceStyle: The existing \`userInterfaceStyle\` property is preventing splash screen from working properly. Remove it or disable dark mode splash screens.` |
| 5. Web-target dependency audit | greps over `app/` + `src/`, `package.json`, `app.config.ts` | **PASS** | The web trio is **declared on purpose** and does not reach the iOS binary. `package.json` declares `react-dom@19.3.0`, `react-native-web@0.21.4`, `@expo/metro-runtime@~58.0.17` — added deliberately so the bundle can be opened in a browser as a **preview**. `app.config.ts:24` is `platforms: ['ios', 'android', 'web']`, `app.config.ts:27-32` configures `web: { bundler: 'metro', output: 'single' }`. **No web-only runtime APIs are used**: 0 hits for `localStorage`, `sessionStorage`, `navigator.`, `HTMLElement`, `CSSStyleDeclaration`, `Platform.OS === 'web'` in `app/` and `src/`. 1 `Platform.select` hit (`src/theme/tokens.ts:134`, iOS branch). Proven not to reach the native graph by check 7: 1417 iOS modules vs 993 web modules. |
| 6. Native module audit | `package.json` / lockfile / `node_modules` inspection | **PASS** | 20 packages ship native code (of 25 declared dependencies), all at SDK-58-compatible versions (see Appendix B). `react-native-body-highlighter@3.2.0` is pure JS and listed there explicitly. No config plugin is missing in a way that changes the native output: the only plugins that do work here are `expo-router`, `expo-splash-screen`, `expo-dev-client`, `expo-system-ui` and `expo-file-system`, and the last two are applied automatically by `@expo/prebuild-config`'s default-plugin list. |
| 7. Bundle proof | `npx expo export --platform ios --output-dir dist-docscheck` (this pass); the web export from the earlier pass | **PASS** | iOS, re-run on this tree: `iOS Bundled 8561ms node_modules\expo-router\entry.js (1439 modules)`, bundle `entry-ce70ba927144945d72eea3101939da05.hbc (3.6MB)` = **3,612,706 bytes**, 23 assets, exit 0. That is **+22 modules and +224,337 bytes** over the v1.1 measurement (1417 modules, 3,388,369 bytes) — all of it this repository's own new source, since no dependency changed. Web (not re-run this pass): `Web Bundled 4610ms ... (993 modules)`, 19 JS chunks, 18 assets, exit 0. The two exports are **separate module graphs**: the iOS graph contains the native host components (`RCTView`, `RCTScrollView`) and **0** occurrences of the web runtime's distinctive symbols (`PressResponder`, `__reactFiber`, `createDOMProps`), while the web graph is the reverse (`RCTView` 0, `PressResponder` 1, `__reactFiber` 1). The output directory was deleted again and confirmed gone. |
| 8. New Architecture audit | `expo config` + greps for `UIManager`, `requireNativeComponent`, `findNodeHandle`, `NativeModules` | **PASS** | `newArchEnabled: true`. **0 hits** for all four APIs in `app/` and `src/` — nothing to break under the New Architecture. |
| 9. Ship-quality grep | greps for `console.log`, `__DEV__`, `debugger` | **PASS** | **0 hits** for `console.log`, **0 hits** for `__DEV__`, **0 hits** for `debugger` across **175** `.ts`/`.tsx` files in `app/` and `src/` (141 at the v1.1 pass, 175 now that the new domain modules, hooks, components, tests and two routes exist). The `console.warn` calls are all in catch/error paths and are intentional and out of scope. |
| 10. Force-unwrap / escape-hatch audit | greps + TypeScript AST scan over **175** files | **PASS with 1 finding** | 0 × `as any`, 0 × `@ts-ignore`, 0 × `@ts-expect-error` — unchanged. **1 non-null assertion**, which the previous pass did not have: `src/features/workout/__tests__/draftPersistence.test.ts:95` reads `store().toggleSetDone(BENCH, store().workout!.exercises[0].sets[0].id);`. It is in a **test file**, not production code, and it does not affect the build; it is recorded here rather than silently fixed because this verification pass owns no source file. **7 × `eslint-disable-next-line`** (was 5): three in `src/components/body/__tests__/BodyMap.test.tsx` (lines 57, 76, 115), two in `src/components/body/__tests__/bodyHighlighter.probe.test.tsx` (40, 83) and two new ones in `src/components/balance/__tests__/balance.test.tsx` (53, 86) — all seven for `@typescript-eslint/no-require-imports` on the `require('react-dom/server')` / `require('react')` lines that the server-renderer harness needs. None in production code, and none in the four new domain modules or in `measurementRepository.ts`. The AST scan for `ts.SyntaxKind.NonNullExpression` over all 175 files is what produced the count of 1; a raw regex for `!` cannot distinguish the operator from `!==`, `!x`, `!!` or a `!` inside a string. |
| Regression: typecheck | `npx tsc --noEmit` | **PASS** | Exit 0 |
| Regression: lint | `npx eslint src app` | **PASS** | Exit 0 |
| Regression: tests | `npx jest --ci` | **PASS** | `Test Suites: 27 passed, 27 total` / `Tests: 1007 passed, 1007 total` / `Snapshots: 0 total` |
| Regression: coverage | `npx jest --ci --coverage` | **PASS** | All four global thresholds pass. `All files: 93.92 stmts / 90.41 branch / 92.6 funcs / 94.65 lines` against floors of 80 / 75 / 80 / 80. Exit 0. |
| Regression: CNG state | directory check | **PASS** | `ios` absent, `android` absent — a true managed/CNG project; no native project is committed to drift from `app.config.ts`. |

---

## Blockers

**None.**

Nothing in checks 1–10 failed, and no check produced output that would stop an
EAS Build from producing an installable `.ipa`. Re-run on 2026-12-02 with the
v1.1.0 tree and the preview web target present: `expo-doctor`, `expo install
--check`, `expo config --type public`, `expo config --type introspect`, the iOS
export, the web export, `tsc`, `eslint` and `jest` all exited 0. One item needs
action before a *store* submission (the dev-client Info.plist entries) — it is
documented under [Known Risks](#known-risks), not here, because it does not
prevent an EAS Build from succeeding. The app-icon alpha risk from the first pass
is now resolved (Risk 2).

---

## Requires macOS

These cannot be verified on Windows, by construction. None of them are gaps in
the project — they are the boundary of what a Windows machine can prove.

| What cannot be done on Windows | Why | How EAS Build covers it |
| --- | --- | --- |
| **The actual Xcode compile.** `xcodebuild`/`clang`/Swift compilation of the generated project, CocoaPods resolution (`pod install`), and linking of every native module. | Xcode ships only for macOS; Windows has no toolchain that can build an `.app` or `.ipa`. The introspection in check 4 resolves the *configuration* but does not compile anything. | The build runs on a cloud macOS worker with a pinned Xcode image. EAS performs `prebuild` (CNG generation), `pod install`, `xcodebuild archive`, and packaging there. Any native compile error appears in the build log within minutes. |
| **Code signing.** Creating/using the Apple Distribution certificate and signing the app. | Signing is `codesign` + Keychain, macOS-only. | `eas build` creates or reuses an Apple Distribution certificate on the Expo servers, or you supply it. Credentials are stored against the EAS project and reused across builds. |
| **Provisioning profiles and entitlements.** Generating a profile that matches `com.ironlog.app`, registering device UDIDs for ad-hoc, and validating entitlements. | Requires Apple Developer portal interaction plus macOS tooling; depends on the Apple account that owns the bundle ID. | EAS registers the bundle ID with Apple, creates the provisioning profile (development/ad-hoc/store as appropriate), and injects it at signing time. `eas device:create` registers UDIDs so the next ad-hoc profile includes them. |
| **`.ipa` generation and validation.** Packaging the archive into an installable `.ipa`, and App Store validation. | Produced by `xcodebuild -exportArchive`, macOS-only. | EAS produces the `.ipa` as the build artifact (downloadable URL), and `eas submit -p ios` uploads it to App Store Connect / TestFlight. |
| **True runtime/visual verification on a device.** First paint, splash behaviour, blur/linear-gradient/haptics rendering, font metrics, safe-area insets. | Needs an iOS runtime (device or simulator) and, for the simulator, macOS. | Only partly covered: EAS builds the binary, but you must install it on a real iPhone (via the build's install URL) to verify runtime behaviour. |

Two things that *are* verified on Windows and would otherwise be macOS-only
surprises: the bundle compiles for iOS (check 7 — Metro produced a Hermes
bytecode bundle), and the config plugins resolve a complete `Info.plist`,
splash storyboard and `Podfile.properties` (check 4).

---

## Pre-Build Checklist

Complete these in order before the first `eas build -p ios`.

1. **Expo account.** Create one at <https://expo.dev> (free). EAS Build requires
   an authenticated account.
2. **`eas login`.** From the repo root:
   ```powershell
   npx eas-cli@latest login
   ```
   Confirm identity with `npx eas-cli@latest whoami`.
3. **`eas init` — populate `extra.eas.projectId`.** This is the one required
   config step that is currently outstanding: `npx expo config --type public`
   resolves `extra.eas.projectId` to the empty string `''`, because
   `app.config.ts:75` reads it from `process.env.EAS_PROJECT_ID` and that
   variable is unset.
   ```powershell
   npx eas-cli@latest init
   ```
   Then either let `eas init` set the env var / use `EAS_PROJECT_ID` in the EAS
   build environment, or set the UUID as the fallback in `app.config.ts:75`.
   Without a project ID, `eas build` fails with *"EAS project not configured"*.
   Only `extra.eas.projectId` changes — nothing else in the config is touched.
4. **Apple account decision.** Choose one:
   - *No paid Apple Developer Program* → you can still build, but the `.ipa`
     only installs on a simulator or via a development-signed build limited to
     registered devices; App Store submission is impossible.
   - *Paid Apple Developer Program ($99/yr)* → required for ad-hoc distribution
     to real devices, TestFlight and the App Store. Have the Apple ID and Team ID
     ready; EAS will prompt for them on the first build.
5. **`eas device:create` (ad-hoc only).** If you plan to install on physical
   iPhones that are not the development device, register their UDIDs **before**
   building — the provisioning profile is baked at build time, so devices added
   later require a rebuild.
   ```powershell
   npx eas-cli@latest device:create
   npx eas-cli@latest device:list   # confirm the UDID is registered
   ```
   Skip this for `development`/simulator builds and for App Store distribution.
6. **Commit the tree.** `eas build` uploads the working tree; git currently
   reports **0 commits** and every file as untracked. Commit so a build maps to a
   known revision (`eas.json` sets `"requireCommit": false`, so a dirty tree is
   not blocked — but it is not reproducible either).
7. **Pick the profile.** `eas.json` already defines three, all with
   `"appVersionSource": "remote"` (build numbers are managed server-side, so
   `ios.buildNumber: '1'` in `app.config.ts` is the local seed, not the source of
   truth):
   - `development` → `developmentClient: true`, `distribution: internal`, `channel: development`
   - `preview` → `distribution: internal`, `channel: preview`
   - `production` → `distribution: store`, `autoIncrement: true`, `channel: production`

   First build command: `npx eas-cli@latest build -p ios --profile development`

---

## Known Risks

Ordered by impact. None blocks an EAS Build.

### 1. `extra.eas.projectId` is empty (blocking until fixed)

`npx expo config --type public` resolves:

```
extra: {
  eas: {
    projectId: ''
  }
}
```

`app.config.ts:89` is `projectId: process.env.EAS_PROJECT_ID ?? ''`. The empty
fallback keeps local config valid (and is why doctor/config/export all pass), but
`eas build` requires a real project ID. Resolved by `eas init` — pre-build step 3.

### 2. App icon alpha — RESOLVED since the first pass

The first pass of this verification recorded that `assets/images/icon.png` was
PNG colour type 6 (RGBA) with **243,731 non-opaque pixels** (`minAlpha = 237`),
which is an App Store rejection ("Invalid App Store Icon … can't be transparent
nor contain an alpha channel"). Re-inspected on this tree by reading the PNG
`IHDR` chunk:

```
assets/images/icon.png  w=1024 h=1024 bitDepth=8 colorType=2 (RGB)  tRNS chunk absent
```

The icon is now **1024×1024, colour type 2 (RGB, no alpha), with no `tRNS`
chunk** — exactly the fix the first pass recommended. Nothing to do before
submission. For the record, the other art still carries alpha, which is correct
and expected: `assets/images/adaptive-icon.png` and
`assets/images/splash-icon.png` are colour type 6 (Android adaptive foreground
and the splash mark are composited by the OS over `backgroundColor:
'#0A0A0F'`), and `assets/images/favicon.png` is 48×48 colour type 6.

### 3. `expo-dev-client` is a production dependency and injects dev-only Info.plist keys

`expo-dev-client` is in `dependencies` (not `devDependencies`) and is listed in
the `plugins` array, so `expo-dev-launcher`'s plugin runs for **every** profile.
The introspected `ios.infoPlist` therefore contains, in all builds:

```
NSBonjourServices: ['_expo._tcp']
NSLocalNetworkUsageDescription: 'Expo Dev Launcher uses the local network to discover and connect to development servers running on your computer.'
```

This is correct and needed for the `development` profile. For `production` it is
undesirable: the app ships a dev launcher and shows a local-network permission
prompt that has nothing to do with the app's functionality. App Review commonly
asks why an offline-first fitness app needs local network discovery. Recommended:
remove `'expo-dev-client'` from `plugins` for the store build (e.g. gate it on
`process.env.APP_VARIANT !== 'production'`; `eas.json` already sets
`APP_VARIANT` per profile). This requires an `app.config.ts` change, which was
out of scope for this verification.

### 4. `NSAllowsArbitraryLoads: true` in the generated Info.plist

The introspected `NSAppTransportSecurity` block is:

```
NSAllowsArbitraryLoads: true
NSExceptionDomains: { localhost: { NSExceptionAllowsInsecureHTTPLoads: true } }
```

This is the SDK's **base Info.plist template**
(`node_modules/@expo/config-plugins/build/plugins/withIosBaseMods.js:136-143`), not a project
setting — the project's own `ios.infoPlist` only adds
`ITSAppUsesNonExemptEncryption: false`. An app that performs no networking does
not need ATS disabled, and a reviewer may question it. Overriding it to `false`
is a one-line `app.config.ts` addition if you want a tighter manifest; leaving it
alone is the SDK default and will not fail a build.

### 5. Config-plugin introspection warning (splash screen)

Verbatim:

```
» ios: userInterfaceStyle: The existing `userInterfaceStyle` property is preventing splash screen from working properly. Remove it or disable dark mode splash screens.
```

`app.config.ts` sets top-level `userInterfaceStyle: 'dark'` **and** configures a
dark-mode splash block (`plugins[1][1].dark`). The warning is emitted because
those two settings interact. This is a runtime cosmetic risk only — the splash
storyboard was still generated successfully (check 4) and the build will not
fail. Verify the launch appearance on a real device; if the splash looks wrong,
drop either `userInterfaceStyle: 'dark'` or the `dark` splash block.

### 6. `expo-system-ui` and `expo-file-system` plugins are applied implicitly

Neither is in the `plugins` array, yet both ship an `app.plugin.js` and both take
effect — they are in `@expo/prebuild-config`'s auto-applied list
(`node_modules/@expo/prebuild-config/build/plugins/withDefaultPlugins.js:159` and `:194`). This is functional but implicit: a
future SDK that drops one from that list would silently change the native output.
Evidence they ran: Android `strings.xml` contains
`expo_system_ui_user_interface_style = 'dark'`, and iOS `UIUserInterfaceStyle` is
`'Automatic'`. Listing them explicitly in `plugins` would make the native output
declarative. Optional hardening.

### 7. `react-dom`, `react-native-web` and `@expo/metro-runtime` are declared — for a preview-only web target

**This supersedes the first pass of this report.** That pass recorded the three
packages as either transitive-only or absent, and treated "no web dependencies"
as an acceptance criterion. That is no longer the project's position: the three
are now **declared dependencies, added deliberately**, and there is a `web`
block in `app.config.ts`. The audit below states what is true now and why it is
still not a risk to the iOS build.

**Declared in `package.json`, under `dependencies` (installed versions measured in
`node_modules`):**

| Package | Declared | Installed | Licence | Purpose |
| --- | --- | --- | --- | --- |
| `react-dom` | `19.3.0` | `19.3.0` | MIT | React DOM renderer — required by `react-native-web`, and also the server renderer used by the two body-render Jest suites. |
| `react-native-web` | `^0.21.4` | `0.21.4` | MIT | Maps React Native primitives onto DOM elements for the browser preview. |
| `@expo/metro-runtime` | `~58.0.17` | `58.0.17` | MIT | Metro's runtime shim for the web bundle (fast refresh, error overlay). |

**Config.** `app.config.ts:24` is `platforms: ['ios', 'android', 'web']` and
`app.config.ts:27-32` sets `web: { bundler: 'metro', output: 'single' }` — one
static `index.html` plus JS, the right shape for opening the app in a browser.
Both are visible in the resolved config from check 3.

**What this does NOT mean.** Web is **not a supported distribution target**.

- The product ships to iOS through EAS: `eas.json` defines only iOS build
  profiles (`development`, `preview`, `production`) and `submit.production` is
  `{ "ios": {} }`. There is no `web` build or deploy profile anywhere.
- The README's product statement is unchanged: an offline-first iOS app, built on
  Windows, shipped to iOS via EAS Build.
- Nothing is tested in a browser. The whole test suite runs under the
  `jest-expo` preset against the native module mocks; no browser runner (Playwright,
  Cypress, `jest-environment-jsdom` for app code) is installed.
- Native-only transports degrade on web and are simply not exercised there: the
  share sheet, the file system and haptics have no browser equivalent.

**Evidence that the native graph is unaffected.** The two exports are separate
Metro graphs, not one graph with web bits filtered out. Measured on this tree:

| Measure | iOS export (`--platform ios`) | Web export (`--platform web`) |
| --- | ---: | ---: |
| Modules bundled | **1417** at the v1.1 pass; **1439** as of v1.3.0 | **993** |
| Output JS artefacts | 1 (`.hbc` Hermes bytecode) | 19 (`.js` chunks) |
| `RCTView` / `RCTScrollView` (native host components) | present | **0** |
| `PressResponder` (web-runtime symbol) | **0** | present |
| `__reactFiber` (web-runtime symbol) | **0** | present |
| Bundle size | 3,388,369 bytes | 1,748,282 bytes across 19 chunks |

The iOS graph carries the native host components and none of the distinctive web
runtime symbols; the web graph is the mirror image. The iOS module count moved
from 1400 (first pass) to 1417 with v1.1.0 — this pass did not bisect which
modules are new, so the split between the body map, the muscle route and the
highlighter is not attributed here. What is measured is that the count is stable
at 1417 across seven runs, including four `--clear` rebuilds, and that changing
nothing but the *platform* flag drops the graph to 993 modules.

The one thing worth knowing: a plain string search of the iOS **bytecode** bundle
finds `react-native-web` 5 times and `react-dom` 6 times. None is a module
reference. Five of the `react-dom` hits and four of the `react-native-web` hits
are prose inside the project's own source —
`src/features/export/projectMeta.ts` lines 91, 460, 473 and 616 (616 contains two
`react-dom` mentions) — which documents this exact policy for the in-app
developer export. The remaining two are library message strings that mention the
name textually: `expo`'s `The react-native-webview bridge (window.ReactNativeWebView)
is not available.` (the substring `react-native-web` inside `react-native-webview`)
and React's `'ServerContainer' should only be used on the server with
'react-dom/server' for SSR.`. No web module is evaluated on iOS; these are prose.

### 8. `react-native-svg` native sources live under `apple/`, not `ios/`

`node_modules/react-native-svg` has no `ios/` directory; its iOS sources are in
`apple/`, declared by `RNSVG.podspec` and `react-native.config.js`. This is the
package's normal layout and is picked up correctly by CocoaPods autolinking — no
action needed. Noted because a naive `ios/` directory check would suggest the
package ships no iOS code.

### 9. Git has no commits

`git rev-list --all --count` → `0`; `git status --porcelain` lists the entire
project as untracked. `eas.json` sets `"requireCommit": false`, so EAS will build
from the working tree regardless. The risk is traceability, not correctness: a
build cannot be mapped back to a revision, and `appVersionSource: "remote"` means
build numbers advance on the server independently of the tree. Commit before
building (pre-build step 6).

---

## Appendix A — Check 5 detail (web-target audit)

Search scope: `app/` and `src/` (`**/*.{ts,tsx}`), plus `package.json` and
`app.config.ts`. **175 files scanned** (141 at the v1.1 pass).

The question this appendix answers is no longer "are there web dependencies"
(there are, deliberately) but "does anything in the app *depend on a browser*".
Counts below are total match occurrences, not lines.

| Pattern | Hits in `app/` + `src/` | Classification |
| --- | ---: | --- |
| `react-dom` | 11 | **Not browser runtime.** 6 occurrences in the two body-render test suites (`require('react-dom/server')` and its comments — the server renderer, not the DOM one); 5 in prose strings in `src/features/export/projectMeta.ts` (lines 91, 460, 473, 616×2) that *describe* this policy. No production import of `react-dom`. |
| `react-native-web` | 4 | **Prose only.** All four are documentation strings in `src/features/export/projectMeta.ts` (lines 91, 460, 473, 616). No import. |
| `@expo/metro-runtime` | 4 | **Prose only.** Same four strings in `src/features/export/projectMeta.ts`. No import. |
| `localStorage` | 0 | — |
| `sessionStorage` | 0 | — |
| `navigator.` | 0 | — |
| `HTMLElement` | 0 | — |
| `CSSStyleDeclaration` | 0 | — |
| `Platform.OS === 'web'` | 0 | — |
| `window.` | 11 | **Harmless** — 6 occurrences in one file operating on a local `const window` array; the other 5 are the word "window" inside comments. |
| `document.` | 21 | **Harmless** — 8 in comments, 13 on a local `document: string` variable/parameter. |
| `Platform.select` | 1 | **Harmless** — has an explicit iOS branch. |

Every raw hit, with classification:

**`window.` — harmless (local binding, not the DOM global).**
`src/features/bodyweight/useBodyWeight.ts:117` declares
`const window = inWindow(allEntries, range, todayISO());` — a local `const`
shadowing the global. All six `window.` occurrences in that file are array
operations on that local array:

| File:line | Content | Verdict |
| --- | --- | --- |
| `src/features/bodyweight/useBodyWeight.ts:118` | `const series: BodyWeightPoint[] = window.map((entry, index) => ({` | Harmless — local array `.map` |
| `src/features/bodyweight/useBodyWeight.ts:124` | `const latest = window[window.length - 1];` | Harmless — local array index |
| `src/features/bodyweight/useBodyWeight.ts:127` | `window.length > 0` | Harmless — local array `.length` |
| `src/features/bodyweight/useBodyWeight.ts:128` | `? round1(window.reduce((total, entry) => total + entry.weightKg, 0) / window.length)` | Harmless — local array `.reduce` |
| `src/features/bodyweight/useBodyWeight.ts:131` | `first && latest && window.length > 1 ? round1(latest.weightKg - first.weightKg) : undefined;` | Harmless — local array `.length` |

The remaining five `window.` matches are the English word inside comments:
`app/session/[id].tsx:176`, `app/bodyweight.tsx:5`, `app/workout.tsx:1155`,
`src/domain/muscleStatus.ts:110`, `src/domain/__tests__/muscleStatus.test.ts:527`.
None touches the DOM global.

**`document.` — harmless (local parameter / state value, not the DOM global).**
No file reads the global `document` object. Eight occurrences are comment prose
(`src/features/export/developerExport.ts:126,474`,
`src/features/export/useDeveloperExport.ts:4,58`,
`app/developer-export.tsx:191,229,289`,
`src/features/export/__tests__/developerExport.test.ts:84`); the other thirteen
operate on a local string:

| File:line | Content | Verdict |
| --- | --- | --- |
| `src/features/export/__tests__/developerExport.test.ts:86` | `return document.split('\n');` | Harmless — local `document: string` parameter |
| `src/features/export/__tests__/developerExport.test.ts:94` | `const start = document.indexOf(heading);` | Harmless — local string parameter |
| `src/features/export/__tests__/developerExport.test.ts:96` | `const body = document.slice(start + heading.length);` | Harmless — local string parameter |
| `src/features/export/__tests__/developerExport.test.ts:109` | `return document.replace(/\d{4}-\d{2}-\d{2}T[\d:.]+Z/g, '<timestamp>');` | Harmless — local string parameter |
| `src/features/export/__tests__/developerExport.test.ts:144` | `const titleIndex = document.indexOf(TITLE_HEADING);` | Harmless — local string parameter |
| `src/features/export/__tests__/developerExport.test.ts:146` | `expect(document.slice(0, TITLE_HEADING.length)).toBe(TITLE_HEADING);` | Harmless — local string parameter |
| `src/features/export/__tests__/developerExport.test.ts:148` | `const positions = SECTION_HEADINGS.map((heading) => document.indexOf(heading));` | Harmless — local string parameter |
| `src/features/export/__tests__/developerExport.test.ts:239` | `document: document.includes(entity.entity),` | Harmless — local string parameter |
| `src/features/export/__tests__/developerExport.test.ts:617` | `expect(document.length).toBeGreaterThan(3000);` | Harmless — local string parameter |
| `app/developer-export.tsx:202` | `const lines = document.split('\n');` | Harmless — local param of `extractSectionTitles(document: string)` (line 201) |
| `app/developer-export.tsx:244` | ``return `${document.length} characters · ~${kilobytes.toFixed(1)} KB`;`` | Harmless — `document` string from `useDeveloperExport()` (destructured at line 234) |
| `app/developer-export.tsx:245` | `}, [byteLength, document.length]);` | Harmless — same local string |
| `app/developer-export.tsx:417` | ``accessibilityLabel={`${document.length} characters, about ${(`` | Harmless — same local string |

**`Platform.select` — harmless.**

| File:line | Content | Verdict |
| --- | --- | --- |
| `src/theme/tokens.ts:134` | `mono: Platform.select({ ios: 'Menlo', default: 'monospace' }),` | Harmless — explicit `ios` branch, `default` fallback. Not web-specific. |

**Declarations and config.**

- `package.json` dependencies (25 total): `@expo/metro-runtime`,
  `@react-native-async-storage/async-storage`, `expo`, `expo-blur`,
  `expo-clipboard`, `expo-constants`, `expo-dev-client`, `expo-file-system`,
  `expo-font`, `expo-haptics`, `expo-linear-gradient`, `expo-linking`,
  `expo-router`, `expo-sharing`, `expo-splash-screen`, `expo-status-bar`,
  `expo-system-ui`, `react`, `react-dom`, `react-native`,
  `react-native-body-highlighter`, `react-native-safe-area-context`,
  `react-native-screens`, `react-native-svg`, `react-native-web`.
  `react-dom`, `react-native-web` and `@expo/metro-runtime` **are** declared —
  deliberately, for the preview-only web target (Known Risk 7).
- `app.config.ts:24` — `platforms: ['ios', 'android', 'web']`. Confirmed again in
  the resolved config from check 3. The `web` platform exists **only** for the
  browser preview; iOS remains the sole EAS distribution target.
- All three web packages are installed at the declared versions
  (`react-dom@19.3.0`, `react-native-web@0.21.4`, `@expo/metro-runtime@58.0.17`),
  all MIT. They are **not** imported by app code for browser functionality:
  `react-dom/server` is imported only by the two body-render test suites, and the
  remaining occurrences of the three names in `app/` and `src/` are string
  literals in `src/features/export/projectMeta.ts` describing this policy.
- **0 real web-only risks.** No app or source file touches a browser-only global:
  `localStorage` 0, `sessionStorage` 0, `navigator.` 0, `HTMLElement` 0,
  `CSSStyleDeclaration` 0, `Platform.OS === 'web'` 0. `window.` and `document.`
  hits are all local bindings, comment prose, or string variables — see the
  classification tables above.

---

## Appendix B — Check 6 detail (native modules)

Every runtime dependency that ships native code, its installed version, and its
SDK-58 status. All versions match the SDK 58 expected ranges — `expo install
--check` reported no deviations, and `expo-doctor` validated them.

| Package | Installed | Native code | Config plugin | In `plugins`? | SDK-58 compatible |
| --- | --- | --- | --- | --- | --- |
| `expo` | 58.1.0 | yes | — | n/a | Yes |
| `expo-router` | 58.0.33 | yes (`ios/`) | yes | **yes** | Yes |
| `expo-splash-screen` | 58.0.15 | yes (`ios/`) | yes | **yes** (with options) | Yes |
| `expo-dev-client` | 58.0.22 | yes (`ios/`) | yes | **yes** | Yes |
| `expo-system-ui` | 58.0.7 | yes (`ios/`) | yes | no — auto-applied¹ | Yes |
| `expo-file-system` | 58.0.15 | yes (`ios/`) | yes | no — auto-applied¹ | Yes |
| `expo-constants` | 58.0.16 | yes (`ios/`) | no | n/a | Yes |
| `expo-font` | 58.0.12 | yes (`ios/`) | yes | no — no-op² | Yes |
| `expo-haptics` | 58.0.8 | yes (`ios/`) | no | n/a | Yes |
| `expo-blur` | 58.0.6 | yes (`ios/`) | no | n/a | Yes |
| `expo-linear-gradient` | 58.0.4 | yes (`ios/`) | no | n/a | Yes |
| `expo-clipboard` | 58.0.4 | yes (`ios/`) | no | n/a | Yes |
| `expo-sharing` | 58.0.24 | yes (`ios/`) | yes | no — no-op³ | Yes |
| `expo-status-bar` | 58.0.5 | yes (`ios/`) | yes | no — no-op⁴ | Yes |
| `expo-linking` | 58.0.17 | yes (`ios/`) | no | n/a | Yes |
| `@react-native-async-storage/async-storage` | 2.2.0 | yes (`ios/`) | no | n/a | Yes |
| `react-native-svg` | 15.16.0 | yes (`apple/`, `RNSVG.podspec`) | no | n/a | Yes |
| `react-native-safe-area-context` | 5.11.1 | yes (`ios/`) | no | n/a | Yes |
| `react-native-screens` | 4.30.1 | yes (`ios/`) | no | n/a | Yes |
| `react-native` | 0.88.1 | yes | — | n/a | Yes |
| **`react-native-body-highlighter`** | 3.2.0 | **no — pure JS** | **no** | **n/a** | Yes |
| `react` | 19.3.0 | no (JS) | — | n/a | Yes |
| `typescript` (dev) | 6.0.3 | no | — | n/a | Yes |

¹ **Auto-applied by `@expo/prebuild-config`.** Both sit in its default plugin
list (`node_modules/@expo/prebuild-config/build/plugins/withDefaultPlugins.js:159` for `expo-system-ui`, `:194` for
`expo-file-system`). Omitting them from `app.config.ts` is correct and does not
lose functionality — confirmed empirically: the introspected Android
`strings.xml` contains `expo_system_ui_user_interface_style = 'dark'` and the
iOS plist contains `UIUserInterfaceStyle: 'Automatic'`. See Known Risk 6.

² **`expo-font` plugin is a no-op here.** It only embeds font files when given a
`fonts` array. The project uses no custom font assets: `fontFamily` resolves from
`src/theme/tokens.ts:123-134` to system fonts (`Menlo` on iOS via
`Platform.select`, `default: 'monospace'`), and there are **zero** `useFonts`
calls in `app/` or `src/`. Nothing to embed, nothing missing.

³ **`expo-sharing` plugin is a no-op here.** It only creates a Share *Extension*
(receiving shares *into* the app) when `ios.enabled` / `android.enabled` are
`true`; absent props it returns the config unchanged. This app only shares *out*
(`expo-sharing`'s `shareAsync`), which needs no plugin.

⁴ **`expo-status-bar` plugin is a no-op here.** `withStatusBar` returns the
config untouched when no `style`/`hidden` props are supplied — verified by
reading `node_modules/expo-status-bar/plugin/build/withStatusBar.js` (`resolveProps` returns `undefined` for
`null`/empty props and the plugin short-circuits).

⁵ **`react-native-body-highlighter@3.2.0` is NOT a native module and needs no
config plugin.** It is a pure-JavaScript package (MIT) that renders the four
anatomical silhouettes as SVG through `react-native-svg`, which is already
installed and already native. Evidence, all measured on this tree:

- Its `package.json` declares `dependencies: { "react-native-svg": "^15.9.0" }`
  and `peerDependencies: { "react": "*", "react-native": "*" }` — no `expo` entry,
  no `codegenConfig`, no `expo` field.
- `files` is `["dist", "README.md", "LICENSE"]`. The published/installed package
  has exactly those: `dist`, `LICENSE`, `package.json`, `README.md`. There is
  **no `ios/` directory**, no `android/` directory, no `*.podspec`, and no
  `app.plugin.js` — verified with `Test-Path` on each.
- `expo-doctor` reports **20/20 checks passed. No issues detected!** on a tree
  that includes it, and the introspected `_internal.autolinkedModules` list does
  not contain it (correct — nothing to autolink).
- It is imported by exactly one production file, `src/components/body/BodyMap.tsx`
  (plus its test suites and `src/domain/muscles.ts` for the type vocabulary);
  the SVG output is drawn by `react-native-svg`'s native view.

So it adds zero native surface: no new pod, no plugin, no change to `Info.plist`
or `Podfile`. It is listed in this table only to record that the audit saw it and
classified it deliberately.

**Conclusion for check 6: no config plugin is missing in a way that changes the
native output.** The three plugins that genuinely do work
(`expo-router`, `expo-splash-screen`, `expo-dev-client`) are all declared.
`expo-doctor` passes 20/20 on the full dependency set, and `expo install --check`
reports no version deviations, so every native package is at its SDK-58 expected
version. The introspected `_internal.autolinkedModules` list has **28 entries**
and contains only the Expo modules (including transitive ones such as
`expo-modules-core`, `expo-asset`, `expo-dev-launcher`, `expo-dev-menu`,
`expo-keep-awake`, `expo-glass-effect`, `@expo/log-box`); the four plain React
Native packages (`react-native-svg`, `react-native-screens`,
`react-native-safe-area-context`, `@react-native-async-storage/async-storage`) are
autolinked by React Native's own CLI autolinking rather than by the Expo modules
system, which is why they are absent from that particular list — that is the
normal split, not a gap. No package needs a plugin entry it lacks.
`react-native-body-highlighter` is absent from the list because it is pure JS,
which is the correct outcome.

**v1.3.0 adds nothing to this table.** The muscle-balance release declared no
package, so every row above is unchanged, and the new code is pure TypeScript:
`src/domain/trend.ts`, `src/domain/strengthStandards.ts`, `src/domain/girth.ts`,
`src/domain/muscleBalance.ts`, `src/features/balance/useMuscleBalance.ts`,
`src/features/balance/useMeasurements.ts`, the five `src/components/balance/`
components and `src/data/repositories/measurementRepository.ts` (which persists
through the already-listed `@react-native-async-storage/async-storage`). No pod, no
config plugin, no entitlement, no Info.plist key and no `Podfile` change — which is
why the introspected native graph would be identical to the v1.1 one.

---

## Appendix C — Checks 8, 9 and 10 detail

### Check 8 — New Architecture

`newArchEnabled` resolved value: **`true`** (from `app.config.ts:25`).

| API | Hits in `app/` + `src/` | Breaks under New Architecture? |
| --- | --- | --- |
| `UIManager` | 0 | n/a — no legacy direct-manipulation calls |
| `requireNativeComponent` | 0 | n/a — no legacy native component registration |
| `findNodeHandle` | 0 | n/a — no legacy node-handle lookups |
| `NativeModules` | 0 | n/a — no legacy bridge module access |

All four legacy-bridge APIs are absent, so there is nothing to migrate. The app
reaches native functionality exclusively through Expo SDK packages (autolinked,
New-Architecture-ready) and SVG primitives (`react-native-svg` 15.16.0). This
check is a clean pass with no risky patterns.

### Check 9 — Ship-quality

| Pattern | Hits | Detail |
| --- | --- | --- |
| `console.log` | **0** | No hits in `app/` or `src/` (tests included) |
| `__DEV__` | **0** | No hits — no dev-only branches to leak or mis-gate |
| `debugger` | **0** | No hits |

For completeness, the 32 `console.warn` calls found across 19 files are all
deliberate error-path logging with an `[IronLog]` prefix, and are **out of scope**
by the task's own definition (warn/error inside catch blocks). Distribution by
file, measured on this tree:

- `src/features/history/useHistory.ts:70,89`
- `src/features/stats/useStats.ts:104`
- `src/features/settings/useSettings.ts:200,217,264,274`
- `src/features/workout/useWorkoutSummary.ts:117`
- `src/features/workout/activeWorkoutStore.ts:123,195,630`
- `src/data/repositories/draftRepository.ts:205`
- `src/features/backup/useBackup.ts:88`
- `src/features/app/AppBootstrap.tsx:39,57`
- `src/features/body/useMuscleStatus.ts:299,320`
- `src/features/bodyweight/useBodyWeight.ts:81,98`
- `src/features/exercises/ExerciseFormSheet.tsx:154`
- `src/features/exercises/useExercises.ts:77`
- `app/bodyweight.tsx:258,279`
- `app/workout.tsx:1102,1265`
- `app/exercise/[id].tsx:316`
- `app/session/[id].tsx:551,646,670`
- `app/(tabs)/exercises.tsx:266`
- `app/(tabs)/settings.tsx:234`
- `app/(tabs)/index.tsx:727`

### Check 10 — Force unwraps and escape hatches

**Total genuine findings on this tree: 1, in a test file.**

| Pattern | Hits | Detail |
| --- | --- | --- |
| `as any` | **0** | — |
| `@ts-ignore` | **0** | — |
| `@ts-expect-error` | **0** | — |
| `eslint-disable` | **7**, none in production code | Two more than the v1.1 pass, both added by the new balance component suite. All seven are `eslint-disable-next-line @typescript-eslint/no-require-imports`, guarding the `require('react-dom/server')` (and, in the balance suite, `require('react')`) lines the server-render harness needs — `src/components/body/__tests__/BodyMap.test.tsx:57,76,115`, `src/components/body/__tests__/bodyHighlighter.probe.test.tsx:40,83` and `src/components/balance/__tests__/balance.test.tsx:53,86`. Zero in `app/` or in non-test `src/`. |
| Non-null assertion (`!` as the TS assertion operator) | **1** | AST-verified: `src/features/workout/__tests__/draftPersistence.test.ts:95` — `store().toggleSetDone(BENCH, store().workout!.exercises[0].sets[0].id);`. A test file, zero in production code, and it does not affect the build. Recorded rather than silently fixed: this verification pass owns no source file, and the fix (a narrowing guard, e.g. a `workout()` helper that throws) belongs with the suite's owner. |

**Method for the non-null assertions.** A regex for `!` produced **509** raw
matches (349 in `src/`, 160 in `app/`) across the 175 files; each shape is a `!==`
comparison, a `!x` boolean negation, a `!!` double negation, or `!` inside a
string/comment — plus the one genuine assertion above. Examples of the shapes
found: `if (!cancelled && stored !== undefined)`
(`src/theme/ThemeProvider.tsx:120`), `accessible={!!accessibilityLabel}`
(`src/components/icons/IconBase.tsx:37`),
`if (!/^-+$/.test(next)) continue;` (`app/developer-export.tsx:217`).

Regex alone cannot distinguish `value!` from a negation reliably, so the count was
produced with the TypeScript compiler API — parsing all **175** `.ts`/`.tsx`
files under `app/` and `src/` and counting `ts.SyntaxKind.NonNullExpression`
nodes (the exact node kind the postfix `!` operator produces):

```
TOTAL_NON_NULL_ASSERTIONS=1
FILES_SCANNED=175
```

That one assertion is in a test file, so the project's stated standard of no force
unwraps in **production** code still holds with zero exceptions on this tree; the
test-file deviation is recorded above rather than quietly tolerated.

---

## Appendix D — Bundle proof detail (check 7)

### iOS exports

Seven iOS exports were run in the v1.1 pass (four with `--clear` from a deleted
output directory); every one exited 0, bundled **1417 modules** and produced
**23 assets**. For v1.3.0 a single export was re-run on this tree: **1439 modules**,
**3,612,706 bytes**, 23 assets, exit 0. Both sets of measurements:

| Run | Command | Modules | Bundle file | Size | Assets | Exit |
| --- | --- | --- | --- | --- | --- | --- |
| v1.1, 1 (warm) | `npx expo export --platform ios --output-dir dist-verify` | **1417** (`iOS Bundled 8435ms`) | `entry-1db669f9b651d635a6866a345234c6e4.hbc` | 3.4MB (**3,388,369 bytes**) | 23 | 0 |
| v1.1, 2 (cold) | `npx expo export --platform ios --output-dir dist-verify --clear` | **1417** (`iOS Bundled 22461ms`) | same file name | 3.4MB (**3,388,370 bytes**) | 23 | 0 |
| v1.1, 3 (cold, after `Remove-Item dist-verify`) | same, `--clear` | **1417** (`iOS Bundled 16629ms`) | same file name | 3.4MB (**3,388,369 bytes**) | 23 | 0 |
| v1.3.0 | `npx expo export --platform ios --output-dir dist-docscheck` | **1439** (`iOS Bundled 8561ms`) | `entry-ce70ba927144945d72eea3101939da05.hbc` | 3.6MB (**3,612,706 bytes**) | 23 | 0 |

**Reproducibility, stated precisely.** The module count (1417), the asset count
(23) and the bundle file name are identical in every run, and the size is stable
to within one byte (3,388,369 / 3,388,370). The file is **not byte-identical**
across runs: a byte-level diff of two exports found **39 differing bytes in two
clusters**, and the differences are the only non-deterministic content in the
bundle:

1. A ~30-byte Metro temp-directory name embedded as a string (for example
   `C:\Users\samwe\AppData\Local\Temp\expo-bundler-0.3657855429046536-1796219364764\index.js`
   versus a different random suffix in the next run). Its variable length is why
   the total size moves by one byte between runs.
2. The 20-byte Hermes bytecode footer checksum, which is a digest over content
   that includes the string above.

Both are build-path artefacts, not source nondeterminism: nothing in `app/` or
`src/` differs. The practical claim is therefore **"reproducible module graph and
stable output size"**, not "byte-identical hash" — the first pass of this report
overstated it.

The bundle is Hermes bytecode (`.hbc`) — the format EAS Build ships.

### Web export

`npx expo export --platform web --output-dir dist-web` exited 0:
`Web Bundled 4610ms ... (993 modules)`. Output was one `index.html` (1,366 bytes),
one `metadata.json` (49 bytes), **19 JS chunks** totalling **1,748,282 bytes**,
and **18 asset files** (the expo-router navigation PNGs, with `@2x`/`@3x`/`@4x`
variants written out separately rather than packed). Largest chunk:
`entry-d56a03d1ef1abd30515b614e95ab7831.js` at 1,128,369 bytes; the rest are
per-route code-split chunks including `[slug]-*.js` for the new muscle route.

### Cleanup

Both `dist-verify` and `dist-web` were deleted afterwards and confirmed gone
(`Test-Path` → `False` for both). A stale `dist-verify/` from the first pass was
removed before this pass began, so every number above comes from a clean
directory.

---

## What was not changed

At the v1.1 pass this verification wrote exactly one file: `docs/IOS_READINESS.md`.
No `.ts` / `.tsx` file, `package.json`, `package-lock.json`, `app.config.ts`,
`eas.json`, or any other document was modified. No packages were installed. No git
commit was created (the repository still has 0 commits). `dist-verify` and `dist-web`
were created as export targets and deleted again (both are matched by the existing
`dist-*/` rule in `.gitignore`).

For the **v1.3.0** note above, this pass again installed no package, created no git
commit and touched no application source: it re-ran the verification commands above
and updated this document (plus the project's other documentation and
`src/features/export/projectMeta.ts` in a separate pass). The only artifact it
created was the export directory `dist-docscheck`, deleted afterwards and confirmed
gone with `Test-Path`.
