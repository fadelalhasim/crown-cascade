import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../game/crown_game.dart';
import '../game/debug_scenarios.dart';
import '../state/profile_provider.dart';
import 'game_screen.dart';
import 'strings.dart';
import 'widgets.dart';

/// Developer tools: progress shortcuts, a progress reset, and the booster
/// test boards.
Future<void> showDebugSheet(BuildContext context) => showModalBottomSheet<void>(
  context: context,
  backgroundColor: panelColor,
  showDragHandle: true,
  isScrollControlled: true,
  builder: (_) => const _DebugSheet(),
);

class _DebugSheet extends ConsumerWidget {
  const _DebugSheet();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final notifier = ref.read(profileProvider.notifier);
    final lastLevel = ref.read(bootProvider).levels.last.id;
    Widget item(IconData icon, String label, VoidCallback onTap, {Color color = gold}) => ListTile(
      dense: true,
      textColor: Colors.white,
      leading: Icon(icon, color: color),
      title: Text(label),
      onTap: onTap,
    );

    return DraggableScrollableSheet(
      expand: false,
      initialChildSize: 0.7,
      builder: (context, scroll) => ListView(
        controller: scroll,
        children: [
          const _Header(Strings.debug),
          item(Icons.lock_open, Strings.unlockAll, () => notifier.act((p) => p.data.highestLevel = lastLevel)),
          item(Icons.toll, Strings.addCoins, () => notifier.act((p) => p.addCoins(1000))),
          item(Icons.heart_broken, Strings.loseLife, () => notifier.act((p) => p.failLevel())),
          item(Icons.favorite, Strings.fillLives, () {
            notifier.act((p) {
              p.data
                ..lives = p.config.maxLives
                ..refillStartMs = null;
            });
          }),
          item(Icons.restart_alt, Strings.resetProgress, () async {
            final yes = await showGameDialog<bool>(
              context,
              title: Strings.resetProgress,
              message: Strings.resetConfirm,
              actions: [(Strings.resetProgress, red, true), (Strings.cancel, purple, false)],
            );
            if (yes == true) notifier.reset();
          }, color: red),
          StatefulBuilder(
            builder: (context, setState) => SwitchListTile(
              value: CrownGame.showFps,
              onChanged: (v) => setState(() => CrownGame.showFps = v),
              title: const Text(Strings.showFps, style: TextStyle(color: Colors.white)),
              secondary: const Icon(Icons.speed, color: gold),
              activeTrackColor: green,
            ),
          ),
          const _Header(Strings.debugScenarios),
          const Padding(
            padding: EdgeInsets.fromLTRB(16, 0, 16, 4),
            child: Text(Strings.debugHelp, style: TextStyle(color: Colors.white70)),
          ),
          for (final s in DebugScenario.values)
            item(Icons.science, s.label, () {
              Navigator.pop(context);
              Navigator.push(context, MaterialPageRoute<void>(builder: (_) => GameScreen.scenario(scenario: s)));
            }),
        ],
      ),
    );
  }
}

class _Header extends StatelessWidget {
  const _Header(this.text);

  final String text;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
    child: Text(
      text,
      style: const TextStyle(color: gold, fontSize: 18, fontWeight: FontWeight.w800),
    ),
  );
}
