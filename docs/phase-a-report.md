# Crown Cascade: Phase A report (game feel and effects)

Phase A covered presentation only. Rules, level data, balance, economy and the save format are unchanged. All art and sound is still generated in code, with no asset files and no new npm dependencies. The balance bot passes exactly as before.

## Architecture in one paragraph
A move is now resolved completely, and synchronously, by `src/turn.ts` into an ordered `MoveEvent[]` list: `swap`, `swapBack`, `pass`, `fall`, `collect`, `shuffle`, `convert`.

- **Logic.** `board.ts` itself only gained descriptive fields: the cells that merge into a new special, light-ball conversions, the source of a chain, and the `LINE_STEP`/`CHAIN_GAP` constants. A test replays the events on a headless `ViewModel` and checks it equals the board after every move.
- **Presentation.** `src/render.ts` keeps its own tile model and only plays the events back, so animation can never change a result. Input is locked only while playback runs, and a watchdog makes sure playback can never hang.
- **Feel systems** live in `src/feel/`:

| Module | What it holds |
|---|---|
| `feelConfig.ts` | Every tunable value |
| `ease.ts` | Easing curves |
| `tween.ts` | Pooled tweens |
| `clock.ts` | Time scale and hit-stop |
| `camera.ts` | Trauma shake, punch zoom, recoil |
| `settings.ts` | Quality tier, reduced motion, vibration |
| `particles.ts` | Pooled particles (typed arrays) |
| `emitters.ts` | Named particle effects |
| `sprites.ts` | Offscreen sprite cache |
| `overlay.ts` | Full-screen flights and fireworks |

Audio is in `src/audio.ts`, with the voice limiter in `src/voices.ts`. The debug menu is in `src/debug.ts`.

## Every effect and how to trigger it

Open the debug menu with the 🛠 button. It is always present in dev, and in any build when the URL ends in `?debug`. **Effects sandbox** loads a board with every obstacle on row 6 and a golden egg on row 7. Use **Time scale 0.1×/0.25×** to watch effects in slow motion.

