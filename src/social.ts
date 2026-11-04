/**
 * Friends and clans, the local part: the player's own card (name and a player code) and a clan
 * they founded on this device. Nothing here talks to a server yet; the screens say plainly which
 * parts need one (adding friends by code, finding other clans).
 */

export interface Profile {
  name: string;
  /** Six letters and digits, shown on the player card and in invites. */
  code: string;
}

export interface Clan {
  name: string;
  emblem: string;
  color: string;
  createdMs: number;
}

export const CLAN_EMBLEMS = ['🛡️', '👑', '🦁', '🐉', '🌙', '⭐', '🌹', '⚓'];
export const CLAN_COLORS = ['#4f7cf0', '#e0485a', '#4fc93f', '#9a6cf0', '#ff9a1b', '#1fb5a8'];
export const CLAN_MAX = 30;
export const NAME_MAX = 16;

const PROFILE_KEY = 'crown-cascade-profile-v1';
const CLAN_KEY = 'crown-cascade-clan-v1';
/** No 0/O or 1/I, so a code read aloud or typed is never ambiguous. */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function makeCode(random: () => number = Math.random): string {
  let out = '';
  for (let i = 0; i < 6; i++) out += ALPHABET[Math.floor(random() * ALPHABET.length)];
  return out;
}

/** Trims, collapses spaces and caps the length; empty stays empty. */
export function cleanName(raw: string): string {
  return [...raw.replace(/\s+/g, ' ').trim()].slice(0, NAME_MAX).join('');
}

const read = <T>(key: string): T | null => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
};
const write = (key: string, value: unknown) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* private mode: kept for this session only */
  }
};

let profile: Profile | null = null;

export function getProfile(defaultName: string): Profile {
  if (profile) return profile;
  const saved = read<Profile>(PROFILE_KEY);
  profile = saved && typeof saved.code === 'string' && saved.code.length === 6 ? saved : { name: '', code: makeCode() };
  if (!profile.name) profile.name = defaultName;
  write(PROFILE_KEY, profile);
  return profile;
}

export function setName(name: string): void {
  const n = cleanName(name);
  if (!profile || !n) return;
  profile.name = n;
  write(PROFILE_KEY, profile);
}

export function getClan(): Clan | null {
  const c = read<Clan>(CLAN_KEY);
  return c && typeof c.name === 'string' && c.name ? c : null;
}

export function foundClan(name: string, emblem: string, color: string, nowMs: number): Clan | null {
  const n = cleanName(name);
  if (!n) return null;
  const clan: Clan = {
    name: n,
    emblem: CLAN_EMBLEMS.includes(emblem) ? emblem : CLAN_EMBLEMS[0],
    color: CLAN_COLORS.includes(color) ? color : CLAN_COLORS[0],
    createdMs: nowMs,
  };
  write(CLAN_KEY, clan);
  return clan;
}

export function leaveClan(): void {
  write(CLAN_KEY, null);
}
