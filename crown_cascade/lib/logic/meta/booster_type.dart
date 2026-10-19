/// Boosters the player owns and spends.
enum BoosterType {
  /// Pre-level: a rocket placed on the board at the start.
  rocket(preLevel: true),

  /// Pre-level: a bomb placed on the board at the start.
  bomb(preLevel: true),

  /// Pre-level: a rainbow ball placed on the board at the start.
  rainbow(preLevel: true),

  /// In-level: destroys one tile or one obstacle layer.
  hammer(preLevel: false),

  /// In-level: clears one row.
  arrow(preLevel: false),

  /// In-level: reshuffles the board.
  shuffle(preLevel: false);

  const BoosterType({required this.preLevel});

  final bool preLevel;

  static BoosterType? parse(String name) => values.where((b) => b.name == name).firstOrNull;
}
