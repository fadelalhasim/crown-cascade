import 'tile.dart';

/// One grid slot and the obstacles on it.
class Cell {
  Cell({required this.playable, this.box = 0, this.grass = false, this.locked = false, this.exit = false});

  /// False for holes that shape the level: no tile ever sits there, but
  /// falling tiles pass through.
  final bool playable;

  /// Layers left on a box. A cell with a box holds no tile; the box never
  /// falls and stops tiles from falling through it.
  int box;

  /// Grass under the tile, removed when that tile is cleared.
  bool grass;

  /// Ice on the tile: it can't be swapped or fall, and the next hit only
  /// breaks the ice.
  bool locked;

  /// Items reaching this cell are collected.
  bool exit;

  Tile? tile;

  bool get hasBox => box > 0;

  /// Whether falling tiles are stopped here (a box, or a locked tile).
  bool get blocks => box > 0 || (locked && tile != null);

  /// Whether this cell's tile may move (swap or fall).
  bool get tileMovable => tile != null && !locked;

  Cell copy() => Cell(playable: playable, box: box, grass: grass, locked: locked, exit: exit)..tile = tile?.copy();
}
