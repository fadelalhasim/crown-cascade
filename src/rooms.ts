import type { Task } from './castle';

/**
 * Two more rooms of the kingdom, drawn in code: a library and a treasury.
 * Each is a backdrop plus one piece of furniture per task (pieces appear as
 * the player restores the room). All shapes are the game's own.
 */

type Part = [string, string];

/** Small deterministic pseudo-random in [0, 1) (no Math.random: the art never changes between runs). */
const rnd = (n: number): number => {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};

const BOOK_COLORS = ['#c8423b', '#2f6fd0', '#2f9a5a', '#d9a33a', '#7a4bc0', '#e07a2a', '#2aa6a0', '#a83a6e'];

/** A row of upright books filling [w] pixels. */
function bookRow(x: number, y: number, w: number, h: number, seed: number): string {
  let out = '';
  let cx = x;
  let i = 0;
  while (cx < x + w - 6) {
    const bw = 6 + Math.floor(rnd(seed + i) * 7);
    const bh = h - 4 - Math.floor(rnd(seed + i + 50) * 10);
    const color = BOOK_COLORS[Math.floor(rnd(seed + i + 9) * BOOK_COLORS.length)];
    const lean = rnd(seed + i + 30) > 0.93;
    out += `<rect x="${cx}" y="${y + h - bh}" width="${Math.min(bw, x + w - cx)}" height="${bh}" rx="1.5" fill="${color}" stroke="rgba(0,0,0,0.35)" stroke-width="1"${lean ? ` transform="rotate(8 ${cx} ${y + h})"` : ''}/>`;
    out += `<rect x="${cx + 1.5}" y="${y + h - bh + 5}" width="${Math.max(2, bw - 3)}" height="2" fill="rgba(255,240,180,0.7)"/>`;
    cx += bw + 1;
    i++;
  }
  return out;
}

/** A bookshelf: a wooden frame with [rows] shelves of books. */
function bookshelf(x: number, w: number, seed: number): string {
  const top = 36;
  const bottom = 226;
  const rows = 4;
  const rowH = (bottom - top) / rows;
  let out = `<rect x="${x}" y="${top}" width="${w}" height="${bottom - top}" rx="6" fill="#6b4226" stroke="#3d2412" stroke-width="3"/>`;
  out += `<rect x="${x + 6}" y="${top + 6}" width="${w - 12}" height="${bottom - top - 12}" fill="#3a2314"/>`;
  for (let r = 0; r < rows; r++) {
    const y = top + 8 + r * rowH;
    out += bookRow(x + 8, y, w - 16, rowH - 8, seed + r * 31);
    out += `<rect x="${x + 4}" y="${y + rowH - 8}" width="${w - 8}" height="6" rx="2" fill="#8a5a34" stroke="#3d2412" stroke-width="1.5"/>`;
  }
  out += `<path d="M${x - 4} ${top} H${x + w + 4}" stroke="#d9a33a" stroke-width="4" stroke-linecap="round"/>`;
  return out;
}

export const LIBRARY_TASKS: Task[] = [
  { id: 'lb-shelfL', name: 'رف الكتب الأيسر', icon: '📚', cost: 3 },
  { id: 'lb-shelfR', name: 'رف الكتب الأيمن', icon: '📚', cost: 3 },
  { id: 'lb-ladder', name: 'السلّم الخشبي', icon: '🪜', cost: 2 },
  { id: 'lb-rug', name: 'السجّادة', icon: '🟦', cost: 2 },
  { id: 'lb-chair', name: 'كرسي القراءة', icon: '🪑', cost: 4 },
  { id: 'lb-table', name: 'طاولة الشاي', icon: '☕', cost: 3 },
  { id: 'lb-globe', name: 'الكرة الأرضية', icon: '🌍', cost: 3 },
  { id: 'lb-lamp', name: 'الثريّا', icon: '🕯️', cost: 4 },
];

export const LIBRARY_BACKDROP = `
  <defs>
    <linearGradient id="lbWall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f1d9a8"/><stop offset="1" stop-color="#d7b27a"/></linearGradient>
    <linearGradient id="lbFloor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b9783a"/><stop offset="1" stop-color="#7d4a22"/></linearGradient>
    <linearGradient id="lbSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fd0ff"/><stop offset="1" stop-color="#d6f0ff"/></linearGradient>
  </defs>
  <rect width="400" height="300" fill="url(#lbWall)"/>
  <path d="M160 130 V70 Q200 20 240 70 V130 Z" fill="url(#lbSky)" stroke="#6b4226" stroke-width="6"/>
  <path d="M200 38 V130 M160 96 H240" stroke="#6b4226" stroke-width="4"/>
  <g fill="#fff" opacity="0.9"><ellipse cx="180" cy="86" rx="12" ry="5"/><ellipse cx="222" cy="108" rx="10" ry="4"/></g>
  <path d="M0 226 H400 V300 H0 Z" fill="url(#lbFloor)"/>
  <path d="M0 246 H400 M0 266 H400 M0 286 H400" stroke="rgba(60,30,10,0.35)" stroke-width="2"/>
  <path d="M60 226 V300 M150 226 V300 M240 226 V300 M330 226 V300" stroke="rgba(60,30,10,0.25)" stroke-width="2"/>
  <path d="M0 226 H400" stroke="#e6c27a" stroke-width="5"/>`;

