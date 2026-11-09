import './style.css';
import { goalTotal, type GoalSpec, type LevelDef, type PreBooster } from './board';
import { Sfx } from './audio';
import { AREAS, areaDone, areaSvg, currentArea } from './castle';
import { attachTilt } from './tilt';
import { CLAN_COLORS, CLAN_EMBLEMS, CLAN_MAX, NAME_MAX, foundClan, getClan, getProfile, leaveClan, setName } from './social';
import { LANGS, applyDocument, getLang, initLang, isRtl, setLang, t, type Lang } from './i18n';
/** t() under a second name, for code where `t` is a task. */
const tr = t;
import { ECONOMY, IN_LEVEL, PRE_LEVEL, coinsForStars, offerPrice, type BoosterKind } from './economy';
import { Game, type GameUI, type TargetBooster } from './game';
import { getLevel } from './levels';
import { fillLives, formatCountdown, grantUnlimited, lives, loseLife, nextLifeIn, unlimitedLeft } from './lives';
import { Renderer, drawBox, drawBubble, drawCarpet, drawChest, drawGrass, drawIce, drawJar, drawTile } from './render';
import { load, starsAvailable, store, type SaveData } from './save';
import { settings } from './feel/settings';
import { applyPreset } from './feel/tuning';
import { Spring } from './feel/spring';
import { Timeline } from './feel/timeline';
import { FEEL } from './feel/feelConfig';
import { Overlay } from './feel/overlay';
import { frameStats, initDebug } from './debug';
import { PerfMonitor, perf } from './perf';
import { pacer, type FpsChoice } from './feel/pacing';
import { Rng } from './rng';
import { TutorUI } from './tutorUI';
import { mascot, type Mood } from './mascot';
import { IMPORT_ERRORS, exportProgress, importProgress } from './progressCode';
import { platform } from './platform';
import { DAY, now as timeNow, shiftClock, trustedNow } from './time';
import { claimDaily, dailyReady, dailyUnlocked, nextTask, refillCost, rewardAreas, streakGifts, streakLose, streakUnlocked, streakWin, touchPlayDay } from './meta';
import { META, type Reward } from './economy';
import { COMBO_FROM_LEVEL, COMBO_SCRIPT, OBSTACLES, boosterLessons, newObstacles, findCombo, scriptsFor, tutorialSeed, type Script } from './tutorial';

const $ = (id: string) => document.getElementById(id)!;

const save = load();
// A returning player keeps Arabic; a new one starts in the device's language (changeable in settings).
initLang(save.stats.firstPlayMs !== null || save.level > 1);
const sfx = new Sfx();
sfx.muted = save.muted;
const canvas = $('board') as HTMLCanvasElement;
const renderer = new Renderer(canvas);
const overlay = new Overlay($('fx-overlay') as HTMLCanvasElement);
/** Goal items still flying to the HUD, per goal (the HUD counts them as not yet done). */
let goalsInFlight: number[] = [];
/** The score number as currently shown (rolls toward the real one). */
let rolledScore = 0;
let lastMoves = -1;
settings.load();
applyPreset(settings.preset, false);
// Interface feel values live in feelConfig too; CSS reads them as custom properties.
for (const [k, v] of Object.entries({ '--press-scale': FEEL.ui.pressScale, '--popup-in': `${FEEL.ui.popupIn}s`, '--popup-out': `${FEEL.ui.popupOut}s` })) {
  document.documentElement.style.setProperty(k, String(v));
}
renderer.sfx = sfx;
let game: Game | null = null;

/** Tutorials: a script counts as seen once completed or skipped. */
const tutor = new TutorUI(renderer, sfx, (id) => {
  if (save.tutorials.includes(id)) return;
  save.tutorials.push(id);
  store(save);
});

/** Reduced motion (OS or the in-game toggle) also switches off CSS motion. */
const syncMotionClass = () => document.documentElement.classList.toggle('reduce-motion', settings.reducedMotion);
syncMotionClass();
settings.onChange(syncMotionClass);

// One clock for everything timed (lives, daily rewards); the debug menu can shift it.
const now = () => timeNow();

const BOOSTER_INFO: Record<BoosterKind, { icon: string; name: string; hint: string }> = {
  rocket: { icon: '🚀', name: 'صاروخ', hint: 'اختره قبل المستوى فيظهر صاروخ على اللوحة من البداية' },
  bomb: { icon: '💣', name: 'قنبلة', hint: 'اختره قبل المستوى فتظهر قنبلة على اللوحة من البداية' },
  light: { icon: '🌈', name: 'كرة الضوء', hint: 'اختره قبل المستوى فتظهر كرة ضوء تنظّف لوناً كاملاً' },
  hammer: { icon: '🔨', name: 'المطرقة', hint: 'اضغط على أي مربع لتحطيمه (أو تكسير طبقة من عائق)' },
  arrow: { icon: '↔️', name: 'السهم', hint: 'اضغط على صف لتنظيفه بالكامل' },
  cannon: { icon: '↕️', name: 'المدفع', hint: 'اضغط على عمود لتنظيفه بالكامل' },
  shuffle: { icon: '🔀', name: 'الخلط', hint: 'يعيد ترتيب القطع على اللوحة' },
};

/** While aiming an in-level booster, the caption above the board says what to tap. */
const AIM_CAPTION: Record<string, string> = {
  hammer: '🔨 اختر قطعة لتحطيمها',
  arrow: '↔️ اختر صفاً ليمسحه السهم',
  cannon: '↕️ اختر عموداً ليمسحه المدفع',
};

const unlocked = (b: BoosterKind) => save.level >= ECONOMY.boosters[b].unlockLevel;

// ------------------------------------------------------------------ screens

type Screen = 'home' | 'friends' | 'clans' | 'play';

function show(screen: Screen): void {
  for (const s of ['home', 'friends', 'clans', 'play'] as const) {
    const el = $(s);
    const was = !el.classList.contains('hidden');
    el.classList.toggle('hidden', s !== screen);
    // Replay the entrance animation on every switch.
    if (s === screen && !was) {
      el.classList.remove('enter');
      void el.offsetWidth;
      el.classList.add('enter');
    }
  }
  sfx.music(screen === 'play' ? 'play' : screen === 'home' ? 'home' : 'map');
  $('topbar').classList.toggle('hidden', screen === 'play');
  $('nav').classList.toggle('hidden', screen === 'play');
  $('nav-home').classList.toggle('current', screen === 'home');
  $('friends-btn').classList.toggle('current', screen === 'friends');
  $('clans-btn').classList.toggle('current', screen === 'clans');
  if (screen !== 'play') {
    if (game) game.disposed = true;
    game = null;
    tutor.stop();
    clearAlmost();
  }
  if (screen === 'home') renderHome();
  if (screen === 'friends') renderFriends();
  if (screen === 'clans') renderClans();
  if (screen !== 'play') {
    renderHub();
    touchPlayDay(save, now());
    store(save);
    setTimeout(autoDaily, 600);
    setTimeout(pumpPopups, 400);
  }
}

// ------------------------------------------------------------------ hub & daily rewards

/** The day (local) the daily popup last opened by itself, so it opens at most once a day. */
let dailyAutoDay = '';

/** Once a day, on home or the map, the daily reward opens by itself (through the popup queue). */
function autoDaily(): void {
  if (game || !dailyReady(save, now())) return;
  const today = new Date(now()).toDateString();
  if (dailyAutoDay === today) return;
  dailyAutoDay = today;
  queuePopup(() => {
    if (!game && dailyReady(save, now())) openDaily();
  });
}

/** The hub on home and the map: the daily reward (badge when waiting). Castle and streak join later steps. */
function renderHub(): void {
  $('nav-daily').classList.toggle('has-badge', dailyReady(save, now()));
  for (const id of ['home-hub']) {
    const hub = $(id);
    hub.innerHTML = '';
    if (dailyUnlocked(save)) {
      const b = document.createElement('button');
      b.className = 'hub-btn';
      b.setAttribute('aria-label', t('الهدايا اليومية'));
      b.innerHTML = `<span>🎁</span><small>${t('الهدية')}</small>${dailyReady(save, now()) ? '<i class="badge"></i>' : ''}`;
      b.onclick = () => (sfx.click(), openDaily());
      hub.append(b);
    }
    if (taskAffordable()) {
      const c = document.createElement('button');
      c.className = 'hub-btn';
      c.setAttribute('aria-label', t('مهمة القلعة جاهزة'));
      c.innerHTML = `<span>🏰</span><small>${t('ترميم')}</small><i class="badge"></i>`;
      c.onclick = () => {
        sfx.click();
        if ($('home').classList.contains('hidden')) show('home');
        openTasks();
      };
      hub.append(c);
    }
    if (streakUnlocked(save)) {
      const s = document.createElement('button');
      s.className = 'hub-btn streak-btn';
      s.innerHTML = streakMeter();
      s.onclick = () => (sfx.click(), openStreakInfo());
      hub.append(s);
    }
  }
}

// ------------------------------------------------------------------ friends & clans

/** Text from the player (names) goes into HTML escaped. */
const esc = (x: string) => x.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
const me = () => getProfile(t('لاعب'));

/** Copies text inside the tap (clipboard), falling back to the share sheet; says what happened. */
function shareText(text: string): void {
  const done = () => toast(t('تم النسخ ✓'), 2);
  navigator.clipboard?.writeText(text).then(done, () => {
    if (navigator.share) navigator.share({ text }).catch(() => {});
    else toast(text, 6);
  });
}

function editName(after: () => void): void {
  const panel = openModal(
    `<h2>${t('اسمك')}</h2><input id="name-input" class="text-input" maxlength="${NAME_MAX}" value="${esc(me().name)}" autocomplete="off">`,
    [
      {
        label: t('حفظ'),
        cls: 'green',
        onClick: () => {
          setName((panel.querySelector('#name-input') as HTMLInputElement).value);
          closeModal();
          after();
        },
      },
      { label: t('إلغاء'), cls: 'gray', onClick: closeModal },
    ],
  );
  (panel.querySelector('#name-input') as HTMLInputElement).focus();
}

function playerCard(): string {
  const p = me();
  return (
    `<div class="social-card me-card"><div class="me-face">${mascot('happy')}</div>` +
    `<div class="me-info"><b class="me-name"><bdi>${esc(p.name)}</bdi></b><button class="link-btn" data-act="name">✏️ ${t('غيّر الاسم')}</button>` +
    `<span class="me-stats">${t('المستوى {n}', { n: save.level })} · ⭐ ${Object.values(save.levelStars).reduce((a, b) => a + b, 0)}</span></div>` +
    `<button class="code-chip" data-act="copy-code" aria-label="${t('رمزك')}"><small>${t('رمزك')}</small><b dir="ltr">${p.code}</b></button></div>`
  );
}

function renderFriends(): void {
  const body = $('friends-body');
  body.innerHTML =
    `<h2 class="social-title">${t('الأصدقاء')}</h2>` +
    playerCard() +
    `<button class="btn green wide" data-act="invite">📨 ${t('ادعُ صديق')}</button>` +
    `<div class="social-card empty"><div class="empty-art">👥</div><b>${t('لسا ما عندك أصدقاء')}</b>` +
    `<p>${t('ادعُ أصحابك بالرمز تبعك. قريباً رح تقدر تضيفهم، تشوف تقدّمهم، وتبعتلهم أرواح.')}</p></div>` +
    `<div class="social-card add-row"><input class="text-input" dir="ltr" maxlength="6" placeholder="${t('رمز صديقك')}" aria-label="${t('رمز صديقك')}" disabled>` +
    `<button class="btn small gray" disabled>${t('قريباً')}</button></div>`;
  wireSocial(body, renderFriends);
}

function renderClans(): void {
  const body = $('clans-body');
  const clan = getClan();
  if (!clan) {
    body.innerHTML =
      `<h2 class="social-title">${t('الفرق')}</h2>` +
      `<div class="social-card empty"><div class="empty-art">🛡️</div><b>${t('العب مع فريق')}</b>` +
      `<p>${t('ساعدوا بعض بالأرواح وتنافسوا سوا على البطولات.')}</p></div>` +
      `<button class="btn green wide" data-act="found">➕ ${t('أنشئ فريق')}</button>` +
      `<button class="btn purple wide" data-act="search">🔍 ${t('ابحث عن فريق')}</button>`;
  } else {
    const p = me();
    body.innerHTML =
      `<div class="social-card clan-card" style="--clan: ${clan.color}"><div class="clan-badge">${clan.emblem}</div>` +
      `<div class="clan-info"><b><bdi>${esc(clan.name)}</bdi></b><span>${t('الأعضاء {n}/{max}', { n: 1, max: CLAN_MAX })}</span></div></div>` +
      `<h3 class="social-sub">${t('الأعضاء')}</h3>` +
      `<div class="social-card member"><div class="me-face small">${mascot('happy')}</div><b><bdi>${esc(p.name)}</bdi></b>` +
      `<span class="role">👑 ${t('القائد')}</span><span class="me-stats">${t('المستوى {n}', { n: save.level })}</span></div>` +
      `<button class="btn green wide" data-act="invite">📨 ${t('ادعُ لاعبين للفريق')}</button>` +
      `<div class="social-card empty small"><b>💬 ${t('دردشة الفريق')}</b><p>${t('قريباً: دردشة، طلب أرواح، وبطولات الفرق.')}</p></div>` +
      `<button class="btn gray wide" data-act="leave">${t('غادر الفريق')}</button>`;
  }
  wireSocial(body, renderClans);
}

