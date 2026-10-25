import { initPlatform } from './platform';

/**
 * Entry point: on Android the native platform loads the save from native
 * storage first; on the web this resolves at once. Then the game starts.
 */
await initPlatform();
await import('./main');
