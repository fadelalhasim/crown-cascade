import 'dart:ui';

import 'package:flame/components.dart' show FpsTextComponent, Anchor;
import 'package:flame/game.dart';

import '../audio/juice_rules.dart';
import '../audio/sound_service.dart';

import '../logic/level/goal.dart';
import '../logic/level/level_definition.dart';
import '../logic/level/level_session.dart';
import '../logic/meta/booster_type.dart';
import '../logic/models/pos.dart';
import '../logic/turn_resolver.dart';
import '../state/hud_state.dart';
import 'board_component.dart';
import 'debug_scenarios.dart';
import '../ui/strings.dart';

/// Runs one level: turns player swaps into [TurnResult]s through a
/// [LevelSession] and plays them on the [BoardComponent]. Reports progress
/// to the Flutter HUD through [onHud], step by step as the animation goes.
class CrownGame extends FlameGame {
  CrownGame({required this.onHud, this.onBoosterUsed, this.onImpact});

  /// Debug: draw the frame rate in a corner (toggled from the debug menu).
  static bool showFps = false;

  /// Called with a shake strength (0..1) when something big happens, for
  /// haptic feedback.
  final void Function(double strength)? onImpact;

  final void Function(HudState) onHud;

  /// Called once an in-level booster actually did something (so it can be
  /// taken from the inventory). Not called for a tap that hit nothing.
  final void Function(BoosterType)? onBoosterUsed;

  /// The hammer or arrow, waiting for the player to tap a cell.
  BoosterType? _armed;
  List<BoosterType> _preBoosters = const [];

  LevelDefinition? _level;
  DebugScenario? _scenario;
  LevelSession? _session;
  BoardComponent? _view;

  /// Goals and score as shown so far; they catch up with the session as the
  /// steps of a turn play.
  GoalTracker _shownGoals = GoalTracker(const []);
  int _shownScore = 0;
  bool _busy = false;
  double _idle = 0;
  bool _hintShown = false;

  static const _padding = 12.0;
  static const _hintDelay = 5.0;

  @override
  Color backgroundColor() => const Color(0x00000000);

  @override
  Future<void> onLoad() async {
    if (showFps) add(FpsTextComponent(position: Vector2(6, 4), anchor: Anchor.topLeft, priority: 1000));
    _start();
  }

  /// Sounds, shake and praise for a step, started together with its animation.
  void _juice(TurnStep step) {
    SoundService.instance.playCues(cuesFor(step));
    final shake = shakeFor(step);
    if (shake > 0) {
      _view?.shake(shake);
      onImpact?.call(shake);
    }
    if (step is ClearStep) {
      final level = comboLevel(step.cascade);
      if (level > 0 && step.cleared.isNotEmpty) _view?.showCombo(Strings.combo[level - 1]);
    }
  }

  /// Plays [level] from the start, with [preBoosters] placed on the board.
  void startLevel(LevelDefinition level, {List<BoosterType> preBoosters = const []}) {
    _level = level;
    _preBoosters = preBoosters;
    _scenario = null;
    if (isLoaded) _start();
  }

  /// Opens a goal-less sandbox board set up by [scenario].
  void startScenario(DebugScenario scenario) {
    _level = LevelDefinition.sandbox();
    _preBoosters = const [];
    _scenario = scenario;
    if (isLoaded) _start();
  }

  /// Starts the current level or scenario over.
  void restart() => _start();

  /// "+5 moves" after running out.
  void addMoves(int moves) {
    _session?.addMoves(moves);
    _report();
  }

  void _start() {
    final level = _level;
    if (level == null) return;
    _view?.removeFromParent();
    final session = LevelSession(level, preBoosters: _preBoosters);
    _armed = null;
    _scenario?.applyTo(session.board);
    _session = session;
    _shownGoals = session.goals.copy();
    _shownScore = 0;
    _busy = false;
    _view = BoardComponent(
      board: session.board,
      onSwap: _onSwap,
      onTapSpecial: _scenario != null ? _onTapSpecial : null,
      onTapIntercept: _onTapIntercept,
    )..layoutIn(_area());
    add(_view!);
    _resetIdle();
    _report();
  }

