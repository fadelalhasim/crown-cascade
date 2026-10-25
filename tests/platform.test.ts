import { beforeEach, describe, expect, it, vi } from 'vitest';

// ---------------------------------------------------------------- a fake Capacitor (no device needed)
const prefs = new Map<string, string>();
const listeners: Record<string, ((e?: unknown) => void)[]> = {};
const calls: string[] = [];
vi.mock('@capacitor/preferences', () => ({
  Preferences: {
    get: async ({ key }: { key: string }) => ({ value: prefs.get(key) ?? null }),
    set: async ({ key, value }: { key: string; value: string }) => void prefs.set(key, value),
  },
}));
vi.mock('@capacitor/app', () => ({
  App: {
    addListener: async (name: string, fn: (e?: unknown) => void) => void (listeners[name] ??= []).push(fn),
    minimizeApp: async () => void calls.push('minimize'),
    exitApp: async () => void calls.push('exit'),
  },
}));
vi.mock('@capacitor/haptics', () => ({ Haptics: { vibrate: async ({ duration }: { duration: number }) => void calls.push(`buzz ${duration}`) } }));
vi.mock('@capacitor/status-bar', () => ({ StatusBar: { hide: async () => void calls.push('hide status bar') } }));

const local = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => local.get(k) ?? null,
  setItem: (k: string, v: string) => void local.set(k, v),
  removeItem: (k: string) => void local.delete(k),
  clear: () => local.clear(),
  key: () => null,
  length: 0,
};

beforeEach(() => {
  prefs.clear();
  local.clear();
  calls.length = 0;
  for (const k of Object.keys(listeners)) delete listeners[k];
});

describe('platform: web', () => {
  it('is the default outside the Android app, and never loads Capacitor', async () => {
    const { initPlatform, isNativeApp, platform } = await import('../src/platform');
    expect(isNativeApp()).toBe(false);
    const p = await initPlatform();
    expect(p.native).toBe(false);
    expect(platform.native).toBe(false);
  });

  it('stores in localStorage exactly as before', async () => {
    const { webPlatform } = await import('../src/platform/web');
    const p = webPlatform();
    p.setItem('crown-cascade-save-v1', '{"level":3}');
    expect(local.get('crown-cascade-save-v1')).toBe('{"level":3}');
    expect(p.getItem('crown-cascade-save-v1')).toBe('{"level":3}');
    expect(p.getItem('missing')).toBeNull();
  });
});

describe('platform: native (mocked Capacitor)', () => {
  it('first run copies the WebView save into native storage (additive), then reads synchronously', async () => {
    local.set('crown-cascade-save-v1', '{"version":3,"level":9}');
    const { nativePlatform } = await import('../src/platform/native');
    const p = await nativePlatform();
    expect(p.native).toBe(true);
    expect(prefs.get('crown-cascade-save-v1')).toBe('{"version":3,"level":9}');
    expect(p.getItem('crown-cascade-save-v1')).toBe('{"version":3,"level":9}');
    expect(p.getItem('crown-cascade-settings-v1')).toBeNull();
  });

  it('native storage wins over the WebView copy, and writes go through to both', async () => {
    prefs.set('crown-cascade-save-v1', '{"level":12}');
    local.set('crown-cascade-save-v1', '{"level":2}');
    const { nativePlatform } = await import('../src/platform/native');
    const p = await nativePlatform();
    expect(p.getItem('crown-cascade-save-v1')).toBe('{"level":12}');
    p.setItem('crown-cascade-save-v1', '{"level":13}');
    expect(p.getItem('crown-cascade-save-v1')).toBe('{"level":13}');
    await Promise.resolve();
    expect(prefs.get('crown-cascade-save-v1')).toBe('{"level":13}');
    expect(local.get('crown-cascade-save-v1')).toBe('{"level":13}');
  });

  it('the back button goes to the game; unhandled presses only minimize (never exit)', async () => {
    const { nativePlatform } = await import('../src/platform/native');
    const p = await nativePlatform();
    let handled = true;
    let pressed = 0;
    p.onBack(() => (pressed++, handled));
    listeners.backButton[0]();
    expect(pressed).toBe(1);
    expect(calls).toEqual([]);
    handled = false;
    listeners.backButton[0]();
    expect(calls).toEqual(['minimize']);
  });

  it('pause and resume reach the game', async () => {
    const { nativePlatform } = await import('../src/platform/native');
    const p = await nativePlatform();
    const seen: string[] = [];
    p.onPause(() => seen.push('pause'));
    p.onResume(() => seen.push('resume'));
    listeners.appStateChange[0]({ isActive: false });
    listeners.appStateChange[0]({ isActive: true });
    expect(seen).toEqual(['pause', 'resume']);
  });

  it('vibration patterns play their "on" parts at the right times', async () => {
    vi.useFakeTimers();
    const { nativePlatform } = await import('../src/platform/native');
    const p = await nativePlatform();
    p.vibrate([20, 40, 30]);
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toEqual(['buzz 20']);
    await vi.advanceTimersByTimeAsync(59);
    expect(calls).toEqual(['buzz 20']);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toEqual(['buzz 20', 'buzz 30']);
    vi.useRealTimers();
  });
});
