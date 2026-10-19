# Crown Cascade (Flutter + Flame)

An original match-3 puzzle game. All names, art and sounds are original; the
art is placeholder shapes drawn in code, so it is easy to replace later.

**Current state: Phase 5 (all phases done).** Phase 5 added the feel: particles,
screen shake, combo text, landing squash, sound effects and music, and
performance work. Before that, Phase 4 built the meta game: A level map with stars and unlocks; lives that
refill from saved timestamps; coins and a placeholder shop; pre-level and
in-level boosters with first-time explanations; settings; and a single
versioned save. All the economy numbers are in one JSON file. Underneath are
the 20 JSON levels with obstacles, goals and stars from Phase 3, and every
booster and combo from Phase 2.

## Running

Requirements: Flutter 3.47+ (`flutter --version`).

```bash
flutter pub get
flutter run -d chrome          # quickest way to try it
flutter run                    # on a connected Android phone or emulator
flutter test                   # logic unit tests
dart run tool/balance.dart     # balancing bot (see below)
```

### Android setup (one time)

`flutter doctor` must show a green Android toolchain:

1. Install Android Studio, then in *SDK Manager → SDK Tools* tick
   **Android SDK Command-line Tools**.
2. Run `flutter doctor --android-licenses` and accept the licenses.
3. On the phone: enable *Developer options* → *USB debugging*, connect it by
   USB, and check it appears in `flutter devices`.

## Architecture

```
lib/
├─ main.dart, app.dart       app entry, theme, ProviderScope
├─ logic/                    pure Dart: no Flutter/Flame imports, fully unit-tested
│  ├─ models/                Pos, Tile (+ SpecialType), Cell (obstacles), BoardConfig
│  ├─ board.dart             grid, swap rules, generation, moves, hint, shuffle, items
│  ├─ match_finder.dart      lines of 3+ and 2x2 squares, merged into groups (union-find)
│  ├─ special_rules.dart     which booster a group makes and where it appears
│  ├─ activation.dart        booster activations and the combo table
│  ├─ clear_pass.dart        one pass: matches, boosters and chains, obstacle damage
│  ├─ gravity.dart           falling, diagonal slides around blockers, refilling
│  ├─ turn_steps.dart        the steps a turn produces for the view
│  ├─ turn_resolver.dart     plays a whole turn (and the bonus round) and returns its steps
│  ├─ level/                 level file parsing + validation, goals, LevelSession (rules of a level)
│  ├─ meta/                  the meta game: Profile (lives, coins, boosters, unlocks),
│  │                         SaveData (versioned save + migrations), EconomyConfig, Clock
│  └─ bot/greedy_player.dart the balancing bot
├─ audio/                    juice_rules.dart (pure: which sound, shake, praise per step) and the sound service
├─ data/                     level files, economy config and the save store (shared_preferences)
├─ game/                     Flame: only animates steps, no rules
│  ├─ crown_game.dart        FlameGame: input → LevelSession → animation, hint timer, HUD
│  ├─ board_component.dart   board, input, step animations, booster effects, hint, obstacles
│  ├─ tile_component.dart    one tile on screen
│  ├─ tile_painter.dart      placeholder art for tiles, boosters and items
│  ├─ obstacle_painter.dart  placeholder art for boxes, grass, ice and exits
│  ├─ fx_component.dart      short-lived beams, rings and lines
│  ├─ particle_layer.dart    all particles in one component (plain lists, capped at 400)
│  ├─ sprite_cache.dart      tiles and obstacles rasterized once per cell size
│  └─ debug_scenarios.dart   ready-made booster boards for manual testing
├─ state/                    Riverpod: profileProvider (saves on every change), hudProvider
└─ ui/                       map, pre-level popup, game screen, shop, settings, debug menu, strings
assets/levels/               level_01.json … level_20.json
assets/config/economy.json   every tunable number of the meta game
assets/audio/sfx, music/     placeholder sounds (generated) — replace freely
tool/balance.dart            command-line balancing bot
tool/generate_placeholder_audio.dart  synthesizes the placeholder sounds
test/logic/                  unit tests for the logic layer
```

