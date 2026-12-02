# Installing IronLog on an iPhone

This guide is for **getting the app onto a physical iPhone**, not for running the
JS bundler. Three paths exist, and which one you can use is decided by one thing:
whether you have a paid Apple Developer account and whether you have a Mac.

| Path | Needs a paid Apple Developer account | Needs a Mac | Needs a bundled `.ipa` | Best for |
| --- | --- | --- | --- | --- |
| **A. EAS Build, internal distribution** (recommended) | Yes, for a device install | No | No, EAS makes it | Testers, day-to-day device testing, no Mac anywhere |
| **B. Sideloadly / AltStore with a free Apple ID** | No | No | Yes | Trying the app on your own phone without paying Apple |
| **C. Xcode install** | Yes (a free Apple ID works for your own device, 7-day expiry) | Yes | No | Simulator runs, native debugging, a Mac in the room |

The project is a **managed-workflow Expo app**: there is no `ios/` or `android/`
folder in the repository, and both are generated on demand (Continuous Native
Generation) by `expo prebuild` inside EAS Build or by `npx expo run:ios`. Nothing
here is checked in, and nothing here should be created or edited by hand.

IronLog is developed on Windows. Windows cannot compile or sign iOS binaries at
all, so every signed artifact in this project comes from EAS Build's cloud macOS
runners. See [`BUILD_IOS.md`](./BUILD_IOS.md) for that workflow in full,
[`IOS_READINESS.md`](./IOS_READINESS.md) for the release checklist, and
[`DEPENDENCIES.md`](./DEPENDENCIES.md) for the package inventory.

---

## 1. Prerequisites

