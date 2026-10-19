import 'dart:math';

import '../board.dart';
import '../level/goal.dart';
import '../level/level_session.dart';
import '../match_finder.dart';
import '../models/pos.dart';
import '../models/tile.dart';
import '../special_rules.dart';

/// A simple player for balancing: it looks one move ahead, scores every valid
/// swap by what its immediate match would do for the goals (no cascades, no
/// planning), and plays the best one. Real players plan better, so a level
/// the bot wins often is comfortable for people.
class GreedyPlayer {
  GreedyPlayer(this._random);

  final Random _random;

  static const _boosterValue = {
    SpecialType.rocketH: 10.0,
    SpecialType.rocketV: 10.0,
    SpecialType.propeller: 12.0,
    SpecialType.bomb: 14.0,
    SpecialType.rainbow: 25.0,
  };

  Move? choose(LevelSession session) {
    final moves = session.board.findValidMoves();
    if (moves.isEmpty) return null;
    Move? best;
    var bestValue = double.negativeInfinity;
    for (final m in moves) {
      final v = value(session, m);
      if (v > bestValue) {
        best = m;
        bestValue = v;
      }
    }
    return best;
  }

  double value(LevelSession session, Move m) {
    final b = session.board;
    bool needs(GoalType t) => session.goals.goals.any((g) => g.spec.type == t && !g.done);
    final colors = {
      for (final g in session.goals.goals)
        if (g.spec.type == GoalType.color && !g.done) g.spec.color,
    };

    b.swap(m.a, m.b);
    final moved = b.tileAt(m.b)!;
    final other = b.tileAt(m.a)!;
    var v = 0.0;
    if (moved.isSpecial && other.isSpecial) {
      v += 60;
    } else if (moved.special == SpecialType.rainbow || other.special == SpecialType.rainbow) {
      v += 45;
    }
    final boxes = <Pos>{};
    for (final g in findMatches(b)) {
      if (!g.cells.contains(m.a) && !g.cells.contains(m.b)) continue;
      v += g.cells.length + (_boosterValue[specialFor(g)] ?? 0);
      for (final p in g.cells) {
        final cell = b.cellAt(p);
        if (colors.contains(g.color)) v += 3;
        if (cell.grass && needs(GoalType.grass)) v += 4;
        if (cell.locked) v += 2;
        if (cell.tile?.isSpecial ?? false) v += 15;
        for (final n in [p + const Pos(0, 1), p + const Pos(1, 0), p + const Pos(0, -1), p + const Pos(-1, 0)]) {
          if (b.inBounds(n) && b.cellAt(n).hasBox && needs(GoalType.boxes)) boxes.add(n);
        }
        if (needs(GoalType.items) && _itemAbove(b, p)) v += 8;
      }
    }
    // Moving an item down a row is progress on its own.
    if (v > 0 && needs(GoalType.items)) {
      if (moved.isItem && m.b.r > m.a.r) v += 12;
      if (other.isItem && m.a.r > m.b.r) v += 12;
    }
    b.swap(m.a, m.b);
    return v + boxes.length * 5 + m.a.r * 0.05 + _random.nextDouble() * 0.5;
  }

  static bool _itemAbove(Board b, Pos p) {
    for (var r = p.r - 1; r >= 0; r--) {
      if (b.tileAt(Pos(r, p.c))?.isItem ?? false) return true;
    }
    return false;
  }
}

/// Outcome of one bot playthrough.
class BotRun {
  const BotRun({required this.won, required this.movesLeft, required this.stars, required this.score});

  final bool won;

  /// Moves left when the goals were done (0 for a loss).
  final int movesLeft;
  final int stars;
  final int score;
}

/// Plays [session] to the end with [player] (including the bonus round).
BotRun playOut(LevelSession session, GreedyPlayer player) {
  for (var turn = 0; turn < 500 && session.state == SessionState.playing; turn++) {
    final move = player.choose(session);
    if (move == null) break;
    session.swap(move.a, move.b);
  }
  if (session.state == SessionState.bonus) session.playBonus();
  final won = session.state == SessionState.won;
  return BotRun(won: won, movesLeft: won ? session.movesLeftAtWin : 0, stars: session.stars, score: session.score);
}
