import { t } from './i18n';
/** The castle the player restores with stars earned from levels. */
import { LIBRARY_BACKDROP, LIBRARY_PARTS, LIBRARY_TASKS, TREASURY_BACKDROP, TREASURY_PARTS, TREASURY_TASKS } from './rooms';

export interface Task {
  id: string;
  name: string;
  icon: string;
  cost: number;
}

const CASTLE_TASKS: Task[] = [
  { id: 'ground', name: 'تمهيد الساحة', icon: '🪨', cost: 1 },
  { id: 'walls', name: 'بناء الأسوار', icon: '🧱', cost: 2 },
  { id: 'gate', name: 'تركيب البوابة', icon: '🚪', cost: 2 },
  { id: 'towerL', name: 'البرج الأيسر', icon: '🗼', cost: 3 },
  { id: 'towerR', name: 'البرج الأيمن', icon: '🗼', cost: 3 },
  { id: 'keep', name: 'القصر الرئيسي', icon: '🏰', cost: 4 },
  { id: 'roofs', name: 'الأسقف', icon: '🔺', cost: 3 },
  { id: 'flags', name: 'الرايات', icon: '🚩', cost: 2 },
  { id: 'garden', name: 'الحديقة', icon: '🌷', cost: 3 },
  { id: 'fountain', name: 'النافورة', icon: '⛲', cost: 4 },
];

const crenels = (x: number, y: number, w: number, s: number, fill: string, stroke: string) => {
  let out = '';
  for (let cx = x; cx + s <= x + w + 0.1; cx += s * 2) {
    out += `<rect x="${cx}" y="${y - s}" width="${s}" height="${s}" fill="${fill}" stroke="${stroke}" stroke-width="2"/>`;
  }
  return out;
};

const tower = (x: number) => `
  <rect x="${x}" y="115" width="52" height="135" fill="#c9d0de" stroke="#6f7890" stroke-width="3"/>
  <rect x="${x + 19}" y="140" width="14" height="24" rx="7" fill="#2d3a6b"/>
  <rect x="${x + 19}" y="190" width="14" height="24" rx="7" fill="#2d3a6b"/>`;

const flag = (x: number, top: number, color: string) => `
  <line x1="${x}" y1="${top}" x2="${x}" y2="${top - 26}" stroke="#5a4630" stroke-width="3"/>
  <path d="M${x} ${top - 26} L${x + 24} ${top - 19} L${x} ${top - 12} Z" fill="${color}" stroke="#7a3a10" stroke-width="1.5"/>`;

