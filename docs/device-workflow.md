# Device workflow (Android phone over USB)

**Tools:**
- adb from the Android SDK that Flutter uses: `E:\AndroidSdk\platform-tools\adb.exe`. In PowerShell, set `$adb = 'E:\AndroidSdk\platform-tools\adb.exe'` once per terminal.
- Windows PowerShell can't run npm's `.ps1` scripts, so use `npm.cmd` / `npx.cmd`.

## 1. One-time phone setup (Redmi / MIUI)
1. **Settings → About phone →** tap **MIUI version** 7 times.
2. **Settings → Additional settings → Developer options:** turn on **USB debugging**. For the APK step also turn on **Install via USB**; MIUI may ask you to sign in to a Mi account.
3. Plug in the cable, choose **File transfer**, and accept **"Allow USB debugging?"** (tick "Always allow").
4. Check the connection:

```powershell
& $adb devices -l      # → <serial>  device  model:M2012K10C
```

`unauthorized` means the prompt is still waiting on the phone.

## 2. Run the release build on the phone (Chrome / installed web app)

```powershell
cd "E:\Projects\Royal match clone"
npm.cmd run build
npx.cmd vite preview --port 4173 --strictPort --host 127.0.0.1
# in a second terminal:
& $adb reverse tcp:4173 tcp:4173
& $adb shell am start -a android.intent.action.VIEW -d "http://localhost:4173/" com.android.chrome
```

`--host 127.0.0.1` is required: `adb reverse` connects to IPv4, and Vite would otherwise listen only on `::1`.

Add `?perf` for the performance overlay, or `?debug` for the debug menu.

## 3. Remote debugging from desktop Chrome
1. With the phone connected and the game open on it, open **`chrome://inspect/#devices`** in desktop Chrome.
2. Under the phone (M2012K10C) find the `localhost:4173` tab and click **inspect**.
3. What you can do from there:
   - **Console:** errors, plus `__cc` in dev builds. In the preview build use the debug menu (`?debug`) or the `?perf` report, which is also printed to the console.
   - **Screencast:** the phone screen mirrored, and clickable.
   - **Performance panel:** see below.

## 4. Capture a performance trace from the phone
1. In the inspector, open **Performance**, tick **Screenshots**, and press **Record**.
2. Play (or run the benchmark from `?perf`) for 10–20 s, then press **Stop**.
3. Save the profile (⬇) as `trace-<date>.json` (don't commit it).
4. For the frame timeline, read **Frames**. Long tasks show as red triangles.

## 5. Save safety
- The browser tab, the installed web app and the APK each keep their **own** save.
- Before any experiment: **Settings ⚙️ → نقل التقدّم (Move progress) → نسخ (Copy)**, then keep the code somewhere safe. To restore it: **استعادة التقدّم (Restore progress)** → paste → check → confirm.
- From a debug session you can also use the debug menu → "Save (progress code)", or `__cc.save.exportCode()` / `__cc.save.importCode(code)` in a dev build.

## 6. Manual offline test (installed web app)
1. With the cable connected and the preview running, open the game once, install it (Chrome ⋮ → Install app), open the installed app once, and wait a few seconds so it stores its files.
2. Fully close the app (swipe it away from recent apps).
3. Turn on **airplane mode** and unplug the cable.
4. Open the app from its icon. **Expected:** the home screen appears, and levels play with sound. On a first-ever offline launch the Lalezar font may be replaced by the Arabic system font in bold.
5. **Update check:** build a new version, open the app with the cable connected. **Expected:** a small notice at the bottom says an update is ready. The update applies on the next launch, never in the middle of a level.

## 7. The Android app (APK)

**Local tools** (nothing system-wide; the paths are in `.android-tools.local.json`, which stays out of git):
- Android SDK `E:\AndroidSdk` (shared with Flutter).
- JDK 21 `D:\CrownCascade-tools\jdk-21`.
- Gradle cache `D:\CrownCascade-tools\gradle-home`.
- `android/local.properties` holds `sdk.dir` (also out of git).

**Build and install** (phone connected, USB debugging on; MIUI may ask to allow "Install via USB"):

```powershell
npm.cmd run apk:sync      # web build + copy into android/
npm.cmd run apk:debug     # Gradle assembleDebug → android/app/build/outputs/apk/debug/app-debug.apk
npm.cmd run apk:install   # adb install -r (keeps the save)
npm.cmd run apk:launch    # opens the game on the phone
```

The first build downloads Gradle and the Android libraries (about 14 minutes). Later builds take about 30–45 s.

**Debug the app from desktop Chrome:** `chrome://inspect` → under the phone, `com.hfadi.crowncascade` → `https://localhost/` → inspect. Debug builds allow WebView debugging. Navigate it to `https://localhost/?perf` for the overlay and the benchmark.

**Move progress between copies** (each has its own save):
1. In the source copy: Settings ⚙️ → نقل التقدّم (Move progress) → نسخ (Copy).
2. In the app: Settings ⚙️ → استعادة التقدّم (Restore progress) → paste → تحقّق (Check) → استبدال (Replace).

**The app's save** lives in Android's native storage (Capacitor Preferences). It survives force-closing the app and updating with `install -r` (both verified on the phone). **Uninstalling the app deletes it, so export a progress code first.**

---

## بالعربي (مختصر)
1. **مرة وحدة:** فعّل "تصحيح USB"، ووافق على "السماح" لما تشبك الجوال.
2. **لتشغيل اللعبة عالجوال:**
   - شغّل `npm.cmd run build`، وبعده `npx.cmd vite preview --port 4173 --strictPort --host 127.0.0.1`.
   - بالتيرمينال الثاني شغّل `& $adb reverse tcp:4173 tcp:4173`.
   - افتح `http://localhost:4173` بكروم عالجوال.
3. **لتشوف شو بيصير جوّا الجوال:** افتح `chrome://inspect` بكروم عاللابتوب واضغط **inspect**.
4. **تطبيق الأندرويد:** شغّل `npm.cmd run apk:sync`، بعده `npm.cmd run apk:debug`، بعده `npm.cmd run apk:install`. لنقل تقدّمك: "نقل التقدّم" من النسخة القديمة، وبعدها "استعادة التقدّم" بالتطبيق.
5. **قبل أي تجربة خذ نسخة من تقدّمك:** الإعدادات ⚙️ ← "نقل التقدّم" ← نسخ، واحفظ الرمز. كل نسخة من اللعبة (المتصفح، التطبيق المثبّت، الـAPK) إلها حفظ منفصل.
