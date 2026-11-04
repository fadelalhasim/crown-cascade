// Lists every Arabic string the interface can show (the translation keys), so each language
// table can be checked for gaps: node scripts/i18n-keys.mjs  (tests/i18n.test.ts runs the same scan).
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const AR = /[؀-ۿ]/;
export function i18nKeys(root = '.') {
  const keys = new Set();
  const files = readdirSync(join(root, 'src'), { recursive: true }).filter((f) => String(f).endsWith('.ts') && !String(f).startsWith('i18n'));
  for (const f of files) {
    const src = readFileSync(join(root, 'src', String(f)), 'utf8');
    for (const m of src.matchAll(/'((?:[^'\\\n]|\\.)*)'/g)) if (AR.test(m[1])) keys.add(m[1].replace(/\\(.)/g, '$1'));
  }
  const html = readFileSync(join(root, 'index.html'), 'utf8');
  for (const m of html.matchAll(/data-i18n(?:-aria)?="([^"]+)"/g)) keys.add(m[1]);
  return [...keys].sort();
}

if (import.meta.url === `file://${process.argv[1]}`) console.log(JSON.stringify(i18nKeys(), null, 1));
