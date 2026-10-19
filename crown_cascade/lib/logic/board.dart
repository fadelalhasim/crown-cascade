import 'dart:math';

import 'level/level_definition.dart';
import 'match_finder.dart';
import 'models/board_config.dart';
import 'models/cell.dart';
import 'models/pos.dart';
import 'models/tile.dart';

/// A swap the player could make.
class Move {
  const Move(this.a, this.b);

  final Pos a;
  final Pos b;

  @override
  String toString() => '$a<->$b';
}

/// The grid, its obstacles and its tiles. Pure Dart: no Flutter or Flame, so
/// it is fully unit-testable. Turn flow lives in `turn_resolver.dart`.
class Board {
  Board._(this.rows, this.cols, this.colorCount, this.cells, this.rng);

  /// A plain board with no obstacles, no ready-made matches and at least one
  /// valid move.
  factory Board.generate(BoardConfig config, {int? seed}) {
    final cells = List.generate(
      config.rows,
      (r) => List.generate(config.cols, (c) => Cell(playable: config.isPlayable(r, c))),
    );
    final board = Board._(config.rows, config.cols, config.colorCount, cells, Random(seed));
    board._setDefaultExits();
    board._fill(const {}, const {});
    return board;
  }

  /// The starting board of a level: obstacles from the level file, the
  /// requested starting tiles, and random colors elsewhere that make no match.
  factory Board.fromLevel(LevelDefinition level, {int? seed}) {
    final cells = List.generate(
      level.rows,
      (r) => List.generate(level.cols, (c) {
        final p = Pos(r, c);
        return Cell(
          playable: level.isPlayable(p),
          box: level.boxes[p] ?? 0,
          grass: level.grass.contains(p),
          locked: level.ice.contains(p),
          exit: level.exits.contains(p),
        );
      }),
    );
    final board = Board._(level.rows, level.cols, level.colors, cells, Random(seed))..pendingItems = level.itemSpawns;
    if (level.exits.isEmpty) board._setDefaultExits();
    board._fill(level.startTiles, level.items);
    return board;
  }

  /// Builds an exact board, mainly for tests. Per character:
  /// - a digit is a plain tile of that color, '#' a hole, '_' an empty cell;
  /// - 'H' 'V' 'B' 'P' are a horizontal rocket, vertical rocket, bomb and
  ///   propeller of color 9 (which nothing else matches), 'R' a rainbow ball;
  /// - lowercase 'h' 'v' 'b' 'p' are the same boosters in color 5;
  /// - '*' is an item.
  /// The lowest cell of each column is an exit. Set obstacles on [cells].
  factory Board.fromRows(List<String> pattern, {int colorCount = 6, int seed = 1}) {
    final cells = List.generate(
      pattern.length,
      (r) => List.generate(pattern[r].length, (c) => Cell(playable: pattern[r][c] != '#')),
    );
    final board = Board._(pattern.length, pattern.first.length, colorCount, cells, Random(seed));
    board._setDefaultExits();
    for (var r = 0; r < board.rows; r++) {
      for (var c = 0; c < board.cols; c++) {
        final ch = pattern[r][c];
        final digit = int.tryParse(ch);
        if (digit != null) {
          cells[r][c].tile = board.newTile(digit);
        } else if (ch == 'R') {
          cells[r][c].tile = board.newTile(-1, SpecialType.rainbow);
        } else if (ch == '*') {
          cells[r][c].tile = board.newItem();
        } else if (_letters.containsKey(ch.toUpperCase())) {
          cells[r][c].tile = board.newTile(ch == ch.toUpperCase() ? 9 : 5, _letters[ch.toUpperCase()]!);
        }
      }
    }
    return board;
  }

  static const _letters = {
    'H': SpecialType.rocketH,
    'V': SpecialType.rocketV,
    'B': SpecialType.bomb,
    'P': SpecialType.propeller,
  };

  final int rows;
  final int cols;
  final int colorCount;
  final List<List<Cell>> cells;

  /// Shared randomness for refills, shuffles and propeller targets, so a
  /// seeded board replays identically.
  final Random rng;
  int _nextId = 1;

  /// Items still to drop in from the top.
  int pendingItems = 0;

  /// At most this many items are on the board at once.
  static const maxItemsOnBoard = 2;

  /// Chance that a refilled tile is an item while some are pending.
  static const itemSpawnChance = 0.12;

  /// A deep copy with its own randomness, for simulating moves (the bot).
  Board copy({int? seed}) {
    final b = Board._(rows, cols, colorCount, [
      for (final row in cells) [for (final cell in row) cell.copy()],
    ], Random(seed ?? rng.nextInt(1 << 31)));
    b._nextId = _nextId;
    b.pendingItems = pendingItems;
    return b;
  }

