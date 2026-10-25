import type { Platform } from './types';

/** The browser and the installed web app: the behavior the game always had. */
export function webPlatform(): Platform {
  const resume: (() => void)[] = [];
  const pause: (() => void)[] = [];
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => (document.visibilityState === 'hidden' ? pause : resume).forEach((f) => f()));
  }
  return {
    native: false,
    vibrate(pattern) {
      try {
        navigator.vibrate?.(pattern);
      } catch {
        /* not supported */
      }
    },
    onBack() {
      /* the browser's own back button stays the browser's */
    },
    onPause: (fn) => void pause.push(fn),
    onResume: (fn) => void resume.push(fn),
    getItem(key) {
      try {
        return localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    setItem(key, value) {
      try {
        localStorage.setItem(key, value);
      } catch {
        /* storage full or blocked: progress just won't persist */
      }
    },
    keepAwake() {},
    immersive() {},
    exit() {},
  };
}
