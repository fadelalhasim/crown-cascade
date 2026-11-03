/**
 * The interface's icons. The code keeps writing plain emoji in its strings;
 * this swaps each known emoji for its painted PNG as it reaches the page, so
 * toasts, buttons and modals all get the same art. An emoji with no icon stays
 * as text. Sized in em, so an icon follows the font size of where it sits.
 */

/** The rocket, bomb and light ball reuse their board art. */
const FILES = import.meta.glob(['./assets/ui/*.png', './assets/art/special_*.png'], { eager: true, import: 'default', query: '?url' }) as Record<string, string>;

const url = (name: string): string => FILES[`./assets/ui/${name}.png`] ?? FILES[`./assets/art/${name}.png`];

/** Which icon each emoji becomes (variation selectors are matched separately). */
export const ICONS: Record<string, string> = {
  '🪙': 'currency_coin',
  '⭐': 'currency_star',
  '❤': 'currency_heart',
  '❤∞': 'currency_heart_infinite',
  '💖': 'currency_heart_infinite',
  '💔': 'currency_heart_broken',
  '🎁': 'reward_gift',
  '👑': 'reward_crown',
  '📦': 'reward_box',
  '🗺': 'nav_map',
  '🏰': 'nav_home',
  '🔥': 'nav_streak',
  '⚙': 'nav_settings',
  '🔊': 'ui_sound_on',
  '🔇': 'ui_sound_off',
  '🔒': 'ui_lock',
  '⏩': 'ui_skip',
  '⏳': 'ui_hourglass',
  '🔨': 'booster_hammer',
  '↔': 'booster_row',
  '↕': 'booster_column',
  '🔀': 'booster_shuffle',
  '🚀': 'special_rocket',
  '💣': 'special_bomb',
  '🌈': 'special_light',
};

/** Longest first, so the heart with an infinity sign wins over the plain heart. */
const PATTERN = new RegExp(
  Object.keys(ICONS)
    .sort((a, b) => b.length - a.length)
    .map((k) => [...k].join('️?') + '️?')
    .join('|'),
  'gu',
);

/** Splits text into plain strings and `{ icon }` parts; null when it holds no known emoji. */
export function splitIcons(text: string): (string | { icon: string })[] | null {
  const parts: (string | { icon: string })[] = [];
  let at = 0;
  for (const m of text.matchAll(PATTERN)) {
    if (m.index > at) parts.push(text.slice(at, m.index));
    parts.push({ icon: ICONS[m[0].replace(/️/g, '')] });
    at = m.index + m[0].length;
  }
  if (!parts.length) return null;
  if (at < text.length) parts.push(text.slice(at));
  return parts;
}

const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'OPTION', 'TITLE']);

function swapText(node: Text): void {
  const parent = node.parentElement;
  if (!parent || SKIP.has(parent.tagName)) return;
  const parts = splitIcons(node.data);
  if (!parts) return;
  node.replaceWith(
    ...parts.map((p) => {
      if (typeof p === 'string') return p;
      const img = document.createElement('img');
      img.className = 'ic';
      img.src = url(p.icon);
      img.alt = '';
      img.draggable = false;
      return img;
    }),
  );
}

function swapTree(root: Node): void {
  if (root.nodeType === Node.TEXT_NODE) return swapText(root as Text);
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  while (walker.nextNode()) texts.push(walker.currentNode as Text);
  texts.forEach(swapText);
}

/** Swaps what is on the page now and everything added later (before it is painted). */
export function installIcons(): void {
  // Fetched up front, so the first toast or modal does not pop its icons in.
  for (const src of Object.values(FILES)) new Image().src = src;
  swapTree(document.body);
  new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === 'characterData') swapText(r.target as Text);
      else r.addedNodes.forEach(swapTree);
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true });
}