function foundClanDialog(): void {
  let emblem = CLAN_EMBLEMS[0];
  let color = CLAN_COLORS[0];
  const panel = openModal(
    `<h2>${t('أنشئ فريق')}</h2><input id="clan-name" class="text-input" maxlength="${NAME_MAX}" placeholder="${t('اسم الفريق')}" autocomplete="off">` +
      `<p class="sub small">${t('الشعار')}</p><div class="pick-row" data-pick="emblem">${CLAN_EMBLEMS.map((e, i) => `<button class="pick${i ? '' : ' on'}" data-v="${e}">${e}</button>`).join('')}</div>` +
      `<p class="sub small">${t('اللون')}</p><div class="pick-row" data-pick="color">${CLAN_COLORS.map((c, i) => `<button class="pick swatch${i ? '' : ' on'}" data-v="${c}" style="--sw: ${c}" aria-label="${c}"></button>`).join('')}</div>`,
    [
      {
        label: t('إنشاء'),
        cls: 'green',
        onClick: () => {
          const input = panel.querySelector('#clan-name') as HTMLInputElement;
          if (!foundClan(input.value, emblem, color, now())) {
            input.focus();
            input.classList.remove('shake');
            void input.offsetWidth;
            input.classList.add('shake');
            return;
          }
          sfx.unlock();
          closeModal();
          renderClans();
        },
      },
      { label: t('إلغاء'), cls: 'gray', onClick: closeModal },
    ],
  );
  panel.querySelectorAll<HTMLElement>('[data-pick]').forEach((row) => {
    row.querySelectorAll<HTMLButtonElement>('.pick').forEach((b) => {
      b.onclick = () => {
        sfx.click();
        row.querySelectorAll('.pick').forEach((x) => x.classList.toggle('on', x === b));
        if (row.dataset.pick === 'emblem') emblem = b.dataset.v!;
        else color = b.dataset.v!;
      };
    });
  });
}

function wireSocial(body: HTMLElement, again: () => void): void {
  body.querySelectorAll<HTMLButtonElement>('[data-act]').forEach((b) => {
    b.onclick = () => {
      sfx.click();
      switch (b.dataset.act) {
        case 'name':
          return editName(again);
        case 'copy-code':
          return shareText(me().code);
        case 'invite':
          return shareText(t('العب معي Crown Cascade! رمزي: {code}', { code: me().code }));
        case 'found':
          return foundClanDialog();
        case 'search':
          return toast(t('البحث عن الفرق بحتاج اتصال أونلاين، وجاي قريباً'), 3);
        case 'leave':
          return openModal(`<h2>${t('تغادر الفريق؟')}</h2>`, [
            { label: t('غادر الفريق'), cls: 'red', onClick: () => (leaveClan(), closeModal(), again()) },
            { label: t('إلغاء'), cls: 'gray', onClick: closeModal },
          ]);
      }
    };
  });
}

function openStreakInfo(): void {
  const rows = META.streakGifts
    .slice(1)
    .map((g, i) => `<li class="${save.streak === i + 1 ? 'current' : ''}"><span class="flames">${'🔥'.repeat(i + 1)}</span><b>${g.map((b) => BOOSTER_ICON[b]).join('')}</b><small>${t('{n} فوز', { n: i + 1 })}</small></li>`)
    .join('');
  openModal(
    `<h2>${t('سلسلة الفوز')}</h2><p class="sub">${streakMeter()}</p><p class="sub small">${t('كل فوز ورا بعض بيعطيك معززات مجانية ببداية المستوى الجاي. الخسارة أو الطلوع من المستوى بيرجّعها للصفر.')}</p><ul class="streak-steps">${rows}</ul>`,
    [{ label: t('تمام'), cls: 'gray', onClick: closeModal }],
  );
}

/** A reward as short labels (coins, boosters, unlimited lives). */
function rewardLabels(r: Reward): string[] {
  const out: string[] = [];
  if (r.coins) out.push(`🪙 ${r.coins}`);
  for (const [k, n] of Object.entries(r.boosters ?? {})) out.push(`${BOOSTER_ICON[k as BoosterKind]} ${n}`);
  if (r.unlimitedMinutes) out.push(`❤️∞ ${r.unlimitedMinutes >= 60 ? t('{n} س', { n: r.unlimitedMinutes / 60 }) : t('{n} د', { n: r.unlimitedMinutes })}`);
  return out;
}

const BOOSTER_ICON: Record<BoosterKind, string> = { rocket: '🚀', bomb: '💣', light: '🌈', hammer: '🔨', arrow: '↔️', cannon: '↕️', shuffle: '🔀' };

/**
 * The 7-day calendar. A gift keeps its contents hidden until it is tapped.
 * Claiming saves first (the reward is in the save before any animation), then
 * the day opens and the items fly to their counters.
 */
function openDaily(): void {
  const ready = dailyReady(save, now());
  const next = save.daily.next;
  const tiles = META.daily
    .map((_, k) => {
      const state = k < next ? 'claimed' : k === next && ready ? 'today' : 'future';
      return `<button type="button" class="day ${state}${k === 6 ? ' chest' : ''}" data-day="${k}"><small>${t('اليوم {n}', { n: k + 1 })}</small><b>${k === 6 ? '👑' : k < next ? '✓' : '🎁'}</b></button>`;
    })
    .join('');
  const panel = openModal(
    `<h2>${t('هدايا يومية')}</h2><p class="sub small daily-note">${ready ? t('هدية اليوم جاهزة!') : t(DAILY_DONE)}</p><div class="daily-grid">${tiles}<div class="day-peek hidden" role="status"></div></div>`,
    ready
      ? [
          { label: t('استلم الهدية'), cls: 'green big', onClick: () => claimToday(panel) },
          { label: t('لاحقاً'), cls: 'gray', onClick: closeModal },
        ]
      : [{ label: t('تمام'), cls: 'gray', onClick: closeModal }],
  );
  wireDayPeek(panel);
}

const DAILY_DONE = 'ارجع بكرة لهدية جديدة';

/** Tapping a gift shows what is inside in a bubble; tapping it again, or the gaps, hides it. */
function wireDayPeek(panel: HTMLElement): void {
  const grid = panel.querySelector<HTMLElement>('.daily-grid')!;
  const peek = grid.querySelector<HTMLElement>('.day-peek')!;
  grid.addEventListener('click', (e) => {
    const tile = (e.target as HTMLElement).closest<HTMLElement>('.day');
    if (!tile || tile.dataset.day === peek.dataset.day) return hideDayPeek(panel);
    sfx.click();
    peek.dataset.day = tile.dataset.day;
    peek.innerHTML = rewardLabels(META.daily[Number(tile.dataset.day)]).map((l) => `<span>${l}</span>`).join('');
    peek.classList.remove('hidden');
    // Under a top-row gift, over the others; side columns stay inside the grid.
    const middle = (tile.offsetLeft + tile.offsetWidth / 2) / grid.clientWidth;
    const centered = middle > 0.34 && middle < 0.66;
    peek.style.left = middle <= 0.34 ? '0' : centered ? '50%' : 'auto';
    peek.style.right = middle >= 0.66 ? '0' : 'auto';
    peek.style.transform = centered ? 'translateX(-50%)' : 'none';
    const top = tile.offsetTop < tile.offsetHeight / 2;
    peek.style.top = top ? `${tile.offsetTop + tile.offsetHeight + 6}px` : 'auto';
    peek.style.bottom = top ? 'auto' : `${grid.clientHeight - tile.offsetTop + 6}px`;
  });
}

function hideDayPeek(panel: HTMLElement): void {
  const peek = panel.querySelector<HTMLElement>('.day-peek')!;
  peek.classList.add('hidden');
  delete peek.dataset.day;
}

function claimToday(panel: HTMLElement): void {
  const claim = claimDaily(save, now());
  if (!claim) return;
  store(save); // saved before any animation: closing the app now neither loses nor repeats it
  renderHub();
  const tile = panel.querySelector<HTMLElement>(`.day[data-day="${claim.day}"]`)!;
  tile.classList.remove('today');
  tile.classList.add('claimed', 'opening');
  tile.querySelector('b')!.textContent = '✓';
  sfx.gift();
  settings.vibrate(FEEL.haptics.daily);
  panel.querySelector('.daily-note')!.textContent = t(DAILY_DONE);
  hideDayPeek(panel);
  setActions([{ label: t('تمام'), cls: 'green', onClick: closeModal }], closeModal);
  flyReward(tile, claim.reward);
}

/** Reward items fly from [from] to their counters; each counter rolls up as they land. */
function flyReward(from: HTMLElement, r: Reward): void {
  const c = (el: Element): [number, number] => {
    const b = el.getBoundingClientRect();
    return [b.left + b.width / 2, b.top + b.height / 2];
  };
  const start = c(from);
  let delay = 0;
  const land = () => {
    sfx.coin();
    renderTopbar();
  };
  if (r.coins) {
    const coin = renderer.sprites.particle('coin', '#ffcf3a');
    const n = Math.min(8, Math.max(3, Math.round(r.coins / 25)));
    for (let k = 0; k < n; k++) overlay.fly(coin, start, () => c($('coins')), 26, 20, delay + k * 0.06, land);
    delay += 0.25;
  }
  if (r.unlimitedMinutes) {
    overlay.fly(renderer.sprites.piece(0, 'none'), start, () => c($('lives')), 30, 22, delay, land);
    delay += 0.2;
  }
  const target = $('play-btn');
  for (const k of Object.keys(r.boosters ?? {}) as BoosterKind[]) {
    const img = k === 'hammer' || k === 'arrow' || k === 'cannon' ? renderer.sprites.tool(k) : renderer.sprites.piece(0, k === 'rocket' ? 'rocketH' : k === 'bomb' ? 'bomb' : k === 'light' ? 'light' : 'none');
    overlay.fly(img, start, () => c(target), 34, 22, delay, () => {
      sfx.coin();
      springBounce(target, 4);
    });
    delay += 0.15;
  }
  overlay.burst(start[0], start[1], ['#ffe27a', '#ffffff', '#ff9ad8'], 22, 220, 0.7, 200);
}

/** Lives shown last time (to notice them filling up while the game is open). */
let shownLives = -1;

function renderTopbar(): void {
  const n = lives(save, now());
  const next = nextLifeIn(save, now());
  const unlimited = unlimitedLeft(save, now());
  const pill = $('lives-pill');
  pill.classList.toggle('unlimited', unlimited > 0);
  if (unlimited > 0) {
    $('lives').textContent = '∞';
    $('lives').dataset.v = '';
    $('lives-timer').textContent = formatLong(unlimited);
  } else {
    setCounter($('lives'), n);
    $('lives-timer').textContent = next === null ? t('ممتلئة') : formatCountdown(next);
  }
  const visible = !$('topbar').classList.contains('hidden');
  // Lives filled up while the game was open: a small, satisfying moment on the counter.
  if (visible && shownLives >= 0 && shownLives < ECONOMY.maxLives && n >= ECONOMY.maxLives && !unlimited) livesFilled(pill);
  shownLives = n;
  // A life was just lost (quit or gave up): a calm dip of the heart, nothing punishing.
  if (visible && lifeLost) {
    lifeLost = false;
    bump(pill, 'life-lost');
  }
  setCounter($('coins'), save.coins);
  setCounter($('stars'), starsAvailable(save));
}

/**
 * Shows a number in a counter; changes roll from the old value to the new
 * one and the pill bumps, instead of the number just jumping.
 */
