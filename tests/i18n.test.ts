import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs helper shared with the command line
import { i18nKeys } from '../scripts/i18n-keys.mjs';
import { LANGS, TABLES, _useLang, pickLang, t } from '../src/i18n';

const keys: string[] = i18nKeys();
const holes = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

describe('languages', () => {
  it('finds the interface text', () => {
    expect(keys.length).toBeGreaterThan(200);
    expect(keys).toContain('المستوى {n}');
  });

  for (const [lang, table] of Object.entries(TABLES)) {
    it(`${lang}: every string is translated, with the same placeholders`, () => {
      expect(keys.filter((k) => !(k in table))).toEqual([]);
      for (const k of keys) expect(holes(table[k]), k).toBe(holes(k));
    });
    it(`${lang}: no stale entries`, () => {
      expect(Object.keys(table).filter((k) => !keys.includes(k))).toEqual([]);
    });
  }

  it('fills placeholders, passes unknown text through, and falls back to Arabic for ar', () => {
    _useLang('en');
    expect(t('المستوى {n}', { n: 7 })).toBe('Level 7');
    expect(t('🪙 25')).toBe('🪙 25');
    _useLang('ar');
    expect(t('المستوى {n}', { n: 7 })).toBe('المستوى 7');
  });

  it('first language: saved choice, then Arabic for returning players, then the device', () => {
    expect(pickLang('fr', true, ['en-US'])).toBe('fr');
    expect(pickLang(null, true, ['en-US'])).toBe('ar');
    expect(pickLang(null, false, ['es-MX', 'en'])).toBe('es');
    expect(pickLang(null, false, ['ja-JP'])).toBe('en');
    expect(pickLang('xx', false, ['ar-SA'])).toBe('ar');
    expect(LANGS.map((l) => l.id)).toEqual(['ar', 'en', 'fr', 'es', 'de']);
  });
});
