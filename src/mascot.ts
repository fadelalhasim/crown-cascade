import { t } from './i18n';
/**
 * The game's own character: a young queen with a brown braid, a teal gown
 * with a gold collar and a small crown with a star gem (the game's emblem).
 * Drawn entirely with SVG paths in code; four moods share one drawing and
 * change only the eyes, brows, mouth and arms.
 */

export type Mood = 'happy' | 'cheer' | 'wow' | 'wink';

const SKIN = '#f6cba3';
const SKIN_DARK = '#c98f68';
const HAIR = '#5a3326';
const HAIR_DARK = '#3d2218';
const GOWN = '#1fa8a0';
const GOWN_DARK = '#13756f';
const GOLD = '#f6c453';
const GOLD_DARK = '#a9640c';

/** A five-point star centered on (cx, cy). */
function star(cx: number, cy: number, r: number): string {
  const pts: string[] = [];
  for (let k = 0; k < 10; k++) {
    const a = -Math.PI / 2 + (k * Math.PI) / 5;
    const rad = k % 2 === 0 ? r : r * 0.45;
    pts.push(`${(cx + Math.cos(a) * rad).toFixed(1)},${(cy + Math.sin(a) * rad).toFixed(1)}`);
  }
  return pts.join(' ');
}

/** Raised arms with fists (the cheering pose). */
function arms(): string {
  const arm = (side: -1 | 1) => {
    const x = (v: number) => (side < 0 ? v : 200 - v);
    return (
      `<path d="M${x(34)} 196 C${x(10)} 160 ${x(8)} 118 ${x(20)} 86" fill="none" stroke="${GOWN_DARK}" stroke-width="30" stroke-linecap="round"/>` +
      `<path d="M${x(34)} 196 C${x(10)} 160 ${x(8)} 118 ${x(20)} 86" fill="none" stroke="${GOWN}" stroke-width="24" stroke-linecap="round"/>` +
      `<circle cx="${x(20)}" cy="78" r="15" fill="${SKIN}" stroke="${SKIN_DARK}" stroke-width="2"/>` +
      `<path d="M${x(13)} 72 q${side * 7} -3 ${side * 14} 0 M${x(12)} 79 q${side * 8} -2 ${side * 16} 0" stroke="${SKIN_DARK}" stroke-width="2" fill="none" stroke-linecap="round"/>`
    );
  };
  return arm(-1) + arm(1);
}

function eyes(mood: Mood): string {
  const eye = (cx: number, open: 'round' | 'wink' | 'happy') => {
    if (open === 'wink') return `<path d="M${cx - 8} 102 Q${cx} 94 ${cx + 8} 102" fill="none" stroke="#2a1a14" stroke-width="3.5" stroke-linecap="round"/>`;
    if (open === 'happy') return `<path d="M${cx - 8} 104 Q${cx} 92 ${cx + 8} 104" fill="none" stroke="#2a1a14" stroke-width="3.5" stroke-linecap="round"/>`;
    const ry = mood === 'wow' ? 11 : 9;
    return (
      `<ellipse cx="${cx}" cy="100" rx="7.5" ry="${ry}" fill="#2a1a14"/>` +
      `<circle cx="${cx + 2.5}" cy="${100 - ry * 0.4}" r="2.6" fill="#fff"/><circle cx="${cx - 2.5}" cy="${100 + ry * 0.35}" r="1.3" fill="#fff"/>`
    );
  };
  const kind = mood === 'cheer' ? 'happy' : 'round';
  return eye(80, kind) + eye(120, mood === 'wink' ? 'wink' : kind);
}

function brows(mood: Mood): string {
  const y = mood === 'wow' ? 76 : 82;
  const tilt = mood === 'wow' ? -4 : mood === 'cheer' ? -2 : 0;
  return (
    `<path d="M69 ${y + 2} Q80 ${y - 5 + tilt} 91 ${y + 1}" fill="none" stroke="${HAIR_DARK}" stroke-width="3.2" stroke-linecap="round"/>` +
    `<path d="M109 ${y + 1} Q120 ${y - 5 + tilt} 131 ${y + 2}" fill="none" stroke="${HAIR_DARK}" stroke-width="3.2" stroke-linecap="round"/>`
  );
}

function mouth(mood: Mood): string {
  switch (mood) {
    case 'cheer':
      return `<path d="M84 117 Q100 146 116 117 Z" fill="#8a1f2a" stroke="#6e1520" stroke-width="2" stroke-linejoin="round"/><path d="M90 128 Q100 138 110 128 Q100 124 90 128 Z" fill="#e8767c"/><path d="M86 118 H114" stroke="#fff" stroke-width="4" stroke-linecap="round"/>`;
    case 'wow':
      return `<ellipse cx="100" cy="126" rx="7" ry="9" fill="#8a1f2a" stroke="#6e1520" stroke-width="2"/><ellipse cx="100" cy="130" rx="4" ry="3" fill="#e8767c"/>`;
    case 'wink':
      return `<path d="M86 119 Q100 134 114 117" fill="none" stroke="#8a1f2a" stroke-width="3.5" stroke-linecap="round"/>`;
    default:
      return `<path d="M87 120 Q100 135 113 120" fill="none" stroke="#8a1f2a" stroke-width="3.5" stroke-linecap="round"/>`;
  }
}