// Drawn back to front; the keys match task ids.
const CASTLE_PARTS: [string, string][] = [
  [
    'ground',
    `<path d="M30 262 Q200 232 370 262 L392 300 H8 Z" fill="#e3cf9f" stroke="#b89a5e" stroke-width="3"/>
     <path d="M120 268 l18 -4 M200 262 l20 2 M270 270 l16 -3 M160 284 l22 1 M240 286 l18 -2" stroke="#c4a873" stroke-width="3" stroke-linecap="round"/>`,
  ],
  [
    'keep',
    `<rect x="150" y="95" width="100" height="140" fill="#d5dbe8" stroke="#6f7890" stroke-width="3"/>
     <rect x="168" y="118" width="16" height="26" rx="8" fill="#2d3a6b"/>
     <rect x="216" y="118" width="16" height="26" rx="8" fill="#2d3a6b"/>
     <circle cx="200" cy="160" r="12" fill="#ffd45a" stroke="#a8650a" stroke-width="3"/>`,
  ],
  ['towerL', tower(58)],
  ['towerR', tower(290)],
  [
    'roofs',
    `<path d="M50 117 L84 52 L118 117 Z" fill="#3f6fd8" stroke="#22408f" stroke-width="3" stroke-linejoin="round"/>
     <path d="M282 117 L316 52 L350 117 Z" fill="#3f6fd8" stroke="#22408f" stroke-width="3" stroke-linejoin="round"/>
     <path d="M140 97 L200 28 L260 97 Z" fill="#e04a5a" stroke="#8a1d2a" stroke-width="3" stroke-linejoin="round"/>`,
  ],
  ['flags', flag(84, 52, '#ffcd3c') + flag(316, 52, '#ffcd3c') + flag(200, 28, '#ff5a6e')],
  [
    'walls',
    `<rect x="100" y="182" width="200" height="70" fill="#bfc7d6" stroke="#6f7890" stroke-width="3"/>
     ${crenels(100, 182, 200, 12, '#bfc7d6', '#6f7890')}
     <path d="M100 205 H300 M100 228 H300 M130 182 V205 M190 205 V228 M250 182 V205 M160 228 V252 M270 228 V252" stroke="#9aa3b6" stroke-width="2"/>`,
  ],
  [
    'gate',
    `<path d="M176 252 V214 Q200 186 224 214 V252 Z" fill="#7a4a22" stroke="#4a2a10" stroke-width="3"/>
     <path d="M188 252 V204 M200 252 V198 M212 252 V204" stroke="#4a2a10" stroke-width="2"/>
     <circle cx="208" cy="232" r="3" fill="#ffd45a"/>`,
  ],
  [
    'garden',
    `<g fill="#3fa34d" stroke="#226b2e" stroke-width="2">
       <circle cx="52" cy="262" r="17"/><circle cx="76" cy="270" r="12"/>
       <circle cx="348" cy="262" r="17"/><circle cx="324" cy="270" r="12"/>
       <circle cx="128" cy="276" r="10"/><circle cx="272" cy="276" r="10"/>
     </g>
     <g><circle cx="46" cy="256" r="4" fill="#ff7aa8"/><circle cx="60" cy="266" r="4" fill="#ffe14a"/>
       <circle cx="352" cy="256" r="4" fill="#ff7aa8"/><circle cx="338" cy="266" r="4" fill="#ffe14a"/>
       <circle cx="78" cy="266" r="3.5" fill="#fff"/><circle cx="322" cy="266" r="3.5" fill="#fff"/></g>`,
  ],
  [
    'fountain',
    `<ellipse cx="200" cy="282" rx="48" ry="11" fill="#9fb0c6" stroke="#5e6b80" stroke-width="3"/>
     <ellipse cx="200" cy="280" rx="38" ry="6" fill="#6cc7ff"/>
     <path d="M200 280 Q193 250 200 240 Q207 250 200 280" fill="#bfeaff" stroke="#6cc7ff" stroke-width="2"/>
     <path d="M200 244 Q182 250 176 274 M200 244 Q218 250 224 274" fill="none" stroke="#9ee0ff" stroke-width="3" stroke-linecap="round"/>`,
  ],
];


const CASTLE_BACKDROP = `
    <defs>
      <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#7ec8ff"/><stop offset="1" stop-color="#e2f4ff"/>
      </linearGradient>
    </defs>
    <rect width="400" height="300" fill="url(#sky)"/>
    <circle cx="340" cy="48" r="22" fill="#ffe27a"/>
    <g fill="#fff" opacity="0.9">
      <ellipse cx="80" cy="50" rx="34" ry="12"/><ellipse cx="104" cy="42" rx="22" ry="12"/>
      <ellipse cx="260" cy="70" rx="28" ry="10"/><ellipse cx="280" cy="63" rx="18" ry="10"/>
    </g>
    <path d="M0 212 Q100 172 200 202 T400 192 V300 H0 Z" fill="#8fd16a"/>
    <path d="M0 244 Q120 218 230 242 T400 236 V300 H0 Z" fill="#6fbf4f"/>`;

// ------------------------------------------------------------- the king's garden

const fruitTree = (x: number) => `
  <rect x="${x - 7}" y="140" width="14" height="60" rx="4" fill="#8a5a2c" stroke="#5a3814" stroke-width="2"/>
  <g fill="#4bb04f" stroke="#2a7a30" stroke-width="2.5">
    <circle cx="${x - 22}" cy="128" r="24"/><circle cx="${x + 22}" cy="128" r="24"/><circle cx="${x}" cy="108" r="28"/>
  </g>
  <g fill="#ff5a5a"><circle cx="${x - 18}" cy="120" r="5"/><circle cx="${x + 14}" cy="104" r="5"/><circle cx="${x + 24}" cy="134" r="5"/><circle cx="${x - 4}" cy="136" r="5"/></g>`;

