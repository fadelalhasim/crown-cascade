import 'package:flutter/material.dart';

import '../audio/juice_rules.dart';
import '../audio/sound_service.dart';
import '../game/tile_painter.dart';
import '../logic/meta/booster_type.dart';
import '../logic/models/tile.dart';
import 'strings.dart';

const gold = Color(0xFFFFD45A);
const panelColor = Color(0xFF3A2A9C);
const green = Color(0xFF35A83A);
const red = Color(0xFFE0384A);
const purple = Color(0xFF6A45E0);

const skyGradient = BoxDecoration(
  gradient: LinearGradient(
    begin: Alignment.topCenter,
    end: Alignment.bottomCenter,
    colors: [Color(0xFF6FB8FF), Color(0xFF3F5FD8), Color(0xFF26338F)],
  ),
);

/// A booster's picture: board art for pre-level ones, an icon for the rest.
class BoosterIcon extends StatelessWidget {
  const BoosterIcon(this.type, {super.key, this.size = 36});

  final BoosterType type;
  final double size;

  @override
  Widget build(BuildContext context) {
    final special = switch (type) {
      BoosterType.rocket => SpecialType.rocketH,
      BoosterType.bomb => SpecialType.bomb,
      BoosterType.rainbow => SpecialType.rainbow,
      _ => null,
    };
    if (special != null) {
      return SizedBox.square(
        dimension: size,
        child: CustomPaint(painter: _SpecialPainter(special)),
      );
    }
    final icon = switch (type) {
      BoosterType.hammer => Icons.gavel,
      BoosterType.arrow => Icons.swap_horiz,
      _ => Icons.shuffle,
    };
    return Icon(icon, size: size * 0.8, color: Colors.white);
  }
}

class _SpecialPainter extends CustomPainter {
  _SpecialPainter(this.special);

  final SpecialType special;

  @override
  void paint(Canvas canvas, Size size) => TilePainter.paint(canvas, 0, special, size.width, 0);

  @override
  bool shouldRepaint(_SpecialPainter old) => old.special != special;
}

/// A rounded, gold-bordered panel.
class Panel extends StatelessWidget {
  const Panel({super.key, required this.child, this.padding = const EdgeInsets.all(18)});

  final Widget child;
  final EdgeInsetsGeometry padding;

  @override
  Widget build(BuildContext context) => Container(
    padding: padding,
    decoration: BoxDecoration(
      color: const Color(0xFF4A35C8),
      borderRadius: BorderRadius.circular(24),
      border: Border.all(color: gold, width: 4),
    ),
    child: child,
  );
}

/// A big colored button used across the menus.
class GameButton extends StatelessWidget {
  const GameButton(this.label, {super.key, required this.onPressed, this.color = green});

  final String label;
  final VoidCallback? onPressed;
  final Color color;

  @override
  Widget build(BuildContext context) => FilledButton(
    onPressed: onPressed == null
        ? null
        : () {
            SoundService.instance.play(Sfx.button);
            onPressed!();
          },
    style: FilledButton.styleFrom(
      backgroundColor: color,
      padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
    ),
    child: Text(label, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
  );
}

/// A popup in the game's style. Resolves to the value of the pressed button.
Future<T?> showGameDialog<T>(
  BuildContext context, {
  required String title,
  Widget? body,
  String? message,
  required List<(String, Color, T)> actions,
  bool dismissible = true,
}) {
  return showDialog<T>(
    context: context,
    barrierDismissible: dismissible,
    builder: (context) => Dialog(
      backgroundColor: Colors.transparent,
      child: Panel(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              title,
              textAlign: TextAlign.center,
              style: const TextStyle(color: Color(0xFFFFE27A), fontSize: 24, fontWeight: FontWeight.w900),
            ),
            if (message != null) ...[
              const SizedBox(height: 10),
              Text(
                message,
                textAlign: TextAlign.center,
                style: const TextStyle(color: Colors.white, fontSize: 16),
              ),
            ],
            if (body != null) ...[const SizedBox(height: 12), body],
            const SizedBox(height: 16),
            Wrap(
              spacing: 10,
              runSpacing: 8,
              alignment: WrapAlignment.center,
              children: [
                for (final (label, color, value) in actions)
                  GameButton(label, color: color, onPressed: () => Navigator.pop(context, value)),
              ],
            ),
          ],
        ),
      ),
    ),
  );
}

/// The first-time explanation for a booster.
Future<void> showBoosterTutorial(BuildContext context, BoosterType type) => showGameDialog<void>(
  context,
  title: Strings.newBooster(type),
  body: Column(
    children: [
      BoosterIcon(type, size: 64),
      const SizedBox(height: 10),
      Text(
        Strings.boosterHelp(type),
        textAlign: TextAlign.center,
        style: const TextStyle(color: Colors.white, fontSize: 16),
      ),
    ],
  ),
  actions: [(Strings.ok, green, null)],
  dismissible: false,
);

/// "12:05" style countdown text.
String formatCountdown(Duration d) {
  final m = d.inMinutes.remainder(60).toString().padLeft(2, '0');
  final s = d.inSeconds.remainder(60).toString().padLeft(2, '0');
  return d.inHours > 0 ? '${d.inHours}:$m:$s' : '$m:$s';
}

void showSnack(BuildContext context, String text) {
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(text), duration: const Duration(seconds: 2)));
}
