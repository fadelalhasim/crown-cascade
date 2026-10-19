import 'dart:async';

import 'package:flame/game.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../audio/juice_rules.dart';
import '../audio/sound_service.dart';
import '../game/crown_game.dart';
import '../game/debug_scenarios.dart';
import '../logic/level/level_definition.dart';
import '../logic/level/level_session.dart';
import '../logic/meta/booster_type.dart';
import '../state/hud_state.dart';
import '../state/profile_provider.dart';
import 'goal_icon.dart';
import 'pre_level_dialog.dart';
import 'settings_sheet.dart';
import 'strings.dart';
import 'widgets.dart';

/// Plays one level (or a debug booster board): the board, the HUD, in-level
/// boosters, the win/lose popups and the back button.
class GameScreen extends ConsumerStatefulWidget {
  /// A real level; the life is only lost on a loss or when leaving it.
  const GameScreen.level({super.key, required LevelDefinition this.level, this.preBoosters = const []})
    : scenario = null;

  /// A debug booster board: no goals, no lives, boosters are free.
  const GameScreen.scenario({super.key, required DebugScenario this.scenario}) : level = null, preBoosters = const [];

  final LevelDefinition? level;
  final List<BoosterType> preBoosters;
  final DebugScenario? scenario;

  @override
  ConsumerState<GameScreen> createState() => _GameScreenState();
}

class _GameScreenState extends ConsumerState<GameScreen> {
  late final CrownGame _game = CrownGame(
    // The game may report during a build; defer so Riverpod doesn't object.
    onHud: (state) => scheduleMicrotask(() {
      if (mounted) ref.read(hudProvider.notifier).update(state);
    }),
    onImpact: (strength) {
      if (!ref.read(profileProvider).settings.vibration) return;
      strength >= 0.6 ? HapticFeedback.heavyImpact() : HapticFeedback.lightImpact();
    },
    onBoosterUsed: (type) {
      if (widget.scenario == null) ref.read(profileProvider.notifier).act((p) => p.useBooster(type));
    },
  );

  /// Coins earned, once the win has been recorded.
  int? _reward;

  @override
  void initState() {
    super.initState();
    final level = widget.level;
    if (level != null) {
      _game.startLevel(level, preBoosters: widget.preBoosters);
    } else {
      _game.startScenario(widget.scenario!);
    }
  }

  void _vibrate() {
    if (ref.read(profileProvider).settings.vibration) HapticFeedback.mediumImpact();
  }

  void _onHudChange(HudState? before, HudState now) {
    final level = widget.level;
    if (level == null || now.levelId != level.id) return;
    if (now.phase == SessionState.won && _reward == null) {
      final lastLevel = ref.read(bootProvider).levels.last.id;
      final reward = ref
          .read(profileProvider.notifier)
          .act((p) => p.winLevel(level.id, now.earnedStars, lastLevelId: lastLevel));
      setState(() => _reward = reward);
      SoundService.instance.play(Sfx.win);
      _vibrate();
    } else if (now.phase == SessionState.lost && before?.phase != SessionState.lost) {
      SoundService.instance.play(Sfx.lose);
      _vibrate();
    }
  }

  // ------------------------------------------------------------- leaving

  /// Android back button and the pause menu's "quit".
  Future<void> _onBack() async {
    if (widget.scenario != null) return _close();
    final hud = ref.read(hudProvider);
    switch (hud.phase) {
      case SessionState.won:
        _close();
      case SessionState.lost:
        _giveUp();
      case SessionState.bonus:
        break; // the win is being counted; leaving now would lose it
      case SessionState.playing:
        final quit = await showGameDialog<bool>(
          context,
          title: Strings.quitTitle,
          message: Strings.quitBody,
          actions: [(Strings.stay, green, false), (Strings.quit, red, true)],
        );
        if (quit == true && mounted) _giveUp();
    }
  }

  void _giveUp() {
    ref.read(profileProvider.notifier).act((p) => p.failLevel());
    _close();
  }

  void _close() => Navigator.of(context).pop();

  void _buyExtraMoves() {
    final config = ref.read(profileProvider).config;
    final ok = ref.read(profileProvider.notifier).act((p) => p.buyExtraMoves());
    if (ok) {
      _game.addMoves(config.extraMoves);
    } else {
      showSnack(context, Strings.notEnoughCoins);
    }
  }

  void _openPause() => showSettingsSheet(
    context,
    title: Strings.paused,
    extra: [
      ListTile(
        leading: const Icon(Icons.exit_to_app, color: red),
        title: Text(
          widget.scenario == null ? Strings.quit : Strings.continueText,
          style: const TextStyle(color: Colors.white),
        ),
        onTap: () {
          Navigator.pop(context);
          _onBack();
        },
      ),
    ],
  );

  // ------------------------------------------------------------- boosters