const lantern = (x: number) => `
  <rect x="${x - 2.5}" y="232" width="5" height="52" fill="#3e3a4a"/>
  <rect x="${x - 9}" y="216" width="18" height="20" rx="4" fill="#ffe08a" stroke="#3e3a4a" stroke-width="3"/>
  <path d="M${x - 11} 216 L${x} 207 L${x + 11} 216 Z" fill="#3e3a4a"/>
  <circle cx="${x}" cy="226" r="16" fill="#ffe08a" opacity="0.25"/>`;

const GARDEN_TASKS: Task[] = [
  { id: 'kg-path', name: 'الممرات الحجرية', icon: '🪨', cost: 2 },
  { id: 'kg-hedges', name: 'سياج الشجيرات', icon: '🌳', cost: 3 },
  { id: 'kg-trees', name: 'أشجار الفاكهة', icon: '🍎', cost: 3 },
  { id: 'kg-gazebo', name: 'الكشك الملكي', icon: '⛺', cost: 4 },
  { id: 'kg-flowers', name: 'أحواض الورد', icon: '🌹', cost: 3 },
  { id: 'kg-pond', name: 'بركة البط', icon: '🦆', cost: 4 },
  { id: 'kg-statue', name: 'تمثال التاج', icon: '👑', cost: 4 },
  { id: 'kg-lanterns', name: 'الفوانيس', icon: '🏮', cost: 3 },
];

const GARDEN_PARTS: [string, string][] = [
  ['kg-trees', fruitTree(48) + fruitTree(352)],
  [
    'kg-hedges',
    `<g fill="#3e9a48" stroke="#256b2e" stroke-width="3">
       <rect x="6" y="182" width="144" height="28" rx="14"/><rect x="250" y="182" width="144" height="28" rx="14"/>
     </g>
     <path d="M20 192 h10 M50 196 h12 M90 190 h10 M120 197 h12 M266 192 h10 M300 196 h12 M340 190 h10 M370 197 h12" stroke="#5fc06a" stroke-width="3" stroke-linecap="round"/>`,
  ],
  [
    'kg-gazebo',
    `<rect x="160" y="128" width="80" height="10" fill="#f4ecdc" stroke="#9a8a6a" stroke-width="2"/>
     <g fill="#f8f2e6" stroke="#9a8a6a" stroke-width="2.5">
       <rect x="164" y="138" width="9" height="56"/><rect x="195.5" y="138" width="9" height="56"/><rect x="227" y="138" width="9" height="56"/>
     </g>
     <path d="M150 130 Q200 70 250 130 Z" fill="#e8607a" stroke="#9a2a40" stroke-width="3" stroke-linejoin="round"/>
     <path d="M168 130 Q200 92 232 130" fill="none" stroke="#ffb3c2" stroke-width="3"/>
     <circle cx="200" cy="80" r="6" fill="#ffd45a" stroke="#a8650a" stroke-width="2"/>
     <rect x="156" y="192" width="88" height="10" rx="3" fill="#d9ccb0" stroke="#9a8a6a" stroke-width="2"/>`,
  ],
  [
    'kg-path',
    `<path d="M168 300 Q186 262 192 232 Q196 214 188 202 H214 Q224 216 220 236 Q214 266 234 300 Z" fill="#ead9ad" stroke="#b89a5e" stroke-width="3"/>
     <g fill="#d1bb84"><ellipse cx="202" cy="216" rx="7" ry="3.5"/><ellipse cx="206" cy="244" rx="8" ry="4"/><ellipse cx="200" cy="274" rx="10" ry="4.5"/><ellipse cx="214" cy="290" rx="8" ry="3.5"/></g>`,
  ],
  [
    'kg-pond',
    `<ellipse cx="312" cy="258" rx="62" ry="22" fill="#5ab8f0" stroke="#3a7fb0" stroke-width="3"/>
     <ellipse cx="300" cy="254" rx="30" ry="7" fill="#9ad8ff" opacity="0.7"/>
     <g><ellipse cx="330" cy="256" rx="12" ry="7" fill="#fff" stroke="#999" stroke-width="1.5"/>
       <circle cx="339" cy="248" r="5.5" fill="#fff" stroke="#999" stroke-width="1.5"/>
       <path d="M344 248 l6 1.5 l-6 1.5 Z" fill="#ffa53a"/><circle cx="340" cy="247" r="1.2" fill="#222"/></g>
     <g fill="#3fa34d"><ellipse cx="282" cy="264" rx="8" ry="3"/><ellipse cx="350" cy="266" rx="7" ry="2.5"/></g>`,
  ],
  [
    'kg-statue',
    `<rect x="42" y="232" width="40" height="34" rx="3" fill="#dfe3ea" stroke="#7a8296" stroke-width="3"/>
     <rect x="36" y="226" width="52" height="9" rx="2" fill="#eef1f5" stroke="#7a8296" stroke-width="2.5"/>
     <path d="M44 224 L48 198 L56 212 L62 194 L68 212 L76 198 L80 224 Z" fill="#ffd45a" stroke="#a8650a" stroke-width="2.5" stroke-linejoin="round"/>
     <circle cx="62" cy="214" r="3.5" fill="#e04a5a"/>`,
  ],
  [
    'kg-flowers',
    `<ellipse cx="128" cy="256" rx="34" ry="12" fill="#7a4e2c" stroke="#4e2e14" stroke-width="2.5"/>
     <g><circle cx="110" cy="250" r="6" fill="#ff5a7a"/><circle cx="124" cy="246" r="6" fill="#ffd23f"/><circle cx="138" cy="249" r="6" fill="#ff5a7a"/>
       <circle cx="150" cy="254" r="5" fill="#fff"/><circle cx="118" cy="258" r="5" fill="#c86bff"/><circle cx="134" cy="259" r="5" fill="#fff"/></g>
     <ellipse cx="128" cy="288" rx="30" ry="10" fill="#7a4e2c" stroke="#4e2e14" stroke-width="2.5"/>
     <g><circle cx="114" cy="284" r="5.5" fill="#ff8a3a"/><circle cx="128" cy="281" r="5.5" fill="#ff5a7a"/><circle cx="142" cy="284" r="5.5" fill="#ffd23f"/></g>`,
  ],
  ['kg-lanterns', lantern(176) + lantern(244)],
];

