# Local notifications: proposal only (Phase E Step 11). Nothing has been implemented.

## What and why
Two friendly reminders, **opt-in only**:
1. **"Your lives are full"**: when a refill completes while the app is closed (only if lives were below 5 when the player left).
2. **"Today's gift is ready"**: once a day, at the player's usual play time, but only if they didn't open the game that day.

Both are computed on the phone and fire with no internet. There's no server, no tracking and no ads.

## Dependency (needs written approval)

| Package | Version | Why | Web fallback |
|---|---|---|---|
| `@capacitor/local-notifications` | 8.3.1 (peer `@capacitor/core` ≥ 8) | The official Capacitor plugin. Schedules notifications on the device without any server, and handles the Android 13 permission. | None: the web app and PWA don't get reminders, and the setting is hidden there. |

**Justification:**
- It's the only way to remind a player while the app is closed without a server.
- It is official, small, and maintained with Capacitor itself, and it adds no internet permission.

## Android permissions
- **`POST_NOTIFICATIONS`** (Android 13+): a runtime prompt. **We ask only when the player turns reminders on in Settings, never at first launch.** If they decline, the toggle switches back off and a short line explains how to enable notifications later in the phone's settings.
- **No exact alarms** (`isExactNotification: false`). A reminder that comes a few minutes late is fine, so we skip `SCHEDULE_EXACT_ALARM` and `USE_EXACT_ALARM`. Those prompts are heavy, and Google Play scrutinizes exact alarms.
- **No `allowWhileIdle`.** It isn't needed for these reminders, and it's rate-limited by the system anyway.

## Rules (all numbers would live in `economy.ts` / `META`)
- **Opt-in:** a "Reminders" setting in Settings, **off by default**. It's offered once, in a calm popup after the player claims a daily reward for the 3rd time, and never again if they say no.
- **Quiet hours:** never between 22:00 and 09:00 local time. A reminder due in that window moves to 09:00.
- **Frequency:**
  - at most **one notification per day** in total;
  - never within 2 hours of the player having last closed the app;
  - and none at all if the game was played today (for the daily gift).
- **Content:** short, warm, in Arabic, with no pressure or fake urgency. For example: "أرواحك رجعت كاملة ❤️" and "هديتك اليومية بالقلعة 🎁".
- **Cancelling:** opening the app cancels anything pending and reschedules from the current state. Turning the setting off cancels everything.
- **Clock and timezone:** schedules are computed with the shared time service (`src/time.ts`). A clock moved back or a timezone change can at worst move a reminder; it never sends more than one a day.

## Tests (if approved)
- A pure scheduler: state → the list of notifications to schedule, covering quiet hours, the daily cap, "played today", lives already full, and the setting being off. Tested with the fake clock.
- The platform layer gets `scheduleReminders()` / `cancelReminders()`; the web version does nothing. A mocked native test like the existing ones.
- On the phone: the permission prompt only from Settings, reminders arriving, and nothing during quiet hours.

## Decision needed
Approve adding `@capacitor/local-notifications` and building this as described, or keep the game without notifications.
