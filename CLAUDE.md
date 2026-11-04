# Crown Cascade: working notes for Claude

Original match-3 game (Vite + TypeScript + Canvas 2D), Arabic-first UI with English, French,
Spanish and German (src/i18n.ts, tables in src/i18n/). Android app via Capacitor (android/).

## Keep every copy in sync
The owner works from the computer, from cloud sessions and from the phone. GitHub is the one
source of truth:
- Work on branch `phase-e-meta-loop` (unless the owner names another). Pull before starting.
- After every finished change: `npx tsc --noEmit`, `npx vitest run`, `npm run build`, then commit
  and push. Never leave work only in a local or cloud checkout.
- Every push builds the APK on GitHub (.github/workflows/android.yml) and publishes it at
  https://github.com/fadelalaa1/crown-cascade/releases/tag/apk-latest — the owner installs it on
  the phone from there. Tell them when a new build is on its way.
- On the computer: `git pull`, then `npm.cmd run apk:sync`, `apk:debug`, `apk:install` (scripts/android.mjs)
  when the phone is on the cable.

## Rules
- Keep game logic deterministic; presentation tuning lives in src/feel/feelConfig.ts.
- Every visible string goes through t() with Arabic as the key; tests/i18n.test.ts fails on gaps.
- Original art only: never copy another game's art, names or levels.
- Report to the owner in Arabic (Levantine).
