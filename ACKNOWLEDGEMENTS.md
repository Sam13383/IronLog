# Acknowledgements

IronLog is built on the work of other people. This file records every third-party
package the app depends on, its licence, and the attribution that licence
requires.

Every licence below was read from the installed package itself
(`node_modules/<package>/package.json` → `license`, and the `LICENSE` file where
one is shipped), not from a registry page or from memory. Nothing here is
copied from a summary: the copyright line for the body-map library is quoted
verbatim from its own `LICENSE`.

---

## 1. `react-native-body-highlighter` — the anatomical figure

This is the one dependency whose licence carries a real attribution obligation,
and the one whose assets are visible product surface.

| | |
| --- | --- |
| Package | `react-native-body-highlighter` |
| Version | `3.2.0` (declared `"3.2.0"` in `package.json`) |
| Licence | MIT |
| Author field | `HichamELBSI` |
| Copyright holder | ELABBASSI Hicham |
| Licence file | `node_modules/react-native-body-highlighter/LICENSE` |

**Verbatim copyright line from that `LICENSE` file:**

```
Copyright (c) 2022 ELABBASSI Hicham
```

**What it provides.** Two things, both used directly:

1. **The anatomical body SVG assets.** Four shipped silhouettes — male front,
   male back, female front, female back — as pure data modules
   (`dist/assets/bodyFront.js`, `bodyBack.js`, `bodyFemaleFront.js`,
   `bodyFemaleBack.js`). These declare the 23 body slugs the app's whole muscle
   taxonomy is built on (16 skeletal muscles plus 7 decorative landmarks; see
   `src/domain/muscles.ts`).
2. **The `Body` component** (`dist/index.js`), the default export that paints
   those assets. It is wrapped exactly once, by `src/components/body/BodyMap.tsx`,
   which is the only module in this repository that imports the package. The
   wrapper is what handles the library's contract — per-muscle fill colours,
   hidden decorative parts, the 200x400 point box and its `scale` argument, and
   filtering press payloads down to the app's 16 scored slugs.

The MIT text itself is the standard permissive grant (use, copy, modify, merge,
publish, distribute, sublicense, sell; retain the copyright notice; no
warranty). The full text is reproduced by the package at
`node_modules/react-native-body-highlighter/LICENSE` and travels with any
installed copy.

---

## 2. React Native / Expo — MIT

The runtime, the SDK and every `expo-*` module are MIT licensed.

| | |
| --- | --- |
| Packages | `expo`, `expo-blur`, `expo-clipboard`, `expo-constants`, `expo-dev-client`, `expo-file-system`, `expo-font`, `expo-haptics`, `expo-linear-gradient`, `expo-linking`, `expo-router`, `expo-sharing`, `expo-splash-screen`, `expo-status-bar`, `expo-system-ui`, `@expo/metro-runtime` |
| Licence | MIT |
| Copyright holder | 650 Industries, Inc. (aka Expo) — see each package's `LICENSE` |

| | |
| --- | --- |
| Packages | `react`, `react-dom`, `react-native` |
| Licence | MIT |
| Copyright holder | Meta Platforms, Inc. and affiliates |

`react-native-screens` (Software Mansion), `react-native-safe-area-context`
(Janic Duplessis / Software Mansion) and
`@react-native-async-storage/async-storage` (AsyncStorage contributors) are MIT
as well.

**Note on this repository's own `LICENSE` file.** The root `LICENSE` is the MIT
template text carried over from the Expo starter project, and its copyright line
reads `Copyright (c) 2015-present 650 Industries, Inc. (aka Expo)`. It is
therefore Expo's copyright notice, not a statement of authorship for IronLog
itself. Replacing that line is a release-hygiene task for the project owner;
this document does not claim any copyright over the application code beyond what
`LICENSE` already says.

---

## 3. `react-native-svg` — MIT

| | |
| --- | --- |
| Package | `react-native-svg` |
| Version | `15.16.0` |
| Licence | MIT |
| Copyright holder | Software Mansion / react-native-svg contributors |

Every piece of vector drawing in the app goes through it: the `BarChart` and
`LineChart` primitives in `src/components/charts/`, the 44 hand-authored icons in
`src/components/icons/`, `ProgressRing`, and — transitively — the body-map
figure, because `react-native-body-highlighter` renders through
`react-native-svg` (`^15.9.0` in its own `dependencies`).

---

## 4. Every direct dependency, with its licence

Read from each installed `package.json`. A package whose licence were anything
other than MIT, Apache-2.0, BSD or ISC would be flagged in section 5 below —
there are none in the runtime set.

### Runtime dependencies (`dependencies`)

