import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../logic/level/goal.dart';
import '../logic/level/level_session.dart';
import '../logic/meta/booster_type.dart';

/// One goal as the HUD shows it.
class GoalView {
  const GoalView(this.type, this.color, this.remaining, this.target);

  final GoalType type;
  final int color;
  final int remaining;
  final int target;

  bool get done => remaining == 0;
}

/// What the Flutter HUD and popups show on top of the game.
class HudState {
  const HudState({
    this.levelId = 0,
    this.levelName = '',
    this.moves = 0,
    this.score = 0,
    this.stars = const [1, 2, 3],
    this.goals = const [],
    this.phase = SessionState.playing,
    this.earnedStars = 0,
    this.cascade = 0,
    this.debugLabel,
    this.armed,
    this.busy = false,
  });

  final int levelId;
  final String levelName;
  final int moves;
  final int score;

  /// Score thresholds for 1, 2 and 3 stars.
  final List<int> stars;
  final List<GoalView> goals;
  final SessionState phase;

  /// Stars earned, once the level is won.
  final int earnedStars;

  /// Index of the cascade just cleared (0 = the player's own match).
  final int cascade;

  /// Name of the debug scenario on the board, or null when playing a level.
  final String? debugLabel;

  /// The in-level booster waiting for a target tap, if any.
  final BoosterType? armed;

  /// A turn is animating.
  final bool busy;

  bool get debug => debugLabel != null;
}

class HudNotifier extends Notifier<HudState> {
  @override
  HudState build() => const HudState();

  void update(HudState next) => state = next;
}

/// Lives only while a game screen is open, so each level starts clean.
final hudProvider = NotifierProvider.autoDispose<HudNotifier, HudState>(HudNotifier.new);
