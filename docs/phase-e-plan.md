# Crown Cascade — Phase E plan: device feedback fixes + the daily meta loop

- **Branch:** `phase-e-meta-loop` from `phase-d-device-apk` (61936fc).
- **Baseline:** 153 tests in 24 files, clean build.

## 1. Owner feedback → fix list

**Checklist notes:** the "Owner's device-checklist feedback" section of the Phase E prompt still holds the template text, and `docs/device-checklist-ar.md` has no notes under any of its 18 items. **There are no new device notes to fix.**

The only owner feedback since Phase D came directly in chat, and it was already fixed in `61936fc`:

| # | Note | Cause | Fix | Verify |
|---|---|---|---|---|
| F1 | "In the tasks list, Close is far down; I have to scroll" | The action row sat after a long list in a scrolling panel | Sticky action row in every popup | Done (browser check at 392×786). Owner re-check: checklist |
| F2 | "Tapping outside the popup should close it" | No backdrop handler | Tap outside = the back action, for close/cancel popups (not win, not offer) | Done. Owner re-check: checklist |

Known Phase D gaps, which this phase fixes:

| # | Gap | Plan | Verify |
|---|---|---|---|
| G1 | The APK shows the system font (no internet) | Step 2: self-host Lalezar | Screenshot from the phone |
| G2 | A black band at the camera cutout in the APK | Step 3: edge-to-edge window, cutout mode `shortEdges`, SystemBars `insetsHandling: native` (the phone's WebView is 155, and ≥ 140 gives correct `env()` values) | Phone screenshots: home, play, after resume |
| G3 | Back button, touch and audio latency, 120 Hz never tried by hand | Kept in the owner's checklist (marked "re-check") | Owner |

**A/B cleanup:** not answered (YES/NO missing), so **Step 12 is skipped**, and the Phase A paths stay.

## 2. Meta features: design (defaults marked ⚙, all numbers in `economy.ts`)

### 2.1 Time service (`src/time.ts`), the base of everything timed
- **`now`:** wall clock, injectable (`setClock` for tests and the debug menu).
- **`trustedNow(save)`:** never earlier than the highest time already seen (`lastSeenMs`). Moving the clock back pauses everything; nothing is granted and nothing is punished. A saved time more than 2 days ahead is treated as corrupted and dropped (the existing lives behavior, moved here unchanged).
- **`dayNumber(ms)`:** a local calendar day = `floor((ms − tzOffset(ms)) / 24 h)`, with the device's **current** offset rules.
- **Daily claim rule:** a reward is waiting when `dayNumber(trustedNow) > dayNumber(lastClaimMs)`, with both computed with the current offset. A timezone change shifts both sides equally, so travelling can't produce an extra day; the most it does is move midnight.
- **Forward clock jumps:** at most **one** day step per claim (the calendar never skips ahead). Timers (unlimited lives) only count down, so a jump ends them instead of granting anything. Lives are capped at 5. The unlimited-lives total is capped (⚙ 24 h).
- **Lives** move onto this service with the same behavior (the existing tests must keep passing).

### 2.2 Daily reward calendar (Step 5)
- **When:** unlocks at ⚙ level 4 (after the level-1–3 lessons). The owner, at level 4, has it now.
- **Rewards:** 7 days, then a new week. Missed days don't reset; the calendar just continues.

  | Day | Reward |
  |---|---|
  | 1 | ⚙ 50 coins |
  | 2 | ⚙ 1 hammer |
  | 3 | ⚙ 30 min unlimited lives |
  | 4 | ⚙ 100 coins |
  | 5 | ⚙ 1 rocket + 1 bomb |
  | 6 | ⚙ 150 coins |
  | 7 | **chest:** ⚙ 200 coins + 1 light ball + 1 shuffle + 60 min unlimited lives |

- **Save:** `daily: { next: 0..6, lastClaimMs: number | null, weeks: number }`.
- **Claim:** the save is written first, then the animation plays (tile opens, items fly to the coin counter, booster icon and lives). Killing the app mid-animation keeps exactly one claim (tested).
- **Auto-open:** once per day, on home or map; never in a level, never over a tutorial. It can be reopened from the hub button, which shows a badge.

### 2.3 Win streak (Step 6)
- **Meter:** `streak: 0..3`. Every win adds a step; a loss, quit or declined offer resets it to 0. Buying +5 moves and then winning still counts.
- **Gifts:** at the next level start, the current step gives free pre-level boosters: step 1 → rocket; step 2 → rocket + bomb; step 3 → rocket + bomb + light ball ⚙. They are placed with the existing deterministic placement and shown as the existing free gift (no words on the board).
- **Unlock:** from ⚙ the rocket's unlock level (3). Not applied on levels that start with a lesson (the lesson's seed search stays clean); wins there still count.
- **Before quitting or declining the offer:** a calm line in the popup: "ستخسر سلسلة الفوز (2/3)".
- **Display:** the meter shows on the pre-level popup and the map hub.

