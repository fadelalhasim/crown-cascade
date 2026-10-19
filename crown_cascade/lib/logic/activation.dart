import 'models/pos.dart';
import 'models/tile.dart';

/// What fires during a clear pass. Single boosters map 1:1 to [SpecialType];
/// the rest come from swapping two boosters together.
enum ActivationKind {
  rocketH,
  rocketV,
  bomb,
  propeller,
  rainbow,

  /// rocket + rocket: its row and its column.
  cross,

  /// rocket + bomb: three rows and three columns.
  bigCross,

  /// bomb + bomb: a 5x5 area.
  bigBomb,

  /// propeller + propeller: three propellers take off.
  tripleProp,

  /// rainbow + rocket/bomb/propeller: every tile of one color becomes that
  /// booster, then they all fire.
  rainbowConvert,

  /// rainbow + rainbow: the whole board.
  clearAll,

  /// The hammer booster: one cell (a tile, or one layer of an obstacle).
  hit;

  static ActivationKind of(SpecialType s) => switch (s) {
    SpecialType.rocketH => rocketH,
    SpecialType.rocketV => rocketV,
    SpecialType.bomb => bomb,
    SpecialType.propeller => propeller,
    SpecialType.rainbow => rainbow,
    SpecialType.none => throw ArgumentError('plain tiles do not activate'),
  };
}

/// One activation, filled in as it is processed so the view can draw it.
class Activation {
  Activation(
    this.kind,
    this.origin, {
    this.delay = 0,
    this.color,
    this.carry = SpecialType.none,
    this.consume = const [],
  });

  final ActivationKind kind;
  final Pos origin;

  /// Seconds after the pass starts; staggers the visuals into a chain.
  double delay;

  /// For rainbow kinds: the color it clears or converts (chosen if null).
  int? color;

  /// For a propeller combo or rainbowConvert: the booster carried along.
  final SpecialType carry;

  /// Ids of booster tiles used up by this activation without firing again.
  final List<int> consume;

  /// Propeller landing cells, or the tiles a rainbow ball reaches.
  final List<Pos> targets = [];
}

/// Swapping two boosters together.
Activation comboActivation(Tile a, Tile b, Pos at) {
  final consume = [a.id, b.id];
  final sa = a.special;
  final sb = b.special;
  if (sa == SpecialType.rainbow && sb == SpecialType.rainbow) {
    return Activation(ActivationKind.clearAll, at, consume: consume);
  }
  if (sa == SpecialType.rainbow || sb == SpecialType.rainbow) {
    final other = sa == SpecialType.rainbow ? b : a;
    return Activation(ActivationKind.rainbowConvert, at, color: other.color, carry: other.special, consume: consume);
  }
  if (sa.isRocket && sb.isRocket) return Activation(ActivationKind.cross, at, consume: consume);
  if (sa == SpecialType.bomb && sb == SpecialType.bomb) return Activation(ActivationKind.bigBomb, at, consume: consume);
  if ((sa.isRocket && sb == SpecialType.bomb) || (sb.isRocket && sa == SpecialType.bomb)) {
    return Activation(ActivationKind.bigCross, at, consume: consume);
  }
  if (sa == SpecialType.propeller && sb == SpecialType.propeller) {
    return Activation(ActivationKind.tripleProp, at, consume: consume);
  }
  // propeller + rocket/bomb: the propeller flies the other booster to a target.
  final carried = sa == SpecialType.propeller ? sb : sa;
  return Activation(ActivationKind.propeller, at, carry: carried, consume: consume);
}

/// A booster fired on its own (by a swap or a debug tap).
Activation singleActivation(Tile t, Pos at, {int? color}) =>
    Activation(ActivationKind.of(t.special), at, color: color, consume: [t.id]);