const GARDEN_BACKDROP = `
    <defs>
      <linearGradient id="sky2" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#9fe0ff"/><stop offset="1" stop-color="#f0fbff"/>
      </linearGradient>
    </defs>
    <rect width="400" height="300" fill="url(#sky2)"/>
    <circle cx="60" cy="46" r="20" fill="#fff1a8"/>
    <g fill="#fff" opacity="0.9"><ellipse cx="300" cy="44" rx="34" ry="11"/><ellipse cx="324" cy="37" rx="20" ry="10"/></g>
    <path d="M0 176 Q100 150 200 170 T400 166 V300 H0 Z" fill="#9fdc74"/>
    <path d="M0 214 Q140 196 260 214 T400 210 V300 H0 Z" fill="#7cc95a"/>`;

// ------------------------------------------------------------------- the harbor

const fishingBoat = (x: number, y: number, color: string) => `
  <path d="M${x - 24} ${y} H${x + 24} L${x + 16} ${y + 12} H${x - 16} Z" fill="${color}" stroke="#5a2e12" stroke-width="2.5" stroke-linejoin="round"/>
  <line x1="${x}" y1="${y}" x2="${x}" y2="${y - 26}" stroke="#5a3814" stroke-width="2.5"/>
  <path d="M${x + 2} ${y - 24} L${x + 18} ${y - 4} H${x + 2} Z" fill="#fff6e0" stroke="#b8a888" stroke-width="1.5"/>`;

const HARBOR_TASKS: Task[] = [
  { id: 'hb-dock', name: 'الرصيف الخشبي', icon: '🪵', cost: 3 },
  { id: 'hb-lighthouse', name: 'المنارة', icon: '🗼', cost: 4 },
  { id: 'hb-market', name: 'سوق السمك', icon: '🐟', cost: 4 },
  { id: 'hb-crates', name: 'بضائع التجّار', icon: '📦', cost: 3 },
  { id: 'hb-crane', name: 'الرافعة', icon: '🏗️', cost: 4 },
  { id: 'hb-boats', name: 'قوارب الصيد', icon: '🛶', cost: 3 },
  { id: 'hb-ship', name: 'السفينة الملكية', icon: '⛵', cost: 5 },
  { id: 'hb-bunting', name: 'زينة الأعلام', icon: '🎏', cost: 2 },
];

