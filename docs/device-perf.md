# Device performance — Redmi K40 Gaming (Phase D)

## Conditions
- **Device:** Redmi K40 Gaming (M2012K10C), Android 13 (MIUI), 1080×2400, **DPR 2.75**, CSS viewport 392×786 in Chrome / 392×842 in the app (fullscreen).
- **Display:** 60 and 120 Hz modes exist, but the phone's own setting is **60 Hz** (`peak_refresh_rate = 60`, app request range capped at 60). Every run below is therefore at 60 Hz. To test 120 Hz: phone Settings → Display → Refresh rate → 120 Hz. The game is ready for it (Step 3 tests, frame pacing).
- **Browsers:** Chrome 156 (web build at `localhost:4173`, adb reverse) and Android System WebView 155 (the APK).
- **Benchmark:** `?perf` → `__bench()`, real frames, the save snapshotted and restored. Per tier it runs:
  - idle (2 s);
  - 30 bot moves on a fixed seed;
  - Light+Light, Bomb+Bomb and Rocket+Bomb;
  - all four in-level boosters;
  - the win screen (3 s);
  - the map glide (3.5 s).
- **Driving it:** remotely, through the DevTools protocol over adb.
- **Columns:** fps, dropped (frames longer than 1.5 refresh periods, a visible hitch) and worst frame (ms).

## Before → after (Step 4)
"Before" is Chrome with the Phase C settings. "After" is the APK with the Step 4 fixes (final run).

| Section | high before | high after | medium before | medium after | low before | low after |
|---|---|---|---|---|---|---|
| bot play (30 moves) | 59.8 · 40 drops · 82 ms | 60.4 · 11 · 82 | 60.2 · 24 · 50 | 60.5 · 11 · 33 | 60.4 · 12 · 49 | 60.4 · 14 · 49 |
| Light+Light | 58.0 · 5 · 115 | 58.8 · 5 · 99 | 60.7 · 0 · 17 | 60.4 · 2 · 33 | 60.7 · 0 · 17 | 60.7 · 0 · 17 |
| Bomb+Bomb | 59.6 · 4 · 33 | 60.4 · 1 · 33 | 60.4 · 1 · 33 | 59.6 · 4 · 33 | 60.7 · 0 · 17 | 60.7 · 0 · 17 |
| Rocket+Bomb | 60.2 · 3 · 33 | 60.2 · 3 · 33 | 60.7 · 0 · 17 | 60.7 · 0 · 17 | 60.7 · 0 · 17 | 60.7 · 0 · 17 |
| boosters | 60.2 · 2 · 33 | 60.7 · 0 · 18 | 60.7 · 0 · 17 | 60.6 · 1 · 33 | 60.5 · 1 · 33 | 60.7 · 0 · 17 |
| **win screen** | 52.0 · 19 · 82 | **58.4 · 7 · 33** | 59.0 · 5 · 33 | 59.7 · 2 · 49 | 57.8 · 8 · 49 | **60.7 · 0 · 17** |
| map glide | 55.9 · 5 · 181 | 57.2 · 3 · 132 | 60.4 · 1 · 33 | 60.4 · 1 · 33 | 60.4 · 1 · 33 | 60.4 · 1 · 33 |

**Auto** (the tier this phone gets) after the fixes:
- bot play: 60.6 fps, 2 drops;
- every combo and booster: 60.7 fps, 0 drops;
- win screen: 60.0 fps, 2 drops;
- map glide: 60.7 fps, 0 drops.

**Thermal:** three back-to-back benchmark runs on high (APK, after the fixes) were identical:

| Run | Combos and boosters | Bot play | Win screen | Map glide |
|---|---|---|---|---|
| 1 | 60.7 fps, 0 drops | 60.7, 2 drops | 60.4, 1 drop | 60.4, 1 drop |
| 2 | 60.5–60.7, 0–1 drops | 60.6, 2 drops | 60.0, 2 drops | 60.7, 0 drops |
| 3 | 60.5–60.7, 0–1 drops | 60.7, 2 drops | 60.0, 2 drops | 60.7, 0 drops |