### 2.4 Lives (Step 7)
- **The "no lives" popup:**
  - a live countdown;
  - "refill all" for ⚙ 150 coins (the existing price), with the missing coins shown when short;
  - a "wait" option.
- **Unlimited lives:** `unlimitedLivesUntilMs`. While active, `lives()` reports full and `loseLife` does nothing. The counter shows ∞ with a countdown. Grants add on top of the remaining time, capped at ⚙ 24 h.
- **Animations:** a short, satisfying fill when lives reach full while the game is open, and a calm one when a life is lost.

### 2.5 Castle (Step 8)
- **Spending a star:** stars fly from the counter to the task, the part builds in (it rises with a spring and dust puffs, procedural), plus a sound and haptics.
- **Area progress:** a progress bar per area. Completing an area gives a celebration and a reward of ⚙ 150 coins + 1 hammer, then reveals the next area.
- **Save:** `castleRewarded: string[]` (areas whose reward was given). The migration marks areas that are **already complete** as rewarded, so nothing is paid twice.
- **"Next task" badge** when the stars cover the cheapest open task.

### 2.6 Hub and popup queue (Step 9)
- **The hub:** on home and the map, one row of buttons (daily reward, castle tasks, streak meter) with badges. Settings stays in the top bar.
- **The popup queue:** popups wait in a queue. One shows when no popup is open, no tutorial is running and no level is being played; the next shows after it closes. The order after a win: map celebration → area complete → daily reward.
- **Android back:** popup → map → home → exit confirm (existing).

## 3. Save v4 (additive)

| Field | Type | Default / migration from v3 |
|---|---|---|
| `daily` | `{ next, lastClaimMs, weeks }` | `{ 0, null, 0 }` |
| `streak` | `number` 0–3 | `0` |
| `unlimitedLivesUntilMs` | `number \| null` | `null` |
| `castleRewarded` | `string[]` | ids of areas already complete in v3 |
| `stats` | `{ firstPlayMs, daysPlayed, lastPlayDay }` | `{ lastSeenMs ?? null, 0, null }` |

- **Migrations:** v1 → v2 → v3 → v4 all chain, tested with codes from every version.
- **The owner's real shape:** level 4, levelStars `{1:3, 2:3, 3:3}`, 540 coins. Its migration is tested explicitly.

## 4. Decisions for the owner (defaults used meanwhile)
1. **Daily reward amounts** (table above), the **streak gifts** and the **area reward**: the defaults are tuned by the Step 10 economy simulation.
2. **Notifications** (Step 11): proposal only; the decision comes in the final report.
3. **A/B cleanup:** skipped, since there's no answer. Say YES in Phase F if wanted.

## 5. The one approved exception to "no external asset files"
**The Lalezar font** (`public/fonts/lalezar*.woff2`):
- self-hosted under the **SIL Open Font License 1.1**, with the license text next to it;
- approved by the owner for Phase E;
- the only non-procedural file in the project.

Nothing else (images, sounds) may be added as a file.