| Package | Version (as declared) | Licence |
| --- | --- | --- |
| `@expo/metro-runtime` | `~58.0.17` | MIT |
| `@react-native-async-storage/async-storage` | `2.2.0` | MIT |
| `expo` | `~58.1.0` | MIT |
| `expo-blur` | `~58.0.6` | MIT |
| `expo-clipboard` | `~58.0.4` | MIT |
| `expo-constants` | `~58.0.16` | MIT |
| `expo-dev-client` | `~58.0.22` | MIT |
| `expo-file-system` | `~58.0.15` | MIT |
| `expo-font` | `~58.0.12` | MIT |
| `expo-haptics` | `~58.0.8` | MIT |
| `expo-linear-gradient` | `~58.0.4` | MIT |
| `expo-linking` | `~58.0.17` | MIT |
| `expo-router` | `~58.0.33` | MIT |
| `expo-sharing` | `~58.0.24` | MIT |
| `expo-splash-screen` | `~58.0.15` | MIT |
| `expo-status-bar` | `~58.0.5` | MIT |
| `expo-system-ui` | `~58.0.7` | MIT |
| `react` | `19.3.0` | MIT |
| `react-dom` | `19.3.0` | MIT |
| `react-native` | `0.88.1` | MIT |
| `react-native-body-highlighter` | `3.2.0` | MIT |
| `react-native-safe-area-context` | `~5.11.1` | MIT |
| `react-native-screens` | `~4.30.1` | MIT |
| `react-native-svg` | `15.16.0` | MIT |
| `react-native-web` | `^0.21.4` | MIT |

### Development dependencies (`devDependencies`)

| Package | Version (as declared) | Licence |
| --- | --- | --- |
| `@types/jest` | `^30.0.0` | MIT |
| `@types/react` | `~19.3.0` | MIT |
| `eslint` | `^9.39.5` | MIT |
| `eslint-config-expo` | `~58.0.4` | MIT |
| `jest` | `~30.5.2` | MIT |
| `jest-expo` | `~58.0.16` | MIT |
| `typescript` | `~6.0.3` | Apache-2.0 |

`typescript` is the only direct dependency that is not MIT. It is
**Apache-2.0**, a permissive licence with an explicit patent grant and a
`NOTICE` obligation; it is a build-time tool only and never enters the shipped
app bundle. Its licence text ships at `node_modules/typescript/LICENSE.txt`.

---

## 5. Nothing is hidden: non-permissive or unusual licences

**There are none in the direct dependency set.** Every runtime dependency is
MIT; the single dev dependency outside MIT is `typescript` at Apache-2.0. No
GPL, LGPL, AGPL, MPL, EPL, CDDL, SSPL, Commons Clause, non-commercial,
source-available, "fair source" or public-domain-with-conditions package is
declared in `package.json`.

Two further points, so that the picture is complete rather than convenient:

- **Transitive peers present in `node_modules` but not declared.** Because npm
  installs unmet peers, `react-native-reanimated` (4.7.1),
  `react-native-gesture-handler` (3.3.0) and `@radix-ui/react-tabs` (1.2.1) sit in
  `node_modules` as dependencies of the navigation stack. All three are MIT, and
  none is imported anywhere in `app/` or `src/`.
- **The body-map assets carry no separate asset licence.** They are part of
  `react-native-body-highlighter` and are covered by its MIT licence; there is no
  separate attribution requirement beyond the copyright notice quoted in
  section 1.

If a future dependency is added under any other licence, it must be listed here
with the same weight as section 1 — including its copyright line — before it is
merged.

---

## 6. Assets: everything in this repository is authored here

**No asset in this project was downloaded from the internet.** There is no
remote asset loading at runtime either: the app makes no network calls of any
kind (see the "Data & privacy" section of the README).

- **Icons.** All 44 icons in `src/components/icons/` are **hand-authored SVG path
  data written in this repository**. Each is a small `.tsx` module that renders
  `<Path d="…" />` elements through the shared `IconBase` wrapper — for example
  `DumbbellIcon.tsx` is five `Path` elements in a 24x24 viewBox. No icon font, no
  icon set, no copied glyph geometry, no attribution required.
- **Charts.** `BarChart` and `LineChart` in `src/components/charts/` are
  hand-written `react-native-svg` components, including their own SVG
  `LinearGradient` definitions.
- **App icon, splash icon, adaptive icon, favicon.** Four PNG files in
  `assets/images/` (`icon.png`, `splash-icon.png`, `adaptive-icon.png`,
  `favicon.png`), generated for this project. The adaptive icon foreground is the
  app's own lime mark on a transparent 1024x1024 canvas.
- **The body silhouettes** are the single visual asset that comes from a
  third-party package, and they are covered by the MIT attribution in section 1.

---

## 7. Licence summary

| Licence | Used by |
| --- | --- |
| MIT | Everything in `dependencies`; every `devDependencies` entry except `typescript`. |
| Apache-2.0 | `typescript` (build-time only). |
| Anything else | Nothing. |

The MIT and Apache-2.0 texts are permissive and compatible with shipping a
closed-source binary, provided the copyright notices above are retained in the
distributed work. The `react-native-body-highlighter` notice in section 1 is the
one attribution that must not be dropped.
