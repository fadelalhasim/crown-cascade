import '../board.dart';
import '../meta/booster_type.dart';
import '../models/tile.dart';
import '../models/pos.dart';
import '../turn_resolver.dart';
import 'goal.dart';
import 'level_definition.dart';

enum SessionState {
  playing,

  /// Goals done; the bonus round (leftover moves → rockets) is still to play.
  bonus,
  won,
  lost,
}

/// One attempt at a level: the board plus moves, score, goals and the
/// win/lose rules. Pure Dart, shared by the game and the balancing bot.
class LevelSession {
  /// [preBoosters] are placed on random plain tiles before the first move.
  LevelSession(this.level, {int? seed, List<BoosterType> preBoosters = const []})
    : board = Board.fromLevel(level, seed: seed),
      goals = GoalTracker(level.goals),
      movesLeft = level.moves {
    _placePreBoosters(preBoosters);
  }

  final LevelDefinition level;
  final Board board;
  final GoalTracker goals;
  int movesLeft;
  int score = 0;
  SessionState state = SessionState.playing;

  /// Moves left at the moment the goals were completed (before the bonus).
  int movesLeftAtWin = 0;

  static const bonusPointsPerMove = 100;
  static const extraMoves = 5;

  int get stars {
    if (state != SessionState.won) return 0;
    return 1 + level.stars.skip(1).where((s) => score >= s).length;
  }

  /// Plays a swap if the level is still in play.
  TurnResult swap(Pos a, Pos b) {
    if (state != SessionState.playing) return TurnResult.none;
    final result = TurnResolver.swap(board, a, b, pickTarget: pickTarget);
    if (result.usedMove) movesLeft--;
    _record(result);
    return result;
  }

  /// Debug mode: fires a booster in place without using a move.
  TurnResult activate(Pos p) {
    if (state != SessionState.playing) return TurnResult.none;
    final result = TurnResolver.activate(board, p, pickTarget: pickTarget);
    _record(result);
    return result;
  }

  /// The hammer on [p]. Free (no move); [TurnResult.none] if there is nothing
  /// to hit there or the level isn't in play.
  TurnResult useHammer(Pos p) => _useBooster(() => TurnResolver.hammer(board, p, pickTarget: pickTarget));

  /// The arrow on the row of [p].
  TurnResult useArrow(Pos p) => _useBooster(() => TurnResolver.arrow(board, p, pickTarget: pickTarget));

  /// The shuffle booster.
  TurnResult useShuffle() => _useBooster(() => TurnResolver.shuffle(board, pickTarget: pickTarget));

  /// In-level boosters only work while playing. They cost no move, so they
  /// can complete the goals (a win) but can never cause a loss.
  TurnResult _useBooster(TurnResult Function() use) {
    if (state != SessionState.playing) return TurnResult.none;
    final result = use();
    _record(result);
    return result;
  }

  void _placePreBoosters(List<BoosterType> boosters) {
    final spots = [
      for (final (p, t) in board.tiles)
        if (t.isNormal && !board.cellAt(p).locked) p,
    ]..shuffle(board.rng);
    for (final (i, booster) in boosters.indexed) {
      if (i >= spots.length) break;
      final special = switch (booster) {
        BoosterType.rocket => board.rng.nextBool() ? SpecialType.rocketH : SpecialType.rocketV,
        BoosterType.bomb => SpecialType.bomb,
        BoosterType.rainbow => SpecialType.rainbow,
        _ => throw ArgumentError('$booster is not a pre-level booster'),
      };
      board.placeSpecial(spots[i], special);
    }
  }

  /// After the goals are done: leftover moves turn into rockets and fire.
  TurnResult playBonus() {
    if (state != SessionState.bonus) return TurnResult.none;
    final result = TurnResolver.bonus(board, movesLeft, pickTarget: pickTarget);
    score += result.score + movesLeft * bonusPointsPerMove;
    movesLeft = 0;
    state = SessionState.won;
    return result;
  }

  /// "+5 moves" after running out: back to playing.
  void addMoves([int n = extraMoves]) {
    if (state != SessionState.lost) return;
    movesLeft += n;
    state = SessionState.playing;
  }

  void _record(TurnResult result) {
    score += result.score;
    for (final step in result.steps) {
      goals.apply(step);
    }
    if (level.goals.isEmpty) return; // sandbox: never ends
    if (goals.allDone) {
      state = SessionState.bonus;
      movesLeftAtWin = movesLeft;
    } else if (movesLeft <= 0) {
      state = SessionState.lost;
    }
  }

  /// Propellers fly to what the goals still need: boxes, then grass, then
  /// iced tiles blocking items, then tiles of a needed color, else anything.
  Pos pickTarget(Board board, Set<Pos> taken, Pos origin) {
    bool needs(GoalType type) => goals.goals.any((g) => g.spec.type == type && !g.done);
    final colors = {
      for (final g in goals.goals)
        if (g.spec.type == GoalType.color && !g.done) g.spec.color,
    };
    final tiers = List.generate(5, (_) => <Pos>[]);
    for (final p in board.positions) {
      if (taken.contains(p) || p == origin) continue;
      final cell = board.cellAt(p);
      final t = cell.tile;
      if (cell.hasBox) {
        if (needs(GoalType.boxes)) tiers[0].add(p);
      } else if (t != null && !t.isItem) {
        if (cell.grass && needs(GoalType.grass)) {
          tiers[1].add(p);
        } else if (cell.locked && needs(GoalType.items)) {
          tiers[2].add(p);
        } else if (colors.contains(t.color)) {
          tiers[3].add(p);
        } else {
          tiers[4].add(p);
        }
      }
    }
    for (final tier in tiers) {
      if (tier.isNotEmpty) return tier[board.rng.nextInt(tier.length)];
    }
    return origin;
  }
}
