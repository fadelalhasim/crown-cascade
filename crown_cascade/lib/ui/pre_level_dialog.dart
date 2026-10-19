import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../logic/level/level_definition.dart';
import '../logic/meta/booster_type.dart';
import '../state/profile_provider.dart';
import 'goal_icon.dart';
import 'strings.dart';
import 'widgets.dart';

/// The popup before a level: goals, moves and pre-level booster picks.
/// Resolves to the boosters to place (already taken from the inventory, and
/// the level marked as started) or null if the player backed out.
Future<List<BoosterType>?> showPreLevelDialog(BuildContext context, LevelDefinition level) =>
    showDialog<List<BoosterType>>(context: context, builder: (_) => _PreLevelDialog(level));

class _PreLevelDialog extends ConsumerStatefulWidget {
  const _PreLevelDialog(this.level);

  final LevelDefinition level;

  @override
  ConsumerState<_PreLevelDialog> createState() => _PreLevelDialogState();
}

class _PreLevelDialogState extends ConsumerState<_PreLevelDialog> {
  final _picked = <BoosterType>{};

  void _toggle(BoosterType b) {
    final profile = ref.read(profileProvider);
    if (!profile.isBoosterUnlocked(b)) {
      showSnack(context, Strings.unlocksAt(profile.config.booster(b).unlockLevel));
      return;
    }
    if (profile.boosterCount(b) <= 0) {
      _buy(b);
      return;
    }
    setState(() => _picked.contains(b) ? _picked.remove(b) : _picked.add(b));
  }

  Future<void> _buy(BoosterType b) async {
    final cfg = ref.read(profileProvider).config.booster(b);
    final yes = await showGameDialog<bool>(
      context,
      title: Strings.boosterName(b),
      body: BoosterIcon(b, size: 56),
      message: Strings.boosterHelp(b),
      actions: [(Strings.buyPack(cfg.pack, cfg.price), green, true), (Strings.cancel, red, false)],
    );
    if (yes != true || !mounted) return;
    final ok = ref.read(profileProvider.notifier).act((p) => p.buyBooster(b));
    if (mounted) showSnack(context, ok ? Strings.bought : Strings.notEnoughCoins);
  }

  void _play() {
    final picked = [
      for (final b in BoosterType.values)
        if (_picked.contains(b)) b,
    ];
    final started = ref.read(profileProvider.notifier).act((p) {
      if (!p.startLevel(widget.level.id)) return false;
      for (final b in picked) {
        p.useBooster(b);
      }
      return true;
    });
    if (!started) {
      showSnack(context, Strings.noLives);
      return;
    }
    Navigator.pop(context, picked);
  }

  @override
  Widget build(BuildContext context) {
    final profile = ref.watch(profileProvider);
    final level = widget.level;
    return Dialog(
      backgroundColor: Colors.transparent,
      child: Panel(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              '${Strings.level} ${level.id}',
              style: const TextStyle(color: Color(0xFFFFE27A), fontSize: 26, fontWeight: FontWeight.w900),
            ),
            Text(level.name, style: const TextStyle(color: Colors.white70)),
            const SizedBox(height: 12),
            Wrap(
              spacing: 14,
              runSpacing: 8,
              alignment: WrapAlignment.center,
              children: [
                for (final g in level.goals)
                  Column(
                    children: [
                      GoalIcon(type: g.type, color: g.color, size: 40),
                      Text(
                        '${g.count}',
                        style: const TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.w800),
                      ),
                    ],
                  ),
              ],
            ),
            const SizedBox(height: 6),
            Text('${level.moves} ${Strings.moves}', style: const TextStyle(color: Colors.white, fontSize: 16)),
            const SizedBox(height: 14),
            const Text(Strings.preLevelBoosters, style: TextStyle(color: Colors.white70)),
            const SizedBox(height: 6),
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                for (final b in BoosterType.values.where((b) => b.preLevel))
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 6),
                    child: _BoosterChoice(
                      type: b,
                      unlocked: profile.isBoosterUnlocked(b),
                      count: profile.boosterCount(b),
                      picked: _picked.contains(b),
                      onTap: () => _toggle(b),
                    ),
                  ),
              ],
            ),
            const SizedBox(height: 16),
            GameButton(Strings.play, onPressed: _play),
          ],
        ),
      ),
    );
  }
}

/// A booster slot: picked, available, empty (tap to buy) or locked.
class BoosterSlot extends StatelessWidget {
  const BoosterSlot({
    super.key,
    required this.type,
    required this.unlocked,
    required this.count,
    required this.onTap,
    this.highlighted = false,
  });

  final BoosterType type;
  final bool unlocked;
  final int count;
  final bool highlighted;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: SizedBox(
        width: 66,
        height: 66,
        child: Stack(
          clipBehavior: Clip.none,
          children: [
            Container(
              width: 62,
              height: 62,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: highlighted ? const Color(0xFF52D35A) : (unlocked ? panelColor : Colors.black26),
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: highlighted ? Colors.white : gold, width: 3),
              ),
              child: unlocked ? BoosterIcon(type, size: 40) : const Icon(Icons.lock, color: Colors.white54),
            ),
            if (unlocked)
              PositionedDirectional(
                top: -6,
                end: -2,
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1),
                  decoration: BoxDecoration(
                    color: count > 0 ? red : green,
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: Colors.white, width: 2),
                  ),
                  child: Text(
                    count > 0 ? '$count' : '+',
                    style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class _BoosterChoice extends StatelessWidget {
  const _BoosterChoice({
    required this.type,
    required this.unlocked,
    required this.count,
    required this.picked,
    required this.onTap,
  });

  final BoosterType type;
  final bool unlocked;
  final int count;
  final bool picked;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) =>
      BoosterSlot(type: type, unlocked: unlocked, count: count, highlighted: picked, onTap: onTap);
}

/// Out of lives: wait, or refill with coins.
Future<void> showNoLivesDialog(BuildContext context, WidgetRef ref) async {
  final profile = ref.read(profileProvider);
  final next = profile.nextLifeIn;
  final price = profile.config.refillLivesPrice;
  final refill = await showGameDialog<bool>(
    context,
    title: profile.lives <= 0 ? Strings.noLives : '${Strings.lives}: ${profile.lives}',
    message: next == null ? null : Strings.nextLifeIn(formatCountdown(next)),
    actions: [(Strings.refillLives(price), green, true), (Strings.cancel, red, false)],
  );
  if (refill != true) return;
  final ok = ref.read(profileProvider.notifier).act((p) => p.refillLives());
  if (context.mounted) showSnack(context, ok ? Strings.bought : Strings.notEnoughCoins);
}