**How a turn works:** when the player swaps, `LevelSession.swap` asks
`TurnResolver` to validate the move and resolve everything at once. That covers
clears, booster blasts and chain reactions, obstacle damage, falls, refills,
item collection, cascades, and a shuffle if no move is left. The board then
already holds its final state, and the result is a list of steps (`SwapStep`,
`ClearStep`, `GravityStep`, `CollectStep`, `ShuffleStep`, `BonusStep`).
`BoardComponent` plays them one after another, and the HUD counts goals as each
step finishes. Each cleared tile and obstacle hit carries a delay, so a chain
plays out in order. The view tracks tiles by their stable `id`, so the logic
never waits on animations and can be tested without a screen.

## Boosters

| Match | Booster | Effect |
| --- | --- | --- |
| 4 in a row / column | Rocket (↔ / ↕) | clears its row / column |
| L or T | Bomb | clears the 3x3 around it |
| 2x2 square | Propeller | hits its 4 neighbors, then flies to a target |
| 5 in a line | Rainbow ball | clears every tile of one color |

When a group qualifies for several, the priority is 5 > L/T > 2x2 > 4. The
booster appears on the tile the player moved, or in the middle of the match
when a cascade made it. Rockets, bombs and propellers keep their color and
still match with it; matching them fires them. A booster hit by another booster
fires too (chain reaction).

| Swap | Result |
| --- | --- |
| rocket + rocket | its row and column |
| rocket + bomb | three rows and three columns |
| bomb + bomb | 5x5 area |
| propeller + propeller | three propellers |
| propeller + rocket / bomb | the propeller carries it to a target and fires it there |
| rainbow + rocket / bomb / propeller | every tile of that booster's color becomes one, then all fire |
| rainbow + rainbow | the whole board |
| rainbow + plain tile | every tile of that color |

Propellers aim at what the level still needs, in this order: boxes, grass,
iced tiles (on item levels), tiles of a goal color, then anything.

## Obstacles

| | Box (1–3 layers) | Grass | Ice | Item |
| --- | --- | --- | --- | --- |
| **Where it sits** | fills its whole cell, no tile | under a tile | on a tile | is a tile (no color) |
| **Falls?** | never | n/a | the iced tile never falls | yes, like any tile |
| **Blocks tiles above?** | yes | no | yes | no |
| **Swappable?** | no | n/a | no (the iced tile) | yes, if the other tile makes a match |
| **Adjacent match** | −1 layer | — | — | — |
| **Match that includes it** | n/a | cleared with the tile on it | breaks the ice; the tile stays | items never match |
| **Rocket** | −1 layer, the rocket keeps going | cleared with its tile | breaks the ice, keeps going | not affected |
| **Bomb / propeller / whole-board clear** | −1 layer | cleared with its tile | breaks the ice | not affected |
| **Rainbow ball** | not affected (it only targets a color) | cleared with its tile | breaks the ice on tiles of its color | not affected |

- A box loses **one layer per source per pass**. All the adjacent matches of one
  pass count as one source, and each booster that fires is another. So a rocket
  and a bomb hitting the same box in one chain remove two layers, while a rocket
  that touches the box once removes one.
- Grass under an iced tile stays until that tile itself is cleared.
- An item is collected when it reaches an **exit**: by default the lowest
  cell of each column (marked with an arrow), or the cells listed in `exits`.
- **Gravity:** tiles fall straight down through holes. Boxes and iced tiles
  stop them, and the cells underneath are then filled by sliding a tile in
  diagonally, one at a time, re-running straight drops after each slide. Every
  move lowers a tile or fills a gap, so gravity always ends in a stable board.
  A test plays every shipped level and checks that nothing is still falling,
  nothing is still matched, and a move is always available.

## Level files

Every `*.json` file in `assets/levels/` is a level. The game finds them through
the asset manifest and orders them by `id`, so **adding a level means adding a
file**, with no code changes. The pubspec already includes the whole folder.

