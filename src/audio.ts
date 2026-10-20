import type { Special } from './board';
import { settings } from './feel/settings';
import { Engine } from './audio/engine';
import { MusicA, type SongName } from './audio/musicA';
import { SoundsA, type Tier } from './audio/soundsA';
import { SoundsB } from './audio/soundsB';
import { MusicB } from './audio/musicB';
import { FEEL } from './feel/feelConfig';

/**
 * The game's audio facade. Everything is synthesized (src/audio/):
 * - engine.ts: context, category buses, mix (limiter, filters, reverb) and
 *   the synthesis building blocks (ADSR, pitch envelope, FM, noise, pluck, body);
 * - soundsB.ts: the Phase B sound palette (C major pentatonic, layered);
 * - soundsA.ts / musicA.ts: Phase A, kept for the debug A/B switch.
 */

export type Song = SongName;

/** Per-sound limits (cooldown seconds, voices at once): full cascades, never noise. */
const RULES = {
  touch: { cooldown: 0.03, max: 2 },
  swap: { cooldown: 0.04, max: 2 },
  land: { cooldown: 0.045, max: 2 },
  match: { cooldown: 0.05, max: 3 },
  resolve: { cooldown: 0.5, max: 1 },
  beam: { cooldown: 0.022, max: 6 },
  convert: { cooldown: 0.03, max: 4 },
  crack: { cooldown: 0.03, max: 4 },
  ice: { cooldown: 0.03, max: 4 },
  grass: { cooldown: 0.05, max: 2 },
  carpet: { cooldown: 0.06, max: 2 },
  rocket: { cooldown: 0.04, max: 4 },
  bomb: { cooldown: 0.06, max: 3 },
  propeller: { cooldown: 0.05, max: 3 },
  goalTick: { cooldown: 0.045, max: 3 },
  coin: { cooldown: 0.03, max: 4 },
  zip: { cooldown: 0.025, max: 4 },
  click: { cooldown: 0.03, max: 2 },
  // Phase C
  tool: { cooldown: 0.08, max: 1 },
  aim: { cooldown: 0.08, max: 1 },
  gift: { cooldown: 0.3, max: 1 },
  almost: { cooldown: 0.5, max: 1 },
  extraMoves: { cooldown: 0.3, max: 1 },
  pathDraw: { cooldown: 0.3, max: 1 },
  unlock: { cooldown: 0.3, max: 1 },
  lessonDone: { cooldown: 0.3, max: 1 },
};

export class Sfx {
  readonly engine = new Engine(RULES);
  private readonly a = new SoundsA(this.engine);
  private readonly b = new SoundsB(this.engine);
  private readonly musicA = new MusicA(this.engine);
  private readonly musicB = new MusicB(this.engine);
  private song: Song | null = null;
  private audioPhase = settings.audio;

  constructor() {
    // Switching A/B in the debug menu moves the current track to the other engine.
    settings.onChange(() => {
      if (settings.audio === this.audioPhase) return;
      this.audioPhase = settings.audio;
      const s = this.song;
      this.song = null;
      this.music(s);
    });
  }

  /** The active sound set (A/B switch in the debug menu). */
  private get k(): SoundsA | SoundsB {
    return settings.audio === 'A' ? this.a : this.b;
  }

  get muted(): boolean {
    return this.engine.muted;
  }
  set muted(m: boolean) {
    this.engine.muted = m;
  }
  get voices() {
    return this.engine.voices;
  }
  /** Voices currently sounding (debug overlay). */
  get activeVoices(): number {
    return this.engine.voices.active(this.engine.now);
  }
  /** Tempo of the current track (effects sync to it). */
  get bpm(): number {
    return settings.audio === 'A' ? this.musicA.bpm : this.musicB.bpm;
  }

  unlock(): void {
    this.engine.unlock();
  }

  touch(): void {
    this.k.touch();
  }
  swap(): void {
    this.k.swap();
  }
  invalid(): void {
    this.k.invalid();
  }
  match(cascade: number, size = 3, colors: number[] = [], pan = 0): void {
    this.k.match(cascade, size, colors, pan);
  }
  land(strength: number, pan = 0): void {
    if (settings.audio === 'A') this.a.land(strength);
    else this.b.land(strength, pan);
  }
  create(special: Special = 'none'): void {
    if (settings.audio === 'A') this.a.create();
    else this.b.create(special);
  }
  rocket(delay = 0): void {
    this.k.rocket(delay);
  }
  bomb(delay = 0): void {
    this.k.bomb(delay);
  }
  propeller(delay = 0): void {
    this.k.propeller(delay);
  }
  light(delay = 0): void {
    this.k.light(delay);
  }
  beam(i: number, total: number): void {
    this.k.beam(i, total);
  }
  zip(i: number, pan = 0): void {
    if (settings.audio === 'B') this.b.zip(i, pan);
  }
  chord(pan = 0): void {
    if (settings.audio === 'B') this.b.chord(pan);
  }
  combo(tier: Tier): void {
    if (settings.audio === 'A') return this.a.combo(tier);
    // Optional: land the stinger on the next 16th note (never later than the limit).
    const Q = FEEL.audio;
    const wait = Q.quantize ? this.musicB.toGrid(4) : 0;
    this.b.combo(tier, wait <= Q.maxQuantizeDelay ? wait : 0);
  }
  convert(): void {
    this.k.convert();
  }
  /** Phase C sounds exist only in the current palette (they play with either A/B set). */
  tool(kind: 'hammer' | 'arrow' | 'cannon' | 'shuffle', pan = 0, strike = 0.2): void {
    this.b.tool(kind, pan, strike);
  }
  aim(on: boolean): void {
    this.b.aim(on);
  }
  gift(): void {
    this.b.gift();
  }
  almost(): void {
    this.b.almost();
  }
  pathDraw(): void {
    this.b.pathDraw();
  }
  lessonDone(): void {
    this.b.lessonDone();
  }
  levelUnlock(): void {
    this.b.levelUnlock();
  }
  extraMoves(): void {
    this.b.extraMoves();
  }
  crack(delay = 0, broke = false): void {
    if (settings.audio === 'A') this.a.crack(delay);
    else this.b.crack(delay, broke);
  }
  chestOpen(): void {
    this.k.chestOpen();
  }
  ice(delay = 0, final = true): void {
    if (settings.audio === 'A') this.a.ice(delay);
    else this.b.ice(delay, final);
  }
  grass(delay = 0): void {
    this.k.grass(delay);
  }
  carpet(delay = 0): void {
    this.k.carpet(delay);
  }
  coin(delay = 0): void {
    this.k.coin(delay);
  }
  collect(): void {
    this.k.collect();
  }
  goalTick(): void {
    this.k.goalTick();
  }
  goalDone(): void {
    this.k.goalDone();
  }
  star(i: number): void {
    this.k.star(i);
  }
  win(): void {
    this.k.win();
  }
  lose(): void {
    this.k.lose();
  }
  firework(): void {
    this.k.firework();
  }
  click(): void {
    this.k.click();
  }
  popup(open: boolean): void {
    this.k.popup(open);
  }
  build(): void {
    this.k.build();
  }

