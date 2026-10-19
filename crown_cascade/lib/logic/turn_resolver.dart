import 'activation.dart';
import 'board.dart';
import 'clear_pass.dart';
import 'gravity.dart';
import 'match_finder.dart';
import 'models/pos.dart';
import 'models/tile.dart';
import 'turn_steps.dart';

export 'turn_steps.dart';

class TurnResult {
  const TurnResult(this.steps, {required this.usedMove, required this.score, required this.cascades});

  static const none = TurnResult([], usedMove: false, score: 0, cascades: 0);

  final List<TurnStep> steps;
  final bool usedMove;
  final int score;
  final int cascades;
}

const _maxPasses = 100;
const _maxShuffles = 5;

class TurnResolver {
  /// Plays a swap where the player dragged the tile at [a] onto [b]:
  /// validates it, fires any boosters involved, then clears, drops, collects
  /// and refills until the board is stable, shuffling if no moves are left.
  static TurnResult swap(Board board, Pos a, Pos b, {TargetPicker pickTarget = randomTarget}) {
    if (!board.canSwap(a, b)) return TurnResult.none;
    board.swap(a, b);
    if (!board.isValidSwapResult(a, b)) {
      board.swap(a, b);
      return TurnResult([SwapStep(a, b, valid: false)], usedMove: false, score: 0, cascades: 0);
    }
    final moved = board.tileAt(b)!;
    final other = board.tileAt(a)!;
    final activations = <Activation>[
      if (moved.isSpecial && other.isSpecial)
        comboActivation(moved, other, b)
      else if (moved.special == SpecialType.rainbow)
        singleActivation(moved, b, color: other.color)
      else if (other.special == SpecialType.rainbow)
        singleActivation(other, a, color: moved.color),
    ];
    final steps = <TurnStep>[SwapStep(a, b, valid: true)];
    final (score, cascades) = resolve(
      board,
      steps,
      activations: activations,
      swapCells: [b, a],
      pickTarget: pickTarget,
    );
    return TurnResult(steps, usedMove: true, score: score, cascades: cascades);
  }

  /// Fires the booster at [p] in place (debug mode). Does not use a move.
  static TurnResult activate(Board board, Pos p, {TargetPicker pickTarget = randomTarget}) {
    final t = board.tileAt(p);
    if (t == null || !t.isSpecial || board.cellAt(p).locked) return TurnResult.none;
    final steps = <TurnStep>[];
    final (score, cascades) = resolve(board, steps, activations: [singleActivation(t, p)], pickTarget: pickTarget);
    return TurnResult(steps, usedMove: false, score: score, cascades: cascades);
  }

  /// Runs clear passes, gravity and item collection until nothing more
  /// happens, appending the steps to [steps]; then makes sure a move exists,
  /// shuffling if needed. Returns the points scored and the number of passes.
  static (int, int) resolve(
    Board board,
    List<TurnStep> steps, {
    List<Activation> activations = const [],
    List<Pos> swapCells = const [],
    TargetPicker pickTarget = randomTarget,
  }) {
    var score = 0;
    var cascade = 0;
    // A swap can move an item straight onto an exit.
    _collect(board, steps);
    for (var shuffles = 0; shuffles <= _maxShuffles; shuffles++) {
      while (cascade < _maxPasses) {
        final step = ClearPass(
          board,
          pickTarget: pickTarget,
        ).run(groups: findMatches(board), activations: activations, swapCells: swapCells, cascade: cascade);
        if (step == null) break;
        score += step.score;
        steps.add(step);
        steps.add(GravityStep(applyGravity(board)));
        _collect(board, steps);
        activations = const [];
        swapCells = const [];
        cascade++;
      }
      if (board.hasValidMove) break;
      board.shuffle();
      steps.add(_shuffleStep(board));
    }
    return (score, cascade);
  }

