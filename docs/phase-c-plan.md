# Crown Cascade — Phase C plan: clarity, first session and the loop around a level

Branch: `phase-c-clarity-loop` from `phase-b-motion-sound` (73afce0).

## Baseline (Step 0)

- **Tests:** 82 passing in 12 files. `tsc` is clean.
- **Build:** `index.js` 204.58 kB (66.37 kB gzip), CSS 13.99 kB (4.03 kB gzip), HTML 3.73 kB.
- **Performance:**
  - CPU timing in the in-app preview pane is too noisy today to compare. The same 7-round median moved 0.27–0.65 ms for "high idle" between three runs, because the pane is often a background page. The Phase B report numbers came from a quieter session.
  - Phase C therefore uses a deterministic work metric: `drawImage` calls and drawn area per frame, counted by patching `CanvasRenderingContext2D.prototype.drawImage`. Conditions: debug sandbox, 420×820 viewport, DPR 2, frames stepped by hand.
  - CPU medians are still reported, as a secondary number.

| Scenario | draw calls / frame | drawn area / frame (k css-px²) |
|---|---|---|
| High, idle (600 frames = 10 s) | 82.2 | 270.1 |
| High, Light+Light | 206.6 | 162.0 |
| High, Bomb+Bomb | 181.7 | 233.3 |
| High, Rocket+Bomb | 247.3 | 290.4 |
| Low, idle (10 s) | 76.1 | 262.3 |
| Low, Light+Light | 92.2 | 155.9 |
| Low, Bomb+Bomb | 94.6 | 211.4 |
| Low, Rocket+Bomb | 109.8 | 254.0 |

## What already exists (Phase C polishes it rather than building from zero)

- **Boosters, coins and inventory:**
  - In-level boosters: hammer, arrow (row), cannon (column), shuffle.
  - Pre-level boosters: rocket, bomb, light ball.
  - Inventory, coins, prices and unlock levels live in `economy.ts` and the save (v2).
  - The in-level instructions are a DOM text banner over the board area. This breaks the "no words during play" rule and is replaced in Step 6.
- **+5 moves offer:** part of the lose popup, at a fixed price of 100.
- **Hint:** `Board.findHint()` after `FEEL.hint.after` = 5 s. The two tiles pulse in scale, nudge toward each other, and get an additive glow.
- **First-time explanations:** modal popups with text. Boosters use `seenTips` and obstacles use `seenObstacles`.
- **Map:**
  - DOM buttons on a zig-zag. The current node uses a `glow` keyframe (a white flare).
  - It scrolls to the current node instantly.
  - After a win, the game returns to **home**, not the map.

## Shine audit

Searched `src/` for glint, shine, sheen, sparkle, twinkle, gleam, shimmer, specular, highlight, flash and star. The idle personality code, the sprite cache, art, emitters, overlay and CSS keyframes were also read.

### Removed in Step 1 (idle or periodic shine on tiles and objects)

| # | Where | What | Trigger | Keys |
|---|---|---|---|---|
| 1 | `render.ts` `idleShine()`, `shineIn`, `TileView.shine`, the shine branch of `drawGlows` | A random resting tile flashes a white additive glare | Idle, every ~1.4 s | `FEEL.idle.shineEvery`, `FEEL.idle.shineTime` |
| 2 | `render.ts` `idleDetail()` case `'glint'` | Gem tiles start that same glare | Idle detail of color 4, every ~5.5 s per tile | `FEEL.tiles.idle[4] = 'glint'` |
| 3 | `render.ts` `drawGlows()` special branch | Every special pulses an additive halo (sin 4 rad/s) | Special idle, constant | none (hard-coded 0.18 / 0.35 + 0.14 pulse) |
| 4 | `render.ts` `drawGlows()` hint branch | The hinted pair pulses an additive halo | Hint | `FEEL.hint.pulse`, `pulseSpeed` (the pulse also scales the tiles) |
| 5 | `render.ts` `drawPiece()` bomb branch, `art.ts` `drawFuseSpark()`, `drawBomb(spark)` | The fuse tip is a flickering, spinning star (sin 25 rad/s) | Special idle, constant | none |
| 6 | `art.ts` `drawLight()` | Four twinkle stars orbit the light ball (baked into the sprite, spun with it) | Special idle, constant | none |
| 7 | `art.ts` `drawEgg(twinkle)` | A twinkle star on the golden egg (static in sprites, animated via `drawTile(time)`) | Item idle | none |
| 8 | `style.css` `.map-node.current` → `@keyframes glow` | The current map node flares with a white box-shadow | Map idle | none |
| 9 | `style.css` `.tip-icon` → `@keyframes glow` | The obstacle tip icon flares | Tip popup idle | none |

