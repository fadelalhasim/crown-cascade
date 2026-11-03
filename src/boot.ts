import { initPlatform } from './platform';
import { loadArt } from './artImages';
import { installIcons } from './uiIcons';

/**
 * Entry point: on Android the native platform loads the save from native
 * storage first; on the web this resolves at once. Then the game starts.
 */
installIcons();
await initPlatform();
// The bitmap icons are decoded before the first sprite is cached; a slow or failed load never blocks the game.
await Promise.race([loadArt(), new Promise<void>((done) => setTimeout(done, 2500))]);
await import('./main');