function setCounter(el: HTMLElement, value: number): void {
  const from = Number(el.dataset.v ?? NaN);
  el.dataset.v = String(value);
  if (!Number.isFinite(from) || from === value || settings.reducedMotion) {
    el.textContent = String(value);
    return;
  }
  if (settings.motion === 'A') bump(el.parentElement ?? el);
  else springBounce(el.parentElement ?? el, 3);
  const t0 = performance.now();
  const dur = FEEL.ui.counterRoll * 1000;
  const step = () => {
    if (el.dataset.v !== String(value)) return; // a newer change took over
    const p = Math.min(1, (performance.now() - t0) / dur);
    el.textContent = String(Math.round(from + (value - from) * (1 - Math.pow(1 - p, 3))));
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** The area shown on the home screen; finished areas can be revisited. */
let viewArea = -1;

function renderHome(fresh?: string): void {
  renderTopbar();
  const done = new Set(save.tasks);
  const cur = currentArea(done);
  if (viewArea < 0 || viewArea > cur || fresh) viewArea = cur;
  const area = AREAS[viewArea];
  $('home').dataset.area = area.id; // each area has its own sky/ground colors behind the room
  $('castle').innerHTML = areaSvg(area, done, fresh);
  $('area-name').textContent = `${area.icon} ${t(area.name)}${areaDone(area, done) ? ' ✓' : ''}`;
  ($('area-prev') as HTMLButtonElement).disabled = viewArea === 0;
  ($('area-next') as HTMLButtonElement).disabled = viewArea >= cur;
  $('play-btn').textContent = t('المستوى {n}', { n: save.level });
  // Only once something is built (an empty room has nothing to touch).
  $('castle-tip').classList.toggle('hidden', castleTouched() || !area.tasks.some((x) => done.has(x.id)));
  const tasks = AREAS[cur].tasks;
  $('tasks-progress').textContent = `${tasks.filter((t) => done.has(t.id)).length}/${tasks.length}`;
  const shown = area.tasks;
  const doneHere = shown.filter((t) => done.has(t.id)).length;
  ($('area-bar') as HTMLElement).style.width = `${(100 * doneHere) / shown.length}%`;
  $('area-count').textContent = `${doneHere}/${shown.length}`;
  $('tasks-btn').classList.toggle('has-badge', taskAffordable());
}

/** The player has the stars for the cheapest open task. */
function taskAffordable(): boolean {
  const t = nextTask(save);
  return !!t && starsAvailable(save) >= t.cost;
}

/** Set once the player has touched the castle; until then a small tip under it says it can be touched. */
const CASTLE_TIP_KEY = 'crown-cascade-castle-touched';
const castleTouched = () => {
  try {
    return localStorage.getItem(CASTLE_TIP_KEY) === '1';
  } catch {
    return true;
  }
};

const roomTilt = attachTilt($('castle'), {
  visible: () => !$('home').classList.contains('hidden'),
  still: () => settings.reducedMotion,
});

/**
 * The room answers a tap: a built part hops and squashes with a sparkle, the room leans toward
 * the finger; an unbuilt (ghost) part opens the task list so it can be built.
 */
{
  const el = $('castle');
  let down: [number, number] | null = null;
  el.addEventListener('pointerdown', (e) => (down = [e.clientX, e.clientY]));
  el.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 10) return;
    down = null;
    const box = el.getBoundingClientRect();
    roomTilt.nudge(((e.clientX - box.left) / box.width) * 2 - 1, ((e.clientY - box.top) / box.height) * 2 - 1);
    // The topmost part under the finger (parts are drawn back to front).
    const part = (e.target as Element).closest?.('.part');
    if (!part) return;
    // The first touch teaches it: the tip under the castle goes for good.
    try {
      localStorage.setItem(CASTLE_TIP_KEY, '1');
    } catch {
      /* private mode */
    }
    $('castle-tip').classList.add('hidden');
    if (part.classList.contains('ghost')) {
      sfx.click();
      openTasks();
      return;
    }
    sfx.coin();
    settings.vibrate(12);
    part.classList.remove('poke');
    void (part as HTMLElement).getBoundingClientRect();
    part.classList.add('poke');
    if (!settings.reducedMotion) overlay.burst(e.clientX, e.clientY, ['#ffe27a', '#ffffff', '#9ee0ff'], 10, 140, 0.5, 220);
  });
}

function browseArea(step: number): void {
  const next = viewArea + step;
  if (next < 0 || next > currentArea(new Set(save.tasks))) return;
  sfx.click();
  viewArea = next;
  renderHome();
}

// ------------------------------------------------------------------ modal

interface ModalButton {
  label: string;
  cls?: string;
  disabled?: boolean;
  onClick: () => void;
}

let onModalClose: (() => void) | null = null;

/** What the Android back button does in the open popup (null: nothing). */
let modalBack: (() => void) | null = null;
/** Whether a tap on the dimmed area outside the panel closes the popup (as back does). */
let modalOutside = false;

// Tap outside the popup → close it (only where back would close it too).
$('modal').addEventListener('click', (e) => {
  const modal = e.currentTarget as HTMLElement;
  if (e.target !== modal || modal.classList.contains('closing') || !modalOutside) return;
  modalBack?.();
});

/**
 * Opens a popup. [back] picks the button the Android back button presses:
 * by default the first gray (cancel) button, or the only button; null makes
 * back do nothing (choices that must be made on purpose, like the +moves offer).
 */
function openModal(html: string, buttons: ModalButton[], opts: { back?: number | null; outside?: boolean } = {}): HTMLElement {
  const panel = $('panel');
  const gray = buttons.findIndex((b) => (b.cls ?? '').includes('gray'));
  const backIndex = opts.back !== undefined ? opts.back : gray >= 0 ? gray : buttons.length === 1 ? 0 : null;
  const backButton = backIndex === null ? null : buttons[backIndex];
  modalBack = backButton && !backButton.disabled ? () => (sfx.click(), backButton.onClick()) : null;
  // A tap outside the panel does the same as back, for popups whose back is a plain
  // cancel/close (a gray button), or when asked; never for the win screen or the offer.
  modalOutside = opts.outside ?? gray >= 0;
  if (closing !== null) {
    clearTimeout(closing);
    closing = null;
  }
  $('modal').classList.remove('closing', 'offer');
  if ($('modal').classList.contains('hidden')) sfx.popup(true);
  panel.className = 'panel';
  panel.innerHTML = html;
  panel.append(actionRow(buttons));
  // Restart the pop-in animation for every modal.
  panel.style.animation = 'none';
  void panel.offsetWidth;
  panel.style.animation = '';
  $('modal').classList.remove('hidden');
  if (settings.motion === 'B' && !settings.reducedMotion) {
    panel.style.animation = 'none';
    springFrom(panel, 0.82, 1.5);
  }
  return panel;
}

let closing: number | null = null;

/** A popup's row of action buttons. */
function actionRow(buttons: ModalButton[]): HTMLElement {
  const row = document.createElement('div');
  row.className = 'modal-actions';
  for (const b of buttons) {
    const el = document.createElement('button');
    el.className = `btn ${b.cls ?? 'gold'}`;
    el.textContent = b.label;
    el.disabled = !!b.disabled;
    el.onclick = () => {
      sfx.click();
      b.onClick();
    };
    row.append(el);
  }
  return row;
}

/** Swaps the open popup's buttons (and what back / a tap outside do) without reopening it. */
function setActions(buttons: ModalButton[], close: () => void): void {
  $('panel').querySelector('.modal-actions')?.replaceWith(actionRow(buttons));
  modalBack = () => (sfx.click(), close());
  modalOutside = true;
}

// ------------------------------------------------------------------ popup queue

/**
 * Popups that arrive while another is open, a level is played, a tutorial
 * runs or the map is celebrating wait here and open one at a time, in order.
 */
const popupQueue: (() => void)[] = [];
/** The map's win celebration runs until this time (performance.now ms). */
let celebratingUntil = 0;

function queuePopup(open: () => void): void {
  popupQueue.push(open);
  pumpPopups();
}

function pumpPopups(): void {
  if (!popupQueue.length) return;
  const wait = celebratingUntil - performance.now();
  if (wait > 0) {
    setTimeout(pumpPopups, wait + 50);
    return;
  }
  if (!$('modal').classList.contains('hidden') || closing !== null || game || tutor.active) return;
  popupQueue.shift()!();
}

/** Closes the dialog with a quick scale-out, then runs any queued follow-up. */
function closeModal(): void {
  const modal = $('modal');
  const next = onModalClose;
  onModalClose = null;
  const finish = () => {
    closing = null;
    modal.classList.remove('closing');
    modal.classList.add('hidden');
    next?.();
    setTimeout(pumpPopups, 250);
  };
  if (modal.classList.contains('hidden')) return void next?.();
  sfx.popup(false);
  if (settings.reducedMotion) return finish();
  modal.classList.add('closing');
  closing = window.setTimeout(finish, FEEL.ui.popupOut * 1000);
}

// ------------------------------------------------------------------ goals

type GoalKind = GoalSpec['type'];

function goalIcon(kind: GoalKind, color: number, size: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  c.width = c.height = Math.round(size * dpr);
  c.style.width = c.style.height = `${size}px`;
  const ctx = c.getContext('2d')!;
  ctx.scale(dpr, dpr);
  if (kind === 'color') drawTile(ctx, color, 'none', size / 2, size / 2, size * 1.05, 0, false, settings.colorblind);
  else if (kind === 'box') drawBox(ctx, 0, 0, size, 1);
  else if (kind === 'grass') drawGrass(ctx, 0, 0, size);
  else if (kind === 'carpet') drawCarpet(ctx, 0, 0, size);
  else if (kind === 'bubble') drawBubble(ctx, 0, 0, size); else if (kind === 'jar') drawJar(ctx, 0, 0, size, -1);
  else drawTile(ctx, 0, 'none', size / 2, size / 2, size * 1.05, 0, true);
  return c;
}

/** An obstacle as a small picture (level-start note, help list), drawn with the board's own art. */
function obstacleIcon(ch: string, size: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  c.width = c.height = Math.round(size * dpr);
  c.style.width = c.style.height = `${size}px`;
  const ctx = c.getContext('2d')!;
  ctx.scale(dpr, dpr);
  const tile = (color: number) => drawTile(ctx, color, 'none', size / 2, size / 2, size * 0.95, 0, false, settings.colorblind);
  switch (ch) {
    case 'b':
    case 'B':
      drawBox(ctx, 0, 0, size, ch === 'B' ? 2 : 1);
      break;
    case 'g':
      drawGrass(ctx, 0, 0, size);
      tile(2);
      break;
    case 'i':
    case 'I':
      tile(1);
      drawIce(ctx, 0, 0, size, ch === 'I' ? 2 : 1);
      break;
    case 'c':
      drawCarpet(ctx, 0, 0, size);
      tile(3);
      break;
    case 't':
      drawChest(ctx, 0, 0, size, 3);
      break;
    case 'o':
      tile(4);
      drawBubble(ctx, 0, 0, size);
      break;
    case '0':
      drawJar(ctx, 0, 0, size, 0);
      break;
    default:
      drawTile(ctx, 0, 'none', size / 2, size / 2, size * 1.05, 0, true);
  }
  return c;
}

/** Every obstacle and its rule, with its picture: the help page behind Settings. */
function openObstacleHelp(): void {
  const panel = openModal(
    `<h2>${t('العوائق')}</h2><ul class="help-list">${OBSTACLES.map((o, i) => `<li data-i="${i}"><span class="help-ico"></span><span>${t(o.caption)}</span></li>`).join('')}</ul>`,
    [{ label: t('رجوع'), cls: 'gray', onClick: openSettings }],
    { outside: true },
  );
  panel.querySelectorAll<HTMLElement>('.help-list li').forEach((li) => li.querySelector('.help-ico')!.append(obstacleIcon(OBSTACLES[Number(li.dataset.i)].ch, 44)));
}

function goalItem(kind: GoalKind, color: number, count: number, size: number): { item: HTMLElement; count: HTMLElement } {
  const item = document.createElement('div');
  item.className = 'goal';
  const label = document.createElement('b');
  label.textContent = String(count);
  item.append(goalIcon(kind, color, size), label);
  return { item, count: label };
}

// ------------------------------------------------------------------ settings

const FPS_LABEL = (f: FpsChoice) =>
  f === 'auto' ? `${t('تلقائي')} (${pacer.target('auto')})` : f === 60 ? '60' : t('30 (توفير البطارية)');

const QUALITY_LABEL: Record<string, string> = { auto: 'تلقائي', high: 'عالية', medium: 'متوسطة', low: 'منخفضة' };