- **No other sources found.** No idle tile emits particles, and there is no shine on spawn, landing or hover. The only press response is the press glow (kept, see below).
- **Settings and tuning:** neither `TUNABLES`, `PRESETS` nor `crown-cascade-settings-v1` holds a shine key. Nothing persisted needs migrating.
- **Defensive handling anyway:** `importTuning` already ignores unknown paths, and a test will pin that old exports carrying `idle.shineEvery` / `idle.shineTime` still load. The settings loader reads only known fields, and a test will pin that a settings blob with extra old keys still loads.

### Kept on purpose

**Feedback for the player's own actions.** These are reactions, not idle shine:
- Press glow when a finger is down.
- The selected-tile outline: it marks the player's own selection. It is calmed in Step 2 so it no longer blinks.
- Match sparkles and pops, including the star tile's dissolve.
- The special-creation flash and ring.
- Bonus-conversion sparkles, light-ball beam sparkles, and ripple wavefront sparkles.
- The bomb afterglow; chest, egg, ice and carpet effects.
- The cascade board glow, rays and vignette; the win celebration and fireworks.
- Goal arrival bursts.

**Static shading baked into sprites.** These never change over time:
- Body gradients and outlines.
- The fixed highlight ellipse on tiles, the egg and the bomb.
- The light ball's static halo and core.

The light ball's rainbow body still rotates. That is motion, not shine, and it is slowed in Step 2.

**HUD state signals:**
- The last-move pulse on the moves counter.
- The low-moves color.

These carry game state, so they stay inside the attention budget.

## Plan for Steps 1–11

1. **Remove shine.** Delete items 1–9:
   - Code, fields, `FEEL` keys and the `twinkle`/`spark` parameters.
   - Gem idle becomes a small tilt ("rock"). Star idle is renamed from "twinkle" to "spin", motion only.
   - The bomb gets a static ember baked into its sprite.
   - The map node pulse becomes a soft scale.
   - Tests: an idle 10 s run with every tile type, obstacle and special adds no particles and no tweens, and nothing alpha-pulses; the sprite cache has no shine variants; old tuning exports and old settings still load.
   - New debug view: **Idle board**, a board with all six tile types, every special, the egg and every obstacle.
2. **Calm board.**
   - Lower and stagger the idle details: longer period, smaller amplitude, and at most `FEEL.idle.maxActive` (a share of tiles) at once.
   - Specials: slower breathing, and a slower propeller and light-ball spin.
   - The selected outline stops blinking.
   - Reduced motion: no idle motion at all.
   - An idle-motion A/B switch in debug (`settings.idleAB`, not persisted).
3. **Readability.**
   - Grayscale check of the six silhouettes: heart, drop, leaf, star, gem, flower. Adjust any pair that reads too close.
   - A colorblind mode in settings (`colorblind`, default off). It adds an inner symbol baked into the sprite cache, as a separate sprite index built only when enabled.
   - Debug views: grayscale, protanopia, deuteranopia and tritanopia (CSS SVG color-matrix filters on the board stack).
   - Contrast check of obstacle layers.