/** Sparkles around the head (cheering and winking). */
function sparkles(mood: Mood): string {
  if (mood !== 'cheer' && mood !== 'wink') return '';
  const s = (x: number, y: number, r: number) => `<polygon points="${star(x, y, r)}" fill="#fff6c8" stroke="${GOLD}" stroke-width="1.5" stroke-linejoin="round"/>`;
  return s(30, 40, 9) + s(172, 52, 7) + s(160, 20, 5) + s(44, 18, 5);
}

/**
 * The queen as an SVG string. 'bust' shows her head and tiara (for round
 * medallions); 'full' shows head, shoulders and, when cheering, raised arms.
 */
export function mascot(mood: Mood = 'happy', view: 'bust' | 'full' = 'full'): string {
  const viewBox = view === 'bust' ? '34 22 132 142' : '0 0 200 220';
  const body =
    (mood === 'cheer' ? arms() : '') +
    // Back hair and braid.
    `<path d="M38 96 C34 22 166 22 162 96 L166 150 C150 176 50 176 34 150 Z" fill="${HAIR_DARK}"/>` +
    `<path d="M150 130 C170 140 176 170 168 200 C160 214 150 204 154 186 C156 168 150 156 142 148 Z" fill="${HAIR}" stroke="${HAIR_DARK}" stroke-width="2"/>` +
    `<path d="M158 160 l10 6 M156 176 l10 6 M156 192 l9 6" stroke="${HAIR_DARK}" stroke-width="2.5" stroke-linecap="round"/>` +
    `<circle cx="164" cy="204" r="6" fill="${GOLD}" stroke="${GOLD_DARK}" stroke-width="2"/>` +
    // Gown, collar and brooch.
    `<path d="M24 220 C24 178 62 160 100 160 C138 160 176 178 176 220 Z" fill="${GOWN}" stroke="${GOWN_DARK}" stroke-width="3"/>` +
    `<path d="M66 164 Q100 196 134 164 L128 160 Q100 182 72 160 Z" fill="${GOLD}" stroke="${GOLD_DARK}" stroke-width="2.5" stroke-linejoin="round"/>` +
    `<polygon points="${star(100, 186, 11)}" fill="#fff0a8" stroke="${GOLD_DARK}" stroke-width="2.5" stroke-linejoin="round"/>` +
    // Neck, ears, head.
    `<rect x="88" y="138" width="24" height="30" rx="10" fill="${SKIN}" stroke="${SKIN_DARK}" stroke-width="2"/>` +
    `<circle cx="54" cy="104" r="9" fill="${SKIN}" stroke="${SKIN_DARK}" stroke-width="2"/><circle cx="146" cy="104" r="9" fill="${SKIN}" stroke="${SKIN_DARK}" stroke-width="2"/>` +
    `<ellipse cx="100" cy="98" rx="46" ry="50" fill="${SKIN}" stroke="${SKIN_DARK}" stroke-width="2.5"/>` +
    // Bangs.
    `<path d="M52 90 C52 50 88 36 108 50 C130 40 150 64 148 92 C132 72 108 66 82 70 C68 74 58 82 52 90 Z" fill="${HAIR}" stroke="${HAIR_DARK}" stroke-width="2" stroke-linejoin="round"/>` +
    // Face.
    `<ellipse cx="68" cy="114" rx="9" ry="6" fill="#ff8fa0" opacity="0.45"/><ellipse cx="132" cy="114" rx="9" ry="6" fill="#ff8fa0" opacity="0.45"/>` +
    `<circle cx="74" cy="112" r="1.2" fill="${SKIN_DARK}"/><circle cx="80" cy="115" r="1.2" fill="${SKIN_DARK}"/><circle cx="126" cy="115" r="1.2" fill="${SKIN_DARK}"/><circle cx="120" cy="112" r="1.2" fill="${SKIN_DARK}"/>` +
    brows(mood) +
    eyes(mood) +
    `<path d="M97 108 Q100 113 103 108" fill="none" stroke="${SKIN_DARK}" stroke-width="2.2" stroke-linecap="round"/>` +
    mouth(mood) +
    // The small crown with the emblem star.
    `<path d="M66 62 L72 34 L88 52 L100 26 L112 52 L128 34 L134 62 Q100 70 66 62 Z" fill="${GOLD}" stroke="${GOLD_DARK}" stroke-width="3" stroke-linejoin="round"/>` +
    `<polygon points="${star(100, 46, 11)}" fill="#ff5a8a" stroke="#a02050" stroke-width="2" stroke-linejoin="round"/>` +
    `<circle cx="72" cy="34" r="4" fill="#fff6c8" stroke="${GOLD_DARK}" stroke-width="1.5"/><circle cx="128" cy="34" r="4" fill="#fff6c8" stroke="${GOLD_DARK}" stroke-width="1.5"/>` +
    sparkles(mood);
  return `<svg viewBox="${viewBox}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${t('الملكة')}">${body}</svg>`;
}
