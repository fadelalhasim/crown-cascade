// Android build helper (Phase D). Uses only local tools named in
// .android-tools.local.json (kept out of git), so nothing system-wide changes:
//   { "sdk": "E:\AndroidSdk", "java": "D:\...\jdk-21", "gradleHome": "D:\...\gradle-home" }
// Usage: node scripts/android.mjs sync | debug | install | launch
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const cfgFile = join(root, '.android-tools.local.json');
if (!existsSync(cfgFile)) {
  console.error('Missing .android-tools.local.json (paths to the Android SDK, JDK 21 and a Gradle home). See docs/device-workflow.md.');
  process.exit(1);
}
const cfg = JSON.parse(readFileSync(cfgFile, 'utf8'));
const env = { ...process.env, JAVA_HOME: cfg.java, ANDROID_HOME: cfg.sdk, ANDROID_SDK_ROOT: cfg.sdk, GRADLE_USER_HOME: cfg.gradleHome };
// The copy above is case-sensitive, and Windows usually names this variable "Path".
const pathKey = Object.keys(env).find((k) => k.toLowerCase() === 'path') ?? 'PATH';
env[pathKey] = `${join(cfg.java, 'bin')};${env[pathKey] ?? ''}`;
const adb = join(cfg.sdk, 'platform-tools', 'adb.exe');
const apk = join(root, 'android', 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk');
const APP = 'com.hfadi.crowncascade';

const run = (cmd, args, cwd = root) => {
  console.log(`> ${cmd} ${args.join(' ')}`);
  // .cmd/.bat files need cmd.exe; quote every part ourselves (the project path has spaces).
  const script = /\.(cmd|bat)$/i.test(cmd);
  const q = (x) => (/[\s&()]/.test(x) ? `"${x}"` : x);
  const r = script
    ? spawnSync('cmd.exe', ['/d', '/s', '/c', `"${[cmd, ...args].map(q).join(' ')}"`], { cwd, env, stdio: 'inherit', windowsVerbatimArguments: true })
    : spawnSync(cmd, args, { cwd, env, stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status ?? 1);
};

switch (process.argv[2]) {
  case 'sync':
    run('npm.cmd', ['run', 'build']);
    run('npx.cmd', ['cap', 'sync', 'android']);
    break;
  case 'debug':
    run(join(root, 'android', 'gradlew.bat'), ['assembleDebug', '--no-daemon'], join(root, 'android'));
    console.log(`APK: ${apk}`);
    break;
  case 'install':
    if (!existsSync(apk)) {
      console.error('No debug APK yet: run npm run apk:debug first.');
      process.exit(1);
    }
    // -r keeps the app's data (the save) when updating.
    run(adb, ['install', '-r', apk]);
    break;
  case 'launch':
    run(adb, ['shell', 'monkey', '-p', APP, '-c', 'android.intent.category.LAUNCHER', '1']);
    break;
  default:
    console.error('Usage: node scripts/android.mjs sync | debug | install | launch');
    process.exit(1);
}