4. **Hint.**
   - Rework the existing hint: no glow, no scale pulse. The two tiles nudge toward each other and back, then rest for `FEEL.hint.every` seconds.
   - Move choice: a pure, deterministic `chooseHint(board)` that prefers specials and then goals, with stable tie-breaking. It is read-only: the trial swaps are undone.
   - The hint cancels on press or drag, not only on tap, and never shows during playback.
   - Reduced motion: a static soft outline instead.
5. **Onboarding.**
   - `src/tutorial.ts`: scripts, plus a step machine that locks input to the shown move.
   - Visuals: a spotlight mask, an animated hand and a one-line caption panel placed above the boosters, outside the board.
   - Scripted first levels: swap and goal counter (L1), rocket (L2), bomb (L5), propeller (L7) and light ball (L8). A combo plays the first time two specials sit next to each other.
   - Obstacle and goal intros: replace the text modals with spotlight demos on the first level each one appears in.
   - Guaranteeing a scripted move without editing level data: the level's seed is searched deterministically (`seed, seed+1, …`) until the generated board offers the move the script needs. Level layouts, colors, goals and moves stay untouched.
   - Save v3: a `tutorials: string[]` field. The migration marks as seen every level script below the player's current level and every obstacle in `seenObstacles`, so existing players never see a beginner tutorial.
   - A "Replay tutorials" button in settings.
6. **Boosters.**
   - A new `booster` `MoveEvent` that carries the booster kind and target before the resulting passes. The renderer plays a distinct activation for each booster (hammer strike, arrow sweep, cannon shot, shuffle swirl), each with its own new sound in `soundsB`.
   - Targeting state: the board dims slightly; valid targets lift on touch; tapping the booster again cancels.
   - The text banner is replaced by an icon plus a short caption in the tutorial panel, outside the board.
   - Pre-level boosters: the rocket's direction comes from the board's RNG, not `Math.random`.
   - The first unlock of each booster plays through the Step 5 tutorial system, on the tray.
   - The economy and inventory already exist in the save, so no save change is expected. A config-only price list may be added.
   - Tests: the events of every booster, determinism, and the balance test without boosters.
7. **Out of moves.**
   - An "almost!" beat: the board calms and the remaining goal icons gather. There is no board text.
   - Then the offer popup, with the goals still visible behind it.
   - The price escalates within a level via `ECONOMY.extraMovesPrices`, whose first value stays 100.
   - When the player can't afford it, the popup says so clearly and the give-up path is always available.
   - Declining plays the Phase B lose sound and sequence, then the lose popup.
   - Tests: continuing keeps the exact board, score and goals; price escalation.
8. **Map.**
   - A procedural path canvas (cached; it redraws only on resize or unlock), with clear node states and a gentle pulse on the current node.
   - A smooth scroll to the current level.
   - After a win, return to the map: the stars land on the node, the path draws to the next node, and the node unlocks with a sound.
9. **Haptics and sound:** patterns, categories and sound-board entries for every new sound.
10. **Performance pass:**
    - Repeat the draw metric and CPU medians against this baseline.
    - Run the 166-move stress test plus a booster stress test.
    - Check that no new per-frame allocations were added, and audit reduced motion.
11. **Tests and report:** `docs/phase-c-report.md` and the Arabic summary.

## Risks

- **`main.ts` keeps growing (~1 k lines).** New UI goes into its own modules (`tutorial.ts`, `map.ts`) where it is cleanly separable.
- **Tutorial input locking** must never trap the player. Every tutorial has a skip button, and a watchdog unlocks input if the script's target move disappears (for example after a shuffle).
- **Seed search for scripted boards** must stay bounded: at most 200 seeds, falling back to a plain hint-style demo. It runs at level start only.
- **The preview pane often doesn't run `requestAnimationFrame`.** Visual checks step frames by hand through `window.__cc`, as in Phase B.
- **Save v3 migration** must never lose progress. It is purely additive and tested with v1, v2 and corrupted documents.
