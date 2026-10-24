# APK setup proposal (Phase D Step 7) — waiting for approval

Nothing below has been installed or added yet.

## 1. Existing toolchain (found on this machine)

| Piece | Found |
|---|---|
| Android SDK | **`E:\AndroidSdk`**, the one Flutter uses (`flutter config`: `android-sdk: E:\AndroidSdk`). |
| SDK platforms | android-35, **android-36**, android-37.0 |
| Build-tools | 36.0.0 |
| Platform-tools | adb 1.0.41 (version 37.0.1) |
| cmdline-tools | **missing** (no `sdkmanager`) |
| NDK / CMake / emulator | 28.2.13676358 / present / 37.2.12 |
| Licenses | `licenses/android-sdk-license` present, so the SDK license is accepted |
| Android Studio | `D:\Android` (2026 release, AI-261). Its own `D:\Android\Sdk` folder is empty. |
| JDK | Only `D:\Android\jbr`: **OpenJDK 25.0.2** (bundled with Android Studio). No `JAVA_HOME`, no `java` on PATH. |
| Node / npm | 26.10.0 / 11.19.1 |

## 2. What Capacitor needs, and the gap
Official docs, checked 2026-10-24:
- Capacitor **8** (latest 8.5.3).
- Node **22+** ✓.
- Android Studio **2025.2.1+** ✓.
- minSdk **24**, compileSdk / targetSdk **36** ✓.
- AGP **8.13.0**, Gradle wrapper **8.14.3**.
- Gradle's compatibility matrix: **Java 25 needs Gradle 9.1.0+**, and Gradle 8.14 runs on Java up to 24.

| Gap | Fix | Size | Where |
|---|---|---|---|
| **A JDK Gradle 8.14.3 can run on.** Android Studio's JDK 25 is too new for Capacitor's template. | Eclipse Temurin **21.0.12 LTS**, portable zip (`OpenJDK21U-jdk_x64_windows_hotspot_21.0.12.1_1.zip`). Not installed system-wide; used only by this project. | 196 MB | `%LOCALAPPDATA%\CrownCascade\jdk-21` |
| Gradle and AGP | Downloaded automatically on the first build | ~300–500 MB | `%USERPROFILE%\.gradle` (shared cache) |
| Build-tools AGP 8.13 expects (35.0.0, if it asks) | Gradle fetches it automatically into `E:\AndroidSdk`, since the license is accepted | ~60 MB | `E:\AndroidSdk\build-tools` |
| cmdline-tools (optional) | Not required for building. It would only fix flutter doctor's warning and give `sdkmanager`. | ~150 MB | `E:\AndroidSdk\cmdline-tools\latest` |

**Alternative to the JDK download:** bump the generated project's Gradle wrapper to 9.1+ so it runs on Android Studio's JDK 25. This skips the 196 MB download, but it leaves Capacitor's tested template. **Not recommended.**

## 3. Environment changes
**None system-wide.** No `JAVA_HOME`, no `ANDROID_HOME`, no PATH edits, so Flutter is untouched.

The project points to its tools locally:
- `android/local.properties`: `sdk.dir=E\:\\AndroidSdk`
- `android/gradle.properties` (a local, uncommitted line): `org.gradle.java.home=C\:\\Users\\hfadi\\AppData\\Local\\CrownCascade\\jdk-21`

The npm scripts call `E:\AndroidSdk\platform-tools\adb.exe` and `android\gradlew.bat` directly. `.gitignore` gains `android/local.properties`, `android/build`, `android/app/build`, `android/.gradle`, `*.keystore`, `*.jks` and `*.apk`.

## 4. npm packages to add

| Package | Version | Why | Web fallback |
|---|---|---|---|
| `@capacitor/core` | 8.5.3 | The bridge between the game and Android | Never executed on web: the platform layer imports native code only when running natively. |
| `@capacitor/cli` (dev) | 8.5.3 | `cap add android`, `cap sync` | — (build tool only) |
| `@capacitor/android` | 8.5.3 | The Android project template and runtime | — |
| `@capacitor/app` | 8.1.2 | **Android back button** (pause in a level, close popups, map → home, confirm exit) and **pause/resume** events | `visibilitychange` / `pagehide` (as today) |
| `@capacitor/haptics` | 8.0.2 | Real haptic feedback on the device. WebView `navigator.vibrate` needs extra setup and feels buzzier. | `navigator.vibrate` (as today) |
| `@capacitor/preferences` | 8.0.1 | The save in native storage (SharedPreferences): survives WebView data clears and low-memory kills. It is migrated from WebView localStorage on first run, additively. | localStorage (as today) |
| `@capacitor/status-bar` | 8.0.4 | Hides the status bar in the fullscreen game | Nothing (the browser controls its own UI) |

**Not adding:**
- Splash-screen plugin: Android 12+'s system splash is set through the app theme (background color and a procedurally drawn icon).
- Keep-awake: a community plugin. The screen staying on during play can be done with one line in `MainActivity` if wanted.
- Full immersive mode (hiding the navigation bar too): a few lines in `MainActivity` with `WindowInsetsControllerCompat`, no plugin.

## 5. App identity (please confirm or change)
- **Launcher name:** `Crown Cascade`.
- **Application ID:** `com.hfadi.crowncascade`. It can't change once published on Google Play.
- **Version:** name `0.4.0` (Phases A–D), code `4`.
- **Minimum Android:** 7.0 (API 24, Capacitor 8's minimum). Target and compile: API 36.
- **Permissions:**
  - `VIBRATE` for haptics.
  - **No `INTERNET`:** everything is bundled in the APK, and Lalezar falls back to the Arabic system font offline.

## 6. The web build and tests stay unaffected
- All native code goes in `src/platform/native.ts` and is loaded only when `Capacitor.isNativePlatform()` is true (a dynamic import). The web build calls `src/platform/web.ts`, which does exactly what the game does today.
- The service worker doesn't register inside the APK.
- `npm test` and `npm run build` don't touch Android. Vitest tests run against the web implementation and a mocked native one.
- The `android/` folder is generated by `cap add android`; only its source and config files are committed, not build outputs.

---

**Waiting for approval** to:
- (a) download the portable JDK 21 (196 MB) to `%LOCALAPPDATA%\CrownCascade\jdk-21`;
- (b) add the 7 npm packages above;
- (c) let Gradle download its dependencies on the first build;
- (d) use the app name and ID in section 5.
