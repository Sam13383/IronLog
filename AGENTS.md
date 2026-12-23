This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, domain logic, data access, utils) outside `app/`, in `src/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md

## UI & Liquid Glass Design

- Follow the repository skill at `.agents/skills/liquid-glass-design/SKILL.md` (adapted from `affaan-m/ecc#liquid-glass-design`) for iOS 26 Liquid Glass patterns.
- **Always use `GlassSurface` and `GlassGroup` from `@/components/ui`** instead of raw `GlassView` / `GlassContainer` from `expo-glass-effect`. They gate native iOS 26 glass behind `Platform.OS === 'ios'`, `isLiquidGlassAvailable()`, `isGlassEffectAPIAvailable()`, and `AccessibilityInfo.isReduceTransparencyEnabled()`, with tuned `BlurView` + Forged Iron & Ember fallbacks for older iOS, Android, and web.
- **Palette (Forged Iron & Ember):** Dark `#0B0E14` / `#131822` / `#1B2230` with `#F97316` accent; Light `#F7F8FA` / `#FFFFFF` with `#C2410C` accent. Never introduce neon-lime or off-palette accents.
- **Where to apply glass (strict):** Reserve `GlassSurface` / `GlassGroup` strictly for **compact interactive controls** (e.g. header `+ Add` pill, circular icon buttons, compact toolbar pills like `Plates`). **NEVER use Liquid Glass on background surfaces** (screens, modals/sheets, full-width tab bars, floating bars over dense content, or large content cards), and **never nest glass inside glass**.
- **Opacity rule (critical):** Never set `opacity < 1` on a `GlassSurface`/`GlassView` or any of its ancestors (do not wrap glass controls in `<FadeIn>` or apply `opacity` on `Pressable` pressed states — use subtle scale or native `interactive` feedback instead).
- **Accessibility:** Respect Reduce Transparency (`useReduceTransparency`) with opaque elevated fallbacks and Reduce Motion (`useReduceMotion`); preserve WCAG AA contrast on all labels over glass.
- **Visual QA:** Always render and critically inspect every generated PNG screenshot for overlaps, crowding, heavy nesting, or clipping before opening or updating a PR.
