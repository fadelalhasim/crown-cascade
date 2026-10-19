# Crown Cascade: game-feel audit and Phase A plan

## 1. How it works today

### Loop
`main.ts` runs one `requestAnimationFrame` loop:

- `dt` is clamped to 50 ms.
- Each frame calls `game.update(dt)` (the hint timer) and `renderer.frame(dt)`.
- There is no time scale, no camera and no quality setting.
- When no level is open, the loop renders nothing.

### Rendering (`render.ts`, about 1,100 lines)
**Drawing functions.** The top of the file holds the art: `drawPiece`, `drawRocket`, `drawBomb`, `drawPropeller`, `drawLight`, `drawEgg`, `drawIce`, `drawBox`, `drawGrass`, `drawCarpet` and `drawChest`. They build paths and gradients from scratch on every call. Nothing is cached.

**The `Renderer` class** is a "view catches up" model:

- It reads `board.cells` directly every frame.
- It keeps a `vis` record per tile id: x, y, vy, scale, squash and delay.
- Each frame it moves tiles toward their logical cell:
  - Swaps move linearly at a fixed speed.
  - Falls use simple gravity with a speed cap.
- Destroyed tiles are copied into a `dying` list that shrinks for 0.24 s.
- `fx` is an array of closures for rockets, rings, propellers, beams and flashes, keyed by a progress value from 0 to 1.
- Particles are plain objects pushed into an array and filtered every frame, so they allocate.
- `cellFx` delays obstacle bursts so they line up with each hit's `delay`.
- `waitSettled()` resolves once every tile has reached its cell and nothing is dying.
- Screen shake is a random `translate` with a linear decay.

### Moving from input to logic to rendering
1. **Input.** `pointerdown` or `pointermove` on the canvas becomes `game.onSwipe` once the drag passes 35% of a cell. A tap calls `game.onTap`. The dragged tile does not follow the finger.
2. **Swap.** `Game.trySwap` calls `board.swap()` immediately and waits for `waitSettled`. If `evaluateSwap()` says the swap is invalid, it swaps back.
3. **Resolve loop.** `Game.resolve` is an async loop over passes:
   - `board.clearPass(acts, swapCells, cascade)` returns `ClearEvents`. These hold cleared tiles, box, ice, grass and carpet hits, chests, created specials and acts, and every entry carries a `delay` in seconds.
   - `renderer.playClear(ev)` schedules the visuals for that pass.
   - `waitSettled()` waits for them.
   - `board.collapse()` returns the spawned tiles. Moves of existing tiles are not reported at all; the view simply notices that a tile's cell changed.
   - `waitSettled()` again, then `board.collect()` for golden eggs, and so on.
4. **Feedback outside the canvas.** The HUD (moves, score, goals) updates once per pass as plain text. Praise is a DOM banner. Sounds come from `game.sounds(ev)`.
5. **End of level.** Victory runs `rushActs` and then `specialActs` through the same loop. The win and lose dialogs are DOM modals.

Logic and presentation are separate in terms of data: `board.ts` never touches the DOM. Control is interleaved, though. The logic advances one pass at a time while the view animates, and the view rebuilds what happened by diffing `board.cells`.

### Audio (`audio.ts`)
- One `AudioContext` with a single master gain.
- Each sound is one or two oscillators or a noise burst, with no variation.
- There is no compressor, no voice limit and no cooldown. Big cascades stack dozens of voices and can clip.
- The music is one triangle melody and one sine bass, scheduled 0.35 s ahead. It has no harmony and no percussion, and it does not pause when the tab is hidden.

## 2. Weaknesses in feel
1. **Swaps** are linear, with no anticipation, arc or overshoot. An invalid swap uses the same motion as a valid one.
2. **Touch:**
   - There is no press feedback.
   - The tile does not follow the finger.
   - A swipe commits instantly with no drag preview.
3. **Falls:**
   - Every tile in a column falls together, so it looks robotic.
   - The landing squash is weak, and there is no landing sound.
4. **Matches:**
   - The tile shrinks and seven circular particles appear.
   - Shards, flash and ring are missing.
   - Matched tiles are not pulled into the special that the match creates.
5. **Specials:**
   - The rocket is a stretched line with no wind-up, and its trail is a plain gradient.
   - The bomb is just a ring with no debris and no push on nearby tiles.
   - The light ball draws every beam at once.
   - The propeller flies in a straight arc with no trail and no dive.
6. **Combos** reuse single effects: two rockets for a cross, a bigger ring for a double bomb. There is no hit-stop, punch zoom or camera recoil. The shake is uniform random noise.
7. **Cascades:**
   - The pitch climbs by whole tones without bound, then is capped at 10 cascades.
   - Praise is a single DOM banner shown every second cascade.
   - Score jumps instead of rolling up.
   - There are no floating score numbers.
   - Goal items do not fly to the HUD, and the goal counters change as plain text.
8. **Moves counter** only turns red at 5 moves or fewer. It never pulses.
9. **Win:**
   - The bonus phase cannot be skipped.
   - The star drop is a CSS animation, with no fireworks and no coin flight.
   - Lose uses the same modal style as win.
10. **UI:**
    - Buttons scale, but the dialogs have no close animation.
    - Counters jump to their new values.
11. **Idle and hint:**
    - The board never looks alive while idle.
    - The hint is a single pulse, and the tiles don't nudge toward each other.
12. **Audio** sounds thin, repetitive and synthetic, has no limiter, and does not duck.

