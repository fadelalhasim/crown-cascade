# Crown Cascade: Phase C report (clarity, first session, the loop around a level)

**Branch:** `phase-c-clarity-loop`, 12 commits on top of `phase-b-motion-sound`, not merged and not pushed.

**Unchanged:**
- Level data, board rules and balance.
- Every economy value except one: the escalating +moves price list (Step 7).

**Changed:**
- The save format is v3 (additive, migrated and tested).
- Everything is still generated in code, with no new dependencies.

**Tests:** 122 passing in 19 files (82 at the start of the phase). `tsc` is clean. The balance bot passes without boosters.

## What changed, step by step

### 1. Shine and glint removed (top priority)
All idle and periodic shine on tiles and objects is deleted: the code, the fields and the `FEEL` keys. Full list in the table below. The **Idle board** debug view shows every tile type, special, the egg and every obstacle together, so you can confirm nothing shines.

### 2. A calm board
- **Idle details:**
  - About 40% smaller (`FEEL.idle.amp`) and slower.
  - Rarer: every 9 s per tile instead of 5.5 s.
  - At most one starts per frame, and never more than 5% of the tiles move at once.
  - None start while a move plays.
- **Specials:** they breathe more softly, and the propeller and light ball spin more slowly.
- **Selected tile:** its outline no longer blinks.
- **Attention budget at rest:** only the hint, the specials (subtle motion, no sparkle) and goals with 3 or fewer left (a slow breath in the HUD) draw the eye.
- **Reduced motion:** no idle motion at all.
- **Debug:** an idle-motion A/B switch (Phase C calm vs Phase B).

### 3. Readability
- **Grayscale check:** silhouette overlap was measured for every pair of tile types. Heart and gem overlapped 81% at nearly the same luminance, so **the gem is now a kite-cut crystal**. The closest pair left overlaps 74%.
- **Colorblind mode:** in Settings, off by default. It bakes a clear inner symbol into each tile type's sprite (circle, triangle, square, plus, cross, bar), with no per-frame cost. The goal icons show the symbols too.
- **Debug "Vision check":** grayscale, simulated protanopia, deuteranopia and tritanopia, and a symbols on/off toggle.
- **Obstacle layers:** 1 vs 2 crate hits, 1 vs 2 ice layers and the chest all stay distinct in grayscale.

### 4. Hints
- **Choice:** `src/hint.ts` `chooseHint` is pure and deterministic. It prefers, in order:
  1. A combo.
  2. A match that makes a special.
  3. A special to tap.
  4. The move that helps the goals most (eggs, crates, grass, carpet, goal colors).
- **Showing it:** after 5 s the two tiles nudge toward each other and back twice, then rest. There is no glow, no pulse and no text.
- **Cancelling:** any press or drag cancels it, and it never shows during playback.
- **Reduced motion:** a still, soft outline instead.

### 5. Visual onboarding
- **System:**
  - A spotlight mask, a procedural pointing hand, and a one-line caption **above** the board, never on the tiles.
  - Input is locked to the shown move. Anything else is refused, and the hand replays.
  - Every lesson can be skipped.
- **Lessons:**

| Where | Lesson |
|---|---|
| L1 | Swap, then the goals and the moves counter |
| L2 | Rocket: make it, then tap it |
| L5 | Bomb |
| L7 | Propeller |
| L8 | Light ball |
| First time two specials touch (L9 and later) | Combo |
| First level with each obstacle | One intro each: crate, strong crate, grass, ice, double ice, egg, carpet, chest. These replace the old text popups. |

- **No level data changes.** When a lesson needs a particular first move, the level's seed is searched deterministically (at most 400 tries, each under 50 ms in total) for a board that offers it.
- **Save v3:**
  - Adds `tutorials`.
  - The migration marks every lesson below the player's level, plus the obstacle and booster tips v2 had already shown, so returning players never see beginner lessons.
- **Settings:** "Replay tutorials".
- **Debug:** a button for each level lesson.