  // ------------------------------------------------------------- access

  bool inBounds(Pos p) => p.r >= 0 && p.c >= 0 && p.r < rows && p.c < cols;

  Cell cellAt(Pos p) => cells[p.r][p.c];

  Tile? tileAt(Pos p) => inBounds(p) ? cells[p.r][p.c].tile : null;

  /// Match color of the tile at (r, c), or -1 if it can't match (no tile,
  /// hole, item or rainbow ball).
  int colorAt(int r, int c) {
    if (r < 0 || c < 0 || r >= rows || c >= cols) return -1;
    final t = cells[r][c].tile;
    return t != null && t.matchable ? t.color : -1;
  }

  Iterable<Pos> get positions sync* {
    for (var r = 0; r < rows; r++) {
      for (var c = 0; c < cols; c++) {
        yield Pos(r, c);
      }
    }
  }

  Iterable<(Pos, Tile)> get tiles sync* {
    for (final p in positions) {
      final t = tileAt(p);
      if (t != null) yield (p, t);
    }
  }

  int get itemsOnBoard => tiles.where((e) => e.$2.isItem).length;

  Tile newTile(int color, [SpecialType special = SpecialType.none]) =>
      Tile(id: _nextId++, color: color, special: special);

  Tile newItem() => Tile(id: _nextId++, color: -1, isItem: true);

  int randomColor() => rng.nextInt(colorCount);

  /// A new tile entering from the top: usually a random color, sometimes a
  /// pending item. [itemsOnBoard] counts the items already in play.
  Tile spawnTile(int itemsOnBoard) {
    if (pendingItems > 0 && itemsOnBoard < maxItemsOnBoard && rng.nextDouble() < itemSpawnChance) {
      pendingItems--;
      return newItem();
    }
    return newTile(randomColor());
  }

  /// Turns the tile at [p] into a booster, keeping its color (rainbow balls
  /// lose it). Used by the debug board and tests.
  void placeSpecial(Pos p, SpecialType special) {
    final t = tileAt(p)!;
    t.special = special;
    if (special == SpecialType.rainbow) t.color = -1;
  }

  // ------------------------------------------------------------- moves

  /// Both cells hold tiles that are free to move (not iced).
  bool canSwap(Pos a, Pos b) =>
      a.isAdjacent(b) && inBounds(a) && inBounds(b) && cellAt(a).tileMovable && cellAt(b).tileMovable;

  void swap(Pos a, Pos b) {
    final ca = cellAt(a);
    final cb = cellAt(b);
    final t = ca.tile;
    ca.tile = cb.tile;
    cb.tile = t;
  }

  /// Call with the tiles already swapped: two boosters always combine, a
  /// rainbow ball takes any colored tile, anything else needs a match.
  bool isValidSwapResult(Pos a, Pos b) {
    final ta = tileAt(a)!;
    final tb = tileAt(b)!;
    if (ta.isSpecial && tb.isSpecial) return true;
    if ((ta.special == SpecialType.rainbow && !tb.isItem) || (tb.special == SpecialType.rainbow && !ta.isItem)) {
      return true;
    }
    return hasMatchAt(a) || hasMatchAt(b);
  }

  /// Whether the tile at [p] is part of a line of 3+ or a 2x2 square.
  bool hasMatchAt(Pos p) {
    final color = colorAt(p.r, p.c);
    if (color < 0) return false;
    bool same(int r, int c) => colorAt(r, c) == color;
    int run(int dr, int dc) {
      var n = 0;
      var r = p.r + dr;
      var c = p.c + dc;
      while (same(r, c)) {
        n++;
        r += dr;
        c += dc;
      }
      return n;
    }

    if (run(0, -1) + run(0, 1) >= 2 || run(-1, 0) + run(1, 0) >= 2) return true;
    for (final dr in const [-1, 1]) {
      for (final dc in const [-1, 1]) {
        if (same(p.r + dr, p.c) && same(p.r, p.c + dc) && same(p.r + dr, p.c + dc)) return true;
      }
    }
    return false;
  }

  List<Move> findValidMoves() {
    final moves = <Move>[];
    for (final a in positions) {
      for (final b in [Pos(a.r, a.c + 1), Pos(a.r + 1, a.c)]) {
        if (!canSwap(a, b)) continue;
        swap(a, b);
        final ok = isValidSwapResult(a, b);
        swap(a, b);
        if (ok) moves.add(Move(a, b));
      }
    }
    return moves;
  }

  bool get hasValidMove => findValidMoves().isNotEmpty;

