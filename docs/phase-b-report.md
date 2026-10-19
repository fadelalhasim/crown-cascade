# Crown Cascade: Phase B report (motion, animation and sound polish)

Branch: `phase-b-motion-sound`, 12 commits on top of `phase-a-game-feel`, not merged and not pushed. Rules, levels, balance, economy and the save format are unchanged. The balance bot still passes. Everything is still generated in code, with no new dependencies.

**Tests:** 82 passing in 12 files. The build has no TypeScript errors or warnings.

## What changed

### 1. Praise text removed (Step 1)
- **Removed:** the five praise tiers (config, triggers on cascades and combos, drawing, the praise chord, the settings and debug toggles).
- **Also removed during play:**
  - The chest banner. The "+15 🪙" float and the coin burst replace it.
  - The "no moves" banner. A wordless swirl and whoosh replace it.
- **The only text left on the board:** floating numbers, and "Level complete!" after the goals are done.
- **Kept on purpose:** booster instructions, which appear only when the player taps a booster.
- **Test:** the real renderer plays 4 levels × 30 moves through a fake DOM, and every string it draws is checked. Only digits, "+15 🪙" and the ★ inside the coin sprite appear.

### 2. Live tuning tools (Step 2): debug menu, 🛠 or `?debug`
- **15 sliders bound straight to `FEEL`:**
  - Motion: swap duration, swap anticipation, settle spring stiffness and damping, fall gravity, column stagger, row stagger, landing squash, pop scale.
  - Strength: particle density, shake strength, hit-stop length, zoom punch.
  - Volume: sound and music.
- **Presets:** Snappy / Balanced / Bouncy, remembered in the settings key.
- **Copy current / Load pasted / Reset to defaults** as JSON. Values are clamped, and unknown keys are ignored.
- **A/B switches:** motion Phase A↔B and audio Phase A↔B. The audio switch also moves the playing track.
- **Sound board:** every sound effect (44), plus cascade ×1…×8 and the three music tracks.

### 3. Animation principles (Step 3)
- **`feel/spring.ts`:** a damped spring (stable sub-stepped integration, allocation-free).
- **`feel/vary.ts`:** deterministic hash-based variation. There is no `Math.random` in any timing, so a replay looks identical (tested).
- **Spring channels per tile:**
  - Shape wobble (sx/sy).
  - Sympathetic jiggle offset.
  - Drag offset.
  - All stepped each frame with no allocation.
- **Swap:** anticipation (40 ms lean and squash toward each other) → arc travel stretching along the path (scaleX × scaleY = 1) → arrival squash → spring wobble. The duration varies ±6% per pair.
- **Invalid swap:** a playful refusal. The tiles rush in, bump (squash and twist), and spring back home with recoil.
- **Drag:** spring-smoothed follow with a lean into the drag; on release it springs home.
- **Landing:** a squash scaled by the fall height and varied per tile, a spring wobble, and the neighbors jiggle by 1–2 px. Gravity varies ±8% and stagger ±10% per tile.

### 4. Tile personality (Step 4)
Every pop takes 220 ms or less, with the same overall strength.

| Tile | Pop | Idle detail | Sound (on its own chord tone) |
|---|---|---|---|
| Heart | Puffs up softly | Heartbeat | Soft round tone |
| Drop | Splashes flat (droplets and a ripple) | Bob | "Plip" with a falling pitch |
| Leaf | Spins into leaves | Sway | Wooden pluck (Karplus-Strong) |
| Star | Dissolves into rising sparkles | Twinkle | FM bell |
| Gem | Crisp shatter | Glint | FM glass |
| Flower | Splits into two tumbling halves plus petals | Turn | FM chime |

A mixed match sounds like a chord. The idle details are rare (about 0.7 s every 5.5 s per tile, with a different phase for each tile).

### 5. Board reactions instead of words (Step 5)
- **Shock ripple:** bombs, combos and the light ball send a wavefront out at 22 cells/s. Each tile it passes gets an outward kick with distance falloff, and its spring swings it back.
- **Cascade energy:**
  - It is set by the chain length and by combos.
  - It drives a warm frame glow (subtle at ×2, clear at ×5+), bigger and more numerous particles, and rotating light rays behind the board from about ×6.
  - It calms down within about 0.6 s after the board settles.
  - The glow, rays and vignette are DOM layers, animated by the compositor.
- **New special:** the surrounding tiles lean in for a moment.
- **Goal slots:** they bounce on a spring for each arrival, and a bigger burst with a distinct fanfare plays when a goal completes.
- **Last moves (≤ 3):** a dark vignette eases in over the board, and the moves counter pulses.
- **Scaling:** low quality has no ripple and no rays. Reduced motion keeps only the glow.

