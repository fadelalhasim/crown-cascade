import { describe, expect, it } from 'vitest';
import { drawnText, installFakeDom } from './helpers/fakeDom';
import { Board, type Pos } from '../src/board';
import { getLevel } from '../src/levels';
import { Renderer } from '../src/render';
import { Rng } from '../src/rng';
import { resolveBonus, resolveSwap } from '../src/turn';

function swaps(b: Board): [Pos, Pos][] {
  const out: [Pos, Pos][] = [];
  for (let r = 0; r < b.rows; r++) {
    for (let c = 0; c < b.cols; c++) {
      for (const n of [[r, c + 1], [r + 1, c]] as Pos[]) if (b.canSwap([r, c], n)) out.push([[r, c], n]);
    }
  }
  return out;
}

/** Steps the renderer until a playback promise settles. */
async function playOut(view: Renderer, p: Promise<void>): Promise<void> {
  let done = false;
  void p.then(() => (done = true));
  for (let k = 0; k < 20000 && !done; k++) {
    view.frame(1 / 60);
    await Promise.resolve();
    await Promise.resolve();
  }
  expect(done).toBe(true);
}

describe('presentation', () => {
  it('no words appear on the board during play (only numbers float up)', { timeout: 30000 }, async () => {
    const canvas = installFakeDom();
    const view = new Renderer(canvas);
    for (const id of [5, 14, 26, 38]) {
      const b = new Board(getLevel(id), new Rng(id));
      b.placeBoosters(['rocketH', 'bomb', 'light', 'propeller']);
      view.setBoard(b);
      drawnText.length = 0;
      const rng = new Rng(id * 7);
      for (let move = 0; move < 30; move++) {
        const list = swaps(b);
        if (!list.length) break;
        const [a, to] = list[rng.int(list.length)];
        const res = resolveSwap(b, a, to)!;
        await playOut(view, view.play(res.events));
        // Let the floats and effects finish too.
        for (let k = 0; k < 60; k++) view.frame(1 / 60);
      }
      expect(view.bannersShown).toBe(0);
      // Floating scores are digits, chest coins "+15 🪙", and ★ is drawn inside the coin sprite. No words.
      for (const t of drawnText) expect(t, `level ${id}`).toMatch(/^[+\d 🪙★]+$/u);
    }
  });

  it('presentation variation is deterministic: the same moves get the same fall timings', async () => {
    const record = async (): Promise<string[]> => {
      const canvas = installFakeDom();
      const view = new Renderer(canvas);
      const log: string[] = [];
      const raw = view as unknown as { startFall: (v: { id: number; wait: number; grav: number }, c: number, r: number, w: number) => void };
      const orig = raw.startFall.bind(view);
      raw.startFall = (v, c, r, w) => {
        orig(v, c, r, w);
        log.push(`${v.id}:${c},${r}:${v.wait.toFixed(5)}:${v.grav.toFixed(5)}`);
      };
      const b = new Board(getLevel(12), new Rng(77));
      view.setBoard(b);
      const rng = new Rng(5);
      for (let move = 0; move < 8; move++) {
        const list = swaps(b);
        if (!list.length) break;
        const [a, to] = list[rng.int(list.length)];
        await playOut(view, view.play(resolveSwap(b, a, to)!.events));
      }
      return log;
    };
    const first = await record();
    const second = await record();
    expect(first.length).toBeGreaterThan(50);
    expect(second).toEqual(first);
    // And it really varies: not every tile falls with the same gravity.
    expect(new Set(first.map((l) => l.split(':')[3])).size).toBeGreaterThan(10);
  });

  it('the only banner is "Level complete!" after the goals are done', async () => {
    const canvas = installFakeDom();
    const view = new Renderer(canvas);
    const b = new Board(getLevel(3), new Rng(3));
    view.setBoard(b);
    view.bigText('اكتمل المستوى!', '#fff', '#000', 1, 1);
    await playOut(view, view.play(resolveBonus(b, 5).events));
    expect(view.bannersShown).toBe(1);
  });
});