  /// A move to suggest, preferring the ones that make bigger matches.
  Move? findHint() {
    Move? best;
    var bestScore = -1;
    for (final m in findValidMoves()) {
      swap(m.a, m.b);
      final groups = findMatches(this).where((g) => g.cells.contains(m.a) || g.cells.contains(m.b));
      final score =
          groups.fold<int>(0, (s, g) => s + g.cells.length) +
          (tileAt(m.a)!.isSpecial ? 10 : 0) +
          (tileAt(m.b)!.isSpecial ? 10 : 0);
      swap(m.a, m.b);
      if (score > bestScore) {
        best = m;
        bestScore = score;
      }
    }
    return best;
  }

  // ------------------------------------------------------------- items

  /// Removes every item standing on an exit and returns where they were.
  List<(int, Pos)> collectItems() {
    final collected = <(int, Pos)>[];
    for (final p in positions) {
      final cell = cellAt(p);
      final t = cell.tile;
      if (cell.exit && t != null && t.isItem) {
        collected.add((t.id, p));
        cell.tile = null;
      }
    }
    return collected;
  }

  /// Without explicit exits, the lowest non-hole cell of each column is one.
  void _setDefaultExits() {
    for (var c = 0; c < cols; c++) {
      for (var r = rows - 1; r >= 0; r--) {
        if (cells[r][c].playable) {
          cells[r][c].exit = true;
          break;
        }
      }
    }
  }

  // ------------------------------------------------------------- setup

  void _fill(Map<Pos, StartTile> fixed, Set<Pos> items) {
    for (var attempt = 0; attempt < 100; attempt++) {
      for (final p in positions) {
        final cell = cellAt(p);
        cell.tile = null;
        if (!cell.playable || cell.hasBox) continue;
        if (items.contains(p)) {
          cell.tile = newItem();
          continue;
        }
        final start = fixed[p];
        final special = start?.special ?? SpecialType.none;
        if (special == SpecialType.rainbow) {
          cell.tile = newTile(-1, special);
        } else {
          cell.tile = newTile(start?.color ?? _pickSafeColor(p.r, p.c), special);
        }
      }
      if (findMatches(this).isEmpty && hasValidMove) return;
    }
  }

  /// A color that completes no line or square with the tiles to the left or
  /// above, which are the only ones already placed when filling row by row.
  int _pickSafeColor(int r, int c) {
    final options = List.generate(colorCount, (i) => i)..shuffle(rng);
    for (final color in options) {
      bool same(int rr, int cc) => colorAt(rr, cc) == color;
      final row = same(r, c - 1) && same(r, c - 2);
      final col = same(r - 1, c) && same(r - 2, c);
      final square = same(r, c - 1) && same(r - 1, c) && same(r - 1, c - 1);
      if (!row && !col && !square) return color;
    }
    return options.first;
  }

  /// Rearranges the plain, unlocked tiles (boosters, items and iced tiles stay
  /// put) so the board has at least one valid move. Normally it also leaves
  /// no ready-made match; on boards too small or uniform for that, it
  /// recolors and finally forces a move, and the caller resolves whatever
  /// matches that leaves.
  void shuffle() {
    final spots = <Pos>[];
    final plain = <Tile>[];
    for (final (p, t) in tiles) {
      if (t.isNormal && !cellAt(p).locked) {
        spots.add(p);
        plain.add(t);
      }
    }
    for (var attempt = 0; attempt < 200; attempt++) {
      plain.shuffle(rng);
      for (var i = 0; i < spots.length; i++) {
        cellAt(spots[i]).tile = plain[i];
      }
      if (findMatches(this).isEmpty && hasValidMove) return;
    }
    for (var attempt = 0; attempt < 100; attempt++) {
      for (final p in spots) {
        tileAt(p)!.color = _pickSafeColor(p.r, p.c);
      }
      if (findMatches(this).isEmpty && hasValidMove) return;
    }
    if (!hasValidMove) _forceMove();
  }

  /// Last resort: paints colors so that one swap makes a line of three.
  void _forceMove() {
    bool plainAt(Pos p) => inBounds(p) && (tileAt(p)?.isNormal ?? false) && !cellAt(p).locked;
    for (final p in positions) {
      // X X Y        swapping Y with the X below it makes X X X.
      //     X
      for (final (step, side) in const [((0, 1), (1, 0)), ((1, 0), (0, 1))]) {
        final a = p;
        final b = Pos(p.r + step.$1, p.c + step.$2);
        final c = Pos(p.r + 2 * step.$1, p.c + 2 * step.$2);
        final d = Pos(c.r + side.$1, c.c + side.$2);
        if (![a, b, c, d].every(plainAt)) continue;
        final x = tileAt(a)!.color;
        tileAt(b)!.color = x;
        tileAt(d)!.color = x;
        if (tileAt(c)!.color == x) tileAt(c)!.color = (x + 1) % colorCount;
        return;
      }
    }
  }
}