### 6. Boosters
- **Logic:** `resolveBooster` adds a `booster` `MoveEvent` before the passes, so every booster is deterministic, skippable and consistent with the view model (tested).
- **Activations and sounds:** each has its own:
  - Hammer: winds up and strikes.
  - Arrow: drawn back, then arrows fly along the row.
  - Cannon: fires cannonballs with a puff and a kick.
  - Shuffle: the tiles lift, then swirl.
- **Aiming:**
  - The board dims, and the cell, row or column the booster would hit lights up under the finger.
  - The caption says what to tap. Its button, or the booster again, cancels.
  - The old text banner over the board is gone.
- **Pre-level boosters:** the rocket's direction comes from the board's seeded RNG.
- **First unlock:** each booster is introduced through the tutorial system. Pre-level ones arrive as a free gift on the board; in-level ones are spotlighted in the tray.

### 7. Out of moves
- **"Almost!" beat:** the board calms and the remaining goals (icons and counts only) gather above it, with a hopeful two-note sound.
- **Offer:** a +5 moves offer sits low on the screen so those goals stay in view.
- **Price:** it grows within a level: 100 → 150 → 250 (`ECONOMY.extraMovesPrices`).
- **Short of coins:** the button says how many are missing, and giving up is always available.
- **Accepting:** play continues on exactly the same board, score and goals (tested).
- **Declining:** the calm lose sequence plays, and it costs a life.

### 8. Map
- **Road:**
  - A procedural road: a smooth curve through the nodes, drawn as static SVG once per render.
  - The travelled part is in gold, and only the next stretch flows.
- **Node states:** locked, current (a gentle breath, no flare) and completed with stars.
- **Opening the map:** it glides to the current level.
- **After a win:** the game now returns to the **map**:
  1. The new stars land on the node.
  2. The road draws on to the next level.
  3. The next level unlocks with its own sound and a burst.

### 9. Haptics and sound
- **Haptics:** patterns for booster impacts, aiming, the out-of-moves beat, extra moves, finished lessons, stars landing and unlocks. They live in `FEEL.haptics`, and the vibration setting turns them all off.
- **Sounds:** every new sound has a voice rule, sits in its category bus and is on the debug sound board (12 new entries).

### 10. Performance, reduced motion and stress
Numbers are below. Also in this step: the in-game reduce-motion toggle now also stops this phase's CSS motion.

## Shine removal

**Removed:**

| What | Where |
|---|---|
| Random white glare on a resting tile every ~1.4 s | `render.ts` `idleShine`, `TileView.shine`, `FEEL.idle.shineEvery/shineTime` |
| Gem "glint" idle detail (it is now a small rock) | `render.ts` `idleDetail`, `FEEL.tiles.idle` |
| Pulsing additive halo on every special | `render.ts` `drawGlows` |
| Pulsing halo on the hint | `render.ts` `drawGlows`, `FEEL.hint.pulse/pulseSpeed` |
| Flickering, spinning bomb fuse spark (it is now a still ember baked into the sprite) | `render.ts` `drawPiece`, `art.ts` `drawFuseSpark` |
| Four twinkling stars orbiting the light ball | `art.ts` `drawLight` |
| Twinkle star on the golden egg | `art.ts` `drawEgg` |
| White flare on the current map node | CSS `@keyframes glow` |
| Flaring obstacle-tip icon | CSS `.tip-icon` |

**Kept on purpose:**
- **Feedback for the player's actions:**
  - The press glow.
  - Match sparkles and pops.
  - The special-creation flash.
  - Combo and blast effects, and the bomb afterglow.
  - The cascade glow, rays and vignette.
  - Goal arrival bursts and the win celebration.
- **Static shading baked into the sprites:** body gradients and a fixed highlight. These never change over time.

**Tests:**
- 10 s of idle (high and low tiers, every tile type, special, egg and obstacle) spawns no particles, runs no tweens and draws no glow.
- The sprite cache holds no shine variants.
- Old tuning exports and old settings that still carry the removed keys load without errors.

## Performance vs the Step 0 baseline
**Conditions:**
- Debug sandbox, 420×820, frames stepped by hand.
- CPU timing in the preview pane was too noisy at the start of the phase (0.27–0.65 ms for the same case), so draw work is the main metric.

