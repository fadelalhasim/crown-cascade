import { App } from '@capacitor/app';
import { Haptics } from '@capacitor/haptics';
import { Preferences } from '@capacitor/preferences';
import { StatusBar } from '@capacitor/status-bar';
import { STORAGE_KEYS, type Platform } from './types';

/**
 * Inside the Android app. Loaded with a dynamic import only when the native
 * bridge is present, so the web build never runs any of this.
 *
 * Storage: the save lives in native Preferences (survives WebView data being
 * cleared and low-memory kills). The game reads it synchronously, so the keys
 * are loaded into a cache before the game starts, and every write goes to the
 * cache and through to Preferences (and to WebView localStorage as a mirror).
 * First run: whatever the WebView's localStorage already holds is copied over.
 */
export async function nativePlatform(): Promise<Platform> {
  const cache = new Map<string, string>();
  for (const key of STORAGE_KEYS) {
    const { value } = await Preferences.get({ key });
    let v = value;
    if (v === null) {
      // Additive migration: keep anything the WebView stored before.
      try {
        v = localStorage.getItem(key);
      } catch {
        v = null;
      }
      if (v !== null) await Preferences.set({ key, value: v });
    }
    if (v !== null) cache.set(key, v);
  }

  const resume: (() => void)[] = [];
  const pause: (() => void)[] = [];
  let back: (() => boolean) | null = null;
  void App.addListener('appStateChange', ({ isActive }) => (isActive ? resume : pause).forEach((f) => f()));
  void App.addListener('pause', () => pause.forEach((f) => f()));
  void App.addListener('backButton', () => {
    if (!back || !back()) void App.minimizeApp();
  });

  return {
    native: true,
    vibrate(pattern) {
      // [on, off, on, ...] → the "on" parts, each at its start time.
      const parts = typeof pattern === 'number' ? [pattern] : pattern;
      let at = 0;
      parts.forEach((ms, i) => {
        if (i % 2 === 0 && ms > 0) setTimeout(() => void Haptics.vibrate({ duration: ms }).catch(() => {}), at);
        at += ms;
      });
    },
    onBack: (handler) => void (back = handler),
    onPause: (fn) => void pause.push(fn),
    onResume: (fn) => void resume.push(fn),
    getItem: (key) => cache.get(key) ?? null,
    setItem(key, value) {
      cache.set(key, value);
      void Preferences.set({ key, value }).catch(() => {});
      try {
        localStorage.setItem(key, value);
      } catch {
        /* the mirror is optional */
      }
    },
    keepAwake() {
      // The Android activity keeps the screen on while the game is in front (MainActivity), like most games.
    },
    immersive() {
      void StatusBar.hide().catch(() => {});
    },
    exit() {
      void App.exitApp();
    },
  };
}