```json
{
  "id": 21,
  "name": "My Level",
  "moves": 20,
  "colors": 5,
  "board": [".........", "##.....##", "..."],
  "boxes": [".........", "..1.2.3..", "..."],
  "grass": ["ggg......", ".........", "..."],
  "ice":   ["...i.....", ".........", "..."],
  "items": ["....*....", ".........", "..."],
  "exits": ["optional, 'E' marks an exit; without it every column's bottom cell is one"],
  "tiles": ["optional starting tiles: a color digit, H/V/B/P/R for a booster, '.' random"],
  "itemSpawns": 2,
  "goals": [
    { "type": "color", "color": 2, "count": 25 },
    { "type": "boxes" },
    { "type": "grass" },
    { "type": "items", "count": 3 }
  ],
  "stars": [2000, 5000, 8000]
}
```

- Every grid is a list of strings, one character per cell, and all grids are
  the same size as `board` (3x3 to 12x12). `.` means nothing on that layer.
- `board`: `.` playable, `#` hole. `boxes`: layer count `1`–`3`.
- `colors`: 3 to 6. Goal colors are 0 red, 1 blue, 2 green, 3 yellow,
  4 purple, 5 orange.
- `goals`: `color` needs `color` and `count`. For `boxes`, `grass` and `items`,
  `count` defaults to everything the level has.
- `itemSpawns`: extra items that drop in during play (at most 2 on the board at
  once).
- `stars`: the 2-star and 3-star scores are the 2nd and 3rd values; any win
  earns 1 star. The first value only marks the score bar.

**Validation:** loading checks the whole file and lists every problem at once.
If any level is broken, the game shows the list instead of starting, and so do
`flutter test` and the balancing tool. It catches:

- a layer of the wrong size, or an obstacle on a hole;
- a box sharing a cell with grass, ice, an item, an exit or a starting tile;
- a goal asking for more than the level has, or for something it doesn't have;
- a color goal outside the level's colors;
- items without an `items` goal, or a box on a default exit cell (items could
  never get out);
- missing fields, out-of-range numbers, and stars that don't increase.

## Game flow

- A move counts only if the swap is valid. The goals in the HUD count down as
  each step of the animation finishes.
- **Win:** when every goal is done, the leftover moves turn into rockets that
  fire one after another (the bonus round), plus 100 points per move. Then
  every booster left on the board fires.
- **Lose:** when moves run out. "+5 moves" (paid in coins) continues the level;
  "give up" ends it and costs a life.

## Balancing bot

```bash
dart run tool/balance.dart              # all levels, 200 runs each
dart run tool/balance.dart --level 10   # one level
dart run tool/balance.dart --runs 50
```

The bot is greedy and looks one move ahead. It scores each valid swap by what
its match would do for the goals (goal colors, grass, boxes next to it, tiles
under items, boosters made or fired) and plays the best one. It doesn't
foresee cascades and doesn't plan, so it is weaker than a person. Use its win
rate as a floor for difficulty.

Targets used for tuning: levels 1–5 near 100%, each new obstacle introduced
alone at about 80–100%, mixes at 55–90%, and three peaks: level 10 about 50%,
level 15 about 40%, and level 20 about 25%. Stars come from the bot's winning
scores: 2 stars at the median, 3 at the 80th percentile.

Results (200 runs per level):

| Level | Name | Introduces | Moves | Bot win rate | Avg moves left (wins) | Win score p50 / p80 |
|---:|---|---|---:|---:|---:|---:|
| 1 | First Steps | basics | 18 | 100% | 14.4 | 5630 / 9200 |
| 2 | Two Colors | two goals | 20 | 100% | 15.6 | 9880 / 15040 |
| 3 | New Shapes | board shapes | 18 | 98% | 7.2 | 4040 / 5180 |
| 4 | Power Up | bigger goals (boosters pay off) | 20 | 100% | 10.4 | 6800 / 8660 |
| 5 | Triple Trouble | three goals | 22 | 99% | 8.9 | 5420 / 6700 |
| 6 | Boxes! | boxes | 15 | 100% | 9.0 | 5100 / 7030 |
| 7 | The Garden | grass | 17 | 98% | 8.2 | 5980 / 8200 |
| 8 | Sturdy Boxes | 2-layer boxes | 17 | 98% | 7.6 | 6050 / 8150 |
| 9 | Frozen | ice | 16 | 95% | 6.0 | 5960 / 7900 |
| **10** | **Fortress** | **peak** | 18 | **53%** | 3.6 | 7590 / 9500 |
| 11 | Treasure Drop | items | 24 | 81% | 11.0 | 8000 / 10110 |
| 12 | Thin Ice | ice + colors | 15 | 86% | 4.6 | 5820 / 7630 |
| 13 | Overgrown | grass + boxes | 14 | 81% | 4.7 | 6490 / 8150 |
| 14 | Buried Treasure | items + boxes | 22 | 60% | 6.5 | 8590 / 10840 |
| **15** | **Winter Garden** | **peak** | 24 | **40%** | 5.6 | 10090 / 12370 |
| 16 | Iron Crates | 3-layer boxes | 14 | 82% | 3.9 | 5420 / 7610 |
| 17 | Garden Path | items + grass | 28 | 63% | 8.3 | 7970 / 10190 |
| 18 | Crossroads | shape + ice + boxes | 16 | 66% | 2.9 | 3830 / 4780 |
| 19 | Everything at Once | all obstacles | 24 | 59% | 7.9 | 9270 / 11130 |
| **20** | **Grand Finale** | **peak** | 32 | **24%** | 4.5 | 6240 / 7310 |

