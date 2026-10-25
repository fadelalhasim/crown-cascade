import type { CapacitorConfig } from '@capacitor/cli';

/** The Android app (Phase D). The web build in dist/ is bundled into the APK. */
const config: CapacitorConfig = {
  appId: 'com.hfadi.crowncascade',
  appName: 'Crown Cascade',
  webDir: 'dist',
  // The game's own background: no white flash while the WebView starts.
  backgroundColor: '#2d3fa6',
  android: {
    backgroundColor: '#2d3fa6',
  },
  plugins: {
    // The WebView (v140+) reports the real safe areas through env(safe-area-inset-*)
    // with viewport-fit=cover, which the game's CSS already uses.
    SystemBars: { insetsHandling: 'native' },
  },
};

export default config;
