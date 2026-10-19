import 'board.dart';
import 'models/pos.dart';
import 'models/tile.dart';

/// An existing tile dropping from [from] to [to]. [path] lists every cell it
/// passes through in order (straight drops and diagonal slides), starting
/// with [from] and ending with [to].
class TileFall {
  TileFall(this.tileId, this.from, this.to, [List<Pos>? path]) : path = path ?? [from, to];

  final int tileId;
  final Pos from;
  Pos to;
  final List<Pos> path;
}

/// A new tile entering from above the board. [startRow] is negative: -1 is
/// just above the top row, -2 above that, and so on. [path] starts at
/// (startRow, column) and ends at [to].
class TileSpawn {
  TileSpawn(this.tile, this.to, this.startRow, [List<Pos>? path]) : path = path ?? [Pos(startRow, to.c), to];

  final Tile tile;
  Pos to;
  final int startRow;
  final List<Pos> path;
}

class GravityResult {
  const GravityResult(this.falls, this.spawns);

  final List<TileFall> falls;
  final List<TileSpawn> spawns;

  bool get isEmpty => falls.isEmpty && spawns.isEmpty;
}

/// Fills every empty playable cell. Tiles fall straight down through holes;
/// boxes and iced tiles stop them. Cells under such a blocker are then filled
/// by sliding a tile in diagonally from the row above, one at a time, with
/// straight drops re-run after each slide. Columns open to the top refill
/// with new tiles (and pending items). The loop always ends: every move takes
/// a tile one row lower or fills an empty cell.
GravityResult applyGravity(Board board) {
  final falls = <int, TileFall>{};
  final spawns = <int, TileSpawn>{};
  final spawnedPerColumn = List<int>.filled(board.cols, 0);
  var items = board.itemsOnBoard;

  void moveTile(Pos from, Pos to) {
    final fromCell = board.cellAt(from);
    final tile = fromCell.tile!;
    fromCell.tile = null;
    board.cellAt(to).tile = tile;
    final spawn = spawns[tile.id];
    if (spawn != null) {
      spawn
        ..to = to
        ..path.add(to);
      return;
    }
    final fall = falls[tile.id];
    if (fall != null) {
      fall
        ..to = to
        ..path.add(to);
    } else {
      falls[tile.id] = TileFall(tile.id, from, to);
    }
  }

  bool dropStraight() {
    var moved = false;
    for (var c = 0; c < board.cols; c++) {
      for (var r = board.rows - 1; r >= 0; r--) {
        final cell = board.cells[r][c];
        if (!cell.playable || cell.hasBox || cell.tile != null) continue;
        var above = r - 1;
        while (above >= 0) {
          final a = board.cells[above][c];
          if (!a.playable || (!a.hasBox && a.tile == null)) {
            above--;
          } else {
            break;
          }
        }
        if (above < 0) {
          final tile = board.spawnTile(items);
          if (tile.isItem) items++;
          cell.tile = tile;
          spawnedPerColumn[c]++;
          spawns[tile.id] = TileSpawn(tile, Pos(r, c), -spawnedPerColumn[c]);
          moved = true;
        } else if (!board.cells[above][c].blocks) {
          moveTile(Pos(above, c), Pos(r, c));
          moved = true;
        }
      }
    }
    return moved;
  }

  /// Slides one tile from up-left or up-right into an empty cell that straight
  /// drops can't reach. Lower cells go first.
  bool slideOne() {
    for (var r = board.rows - 1; r >= 1; r--) {
      for (var c = 0; c < board.cols; c++) {
        final cell = board.cells[r][c];
        if (!cell.playable || cell.hasBox || cell.tile != null) continue;
        for (final dc in const [-1, 1]) {
          final src = Pos(r - 1, c + dc);
          if (!board.inBounds(src)) continue;
          final s = board.cellAt(src);
          if (s.tileMovable && !s.hasBox) {
            moveTile(src, Pos(r, c));
            return true;
          }
        }
      }
    }
    return false;
  }

  for (var guard = 0; guard < 10000; guard++) {
    if (dropStraight()) continue;
    if (!slideOne()) break;
  }
  return GravityResult(falls.values.toList(), spawns.values.toList());
}
