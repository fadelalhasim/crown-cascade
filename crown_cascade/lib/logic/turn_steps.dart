import 'activation.dart';
import 'gravity.dart';
import 'models/pos.dart';
import 'models/tile.dart';

/// One thing the view has to animate. A turn is a list of these, computed up
/// front by `TurnResolver`; the board already holds the final state.
sealed class TurnStep {
  const TurnStep();
}

/// Two tiles trading places. When [valid] is false they swap and swap back.
class SwapStep extends TurnStep {
  const SwapStep(this.a, this.b, {required this.valid});

  final Pos a;
  final Pos b;
  final bool valid;
}

class ClearedTile {
  const ClearedTile(this.tileId, this.pos, this.color, this.special, this.delay);

  final int tileId;
  final Pos pos;
  final int color;
  final SpecialType special;

  /// Seconds after the step starts when this tile pops.
  final double delay;
}

/// A booster made by a match, placed after the clear.
class CreatedSpecial {
  const CreatedSpecial(this.tile, this.pos);

  final Tile tile;
  final Pos pos;
}

/// A plain tile a rainbow combo turned into a booster just before it fires.
class ConvertedTile {
  const ConvertedTile(this.tileId, this.pos, this.special, this.delay);

  final int tileId;
  final Pos pos;
  final SpecialType special;
  final double delay;
}

/// A box losing layers; [layersLeft] 0 means it broke.
class BoxHit {
  const BoxHit(this.pos, this.layersLeft, this.delay);

  final Pos pos;
  final int layersLeft;
  final double delay;
}

/// Something happening on one cell at a time: grass cleared, ice broken.
class CellEvent {
  const CellEvent(this.pos, this.delay);

  final Pos pos;
  final double delay;
}

/// One clear pass: matched tiles, every booster that fired (in order), the
/// tiles they took out, the obstacles they hit, and the boosters the matches
/// created.
class ClearStep extends TurnStep {
  const ClearStep({
    required this.cleared,
    required this.activations,
    required this.created,
    required this.converted,
    this.boxes = const [],
    this.grass = const [],
    this.ice = const [],
    required this.cascade,
    required this.score,
  });

  final List<ClearedTile> cleared;
  final List<Activation> activations;
  final List<CreatedSpecial> created;
  final List<ConvertedTile> converted;
  final List<BoxHit> boxes;
  final List<CellEvent> grass;

  /// Iced tiles whose ice broke (the tile stays).
  final List<CellEvent> ice;

  /// 0 for the player's own move, 1+ for chain reactions.
  final int cascade;
  final int score;

  double get duration => cleared.fold<double>(0, (m, t) => t.delay > m ? t.delay : m);
}

class GravityStep extends TurnStep {
  const GravityStep(this.result);

  final GravityResult result;
}

/// The board ran out of moves and was rearranged.
class ShuffleStep extends TurnStep {
  const ShuffleStep(this.positions, this.colors);

  final Map<int, Pos> positions;
  final Map<int, int> colors;
}

/// Items that reached an exit and left the board.
class CollectStep extends TurnStep {
  const CollectStep(this.collected);

  /// Tile id and cell of each collected item.
  final List<(int, Pos)> collected;
}

/// The end-of-level bonus: leftover moves turned these tiles into boosters
/// (they fire in the clear steps that follow).
class BonusStep extends TurnStep {
  const BonusStep(this.converted);

  final List<ConvertedTile> converted;
}