## 3. Performance risks
- **Per-frame allocation:**
  - Every tile builds gradients (`createRadialGradient`, `createConicGradient`) and paths every frame. A 9×8 board with specials means 72 or more gradients per frame.
  - Particles are objects that get `push`ed and `filter`ed, which creates garbage.
  - `fx` closures, `pending()` maps rebuilt every frame, and `Array.filter` on four lists.
- **State changes:** `save()`/`restore()` per tile, `shadowBlur` on the bomb spark (very expensive), and string colors such as `rgba(…${alpha})` built every frame.
- **Static layers:** the checkerboard background is redrawn every frame, and so are grass and carpet, which only change on events.
- **Overdraw:** each light-ball beam is a separate stroke with its own state. A double light ball would draw 60+ beams plus particles.
- **DPR:** capped at 2.5. On 3× phones this means a 2.5× fill rate on a full-width canvas.
- **Tab switching:** `dt` clamping is fine, but no sim step is spread across frames, and the music keeps scheduling while hidden.

## 4. Architecture plan (Steps 1–12)

### Contract: logic produces events, presentation plays them back
- New `src/moves.ts` (pure, deterministic, no DOM):
  - `resolveTurn(board, acts, swapCells)` runs the whole cascade synchronously, through `clearPass`, `collapse` and `collect` until stable, plus the dead-board shuffle.
  - It returns an ordered `MoveEvent[]`: `swap`, `swapBack`, `pass` (the existing `ClearEvents` plus merges, conversions and goal hits), `fall` (moved tiles and spawns, found by diffing tile positions before and after `collapse`), `collect`, `shuffle`, `bonus` and `progress` (score and goal counts after each pass, so the HUD updates in sync with the visuals).
- **`board.ts` changes (additive only):**
  - Rules, levels, balance and RNG use stay the same.
  - It now records the group cells that merge into a created special.
  - It records which special each light-ball target becomes.
  - These are extra fields that existing callers ignore.
- **`Game`** resolves a turn into events instantly. It awaits `view.play(events)` only for the visuals. Input stays locked while playback runs, which is the only time the board is "unstable".
- **The board view keeps its own model:** tile sprites by id, plus obstacle state per cell, initialised from the board and updated only by events. A test replays the events on a headless model and checks that it equals the final board. This is the contract test.
- **Skip bonus** is possible because the score is already final when playback starts. Skipping just jumps the view to the last snapshot.

### Modules
| File | Role |
|---|---|
| `src/feel/feelConfig.ts` | Every timing, easing, count, shake strength and per-tier limit |
| `src/feel/ease.ts` | Easing library: linear, quad, cubic, quart, sine, expo, back(s), elastic, bounce |
| `src/feel/tween.ts` | Pooled tweens on numeric fields: delay, ease, onComplete, `then` chaining, sequence and parallel groups, kill by target |
| `src/feel/clock.ts` | Delta-time clamp, global time scale, hit-stop, slow motion |
| `src/feel/camera.ts` | Offset, scale, trauma²-based shake (smooth noise), punch zoom, recoil |
| `src/feel/settings.ts` | Quality `high/medium/low` (auto-detected by a frame-time probe), reduce motion (`prefers-reduced-motion` plus a toggle), vibration and music volume. Stored under its own localStorage key, so the save format does not change |
| `src/feel/particles.ts` | Struct-of-arrays pool (`Float32Array`) with a hard cap per tier (1500/700/250). Shapes: circle, square, star, shard, spark, ring. Supports additive blending |
| `src/feel/sprites.ts` | Offscreen sprite cache for every tile color, special, obstacle state and particle shape, rendered once per cell size and DPR |
| `src/art.ts` | The existing drawing functions moved out of `render.ts`, visually unchanged |
| `src/render.ts` | The new board view: event playback, tile motion, effects, praise, floating score |
| `src/feel/overlay.ts` | A full-screen fx canvas for goal flights to the HUD, coins to the counter and win fireworks |
| `src/audio/` | Engine with music and SFX buses, compressor or limiter, convolution reverb send, voice limiter with per-sound cooldown, layered sounds with ±4% variation, and procedural music (melody, harmony, percussion) with home, map and level moods, ducking, and pause when hidden |
| `src/debug.ts` | Debug menu: effects sandbox, FPS, particle, tween and voice overlay, time-scale slider, stress test, feature toggles |

### Steps
1. Build the foundation modules above and switch `Game` and the view to the event contract. Behaviour stays the same.
2. Tile motion: press scale, drag-follow, arcing swap, a real invalid-swap shake, gravity falls with column and row stagger, squash on landing, refill fade, idle shine, nudging hint.
3. The particle engine and sprite cache, match pops, merge pull into a new special, and seven obstacle break effects.
4. The four specials: rocket wind-up, trail and ordered clears; bomb shockwave with push and spring; propeller bezier flight and dive; light-ball beams one by one with rising pitch; idle glow; chain links.
5. A distinct visual for each combo, plus hit-stop, trauma shake, punch zoom, flash and patterned vibration.
6. Cascade pitch on a pentatonic scale, tiered praise text drawn on the canvas, floating scores that merge, rolling score, goal flights to the HUD, pulsing moves counter.
7. The audio engine and the music.
8. Win and lose: a "Level Complete!" banner, a skippable bonus, stars with impact, fireworks, coin flight, and a calmer lose screen.
9. UI juice: button press and bounce, dialog open and close, counter roll-ups.
10. The debug sandbox and tools.
11. A performance pass, with measurements before and after.
12. Tests and a final report.

### Hard rules followed
- Rules, levels, economy and save format stay as they are.
- All art and sound stays generated in code.
- No new dependencies. Everything above is small enough to write by hand.
