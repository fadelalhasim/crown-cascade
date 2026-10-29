# Art integration: the five "Pocket Grove" icons

Source: `pics1/images (6).jpg`, a single contact sheet with five icons (the folder is git-ignored; the
sheet is never bundled). Each icon was cut out of the sheet (background removed with an edge flood-fill,
1 px erode and soften), centered in a transparent 256x256 PNG and saved in `src/assets/art/`.
The user decided to use only these five and to leave every other placeholder as it is.

## Where each icon is used

| File | Used for | Where in code |
| --- | --- | --- |
| `match_sunberry.png` | Tile color 0 (the red tile) | `drawPiece` in `src/art.ts` (board sprites, HUD goal chips, tutorial/booster previews) |
| `match_spiral_leaf.png` | Tile color 2 (the green tile) | same |
| `match_bellflower.png` | Tile color 4 (the purple tile) | same |
| `obstacle_thorn_knot.png` | The one-hit crate (`box`, 1 hit), on the board and as the box goal icon | `drawBox` (hp 1) in `src/art.ts` |
| `booster_pollen_pinwheel.png` | The propeller special tile (it still spins in the flight animation) | `drawPropeller` in `src/art.ts` |

## How it works

* `src/artImages.ts` imports the five files, preloads them (`loadArt`, awaited in `src/boot.ts` with a
  2.5 s cap, so a slow or failed load never blocks the game) and hands out the decoded image (`artImage`).
* The drawing functions ask for a bitmap first and keep their own drawing as the fallback (not loaded
  yet, failed to load, or no `Image` as in the Node tests). Sprites are cached as before, so there is no
  per-frame cost.
* Aspect ratio and transparency are kept (square draw, no stretching). The colorblind symbols are still
  drawn on top of the three tile icons. No game logic, layout or `FEEL` value changed.
* Tests: `tests/artImages.test.ts` (files are real 256x256 RGBA PNGs; fallback without `Image`; exactly the
  matching art is replaced; a failed load is tolerated).

## Choices to know about

* The thorn knot stands in for the one-hit crate and the pinwheel for the propeller. The sheet names them
  an obstacle and a booster, but those are the closest existing roles. Two-hit crates (with the iron
  bands) keep their drawing.
* The three tile icons are matched by color only (red, green, purple). The blue drop, yellow star and
  orange flower tiles stay procedural, so the set is mixed until their icons exist.

## Expected assets that are missing (placeholders kept)

* Match pieces: blue tile, yellow tile, orange tile (each needs its own icon), and the egg/collectible item.
* Obstacles: two-hit crate, chest, ice (layers), grass, carpet, exit marker, and the lock icon.
* Boosters: rocket (horizontal/vertical), bomb, light ball, hammer, arrow, cannonball, shuffle.
* Currencies and rewards: coin, star, heart (lives), gift/chest reward, streak flame.
* Interface icons: sound, settings, pause, back/close, nav-bar tabs (map, gifts, home, streak), task and area icons.
* Map and progress markers: level nodes (current, done, locked), star ratings, area markers.

Drop individual transparent PNGs for any of these in `src/assets/art/` with the same naming pattern
(`match_*`, `obstacle_*`, `booster_*`, `currency_*`, `ui_*`, `map_*`) and they can be wired the same way.
