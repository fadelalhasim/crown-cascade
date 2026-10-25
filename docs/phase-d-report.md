# Crown Cascade — Phase D report: real-device truth and an Android APK

**Branch:** `phase-d-device-apk` (from `phase-c-clarity-loop`), 13 commits, not merged and not pushed.

**Unchanged:** board rules, level data, balance and economy, and the save format (still v3).

**Changed:**
- **Settings:** two additive keys, `fps` and `colorblind` (the latter from Phase C).
- **New dependencies:** the 7 approved Capacitor packages (8.x, exact versions).
- **Tests:** **153 passing** in 24 files (122 at the start of the phase). `tsc` is clean, the web build is clean, and the balance bot passes.

## What changed, step by step

| Step | What |
|---|---|
| 0 | Toolchain survey and plan (`docs/phase-d-plan.md`): Android SDK `E:\AndroidSdk` (Flutter's), the JDK gap (only JDK 25, but Capacitor 8's Gradle 8.14.3 needs ≤ 24). |
| 1 | **Progress codes** (`CC1.<base64url>.<checksum>`): export / import in Settings, the debug menu and `__cc.save`. Validated (format, checksum, future version) and migrated (v1/v2/v3), with a summary and a confirmation before replacing anything. `docs/device-workflow.md`. Backups of the laptop and phone saves are in `OneDrive\المستندات\CrownCascade-backups`. |
| 2 | **`?perf` overlay and benchmark**: a ring-buffer frame monitor (no per-frame allocation), percentiles, dropped frames, detected refresh rate, DPR, canvas sizes, heap, touch latency. The benchmark (bot on a fixed seed, combos, boosters, win screen, map) runs on real frames, per tier, and snapshots and restores the save. |
| 3 | **Frame-rate independence**: trails emit on a fixed clock, idle starts are spaced in time, particles move by an exact closed form for drag and gravity, smoothing uses `1-exp(-k·dt)`. Tests at 60/90/120/144 Hz. **Frame-rate setting** Auto / 60 / 30 with even frame skipping; auto falls back to 60 when the display rate can't be held and retries later. |
| 4 | **Performance fixes from the phone's numbers** (see below and `docs/device-perf.md`). |
| 5 | **Touch and screen**: one finger at a time, a swap distance clamped to 2.5–7 mm, a touch-latency probe, no browser gestures (pull-to-refresh, zoom, long-press menu), every button ≥ 44 px, a rotate screen in landscape, the top bar fitting at 392 px. |
| 6 | **Audio, haptics, lifecycle, offline**: an interactive-latency AudioContext that recovers after interruptions, fewer voices and no reverb on low; rate-limited vibration; **a win is saved the moment it's decided** (before the bonus); the save is stored on hide and pagehide; a versioned offline cache whose update waits for the next launch with a notice; an Arabic font fallback. |
| 7 | APK proposal → approved: JDK 21 (installed to **D:**, not C:), 7 packages, `com.hfadi.crowncascade`. |
| 8 | **`src/platform/`**: one interface (haptics, back button, pause/resume, storage, keep-awake, immersive, exit). The web code is unchanged in behavior; the native code loads by dynamic import only inside the app. Native storage is cached at start-up and migrated additively from the WebView. **Back button:** popup → its cancel (the +moves offer ignores back); level → pause; map → home; home → "leave?". |
| 9 | **Capacitor Android project**: launcher icons (adaptive and round) and the splash rendered from the game's own art (`src/iconArt.ts`; the template's Capacitor logos were removed); portrait; fullscreen with the bars hidden; screen kept on; **VIBRATE only (no internet)**; no service worker in the app; `npm run apk:*` with local tools only. |
| 10 | **APK installed on the Redmi K40 Gaming and verified**: cold start 0.6–1.1 s, no white flash, the save survives force-close and `install -r`, and the owner's real progress moved from Chrome to the app by progress code (level 4 · 9★ · 540 coins). |
| 11 | `docs/release-notes-android.md`: keystore, AAB, versioning, Play Console checklist (target API 36 from 31 Aug 2026; the app already targets 36). |
| 12 | `docs/device-checklist-ar.md` (the owner's checklist), this report. |

## Measured on the phone (60 Hz; the phone's own setting)
Full tables: `docs/device-perf.md`. Format: fps · dropped frames · worst frame (ms).

| Section | high, before (Chrome) | high, after (APK) | auto, after (APK) |
|---|---|---|---|
| Bot play | 59.8 · 40 · 82 | 60.4 · 11 · 82 | 60.6 · 2 · 49 |
| Light+Light | 58.0 · 5 · 115 | 58.8 · 5 · 99 | 60.7 · 0 · 17 |
| Combos and boosters | 59.6–60.2 · 2–4 | 60.2–60.7 · 0–3 | 60.7 · 0 |
| **Win screen** | **52.0 · 19 · 82** | **58.4 · 7 · 33** | 60.0 · 2 · 33 |
| Map glide | 55.9 · 5 · 181 | 57.2 · 3 · 132 | 60.7 · 0 · 17 |

**Other numbers:**
- **Thermal:** three back-to-back runs on high came out identical (60.0–60.7 fps), so there's no throttling.
- **JS work per frame:** 1–1.8 ms at p50, ≤ 10.7 ms at p99. The remaining cost was painting.
- **Trace of the win screen:** GPU raster went from 1.15 s per 4 s down to 0.6 s, and every frame was delivered.
- **Cold start (APK):** 608–1073 ms.
- **Touch latency:** the press is drawn on the next frame by design (≤ 16.7 ms at 60 Hz). Measuring it with real fingers is in the checklist (the `?perf` overlay shows it).
- **Audio latency:** not measured; I can't hear the phone. It's in the checklist.

## Fixes made from real data
1. **Board DPR caps:** 2.5/2/1.5 → **2.0/1.75/1.5**.
2. **The effects overlay** gets its own cap, **1.5/1.25/1** (it was 980×1965 px, now 588×1263).
3. **Sprite warm-up** when a board is set or resized.
4. **Popups freeze the board:** no update or redraw underneath, and the pause menu now really pauses.
5. **GPU layers** (`will-change: transform`) for the popups, win stars, pills and rolling numbers.
6. **No `filter`** in the star keyframe.
7. **The top bar** overflowed at 392 px; it now fits.

## Known issues
- **120 Hz not measured on the device.** The phone is set to 60 Hz (`peak_refresh_rate=60`). Frame-rate independence is proven by tests at 60–144 Hz, but nobody has watched the game at 120 yet.
- **The back button wasn't pressed on the device.** MIUI blocks adb key injection without "USB debugging (Security settings)". The routing is unit-tested, and the owner tests it by hand (checklist item 14).
- **Touch and audio latency** have not been measured by hand (checklist items 4 and 11).
- **The font in the APK** is the Arabic system font, because the app has no internet and Lalezar comes from Google Fonts. See the decision below.
- **The top of the screen in the app** shows a black band at the camera cutout (the content isn't drawn under the notch). It's normal, but drawing edge-to-edge would use the full height.
- **`npm audit`** reports 3 moderate advisories in `uuid` via `xcode`, which `@capacitor/cli` uses for iOS projects. They are dev-only and not shipped in the game or the APK. The suggested "fix" downgrades the CLI, so it was not applied.
- **The first benchmark tier of a run** shows a few hitches while the JIT and caches warm up. Later runs show 0–2 drops.
- **During this phase** a documentation edit was accidentally run as a shell command. It rebuilt and reinstalled the same debug APK with `-r` (the save was kept and verified: level 4, 540 coins) and changed nothing else.

## Decision for the owner: self-hosting the Lalezar font
- **Now:** Lalezar loads from Google Fonts. The APK has no internet, and an offline first launch of the web app has none either, so both show the Arabic system font in bold. That is readable, but less "royal".
- **Option A: self-host Lalezar.** Add the font file (~150 KB woff2) to the repo and the APK, plus its SIL Open Font License text.
  - Pros: the exact look everywhere, offline included; no Google request.
  - Con: **the first non-procedural file in the project**. This breaks the "no external asset files" rule, although for a font, not art.
- **Option B: keep the system fallback.** It follows the rule, but the look differs between online web and the app.
- **Option C: give the app internet** just for the font. Not recommended: a new permission and a Google request on every launch.

**Recommendation:** A, as a written exception to the rule, limited to the font with its license. Waiting for your decision.

## Suggestions for Phase E
- **Fix whatever the owner's checklist finds first** (feel, haptics strength, sounds, back button).
- **The meta loop:** castle decoration polish, daily rewards and streaks, the lives / "no lives" moment.
- **Content:** new levels, obstacles and goal types, special levels, a "hard level" marker.
- **Release:** a signed AAB, release build type (R8), store listing, privacy policy, closed testing.
- **Cleanup:** remove the Phase A A/B paths.