| Effect | What you should see/hear | Trigger |
|---|---|---|
| Touch | Tile lifts to 1.12 (ease-out-back), soft glow, tick | Press any tile |
| Drag | Tile follows the finger with a rubber band (max ~0.25 cell); the swap commits at 0.35 cell | Drag a tile slowly |
| Valid swap | 170 ms arc; the leading tile grows, the trailing one shrinks; small overshoot settle | Any valid swap |
| Invalid swap | Goes halfway, bounces back (ease-out-back), ±4 px "nope" shake, dull double tone | Swap two tiles that don't match |
| Falls | Gravity, a column wave plus a row stagger, squash on landing, rate-limited landing ticks | After any match |
| Refill | New tiles fade and scale in as they enter | After any match |
| Idle life | A random tile shines now and then; specials breathe and glow | Wait on the board |
| Hint | Both tiles pulse, nudge toward each other and glow; stops on touch | Wait 5 s |
| Match pop | Swell to 1.2, then shards in the tile's color, sparkles, flash, ring | Any 3-match |
| Special creation | Matched tiles are pulled into the cell, flash, the special pops in with overshoot, power-up chord | Match 4/5/L/T |
| Crate | Wood splinters and dust, wobble; the 2-hit crate shows its banded state | Sandbox → Obstacles → Row 6 (press twice for the second layer) |
| Grass | Leaves flutter off | Same button |
| Ice / double ice | Double ice cracks (small burst) before it shatters (blue-white shards) | Same button (twice) |
| Carpet | Unrolls from the cell center; cloth flecks | Same button (the rocket is fired from the carpet cell) |
| Treasure chest | 3 hits, crack stages, then bursts open: coins, gold sparkles, "+15 🪙" float | Same button (3×) |
| Golden egg | Cracks open in gold: ring, sparkles and gold shards; flies to the goal slot in normal levels | Sandbox → Obstacles → Golden egg |
| Hammer | Ring, dust, sparks, a small shake and punch | Sandbox → Obstacles → Hammer |
| Rocket | Wind-up, two heads at the logic's line speed with a glowing trail and sparks; tiles break in order | Sandbox → Specials → 🚀 ↔ / 🚀 ↕ |
| Bomb | Shockwave ring, flash, debris, smoke; surviving tiles are pushed away and spring back; medium shake | 💣 |
| Propeller | Lift-off spin, curved bezier flight with an air trail, dive impact | 🌀 |
| Light ball | Charges and spins; beams leave one by one with rising pitch; targets glow before popping | 🌈 |
| Chain | A bright arc links a special to the one it sets off | Any special that hits another |
| Rocket + rocket | Two crossing trails and a star flare | Sandbox → Combos → 🚀+🚀 |
| Rocket + bomb | Three-wide row and column, brighter center trails | 🚀+💣 |
| Bomb + bomb | Double shockwave (inner, then wide outer) | 💣+💣 |
| Propeller + special | The propeller carries the special visibly, then it fires at the target | 🌀+🚀, 🌀+💣 |
| Propeller + propeller | Three propellers bending different ways | 🌀+🌀 |
| Light + special | Every tile of that color turns into the special one by one with a sparkle, then they fire | 🌈+🚀, 🌈+💣, 🌈+🌀 |
| Light + light | The board charges with light, then clears center-out in a diamond wave | 🌈+🌈 |
| Combo impact | Hit-stop 40–90 ms, trauma shake, punch zoom, board flash and vibration pattern, all by tier | Any combo |
| Cascade escalation | Match pitch climbs a pentatonic scale; effects get slightly stronger | Long chains in normal play |
| Praise | 5 tiers (جيد / رائع / مذهل / خرافي / لا يُوقَف), each with its own color, size, tilt and overshoot; never repeats too often | Cascades of 2+, or combos |
| Floating score | Numbers rise from the action, merged per area, colored and sized by value | Any pass |
| Score counter | Rolls up | HUD |
| Goal flights | Items arc to their HUD slot, staggered; the slot pulses and ticks; a completed goal bursts with a ✓ | Normal levels |
| Moves counter | Pulses each move, orange at 5, strong red pulse at 1 | Normal levels |
| Level complete | Big text, sparkle bursts, then each leftover move turns into a special (the counter ticks down) and they fire; "tap to skip" | Win any level |
| Win screen | Title pops, stars drop with impact, burst, rising pitch and a buzz; score rolls; fireworks; coins fly into the coin total; buttons fade in last | Win any level |
| Lose screen | Calm fade, gently pulsing missing goals, honest +5 moves offer showing price and balance | Lose a level |
| UI | Buttons press to 0.94 and bounce back; click sound; dialogs pop with overshoot and close with a quick scale-out; top-bar counters roll | Anywhere |

## Tunable values (`src/feel/feelConfig.ts`)
Times are in seconds and distances in cells, unless noted otherwise.

