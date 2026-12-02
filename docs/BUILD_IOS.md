# Building IronLog for iOS

IronLog is a **managed-workflow Expo app**: there is no `ios/` or `android/`
folder in this repository. The native project is generated on demand
(Continuous Native Generation, CNG), which means iOS binaries can only be
produced by a macOS machine or by a cloud macOS service. Development happens on
Windows, so **every signed iOS artifact in this project comes from EAS Build**.

This guide covers: local development on Windows, EAS setup, the three build
profiles, sideloading without a paid Apple account, troubleshooting, and the
exact list of things that Windows cannot do.

> Prerequisites for every command below: run them from the repository root
> (`C:\Users\samwe\Documents\App`). `eas-cli` is used as `npx eas-cli@latest`
> so no global install is strictly required, but a global install is more
> convenient (`npm i -g eas-cli`).

---

## 1. Prerequisites

| Requirement | Version / notes |
| --- | --- |
| Node.js | **20 or newer** (`node --version`). Node 20 is what CI uses. |
| npm | Ships with Node (`npm --version`). |
| Expo account | Free, created at <https://expo.dev>. Required for EAS Build. |
| Apple Developer Program | **Optional.** Required for signing a build that installs on a real device, for ad-hoc distribution and for App Store submission. See [section 7](#7-sideloading-an-ipa-without-a-paid-apple-account). |
| Git | EAS uploads your working tree; a clean, committed tree makes builds reproducible. |
| macOS + Xcode | **Not required** unless you want to run the app on a local simulator or produce a local iOS build. |

You do **not** need a Mac to develop this project. You only need one if you
want to open the native project in Xcode.

---

## 2. Local development on Windows

### 2.1 Install

```powershell
npm install
```

Always add new packages with Expo's resolver so versions stay SDK-compatible:

```powershell
npx expo install <package>       # NOT npm install <package>
```

### 2.2 Start the dev server

```powershell
npx expo start
```

The Metro bundler starts and prints a QR code plus a short list of shortcuts.
Keep this terminal open; it is the JS server for every device you test on.

### 2.3 Expo Go vs a development build

**Expo Go** is the App Store app maintained by Expo. It bundles a *fixed* set of
native modules — the Expo SDK modules plus a short list of community packages
(`react-native-svg`, `react-native-screens`, `react-native-safe-area-context`,
`@react-native-async-storage/async-storage`, …). It cannot load any native module
outside that set.

- Install *Expo Go* from the App Store on the iPhone.
- Start the server in Expo Go mode: `npx expo start --go`
  (without `--go`, the CLI expects a development build — see below).
- Scan the QR code with the iOS Camera app.
- The phone and the PC must be on the same Wi-Fi network. If they are not, use a
  tunnel: `npx expo start --tunnel`.

**The caveat that matters here:** every package in this project's `package.json`
is either an Expo first-party module or one of the community modules Expo Go
ships, so Expo Go can load the *current* JS. That stops being true the moment a
native module outside that set is added — and none of that is a build path for
release. `expo-dev-client` is registered as a config plugin, so this project is
configured for development builds, which is the supported path: **use a
development build.**

**A development build** is your own binary that embeds `expo-dev-client`. It
loads JS from your Windows dev server the same way Expo Go does, but it contains
exactly the native modules your `package.json` declares — including any that Expo
Go does not ship. It is built once (see
[section 4](#4-development-build)) and after that behaves like Expo Go for JS
work.

```powershell
npx expo start --dev-client    # connect the installed dev build to Metro
```

### 2.4 Other local commands on Windows

```powershell
npx tsc --noEmit        # typecheck, works everywhere
npx jest --ci           # unit tests, works everywhere
npx expo lint           # lint
npx expo-doctor         # dependency / config health check
npx expo export --platform ios   # prove the iOS JS bundle compiles
```

`npm run ios` / `npx expo start --ios` needs the iOS **Simulator**, which only
exists on macOS. On Windows it cannot work; use a physical device plus a
development build instead.

---

## 3. EAS setup (once per machine, once per project)

```powershell
npm i -g eas-cli          # or: npx eas-cli@latest <command>
eas --version             # must be >= 16.0.0 (eas.json requires it)
```

### 3.1 Log in

```powershell
eas login
```

Logs the CLI into your Expo account. Verify with `eas whoami`.

### 3.2 Link the repository to an EAS project

```powershell
eas init
```

`eas init` creates (or links) the EAS project for this app and writes the
project id into the app config. In a **dynamic config** (`app.config.ts`) it
cannot edit the TypeScript file for you, so it prints the value instead. Write
it to `extra.eas.projectId` — either by editing the file:

```ts
extra: {
  eas: {
    projectId: '00000000-0000-0000-0000-000000000000',
  },
},
```

…or, preferably, by setting the environment variable the config already reads:

```powershell
$env:EAS_PROJECT_ID = "00000000-0000-0000-0000-000000000000"
```

`app.config.ts` resolves `extra.eas.projectId` from `process.env.EAS_PROJECT_ID`
and falls back to an empty string, so `npx expo config`, `npx expo-doctor` and
Jest all keep working when the variable is unset (as it is in CI and on a fresh
clone).

**What changes as a result:** only `extra.eas.projectId`. Nothing else in
`app.config.ts` is touched. `eas init` may also create the project on expo.dev
and, if it does not exist yet, offer to create `eas.json` — this repository
already has one, so answer no if asked.

### 3.3 Verify the build configuration

```powershell
eas build:configure
```

Inspects the project and makes sure `eas.json` exists and is valid. On an
already-configured project it is effectively a no-op check. Confirm the CLI
sees your profiles with:

```powershell
eas build:list --platform ios --limit 1
```

### 3.4 What is in `eas.json`

| Profile | Distribution | Channel | Purpose |
| --- | --- | --- | --- |
| `development` | `internal` | `development` | Dev client (`developmentClient: true`), installs on registered devices, connects to the Metro server. |
| `preview` | `internal` | `preview` | Ad-hoc build for testers: release JS, no dev menu, needs registered UDIDs. |
| `production` | `store` | `production` | App Store / TestFlight binary. `autoIncrement: true` bumps the build number remotely. |

All three use `ios.resourceClass: "m-medium"` and set `APP_VARIANT`. Version
and build number are **remote** (`cli.appVersionSource: "remote"`): EAS stores
them, not `app.config.ts`.

---

## 4. Development build

```powershell
eas build --platform ios --profile development
```

What happens:

1. EAS zips and uploads the repository (respecting `.gitignore`).
2. A macOS worker runs `npx expo prebuild` to generate `ios/`, installs
   CocoaPods and compiles the app.
3. Expo manages signing: it will ask you to log in with your Apple ID the first
   time and creates/downloads the distribution certificate and provisioning
   profile.
4. The finished `.ipa` appears at <https://expo.dev> under
   *Projects → IronLog → Builds*, and the CLI prints the build page URL.

### Installing on a device

- **Register the device first.** Every iPhone/iPad that should run an internal
  build must have its UDID registered on the provisioning profile. See
  [section 5](#5-preview--ad-hoc-build).
- Open the build page in the browser on the iPhone and tap **Install**, or scan
  the QR code the CLI printed. Both point at an `itms-services://` manifest and
  install the `.ipa` over the air.
- After installing, open the app: the dev client asks for the Metro server URL.
  Start `npx expo start --dev-client` on Windows in the same network and select
  the project (or enter `http://<PC-IP>:8081` manually).

### Why `--local` is impossible on Windows

```powershell
eas build --platform ios --profile development --local   # FAILS ON WINDOWS
```

`--local` does not upload the project: it runs the *same* build steps on your
own machine. For iOS those steps are `xcodebuild`, the iOS SDK, CocoaPods and
code-signing via `security`/`codesign` — all of which exist only in Xcode on
macOS. There is no supported iOS toolchain for Windows, so EAS refuses the
combination. `--local` for Android works on Windows because it only needs the
Android SDK — but this project ships iOS primarily.

Where a "local build" is genuinely needed, the substitutes are:

- **EAS cloud build** (`eas build`, default mode, no `--local`) — the normal
  path for this repository.
- **A GitHub Actions macOS runner** — see
  [`.github/workflows/ios-build.yml`](../.github/workflows/ios-build.yml), which
  runs typecheck, tests, `expo-doctor`, an unsigned `expo export` bundle check
  and (when `EXPO_TOKEN` is configured) the EAS build itself.

---

## 5. Preview / Ad-Hoc build

```powershell
eas build --platform ios --profile preview
```

`preview` uses `distribution: "internal"`, which on iOS means **ad hoc**: the
binary is signed against a provisioning profile that lists explicit device
UDIDs. It is not a store build and it cannot be installed on an unregistered
device.

### Register test devices

```powershell
eas device:create
```

This prints a registration URL. Open it **on the device** with Safari and
install the configuration profile, or send the URL to your testers. The UDID is
then registered on Expo's side. Afterwards:

- List registered devices: `eas device:list`
- Rebuild — **a new build is required** after adding devices, because the
  provisioning profile embedded in an existing `.ipa` is fixed:

  ```powershell
  eas build --platform ios --profile preview
  ```

- Install from the build page or the printed QR code, same as the development
  build.

Testers need no Expo account to *install* an internal build, but every device
must have been registered before the build was made.

---

## 6. Production build and submission

```powershell
# 1. Build the store binary
eas build --platform ios --profile production

# 2. Upload it to App Store Connect / TestFlight
eas submit --platform ios
```

Notes that match this repository's configuration:

- `distribution: "store"` means App Store distribution signing.
- `autoIncrement: true` with `cli.appVersionSource: "remote"` bumps the iOS
  build number automatically; `app.config.ts`'s `ios.buildNumber` is only the
  initial value.
- `submit.production.ios` is an empty object, so submission uses EAS defaults
  (App Store Connect API key, prompted on first run). Configure the key once
  with `eas credentials` if you prefer not to be prompted.
- A production build requires an active Apple Developer Program membership and
  an app record in App Store Connect.
- TestFlight distribution goes through App Store Connect after the upload is
  processed (usually a few minutes).

---

## 7. Sideloading an `.ipa` without a paid Apple account

Be precise about what a free Apple ID can and cannot do:

| Action | Free Apple ID | Paid Apple Developer Program |
| --- | --- | --- |
| Sign and install an app on **your own** device | Yes — "personal team", **expires after 7 days** | Yes — 1 year |
| Device limit | 3 devices | 100 devices per type |
| Ad-hoc distribution to other people's devices | No (requires a distribution certificate) | Yes |
| App Store / TestFlight | No | Yes |
| `eas build` for a **device** binary | Not sufficient — EAS needs a real developer account to create the signing assets | Yes |

So the free path is always: **obtain an existing `.ipa`, then re-sign it
locally with your own Apple ID.**

### 7.1 Download the `.ipa` artifact

1. Open <https://expo.dev>, go to *Your projects → IronLog → Builds*.
2. Pick the finished build (a `preview`/ad-hoc or `development` build).
3. Use the **Download** button on the build page to save the `.ipa` to your PC.
   Artifacts of builds older than the retention period (30 days on the free
   plan) are deleted — rebuild if the download link is gone.

The downloaded `.ipa` is signed with the project's own certificate. On a device
that is not part of that profile it will refuse to install; re-signing replaces
the signature.

### 7.2 Re-sign with a free Apple ID — Sideloadly

<https://sideloadly.io> — Windows and macOS.

1. Install Sideloadly and connect the iPhone by USB (unlock it and tap *Trust*).
2. Drag the `.ipa` into Sideloadly, enter your **Apple ID** in the *Apple
   account* field. Sideloadly strips the existing signature and re-signs with a
   development certificate derived from that Apple ID.
3. Use an **app-specific password** if two-factor authentication is on (Apple
   requires this for third-party signing tools).
4. Click *Start*. The app appears on the home screen.
5. **Trust the developer certificate** on the device: *Settings → General →
   VPN & Device Management → Developer App → Trust*.
6. The signature expires **7 days** after signing. After that the app will not
   launch until you re-sign it (data is preserved when you re-install over the
   existing app).

### 7.3 Re-sign with a free Apple ID — AltStore

<https://altstore.io> — requires *AltServer* running on a Windows PC (or Mac)
on the same network as the iPhone.

1. Install AltServer on Windows, then install the AltStore app onto the iPhone
   from AltServer (AltServer → *Install AltStore → your device*). iTunes and
   iCloud (from Apple's website, not the Microsoft Store variants) must be
   installed for the USB pairing to work.
2. On the iPhone: *Settings → General → VPN & Device Management* and trust the
   AltStore developer certificate.
3. In AltStore, sign in with your Apple ID (*Settings → Apple ID*), then
   *My Apps → +* and select the `.ipa`.
4. AltStore's background refresh re-signs the app every 7 days while AltServer
   is reachable. Without it, re-sign manually by repeating step 3.

### 7.4 TrollStore (permanent, no Apple ID)

<https://github.com/opa334/TrollStore> — for a limited set of iOS versions
(roughly iOS 14.0 – 16.6.1 plus iOS 17.0, depending on device model; **always
check the project's own version table before relying on it**).

TrollStore installs apps permanently via a CoreTrust code-signing bypass, so
there is no 7-day expiry and no developer certificate at all.

- It requires a plain `.ipa` of the app — the artifact downloaded from EAS in
  section 7.1 works.
- It does **not** work on current iOS releases. If your device is on a newer
  iOS version, TrollStore is not an option; use a free Apple ID (7-day
  re-signing) or get the app onto TestFlight.
- Sideloading is a personal-testing workflow, not a distribution channel. Do
  not present it as an alternative to the App Store for end users.

---

## 8. Troubleshooting

| Symptom (EAS message) | Cause | Fix |
| --- | --- | --- |
| `Bundle identifier is missing` / `The "ios.bundleIdentifier" field is required` | The resolved config has no iOS bundle id (e.g. a renamed or emptied `ios` block) | Set `ios.bundleIdentifier` in `app.config.ts` (this repo uses `com.ironlog.app`) and re-run. Check with `npx expo config --type public`. |
| `Unsupported SDK version` / `This project uses Expo SDK 58 which is not supported by this version of EAS CLI` | Outdated `eas-cli` | `npm i -g eas-cli@latest` (or use `npx eas-cli@latest`). `eas.json` requires `>= 16.0.0`. |
| `Provisioning profile doesn't include the device` / `doesn't match the entitlements` / `has no provisioning profile` | The device UDID was added after the build, the profile and certificate belong to different accounts, or the credentials cache is stale | `eas device:list` to confirm the UDID, `eas device:create` to add it, then rebuild. If it persists: `eas credentials -p ios` and delete + regenerate the distribution certificate/profile, then `eas build --clear-cache`. |
| `expo-dev-client is required for this build profile` / the installed app shows no dev menu, or "This app is not a development build" | `developmentClient: true` in the profile but the package is not installed or not in `plugins` | `npx expo install expo-dev-client`, keep `'expo-dev-client'` in `app.config.ts` → `plugins`, rebuild the development profile. |
| `EAS project not configured` / `No project ID found` | `extra.eas.projectId` is empty (it is read from `EAS_PROJECT_ID`) | Run `eas init`, or export `EAS_PROJECT_ID` before the build. See section 3.2. |
| `Unknown build profile "xyz"` | Typo, or the profile is missing from `eas.json` | Only `development`, `preview`, `production` exist in this repo. |
| Build fails in the CocoaPods step after adding a library | Version incompatible with SDK 58, or a config plugin missing | `npx expo install --check`, `npx expo-doctor`, and confirm the plugin is listed in `app.config.ts`. Rebuild with `--clear-cache`. |
| `command not found: xcodebuild` (only with `--local`) | `--local` on a non-macOS machine | Drop `--local`. Use the EAS cloud build or a GitHub Actions macOS runner (section 4). |
| Build succeeds but nothing installs when tapping *Install* | Device not registered (ad hoc), or a stale manifest | Register via `eas device:create`, rebuild, then delete the old app before reinstalling. |

---

## 9. What cannot be done on Windows

| Task | Why it fails on Windows | Workaround |
| --- | --- | --- |
| `eas build --platform ios --local` | Needs `xcodebuild`, the iOS SDK and `codesign` — macOS only | Cloud build (`eas build`, no `--local`) or the `ios-build` GitHub Actions job |
| `npx expo run:ios` | Compiles and launches the native project with Xcode | Cloud build + dev client |
| iOS Simulator testing | The Simulator is part of Xcode | Physical iPhone + development build; simulator builds are available from EAS if you set `ios.simulator: true` in a separate profile (this repo keeps it `false` for `development`) |
| Local signing / provisioning profile editing | Keychain + `security` tooling are macOS-only | EAS manages credentials (`eas credentials`); re-sign downloaded `.ipa`s with Sideloadly/AltStore |
| Building an `.ipa` at all | iOS binaries require the Apple toolchain | EAS Build (cloud macOS) — *always* |
| Validating the iOS JS bundle in CI on Windows | Metro is cross-platform, so this actually works | `npx expo export --platform ios` runs fine on Windows; the workflow runs it on `macos-14` anyway to match the production toolchain |

What *does* work on Windows: everything JS — `npm install`, `npx expo start`,
typecheck, Jest, lint, `expo-doctor`, `expo export`, and the EAS CLI's
cloud-side commands (they only upload and poll).

---

## Related documentation

- [`docs/DEPENDENCIES.md`](./DEPENDENCIES.md) — every package, its role and how
  to re-verify compatibility.
- [`docs/ARCHITECTURE.md`](./ARCHITECTURE.md) — layers, state management, data
  model.
- Expo EAS Build: <https://docs.expo.dev/build/introduction/>
- EAS CLI reference: <https://docs.expo.dev/eas/cli/>