const HARBOR_PARTS: [string, string][] = [
  [
    'hb-lighthouse',
    `<path d="M30 200 L40 70 H72 L82 200 Z" fill="#fff" stroke="#6a6a7a" stroke-width="3" stroke-linejoin="round"/>
     <path d="M36 150 H76 L78 172 H34 Z M38 104 H74 L75 124 H37 Z" fill="#e04a5a"/>
     <rect x="38" y="50" width="36" height="22" rx="3" fill="#ffe27a" stroke="#6a6a7a" stroke-width="3"/>
     <path d="M34 52 L56 30 L78 52 Z" fill="#e04a5a" stroke="#8a1d2a" stroke-width="3" stroke-linejoin="round"/>
     <path d="M74 56 L140 40 V76 Z" fill="#fff6b0" opacity="0.5"/>`,
  ],
  [
    'hb-ship',
    `<path d="M200 168 H330 L314 196 H216 Z" fill="#7a3e1a" stroke="#4a220a" stroke-width="3" stroke-linejoin="round"/>
     <path d="M206 176 H324" stroke="#ffd45a" stroke-width="3"/>
     <g fill="#2d3a6b"><circle cx="232" cy="186" r="3.5"/><circle cx="256" cy="186" r="3.5"/><circle cx="280" cy="186" r="3.5"/><circle cx="304" cy="186" r="3.5"/></g>
     <line x1="245" y1="168" x2="245" y2="78" stroke="#5a3814" stroke-width="4"/><line x1="290" y1="168" x2="290" y2="92" stroke="#5a3814" stroke-width="4"/>
     <path d="M224 88 Q245 104 266 88 V140 Q245 150 224 140 Z" fill="#fff6e0" stroke="#b8a888" stroke-width="2"/>
     <path d="M272 102 Q290 116 308 102 V146 Q290 154 272 146 Z" fill="#fff6e0" stroke="#b8a888" stroke-width="2"/>
     <path d="M238 112 l7 -8 l7 8 l-7 8 Z" fill="#e04a5a"/>
     <path d="M245 78 L268 84 L245 90 Z" fill="#e04a5a"/>`,
  ],
  [
    'hb-dock',
    `<rect x="118" y="206" width="282" height="16" fill="#b07a44" stroke="#6a4420" stroke-width="3"/>
     <path d="M150 206 V222 M182 206 V222 M214 206 V222 M246 206 V222 M278 206 V222 M310 206 V222 M342 206 V222 M374 206 V222" stroke="#8a5a2c" stroke-width="2"/>
     <g fill="#7a4e24" stroke="#4a2a10" stroke-width="2"><rect x="130" y="222" width="10" height="28"/><rect x="230" y="222" width="10" height="28"/><rect x="330" y="222" width="10" height="28"/></g>`,
  ],
  [
    'hb-crane',
    `<rect x="364" y="120" width="10" height="88" fill="#8a5a2c" stroke="#4a2a10" stroke-width="2"/>
     <line x1="369" y1="124" x2="318" y2="104" stroke="#8a5a2c" stroke-width="6" stroke-linecap="round"/>
     <line x1="322" y1="106" x2="322" y2="150" stroke="#444" stroke-width="1.5"/>
     <rect x="312" y="150" width="20" height="16" fill="#d29a52" stroke="#6a4420" stroke-width="2"/>`,
  ],
  [
    'hb-crates',
    `<g stroke="#6a4420" stroke-width="2.5">
       <rect x="148" y="180" width="26" height="26" fill="#d29a52"/><rect x="176" y="180" width="26" height="26" fill="#c4883e"/>
       <rect x="162" y="154" width="26" height="26" fill="#e0aa62"/>
     </g>
     <ellipse cx="216" cy="196" rx="10" ry="11" fill="#9a5a2a" stroke="#5a3010" stroke-width="2.5"/>
     <path d="M207 190 H225 M207 202 H225" stroke="#5a3010" stroke-width="2"/>`,
  ],
  [
    'hb-market',
    `<rect x="78" y="226" width="80" height="40" fill="#f4e4c4" stroke="#8a6a3a" stroke-width="3"/>
     <path d="M70 226 L84 206 H152 L166 226 Z" fill="#fff" stroke="#8a6a3a" stroke-width="3" stroke-linejoin="round"/>
     <path d="M93 206 L86 226 M112 206 L109 226 M130 206 L132 226 M148 206 L155 226" stroke="#3aa0e0" stroke-width="8"/>
     <g fill="#7ab8d8" stroke="#3a6a88" stroke-width="1.5"><ellipse cx="98" cy="246" rx="10" ry="4.5"/><ellipse cx="120" cy="250" rx="10" ry="4.5"/><ellipse cx="140" cy="245" rx="10" ry="4.5"/></g>`,
  ],
  ['hb-boats', fishingBoat(226, 264, '#e8604a') + fishingBoat(330, 272, '#3a8ad8')],
  [
    'hb-bunting',
    `<path d="M72 64 Q160 110 245 82" fill="none" stroke="#6a4420" stroke-width="1.5"/>
     <g stroke="#6a4420" stroke-width="1">
       <path d="M92 74 l6 14 l6 -11 Z" fill="#ff5a6e"/><path d="M116 85 l6 14 l6 -10 Z" fill="#ffd23f"/>
       <path d="M142 92 l6 13 l6 -12 Z" fill="#3aa0e0"/><path d="M168 94 l6 13 l6 -13 Z" fill="#5ac46a"/>
       <path d="M194 92 l6 13 l6 -14 Z" fill="#ff5a6e"/><path d="M220 87 l6 13 l6 -14 Z" fill="#ffd23f"/>
     </g>`,
  ],
];

