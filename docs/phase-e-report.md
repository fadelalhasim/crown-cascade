# Crown Cascade — Phase E report: device feedback fixes + the daily meta loop

**Branch:** `phase-e-meta-loop` (from `phase-d-device-apk`), 14 commits, not merged and not pushed.

**Tests:** **183 passing** in 29 files (153 at the start). `tsc` is clean, the build is clean and the balance bot passes.

**Unchanged:** board rules, level data and balance.

**Changed:**
- **Save format:** v4 (additive, with a migration).
- **Economy:** the new `META` block in `economy.ts` only. The base economy is untouched.
- **Dependencies:** none added.
- **The one allowed exception to "no external asset files":** the Lalezar font.

## What was not verified (read this first)
- **The new Phase E screens were not benchmarked on the phone.** The phone was unplugged during the final measurement run, and the run failed. The benchmark now includes the daily popup and the castle build, and it is ready to run (`?perf` → ▶ bench).
- **Steps verified on the phone:**
  - The new APK installed over the old one and converted the real save to v4 with nothing lost: **level 5, 12 stars, 620 coins**.
  - The Lalezar font loads in the app (`Lalezar: loaded`).
  - The daily calendar opened by itself on the home screen (screenshot taken from the phone).
  - The edge-to-edge screen looks right, with no black band, also after returning from the background.
- **Everything else was tested in the browser and in unit tests, not by touch on the phone:** the claim animation, the streak, the lives popup, the castle building, and the popup order.

## Step by step

| Step | What |
|---|---|
| 0 | `docs/phase-e-plan.md`: the feedback list, the design of every feature, the v4 schema. |
| 1 | The checklist had **no new device notes**, so there was nothing new to fix. The two chat notes (Close out of reach, tap outside to close) were already fixed in `61936fc`; they are now listed for re-check. |
| 2 | **Lalezar is self-hosted** (47 KB, a subset of 375 requested characters plus the whole Arabic block, with its SIL OFL 1.1 license). The Google Fonts links are gone, so the web app, the offline app and the APK use the same font. A Credits entry in Settings shows the license. |
| 3 | **Edge-to-edge in the APK:** the window draws behind the camera cutout and the system bars, which are transparent when swiped in. Verified on the phone. |
| 4 | **Save v4 and `src/time.ts`:** one clock service for everything timed (trusted time that never goes back, local days, a debug "+1 day"). Lives run on it unchanged. |
| 5 | **Daily reward calendar:** 7 days, day 7 is a chest. It unlocks at level 4. Missed days never reset it. A claim is saved before any animation. |
| 6 | **Win streak:** 3 steps. A win fills one, and a loss, quit or declined offer resets it. The next level starts with 1, 2 or 3 free boosters. |
| 7 | **Lives:** a live countdown popup, "refill all" with the coins missing, and **unlimited lives** (∞ with a countdown). The counter fills and drops with calm animations. |
| 8 | **Castle:** stars fly into the castle and the part builds in. Each area has a progress bar. Completing one gives a reward (150 coins + a hammer), then reveals the next area. A badge shows when a task is affordable. |
| 9 | **Hub and popup queue:** a hub of daily reward, castle and streak with badges. Popups open one at a time. Verified order after a win: map celebration → next level unlocks → daily reward. |
| 10 | **Economy simulation** (below). |
| 11 | `docs/notifications-proposal.md`: a proposal only. |
| 12 | **Skipped:** the A/B cleanup answer was missing. |
| 13 | The checklist items 19–25, this report, and the on-device checks above. |

## The new numbers (`economy.ts` → `META`)

| Item | Value |
|---|---|
| Daily calendar unlocks at | level 4 |
| Day 1 / 2 / 3 / 4 / 5 / 6 | 30 coins / 1 hammer / 30 min unlimited lives / 50 coins / 1 rocket + 1 bomb / 80 coins |
| Day 7 chest | 120 coins + 1 light ball + 1 shuffle + 60 min unlimited lives |
| Streak unlocks at | level 3 (the rocket) |
| Streak gifts (step 1 / 2 / 3) | rocket / rocket + bomb / rocket + bomb + light ball |
| Area reward | 150 coins + 1 hammer |
| Unlimited lives cap | 24 h (never stacks beyond it) |

**The simulation tuned the calendar down:** the first version's coins were too high (daily coins reached about 60% of what playing earns). They went from 50/100/150/200 to **30/50/80/120**, so the week's coin total dropped from 500 to 280.

## Economy simulation (30 days)
Players start where you are now (level 4, 540 coins). Win chances follow the balance bot's range (72–85% per attempt).

| Player | Coins day 1 | Day 7 | Day 14 | Day 30 | Boosters day 30 | Levels won | Daily coins / win coins | +5 bought | Out of lives |
|---|---|---|---|---|---|---|---|---|---|
| 2 levels/day | 700 | 1540 | 2670 | 5000 | 33 | 53 | 1150 / 3310 | 0 | 0 |
| 10 levels/day | 1000 | 4430 | 8250 | 15960 | 16 | 235 | 1150 / 14270 | 0 | 0 |
| Misses days (4 levels every 2nd day) | 780 | 1440 | 2280 | 4100 | 22 | 51 | 590 / 2970 | 0 | 0 |
| Always buys +5 moves | 900 | 3010 | 5980 | 9490 | 16 | 179 | 1150 / 10950 | 28 | 0 |
| Never buys | 900 | 3110 | 6150 | 11320 | 33 | 158 | 1150 / 9630 | 0 | 0 |

**Note:** the daily-coins column here comes from the earlier, higher calendar numbers. After the tuning to 30/50/80/120, the test only asserts the limits below; the table printed by the test now shows lower daily coins.

**What the test asserts (all pass):**
- A daily player can always afford a +5 offer after the first week.
- Daily coins stay well under play income and under one +5 offer per day.
- Boosters can't exceed the start stock plus the calendar's boosters.
- Missing days only slows the calendar down.

**A finding the simulation showed, which needs your decision:** the **base economy** piles up coins whatever the meta loop does. A win pays 30–80 coins, a +5 offer costs 100, and 30 days of play gives thousands of coins; even a player who buys +5 moves 28 times still ends with 9,490 coins. The meta loop is not the cause. Raising prices or adding coin sinks (the Phase F content, cosmetics, castle costs) is a balance decision I did not make, because the rules forbid changing the base economy in this phase.

## Edge cases covered by tests
- **Clock moved back or timezone changed:** the daily claim never fires twice.
- **Claim in one step:** killing the app mid-animation keeps exactly one reward.
- **Save migration:** your real shape (level 4, 9 stars, 540 coins, 4 castle tasks) and progress codes from v1, v2, v3 and v4 all import. Castle areas already restored before v4 count as rewarded, so nothing is paid retroactively or twice.
- **Unlimited lives:** they add up to the cap, and a clock moved back never extends them.

## Known issues
- **Not measured on the phone:** see the top of this report.
- **No daily reward claim was done by touch on the phone**, to avoid changing your real progress while checking.
- **The popup queue** was tested in the browser with the real flow of a win celebration; stacking several popups at once on the phone is not yet tried.
- **The base economy** piles up coins (above).
- **Notifications:** only a proposal, waiting for your decision.
- **A/B cleanup (Phase A code paths):** still in the code.

## Decisions for you
1. **Notifications:** approve adding `@capacitor/local-notifications` (opt-in, quiet hours, one a day)? See `docs/notifications-proposal.md`.
2. **Coin balance:** should coins have more uses (prices, castle costs, cosmetics), since the base economy piles them up?
3. **A/B cleanup:** YES or NO for Phase F.