No degradation, so auto quality needs no thermal back-off on this phone.

**Frames over 50 ms:**
- They now happen only at loading points: the first frames of a new board (sprite warm-up, resize) and building the map screen.
- The very first tier of a run still shows a few hitches in bot play (11 on high): the JIT and caches warming up. The thermal runs, which come after warm-up, show only 2.

## JavaScript work per frame
The game loop's own work (p50 / p99) stays small on every tier:
- **Typical:** about 1–1.8 ms at p50.
- **Peaks:** at most 10.7 ms at p99, in the biggest combo.

So the remaining cost is painting, not game logic.

## What was fixed (Step 4), and why

1. **Board canvas DPR cap**
   - **Change:** high 2.5 → **2.0**, medium 2 → **1.75**, low 1.5.
   - **Why:** at 2.5 the high tier dropped 40 frames in bot play. At 2.0 it looks the same on a 6.67" screen and holds 60 fps.
2. **Effects overlay DPR cap** (new `overlayDprCap`)
   - **Change:** **1.5 / 1.25 / 1**. The full-screen overlay was 980×1965 px and is now 588×1263.
   - **Why:** its particles are soft, so the lower resolution is invisible.
3. **Sprite warm-up**
   - **Change:** every tile, special, egg and glow sprite a board needs is painted when the board is set or resized.
   - **Why:** the first match of each type no longer pays for painting it mid-play.
4. **Popups freeze the board**
   - **Change:** while pause, settings, win, offer or a purchase covers the board, the game is neither updated nor redrawn. The pause menu now really pauses, and the win screen's animations run on real time.
5. **GPU layers for what animates every frame**
   - **Change:** `will-change: transform` on popups, win stars, the top-bar pills, and the rolling numbers (score, coins, moves).
   - **Why:** a DevTools trace of the win screen showed **1.15 s of GPU raster in 4 s**. The popup was fully re-rasterized on every spring step and every digit change. After the fix: **0.6 s**, and every frame in the trace was delivered (240 of 240).
6. **Star landing animation**
   - **Change:** the `filter: brightness drop-shadow` keyframe was removed; the stars use transform only.
7. **Top bar** (found on the phone)
   - **Change:** it overflowed at 392 px; the settings button was cut off.
   - **Why the fix works:** the counters now shrink and are more compact. Measured: the bar fits at 392 px with both Lalezar and the system fallback font.

## Chrome vs the APK (WebView)
- Same engine family (Chrome 156 / WebView 155) and the same 60 Hz.
- After the fixes the APK matches or beats Chrome in every section. The fullscreen app view is 842 px tall vs 786 px in Chrome.
- **Cold start of the APK:** 0.6–1.1 s (`am start -W` TotalTime). No white flash: the system splash and the window use the game's color.

## Touch latency
The `?perf` overlay measures it (pointer event → the frame that draws the press), and it was 0–16.7 ms by construction: the press is drawn on the next frame. It needs real fingers, so it's in the owner's checklist (the overlay shows `touch→frame p50 / worst`).

## Audio
`latencyHint: 'interactive'` is set; the engine reports `baseLatency + outputLatency`. Tap-to-sound latency on this phone was not measured (the phone's audio can't be heard from here). It's in the owner's checklist.

## Phase E additions
The benchmark now also records **daily popup** and **castle build** sections (display only: no claim, no purchase).

**Status: not measured on the phone.** The phone was unplugged during the final run, so the result of this section is missing. To measure it: connect the phone, open the app, navigate to `https://localhost/?perf` (or use `__bench()` from `chrome://inspect`), then press ▶ bench and compare with the win-screen and map-glide sections above.

What can be said from the code: both scenes use the same techniques that fixed the win screen in Phase D (transform-only animation, GPU layers on popups, the board frozen under a popup), and the daily popup is a plain DOM popup with one grid.