const HARBOR_BACKDROP = `
    <defs>
      <linearGradient id="sky3" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#ffb47a"/><stop offset="1" stop-color="#ffe6c4"/>
      </linearGradient>
      <linearGradient id="sea" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#3aa6e0"/><stop offset="1" stop-color="#1e5fa8"/>
      </linearGradient>
    </defs>
    <rect width="400" height="300" fill="url(#sky3)"/>
    <circle cx="300" cy="150" r="34" fill="#fff0a0"/>
    <rect y="170" width="400" height="130" fill="url(#sea)"/>
    <path d="M150 200 q10 -4 20 0 M260 236 q12 -5 24 0 M180 282 q10 -4 20 0 M360 250 q10 -4 20 0" stroke="#9ad8ff" stroke-width="2.5" fill="none" stroke-linecap="round"/>
    <path d="M0 180 Q60 172 120 196 L170 300 H0 Z" fill="#e8cf8f" stroke="#c4a460" stroke-width="2"/>`;

// --------------------------------------------------------------- the throne hall

const pillar = (x: number) => `
  <rect x="${x - 16}" y="44" width="32" height="12" rx="2" fill="#f2e8d4" stroke="#9a8a6a" stroke-width="2.5"/>
  <rect x="${x - 12}" y="56" width="24" height="158" fill="#f8f2e6" stroke="#9a8a6a" stroke-width="2.5"/>
  <path d="M${x - 5} 60 V210 M${x + 5} 60 V210" stroke="#e0d4bc" stroke-width="2"/>
  <rect x="${x - 17}" y="214" width="34" height="12" rx="2" fill="#f2e8d4" stroke="#9a8a6a" stroke-width="2.5"/>`;

const stainedWindow = (x: number) => `
  <path d="M${x - 24} 150 V80 Q${x} 44 ${x + 24} 80 V150 Z" fill="#2d3a6b" stroke="#ffd45a" stroke-width="4"/>
  <path d="M${x - 20} 146 V84 Q${x} 54 ${x + 20} 84 V146 Z" fill="#5a8ae8"/>
  <path d="M${x - 20} 110 V146 H${x} V110 Z" fill="#e8607a"/><path d="M${x} 110 V146 H${x + 20} V110 Z" fill="#ffd45a"/>
  <path d="M${x} 58 Q${x + 18} 70 ${x + 20} 84 V110 H${x} Z" fill="#5ac46a"/>
  <path d="M${x - 20} 110 H${x + 20} M${x} 58 V146" stroke="#2d3a6b" stroke-width="3"/>`;

const royalBanner = (x: number, color: string) => `
  <line x1="${x - 16}" y1="66" x2="${x + 16}" y2="66" stroke="#a8650a" stroke-width="4" stroke-linecap="round"/>
  <path d="M${x - 13} 66 V136 L${x} 124 L${x + 13} 136 V66 Z" fill="${color}" stroke="#4a1a2a" stroke-width="2"/>
  <path d="M${x - 7} 92 L${x - 4} 82 L${x} 89 L${x + 4} 82 L${x + 7} 92 Z" fill="#ffd45a"/>`;