/** Presentation settings (kept apart from the game save). */
function openSettings(): void {
  // Grouped like a game menu: each row an icon, a name, and its control (a switch, a choice or a slider).
  const head = (label: string) => `<li class="set-head">${t(label)}</li>`;
  const toggle = (icon: string, label: string, on: boolean, id: string) =>
    `<li class="set-row"><span class="set-ico">${icon}</span><span class="set-name">${t(label)}</span>` +
    `<button class="switch${on ? ' on' : ''}" role="switch" aria-checked="${on}" aria-label="${t(label)}" data-set="${id}"><i></i></button></li>`;
  const choice = (icon: string, label: string, value: string, id: string) =>
    `<li class="set-row"><span class="set-ico">${icon}</span><span class="set-name">${t(label)}</span>` +
    `<button class="set-choice" data-set="${id}"><bdi>${t(value)}</bdi><b class="flip">‹</b></button></li>`;
  const volume = (icon: string, label: string, key: 'music' | 'sfx') =>
    `<li class="set-row volume"><span class="set-ico">${icon}</span><span class="set-name">${t(label)}</span>` +
    `<input type="range" min="0" max="1" step="0.05" value="${settings[key]}" data-vol="${key}" aria-label="${t(label)}"></li>`;
  const panel = openModal(
    `<h2>${t('الإعدادات')}</h2><ul class="settings">` +
      head('الصوت') +
      toggle('🔊', 'الصوت', !save.muted, 'sound') +
      volume('🎵', 'الموسيقى', 'music') +
      volume('🔔', 'المؤثرات الصوتية', 'sfx') +
      toggle('📳', 'الاهتزاز', settings.vibration, 'vibration') +
      head('اللعب') +
      choice('🌐', 'اللغة', LANGS.find((l) => l.id === getLang())!.name, 'lang') +
      toggle('🎨', 'رموز الألوان (لعمى الألوان)', settings.colorblind, 'colorblind') +
      toggle('🐢', 'تقليل الحركة', settings.reduceMotion, 'motion') +
      choice('🎓', 'الدروس التعليمية', save.tutorials.length ? 'أعِد عرضها' : 'جاهزة', 'tutorials') +
      choice('🧩', 'شرح العوائق', 'عرض', 'help') +
      head('الأداء') +
      choice('✨', 'جودة المؤثرات', t(QUALITY_LABEL[settings.quality]) + (settings.quality === 'auto' ? ` (${t(QUALITY_LABEL[settings.tier])})` : ''), 'quality') +
      choice('⏱️', 'معدّل الإطارات', FPS_LABEL(settings.fps), 'fps') +
      head('التقدّم') +
      choice('📤', 'نقل التقدّم', 'نسخ الرمز', 'export') +
      choice('📥', 'استعادة التقدّم', 'لصق رمز', 'import') +
      choice('📜', 'حقوق الخط', 'عرض', 'credits') +
      '</ul>',
    [{ label: t('تم'), cls: 'green', onClick: closeModal }],
    { outside: true },
  );
  panel.querySelectorAll<HTMLInputElement>('[data-vol]').forEach((input) => {
    const key = input.dataset.vol as 'music' | 'sfx';
    input.oninput = () => {
      settings[key] = Number(input.value);
      settings.save();
    };
    // A sample on release so the sound level can be judged.
    input.onchange = () => (key === 'sfx' ? sfx.coin() : undefined);
  });
  panel.querySelectorAll<HTMLButtonElement>('[data-set]').forEach((btn) => {
    btn.onclick = () => {
      sfx.click();
      const order = ['auto', 'high', 'medium', 'low'] as const;
      switch (btn.dataset.set) {
        case 'quality':
          settings.quality = order[(order.indexOf(settings.quality) + 1) % order.length];
          break;
        case 'motion':
          settings.reduceMotion = !settings.reduceMotion;
          break;
        case 'vibration':
          settings.vibration = !settings.vibration;
          if (settings.vibration) settings.vibrate(30);
          break;
        case 'colorblind':
          settings.colorblind = !settings.colorblind;
          break;
        case 'fps': {
          const order: FpsChoice[] = ['auto', 60, 30];
          settings.fps = order[(order.indexOf(settings.fps) + 1) % order.length];
          settings.framePeriod = 1 / pacer.target(settings.fps);
          break;
        }
        case 'lang':
          return openLanguages();
        case 'help':
          return openObstacleHelp();
        case 'export':
          return openExport();
        case 'credits':
          return openCredits();
        case 'import':
          return openImport();
        case 'tutorials':
          // Every lesson shows again the next time its level or obstacle comes up.
          save.tutorials = [];
          store(save);
          break;
        case 'sound':
          save.muted = sfx.muted = !save.muted;
          store(save);
          renderTopbar();
          break;
      }
      settings.save();
      renderer.resize();
      openSettings();
    };
  });
}

// ------------------------------------------------------------------ credits

/** Credits and licenses: the fonts (SIL OFL 1.1) and where the art comes from. */
function openCredits(): void {
  const panel = openModal(
    `<h2>${t('الحقوق')}</h2><p class="sub small">${t('الأصوات والموسيقى مصنوعة بالكود، والرسومات أصلية خاصة باللعبة.')}</p>` +
      `<p class="sub small">${t('خط {font}، حقوق © {owner}، مرخّص بـ SIL Open Font License 1.1.', { font: '<b>Lalezar</b>', owner: '2015 The Lalezar Project Authors' })}</p>` +
      `<p class="sub small">${t('خط {font}، حقوق © {owner}، مرخّص بـ SIL Open Font License 1.1.', { font: '<b>Lilita One</b>', owner: '2011 Juan Montoreano' })}</p>` +
      '<textarea class="code-box license" readonly rows="8" dir="ltr"></textarea>',
    [{ label: t('إغلاق'), cls: 'gray', onClick: closeModal }],
  );
  const box = panel.querySelector('textarea') as HTMLTextAreaElement;
  box.value = 'Loading…';
  fetch('./fonts/OFL.txt')
    .then((r) => r.text())
    .then((t) => (box.value = t))
    .catch(() => (box.value = 'SIL Open Font License 1.1 — https://openfontlicense.org'));
}

// ------------------------------------------------------------------ progress codes

/** Shows the progress code to copy (for moving progress between the browser, the installed app and the APK). */
/** The language list: switching re-labels the whole interface in place (no reload, no lost level). */
function openLanguages(): void {
  const panel = openModal(
    `<h2>${t('اللغة')}</h2><ul class="tasks settings">` +
      LANGS.map((l) => `<li><span><bdi>${l.name}</bdi></span><button class="btn small ${l.id === getLang() ? 'green' : 'purple'}" data-lang="${l.id}">${l.id === getLang() ? '✓' : '›'}</button></li>`).join('') +
      '</ul>',
    [{ label: t('رجوع'), cls: 'gray', onClick: openSettings }],
    { outside: true },
  );
  panel.querySelectorAll<HTMLButtonElement>('[data-lang]').forEach((btn) => {
    btn.onclick = () => {
      sfx.click();
      setLang(btn.dataset.lang as Lang);
      relabel();
      openSettings();
    };
  });
}

/** Re-draws every visible label in the current language. */
function relabel(): void {
  applyDocument();
  renderTopbar();
  renderHub();
  if (!$('home').classList.contains('hidden')) renderHome();
  if (!$('friends').classList.contains('hidden')) renderFriends();
  if (!$('clans').classList.contains('hidden')) renderClans();
  if (game) $('level-label').textContent = t('المستوى {n}', { n: game.def.id });
}

function openExport(): void {
  const code = exportProgress(save);
  const panel = openModal(
    `<h2>${t('نقل التقدّم')}</h2><p class="sub small">${t('انسخ هذا الرمز والصقه في "استعادة التقدّم" بالنسخة الثانية من اللعبة.')}</p>` +
      '<textarea class="code-box" readonly rows="4"></textarea><p class="sub small code-note"></p>',
    [
      {
        label: t('نسخ'),
        cls: 'green',
        onClick: () => {
          const box = panel.querySelector('textarea')!;
          box.select();
          const note = panel.querySelector('.code-note')!;
          void (navigator.clipboard?.writeText(code) ?? Promise.reject())
            .then(() => (note.textContent = t('تم النسخ ✓')))
            .catch(() => (note.textContent = document.execCommand?.('copy') ? t('تم النسخ ✓') : t('اضغط مطوّلاً على الرمز وانسخه')));
        },
      },
      { label: t('إغلاق'), cls: 'gray', onClick: closeModal },
    ],
  );
  (panel.querySelector('textarea') as HTMLTextAreaElement).value = code;
}

/** Pastes a progress code: validates it, shows what it holds, and asks before replacing anything. */
function openImport(): void {
  const panel = openModal(
    `<h2>${t('استعادة التقدّم')}</h2><p class="sub small">${t('الصق رمز التقدّم هنا.')}</p>` + '<textarea class="code-box" rows="4" dir="ltr"></textarea><p class="sub small code-note"></p>',
    [
      {
        label: t('تحقّق'),
        cls: 'green',
        onClick: () => {
          const code = (panel.querySelector('textarea') as HTMLTextAreaElement).value;
          const r = importProgress(code);
          const note = panel.querySelector('.code-note')!;
          if (!r.ok) {
            note.textContent = t(IMPORT_ERRORS[r.error]);
            note.classList.add('need');
            return;
          }
          confirmImport(r.data, r.summary);
        },
      },
      { label: t('إلغاء'), cls: 'gray', onClick: closeModal },
    ],
  );
}

function confirmImport(data: SaveData, s: { level: number; stars: number; coins: number }): void {
  openModal(
    `<h2>${t('استبدال التقدّم؟')}</h2><p class="sub">${t('الرمز فيه: المستوى {level} · ⭐ {stars} · 🪙 {coins}', { level: s.level, stars: s.stars, coins: s.coins })}</p>` +
      `<p class="sub small">${t('تقدّمك الحالي هنا (المستوى {level} · 🪙 {coins}) رح ينحذف.', { level: save.level, coins: save.coins })}</p>`,
    [
      {
        label: t('استبدال'),
        cls: 'red',
        onClick: () => {
          applyProgress(data);
          closeModal();
          show('home');
        },
      },
      { label: t('إلغاء'), cls: 'gray', onClick: closeModal },
    ],
  );
}

/** Replaces the whole save with imported progress (already validated). */
function applyProgress(data: SaveData): void {
  for (const k of Object.keys(save) as (keyof SaveData)[]) delete (save as Partial<SaveData>)[k];
  Object.assign(save, data);
  sfx.muted = save.muted;
  store(save);
  renderTopbar();
}

// Console / debug access: __cc.save.exportCode() and __cc.save.importCode(code) (not saved with the data).
Object.defineProperties(save, {
  exportCode: { value: () => exportProgress(save), enumerable: false },
  importCode: {
    value: (code: string) => {
      const r = importProgress(code);
      if (r.ok) applyProgress(r.data);
      return r.ok ? r.summary : r.error;
    },
    enumerable: false,
  },
});

// ------------------------------------------------------------------ lives

/** "1:05:30" (or "05:30" under an hour). */
function formatLong(ms: number): string {
  const s = Math.ceil(ms / 1000);
  const h = Math.floor(s / 3600);
  const rest = formatCountdown((s % 3600) * 1000);
  return h ? `${h}:${rest}` : rest;
}

function livesFilled(pill: HTMLElement): void {
  springBounce(pill, 8);
  const r = pill.getBoundingClientRect();
  overlay.burst(r.left + r.width * 0.8, r.top + r.height / 2, ['#ff6b7a', '#ffffff', '#ffd1d6'], 16, 180, 0.6, 120);
  sfx.gift();
  settings.vibrate(FEEL.haptics.unlock);
}

/**
 * Lives: the count, the next refill (live countdown), unlimited lives, and
 * "refill all" for coins (with how many coins are missing). With no lives
 * left, [then] (the level the player tapped) opens as soon as lives are back.
 */