| Section | Keys and what they do |
|---|---|
| `time` | `maxDt`: longest frame step; longer gaps such as tab switches are clamped |
| `quality` | `slowFrame`, `downAfter`, `upAfter`: auto-quality thresholds. `dprCap`: pixel-ratio cap per tier |
| `camera` | `traumaDecay`, `shakeFrequency`, `maxShakeOffset` (cells), `maxShakeAngle` (rad), `returnSpeed` for zoom and recoil |
| `touch` | `pressScale`, `pressTime`, `dragFollow`, `dragCommit`, `releaseTime` |
| `swap` | `time`, `arc`, `leadScale`, `trailScale`, `settleOvershoot` (back strength), `settleTime` |
| `invalid` | `reach` (fraction of the way), `outTime`, `backTime`, `shakePx`, `shakeTime` |
| `fall` | `gravity` (cells/s²), `maxSpeed`, `columnStagger`, `rowStagger`, `maxStagger` |
| `land` | `squashX`, `squashY`, `time`, `minFall` (the distance needed to squash and tick), `maxTicksPerFrame` |
| `refill` | `startScale`, `fadeTime` |
| `idle` | `shineEvery`, `shineTime`, `breathe` (special scale amplitude), `breatheSpeed` |
| `hint` | `after` (idle seconds), `pulse`, `pulseSpeed`, `nudge` |
| `match` | `swell`, `swellTime`, `popTime`, `shards`, `sparkles`, `flashTime`, `ringTime`, `ringRadius` |
| `merge` | `pullTime`, `flashTime`, `appearTime`, `appearOvershoot`, `burst` |
| `particles` | `cap` per tier (1500/700/250), `countScale` per tier, default `gravity` |
| `obstacles` | `splinters`, `leaves`, `iceShards`, `eggSparkles`, `carpetRipple` (unroll time), `chestCoins` |
| `rocket` | `windUp`, `windUpScale` (also used for the pre-fire pulse of every special), `trailSparks`, `shake` |
| `bomb` | `ringTime`, `ringRadius`, `debris`, `push`, `pushRadius`, `shake` |
| `propeller` | `liftTime`, `flight` (must equal the logic's `PROP_FLIGHT`), `arcHeight`, `diveScale`, `shake` |
| `light` | `chargeTime`, `beamLife`, `shake` |
| `chain` | `linkTime`. The chain delay itself is `CHAIN_GAP` in `board.ts`, which affects presentation only |
| `combos` | Per tier (`small`, `medium`, `big`, `huge`): `hitStop`, `trauma`, `punch`, `flash`, `vibrate` pattern |
| `cascade` | `scale` (pitch steps), `intensityStep`, `maxIntensity` |
| `praise` | `tiers` (text, fill, stroke, size), `hold`, `enter`, `tilt`, `repeatGap` |
| `score` | `floatRise`, `floatTime`, `mergeDist`, `rollRate` |
| `goals` | `flyTime`, `flyStagger`, `maxFlying`, `arc` |
| `moves` | `warnAt` |
| `bonus` | `bannerTime`, `convertGap` |
| `win` | `starGap`, `starDrop`, `fireworks`, `coinFly` |
| `ui` | `pressScale`, `popupIn`, `popupOut` (pushed to CSS custom properties), `counterRoll` |

Sound levels and voice limits are in `src/audio.ts`: `RULES` holds the per-sound cooldown and voice cap, and `TRACKS` holds the music (bpm, chords, melody, drums).

## Performance

### Method
The preview browser I worked in does not run `requestAnimationFrame` reliably, and its GPU readback timings were pathological: about 200 ms even for an idle frame on a large canvas. So instead of FPS, I measured the **drawing work** of identical scripted frames:

- I stepped the renderer by hand at 1/60 s through the same sandbox combos.
- I counted every canvas call, the pixels covered by `drawImage` (the main raster cost) and the gradients created, and timed the CPU side.
- I ran both builds on the same machine: the commit before the pass (226809c) and after it (09af1a1).
- The viewport was 420×820 at DPR 2. The board canvas was 932×1030 on high/medium and 699×773 on low.

| Scenario | Draw calls / frame (before → after) | Megapixels drawn / frame | Gradients / frame | CPU ms / frame (avg) |
|---|---|---|---|---|
| High, idle board | 148 → 76 | 3.00 → 1.97 | 0 → 0 | 0.57 → 0.29 |
| High, Light + Light | 193 → 151 | 2.54 → 1.38 | 0 → 0 | 0.97 → 0.82 |
| High, Bomb + Bomb | 188 → 172 | 2.73 → 1.63 | 0 → 0 | 0.85 → 0.77 |
| High, Rocket + Bomb | 217 → 215 | 2.74 → 1.77 | 1.6 → 0 | 0.86 → 0.74 |
| Low, idle board | 147 → 75 | 1.69 → 1.11 | 0 → 0 | 0.46 → 0.33 |
| Low, Light + Light | 137 → 88 | 1.33 → 0.77 | 0 → 0 | 0.64 → 0.49 |
| Low, Bomb + Bomb | 151 → 102 | 1.51 → 0.92 | 0 → 0 | 0.67 → 0.59 |
| Low, Rocket + Bomb | 159 → 124 | 1.51 → 0.99 | 2 → 0 | 0.67 → 0.55 |

### Particle peaks and gameplay allocations
- **Particle peaks during the stress combos:** about 600 on high, 360 on medium and 210 on low, within the caps of 1500/700/250.
- **Allocations during gameplay:** particles are typed arrays and tweens are pooled. Sprite lookups are by index, particle sprites are cached per style, and gradients, color strings and font strings are cached. What still allocates is one small effect closure per activation (per event, not per frame) and a few `Map` iterators.

### What changed in the performance pass
- The static floor moved to its own canvas, redrawn only when it changes. It follows the camera with a composited CSS transform.
- Shadows are baked into tile sprites.
- Rings are stroked instead of drawn as large sprites.
- The rocket trail is a cached strip.
- No `shadowBlur` on the praise text.
- The bomb's fuse spark is a sprite.
- The CSS `drop-shadow` on the board was removed earlier, in Step 1.

### Real FPS on a phone
Not measured here, because I have no device. On a mid-range Android phone in Chrome, open `?debug` → **Stress test: Light + Light ×5**. It reports average FPS, minimum FPS, 1%-low FPS and peak particles from real frames. Auto quality also drops a tier on its own after 2.5 s of frames slower than 45 FPS.

## Tests
There are 61 tests in 7 files, all passing. The build has no TypeScript errors or warnings.

| File | What it covers |
|---|---|
| `tests/turn.test.ts` | The logic → presentation contract: replaying events always equals the board (11 levels, 25 random moves each, taps, shuffles, bonus); swap/swapBack shape; pass gains and goal counts; merge cells |
| `tests/feel.test.ts` | Easing endpoints and symmetry, back/elastic overshoot; tweens (delay carry-over, chains, sequence, parallel, kill, pool reuse); particle pool caps, delays and style reuse; clock clamp, time scale and hit-stop |
| `tests/audio.test.ts` | Voice limiting: cooldown, per-sound cap, global cap under a 500-request flood |
| `tests/bonus.test.ts` | Skipping the win bonus gives exactly the same final score, shown score and stars as watching it |
| `tests/board.test.ts`, `tests/features.test.ts`, `tests/balance.test.ts` | The original tests, unchanged in intent; the balance bot still passes |

## Known issues and recommendations
- **Not verified by eye or ear on a real device.** I checked effects through scripted frames and small screenshots in a preview pane, and audio through code paths, voice counts and error checks (I can't hear output). Please judge them yourself; see the checklist below.
- **The win-screen timeline uses real time** (`setTimeout`), so slow motion doesn't slow it. Gameplay effects all run on game time.
- **During play, chest coins only show a floating "+15 🪙"**, because the coin counter is hidden on the play screen. Coins fly to the counter on the win screen.
- **Goal flights aim at the slot's position at launch.** If the layout shifts mid-flight (for example a rotation), they land slightly off.
- **One playback hang appeared once** in an early run and never reproduced over hundreds of scripted moves. The watchdog continues playback and logs `[renderer] playback stalled on …` to the console if it ever happens. If you see that log, please send it to me.
- **Recommendations for later:**
  - Run the stress test on 2–3 real Android phones and tune `particles.cap`/`countScale` and `quality.dprCap` from the numbers.
  - Consider a WebGL particle layer if you want far more particles.
  - Add the music volume and sound volume sliders to Settings (the engine already supports them).
  - Add a few screenshot-based visual regression tests.