| Scenario | draw calls / frame, Step 0 → C | drawn area / frame (k css-px²), Step 0 → C |
|---|---|---|
| High, idle 10 s | 82.2 → **75.5** | 270.1 → **253.4** |
| High, Light+Light | 206.6 → 203.0 | 162.0 → 160.5 |
| High, Bomb+Bomb | 181.7 → 180.9 | 233.3 → 228.3 |
| High, Rocket+Bomb | 247.3 → 243.7 | 290.4 → 285.3 |
| Low, idle 10 s | 76.1 → 74.0 | 262.3 → 254.9 |
| Low, Light+Light | 92.2 → 92.5 | 155.9 → 154.5 |
| Low, Bomb+Bomb | 94.6 → 93.4 | 211.4 → 209.4 |
| Low, Rocket+Bomb | 109.8 → 107.0 | 254.0 → 252.5 |

**CPU per frame (median of 7 rounds idle, 5 rounds per combo; two runs in a quieter session):**

| Scenario | ms |
|---|---|
| High, idle | 0.11–0.16 |
| High, Light+Light | 0.44–0.46 |
| High, Bomb+Bomb | 0.35–0.39 |
| High, Rocket+Bomb | 0.53–0.56 |
| Low, idle | 0.11–0.17 |
| Low, Light+Light | 0.20–0.28 |
| Low, Bomb+Bomb | 0.19 |
| Low, Rocket+Bomb | 0.23–0.25 |

These are all at or below the Step 0 medians. Removing the shine made idle cheaper: no glare sprites, no special halos, no fuse-spark draws.

**Stress:**
- 166 moves in the sandbox with uneven frame times, plus 12 rounds of all four in-level boosters: **no stalls, no errors**.
- Peaks: 336 frames for one move, 202 particles, 217 tweens.

**Audio:** live voices peaked at:
- 6 for boosters.
- 7 for big combos.
- 23 when every sound on the sound board fires at once.

The cap is 30.

**Reduced motion** turns off:
- Idle motion and special breathing and spin.
- The hint motion (an outline instead).
- The tutorial hand, caption and spotlight animations.
- The almost-goals pop-in and the board dim transition.
- The map road flow, node breath, scroll glide and win celebration (the end state shows at once).
- The booster wind-ups.

## Save format
- **Version:** 2 → 3. The only new field is `tutorials: string[]`.
- **v2 → v3 migration:** lessons below the player's level, and obstacle and booster tips already shown, count as seen.
- **Older saves:** v1 saves migrate through v2 to v3.
- **Bad data:** a corrupt `tutorials` value falls back to an empty list, and duplicates are removed.
- **Unused fields:** `seenObstacles` and `seenTips` are still read and kept, but nothing uses them after the migration.

## Known issues
- **Not tested on a real phone.** Neither the tutorials' touch feel nor the vibration patterns have been tried on a device. In the preview pane, `requestAnimationFrame` often doesn't run, so the sequences were checked by stepping frames and timelines by hand, plus still screenshots.
- **The seed search can come up empty.** If no seed offers a lesson's move within 400 tries, the level plays with a random seed and that lesson's steps are skipped silently. In tests every scripted level finds one within a few dozen tries.
- **A gift can be lost.** If the gifted pre-level booster is destroyed before its lesson step (for example by another lesson's cascade), the lesson is skipped. Gift levels (3, 6, 11) don't overlap the special lessons today.
- **In-level tray lessons only spotlight the button.** They don't force a use.
- **CPU timing in the preview pane is noisy.** The draw-work metric is the reliable comparison.
- **Phase A sounds and music are still in the code for A/B.** Same as Phase B.

## Suggestions for Phase D
- **Meta loop:** castle and room decoration driven by stars (the castle exists; it needs its own polish pass), daily rewards and streaks.
- **Content:** new obstacles and goal types, special levels, and a "hard level" marker on the map.
- **Lives:** they already exist. Polish the refill flow and the "no lives" moment.
- **Release:** PWA/offline, install prompt, real-device performance passes, and a save backup.
- **Code cleanup:** remove the Phase A A/B sound and motion paths once Phase B and C are signed off.