function noLives(then?: () => void): void {
  const n = lives(save, now());
  const unlimited = unlimitedLeft(save, now());
  const { price, missing } = refillCost(save);
  const full = n >= ECONOMY.maxLives;
  const buttons: ModalButton[] = [];
  if (!full) {
    buttons.push({
      label: missing ? t('🪙 {price} (غير كافية)', { price }) : t('املأ الأرواح · 🪙 {price}', { price }),
      cls: 'green',
      disabled: missing > 0,
      onClick: () => {
        if (save.coins < price) return;
        save.coins -= price;
        fillLives(save);
        store(save);
        renderTopbar();
        livesFilled($('lives-pill'));
        if (then) onModalClose = then;
        closeModal();
      },
    });
  }
  buttons.push({ label: full ? t('تمام') : t('استنّى'), cls: 'gray', onClick: closeModal });
  const panel = openModal(
    `<div class="big-emoji">${unlimited ? '💖' : n ? '❤️' : '💔'}</div><h2>${unlimited ? t('أرواح بلا حدود!') : n ? t('الأرواح: {n}/{max}', { n, max: ECONOMY.maxLives }) : t('خلصت الأرواح')}</h2>` +
      '<p class="sub lives-next"></p>' +
      (!full && missing ? `<p class="sub small need">${t('معك 🪙 {coins}، ينقصك 🪙 {missing}', { coins: save.coins, missing })}</p>` : ''),
    buttons,
  );
  // The countdown ticks while the popup is open; when a life arrives the tapped level can start.
  const line = panel.querySelector('.lives-next')!;
  const tick = () => {
    if (!panel.isConnected || !line.isConnected || $('modal').classList.contains('hidden')) return void clearInterval(timer);
    const left = unlimitedLeft(save, now());
    const next = nextLifeIn(save, now());
    line.textContent = left ? t('باقي {time}، والأرواح ما بتنقص', { time: formatLong(left) }) : next === null ? t('الأرواح ممتلئة') : t('روح جديدة بعد {time}', { time: formatCountdown(next) });
    if (then && !n && lives(save, now()) > 0) {
      clearInterval(timer);
      renderTopbar();
      onModalClose = then;
      closeModal();
    }
  };
  const timer = window.setInterval(tick, 1000);
  tick();
}

// ------------------------------------------------------------------ level flow

function preLevel(id: number): void {
  if (lives(save, now()) <= 0) {
    noLives(() => preLevel(id));
    return;
  }
  const def = getLevel(id);
  const picked = new Set<BoosterKind>();
  // A level that brings a new obstacle says so before it starts (the board lesson follows).
  const fresh = newObstacles(def, save.tutorials);
  const panel = openModal(
    `<h2>${t('المستوى {n}', { n: def.id })}</h2><p class="sub">${t('اجمع الأهداف قبل نفاد الحركات')}</p><div class="goal-preview"></div>` +
      `<p class="sub">${t('{n} حركة', { n: def.moves })}</p>` +
      fresh.map((o, i) => `<div class="new-obstacle" data-i="${i}"><span class="ob-ico"></span><span><b>${t('جديد!')}</b> ${t(o.caption)}</span></div>`).join('') +
      (streakUnlocked(save) ? `<p class="sub small streak-row">${streakMeter()} ${save.streak ? `${t('هدية السلسلة:')} ${streakGifts(save).map((b) => BOOSTER_ICON[b]).join(' ')}` : t('اربح ورا بعض لتاخد معززات مجانية')}</p>` : '') +
      `<p class="sub small">${t('معززات قبل البدء')}</p><div class="pre-boosters"></div><p class="sub small pre-note"></p>`,
    [
      { label: t('العب!'), cls: 'green big', onClick: () => (closeModal(), startLevel(def, [...picked])) },
      { label: t('رجوع'), cls: 'gray', onClick: closeModal },
    ],
  );
  const preview = panel.querySelector('.goal-preview')!;
  for (const g of def.goals) preview.append(goalItem(g.type, g.type === 'color' ? g.color : -1, goalTotal(def, g), 48).item);
  panel.querySelectorAll<HTMLElement>('.new-obstacle').forEach((el) => el.querySelector('.ob-ico')!.append(obstacleIcon(fresh[Number(el.dataset.i)].ch, 44)));
  const slots = panel.querySelector('.pre-boosters')!;
  for (const b of PRE_LEVEL) {
    const btn = boosterButton(b);
    btn.onclick = () => {
      sfx.click();
      if (!unlocked(b)) return flashLocked(btn, b, panel.querySelector('.pre-note'));
      if (save.boosters[b] <= 0) return buyBooster(b, () => preLevel(id));
      if (picked.has(b)) picked.delete(b);
      else picked.add(b);
      btn.classList.toggle('active', picked.has(b));
    };
    slots.append(btn);
  }
}

function startLevel(def: LevelDef, boosters: BoosterKind[], seen: readonly string[] = save.tutorials): void {
  for (const b of boosters) save.boosters[b] = Math.max(0, save.boosters[b] - 1);
  save.activeLevel = def.id;
  store(save);
  show('play');
  $('level-label').textContent = t('المستوى {n}', { n: def.id });
  // Scenery behind the board changes every level: garden, lake, palace hall, night.
  $('play').dataset.theme = String(def.id % 4);
  goalsInFlight = [];
  rolledScore = 0;
  $('score').textContent = '0';
  lastMoves = -1;
  // Tutorials this level teaches: obstacle intros, its own lesson, then any
  // booster unlocking here (a pre-level one arrives as a free gift on the board).
  const lessons = boosterLessons(def.id, seen, boosters);
  const scripts: Script[] = [...scriptsFor(def, seen), ...lessons.scripts];
  const lessonLevel = scripts.some((s) => s.id.startsWith('level:'));
  const streak = lessonLevel ? [] : (streakGifts(save) as PreBooster[]);
  const specials = [...(boosters as PreBooster[]), ...lessons.gifts, ...streak];
  // If a lesson needs a particular first move, a deterministic seed search
  // finds a board that offers it (level data unchanged).
  const seed = tutorialSeed(def, scripts, specials);
  const g = (game = new Game(def, renderer, sfx, ui, specials, seed !== null ? new Rng(seed) : undefined));
  if (specials.length) setTimeout(() => game === g && sfx.gift(), 450);
  if (scripts.length) {
    g.lockAll = true; // until the board has dropped in and the first step shows
    setTimeout(() => {
      if (game === g && !g.ended) tutor.run(g, scripts);
      else g.lockAll = false;
    }, FEEL.tutor.startDelay * 1000);
  }
  const wrap = $('goals');
  wrap.innerHTML = '';
  goalEls = game.board.goals.map((g) => {
    const el = goalItem(g.type, g.color, g.remaining, 40);
    wrap.append(el.item);
    return el;
  });
  buildBoosters();
  ui.hud(game);
  requestAnimationFrame(() => renderer.resize());
}

let goalEls: { item: HTMLElement; count: HTMLElement }[] = [];

/**
 * The win screen's timeline: stars drop in with an impact and rising pitch,
 * the score rolls up, fireworks pop, and coins fly into the coin total while
 * it rolls up. Buttons fade in last (CSS).
 */
/** UI sequences (win screen) run on game time: slow motion and hit-stop apply. */
const uiTimeline = new Timeline();

function winSequence(panel: HTMLElement, stars: number, score: number, coins: number): void {
  const W = FEEL.win;
  uiTimeline.clear();
  const alive = () => panel.isConnected && !$('modal').classList.contains('hidden') && panel.classList.contains('win');
  const center = (el: Element): [number, number] => {
    const r = el.getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  };
  sfx.buzz(60);
  const starEls = panel.querySelectorAll('.win-stars i.on');
  starEls.forEach((el, i) => {
    // Matches the CSS drop (0.45s + i * 0.38s, impact near the end of 0.5s).
    uiTimeline.at(0.45 + i * W.starGap + W.starDrop * 0.7, () => {
      if (!alive()) return;
      sfx.star(i);
      settings.vibrate(20 + i * 10);
      bump(el as HTMLElement, 'hit');
      springBounce(el as HTMLElement, 6 + i * 2);
      const [x, y] = center(el);
      overlay.burst(x, y, ['#ffe27a', '#ffffff', '#ffb347'], 16 + i * 6, 240, 0.6, 200);
    });
  });
  // Score rolls up.
  const scoreEl = panel.querySelector('.win-score') as HTMLElement;
  uiTimeline.over(0.9, (p) => {
    if (alive()) scoreEl.textContent = String(Math.round(score * (1 - Math.pow(1 - p, 3))));
  });
  // Fireworks, on the music's beat.
  const colors = [['#ff9ad8', '#ffffff'], ['#9ae6ff', '#ffffff'], ['#ffe27a', '#ffb347'], ['#7dff9a', '#ffffff']];
  const beat = 60 / sfx.bpm;
  const first = Math.ceil((0.5 + stars * 0.38) / beat) * beat;
  for (let k = 0; k < W.fireworks; k++) {
    uiTimeline.at(first + k * beat * (k % 2 ? 1 : 2) * 0.5 + Math.floor(k / 2) * beat, () => {
      if (!alive()) return;
      overlay.burst(innerWidth * (0.15 + Math.random() * 0.7), innerHeight * (0.1 + Math.random() * 0.3), colors[k % colors.length], 34, 260, 1.1, 120);
      sfx.firework();
    });
  }
  // Coins fly from the reward into the total, which rolls up as they land.
  const from = panel.querySelector('.coin-reward');
  const totalEl = panel.querySelector('.coin-total b') as HTMLElement | null;
  if (!from || !totalEl || coins <= 0) return;
  const start = save.coins - coins;
  const n = Math.min(W.coinFly, coins);
  let landed = 0;
  uiTimeline.at(0.6 + stars * W.starGap, () => {
    if (!alive()) return;
    const coin = renderer.sprites.particle('coin', '#ffcf3a');
    for (let k = 0; k < n; k++) {
      overlay.fly(coin, center(from), () => center(totalEl), 26, 20, k * 0.07, () => {
        landed++;
        totalEl.textContent = String(start + Math.round((coins * landed) / n));
        sfx.coin();
        springBounce(totalEl.parentElement as HTMLElement, 3.5);
      });
    }
  });
}

/** Springy scale bounces on DOM elements (goal slots), stepped in the main loop. */
const bouncing = new Map<HTMLElement, Spring>();
function springBounce(el: HTMLElement, kick: number): void {
  if (settings.reducedMotion) return bump(el);
  let s = bouncing.get(el);
  if (!s) bouncing.set(el, (s = new Spring(1, 1, FEEL.spring.ui)));
  s.impulse(kick);
}
/** Springs an element's scale from [from] back to 1 (button release, popup open, map node). */
function springFrom(el: HTMLElement, from: number, v0 = 0): void {
  if (settings.reducedMotion || settings.motion === 'A') return;
  const s = new Spring(from, 1, FEEL.spring.ui);
  s.v = v0;
  bouncing.set(el, s);
  el.style.transition = 'none';
  el.style.transform = `scale(${from})`;
}
function stepBounces(dt: number): void {
  for (const [el, s] of bouncing) {
    const moving = s.update(dt);
    el.style.transform = moving ? `scale(${s.x.toFixed(3)})` : '';
    if (!moving) {
      el.style.transition = '';
      bouncing.delete(el);
    }
  }
}

/** Restarts a one-shot CSS animation class on an element. */
function bump(el: HTMLElement, cls = 'bump'): void {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}

function goalComplete(item: HTMLElement): void {
  sfx.goalDone();
  springBounce(item, 9);
  const r = item.getBoundingClientRect();
  overlay.burst(r.left + r.width / 2, r.top + r.height / 2, ['#7dff7a', '#ffe27a', '#ffffff'], 18, 200, 0.6, 200);
}

/**
 * Goal items fly from where they were cleared to their slot in the HUD,
 * staggered; each arrival ticks the counter down with a pulse.
 */
function flyGoals(g: Game, e: Parameters<NonNullable<GameUI['goalFx']>>[1], before: number[]): void {
  const G = FEEL.goals;
  g.board.goals.forEach((goal, i) => {
    const n = Math.max(0, (before[i] ?? 0) - e.goals[i]);
    if (!n) return;
    let cells: { r: number; c: number; delay: number }[] = [];
    if (e.type === 'collect') cells = goal.type === 'items' ? e.items.map((it) => ({ ...it, delay: 0 })) : [];
    else if (goal.type === 'color') cells = e.ev.cleared.filter((t) => t.color === goal.color);
    else if (goal.type === 'box') cells = e.ev.boxes.filter((b) => b.hp === 0 && b.jar === undefined && !e.ev.chests.some((k) => k.r === b.r && k.c === b.c));
    else if (goal.type === 'jar') cells = e.ev.boxes.filter((b) => b.jar !== undefined);
    else if (goal.type === 'bubble') cells = e.ev.ice.filter((i) => i.bubble && i.left === 0);
    else if (goal.type === 'grass') cells = e.ev.grass;
    else if (goal.type === 'carpet') cells = e.ev.carpet;
    const slot = goalEls[i]?.item;
    if (!slot) return;
    const icon = slot.querySelector('canvas') as HTMLCanvasElement | null;
    const rect = (icon ?? slot).getBoundingClientRect();
    const to: [number, number] = [rect.left + rect.width / 2, rect.top + rect.height / 2];
    const live = (): [number, number] => {
      const r = (icon ?? slot).getBoundingClientRect();
      return [r.left + r.width / 2, r.top + r.height / 2];
    };
    const flying = Math.min(n, G.maxFlying, cells.length);
    // The counter only drops as icons land: each flying icon carries its share of the count
    // (a big blast sends a few icons, not dozens, but the number still waits for them).
    const share = (k: number) => (flying ? Math.floor(n / flying) + (k < n % flying ? 1 : 0) : 0);
    goalsInFlight[i] = (goalsInFlight[i] ?? 0) + (flying ? n : 0);
    const sprite = renderer.goalSprite(goal.type, goal.color);
    for (let k = 0; k < flying; k++) {
      const cell = cells[k];
      const from = renderer.cellToScreen(cell.r, cell.c);
      // Items leave as they break (the logic's stagger), then one after another.
      overlay.fly(sprite, from, live, renderer.cell * 0.9, rect.height * 1.1, cell.delay + 0.15 + k * G.flyStagger, () => {
        goalsInFlight[i] = Math.max(0, (goalsInFlight[i] ?? 0) - share(k));
        sfx.goalTick();
        springBounce(slot, 4.5);
        overlay.burst(to[0], to[1], ['#ffffff', '#ffe27a'], 5, 120, 0.35, 100);
        if (game === g) ui.hud(g);
      });
    }
  });
}