export const LIBRARY_PARTS: Part[] = [
  ['lb-shelfL', bookshelf(14, 108, 3)],
  ['lb-shelfR', bookshelf(278, 108, 17)],
  [
    'lb-ladder',
    `<g stroke="#3d2412" stroke-width="2.5" stroke-linejoin="round">
      <rect x="252" y="46" width="7" height="190" rx="3" fill="#d9a33a" transform="rotate(-9 255 140)"/>
      <rect x="276" y="46" width="7" height="190" rx="3" fill="#d9a33a" transform="rotate(-9 280 140)"/>
      ${[68, 96, 124, 152, 180, 208].map((y) => `<rect x="254" y="${y}" width="32" height="6" rx="2" fill="#f0c25a" transform="rotate(-9 270 ${y})"/>`).join('')}
    </g>`,
  ],
  [
    'lb-rug',
    `<ellipse cx="200" cy="262" rx="104" ry="26" fill="#7a2a3a" stroke="#4a1522" stroke-width="3"/>
     <ellipse cx="200" cy="262" rx="86" ry="20" fill="none" stroke="#f0c25a" stroke-width="3" stroke-dasharray="7 6"/>
     <ellipse cx="200" cy="262" rx="58" ry="13" fill="#2f7a86" stroke="#f0c25a" stroke-width="2"/>`,
  ],
  [
    'lb-chair',
    `<g stroke="#4a1522" stroke-width="3" stroke-linejoin="round">
      <path d="M92 140 Q92 112 120 112 Q148 112 148 140 V214 H92 Z" fill="#c8423b"/>
      <rect x="82" y="160" width="26" height="58" rx="12" fill="#a82f2f"/><rect x="132" y="160" width="26" height="58" rx="12" fill="#a82f2f"/>
      <rect x="100" y="178" width="40" height="38" rx="8" fill="#e0524a"/>
      <circle cx="120" cy="130" r="5" fill="#f6c453" stroke="#a9640c" stroke-width="2"/><circle cx="104" cy="140" r="3.5" fill="#f6c453"/><circle cx="136" cy="140" r="3.5" fill="#f6c453"/>
      <rect x="90" y="214" width="8" height="12" rx="2" fill="#6b4226"/><rect x="142" y="214" width="8" height="12" rx="2" fill="#6b4226"/>
    </g>`,
  ],
  [
    'lb-table',
    `<g stroke="#3d2412" stroke-width="3" stroke-linejoin="round">
      <rect x="196" y="236" width="8" height="30" fill="#8a5a34"/><ellipse cx="200" cy="268" rx="22" ry="6" fill="#8a5a34"/>
      <ellipse cx="200" cy="232" rx="42" ry="11" fill="#c98a4a"/><ellipse cx="200" cy="229" rx="42" ry="10" fill="#e0a460"/>
      <path d="M172 224 L186 216 L200 222 L214 216 L228 224 L214 230 L200 226 L186 230 Z" fill="#fff8e0" stroke="#8a5a34" stroke-width="2"/>
      <rect x="214" y="210" width="9" height="16" rx="2" fill="#fff"/><path d="M218.5 204 q-5 -6 0 -11 q5 5 0 11" fill="#ffb23a"/>
    </g>`,
  ],
  [
    'lb-globe',
    `<g stroke="#3d2412" stroke-width="3" stroke-linejoin="round">
      <rect x="352" y="222" width="8" height="26" fill="#8a5a34"/><ellipse cx="356" cy="250" rx="18" ry="5" fill="#8a5a34"/>
      <circle cx="356" cy="204" r="26" fill="#3f8fd8"/>
      <path d="M338 196 q10 -10 22 -2 q6 8 -4 14 q-10 2 -14 -4 Z M360 214 q10 -4 14 4 q-2 8 -12 6 Z" fill="#6cbc47" stroke="#2a7a30" stroke-width="2"/>
      <path d="M356 178 V230" stroke="#f6c453" stroke-width="3"/><path d="M332 204 H380" stroke="rgba(255,255,255,0.4)" stroke-width="2"/>
    </g>`,
  ],
  [
    'lb-lamp',
    `<path d="M200 0 V30" stroke="#6b4226" stroke-width="4"/>
     <g stroke="#a9640c" stroke-width="3" stroke-linejoin="round">
      <path d="M170 56 Q200 70 230 56 L222 36 H178 Z" fill="#f6c453"/>
      <path d="M176 36 q-14 -10 -6 -22 M224 36 q14 -10 6 -22" fill="none"/>
      ${[178, 200, 222].map((x) => `<rect x="${x - 3}" y="22" width="6" height="14" fill="#fff8e0"/><path d="M${x} 17 q-5 -6 0 -12 q5 6 0 12" fill="#ffb23a" stroke="none"/>`).join('')}
    </g>
    <ellipse cx="200" cy="60" rx="70" ry="30" fill="#ffe9a0" opacity="0.22"/>`,
  ],
];