  Rect _area() => Rect.fromLTWH(_padding, _padding, size.x - 2 * _padding, size.y - 2 * _padding);

  @override
  void onGameResize(Vector2 size) {
    super.onGameResize(size);
    if (isLoaded) _view?.layoutIn(_area());
  }

  @override
  void update(double dt) {
    super.update(dt);
    final session = _session;
    if (session == null || _busy || session.state != SessionState.playing || _hintShown) return;
    _idle += dt;
    if (_idle < _hintDelay) return;
    final hint = session.board.findHint();
    if (hint != null) _view?.showHint(hint);
    _hintShown = true;
  }

  void _resetIdle() {
    _idle = 0;
    _hintShown = false;
    if (_view?.isLoaded ?? false) _view!.clearHint();
  }

  /// Whether an in-level booster can be used right now.
  bool get canUseBooster => !_busy && _session?.state == SessionState.playing;

  /// Aims the hammer or arrow (the next tap on the board uses it), or
  /// cancels aiming with null or the same booster again.
  void arm(BoosterType? type) {
    _armed = _armed == type ? null : type;
    _report();
  }

  /// Uses the shuffle booster. False if it can't be used now.
  bool useShuffle() {
    final session = _session;
    if (session == null || !canUseBooster) return false;
    final result = session.useShuffle();
    if (result.steps.isEmpty) return false;
    _armed = null;
    onBoosterUsed?.call(BoosterType.shuffle);
    _play(result);
    return true;
  }

  bool _onTapIntercept(Pos p) {
    final type = _armed;
    final session = _session;
    if (type == null || session == null || !canUseBooster) return false;
    final result = type == BoosterType.hammer ? session.useHammer(p) : session.useArrow(p);
    if (result.steps.isEmpty) return true; // nothing to hit there: stay armed
    _armed = null;
    onBoosterUsed?.call(type);
    _resetIdle();
    _play(result);
    return true;
  }

  Future<void> _onSwap(Pos from, Pos to) async {
    final session = _session;
    if (session == null || _busy) return;
    if (_armed != null) {
      // A drag while aiming cancels the booster instead of making a move.
      arm(null);
      return;
    }
    _resetIdle();
    await _play(session.swap(from, to));
  }

  Future<void> _onTapSpecial(Pos at) async {
    final session = _session;
    if (session == null || _busy) return;
    _resetIdle();
    await _play(session.activate(at));
  }

  Future<void> _play(TurnResult result) async {
    final session = _session!;
    final view = _view!;
    if (result.steps.isEmpty) return;
    _busy = true;
    _report(); // moves drop as soon as the swap counts
    for (final step in result.steps) {
      _juice(step);
      await view.play(step);
      if (session != _session) return; // restarted mid-turn
      _shownGoals.apply(step);
      if (step is ClearStep) _shownScore += step.score;
      _report(cascade: step is ClearStep ? step.cascade : 0);
    }
    if (session.state == SessionState.bonus) {
      _report();
      await Future<void>.delayed(const Duration(milliseconds: 700));
      if (session != _session) return;
      final bonus = session.playBonus();
      for (final step in bonus.steps) {
        _juice(step);
        await view.play(step);
        if (session != _session) return;
        if (step is ClearStep) _shownScore += step.score;
        _report(cascade: step is ClearStep ? step.cascade : 0);
      }
    }
    _shownScore = session.score;
    _busy = false;
    _resetIdle();
    _report();
  }

  void _report({int cascade = 0}) {
    final session = _session;
    final level = _level;
    if (session == null || level == null) return;
    // Show "won" or "lost" only once the turn's animation has finished; the
    // bonus round shows while it plays.
    final phase = _busy && session.state != SessionState.bonus ? SessionState.playing : session.state;
    onHud(
      HudState(
        levelId: level.id,
        levelName: level.name,
        moves: session.movesLeft,
        score: _shownScore,
        stars: level.stars,
        goals: [for (final g in _shownGoals.goals) GoalView(g.spec.type, g.spec.color, g.remaining, g.spec.count)],
        phase: phase,
        earnedStars: session.stars,
        cascade: cascade,
        debugLabel: _scenario?.label,
        armed: _armed,
        busy: _busy,
      ),
    );
  }
}
