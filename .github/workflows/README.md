# iOS build workflows

Operator notes for `.github/workflows/ios-build.yml`.

## What each job does

| Job | What it proves | Needs an Apple account? |
| --- | --- | --- |
| `ios-build` | Typecheck, tests, `expo-doctor`, then hands the build to EAS Build in the cloud. | Only if `EXPO_TOKEN` is set — that job skips EAS otherwise. |
| `bundle-check` | The iOS JS bundle compiles (`expo export`) and uploads it. | No. |
| `unsigned-ipa` | Compiles a real `.ipa` on a macOS runner with signing switched off, and uploads it. | No. |

The `unsigned-ipa` artifact is **not installable as-is**. iOS will not run an
unsigned binary, so you re-sign it on your own machine (Sideloadly or AltStore,
both below) with a free Apple ID.

## Running it

From the GitHub UI: **Actions → iOS Build → Run workflow**. Pick the branch and,
for `ios-build`, the EAS profile. `unsigned-ipa` has no inputs — just run the
workflow and it runs alongside the other jobs.

On a tag push (all three jobs fire):

```sh
git tag v1.3.0
git push origin v1.3.0
```

Only one run per ref is kept alive; a second run on the same ref cancels the
first (`concurrency` in the workflow file).

## Downloading the artifact

Open the finished run → **Artifacts** at the bottom of the summary page →
`IronLog-unsigned-ipa`. It is a zip; unzip it to get `IronLog.ipa`.

Artifacts expire after **14 days** (`retention-days: 14`). `ios-bundle-check`
expires after 7. Re-run the workflow if a download has aged out — artifacts are
tied to the run, not to the repo.

## Signing with Sideloadly (Windows)

1. Install **iTunes** (or the **Apple Devices** app on Windows 11) — Sideloadly
   needs Apple's mobile device drivers to talk to the phone. Get it from
   `apple.com`, not from a mirror.
2. Download Sideloadly from **https://sideloadly.io** and install it.
3. Connect the iPhone by USB, unlock it, and tap **Trust This Computer**.
4. Open Sideloadly. It should list the device under *iDevice*. If it does not,
   the driver install from step 1 is the usual cause.
5. Drag `IronLog.ipa` onto the IPA box (or click the IPA icon and pick it).
6. Enter your **Apple ID** in the *Apple account* field. Sideloadly prompts for
   the password (and for the 2FA code if 2FA is on). Credentials are sent to
   Apple to mint a provisioning profile; use an app-specific password if you
   would rather not type your main one.
7. Click **Start**. Watch the log pane — it prints each signing phase.
8. On the phone: **Settings → General → VPN & Device Management** → tap your
   Apple ID under *Developer App* → **Trust**.

Free-account limits that apply here (Apple's, not this project's):

- The provisioning profile lasts **7 days**; the app stops launching after that
  and must be re-signed weekly.
- At most **3 sideloaded apps** can be installed at once.
- At most **10 App IDs** can be registered per week.
- **No push notifications**, no HealthKit, no background entitlements, no App
  Store distribution.

## Signing with AltStore

1. Install **AltServer** on Windows from **https://altstore.io**.
2. Connect the iPhone by USB, then use the AltServer tray icon →
   **Install AltStore → <your device>**, and enter your Apple ID.
3. On the phone, trust the developer certificate as in step 8 above.
4. Open AltStore → **My Apps** → **+** → pick `IronLog.ipa`.
5. AltStore can refresh the app automatically, but only while the phone is on
   the **same Wi-Fi network** as the running AltServer. Off that network you are
   back to the 7-day clock.

## Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| **"Untrusted Developer"** when opening the app | The signing certificate has not been trusted on this device yet. | Settings → General → VPN & Device Management → your Apple ID → **Trust**. |
| **"The integrity of IronLog could not be verified"** | The provisioning profile expired (7 days), or the device's UDID is not in the profile. | Re-sign — the profile is short-lived by design. For a device that was never registered, re-run the sideload with that device connected. |
| **"This app is not supported on this device"** / install refused | The device's iOS version is below the deployment target. | The project targets **iOS 15.1** — React Native 0.88.1's minimum (`min_ios_version_supported` in `node_modules/react-native/scripts/cocoapods/helpers.rb`); `app.config.ts` sets no `ios.deploymentTarget`, so that default applies. A device on iOS 15.0 or older cannot run it. |
| **"We could not find the requested app"** during install | Bundle-identifier collision — an app with `com.ironlog.app` is already installed from a different signing identity (or from a previous Apple ID). | Delete the existing copy from the device first, then reinstall. |
| Install succeeds but the app crashes instantly | Stale signature after a profile expiry, or the device clock is wrong. | Re-sign; check the date/time on the device. |

## Limits of a sideloaded build

A free-Apple-ID sideload gets the app running, not the full platform. These will
**not** work in a sideloaded build:

- **Push notifications** — the entitlement requires a paid Apple Developer
  Program membership.
- **HealthKit / Health app access** — entitlement-gated in the same way.
- **App Store features** — TestFlight, in-app purchase, App Store review,
  background modes that need special entitlements.
- Anything else that depends on a capability in the provisioning profile.

For a 7-day dev loop this is fine. For anything that needs those entitlements,
the EAS path (`ios-build` with `EXPO_TOKEN`) plus a paid developer account is
the route.