  /** A short buzz on phones for big moments (respects the vibration setting). */
  buzz(ms: number): void {
    settings.vibrate(ms);
  }

  /** Lowers the music for a moment. */
  duck(depth: number, seconds: number): void {
    this.engine.duck(depth, seconds);
  }

  /** A quick low-pass dip on the music during hit-stop impacts (Phase B). */
  impact(seconds: number): void {
    if (settings.audio === 'B') this.engine.dip(seconds + 0.08);
  }

  /** Switches the background track (crossfades in Phase B; null stops it). */
  music(song: Song | null): void {
    this.song = song;
    if (settings.audio === 'A') {
      this.musicB.play(null);
      this.musicA.play(song);
    } else {
      this.musicA.play(null);
      this.musicB.play(song);
    }
  }

  /** Feeds the adaptive level music: cascade energy and last-moves tension (0-1). */
  musicLayers(energy: number, tension: number): void {
    if (settings.audio === 'B') this.musicB.setLayers(energy, tension);
  }

  /** Every sound effect by name, for the debug sound board. */
  catalog(): [string, () => void][] {
    return [
      ['touch', () => this.touch()],
      ['swap', () => this.swap()],
      ['invalid', () => this.invalid()],
      ['match ×1', () => this.match(0, 3, [0])],
      ['match mixed', () => this.match(1, 3, [0, 3, 4])],
      ['match (4+)', () => this.match(1, 4, [2])],
      ['land', () => this.land(0.7)],
      ['create rocket', () => this.create('rocketH')],
      ['create bomb', () => this.create('bomb')],
      ['create propeller', () => this.create('propeller')],
      ['create light', () => this.create('light')],
      ['rocket', () => this.rocket()],
      ['bomb', () => this.bomb()],
      ['propeller', () => this.propeller()],
      ['light ball', () => this.light()],
      ['beam', () => this.beam(4, 12)],
      ['rocket zip', () => this.zip(3)],
      ['light ball chord', () => this.chord()],
      ['combo small', () => this.combo('small')],
      ['combo medium', () => this.combo('medium')],
      ['combo big', () => this.combo('big')],
      ['combo huge', () => this.combo('huge')],
      ['convert', () => this.convert()],
      ['booster hammer', () => this.tool('hammer')],
      ['booster arrow', () => this.tool('arrow')],
      ['booster cannon', () => this.tool('cannon')],
      ['booster shuffle', () => this.tool('shuffle')],
      ['aim on', () => this.aim(true)],
      ['aim off', () => this.aim(false)],
      ['booster gift', () => this.gift()],
      ['out of moves (almost)', () => this.almost()],
      ['extra moves', () => this.extraMoves()],
      ['map road draws', () => this.pathDraw()],
      ['map level unlock', () => this.levelUnlock()],
      ['tutorial done', () => this.lessonDone()],
      ['crate hit', () => this.crack()],
      ['crate break', () => this.crack(0, true)],
      ['chest open', () => this.chestOpen()],
      ['ice crack', () => this.ice(0, false)],
      ['ice shatter', () => this.ice(0, true)],
      ['grass', () => this.grass()],
      ['carpet', () => this.carpet()],
      ['coin', () => this.coin()],
      ['egg collect', () => this.collect()],
      ['goal tick', () => this.goalTick()],
      ['goal done', () => this.goalDone()],
      ['star 1', () => this.star(0)],
      ['star 2', () => this.star(1)],
      ['star 3', () => this.star(2)],
      ['firework', () => this.firework()],
      ['win', () => this.win()],
      ['lose', () => this.lose()],
      ['click', () => this.click()],
      ['popup open', () => this.popup(true)],
      ['popup close', () => this.popup(false)],
      ['build', () => this.build()],
    ];
  }

  /** Plays a cascade of [n] chain steps, the way a long chain sounds in play. */
  cascadeDemo(n: number): void {
    const colors = [[0], [3], [1, 4], [2], [5, 0], [3], [4, 1], [2, 5]];
    for (let i = 0; i < n; i++) setTimeout(() => this.match(i, 3, colors[i % colors.length]), i * 380);
  }
}
