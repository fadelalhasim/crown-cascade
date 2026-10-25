# Android release preparation (Phase D Step 11): notes only, nothing done yet

The current APK is a **debug** build: it is signed with Android's debug key, allows WebView debugging, and can't be uploaded to Google Play. This page describes the steps to a release. **None of them have been done.**

## 1. Release keystore (the app's identity, forever)
- **What it is:** Google Play identifies the app by its signing key. Lose the upload key and you need Google's reset process; lose the key without Play App Signing and you can never update the app again.
- **Create one, once:** with the JDK's `keytool`:

```powershell
& 'D:\CrownCascade-tools\jdk-21\bin\keytool.exe' -genkeypair -v -keystore D:\CrownCascade-keys\crowncascade-upload.jks -alias upload -keyalg RSA -keysize 4096 -validity 10000
```

- **Keep it safe:**
  - **Never in git:** `.gitignore` already ignores `*.jks`, `*.keystore`, `*.apk` and `*.aab`, so keep the file outside the repo.
  - Keep **two offline backups** (for example a USB drive and an encrypted cloud copy), plus the passwords in a password manager.
  - Use **Play App Signing** (the default): Google holds the app signing key, and you keep only the upload key, which Google can reset if it is lost.
- **Give the build the key** with local, uncommitted Gradle properties (for example in `D:\CrownCascade-tools\gradle-home\gradle.properties`): `CC_STORE_FILE`, `CC_STORE_PASSWORD`, `CC_KEY_ALIAS`, `CC_KEY_PASSWORD`. Then reference them in a `signingConfigs.release` block in `android/app/build.gradle` (to be added).

## 2. Build a signed App Bundle (AAB)
Google Play takes `.aab`, not `.apk`.

```powershell
npm.cmd run apk:sync
cd android; .\gradlew.bat bundleRelease   # with JAVA_HOME / GRADLE_USER_HOME as scripts/android.mjs sets them
```

Output: `android/app/build/outputs/bundle/release/app-release.aab`.

**Before the first release:**
- [ ] A `release` build type with `minifyEnabled true` (R8) and a check that the game still works.
- [ ] WebView debugging off in release (Capacitor turns it off for non-debuggable builds; verify).
- [ ] The `?debug` / `?perf` menus can't be opened from the app (the APK has no address bar; confirm nothing else opens them).
- [ ] An `apk:release` script (to add).

## 3. Versioning rules
- `versionCode` (in `android/app/build.gradle`) must **increase with every upload**. It is now **4**.
- `versionName` is what players see. It is now **0.4.0**. Suggestion: `0.<phase>.<fix>` until the first public release, then `1.0.0`.
- **Keep the save format compatible:** every save change is additive with a migration (as in v1 → v3), because players update without losing progress.

## 4. Play Console: what to prepare (still missing)

| Item | Status |
|---|---|
| Google Play developer account (one-time fee, identity verification) | ❌ not created |
| **Target API level:** from **31 Aug 2026**, new apps and updates must target **Android 16 (API 36)**; extension possible to 1 Nov 2026 | ✅ the app targets **36** (Capacitor 8 default) |
| Privacy policy URL (required for every app) | ❌ to write. The game collects nothing, has no internet permission and no ads or analytics, which makes it short. |
| Data safety form | ❌ to fill in. Answer: no data collected or shared; the save stays on the device. |
| Content rating questionnaire (IARC) | ❌ to fill in. Expected: Everyone / PEGI 3 (no violence, no gambling, no user content). |
| Target audience and content (are children part of the audience?) | ❌ to decide. If children are included, the Families policy applies (no ads SDKs, which the game already meets). |
| Store listing: app name, short and full description (Arabic and English), icon 512×512, feature graphic 1024×500, at least 2 phone screenshots | ❌ to make. The icon can come from `src/iconArt.ts`; screenshots from the phone with `adb shell screencap`. |
| App category: Games › Puzzle; contact email | ❌ |
| Closed testing (new personal developer accounts must run a closed test with testers for a period before production) | ❌ plan a closed test track |
| Ads / in-app purchases | none (coins are earned in play only). Declare "no ads". |
| Font license if Lalezar is bundled (SIL OFL: allowed, include the license text) | ⏳ depends on the font decision |

## 5. Still missing in the app before a store release
- **Release signing** and the release build type (sections 1–2).
- **The font decision:** offline (the APK has no internet), the game shows the Arabic system font, not Lalezar. See the Phase D report.
- **120 Hz:** verified in tests only. On this phone the system setting was 60 Hz during measurements.
- **A short in-game privacy note or link** (Play requires the policy URL in the listing; a link in Settings is good practice).
- **Real-device checks across more phones** (a low-end Android, a phone with a notch, Android 7–9 for minSdk 24).
