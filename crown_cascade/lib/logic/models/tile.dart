/// Booster kinds a tile can carry.
enum SpecialType {
  none,

  /// Clears its whole row. Made by a horizontal line of 4.
  rocketH,

  /// Clears its whole column. Made by a vertical line of 4.
  rocketV,

  /// Clears the 3x3 area around it. Made by an L or T shape.
  bomb,

  /// Hits its 4 neighbors, then flies to a target. Made by a 2x2 square.
  propeller,

  /// Colorless; clears every tile of one color. Made by a line of 5.
  rainbow;

  bool get isRocket => this == rocketH || this == rocketV;
}

/// A piece on the board. [id] is stable for the tile's whole life so the view
/// can follow it while the logic moves it around.
///
/// Rockets, bombs and propellers keep the [color] of the match that made them
/// and still match with that color; a rainbow ball has color -1. Items
/// (collectibles) have no color: they fall and swap like tiles but never
/// match and are immune to boosters.
class Tile {
  Tile({required this.id, required this.color, this.special = SpecialType.none, this.isItem = false});

  final int id;
  int color;
  SpecialType special;
  final bool isItem;

  /// A plain colored tile (not a booster, not an item).
  bool get isNormal => special == SpecialType.none && !isItem;
  bool get isSpecial => special != SpecialType.none;

  /// Whether the tile takes part in color matches.
  bool get matchable => !isItem && special != SpecialType.rainbow && color >= 0;

  Tile copy() => Tile(id: id, color: color, special: special, isItem: isItem);
}
