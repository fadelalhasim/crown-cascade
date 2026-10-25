import { describe, expect, it, vi } from 'vitest';
import type { Sfx } from '../src/audio';
import { Game, type GameUI } from '../src/game';
import { getLevel } from '../src/levels';
import type { PlayHooks, Renderer } from '../src/render';
import { Rng } from '../src/rng';
import type { MoveEvent } from '../src/turn';
import { settings } from '../src/feel/settings';
import { FEEL } from '../src/feel/feelConfig';

const sfx = new Proxy({}, { get: () => () => {} }) as Sfx;

describe('lifecycle: a win is safe before its bonus plays', () => {
  it('commits the win (with its stars) before the bonus, then shows it with the same stars', async () => {
    const order: string[] = [];
    let committed = -1;
    let shown = -1;
    let releaseBonus: () => void = () => {};
    const view = {
      setBoard() {},
      hint: null,
      selected: null,
      bigText() {},
      celebrate() {},
      wait: async () => {},
      skip() {},
      async play(events: MoveEvent[], hooks: PlayHooks = {}) {
        order.push('bonus starts');
        // The bonus is still playing when the app could be closed.
        await new Promise<void>((res) => (releaseBonus = res));
        for (const e of events) if (e.type === 'pass') hooks.pass?.(e);
      },
    } as unknown as Renderer;
    const ui: GameUI = {
      hud() {},
      boosterUsed() {},
      chest() {},
      lose() {},
      commitWin: (_g, s) => (order.push('commit'), (committed = s)),
      win: (_g, s) => (order.push('win'), (shown = s)),
    };
    const g = new Game(getLevel(3), view, sfx, ui, [], new Rng(5));
    for (const goal of g.board.goals) goal.remaining = 0;
    g.moves = 9;
    const done = (g as unknown as { victory(): Promise<void> }).victory();
    await Promise.resolve();
    await Promise.resolve();
    expect(order).toEqual(['commit', 'bonus starts']);
    expect(committed).toBeGreaterThan(0);
    releaseBonus();
    await done;
    expect(order).toEqual(['commit', 'bonus starts', 'win']);
    expect(shown).toBe(committed);
  });

  it('the sandbox never commits wins', async () => {
    const commit = vi.fn();
    const view = { setBoard() {}, bigText() {}, celebrate() {}, wait: async () => {}, play: async () => {} } as unknown as Renderer;
    const g = new Game(getLevel(3), view, sfx, { hud() {}, boosterUsed() {}, chest() {}, lose() {}, win() {}, commitWin: commit }, [], new Rng(5));
    g.sandbox = true;
    await (g as unknown as { victory(): Promise<void> }).victory();
    expect(commit).not.toHaveBeenCalled();
  });
});

describe('haptics are rate-limited', () => {
  it('a new pattern waits until the last one (plus a short gap) has played', () => {
    const calls: unknown[] = [];
    const nav = globalThis.navigator as unknown as Record<string, unknown>;
    const had = Object.getOwnPropertyDescriptor(nav, 'vibrate');
    Object.defineProperty(nav, 'vibrate', { value: (p: unknown) => (calls.push(p), true), configurable: true });
    // Start the fake clock after anything earlier tests vibrated with the real one.
    let now = performance.now() + 60_000;
    const spy = vi.spyOn(performance, 'now').mockImplementation(() => now);
    settings.vibration = true;
    settings.vibrate([20, 40, 30]); // 90 ms
    settings.vibrate(25); // too soon: skipped
    now += 90 + FEEL.haptics.minGap - 1;
    settings.vibrate(25); // still too soon
    now += 2;
    settings.vibrate(25);
    expect(calls).toEqual([[20, 40, 30], 25]);
    settings.vibration = false;
    now += 1000;
    settings.vibrate(25);
    expect(calls.length).toBe(2);
    settings.vibration = true;
    spy.mockRestore();
    if (had) Object.defineProperty(nav, 'vibrate', had);
    else delete nav.vibrate;
  });
});