// ---------------------------------------------------------------- treasury

/** A heap of gold coins (a mound of overlapping discs). */
function coinHeap(cx: number, base: number, w: number, h: number, seed: number): string {
  let out = '';
  const n = 46;
  for (let i = 0; i < n; i++) {
    const t = i / n;
    const x = cx + (rnd(seed + i) - 0.5) * w * (1 - t * 0.7);
    const y = base - t * h + (rnd(seed + i + 70) - 0.5) * 8;
    out += `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="9" ry="5.5" fill="${rnd(seed + i + 3) > 0.5 ? '#ffd23f' : '#f0a81e'}" stroke="#a9640c" stroke-width="1.5"/>`;
    if (i % 4 === 0) out += `<ellipse cx="${(x - 2).toFixed(1)}" cy="${(y - 1).toFixed(1)}" rx="3.5" ry="1.8" fill="rgba(255,255,255,0.55)"/>`;
  }
  return out;
}

export const TREASURY_TASKS: Task[] = [
  { id: 'tr-columns', name: 'الأعمدة الحجرية', icon: '🏛️', cost: 3 },
  { id: 'tr-banners', name: 'الرايات', icon: '🚩', cost: 2 },
  { id: 'tr-torches', name: 'المشاعل', icon: '🔥', cost: 2 },
  { id: 'tr-coins', name: 'كومة الذهب', icon: '🪙', cost: 4 },
  { id: 'tr-chestL', name: 'الصندوق الأيسر', icon: '🧰', cost: 3 },
  { id: 'tr-chestR', name: 'الصندوق الأيمن', icon: '🧰', cost: 3 },
  { id: 'tr-pedestal', name: 'منصّة التاج', icon: '🗿', cost: 4 },
  { id: 'tr-crown', name: 'التاج الذهبي', icon: '👑', cost: 5 },
];

export const TREASURY_BACKDROP = `
  <defs>
    <linearGradient id="trWall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a1f5c"/><stop offset="1" stop-color="#1c1030"/></linearGradient>
    <radialGradient id="trGlow" cx="0.5" cy="0.55" r="0.55"><stop offset="0" stop-color="#ffe9a0" stop-opacity="0.75"/><stop offset="1" stop-color="#ffe9a0" stop-opacity="0"/></radialGradient>
    <linearGradient id="trFloor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6a4a1a"/><stop offset="1" stop-color="#3a2408"/></linearGradient>
  </defs>
  <rect width="400" height="300" fill="url(#trWall)"/>
  <path d="M60 226 V90 Q200 -20 340 90 V226" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="3"/>
  <rect width="400" height="300" fill="url(#trGlow)"/>
  <path d="M0 232 H400 V300 H0 Z" fill="url(#trFloor)"/>
  <path d="M0 232 H400" stroke="#d9a33a" stroke-width="4"/>`;

const column = (x: number) => `
  <g stroke="#6f6a86" stroke-width="3" stroke-linejoin="round">
    <rect x="${x - 17}" y="40" width="34" height="14" rx="3" fill="#d9d4ea"/>
    <rect x="${x - 12}" y="54" width="24" height="168" fill="#c3bedb"/>
    <path d="M${x - 6} 56 V220 M${x + 6} 56 V220" stroke="rgba(255,255,255,0.5)" stroke-width="2"/>
    <rect x="${x - 17}" y="222" width="34" height="12" rx="3" fill="#d9d4ea"/>
  </g>`;