  Future<void> _tapBooster(BoosterType type) async {
    final debug = widget.scenario != null;
    final profile = ref.read(profileProvider);
    if (!debug) {
      if (!profile.isBoosterUnlocked(type)) {
        showSnack(context, Strings.unlocksAt(profile.config.booster(type).unlockLevel));
        return;
      }
      if (profile.boosterCount(type) <= 0) {
        final cfg = profile.config.booster(type);
        final buy = await showGameDialog<bool>(
          context,
          title: Strings.boosterName(type),
          body: BoosterIcon(type, size: 56),
          message: Strings.boosterHelp(type),
          actions: [(Strings.buyPack(cfg.pack, cfg.price), green, true), (Strings.cancel, red, false)],
        );
        if (buy != true || !mounted) return;
        final ok = ref.read(profileProvider.notifier).act((p) => p.buyBooster(type));
        if (mounted) showSnack(context, ok ? Strings.bought : Strings.notEnoughCoins);
        return;
      }
    }
    if (!_game.canUseBooster) return;
    if (type == BoosterType.shuffle) {
      _game.useShuffle();
    } else {
      _game.arm(type);
    }
  }

  // ------------------------------------------------------------- build

  @override
  Widget build(BuildContext context) {
    ref.listen(hudProvider, _onHudChange);
    final hud = ref.watch(hudProvider);
    final profile = ref.watch(profileProvider);
    final debug = widget.scenario != null;
    final config = profile.config;

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _onBack();
      },
      child: Scaffold(
        body: DecoratedBox(
          decoration: skyGradient,
          child: SafeArea(
            child: Stack(
              children: [
                Column(
                  children: [
                    _Hud(hud: hud, onMenu: _openPause, onRestart: debug ? _game.restart : null),
                    Expanded(child: GameWidget(game: _game)),
                    if (hud.armed != null)
                      Text(
                        hud.armed == BoosterType.arrow ? Strings.tapRow : Strings.tapTarget,
                        style: const TextStyle(color: Color(0xFFFFE27A), fontSize: 15, fontWeight: FontWeight.w700),
                      ),
                    Padding(
                      padding: const EdgeInsets.fromLTRB(12, 8, 12, 12),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          for (final b in BoosterType.values.where((b) => !b.preLevel))
                            Padding(
                              padding: const EdgeInsets.symmetric(horizontal: 10),
                              child: BoosterSlot(
                                type: b,
                                unlocked: debug || profile.isBoosterUnlocked(b),
                                count: debug ? 99 : profile.boosterCount(b),
                                highlighted: hud.armed == b,
                                onTap: () => _tapBooster(b),
                              ),
                            ),
                        ],
                      ),
                    ),
                  ],
                ),
                if (hud.phase == SessionState.bonus) const _Banner(text: Strings.bonus),
                if (hud.phase == SessionState.won && !debug)
                  _ResultPanel(
                    title: Strings.won,
                    stars: hud.earnedStars,
                    score: hud.score,
                    reward: _reward,
                    actions: [(Strings.continueText, green, _close)],
                  ),
                if (hud.phase == SessionState.lost)
                  _ResultPanel(
                    title: Strings.lost,
                    score: hud.score,
                    goals: hud.goals,
                    actions: [
                      (Strings.extraMoves(config.extraMoves, config.extraMovesPrice), green, _buyExtraMoves),
                      if (!debug) (Strings.giveUp, red, _giveUp),
                    ],
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

// ------------------------------------------------------------------ HUD

class _Hud extends StatelessWidget {
  const _Hud({required this.hud, required this.onMenu, this.onRestart});

  final HudState hud;
  final VoidCallback onMenu;
  final VoidCallback? onRestart;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(10, 10, 10, 0),
      child: Column(
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              _Box(
                child: Column(
                  children: [
                    const Text(Strings.moves, style: TextStyle(color: Colors.white70, fontSize: 12)),
                    Text(
                      '${hud.moves}',
                      style: TextStyle(
                        color: hud.moves <= 5 && !hud.debug ? const Color(0xFFFF9A9A) : Colors.white,
                        fontSize: 28,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: _Box(
                  child: Column(
                    children: [
                      Text(
                        hud.debug
                            ? '${Strings.debugOn}: ${hud.debugLabel}'
                            : '${Strings.level} ${hud.levelId} · ${hud.levelName}',
                        style: const TextStyle(color: Colors.white70, fontSize: 12),
                        overflow: TextOverflow.ellipsis,
                      ),
                      const SizedBox(height: 4),
                      Wrap(
                        spacing: 12,
                        runSpacing: 4,
                        alignment: WrapAlignment.center,
                        children: [for (final g in hud.goals) _GoalChip(goal: g)],
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Column(
                children: [
                  _RoundButton(icon: Icons.pause, onPressed: onMenu, tooltip: Strings.menu),
                  if (onRestart != null) ...[
                    const SizedBox(height: 6),
                    _RoundButton(icon: Icons.refresh, onPressed: onRestart!, tooltip: Strings.restart),
                  ],
                ],
              ),
            ],
          ),
          const SizedBox(height: 8),
          if (!hud.debug) _ScoreBar(score: hud.score, stars: hud.stars),
        ],
      ),
    );
  }
}

class _GoalChip extends StatelessWidget {
  const _GoalChip({required this.goal});

  final GoalView goal;

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        GoalIcon(type: goal.type, color: goal.color),
        const SizedBox(width: 4),
        goal.done
            ? const Icon(Icons.check_circle, color: Color(0xFF7BE35A), size: 22)
            : Text(
                '${goal.remaining}',
                style: const TextStyle(color: Colors.white, fontSize: 20, fontWeight: FontWeight.w800),
              ),
      ],
    );
  }
}

/// Score with a bar that fills toward the 3-star score, with a star at the
/// 2- and 3-star thresholds.
class _ScoreBar extends StatelessWidget {
  const _ScoreBar({required this.score, required this.stars});

  final int score;
  final List<int> stars;

  @override
  Widget build(BuildContext context) {
    final top = stars.last.toDouble();
    return Row(
      children: [
        Text(
          '${Strings.score}: $score',
          style: const TextStyle(color: Colors.white, fontSize: 14, fontWeight: FontWeight.w700),
        ),
        const SizedBox(width: 10),
        Expanded(
          child: LayoutBuilder(
            builder: (context, box) => SizedBox(
              height: 22,
              child: Stack(
                alignment: AlignmentDirectional.centerStart,
                children: [
                  Container(
                    height: 10,
                    decoration: BoxDecoration(color: Colors.black26, borderRadius: BorderRadius.circular(5)),
                  ),
                  Container(
                    height: 10,
                    width: box.maxWidth * (score / top).clamp(0.0, 1.0),
                    decoration: BoxDecoration(color: gold, borderRadius: BorderRadius.circular(5)),
                  ),
                  for (final s in stars.skip(1))
                    PositionedDirectional(
                      start: (box.maxWidth * s / top - 11).clamp(0.0, box.maxWidth - 22),
                      child: Icon(Icons.star, size: 22, color: score >= s ? gold : Colors.white38),
                    ),
                ],
              ),
            ),
          ),
        ),
      ],
    );
  }
}

class _Box extends StatelessWidget {
  const _Box({required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    return Container(
      constraints: const BoxConstraints(minWidth: 72, minHeight: 64),
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: panelColor,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: gold, width: 3),
      ),
      child: child,
    );
  }
}

class _RoundButton extends StatelessWidget {
  const _RoundButton({required this.icon, required this.onPressed, required this.tooltip});

  final IconData icon;
  final VoidCallback onPressed;
  final String tooltip;

  @override
  Widget build(BuildContext context) => IconButton.filled(
    onPressed: onPressed,
    icon: Icon(icon),
    tooltip: tooltip,
    style: IconButton.styleFrom(backgroundColor: purple),
  );
}

// ------------------------------------------------------------------ popups

class _Banner extends StatelessWidget {
  const _Banner({required this.text});

  final String text;

  @override
  Widget build(BuildContext context) {
    return IgnorePointer(
      child: Center(
        child: Text(
          text,
          style: const TextStyle(
            color: Color(0xFFFFE27A),
            fontSize: 36,
            fontWeight: FontWeight.w900,
            shadows: [
              Shadow(color: Color(0xFF8A4B0A), offset: Offset(0, 3)),
              Shadow(blurRadius: 12),
            ],
          ),
        ),
      ),
    );
  }
}

class _ResultPanel extends StatelessWidget {
  const _ResultPanel({
    required this.title,
    required this.score,
    required this.actions,
    this.stars,
    this.reward,
    this.goals = const [],
  });

  final String title;
  final int score;
  final int? stars;
  final int? reward;
  final List<GoalView> goals;
  final List<(String, Color, VoidCallback)> actions;

  @override
  Widget build(BuildContext context) {
    final left = goals.where((g) => !g.done).toList();
    return ColoredBox(
      color: Colors.black54,
      child: Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Panel(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  title,
                  style: const TextStyle(color: Color(0xFFFFE27A), fontSize: 30, fontWeight: FontWeight.w900),
                ),
                if (stars != null)
                  Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      for (var i = 1; i <= 3; i++)
                        Icon(Icons.star_rounded, size: i == 2 ? 64 : 50, color: i <= stars! ? gold : Colors.white24),
                    ],
                  ),
                if (left.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 8),
                    child: Wrap(spacing: 14, children: [for (final g in left) _GoalChip(goal: g)]),
                  ),
                const SizedBox(height: 6),
                Text('${Strings.score}: $score', style: const TextStyle(color: Colors.white, fontSize: 18)),
                if (reward != null)
                  Text(
                    Strings.reward(reward!),
                    style: const TextStyle(color: gold, fontSize: 22, fontWeight: FontWeight.w800),
                  ),
                const SizedBox(height: 16),
                Wrap(
                  spacing: 10,
                  runSpacing: 8,
                  alignment: WrapAlignment.center,
                  children: [
                    for (final (label, color, onTap) in actions) GameButton(label, color: color, onPressed: onTap),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
