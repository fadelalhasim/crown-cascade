# Crown Cascade — Phase B plan: motion, animation and sound polish

Branch: `phase-b-motion-sound` (from `phase-a-game-feel`). Logic, levels, balance, economy and save format stay untouched.

## 1. Where the praise text lives, and how it gets removed

| Place | What | Plan |
|---|---|---|
| `src/feel/feelConfig.ts` | `praise` section: 5 tiers (text, fill, stroke, size), plus `hold`, `enter`, `tilt`, `repeatGap` | Delete the tiers and `repeatGap`. The entrance timings move to a new `banner` section, used only by "Level complete!" |
| `src/render.ts` | `praise()`, `praiseNow`, `moveTier`, `praisedAt`; triggered on cascades ≥ 2 in `playPass` and on every combo in `comboImpact`; drawn by `drawPraise` | Delete the trigger points and per-move tracking. `praiseNow` becomes `banner` and is set only by `bigText()` (Level complete) |
| `src/audio.ts` | `praise(tier)` chord | Delete it. Its role moves to the cascade melody in Step 7 |
| `src/feel/settings.ts` | `feature.praise` toggle | Delete it. Old stored settings are read field by field, so unknown keys are already ignored (a test will prove it) |
| `src/debug.ts` | "praise" feature toggle | Delete it |
| Docs | `phase-a-report.md`, `game-feel-audit.md` | Phase A docs stay as history. The Phase B report records the removal |
| Other words on the board during play (DOM `#banner`) | "Treasure chest! 🪙 15+" on chest open | Delete it. The coin float and the coin burst already say it without words |
| | "No moves… shuffle!" | Replace with a wordless swirl and whoosh played over the shuffle |
| | Booster instructions ("tap a row…") and "unlocks at level N" | Keep. They are instructions the player asks for by tapping a booster, not rewards. I'll note this in the report |

## 2. Honest list: what feels stiff or flat today

### Motion
1. **Every settle is an ease-out-back curve.** It overshoots once and stops dead, with no damped wobble, so there's no weight.
2. **Identical timing for every tile.** Same fall gravity and same squash; the only variation is the stagger formula, so long cascades look mechanical.
3. **Swaps start instantly** with no anticipation and no stretch along the path. The arc is there, but tiles keep a constant shape.
4. **The invalid swap is a flat sideways shake** after the bounce. It reads as an error rather than a playful "nope".
5. **The drag** follows the finger with a fixed rubber band, with no tilt and no spring smoothing.
6. **All five tile colors pop the same way** (swell, then shards, sparkles, flash and ring). They all idle with the same shine.
7. **A landing only squashes the landing tile.** Neighbors don't react, so the board feels like separate stickers.
8. **The bomb pushes neighbors, but nothing else does.** Light ball and combos have no physical ripple. The rocket only has camera recoil.
9. **Special creation is a flash and a pop.** The surrounding tiles don't react.
10. **Praise text** interrupts the action and covers the board. Floating score numbers are fairly big (up to 4 per pass).
11. **The propeller flies a smooth bezier** with no banking or wobble, so it feels like it's on rails.
12. **Combo hit-stop can reach 90 ms**, and the full-board flash on big combos is strong. Together they can feel laggy.
13. **Win-screen timing uses real time**, so slow motion doesn't apply. Goal flights aim at a fixed point.

### Audio
1. **Every pitched sound is a raw sine or triangle oscillator** with an exponential decay, so they share the same "beep" character. There's no FM, pluck or body resonance.
2. **Match pops are identical for every color.** The cascade is one note stepping up the scale, a ladder rather than a melody, and it never resolves.
3. **Noise layers** (crate crack, rocket, ice) use bright high-pass noise. They get harsh and tiring when many hits stack up.
4. **Landing ticks fire very often**, still noticeable after an hour. Swaps always sound the same, with no round-robin.
5. **No stereo** and no per-category gain staging. Everything goes into one sfx bus at similar levels.
6. **Music is one 4-bar loop per track** (about 10 s), repetitive after a minute. There are no adaptive layers, the track switch is a hard cut, and there are no music or sound volume sliders.
7. **Hit-stop has no audio cue.** The music is only ducked, never filtered.

