import '../turn_steps.dart';

enum GoalType {
  /// Collect `count` tiles of `color`.
  color,

  /// Break `count` boxes (a box counts once its last layer is gone).
  boxes,

  /// Clear `count` grass cells.
  grass,

  /// Drop `count` items into an exit.
  items;

  static GoalType? parse(String s) => values.where((g) => g.name == s).firstOrNull;
}

/// A level goal as written in the level file, with its count resolved.
class GoalSpec {
  const GoalSpec(this.type, this.count, {this.color = -1});

  final GoalType type;
  final int count;

  /// Only for [GoalType.color].
  final int color;

  @override
  String toString() => type == GoalType.color ? 'color $color x$count' : '${type.name} x$count';
}

/// Live progress on a level's goals. [apply] each step of a turn to count
/// what it achieved.
class GoalTracker {
  GoalTracker(List<GoalSpec> specs) : goals = [for (final s in specs) GoalProgress(s)];

  GoalTracker._(this.goals);

  final List<GoalProgress> goals;

  bool get allDone => goals.isNotEmpty && goals.every((g) => g.done);

  GoalTracker copy() => GoalTracker._([for (final g in goals) GoalProgress(g.spec)..achieved = g.achieved]);

  void apply(TurnStep step) {
    switch (step) {
      case ClearStep():
        for (final t in step.cleared) {
          if (t.color >= 0) _add(GoalType.color, color: t.color);
        }
        for (final b in step.boxes) {
          if (b.layersLeft == 0) _add(GoalType.boxes);
        }
        for (final _ in step.grass) {
          _add(GoalType.grass);
        }
      case CollectStep():
        for (final _ in step.collected) {
          _add(GoalType.items);
        }
      default:
        break;
    }
  }

  void _add(GoalType type, {int color = -1}) {
    for (final g in goals) {
      if (g.spec.type == type && (type != GoalType.color || g.spec.color == color)) g.achieved++;
    }
  }
}

class GoalProgress {
  GoalProgress(this.spec);

  final GoalSpec spec;
  int achieved = 0;

  int get remaining => (spec.count - achieved).clamp(0, spec.count);
  bool get done => achieved >= spec.count;
}
