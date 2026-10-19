import 'package:flutter/material.dart';

import '../game/obstacle_painter.dart';
import '../game/tile_painter.dart';
import '../logic/level/goal.dart';
import '../logic/models/tile.dart';

/// The picture for a goal, drawn with the same painters as the board.
class GoalIcon extends StatelessWidget {
  const GoalIcon({super.key, required this.type, this.color = -1, this.size = 30});

  final GoalType type;
  final int color;
  final double size;

  @override
  Widget build(BuildContext context) => SizedBox.square(
    dimension: size,
    child: CustomPaint(painter: _GoalPainter(type, color)),
  );
}

class _GoalPainter extends CustomPainter {
  _GoalPainter(this.type, this.color);

  final GoalType type;
  final int color;

  @override
  void paint(Canvas canvas, Size size) {
    final rect = Offset.zero & size;
    switch (type) {
      case GoalType.color:
        TilePainter.paint(canvas, color, SpecialType.none, size.width, 0);
      case GoalType.boxes:
        ObstaclePainter.box(canvas, rect, 1);
      case GoalType.grass:
        ObstaclePainter.grass(canvas, rect);
      case GoalType.items:
        TilePainter.paint(canvas, 0, SpecialType.none, size.width, 0, item: true);
    }
  }

  @override
  bool shouldRepaint(_GoalPainter old) => old.type != type || old.color != color;
}