/** Leaving a level that isn't won costs a life. */
function abandonLevel(): void {
  loseLife(save, now());
  streakLose(save);
  save.activeLevel = null;
  store(save);
  lifeLost = true;
}

/** Set when a life was just lost, so the lives counter plays its calm animation when it's next on screen. */
let lifeLost = false;

/** The streak meter: a flame and one pip per step. */
function streakMeter(): string {
  const pips = Array.from({ length: META.streakMax }, (_, i) => `<i class="${i < save.streak ? 'on' : ''}"></i>`).join('');
  return `<span class="streak" aria-label="${t('سلسلة الفوز {n} من {max}', { n: save.streak, max: META.streakMax })}"><span>🔥</span>${pips}</span>`;
}

/** A calm note shown before something that would end the streak (outside the board). */
const streakWarning = () =>
  save.streak > 0 && streakUnlocked(save) ? `<p class="sub small streak-warn">${streakMeter()} ${t('بتخسر سلسلة الفوز ({n}/{max})', { n: save.streak, max: META.streakMax })}</p>` : '';

const ui: GameUI = {
  hud(g) {
    if (g !== game) return;
    const moves = $('moves');
    moves.textContent = String(g.moves);
    moves.classList.toggle('low', g.moves <= FEEL.moves.warnAt && g.moves > 1);
    renderer.tensionTarget = !g.ended && g.moves <= FEEL.react.tensionAt ? 1 : 0;
    setMedal(!g.ended && g.moves <= FEEL.react.tensionAt ? 'wow' : 'happy');
    moves.classList.toggle('last', g.moves === 1);
    if (lastMoves !== g.moves) {
      if (lastMoves !== -1) bump(moves);
      lastMoves = g.moves;
    }
    g.shownGoals.forEach((left, i) => {
      const el = goalEls[i];
      if (!el) return;
      const remaining = left + (goalsInFlight[i] ?? 0);
      const done = remaining <= 0;
      if (done && !el.item.classList.contains('done')) goalComplete(el.item);
      el.count.textContent = done ? '✓' : String(remaining);
      el.item.classList.toggle('done', done);
      el.item.classList.toggle('near', !done && !g.ended && remaining <= FEEL.goals.nearAt);
    });
    updateBoosters();
  },
  boosterUsed(kind) {
    save.boosters[kind] = Math.max(0, save.boosters[kind] - 1);
    store(save);
    tutor.unsay();
    updateBoosters();
  },
  goalFx(g, e, before) {
    if (g !== game) return;
    flyGoals(g, e, before);
  },
  bonus(on) {
    $('skip-hint').classList.toggle('hidden', !on);
  },
  chest(coins) {
    save.coins += coins;
    store(save);
    renderTopbar();
  },
  moveStart() {
    tutor.moveStart();
  },
  cheer(g) {
    if (g !== game) return;
    // She winks at a chain for a moment, then goes back to how the moves say she feels.
    setMedal('wink');
    window.clearTimeout(cheerTimer);
    cheerTimer = window.setTimeout(() => game && ui.hud(game), 1300);
  },
  turnEnd(g) {
    if (g !== game) return;
    tutor.turnEnd(g);
    // The combo lesson waits for the first time two specials sit side by side.
    if (!tutor.active && !g.ended && g.def.id >= COMBO_FROM_LEVEL && !save.tutorials.includes(COMBO_SCRIPT.id) && findCombo(g.board)) {
      tutor.run(g, [COMBO_SCRIPT]);
    }
  },
  blocked() {
    tutor.blocked();
  },
  commitWin(g, stars) {
    commitWin(g, stars);
  },
  win(g, stars) {
    if (g !== game) return;
    tutor.stop();
    const { id, best, unlocked, coins } = commitWin(g, stars);
    const starRow = [1, 2, 3].map((i) => `<i class="${i <= stars ? 'on' : ''}" style="--i: ${i - 1}">★</i>`).join('');
    const gained = Math.max(0, stars - best);
    // Where the stars go: the castle. Say how close the next repair is.
    const task = nextTask(save);
    const have = starsAvailable(save);
    const canBuild = !!task && have >= task.cost;
    const castleLine = task
      ? `<p class="sub small castle-line">${canBuild ? t('🏰 عندك نجوم كفاية لترميم جديد بالقلعة!') : t('🏰 باقي ⭐ {n} للترميم الجاي', { n: task.cost - have })}</p>`
      : '';
    const panel = openModal(
      `<div class="mascot-big">${mascot('cheer')}</div><h2>${t('أحسنت!')}</h2><div class="win-stars">${starRow}</div><p class="sub">${t('النقاط:')} <b class="win-score">0</b></p>` +
        `<div class="rewards">${gained ? `<span>⭐ ${gained}+</span>` : ''}<span class="coin-reward">🪙 ${coins}+</span></div>` +
        `<div class="coin-total">🪙 <b>${save.coins - coins}</b></div>` +
        castleLine +
        `<p class="sub small">${t('النجوم حسب الحركات المتبقية عند إنهاء الأهداف')}</p>`,
      [
        {
          // The next level is one tap away; home stays one tap away too.
          // "Forward" points along the reading direction.
          label: `${t('المستوى {n}', { n: save.level })} ${isRtl() ? '◀' : '▶'}`,
          cls: 'green big',
          onClick: () => {
            onModalClose = () => (show('home'), preLevel(save.level));
            closeModal();
          },
        },
        {
          label: canBuild ? `🏰 ${t('رمّم القلعة')}` : t('الرئيسية'),
          cls: canBuild ? 'orange' : 'gray',
          onClick: () => {
            onModalClose = () => (show('home'), canBuild && openTasks());
            closeModal();
          },
        },
      ],
    );
    panel.classList.add('win');
    winSequence(panel, stars, g.score, coins);
  },
  lose(g) {
    if (g !== game) return;
    tutor.stop();
    tutor.unsay();
    outOfMoves(g);
  },
};

/** The queen in the header medallion; redrawn only when her mood changes. */
let medalMood: Mood | null = null;
function setMedal(mood: Mood): void {
  if (mood === medalMood) return;
  medalMood = mood;
  $('hud-medal').innerHTML = mascot(mood, 'bust');
}
setMedal('happy');
let cheerTimer = 0;

/** What a win changed, kept per game so it is written exactly once. */
const wins = new WeakMap<Game, { id: number; best: number; unlocked: boolean; coins: number }>();

/** Writes a win to the save (stars, next level, coins) once, as soon as it is decided. */
function commitWin(g: Game, stars: number): { id: number; best: number; unlocked: boolean; coins: number } {
  const done = wins.get(g);
  if (done) return done;
  const id = g.def.id;
  const best = save.levelStars[id] ?? 0;
  save.levelStars[id] = Math.max(best, stars);
  const unlocked = id === save.level;
  if (unlocked) save.level++;
  const coins = coinsForStars(stars);
  save.coins += coins;
  save.activeLevel = null;
  streakWin(save);
  store(save);
  const r = { id, best, unlocked, coins };
  wins.set(g, r);
  return r;
}

/**
 * Out of moves with goals left: a short "almost!" beat (the board calms and
 * the remaining goals gather above it, icons and counts only), then the
 * +moves offer with those goals still in view. Accepting carries on with the
 * same board; declining plays the calm lose sequence.
 */
function outOfMoves(g: Game): void {
  const wrap = $('board-wrap');
  wrap.classList.add('almost');
  const box = $('almost');
  box.innerHTML = '';
  g.board.goals.forEach((goal, i) => {
    if (goal.remaining <= 0) return;
    const el = goalItem(goal.type, goal.color, goal.remaining, 46).item;
    el.style.animationDelay = `${i * FEEL.offer.goalStagger}s`;
    box.append(el);
  });
  box.classList.remove('hidden');
  sfx.almost();
  settings.vibrate(FEEL.haptics.almost);
  setTimeout(() => {
    if (game === g && g.ended) offerMoves(g);
  }, (settings.reducedMotion ? 0.4 : FEEL.offer.almostTime) * 1000);
}

/** Clears the "almost!" beat (continue, give up or leaving the level). */
function clearAlmost(): void {
  $('board-wrap').classList.remove('almost');
  $('almost').classList.add('hidden');
}

function offerMoves(g: Game): void {
  const price = offerPrice(g.continues);
  const afford = save.coins >= price;
  const n = ECONOMY.extraMoves;
  const panel = openModal(
    `<div class="mascot-big small">${mascot('wow')}</div><div class="offer-chip"><b>+${n}</b><small>${t('حركات')}</small></div><h2>${t('كمّل المستوى!')}</h2>` +
      (afford
        ? `<p class="sub small">${t('معك 🪙 {coins}', { coins: save.coins })}</p>`
        : `<p class="sub small need">${t('معك 🪙 {coins} — ينقصك 🪙 {missing}', { coins: save.coins, missing: price - save.coins })}</p>`) +
      streakWarning(),
    [
      {
        label: afford ? t('+{n} حركات · 🪙 {price}', { n, price }) : t('🪙 {price} (غير كافية)', { price }),
        cls: 'green big',
        disabled: !afford,
        onClick: () => {
          if (save.coins < price || game !== g) return;
          save.coins -= price;
          store(save);
          onModalClose = () => continueLevel(g, n);
          closeModal();
        },
      },
      { label: t('استسلام'), cls: 'gray', onClick: () => ((onModalClose = () => loseLevel(g)), closeModal()) },
    ],
  );
  panel.classList.add('offer');
  $('modal').classList.add('offer');
  modalBack = null; // the offer is answered on purpose, never by the back button
}

/** The offer was taken: the moves fly into the counter and play goes on. */
function continueLevel(g: Game, n: number): void {
  $('modal').classList.remove('offer');
  clearAlmost();
  if (game !== g) return;
  g.addMoves(n);
  sfx.extraMoves();
  settings.vibrate(FEEL.haptics.extraMoves);
  const moves = $('moves');
  springBounce(moves.parentElement as HTMLElement, 8);
  const r = moves.getBoundingClientRect();
  overlay.burst(r.left + r.width / 2, r.top + r.height / 2, ['#7dff9a', '#ffffff', '#ffe27a'], 18, 200, 0.6, 200);
  renderTopbar();
}

/** Declined: the calm Phase B lose sequence (it costs a life). */
/** One tip per goal type after a loss: what usually helps with that goal. */
const LOSE_TIPS: Record<GoalKind, string> = {
  color: 'نصيحة: طابق 4 أو 5 بخط لتعمل قطعة خاصة بتجمع أسرع',
  box: 'نصيحة: الصاروخ والقنبلة بيكسروا الصناديق من بعيد',
  jar: 'نصيحة: طابق نفس لون الجرّة جنبها، أو اضربها بقطعة خاصة',
  bubble: 'نصيحة: أي مطابقة جنب الفقاعة بتفقعها، حتى لو بلون تاني',
  grass: 'نصيحة: القطع الخاصة بتجزّ العشب بأماكن صعبة',
  carpet: 'نصيحة: ابدأ المطابقات من فوق السجّاد لتفرشه أبعد',
  items: 'نصيحة: امسح القطع تحت البيضة لتنزل أسرع',
};