const chest = (x: number, flip: 1 | -1) => `
  <g stroke="#3d1f0a" stroke-width="3" stroke-linejoin="round" transform="translate(${x} 0) scale(${flip} 1)">
    <path d="M-34 216 H34 V240 H-34 Z" fill="#8a4b22"/>
    <path d="M-34 216 Q0 188 34 216 Z" fill="#a85d2a"/>
    <path d="M-12 218 Q0 204 12 218" fill="none" stroke="#ffd23f" stroke-width="3"/>
    <rect x="-36" y="212" width="72" height="8" fill="#f0a81e"/>
    <rect x="-34" y="226" width="68" height="6" fill="#f0a81e" stroke="none"/>
    <rect x="-7" y="220" width="14" height="14" rx="3" fill="#ffd23f"/><circle cx="0" cy="227" r="2.5" fill="#3d1f0a" stroke="none"/>
    <g stroke="#a9640c" stroke-width="1.5" stroke-linejoin="round" fill="#ffd23f"><ellipse cx="-14" cy="208" rx="8" ry="4"/><ellipse cx="2" cy="205" rx="8" ry="4"/><ellipse cx="16" cy="209" rx="8" ry="4"/></g>
  </g>`;

const torch = (x: number) => `
  <rect x="${x - 3}" y="100" width="6" height="40" rx="2" fill="#6b4226" stroke="#3d2412" stroke-width="2"/>
  <path d="M${x - 9} 100 H${x + 9} L${x + 6} 112 H${x - 6} Z" fill="#8a8aa0" stroke="#4a4a60" stroke-width="2"/>
  <path d="M${x} 66 Q${x + 14} 84 ${x + 8} 98 Q${x} 104 ${x - 8} 98 Q${x - 14} 84 ${x} 66 Z" fill="#ff8a1e" stroke="#c8501a" stroke-width="2"/>
  <path d="M${x} 80 Q${x + 6} 90 ${x + 3} 98 Q${x} 100 ${x - 3} 98 Q${x - 6} 90 ${x} 80 Z" fill="#ffe27a"/>
  <circle cx="${x}" cy="90" r="26" fill="#ffb23a" opacity="0.18"/>`;

const banner = (x: number, color: string) => `
  <path d="M${x - 16} 20 H${x + 16} V92 L${x} 78 L${x - 16} 92 Z" fill="${color}" stroke="#f6c453" stroke-width="3" stroke-linejoin="round"/>
  <path d="M${x - 20} 20 H${x + 20}" stroke="#a9640c" stroke-width="5" stroke-linecap="round"/>
  <polygon points="${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((k) => { const a = -Math.PI / 2 + (k * Math.PI) / 5; const r = k % 2 === 0 ? 9 : 4; return `${(x + Math.cos(a) * r).toFixed(1)},${(46 + Math.sin(a) * r).toFixed(1)}`; }).join(' ')}" fill="#ffe27a"/>`;

export const TREASURY_PARTS: Part[] = [
  ['tr-columns', column(60) + column(340)],
  ['tr-banners', banner(110, '#b02a3a') + banner(290, '#2f55c8')],
  ['tr-torches', torch(30) + torch(370)],
  ['tr-coins', coinHeap(200, 238, 300, 58, 5)],
  ['tr-chestL', chest(96, 1)],
  ['tr-chestR', chest(304, -1)],
  [
    'tr-pedestal',
    `<g stroke="#6f6a86" stroke-width="3" stroke-linejoin="round">
      <rect x="170" y="196" width="60" height="38" rx="4" fill="#d9d4ea"/>
      <rect x="180" y="124" width="40" height="72" fill="#c3bedb"/>
      <path d="M186 126 V194 M194 126 V194" stroke="rgba(255,255,255,0.55)" stroke-width="2"/>
      <rect x="168" y="112" width="64" height="14" rx="4" fill="#d9d4ea"/>
      <path d="M172 112 H228 L222 104 H178 Z" fill="#6a2ac0"/>
    </g>`,
  ],
  [
    'tr-crown',
    `<g stroke="#a9640c" stroke-width="3" stroke-linejoin="round">
      <path d="M164 106 L158 62 L180 82 L200 46 L220 82 L242 62 L236 106 Q200 116 164 106 Z" fill="#ffd23f"/>
      <rect x="166" y="96" width="68" height="10" rx="3" fill="#f0a81e"/>
      <polygon points="200,54 207,68 193,68" fill="#e0384a" stroke="#8a1d2a" stroke-width="2"/>
      <circle cx="158" cy="62" r="6" fill="#fff6c8"/><circle cx="242" cy="62" r="6" fill="#fff6c8"/><circle cx="200" cy="46" r="6" fill="#fff6c8"/>
      <circle cx="180" cy="101" r="3.5" fill="#3f8fd8" stroke="none"/><circle cx="220" cy="101" r="3.5" fill="#3f8fd8" stroke="none"/>
    </g>
    <ellipse cx="200" cy="90" rx="62" ry="40" fill="#ffe9a0" opacity="0.28"/>`,
  ],
];
