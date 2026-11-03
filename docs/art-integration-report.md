# Art integration: the "Pocket Grove" icons

Source: `pics1/images (6).jpg`, a single contact sheet with five icons (the folder is git-ignored; the
sheet is never bundled). Each icon was cut out of the sheet (background removed with an edge flood-fill,
1 px erode and soften), centered in a transparent 256x256 PNG and saved in `src/assets/art/`.
The user decided to use only these five at first.

A second batch of seven followed as individual 512x512 PNGs (`pics1/`): the alpha of each body was lifted
from about 252 to a solid 255, each was cropped to its content and fitted into the same 256x256 square.

## Where each icon is used

| File | Used for | Where in code |
| --- | --- | --- |
| `match_sunberry.png` | Tile color 0 (the red tile) | `drawPiece` in `src/art.ts` (board sprites, HUD goal chips, tutorial/booster previews) |
| `match_spiral_leaf.png` | Tile color 2 (the green tile) | same |
| `match_bellflower.png` | Tile color 4 (the purple tile) | same |
| `obstacle_thorn_knot.png` | The one-hit crate (`box`, 1 hit), on the board and as the box goal icon | `drawBox` (hp 1) in `src/art.ts` |
| `booster_pollen_pinwheel.png` | The propeller special tile (it still spins in the flight animation) | `drawPropeller` in `src/art.ts` |
| `match_blue.png`, `match_yellow.png`, `match_orange.png` | Tile colors 1, 3 and 5 | `drawPiece` |
| `special_rocket.png` | Both rockets; drawn pointing right, turned by the code for the vertical one and for each flying head | `drawRocket` |
| `special_bomb.png` | The bomb | `drawBomb` |
| `special_light.png` | The light ball (the renderer still spins it) | `drawLight` |
| `item_egg.png` | The egg, on the board and as its goal icon | `drawEgg` |

## Interface icons

A third batch of 21 (`currency_*`, `reward_*`, `nav_*`, `ui_*`, `booster_*`) went through the same steps at
192x192 into `src/assets/ui/`. The code still writes emoji in its strings: `src/uiIcons.ts` maps each known
emoji to its icon and swaps it in as text reaches the page (a MutationObserver, before paint), so every
toast, button and modal is covered. Icons are sized in em (`img.ic`), so they follow the local font size.
The rocket, bomb and light ball reuse their board art.

## How it works

* `src/artImages.ts` imports the twelve files, preloads them (`loadArt`, awaited in `src/boot.ts` with a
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
* All six tiles are bitmaps now, so the board reads as one set.

## Expected assets that are missing (placeholders kept)

* Obstacles: two-hit crate, chest, ice (layers), grass, carpet, exit marker, and the lock icon.
* Room task and area icons (about 58 tasks, such as the chair, fountain and candle): still emoji.
* Map and progress markers: level nodes, star ratings (drawn in code).
* The hammer, arrow and cannonball tools that fly on the board (the booster buttons have icons).

Drop individual transparent PNGs for any of these in `src/assets/art/` with the same naming pattern
(`match_*`, `obstacle_*`, `booster_*`, `currency_*`, `ui_*`, `map_*`) and they can be wired the same way.