function loseLevel(g: Game): void {
  $('modal').classList.remove('offer');
  clearAlmost();
  if (game !== g) return;
  sfx.lose();
  abandonLevel();
  // How far the player got, and one tip for the goal that was furthest from done.
  const goals = g.board.goals;
  const total = goals.reduce((a, x) => a + x.total, 0);
  const done = total ? Math.round((100 * goals.reduce((a, x) => a + (x.total - Math.max(0, x.remaining)), 0)) / total) : 0;
  const hardest = goals.reduce((a, x) => (x.remaining / x.total > a.remaining / a.total ? x : a));
  const panel = openModal(
    `<div class="big-emoji calm">⏳</div><h2>${t('نفدت الحركات')}</h2>` +
      `<div class="lose-progress"><div class="area-progress"><i style="width: ${done}%"></i></div><span>${t('خلّصت {n}% من الأهداف', { n: done })}</span></div>` +
      `<p class="sub">${t('بقي عليك:')}</p><div class="goal-preview"></div>` +
      `<p class="sub small tip">💡 ${t(LOSE_TIPS[hardest.type])}</p>` +
      `<p class="sub small">${t('خسرت روحاً — حاول مرة ثانية!')}</p>`,
    [
      { label: t('حاول مجدداً'), cls: 'green', onClick: () => ((onModalClose = () => (show('home'), preLevel(g.def.id))), closeModal()) },
      { label: t('الرئيسية'), cls: 'gray', onClick: () => ((onModalClose = () => show('home')), closeModal()) },
    ],
  );
  panel.classList.add('lose');
  const preview = panel.querySelector('.goal-preview')!;
  for (const goal of g.board.goals) {
    if (goal.remaining > 0) preview.append(goalItem(goal.type, goal.color, goal.remaining, 40).item);
  }
}

// ------------------------------------------------------------------ boosters

function boosterButton(kind: BoosterKind): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.className = 'booster';
  btn.dataset.kind = kind;
  btn.title = t(BOOSTER_INFO[kind].name);
  btn.innerHTML = `<span>${BOOSTER_INFO[kind].icon}</span><span class="b-count"></span>`;
  paintBooster(btn);
  return btn;
}

function paintBooster(btn: HTMLButtonElement): void {
  const kind = btn.dataset.kind as BoosterKind;
  const open = unlocked(kind);
  const count = save.boosters[kind];
  btn.classList.toggle('locked', !open);
  btn.querySelector('.b-count')!.textContent = !open ? '🔒' : count > 0 ? String(count) : '+';
}

/** A locked booster: says when it opens (in the popup's note line, or the caption above the board). */
function flashLocked(btn: HTMLElement, kind: BoosterKind, note?: Element | null): void {
  const text = t('🔒 يُفتح في المستوى {n}', { n: ECONOMY.boosters[kind].unlockLevel });
  if (note) note.textContent = text;
  else tutor.say(text, null, FEEL.ui.noteTime);
  btn.classList.remove('shake');
  void btn.offsetWidth;
  btn.classList.add('shake');
}

function buyBooster(kind: BoosterKind, after: () => void): void {
  const info = BOOSTER_INFO[kind];
  const cfg = ECONOMY.boosters[kind];
  openModal(
    `<div class="big-emoji">${info.icon}</div><h2>${t(info.name)}</h2><p class="sub">${t(info.hint)}</p><p class="sub">${t('احصل على {n} مقابل 🪙 {price}', { n: cfg.pack, price: cfg.price })}</p>`,
    [
      {
        label: t('شراء'),
        cls: 'green',
        disabled: save.coins < cfg.price,
        onClick: () => {
          save.coins -= cfg.price;
          save.boosters[kind] += cfg.pack;
          store(save);
          closeModal();
          after();
        },
      },
      { label: t('إلغاء'), cls: 'gray', onClick: () => (closeModal(), after()) },
    ],
  );
}

function buildBoosters(): void {
  const bar = $('boosters');
  bar.innerHTML = '';
  for (const kind of IN_LEVEL) {
    const btn = boosterButton(kind);
    btn.onclick = () => onBooster(kind, btn);
    bar.append(btn);
  }
}

function updateBoosters(): void {
  for (const btn of document.querySelectorAll<HTMLButtonElement>('#boosters .booster')) {
    paintBooster(btn);
    btn.classList.toggle('active', !!game && game.mode === btn.dataset.kind);
  }
}

function onBooster(kind: BoosterKind, btn: HTMLButtonElement): void {
  const g = game;
  if (!g || g.busy || g.ended || g.locked) return;
  sfx.click();
  if (!unlocked(kind)) return flashLocked(btn, kind);
  if (save.boosters[kind] <= 0) return buyBooster(kind, updateBoosters);
  if (kind === 'shuffle') {
    ui.boosterUsed(kind);
    void g.shuffleBooster();
    return;
  }
  g.toggleMode(kind as TargetBooster);
  sfx.aim(!!g.mode);
  if (g.mode) settings.vibrate(FEEL.haptics.aim);
  // The caption says what to tap; its button (or the booster again) cancels.
  if (g.mode) {
    tutor.say(t(AIM_CAPTION[kind]), t('إلغاء'), 0, () => {
      if (game !== g || !g.mode) return;
      g.setMode(null);
      sfx.aim(false);
      updateBoosters();
    });
  } else tutor.unsay();
  updateBoosters();
}

// ------------------------------------------------------------------ castle tasks

function openTasks(): void {
  const done = new Set(save.tasks);
  const stars = starsAvailable(save);
  const area = AREAS[currentArea(done)];
  const rows = area.tasks.map((t) => {
    const action = done.has(t.id)
      ? '<b>✓</b>'
      : `<button class="btn small ${stars >= t.cost ? 'gold' : 'gray'}" data-task="${t.id}" ${stars < t.cost ? 'disabled' : ''}>⭐ ${t.cost}</button>`;
    return `<li class="${done.has(t.id) ? 'done' : ''}"><span>${t.icon} ${tr(t.name)}</span>${action}</li>`;
  }).join('');
  const doneHere = area.tasks.filter((t) => done.has(t.id)).length;
  const panel = openModal(
    `<h2>${tr('مهام {area}', { area: tr(area.name) })}</h2><div class="area-progress big"><i style="width: ${(100 * doneHere) / area.tasks.length}%"></i></div>` +
      `<p class="sub">${tr('لديك ⭐ {n} — حتى 3 نجوم لكل مستوى', { n: stars })}</p><ul class="tasks">${rows}</ul>`,
    [{ label: t('إغلاق'), cls: 'purple', onClick: closeModal }],
    { outside: true },
  );
  panel.querySelectorAll<HTMLButtonElement>('[data-task]').forEach((btn) => {
    btn.onclick = () => {
      const task = area.tasks.find((t) => t.id === btn.dataset.task)!;
      if (starsAvailable(save) < task.cost || save.tasks.includes(task.id)) return;
      // Saved first; then the stars fly in and the part builds.
      save.starsSpent += task.cost;
      save.tasks.push(task.id);
      const rewarded = rewardAreas(save, now());
      store(save);
      onModalClose = () => buildTask(task.id, task.cost, area, rewarded.length > 0);
      closeModal();
    };
  });
}

/**
 * A task is paid: its stars fly from the counter into the castle, the part
 * rises into place with dust, and (if the area is now complete) the area
 * celebration waits in the popup queue.
 */
function buildTask(id: string, cost: number, area: (typeof AREAS)[number], areaComplete: boolean): void {
  const c = (el: Element): [number, number] => {
    const b = el.getBoundingClientRect();
    return [b.left + b.width / 2, b.top + b.height / 2];
  };
  const castle = $('castle');
  const star = renderer.sprites.particle('star', '#ffd23f');
  const n = Math.min(6, Math.max(1, cost));
  let landed = 0;
  const build = () => {
    renderHome(id);
    renderHub();
    sfx.build();
    settings.vibrate(FEEL.haptics.build);
    const part = castle.querySelector('.fresh');
    if (part) {
      const b = part.getBoundingClientRect();
      overlay.burst(b.left + b.width / 2, b.bottom - 4, ['#e3cf9f', '#c4a873', '#ffffff'], 20, 160, 0.7, 260);
    }
    if (areaComplete) queuePopup(() => areaCelebration(area));
  };
  if (settings.reducedMotion) return build();
  for (let k = 0; k < n; k++) {
    overlay.fly(star, c($('stars')), () => c(castle), 28, 18, k * 0.08, () => {
      sfx.coin();
      if (++landed === n) build();
    });
  }
  setCounter($('stars'), starsAvailable(save));
}

/** A golden trumpet (the fanfare over the "area completed" ribbon); the second is mirrored by CSS. */
const TRUMPET =
  '<svg viewBox="0 0 80 50" xmlns="http://www.w3.org/2000/svg"><g stroke="#a9640c" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">' +
  '<path d="M6 26 H44" fill="none" stroke-width="7"/><path d="M6 26 H44" fill="none" stroke="#ffd23f" stroke-width="3.5"/>' +
  '<path d="M44 20 L74 4 V48 L44 32 Z" fill="#ffd23f"/><ellipse cx="74" cy="26" rx="4" ry="22" fill="#f0a81e"/>' +
  '<rect x="18" y="20" width="6" height="12" rx="2" fill="#f0a81e"/></g></svg>';

/** A whole area restored: a celebration, its reward flying to the counters, then the next area. */
function areaCelebration(area: (typeof AREAS)[number]): void {
  const next = AREAS[AREAS.indexOf(area) + 1];
  sfx.win();
  settings.vibrate(FEEL.haptics.unlock);
  const panel = openModal(
    `<div class="fanfare" aria-hidden="true">${TRUMPET}${TRUMPET}</div><div class="ribbon"><span>${next ? t('اكتملت {area}!', { area: t(area.name) }) : t('اكتملت المملكة كلها!')}</span></div><div class="mascot-big">${mascot('cheer')}</div>` +
      `<div class="rewards area-reward">${rewardLabels(META.areaReward).map((l) => `<span>${l}</span>`).join('')}</div>` +
      (next ? `<p class="sub">${t('انفتحت منطقة جديدة:')} ${next.icon} ${t(next.name)}</p>` : `<p class="sub">${t('تابع اللعب لجمع المزيد من النجوم')}</p>`),
    [
      {
        label: next ? t('يلا نرمّمها!') : t('رائع'),
        cls: 'green',
        onClick: () => {
          onModalClose = () => {
            viewArea = -1;
            renderHome();
            const el = $('castle');
            el.classList.remove('reveal');
            void el.offsetWidth;
            el.classList.add('reveal');
          };
          closeModal();
        },
      },
    ],
  );
  const r = panel.getBoundingClientRect();
  overlay.burst(r.left + r.width / 2, r.top + 60, ['#ffe27a', '#ffffff', '#7dff9a'], 30, 260, 0.9, 200);
  const from = panel.querySelector('.area-reward') as HTMLElement;
  setTimeout(() => from.isConnected && flyReward(from, META.areaReward), 500);
}

// ------------------------------------------------------------------ input

let press: { id: number; cell: [number, number]; x: number; y: number; swiped: boolean } | null = null;
/** CSS px per millimetre (CSS defines 96 px per inch). */
const MM = 96 / 25.4;
/** Swipe distance that commits a swap: a share of a cell, kept between comfortable physical limits. */
const dragCommit = () => Math.min(FEEL.touch.dragMaxMm * MM, Math.max(FEEL.touch.dragMinMm * MM, renderer.cell * FEEL.touch.dragCommit));

canvas.addEventListener('pointerdown', (e) => {
  // One finger at a time: a second finger is ignored until the first lifts.
  if (press && press.id !== e.pointerId) return;
  if (!e.isPrimary && e.pointerType === 'touch') return;
  const cell = renderer.cellAt(e.clientX, e.clientY);
  if (!cell || !game) return;
  press = { id: e.pointerId, cell, x: e.clientX, y: e.clientY, swiped: false };
  canvas.setPointerCapture(e.pointerId);
  touchAt = e.timeStamp;
  game.onPress(cell);
});

canvas.addEventListener('pointermove', (e) => {
  if (!press || press.id !== e.pointerId || press.swiped || !game) return;
  const dx = e.clientX - press.x;
  const dy = e.clientY - press.y;
  game.onDrag(dx / renderer.cell, dy / renderer.cell);
  if (Math.max(Math.abs(dx), Math.abs(dy)) < dragCommit()) return;
  press.swiped = true;
  const [r, c] = press.cell;
  const to: [number, number] = Math.abs(dx) > Math.abs(dy) ? [r, c + Math.sign(dx)] : [r + Math.sign(dy), c];
  game.onSwipe(press.cell, to);
});

