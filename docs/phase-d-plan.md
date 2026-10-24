# Crown Cascade — Phase D plan: real-device truth and an Android APK

- **Branch:** `phase-d-device-apk` from `phase-c-clarity-loop` (230e93c).
- **Baseline:** 122 tests in 19 files pass, and the build is clean.
- **Test device:** Redmi K40 Gaming (Android, a high-refresh display, MIUI). It is connected over USB.

## 1. What can behave differently on the phone (this codebase)

| Area | Where it lives | Risk on Android | How it's verified |
|---|---|---|---|
| **Refresh rate** | `main.ts` loop (`requestAnimationFrame`), `feel/clock.ts` (real dt clamped to `FEEL.time.maxDt` = 1/20 s), `settings.reportFrame` (auto quality, `slowFrame` = 1/45 s) | At 120 Hz, frames come every ~8.3 ms. Anything stepped per frame instead of per second runs 2× faster. Auto quality only judges "slow", never "faster than 60". | Step 3: simulate 60/120/144 Hz step sizes in tests; measure real intervals in `?perf`. |
| **Springs** | `feel/spring.ts` (semi-implicit Euler, `MAX_STEP` 1/240 s sub-steps) | Already sub-stepped, so it should match across rates. Needs proof. | Step 3 tests: same end state and curve within a tolerance at 60/120/144 Hz. |
| **Tweens, timeline, particles, camera trauma, hit-stop** | `feel/tween.ts`, `timeline.ts`, `particles.ts`, `camera.ts`, `clock.ts` | All are dt-based. Any `per frame` decay (for example `x *= 0.9`) would be rate-dependent. | Step 3: audit and tests. |
| **Idle and hint timing, map glide, glow** | `render.ts` (`idleDetail`, hint wave on `this.time`), `main.ts` `scrollToNode` (performance.now), DOM/CSS layers | Time-based, but `idleStarted` "one per frame" makes the start rate twice as high at 120 Hz. | Step 3 audit; make the start budget time-based. |
| **DPR and canvas size** | `render.ts:resize` and `overlay.ts` (DPR capped by `FEEL.quality.dprCap` = 2.5 / 2 / 1.5) | This phone's DPR is ~2.75 (1080 px wide). On high the board canvas is ~2.5× in each axis, and the overlay canvas is full screen. Fill rate is the likely cost. | Step 2 overlay shows DPR and backing size; Step 4 picks per-tier caps from the data. |
| **Touch** | `main.ts` pointerdown/move/up/cancel on the board canvas, `FEEL.touch.dragCommit` = 0.35 cells | Multi-touch isn't filtered (a second finger can replace the press). The drag threshold is in cells, which is fine, but needs checking in mm. Latency from press to first draw is unmeasured. | Step 5: a latency probe, multi-touch handling, a physical-mm check. |
| **Browser gestures** | `style.css` (`touch-action: none` only on `#board`; `user-select: none`; tap highlight off) | Pull-to-refresh, overscroll bounce, long-press menu and double-tap zoom are still possible outside the board. | Step 5 on the phone (Chrome tab and installed). |
| **Safe areas** | `index.html` `viewport-fit=cover`; `style.css` `env(safe-area-inset-*)` on the top bar and play screen | The gesture bar and notch in fullscreen (installed or APK) aren't verified; buttons may sit under the gesture bar. | Step 5 screenshots via adb; CSS fixes. |
| **Audio unlock and latency** | `audio/engine.ts` (`new AudioContext()` with no `latencyHint`; resume on pointerdown and visibilitychange) | Android adds output latency, and resume can fail after a call or a Bluetooth switch. Reverb plus many voices cost CPU on the phone. | Step 6: `latencyHint: 'interactive'`, `outputLatency`/`baseLatency` reporting, re-resume on `statechange`, CPU check under stress. |
| **Vibration** | `feel/settings.ts` `vibrate()` (`navigator.vibrate`, gated on user activation), `FEEL.haptics` | The phone's motor may smear short pulses, and patterns fired close together queue up. | Step 6: rate limit and tuning on the device. |
| **Lifecycle** | `main.ts` `visibilitychange` (stores the save on hidden), `engine.ts` (suspend/resume) | The game clock keeps its last dt (clamped, so no jump) but timers (setTimeout) keep running in the background. No `pagehide`. A move in flight while hidden: logic is already decided, but the score and HUD only finish on playback. | Step 6: pause the clock, music and timers; save on `pagehide`; tests. |
| **Storage and save** | `save.ts` (localStorage key `crown-cascade-save-v1`, v3) | The PWA origin (`localhost:4173`), the dev origin and a future APK WebView are **separate stores**. Android can evict web storage. | Step 1: export/import progress codes. Step 9: native storage. |
| **Service worker** | `public/sw.js` (cache `crown-cascade-v1`), registered in PROD from `main.ts` | The cache name never changes, so updates go stale. Offline launch was never verified. It must not run inside the APK. | Step 6: versioned cache plus an update notice. Step 9: skip on native. |
| **Font** | `index.html` Google Fonts Lalezar | Offline first launch falls back to a system font, which risks layout differences in Arabic. | Step 6: a tested fallback stack; self-hosting is proposed for the owner's decision. |
| **Memory** | `feel/sprites.ts` (cache of offscreen canvases, cleared on scale change), particles pool | Large DPR × many sprite variants could use tens of MB; the WebView may be killed in the background. | Step 2 overlay (heap if available), Step 4 caps. |
| **Thermals** | — | Sustained 120 Hz rendering heats the phone, and the GPU/CPU throttle. | Step 3.4: three back-to-back benchmark runs. |