  /// Collects items on exits, refilling after each round, until none are left
  /// standing on an exit.
  static void _collect(Board board, List<TurnStep> steps) {
    for (var round = 0; round < 50; round++) {
      final collected = board.collectItems();
      if (collected.isEmpty) return;
      steps.add(CollectStep(collected));
      steps.add(GravityStep(applyGravity(board)));
    }
  }

  /// The end-of-level bonus: up to [moves] random plain tiles become rockets
  /// and fire one after another, then every booster left on the board fires.
  static TurnResult bonus(Board board, int moves, {TargetPicker pickTarget = randomTarget}) {
    final candidates = [
      for (final (p, t) in board.tiles)
        if (t.isNormal && !board.cellAt(p).locked) p,
    ]..shuffle(board.rng);
    final converted = <ConvertedTile>[];
    final activations = <Activation>[];
    for (final p in candidates.take(moves)) {
      final t = board.tileAt(p)!;
      t.special = board.rng.nextBool() ? SpecialType.rocketH : SpecialType.rocketV;
      final delay = converted.length * 0.15;
      converted.add(ConvertedTile(t.id, p, t.special, delay));
      activations.add(singleActivation(t, p)..delay = 0.3 + delay);
    }
    final steps = <TurnStep>[if (converted.isNotEmpty) BonusStep(converted)];
    var score = 0;
    var cascades = 0;
    // Fire the rockets, then keep firing whatever boosters remain.
    for (var round = 0; round < 6 && (round == 0 || activations.isNotEmpty); round++) {
      final (s, c) = resolve(board, steps, activations: activations, pickTarget: pickTarget);
      score += s;
      cascades += c;
      activations
        ..clear()
        ..addAll([
          for (final (p, t) in board.tiles)
            if (t.isSpecial && !board.cellAt(p).locked) singleActivation(t, p),
        ]);
    }
    return TurnResult(steps, usedMove: false, score: score, cascades: cascades);
  }

  /// The hammer: hits one cell — clears its tile (firing a booster there),
  /// breaks its ice, or removes one box layer. Returns [TurnResult.none] for a
  /// cell with nothing to hit (a hole, an empty cell or an item).
  static TurnResult hammer(Board board, Pos p, {TargetPicker pickTarget = randomTarget}) {
    if (!board.inBounds(p)) return TurnResult.none;
    final cell = board.cellAt(p);
    final tile = cell.tile;
    if (!cell.playable || (!cell.hasBox && (tile == null || tile.isItem))) return TurnResult.none;
    return _booster(board, [Activation(ActivationKind.hit, p)], pickTarget);
  }

  /// The arrow: clears the row of [p] like a rocket (through boxes and ice).
  static TurnResult arrow(Board board, Pos p, {TargetPicker pickTarget = randomTarget}) {
    if (!board.inBounds(p)) return TurnResult.none;
    return _booster(board, [Activation(ActivationKind.rocketH, p)], pickTarget);
  }

  /// The shuffle booster: rearranges the board, then resolves any match it
  /// leaves (only possible on boards too small to avoid one).
  static TurnResult shuffle(Board board, {TargetPicker pickTarget = randomTarget}) {
    board.shuffle();
    final steps = <TurnStep>[_shuffleStep(board)];
    final (score, cascades) = resolve(board, steps, pickTarget: pickTarget);
    return TurnResult(steps, usedMove: false, score: score, cascades: cascades);
  }

  static TurnResult _booster(Board board, List<Activation> activations, TargetPicker pickTarget) {
    final steps = <TurnStep>[];
    final (score, cascades) = resolve(board, steps, activations: activations, pickTarget: pickTarget);
    return TurnResult(steps, usedMove: false, score: score, cascades: cascades);
  }

  static ShuffleStep _shuffleStep(Board board) {
    final positions = <int, Pos>{};
    final colors = <int, int>{};
    for (final (p, t) in board.tiles) {
      positions[t.id] = p;
      colors[t.id] = t.color;
    }
    return ShuffleStep(positions, colors);
  }
}
