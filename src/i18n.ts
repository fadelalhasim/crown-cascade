/**
 * Languages. Arabic is the source: every visible string in the code is written in Arabic and
 * passed through t(), which looks it up in the active language's table (keyed by the Arabic
 * text) and fills {placeholders}. A string missing from a table falls back to English, then
 * to the Arabic itself, so nothing ever shows blank. Text that is not a key (an emoji, a number,
 * something already translated) passes through unchanged.
 */
import en from './i18n/en';
import fr from './i18n/fr';
import es from './i18n/es';
import de from './i18n/de';

export type Lang = 'ar' | 'en' | 'fr' | 'es' | 'de';
export type Table = Record<string, string>;

export const LANGS: { id: Lang; name: string; dir: 'rtl' | 'ltr' }[] = [
  { id: 'ar', name: 'العربية', dir: 'rtl' },
  { id: 'en', name: 'English', dir: 'ltr' },
  { id: 'fr', name: 'Français', dir: 'ltr' },
  { id: 'es', name: 'Español', dir: 'ltr' },
  { id: 'de', name: 'Deutsch', dir: 'ltr' },
];

export const TABLES: Record<Exclude<Lang, 'ar'>, Table> = { en, fr, es, de };

const KEY = 'crown-cascade-lang';
let lang: Lang = 'ar';

export const getLang = (): Lang => lang;
export const isRtl = (): boolean => lang === 'ar';

const fill = (s: string, vars?: Record<string, string | number>) =>
  vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : s;

export function t(ar: string, vars?: Record<string, string | number>): string {
  if (lang === 'ar') return fill(ar, vars);
  return fill(TABLES[lang][ar] ?? TABLES.en[ar] ?? ar, vars);
}

/** The first language: a saved choice; else Arabic for a returning player; else the device's. */
export function pickLang(saved: string | null, returning: boolean, device: readonly string[]): Lang {
  if (saved && LANGS.some((l) => l.id === saved)) return saved as Lang;
  if (returning) return 'ar';
  for (const d of device) {
    const id = d.toLowerCase().slice(0, 2);
    if (LANGS.some((l) => l.id === id)) return id as Lang;
  }
  return 'en';
}

const read = (): string | null => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};

export function initLang(returning: boolean): void {
  const device = typeof navigator !== 'undefined' ? (navigator.languages ?? [navigator.language]) : [];
  lang = pickLang(read(), returning, device.filter(Boolean));
  applyDocument();
}

export function setLang(l: Lang): void {
  lang = l;
  try {
    localStorage.setItem(KEY, l);
  } catch {
    /* private mode: the choice lasts this session */
  }
  applyDocument();
}

/** For tests only. */
export function _useLang(l: Lang): void {
  lang = l;
}

/** <html lang/dir>, and every element marked data-i18n (text) or data-i18n-aria (label). */
export function applyDocument(root: ParentNode = document): void {
  if (typeof document === 'undefined') return;
  const info = LANGS.find((l) => l.id === lang)!;
  document.documentElement.lang = lang;
  document.documentElement.dir = info.dir;
  root.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => (el.textContent = t(el.dataset.i18n!)));
  root.querySelectorAll<HTMLElement>('[data-i18n-aria]').forEach((el) => el.setAttribute('aria-label', t(el.dataset.i18nAria!)));
}
