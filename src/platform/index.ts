import type { Platform } from './types';
import { webPlatform } from './web';

export type { Platform } from './types';

/** The Capacitor bridge injects window.Capacitor into the Android WebView before the page loads. */
export function isNativeApp(): boolean {
  const cap = (globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return !!cap?.isNativePlatform?.();
}

/** The platform in use; the web one until init() picks the native one. */
export let platform: Platform = webPlatform();

/**
 * Picks the platform before the game starts (the native one needs its
 * storage loaded first). On the web this resolves at once and never touches
 * Capacitor code.
 */
export async function initPlatform(): Promise<Platform> {
  if (isNativeApp()) {
    const { nativePlatform } = await import('./native');
    platform = await nativePlatform();
  }
  return platform;
}

/** For tests: use a given platform. */
export function setPlatform(p: Platform): void {
  platform = p;
}