const THRONE_TASKS: Task[] = [
  { id: 'th-floor', name: 'الأرضية الرخامية', icon: '⬜', cost: 3 },
  { id: 'th-pillars', name: 'الأعمدة', icon: '🏛️', cost: 4 },
  { id: 'th-windows', name: 'النوافذ الملوّنة', icon: '🪟', cost: 4 },
  { id: 'th-carpet', name: 'السجّاد الأحمر', icon: '🟥', cost: 3 },
  { id: 'th-throne', name: 'العرش', icon: '🪑', cost: 5 },
  { id: 'th-banners', name: 'رايات المملكة', icon: '🚩', cost: 3 },
  { id: 'th-chandelier', name: 'الثريّا', icon: '🕯️', cost: 4 },
  { id: 'th-crown', name: 'التاج الملكي', icon: '👑', cost: 5 },
];

const THRONE_PARTS: [string, string][] = [
  ['th-windows', stainedWindow(146) + stainedWindow(254)],
  [
    'th-floor',
    `<path d="M0 226 H400 V300 H0 Z" fill="#efe6d6"/>
     <path d="M0 250 H400 M0 276 H400 M50 226 L30 300 M110 226 L100 300 M170 226 L168 300 M230 226 L232 300 M290 226 L300 300 M350 226 L370 300" stroke="#c9b898" stroke-width="2"/>`,
  ],
  ['th-pillars', pillar(36) + pillar(94) + pillar(306) + pillar(364)],
  ['th-banners', royalBanner(65, '#c0304a') + royalBanner(335, '#3a5ad0')],
  [
    'th-carpet',
    `<path d="M178 206 H222 L262 300 H138 Z" fill="#c0304a" stroke="#7a1028" stroke-width="2"/>
     <path d="M184 206 L148 300 M216 206 L252 300" stroke="#ffd45a" stroke-width="3"/>`,
  ],
  [
    'th-throne',
    `<rect x="174" y="196" width="52" height="12" fill="#a8650a"/>
     <path d="M172 200 V104 Q200 70 228 104 V200 Z" fill="#ffd45a" stroke="#a8650a" stroke-width="3"/>
     <path d="M182 196 V112 Q200 88 218 112 V196 Z" fill="#c0304a"/>
     <rect x="164" y="170" width="72" height="18" rx="5" fill="#ffd45a" stroke="#a8650a" stroke-width="3"/>
     <rect x="166" y="188" width="8" height="20" fill="#e0aa30" stroke="#a8650a" stroke-width="2"/><rect x="226" y="188" width="8" height="20" fill="#e0aa30" stroke="#a8650a" stroke-width="2"/>
     <circle cx="200" cy="80" r="6" fill="#e04a5a" stroke="#a8650a" stroke-width="2"/>`,
  ],
  [
    'th-chandelier',
    `<line x1="200" y1="0" x2="200" y2="22" stroke="#a8650a" stroke-width="2.5"/>
     <path d="M166 30 Q200 48 234 30" fill="none" stroke="#ffd45a" stroke-width="4" stroke-linecap="round"/>
     <g fill="#fff6c0" stroke="#a8650a" stroke-width="1.5"><rect x="163" y="18" width="6" height="12"/><rect x="183" y="24" width="6" height="12"/><rect x="211" y="24" width="6" height="12"/><rect x="231" y="18" width="6" height="12"/></g>
     <g fill="#ffb02a"><circle cx="166" cy="15" r="3.5"/><circle cx="186" cy="21" r="3.5"/><circle cx="214" cy="21" r="3.5"/><circle cx="234" cy="15" r="3.5"/></g>
     <circle cx="200" cy="34" r="30" fill="#fff6c0" opacity="0.18"/>`,
  ],
  [
    'th-crown',
    `<ellipse cx="200" cy="168" rx="22" ry="7" fill="#5a3ad0" stroke="#2d1a7a" stroke-width="2"/>
     <path d="M184 164 L186 140 L194 152 L200 134 L206 152 L214 140 L216 164 Z" fill="#ffd45a" stroke="#a8650a" stroke-width="2.5" stroke-linejoin="round"/>
     <circle cx="200" cy="155" r="3.5" fill="#3ad0a0"/><circle cx="190" cy="158" r="2.5" fill="#e04a5a"/><circle cx="210" cy="158" r="2.5" fill="#e04a5a"/>`,
  ],
];