### 6. Specials and combos (Step 6)
- **Rocket:** a sharp 60 ms wind-up, motion-blur copies behind each head, and a "zip" sound per tile.
- **Bomb:** a heavy 120 ms wind-up, a ripple, a lingering scorch afterglow and smoke.
- **Propeller:** wobbles and banks into its turn.
- **Light ball:** the beams fire on the music grid (16th, 32nd or 64th notes, whichever fits in 1 s). The pops are re-timed to match (presentation only), and the last beam lands with a chord.
- **Combos:**
  - A lighter hit-stop (35–70 ms).
  - A small camera recoil right after the hit, in a stable direction per combo.
  - A spectacle cap that compresses any pass longer than 0.85 s (all its delays and effect speeds together).
  - Measured spectacles last 0.47–1.48 s.
- **Floating numbers:** smaller (×0.72), softer, faster (0.6 s), and they start above the action. At most 2 appear per pass, and big cascades merge into one.

### 7. Sound design (Step 7): `src/audio/`
- **`engine.ts`:**
  - Category buses (ui, board, special, reward, music) with gain staging.
  - On the effects bus: a 70 Hz highpass and a −5 dB shelf at 7 kHz.
  - A limiter, a generated reverb, and a low-pass "dip" on the music during hit-stop.
  - A voice limiter.
  - Building blocks: ADSR with curve control, pitch envelopes, two-operator FM, filtered noise with an envelope, a cached Karplus-Strong pluck, and a resonant body.
- **`scale.ts`:**
  - A single palette, C major pentatonic.
  - The cascade melody, a rising phrase with turns that resolves with a chord from the 8th step.
  - Each tile's chord tone.
- **`soundsB.ts`:**
  - Every sound effect was redesigned as transient + body + tail.
  - The frequent sounds are quiet, short and varied (round-robin variants plus ±3–5% variation).
  - Bright layers are low-passed.
  - Board sounds pan by column (±0.3).
- **`soundsA.ts` / `musicA.ts`:** Phase A is kept as it was for the A/B switch.

### 8. Music (Step 8)
- **Three tracks:**

| Track | Tempo | Form |
|---|---|---|
| Home | 84 bpm | A B A C |
| Map | 100 bpm | A A B C |
| Level | 112 bpm | A B A C |

- Each track has three 4-bar sections played in its form.
- **Instruments:** a soft FM lead (kept low on the level track so the effects lead), a warm pad, a plucked bass, and light kick, snare and hat. The level track has a section with no lead, to give the ear a rest.
- **Adaptive layers on the level track:** a cascade arpeggio with shaker follows the cascade energy, and a tension pulse plays when moves are ≤ 3.
- **Track switching:** a 0.8 s crossfade.
- **Tempo:** exposed (`bpm`, `toGrid`) so effects can sync to it.
- **Optional:** quantizing combo stingers to the next 16th note (`FEEL.audio.quantize`, off by default, never more than 40 ms).
- **Settings:** new music and sound volume sliders, stored in the settings key.

### 9. Win/lose and interface (Step 9)
- **Known issues from Phase A, now fixed:**
  - The win screen runs on game time (`feel/timeline.ts`), so slow motion and hit-stop apply.
  - Goal and coin flights re-target their slot every frame.
- **Win screen:**
  - Stars land with a spring and a chord that builds from 1 star to 3.
  - Coins arc into the total with a "clink" for each one.
  - Fireworks fall on the music beat.
- **Lose screen:** stays calm, with a warm, gentle sound.
- **Springs throughout the interface:** buttons bounce back from their pressed size, popups spring open, counters and goal slots bounce, and the current level on the map springs in.
- **The Phase A playback hang:**
  - It never reproduced, including a 166-move random-timing stress across 6 levels.
  - Diagnostics added: if the watchdog ever fires, it prints the last 30 playback steps (event, tweens, motions, falls, waits).
  - Waits on cleared motions are now released, which removes one class of possible hang.

## How to try and hear everything
1. Open the game with `?debug` (or in dev) and tap 🛠.
2. **Effects sandbox:** one button per special, combo and obstacle. Set **Time scale** to 0.25× to watch the anticipation, squash, wobble and ripple.
3. **Motion presets:** compare Snappy, Balanced and Bouncy. **A/B compare** switches between Phase A and Phase B.
4. **Sound board:** every sound effect alone, including the mixed match (chord), creating each special, crate hit vs break, ice crack vs shatter, and stars 1/2/3.
5. **Cascade ×1…×8:** hear the melody climb and resolve at ×8.
6. **Music:** home / map / play. In a level, long chains bring in the arpeggio layer, and the last 3 moves bring in the pulse.
7. **Live tuning:** move the sliders and copy the JSON to send the values you like.