## Feel, sound and performance

### Effects

- **Swap, fall and landing:** swaps take 0.14 s. Falls follow a gravity-like
  curve (time grows with the square root of the drop), then the tile squashes
  slightly as it lands.
- **Clears:** each tile pops (grows, then shrinks) at its own delay in the
  chain and throws particles in its color (gold for boosters). Boxes throw
  wood chips, ice throws shards, grass throws leaves, collected items throw
  gold.
- **Boosters:** beams for rockets, rings for bombs, a flying propeller, and
  colored lines for the rainbow ball.
- **Shake and praise:** the board shakes in proportion to the blast
  (`shakeFor` in `audio/juice_rules.dart`), with a matching vibration if
  it's turned on. Praise appears on the third pass of a chain and grows with
  the chain length (رائع! ← مذهل! ← خرافي!).

### Sound

- Every step of a turn is mapped to timed sound cues by `cuesFor`, a pure,
  tested function. The match chime climbs with each cascade, and each booster
  and obstacle has its own sound. Repeats of the same sound are merged and
  capped so big chains don't turn into noise.
- `SoundService` plays the effects through small player pools (no new player
  per sound) and loops the music. It follows the sound and music settings
  immediately, pauses everything in the background, and starts the music on
  the first tap (browsers block audio before that). A missing or broken file
  is just silent, never a crash.
- **Replacing the sounds:** put a real file with the same name in
  `assets/audio/sfx/` (the names are listed in the `Sfx` enum) or
  `assets/audio/music/theme.wav`. No code changes are needed. The current
  files are original placeholders generated by
  `dart run tool/generate_placeholder_audio.dart`.

### Performance

- Each tile, booster and obstacle look is drawn **once** per cell size into an
  image (`SpriteCache`), at the screen's pixel density. A frame then draws
  about 80 cached images instead of rebuilding paths, gradients and text for
  every tile. Propellers and rainbow balls spin by rotating their image.
- The board background (slots, grass, exits) is recorded once and replayed.
  It is re-recorded only when grass is cleared or the board is resized.
- All particles live in one component with plain lists, capped at 400.
- **Measuring on a phone:** turn on "Show FPS" in the debug menu, or run
  `flutter run --profile` and use the performance overlay in DevTools. The
  numbers from the browser preview used during development aren't reliable
  (screenshots stall rendering there), so 60 FPS on a mid-range Android phone
  still needs to be confirmed on a device.

## Meta game

### Lives

- At most 5. A life is lost only on a **loss** (choosing "give up" instead of
  buying "+5 moves") or when **leaving a level mid-play**. Winning costs nothing.
- If the app closes while a level is open, that counts as leaving it: the
  next launch takes the life. Otherwise closing the app would undo losses.
- One life refills every 30 minutes. Only two values are saved: the life count
  and the time the current countdown started. Every read works out the
  refills since then, so they are correct after the app was closed or in the
  background. No timer counts lives; the one-second timer on the map only
  redraws the countdown.