const THRONE_BACKDROP = `
    <defs>
      <linearGradient id="hall" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#6b3fa0"/><stop offset="1" stop-color="#3d2466"/>
      </linearGradient>
    </defs>
    <rect width="400" height="300" fill="url(#hall)"/>
    <path d="M0 226 H400 V300 H0 Z" fill="#4a2e70"/>`;

// ------------------------------------------------------------------------ areas

export interface Area {
  id: string;
  name: string;
  icon: string;
  tasks: Task[];
  parts: [string, string][];
  backdrop: string;
}

/** Areas are restored one after another; the next opens when one is complete. */
export const AREAS: Area[] = [
  { id: 'castle', name: 'القلعة', icon: '🏰', tasks: CASTLE_TASKS, parts: CASTLE_PARTS, backdrop: CASTLE_BACKDROP },
  { id: 'garden', name: 'حديقة الملك', icon: '🌷', tasks: GARDEN_TASKS, parts: GARDEN_PARTS, backdrop: GARDEN_BACKDROP },
  { id: 'harbor', name: 'الميناء', icon: '⚓', tasks: HARBOR_TASKS, parts: HARBOR_PARTS, backdrop: HARBOR_BACKDROP },
  { id: 'throne', name: 'قاعة العرش', icon: '👑', tasks: THRONE_TASKS, parts: THRONE_PARTS, backdrop: THRONE_BACKDROP },
  { id: 'library', name: 'المكتبة الملكية', icon: '📚', tasks: LIBRARY_TASKS, parts: LIBRARY_PARTS, backdrop: LIBRARY_BACKDROP },
  { id: 'treasury', name: 'خزنة الكنوز', icon: '💰', tasks: TREASURY_TASKS, parts: TREASURY_PARTS, backdrop: TREASURY_BACKDROP },
];

export const TASKS: Task[] = AREAS.flatMap((a) => a.tasks);

export const areaDone = (a: Area, done: Set<string>): boolean => a.tasks.every((t) => done.has(t.id));

/** The area being restored: the first one not complete (the last when all are). */
export function currentArea(done: Set<string>): number {
  const i = AREAS.findIndex((a) => !areaDone(a, done));
  return i < 0 ? AREAS.length - 1 : i;
}

/** Parts that lie on the ground (paths, floors, rugs, water, strings): they get only a thin edge. */
const FLAT = new Set(['ground', 'fountain', 'kg-path', 'kg-pond', 'th-floor', 'th-carpet', 'hb-bunting', 'lb-rug']);

/** How many stacked copies make a part's solid side (more reads deeper, costs more to paint). */
export const DEPTH_STEPS = 6;
const FLAT_STEPS = 2;

/**
 * A room in 2.5D: each built part sits on a stack of darker copies of itself, nudged one step
 * toward the back each time, so walls, towers and furniture read as solid blocks. The step is a
 * CSS variable pair (--dx, --dy) on the svg, so tilting the phone or dragging a finger turns the
 * whole room a little and the sides follow the light. The sky and hills sit on a back layer that
 * drifts the other way. Ghost (not yet built) parts stay flat outlines.
 */
export function areaSvg(area: Area, done: Set<string>, fresh?: string): string {
  const parts = area.parts
    .map(([id, svg]) => {
      if (!done.has(id)) return `<g class="part ghost">${svg}</g>`;
      const ref = `pt-${area.id}-${id}`;
      const steps = FLAT.has(id) ? FLAT_STEPS : DEPTH_STEPS;
      let depth = '';
      for (let k = steps; k >= 1; k--) depth += `<use href="#${ref}" style="--k:${k}"/>`;
      return `<g class="part${id === fresh ? ' fresh' : ''}"><g class="depth" aria-hidden="true">${depth}</g><g id="${ref}">${svg}</g></g>`;
    })
    .join('');
  return (
    `<svg class="room3d" viewBox="0 0 400 300" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${t(area.name)}">` +
    `<g class="layer-back">${area.backdrop}</g><g class="layer-front">${parts}</g></svg>`
  );
}