## 2. Measurement plan (Steps 1–3)
1. **Tooling (Step 1):** use the Android SDK's adb (`E:\AndroidSdk\platform-tools\adb.exe`):
   - `adb reverse` for the preview build.
   - `chrome://inspect` for the console, Performance traces and the remote screen.
   - Save export/import before any experiment.
2. **`?perf` overlay and benchmark (Step 2):**
   - The overlay shows real FPS, frame-time percentiles from a ring buffer (no allocation), detected refresh rate, DPR, backing size, counts and heap.
   - The scripted benchmark runs a fixed seed and a sandbox board, recording per-section frame times. It is the same script for Chrome and the APK, and its JSON report goes to the console and a copy box.
   - It runs on its own state and never touches the save (snapshot and restore).
3. **High refresh rate (Step 3):**
   - Tests that step the same animations at 1/60, 1/120 and 1/144 s.
   - A frame-rate setting (Auto / 60 / 30), with auto-fallback to 60 when the display rate can't be held.
   - Thermal: three runs back to back.

## 3. Capacitor plan (Steps 7–11)

### Toolchain found on this machine

| Piece | Found |
|---|---|
| Flutter | 3.47.5 stable at `D:\src\flutter_windows_3.47.5-stable\flutter`. `flutter config` sets `android-sdk: E:\AndroidSdk`. |
| Android SDK | **`E:\AndroidSdk`** (the one Flutter uses). Contents: platforms android-35, android-36, android-37.0; build-tools 36.0.0; platform-tools (adb 1.0.41, version 37.0.1); NDK 28.2.13676358; cmake; emulator 37.2.12. |
| cmdline-tools | **Missing** (flutter doctor: "cmdline-tools component is missing"), so there is no `sdkmanager`. |
| Licenses | `licenses/android-sdk-license` exists (hash `24333f8a…`), so the main SDK license is accepted. flutter doctor says "license status unknown" only because it can't run sdkmanager. |
| Android Studio | `D:\Android` (AI-261.26222.65, a 2026 release). Its `D:\Android\Sdk` is **empty**. |
| JDK | Only Android Studio's bundled **`D:\Android\jbr`: OpenJDK 25.0.2**. No `JAVA_HOME`, no `java` on PATH. |
| Node / npm | 26.10.0 / 11.19.1 |
| Env vars | `ANDROID_HOME`, `ANDROID_SDK_ROOT` and `JAVA_HOME` are not set. |

### What current Capacitor needs
From the official docs, checked 2026-10-24:
- Capacitor **8** (v9 is still "next").
- Node **22+**.
- Android Studio **2025.2.1+**.
- minSdk **24**, compileSdk / targetSdk **36**.
- Android Gradle Plugin **8.13.0**, Gradle wrapper **8.14.3**.

From Gradle's compatibility matrix: running Gradle on **Java 25 needs Gradle 9.1.0+**, and Gradle 8.14 runs on Java up to 24.

### Gap (only what's missing)
1. **A JDK that Gradle 8.14.3 can run on** (17–24, ideally 21 LTS). The only JDK here is 25, which is too new for the Capacitor 8 template's Gradle. There are two options, to be decided at Step 7:
   - (a) A portable JDK 21 (~190 MB zip), unpacked to a user-local folder and referenced only by this project (`org.gradle.java.home` in the project's `android/gradle.properties`, which stays out of git). This touches nothing system-wide.
   - (b) Upgrade the generated project's Gradle wrapper to 9.1+ so it runs on JDK 25. This deviates from Capacitor's tested template and is riskier.
   
   **Recommendation: (a).**
2. **Android SDK platform 36 is present.** AGP 8.13 may also want build-tools **35.0.0**. Gradle downloads missing SDK pieces automatically when licenses are accepted (the license file exists), so `cmdline-tools` isn't strictly required. Installing it would make `sdkmanager` available and fix flutter doctor's warning (~150 MB). **Optional.**
3. **Gradle itself plus AGP and the Android dependencies** download on the first build into `%USERPROFILE%\.gradle` (~300–500 MB once).
4. **npm packages** (only after approval at Step 7):
   - `@capacitor/core`, `@capacitor/cli` (dev), `@capacitor/android`.
   - Possibly the official plugins `@capacitor/app` (back button, pause/resume), `@capacitor/haptics`, `@capacitor/status-bar`, `@capacitor/preferences` (native save).
   - Each will be justified in `docs/apk-setup-proposal.md`.

### Environment changes
None system-wide. Everything is project-local:
- `android/local.properties` with `sdk.dir=E:\\AndroidSdk`.
- `org.gradle.java.home` pointing to the portable JDK.

Both stay out of git, so Flutter's setup is untouched.

### Steps 8–11
- **Step 8:** the `src/platform/` abstraction (web and native).
- **Step 9:** `cap init` / `cap add android` with portrait, immersive mode, a procedural icon and splash, the back button, native storage with migration, and lifecycle.
- **Step 10:** npm scripts `apk:sync` / `apk:debug` / `apk:install`, then install on the phone and verify.
- **Step 11:** release notes only.

## 4. Open questions for the owner
1. **Launcher name:** "Crown Cascade" (English, as in the game's logo) or an Arabic name? The proposal is "Crown Cascade".
2. **Application ID:** for example `com.hfadi.crowncascade` (from the Windows user name). It can't change after a Play Store release.
3. **JDK option** (a) or (b) above. (a) is recommended.
4. **Self-hosting the Lalezar font** (SIL OFL): it would be the first non-procedural file in the repo. Decision deferred to the final report, as asked.

## Risks
- **MIUI** may restrict `adb install` ("Install via USB" must be enabled in Developer options, and it may need a Mi account sign-in).
- **Android System WebView version** on the phone decides APK performance; its version will be logged.
- **The preview pane** doesn't run requestAnimationFrame or service workers, so all real measurements come from the phone through `chrome://inspect` and adb.