- **Clock moved back:** the profile also saves the latest time it has seen,
  and uses whichever is later, that or the device time. Moving the clock back
  therefore pauses refills instead of granting lives. Setting it forward again
  returns to exactly the honest state. If the saved time is more than 2 days
  ahead (a corrupted value), it is ignored, so refills can't freeze forever.
  Moving the clock *forward* can't be detected without a server.

### Coins and boosters

- Coins come from wins (more for more stars). They pay for "+5 moves",
  refilling lives and booster packs. The shop is a placeholder with free coins
  and no real payments.
- Pre-level boosters (rocket, bomb, rainbow) are picked in the pre-level popup
  and placed on random plain tiles (never iced ones) before the first move.
- In-level boosters cost no move:
  - **hammer:** hits one cell. It clears the tile (firing a booster there),
    breaks ice, or removes one box layer. It does nothing on an item or a
    hole, and then isn't used up.
  - **arrow:** clears the tapped tile's row, like a rocket through boxes and
    ice.
  - **shuffle:** rearranges the board.
- A booster is taken from the inventory only after it actually did something.
  Boosters only work while the level is in play: never during the bonus
  round, never after a win or loss. Since they use no move, they can finish
  the goals (a win) but never cause a loss.
- Each booster unlocks at a level and gets a one-time explanation popup on the
  map.

### Economy config

Everything tunable is in `assets/config/economy.json`: lives and refill time,
starting coins, win rewards per star count, the price and amount of "+5 moves",
the price of refilling lives, and for each booster its price, pack size,
unlock level and starting stock. Missing or invalid values fall back to the
defaults in `economy_config.dart` and are printed in debug builds.

### Saving

The whole profile is one JSON document with a `version` field, stored under a
single shared_preferences key. It is saved after every change (levels,
purchases, booster use, settings) and when the app goes to the background.

- **Loading never crashes.** Missing data gives a fresh player. A document
  that isn't JSON, isn't an object, or comes from a newer version also starts
  fresh. A bad field (a negative number, a wrong type, an unknown booster)
  falls back on its own while the rest is kept.
- **Changing the format:** raise `SaveData.currentVersion` and add a step to
  `SaveData.migrations` that turns the previous version's JSON into the new
  one. Steps run in order, so a very old save goes through each of them. A
  version-0 migration (an older prototype format) is included as an example
  and is tested.

### Screens and the back button

Map → pre-level popup → game, plus the shop, settings (sound, music,
vibration) and the debug menu (☰ bug icon on the map: unlock all, +1000 coins,
lose or refill lives, **reset progress**, booster test boards).

The Android back button:

| Screen | Back does |
| --- | --- |
| Map | closes the app (progress is already saved) |
| Shop / popups / sheets | closes them |
| Level, playing | asks "Quit? You'll lose a life" |
| Level, lost popup | gives up (the life is lost) and returns to the map |
| Level, won popup | returns to the map (the win is already counted) |
| Level, bonus round | ignored until the win is counted |
| Booster test boards | returns to the map, no life involved |

The app is locked to portrait (in code and in the Android manifest).

## Debug menu

Tap the bug button on the map. Unlock all levels to open any of them from the
map directly. The booster boards are goal-free boards with 99 moves and free
boosters, where tapping a booster fires it in place.
  - **Combos:** the two boosters sit side by side in the middle row; swap them.
  - **Rainbow + plain tile:** swap the rainbow ball with any neighbor.
  - **Each booster alone:** tap a booster to fire it.
  - **Chain:** tap the rocket on the left of row 3. It hits the vertical
    rocket, which hits the bomb, which hits the rocket on the bottom row.
  - **Everything:** every pair at once, for stress-testing chains.

The hint pulses two tiles after 5 seconds without a move; the shuffle runs on
its own when no move is left.

## Replacing the art

Tiles, boosters and items are drawn in `lib/game/tile_painter.dart`. Boxes,
grass, ice and exits are in `lib/game/obstacle_painter.dart`. To use images,
load sprites in `CrownGame.onLoad` and draw `Sprite`s in
`TileComponent.render` and `BoardComponent._renderObstacles`. All user-facing
text is in `lib/ui/strings.dart`.

## What's next

All five phases are done. Natural next steps: real art and sounds in place of
the placeholders, confirming 60 FPS on a mid-range Android phone, more levels
(each one is just a JSON file), and a real store if payments are ever wanted.