| Tool | Purpose | Required for |
| --- | --- | --- |
| **Node.js 20 or newer** | Runs Metro, `tsc`, Jest and the EAS CLI | All paths (on the dev machine) |
| **npm** | Installs dependencies (`npm install`) | All paths |
| **Expo account** (free, <https://expo.dev>) | Owns the EAS project, stores builds, serves the install links | Path A, Path B (to download an artifact), Path C if you build through EAS |
| **`eas-cli` 16.0.0 or newer** | `eas build`, `eas login`, `eas init`, `eas device:create`, `eas credentials` | Path A, Path C. `eas.json` declares `"cli": { "version": ">= 16.0.0" }` |
| **Apple Developer Program** (paid, <https://developer.apple.com/programs/>) | Creates the distribution certificate and the **ad-hoc** provisioning profile an internal build is signed with | Path A for any physical device; Path C for a device install |
| **Registered iPhone UDID** | The ad-hoc profile must list the device, or iOS refuses to install | Path A on the `preview` and `development` profiles |
| **Apple ID** (can be free) | Self-signs a downloaded `.ipa` for one device | Path B |
| **Sideloadly** or **AltStore + AltServer** | The Windows-side re-signing and install tool | Path B |
| **macOS + Xcode** | `xcodebuild`, the iOS SDK, CocoaPods, code signing, the Simulator | Path C |

You do **not** need a Mac to develop, typecheck, test, lint or build this project.
You only need one to open Xcode.

---

## 2. Path A — EAS Build internal distribution (recommended)

EAS runs `expo prebuild`, installs CocoaPods and compiles the app on a cloud macOS
runner. You get an installable `.ipa` without owning a Mac. The commands below
run from the repository root on Windows (PowerShell).

### 2.1 Install and log in to the CLI

```powershell
npm i -g eas-cli
eas --version          # must be >= 16.0.0
eas login
eas whoami             # confirms which Expo account is active
```

`npx eas-cli@latest <command>` works identically if you would rather not install
globally.

### 2.2 Link the repository to an EAS project

```powershell
eas init
```

`eas.json` already exists in this repository, so answer **no** if the CLI offers
to create one.

`app.config.ts` is a *dynamic* config, so `eas init` cannot write the project id
into it — it prints the value instead. The config reads it from the environment:

```ts
extra: {
  eas: {
    projectId: process.env.EAS_PROJECT_ID ?? '',
  },
},
```

Set the variable in the shell you build from, or hardcode the printed id into that
`projectId` field:

```powershell
$env:EAS_PROJECT_ID = "00000000-0000-0000-0000-000000000000"
```

The empty-string fallback is deliberate: it keeps `npx expo config`,
`npx expo-doctor` and Jest working on a fresh clone and in CI, where the variable
is unset. It is also exactly why `eas build` fails with
*"EAS project not configured"* when the variable is missing — see the
troubleshooting table below.

### 2.3 Decide which profile you need

The three profiles are defined in `eas.json`. On iOS, **both `internal` profiles
are ad hoc**: the `.ipa` is signed against a provisioning profile that lists
explicit device UDIDs.

| Profile | Dev client | Distribution | Signing | Paid Apple Developer account | Device UDID registered first |
| --- | --- | --- | --- | --- | --- |
| `development` | Yes (`developmentClient: true`) | `internal` | Ad hoc | **Yes** | **Yes** |
| `preview` | No (release JS, no dev menu) | `internal` | Ad hoc | **Yes** | **Yes** |
| `production` | No | `store` | App Store / TestFlight | **Yes**, plus an app record in App Store Connect | No (TestFlight handles testers) |

Two things follow, and both matter:

- **A physical device on `preview` (or `development`) requires either a paid Apple
  Developer Program membership *or* a device registered through
  `eas device:create` under an account that has one.** EAS cannot create
  distribution signing assets from a free Apple ID; a free Apple ID only signs
  locally, for your own device, for 7 days (that is Path B).
- `ios.simulator` is `false` on `development`, so that profile builds for hardware,
  not for the Simulator.

### 2.4 Register the device (paid account)

```powershell
eas device:create     # prints a registration URL
```

Open that URL **in Safari on the iPhone** and install the configuration profile,
or send it to your tester. Then confirm registration:

```powershell
eas device:list
```

A device that is added *after* a build was made is **not** in that build's
provisioning profile. Adding a device always means **rebuilding**:

```powershell
eas build --platform ios --profile preview
```

### 2.5 Build

```powershell
eas build --platform ios --profile preview
```

What happens: EAS zips and uploads the working tree (respecting `.gitignore`), a
macOS worker runs `npx expo prebuild`, installs CocoaPods and compiles, and Expo
manages signing — on the first build it prompts for your Apple ID and creates or
reuses the distribution certificate and ad-hoc profile. The finished `.ipa`
appears at <https://expo.dev> under *Projects → IronLog → Builds*, and the CLI
prints that build page's URL together with a QR code.

Use `--profile development` instead if you want the in-app dev menu and a build
that connects to `npx expo start --dev-client` on your Windows machine.

### 2.6 Install on the device

1. On the iPhone, open the build page link (or scan the QR code the CLI printed)
   in Safari.
2. Tap **Install**. Both the link and the QR point at an `itms-services://`
   manifest that installs the `.ipa` over the air.
3. If iOS shows an **"Untrusted Developer"** alert on first launch, trust the
   certificate: *Settings → General → VPN & Device Management → Developer App →
   Trust*.
4. For a `development` build, start `npx expo start --dev-client` on Windows in
   the same Wi-Fi network and pick the project from the dev client's launcher (or
   type `http://<PC-IP>:8081`).

Testers need **no Expo account** to install an internal build. They do need their
device registered *before* the build was produced.

### 2.7 Production / TestFlight (for completeness)

```powershell
eas build --platform ios --profile production
eas submit --platform ios --profile production
```

`production` uses `distribution: "store"`, and `autoIncrement: true` with
`cli.appVersionSource: "remote"` means EAS — not `app.config.ts` — advances the
build number. A store build needs an active Apple Developer Program membership and
an app record in App Store Connect.

---

## 3. Path B — Sideloadly or AltStore with a free Apple ID

This path **re-signs an existing `.ipa` with your own Apple ID** so it can run on
your own device. It is a personal-testing workflow, not a distribution channel.

Be precise about what a free Apple ID can and cannot do:

| Action | Free Apple ID | Paid Apple Developer Program |
| --- | --- | --- |
| Sign and install on **your own** device ("personal team") | Yes, **expires after 7 days** | Yes, 1 year |
| App and device limits | **3 sideloaded apps at a time, 3 devices per Apple ID** | 100 devices per type |
| Re-sign required | **Weekly** | No (once a year at most) |
| Ad-hoc distribution to other people's devices | No | Yes |
| Push notifications entitlement | **Not available** | Yes |
| App Store Connect features (TestFlight, App Store, App Analytics, App Store Connect API) | **Not available** | Yes |
| Produce an `.ipa` through EAS Build | No — EAS needs real developer-account signing assets | Yes |

Consequences you should plan around:

- **You still need an `.ipa`.** On a Windows-only machine with only a free Apple
  ID, you cannot create one yourself; the artifact normally comes from a paid
  account (for example the project owner building the `preview` profile). Path B
  only replaces the signature so the binary runs on your device.
- **Everything expires after 7 days.** After that the app refuses to launch until
  it is re-signed. Re-installing *over* the existing app keeps its data, because
  the bundle identifier (`com.ironlog.app`) does not change.
- **No push, no App Store Connect.** IronLog does not use push notifications
  today, so nothing is lost there in practice.

### 3.1 Download the `.ipa`

1. Open <https://expo.dev> → *Your projects → IronLog → Builds*.
2. Pick a finished build (`preview` or `development`).
3. Use **Download** to save the `.ipa` to the PC. Artifacts of expired builds are
   deleted after the retention period; rebuild if the download link is gone.

Installing that file as-is only works on devices already in its profile — which
is exactly what re-signing replaces.

### 3.2 Re-sign with Sideloadly (<https://sideloadly.io>)

1. Install Sideloadly on Windows and connect the iPhone by USB. Unlock it and tap
   **Trust**.
2. Drag the `.ipa` into Sideloadly and enter your **Apple ID** in the *Apple
   account* field. Sideloadly strips the existing signature and re-signs with a
   development certificate derived from that Apple ID.
3. If two-factor authentication is on, use an **app-specific password** (create
   one at <https://appleid.apple.com>). Apple requires this for third-party
   signing tools.
4. Click **Start**. The app appears on the home screen.
5. On the device, trust the certificate: *Settings → General → VPN & Device
   Management → Developer App → Trust*.
6. Re-sign every 7 days: repeat steps 2 and 4. Data survives because the install
   overlays the same app.

### 3.3 Re-sign with AltStore (<https://altstore.io>)

AltStore needs **AltServer** running on a Windows PC on the same network as the
iPhone.

1. Install iTunes and iCloud from Apple's own site (not the Microsoft Store
   variants — the USB pairing AltServer relies on is missing from those builds).
2. Install AltServer on Windows, then *AltServer → Install AltStore → your
   device*.
3. On the iPhone trust the AltStore certificate: *Settings → General → VPN &
   Device Management*.
4. In AltStore: *Settings → Apple ID* and sign in, then *My Apps → +* and select
   the `.ipa`.
5. AltStore's background refresh re-signs the app every 7 days while AltServer is
   reachable on the same network. Without AltServer, re-sign by repeating step 4.

---

## 4. Path C — Xcode install (only if a Mac is available)

Two options, both producing the same app.

### 4.1 Local EAS build on the Mac

```powershell
eas build --platform ios --profile development --local
```

`--local` runs the *same* steps as the cloud build, but on the machine you invoke
it from: `expo prebuild`, CocoaPods, `xcodebuild`, and signing via `security` /
`codesign`. All of that exists only in Xcode on macOS — on Windows the command
fails with `command not found: xcodebuild`, which is why this is a Mac-only path.

### 4.2 Generate the native project and run it

```bash
npx expo run:ios                 # Simulator (iOS Simulator is macOS only)
npx expo run:ios --device        # a connected iPhone
```

`npx expo run:ios` generates `ios/` from `app.config.ts` (Continuous Native
Generation), installs pods and builds with Xcode, then launches. Pick your team in
Xcode's *Signing & Capabilities* pane if prompted; a free Apple ID works here for
your own device, with the same 7-day expiry described in Path B.

Afterwards the generated `ios/` directory is local build output: it is already in
`.gitignore`, and it must never be committed or hand-edited. Regenerate it with
`npx expo prebuild --clean` after changing `app.config.ts` or its plugins.

---

## 5. Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| **"Untrusted Developer"** alert when opening the app | A non-App-Store build must be explicitly trusted on the device (ad-hoc EAS install, Sideloadly or AltStore signature) | *Settings → General → VPN & Device Management → Developer App → Trust*, then relaunch. If the entry is missing, the certificate was revoked or the 7-day window lapsed — re-sign/reinstall. |
| App was fine, now it closes on launch, roughly 7 days after installing | Free-Apple-ID provisioning expired (personal team certificates last 7 days) | Re-sign and reinstall with Sideloadly or AltStore — install *over* the existing app so data survives — or move to a paid account, where profiles last a year. |
| **"This app cannot be installed because its integrity could not be verified."** | The `.ipa`'s signature does not match this device or its entitlements: the download is corrupt/incomplete, the signing assets are stale, or the binary was signed for a different team | Re-download the artifact from the EAS build page; re-sign it locally (Path B); if it came from EAS, run `eas credentials -p ios` and regenerate the certificate/profile, then rebuild. Never patch the `.ipa` by hand. |
| Install link opens but nothing installs, or iOS says **"Unable to install"** / EAS build log says **"Provisioning profile doesn't include the device"** | The device's UDID is not in the ad-hoc provisioning profile embedded in that `.ipa`; a profile cannot be edited after signing | `eas device:list` to confirm, `eas device:create` to register, then **rebuild** (`eas build --platform ios --profile preview`) and install from the *new* build page. If the UDID is listed and it still fails, `eas credentials -p ios` and regenerate the profile, then `eas build --clear-cache`. |
| `eas build` fails immediately with **"EAS project not configured" / "No project ID found"** (missing `extra.eas.projectId`) | `app.config.ts` resolves `extra.eas.projectId` from `process.env.EAS_PROJECT_ID` and falls back to `''`; an empty string is a valid config but not a usable project id | Run `eas init`, then export `EAS_PROJECT_ID` in the build shell (or put the printed id into `extra.eas.projectId` in `app.config.ts`) and rebuild. `npx expo-doctor` stays green either way, so this is not a config error. |
| **"This project uses Expo SDK 58 which is not supported by this version of EAS CLI"** | Outdated `eas-cli` | `npm i -g eas-cli@latest`, or call `npx eas-cli@latest` — `eas.json` requires `>= 16.0.0`. |
| The installed app shows no dev menu / **"This app is not a development build"** | The `development` profile has `developmentClient: true`, but `expo-dev-client` is missing from the binary (not installed, or removed from `plugins` in `app.config.ts`) | `npx expo install expo-dev-client`, keep `'expo-dev-client'` in `app.config.ts` → `plugins`, rebuild the `development` profile. |
| Build fails in the CocoaPods step after adding a library | SDK-incompatible version, or a config plugin missing from `app.config.ts` | `npx expo install --check`, `npx expo-doctor`, add the plugin, then rebuild with `--clear-cache`. Add packages with `npx expo install`, never `npm install <pkg>@latest`. |

---

## 6. What data lives where

**All IronLog data is on the device. There is no cloud and no account. A manual
JSON backup can be written to and restored from a file you keep yourself.**

Persistence is a typed AsyncStorage JSON layer (`src/data/storage.ts`) with one
versioned key per entity:

| Key | Contents |
| --- | --- |
| `ironlog.v1.exercises` | `Exercise[]` — the 40 seeded movements plus custom ones |
| `ironlog.v1.sessions` | `WorkoutSession[]` — each session embeds its own sets |
| `ironlog.v1.bodyWeights` | `BodyWeightEntry[]` — at most one per calendar day |
| `ironlog.v1.prs` | `PersonalRecord[]` |
| `ironlog.v1.settings` | `AppSettings` — weight unit, theme, rest default, onboarding flag |
| `ironlog.v1.meta` | `{ seeded: boolean }` — so an emptied library is not re-seeded |
| `ironlog.v1.activeWorkout` | `{ version, savedAt, workout }` — the in-progress draft |

Practical consequences:

- **Deleting the app deletes local data.** So does "Offload App" followed by
  delete, and so does erasing the device. The only way back is a backup file you
  exported beforehand.
- **Re-installing over the existing app preserves it.** This is why a weekly
  re-sign (Path B) or a new `preview` build installed over the old one keeps the
  user's training history: the bundle identifier `com.ironlog.app` is unchanged.
- **The in-progress workout survives an app kill.** It is written to
  `ironlog.v1.activeWorkout` on a short debounce and restored on the next launch;
  finishing or discarding it clears the stored copy.
- **Back up and restore from Settings → Data → Backup & restore.** "Share JSON
  backup" writes a versioned file holding exercises, sessions, weigh-ins, records
  and settings; "CSV" exports sessions and sets for a spreadsheet; "Choose backup
  file" previews what a file contains and replaces local data only after you
  confirm.
- **The developer export is not a backup.** *Settings → Developer export* writes a
  **project handoff document** for another AI agent — architecture, data model,
  feature status, roadmap. It contains no personal training data.
- Nothing leaves the device unless you open the share sheet for a backup, the CSV
  or the developer export. There are no network calls, no analytics and no crash
  reporting.

---

## 7. Official references

- Expo — <https://expo.dev>
- EAS Build documentation — <https://docs.expo.dev/build/introduction/>
- EAS CLI reference — <https://docs.expo.dev/eas/cli/>
- Expo account and project dashboard — <https://expo.dev>
- Apple Developer Program — <https://developer.apple.com/programs/>
- Apple ID management (app-specific passwords) — <https://appleid.apple.com>
- Sideloadly — <https://sideloadly.io>
- AltStore — <https://altstore.io>

Related repository documents: [`BUILD_IOS.md`](./BUILD_IOS.md) (the full EAS
workflow), [`IOS_READINESS.md`](./IOS_READINESS.md) (release checklist),
[`ARCHITECTURE.md`](./ARCHITECTURE.md), [`DEPENDENCIES.md`](./DEPENDENCIES.md),
[`TESTING.md`](./TESTING.md), and the root [`README.md`](../README.md).
