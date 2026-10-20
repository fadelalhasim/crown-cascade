import type { Board, Pos, Special } from './board';

/**
 * The move to suggest after a few idle seconds. Pure and deterministic: it
 * reads the board through its public API (trial swaps are always undone) and
 * breaks ties by scan order, so the same board always gets the same hint.
 *
 * Preference, best first:
 *   1. swapping two specials (a combo),
 *   2. a match that creates a special (light > bomb > propeller > rocket),
 *   3. tapping a special already on the board,
 *   4. the match that does most for the goals (eggs, crates, grass, carpet,
 *      goal colors), then the biggest match.
 *
 * A tap is returned as [p, p].
 */
export function chooseHint(board: Board): [Pos, Pos] | null {
  let best: [Pos, Pos] | null = null;
  let bestScore = -1;
  const consider = (a: Pos, b: Pos, score: number) => {
    if (score > bestScore) {
      best = [a, b];
      bestScore = score;
    }
  };
  for (let r = 0; r < board.rows; r++) {
    for (let c = 0; c < board.cols; c++) {
      const t = board.cells[r][c].tile;
      if (t && t.special !== 'none' && !t.item && board.cells[r][c].ice === 0) consider([r, c], [r, c], 250 + SPECIAL_RANK[t.special]);
      for (const [dr, dc] of RIGHT_DOWN) {
        const a: Pos = [r, c];
        const b: Pos = [r + dr, c + dc];
        if (!board.inside(b[0], b[1]) || !board.canSwap(a, b)) continue;
        const score = swapScore(board, a, b);
        if (score >= 0) consider(a, b, score);
      }
    }
  }
  return best;
}

const RIGHT_DOWN: Pos[] = [
  [0, 1],
  [1, 0],
];

const SPECIAL_RANK: Record<Special, number> = { none: 0, rocketH: 2, rocketV: 2, propeller: 3, bomb: 4, light: 5 };

/** Score of swapping a and b, or -1 if the swap is not a valid move. */
function swapScore(board: Board, a: Pos, b: Pos): number {
  const ta = board.tileAt(a);
  const tb = board.tileAt(b);
  if (!ta || !tb) return -1;
  const sa = ta.special !== 'none';
  const sb = tb.special !== 'none';
  if (sa && sb) return 1000 + SPECIAL_RANK[ta.special] + SPECIAL_RANK[tb.special];
  // Swapping a special with a plain tile fires it: as good as tapping it.
  if (sa || sb) return 240 + SPECIAL_RANK[sa ? ta.special : tb.special];
  board.swap(a, b);
  try {
    const groups = board.findGroups([a, b]);
    if (!groups.length) return -1;
    let score = 0;
    let created = 0;
    for (const g of groups) {
      score += g.cells.length;
      if (g.special !== 'none') created = Math.max(created, 300 + SPECIAL_RANK[g.special] * 20);
      score += goalValue(board, g.cells, g.color);
    }
    return created + score;
  } finally {
    board.swap(a, b);
  }
}

/** How much clearing these cells helps the goals still open. */
function goalValue(board: Board, cells: Pos[], color: number): number {
  let v = 0;
  const near = new Set<number>();
  for (const g of board.goals) {
    if (g.remaining <= 0) continue;
    switch (g.type) {
      case 'color':
        if (g.color === color) v += 3 * cells.length;
        break;
      case 'items':
        // Clearing under a golden egg lets it drop toward the exit.
        for (const [r, c] of cells) for (let rr = r - 1; rr >= 0; rr--) if (board.cells[rr][c].tile?.item) v += 10;
        break;
      case 'box':
        for (const [r, c] of cells) {
          for (const [dr, dc] of NEIGHBORS) {
            const rr = r + dr;
            const cc = c + dc;
            if (board.inside(rr, cc) && board.cells[rr][cc].box > 0) near.add(rr * 64 + cc);
          }
        }
        break;
      case 'grass':
        for (const [r, c] of cells) if (board.cells[r][c].grass) v += 4;
        break;
      case 'carpet':
        if (cells.some(([r, c]) => board.cells[r][c].carpet)) for (const [r, c] of cells) if (!board.cells[r][c].carpet) v += 3;
        break;
    }
  }
  return v + near.size * 5;
}

const NEIGHBORS: Pos[] = [
  [0, 1],
  [1, 0],
  [0, -1],
  [-1, 0],
];