## 3. Design direction and how it maps to the existing systems

| Direction | Implementation |
|---|---|
| **Springs for follow-through.** One reusable damped spring (stiffness, damping, mass 1; semi-implicit Euler with a fixed sub-step), used for settle wobble, neighbor jiggle, drag smoothing, HUD and UI bounce, and the board ripple | New `src/feel/spring.ts`, plus a pooled "spring channels" list in the renderer (ox/oy/sx/sy per tile), stepped in `update()` without allocation |
| **Anticipation → arc → stretch → squash → wobble** on every swap | `animSwap` gets a phased motion: compress (40 ms) → arc with stretch along velocity (scaleX × scaleY = 1) → arrival squash → spring settle |
| **Deterministic variation** (±5–10%) from a hash of the tile id and position | New `src/feel/vary.ts` (pure, seeded, testable). No `Math.random` in timing |
| **Tile personality** | Per-color profile in `feelConfig.tiles`: pop style (spin-burst, split halves, soft puff, crisp shatter, sparkle dissolve, petal scatter), idle detail, sound timbre. `Emitters` gets the matching pop styles |
| **Board reactions replace praise** | Cascade energy (0–1, set by chain length and decaying about 600 ms after settle) drives warm frame glow, particle size and count, and light rays behind the board from ×6. Shock ripple through the spring channels; neighbors lean in when a special is born; last-moves vignette. All read quality tier and reduced motion |
| **Weight per special** | Rocket sharp (motion-blur sprites, per-tile zip), bomb heavy (longer anticipation, slow smoke), propeller playful (wobble and banking), light ball magical (beams on the music's 16th-note grid, closing chord) |
| **One musical palette** | The whole game in C major pentatonic, with an `audio/` toolkit: ADSR with curves, pitch envelope, 2-operator FM voice, filtered noise voice, Karplus-Strong pluck, resonant body. Every important sound has transient, body and tail layers. Category gains (ui, board, specials, rewards, music), column panning (±0.3), round-robin variation |
| **Cascade melody** | A fixed 8-note ascending phrase over the scale; ×8 and up resolves to a chord. Tested so notes stay in the scale |
| **Adaptive music** | Three tracks with 2–3 sections each; a cascade layer (arpeggio and hats) and a tension layer (moves ≤ 3) fade in and out; crossfade between tracks; tempo exposed for syncing; music and sound sliders in Settings |
| **Live tuning** | A debug panel with sliders bound straight to `FEEL` values (it's mutable at runtime), JSON export/import, Snappy/Balanced/Bouncy presets saved in the settings key, a sound board, and A/B switches (Phase A vs B motion, and for audio) |

## 4. Steps
| Step | Content |
|---|---|
| 1 | Remove praise text and other wordy banners during play |
| 2 | Tuning tools: sliders, presets, export/import, sound board, A/B |
| 3 | Animation principles: spring helper, anticipation, stretch, wobble, neighbor jiggle, seeded variation, drag tilt, playful refusal |
| 4 | Tile personality: pops, idle details, per-type timbres |
| 5 | Board reactions: ripple, cascade energy, special birth, goal slot springs, last-moves vignette |
| 6 | Specials and combos polish, plus smaller floating numbers |
| 7 | Sound design overhaul |
| 8 | Music: sections, adaptive layers, crossfades, tempo sync, volume sliders |
| 9 | Win/lose on the game clock, goal flights re-target every frame, UI springs, stall diagnostics |
| 10 | Performance against the Phase A numbers, reduced-motion pass, audio voice check |
| 11 | Tests, `docs/phase-b-report.md`, Arabic summary |