## New tunable values (`src/feel/feelConfig.ts`)
| Section | Values |
|---|---|
| `scale` | `particles`, `shake`, `hitStop`, `punch` (global strength multipliers) |
| `spring` | `settle`, `jiggle`, `drag`, `ripple`, `ui` → `{ stiffness, damping }` |
| `swap` | `anticipation`, `anticipationSquash`, `stretch` (plus the existing values) |
| `land` | `squash` (one volume-preserving value) |
| `tiles` | `pop[]`, `idle[]`, `chordStep[]`, `timbre[]`, `idleEvery`, `idleTime` |
| `react` | `rippleSpeed`, `rippleKick`, `rippleReach`, `energyFull`, `energyRise`, `energyCalm`, `raysFrom`, `birthLean`, `tensionAt`, `vignette`, `spectacleCap` |
| `rocket` | `windUp` (60 ms), `blurCopies`, `blurGap` |
| `bomb` | `windUp` (120 ms), `afterglow` |
| `propeller` | `wobble`, `bank` |
| `light` | `volleyMax` |
| `combos.*` | `recoil`, plus lighter `hitStop` values |
| `score` | `floatScale`, `floatAlpha`, `maxFloats` |
| `audio` | `quantize`, `maxQuantizeDelay` |
| `banner` | `enter`, `tilt` (Level complete only) |

Also tunable outside `feelConfig`:
- Per-sound cooldowns and voice limits: `RULES` in `src/audio.ts`.
- Music content: `TRACKS_B` in `src/audio/musicB.ts`.
- Scale and cascade melody: `src/audio/scale.ts`.

## Performance: Phase B vs Phase A
**Conditions:**
- The final Phase A build and Phase B were measured in the same session and environment (420×820, DPR 2).
- Frames were stepped by hand in the sandbox.
- Pixels were counted per `drawImage`.
- CPU time is the `frame()` call itself, as the median of 7 rounds.

| Scenario | Pixels per frame A → B (MP) | Draw calls A → B | CPU per frame A → B (ms) |
|---|---|---|---|
| High, idle | 1.96 → 1.06 | 75 → 85 | 0.126 → 0.133–0.14 |
| High, Light+Light | 1.12 → 0.66 | 218 → 212 | 0.467 → 0.426–0.458 |
| High, Bomb+Bomb | 1.64 → 1.05 | 226 → 211 | 0.423 → 0.387–0.392 |
| High, Rocket+Bomb | 1.92 → 1.39 | 338 → 350 | 0.563 → 0.591–0.62 |
| Low, idle | 1.11 → 0.58 | 76 → 75 | 0.129 → 0.131 |
| Low, Light+Light | 0.61 → 0.36 | 99 → 96 | 0.283 → 0.209 |
| Low, Bomb+Bomb | 0.88 → 0.53 | 114 → 109 | 0.251 → 0.211 |
| Low, Rocket+Bomb | 1.06 → 0.66 | 167 → 159 | 0.287 → 0.227 |

### What made Phase B cheaper despite the extra effects
- Glow, rays and vignette are DOM layers.
- Plain tiles use a tighter sprite box (1.2 cells instead of 1.7).
- `matchMedia` is no longer called every frame.
- The ripple is a wavefront without timers.
- Rotated pieces use a single `setTransform`.
- Low quality drops the ripple and idle details and uses lighter pops.

### Other checks
- **Audio:** the voices peaked at 13 (the limit is 30) over four large combos, with no errors.
- **Reduced motion:** confirmed no shake, zoom, ripple or jiggle, with a particle cap of 600.

## Remaining known issues
- **Not seen or heard live on a real device.** I checked motion through stepped frames and small screenshots in a preview pane, and audio through code paths, voice counts and error checks (I can't hear the output). Please judge them yourself; see the checklist.
- **Real FPS on a phone is not measured.** Use `?debug` → Stress test on a mid-range Android phone.
- **Rocket+Bomb on high costs +5% to +10% CPU, inside the noise range between runs.** Its pixels are 28% lower.
- **Booster instruction banners are still text.** They appear only on request.
- **The light ball's tempo re-timing applies to the plain light ball only,** not to light + special (that one has its own conversion schedule).
- **The Phase A sounds and music are still in the code for A/B.** Once you're happy with Phase B they can be removed to make the code smaller.
- **The debug menu is in English** (it's a development tool).
