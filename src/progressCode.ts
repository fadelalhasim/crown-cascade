import { SAVE_VERSION, decode, type SaveData } from './save';

/**
 * Progress codes: the whole save as one line of text the player can copy and
 * paste into another copy of the game (the browser, the installed web app and
 * the APK keep separate storage). Format:
 *
 *   CC1.<base64url of the save JSON>.<8-hex FNV-1a checksum of that JSON>
 *
 * "CC1" is the code format; the save inside carries its own version and goes
 * through the normal migrations, so codes from any older save still import.
 * A code is only ever applied after it validates completely.
 */

const PREFIX = 'CC1';

/** FNV-1a 32-bit, as 8 hex digits. */
function checksum(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(s: string): string {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

/** Builds a code from any save-shaped document (tests use it for old versions). */
export function encodeProgress(doc: object): string {
  const json = JSON.stringify(doc);
  return `${PREFIX}.${toBase64Url(json)}.${checksum(json)}`;
}

/** The current save as a code. */
export function exportProgress(save: SaveData): string {
  // The level being played is not progress: a code never carries an abandoned-level marker.
  return encodeProgress({ ...save, activeLevel: null });
}

export interface ProgressSummary {
  level: number;
  stars: number;
  coins: number;
}

export type ImportResult =
  | { ok: true; data: SaveData; summary: ProgressSummary }
  | { ok: false; error: 'format' | 'checksum' | 'future' | 'data' };

/** Arabic messages for each way a code can be rejected (shown outside the board). */
export const IMPORT_ERRORS: Record<Exclude<ImportResult, { ok: true }>['error'], string> = {
  format: 'هذا ليس رمز تقدّم صالحاً. انسخ الرمز كاملاً وجرّب مرة ثانية.',
  checksum: 'الرمز ناقص أو تغيّر أثناء النسخ. انسخه كاملاً من جديد.',
  future: 'هذا الرمز من نسخة أحدث من اللعبة. حدّث اللعبة أولاً.',
  data: 'الرمز سليم لكن بياناته غير مفهومة.',
};

/** Validates a code completely; never touches any save. */
export function importProgress(code: string): ImportResult {
  const clean = code.replace(/\s+/g, '');
  const parts = clean.split('.');
  if (parts.length !== 3 || parts[0] !== PREFIX || !parts[1] || !/^[0-9a-f]{8}$/.test(parts[2])) return { ok: false, error: 'format' };
  let json: string;
  try {
    json = fromBase64Url(parts[1]);
  } catch {
    return { ok: false, error: 'format' };
  }
  if (checksum(json) !== parts[2]) return { ok: false, error: 'checksum' };
  let doc: unknown;
  try {
    doc = JSON.parse(json);
  } catch {
    return { ok: false, error: 'data' };
  }
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return { ok: false, error: 'data' };
  const version = (doc as { version?: unknown }).version;
  if (typeof version === 'number' && version > SAVE_VERSION) return { ok: false, error: 'future' };
  // A real save always has a level; anything else is not progress.
  if (!Number.isInteger((doc as { level?: unknown }).level)) return { ok: false, error: 'data' };
  const data = decode(json);
  data.activeLevel = null;
  const stars = Object.values(data.levelStars).reduce((a, b) => a + b, 0);
  return { ok: true, data, summary: { level: data.level, stars, coins: data.coins } };
}

