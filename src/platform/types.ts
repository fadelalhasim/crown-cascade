/**
 * Everything the game needs from the device, behind one interface. The web
 * build uses web.ts (exactly what the game did before); inside the Android
 * app (Capacitor) native.ts is loaded instead. Game code only talks to this.
 */
export interface Platform {
  /** Running inside the native Android app. */
  readonly native: boolean;

  /** A haptic pattern (ms on, or [on, off, on, ...]); rate-limiting is done by settings. */
  vibrate(pattern: number | number[]): void;

  /**
   * The Android back button. The handler returns true when it handled the
   * press; otherwise the platform's default runs (web: nothing).
   */
  onBack(handler: () => boolean): void;

  /** The app went to the background / came back. */
  onPause(fn: () => void): void;
  onResume(fn: () => void): void;

  /** Synchronous save storage (native keeps a cache filled at start-up and writes through). */
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;

  /** Keep the screen on while a level is played. */
  keepAwake(on: boolean): void;

  /** Fullscreen game mode (hide the status bar). */
  immersive(): void;

  /** Leave the app (native only; the web ignores it). */
  exit(): void;
}

/** Keys the game stores (native storage preloads exactly these). */
export const STORAGE_KEYS = ['crown-cascade-save-v1', 'crown-cascade-settings-v1'] as const;