const endPress = (e: PointerEvent) => {
  if (press && press.id !== e.pointerId) return;
  game?.onRelease();
  if (press && !press.swiped && game) game.onTap(press.cell);
  press = null;
};
canvas.addEventListener('pointerup', endPress);
const cancelPress = (e: PointerEvent) => {
  if (press && press.id !== e.pointerId) return;
  game?.onRelease();
  press = null;
};
canvas.addEventListener('pointercancel', cancelPress);
canvas.addEventListener('lostpointercapture', cancelPress);
// No long-press menu anywhere except where text can be copied.
document.addEventListener('contextmenu', (e) => {
  if (!(e.target as HTMLElement).closest('textarea, input')) e.preventDefault();
});

/** Touch latency probe: pointer event time → the next frame (which draws the press). */
let touchAt = 0;

document.addEventListener('pointerdown', () => sfx.unlock(), { capture: true });
document.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest('button');
  if (btn && !btn.disabled) sfx.click();
});
// Buttons spring back from their pressed size with a controlled bounce.
document.addEventListener('pointerup', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLElement>('.btn, .icon-btn, .booster');
  if (btn && !(btn as HTMLButtonElement).disabled) springFrom(btn, FEEL.ui.pressScale);
});
window.addEventListener('resize', () => {
  renderer.resize();
  overlay.resize();
});

$('play-btn').onclick = () => (sfx.click(), preLevel(save.level));
$('friends-btn').onclick = () => (sfx.click(), show('friends'));
$('clans-btn').onclick = () => (sfx.click(), show('clans'));
$('nav-home').onclick = () => (sfx.click(), show('home'));
$('nav-daily').onclick = () => {
  sfx.click();
  if (dailyUnlocked(save)) openDaily();
  else toast(t('🎁 الهدايا اليومية بتنفتح بالمستوى {n}', { n: META.dailyUnlockLevel }), 2.5);
};
$('tasks-btn').onclick = () => (sfx.click(), openTasks());
$('area-prev').onclick = () => browseArea(-1);
$('area-next').onclick = () => browseArea(1);
$('lives-pill').onclick = () => (sfx.click(), noLives());
$('skip-hint').onclick = () => game?.onTap([0, 0]);
$('settings-btn').onclick = () => (sfx.click(), openSettings());
$('pause').onclick = () => {
  sfx.click();
  openModal(`<h2>${t('متوقف مؤقتاً')}</h2>` + (game && !game.ended ? streakWarning() : ''), [
    { label: t('متابعة'), cls: 'green', onClick: closeModal },
    { label: t('الإعدادات'), cls: 'purple', onClick: openSettings },
    {
      // Starting over is leaving and coming back: the same honest cost, said on the button.
      label: t('إعادة المستوى (تخسر روحاً)'),
      cls: 'orange',
      onClick: () => {
        const id = game?.def.id ?? save.level;
        if (game && !game.ended) abandonLevel();
        onModalClose = () => (show('home'), preLevel(id));
        closeModal();
      },
    },
    {
      label: t('الخروج (تخسر روحاً)'),
      cls: 'red',
      onClick: () => {
        if (game && !game.ended) abandonLevel();
        closeModal();
        show('home');
      },
    },
  ], { back: 0, outside: true });
};

// ------------------------------------------------------------------ Android back button & lifecycle

/**
 * Back never leaves by accident: in a popup it presses that popup's cancel;
 * in a level it opens the pause menu (leaving from there costs a life, as
 * always); on the map it goes home; at home it asks before closing the app.
 */
platform.onBack(() => {
  const modal = $('modal');
  if (!modal.classList.contains('hidden')) {
    modalBack?.();
    return true;
  }
  if (!$('play').classList.contains('hidden')) {
    if (game?.inBonus) game.onTap([0, 0]); // skip the win bonus, as a tap does
    else $('pause').click();
    return true;
  }
  if ($('friends').classList.contains('hidden') === false || $('clans').classList.contains('hidden') === false) {
    sfx.click();
    show('home');
    return true;
  }
  openModal(`<h2>${t('تطلع من اللعبة؟')}</h2><p class="sub small">${t('تقدّمك محفوظ.')}</p>`, [
    { label: t('طلوع'), cls: 'red', onClick: () => (closeModal(), platform.exit()) },
    { label: t('لا، بضل'), cls: 'gray', onClick: closeModal },
  ]);
  return true;
});
// Native pause/resume (the web build already gets these from visibilitychange).
platform.onPause(() => store(save));
platform.onResume(() => {
  last = rawLast = performance.now();
  renderTopbar();
});
platform.immersive();

// Lives refill while the page is open (the count itself comes from saved times).
setInterval(() => {
  if (!game) renderTopbar();
}, 1000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') store(save);
  // Back from the background: the next frame starts from now (no time jump, no catch-up).
  else last = rawLast = performance.now();
});
window.addEventListener('pagehide', () => store(save));

// ------------------------------------------------------------------ loop

let last = performance.now();
const modalEl = $('modal');
/** Raw display frames (before pacing), to detect the screen's refresh rate. */
const display = new PerfMonitor();
let rawLast = 0;
let detectIn = 0;
function loop(time: number): void {
  if (rawLast) display.push(time - rawLast, 0);
  rawLast = time;
  if (--detectIn <= 0) {
    detectIn = 120;
    pacer.displayHz = display.detectRefresh();
    settings.framePeriod = 1 / pacer.target(settings.fps);
  }
  // Frame cap (60 / 30, or auto's fallback): skip display frames evenly.
  if (!pacer.shouldDraw(time - last, settings.fps)) {
    requestAnimationFrame(loop);
    return;
  }
  const t0 = performance.now();
  const real = (time - last) / 1000;
  last = time;
  if (touchAt) {
    perf.touch(time - touchAt);
    touchAt = 0;
  }
  frameStats.push(real);
  // A popup over the board (pause, settings, win, offer) freezes the game: the board is
  // neither updated nor redrawn behind it, so the popup's own animations get the whole frame.
  const covered = !modalEl.classList.contains('hidden') && !modalEl.classList.contains('closing');
  if (game && !covered) {
    const dt = renderer.frame(real);
    game.update(dt);
    sfx.musicLayers(renderer.energy, renderer.tension);
    // The score counter rolls up instead of jumping.
    const target = game.shownScore;
    if (rolledScore !== target) {
      rolledScore += (target - rolledScore) * (1 - Math.exp(-FEEL.score.rollRate * Math.min(real, 0.1)));
      if (Math.abs(target - rolledScore) < 1) rolledScore = target;
      $('score').textContent = String(Math.round(rolledScore));
    }
  }
  // UI sequences and flights run on game time while a level is open (slow motion applies).
  const uiDt = game && !covered ? renderer.clock.dt : Math.min(real, 0.05);
  uiTimeline.update(uiDt);
  overlay.update(uiDt);
  tutor.update(Math.min(real, 0.05));
  if (bouncing.size) stepBounces(Math.min(real, 0.05));
  perf.push(real * 1000, performance.now() - t0);
  if (pacer.report(real * 1000, settings.fps)) settings.framePeriod = 1 / pacer.target(settings.fps);
  requestAnimationFrame(loop);
}

// A level still marked as being played means the page closed mid-level.
const abandoned = save.activeLevel;
if (abandoned !== null) abandonLevel();
show('home');
if (abandoned !== null) {
  openModal(`<div class="big-emoji">💔</div><h2>${t('خسرت روحاً')}</h2><p class="sub">${t('خرجت من المستوى {n} قبل إنهائه.', { n: abandoned })}</p>`, [
    { label: t('حسناً'), cls: 'green', onClick: closeModal },
  ]);
}
requestAnimationFrame(loop);

// Debug menu: always in dev, and in any build with ?debug in the URL.
if (import.meta.env.DEV || /[?&](debug|perf)\b/.test(location.search)) {
  initDebug({
    renderer,
    sfx,
    game: () => game,
    exportProgress: () => exportProgress(save),
    meta: {
      // Debug only: the fake clock and meta states (the save is changed on purpose here).
      advanceDay() {
        shiftClock(DAY);
        renderHub();
        renderTopbar();
        return new Date(now()).toDateString();
      },
      livesZero() {
        save.unlimitedLivesUntilMs = null;
        save.lives = 0;
        save.refillStartMs = trustedNow(save, now());
        store(save);
        renderTopbar();
      },
      unlimited(minutes: number) {
        grantUnlimited(save, now(), minutes);
        store(save);
        renderTopbar();
      },
      streak(n: number) {
        save.streak = Math.max(0, Math.min(META.streakMax, n));
        store(save);
        renderHub();
      },
      daily: () => openDaily(),
    },
    perfWin() {
      // The real win popup and its timeline, with nothing written to the save.
      const panel = openModal(
        `<h2>${t('أحسنت!')}</h2><div class="win-stars">` +
          [1, 2, 3].map((i) => `<i class="on" style="--i: ${i - 1}">★</i>`).join('') +
          `</div><p class="sub">${t('النقاط:')} <b class="win-score">0</b></p><div class="rewards"><span class="coin-reward">🪙 80+</span></div><div class="coin-total">🪙 <b>0</b></div>`,
        [{ label: t('متابعة'), cls: 'green big', onClick: closeModal }],
      );
      panel.classList.add('win');
      winSequence(panel, 3, 12345, 0);
    },
    perfDaily() {
      closeModal();
      show('home');
      openDaily(); // the claim button is never pressed here
    },
    perfCastle() {
      closeModal();
      show('home');
      // Replays the latest built part with flying stars and dust; nothing is spent.
      const last = save.tasks[save.tasks.length - 1];
      const c = (el: Element): [number, number] => {
        const b = el.getBoundingClientRect();
        return [b.left + b.width / 2, b.top + b.height / 2];
      };
      const star = renderer.sprites.particle('star', '#ffd23f');
      for (let k = 0; k < 3; k++) overlay.fly(star, c($('stars')), () => c($('castle')), 28, 18, k * 0.08);
      setTimeout(() => {
        renderHome(last);
        const part = $('castle').querySelector('.fresh');
        if (part) {
          const b = part.getBoundingClientRect();
          overlay.burst(b.left + b.width / 2, b.bottom - 4, ['#e3cf9f', '#c4a873', '#ffffff'], 20, 160, 0.7, 260);
        }
      }, 500);
    },
    perfMap() {
      closeModal();
      show('home');
    },
    perfDone() {
      closeModal();
      show('home');
    },
    snapshotSave() {
      const copy = JSON.stringify(save);
      return () => {
        applyProgress(JSON.parse(copy) as SaveData);
      };
    },
    canvases: () => [canvas, $('fx-overlay') as HTMLCanvasElement],
    importProgress(code: string) {
      const r = importProgress(code);
      if (!r.ok) return r.error;
      applyProgress(r.data);
      return r.summary;
    },
    playLevel(id: number) {
      // Starts a level with all its tutorials, as if never seen (no life, booster or save change).
      if (game) game.disposed = true;
      startLevel(getLevel(id), [], []);
      save.activeLevel = null;
      store(save);
    },
    startSandbox(def: LevelDef, rng: Rng) {
      if (game) game.disposed = true;
      show('play');
      $('level-label').textContent = 'Sandbox';
      goalsInFlight = [];
      game = new Game(def, renderer, sfx, ui, [], rng);
      game.sandbox = true;
      $('goals').innerHTML = '';
      goalEls = [];
      buildBoosters();
      ui.hud(game);
      return game;
    },
  });
}

// Installed app (PWA): a service worker keeps every file for offline play (release builds only).
// The APK bundles every file: no service worker there.
if (import.meta.env.PROD && 'serviceWorker' in navigator && !platform.native) {
  navigator.serviceWorker
    .register(`./sw.js?v=${__BUILD__}`)
    .then((reg) => {
      // A newer version downloaded while this one runs: it applies on the next launch.
      const notice = () => {
        if (reg.waiting && navigator.serviceWorker.controller) toast(t('📦 تحديث جاهز، بيتطبّق لما تفتح اللعبة من جديد'));
      };
      notice();
      reg.addEventListener('updatefound', () => reg.installing?.addEventListener('statechange', notice));
      return navigator.serviceWorker.ready;
    })
    .then((reg) => reg.active?.postMessage({ cache: [location.href, ...performance.getEntriesByType('resource').map((e) => e.name)] }))
    .catch(() => {});
}

/** A short note at the bottom of the screen (outside the board), e.g. an update is ready. */
function toast(text: string, seconds = 5): void {
  const el = document.createElement('div');
  el.className = 'toast';
  el.setAttribute('role', 'status');
  el.textContent = text;
  document.body.append(el);
  setTimeout(() => el.remove(), seconds * 1000);
}

// Dev-only handle for automated checks in the browser console.
if (import.meta.env.DEV) {
  (window as unknown as { __cc: unknown }).__cc = {
    get game() {
      return game;
    },
    renderer,
    overlay,
    sfx,
    ui,
    tutor,
    uiTimeline,
    settings,
    save,
  };
}
