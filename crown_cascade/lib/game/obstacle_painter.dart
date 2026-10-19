import 'dart:ui';

/// Placeholder art for obstacles, each drawn into one cell's [Rect].
class ObstaclePainter {
  static final _fill = Paint();
  static final _stroke = Paint()
    ..style = PaintingStyle.stroke
    ..strokeCap = StrokeCap.round
    ..strokeJoin = StrokeJoin.round;

  /// Wooden crate; more layers look heavier (iron bands, then rivets) and show
  /// the layer count.
  static void box(Canvas canvas, Rect cell, int layers) {
    final r = cell.deflate(cell.width * 0.05);
    final rr = RRect.fromRectAndRadius(r, Radius.circular(cell.width * 0.12));
    final wood = switch (layers) {
      1 => const Color(0xFFD9A066),
      2 => const Color(0xFFB07840),
      _ => const Color(0xFF8A5A2E),
    };
    canvas.drawRRect(rr, _fill..color = wood);
    _stroke
      ..color = const Color(0xFF4E2C10)
      ..strokeWidth = cell.width * 0.06;
    canvas.drawRRect(rr, _stroke);
    _stroke.strokeWidth = cell.width * 0.04;
    canvas.drawLine(
      r.topLeft + Offset(r.width * 0.15, r.height * 0.15),
      r.bottomRight - Offset(r.width * 0.15, r.height * 0.15),
      _stroke,
    );
    canvas.drawLine(
      r.topRight + Offset(-r.width * 0.15, r.height * 0.15),
      r.bottomLeft + Offset(r.width * 0.15, -r.height * 0.15),
      _stroke,
    );
    if (layers >= 2) {
      _fill.color = const Color(0xFF9AA5B8);
      canvas.drawRect(Rect.fromLTWH(r.left, r.top + r.height * 0.42, r.width, r.height * 0.16), _fill);
    }
    if (layers >= 3) {
      _fill.color = const Color(0xFF5D6678);
      for (final corner in [r.topLeft, r.topRight, r.bottomLeft, r.bottomRight]) {
        canvas.drawCircle(Offset.lerp(corner, r.center, 0.22)!, cell.width * 0.05, _fill);
      }
    }
    if (layers > 1) {
      final label = _label('$layers', cell.width * 0.32);
      canvas.drawParagraph(label, Offset(r.right - label.maxIntrinsicWidth - r.width * 0.06, r.top + r.height * 0.02));
    }
  }

  /// Grass under a tile.
  static void grass(Canvas canvas, Rect cell) {
    final r = cell.deflate(cell.width * 0.04);
    canvas.drawRRect(
      RRect.fromRectAndRadius(r, Radius.circular(cell.width * 0.14)),
      _fill..color = const Color(0xFF58B947),
    );
    _stroke
      ..color = const Color(0xFF9BE07A)
      ..strokeWidth = cell.width * 0.035;
    for (final (fx, fy) in const [(0.2, 0.3), (0.72, 0.22), (0.45, 0.62), (0.82, 0.74), (0.18, 0.82)]) {
      final base = Offset(cell.left + cell.width * fx, cell.top + cell.height * fy);
      canvas.drawLine(base, base + Offset(-cell.width * 0.04, -cell.height * 0.1), _stroke);
      canvas.drawLine(base, base + Offset(cell.width * 0.04, -cell.height * 0.09), _stroke);
    }
  }

  /// Ice over a locked tile: translucent, with a frosty edge and streaks.
  static void ice(Canvas canvas, Rect cell) {
    final r = cell.deflate(cell.width * 0.04);
    final rr = RRect.fromRectAndRadius(r, Radius.circular(cell.width * 0.16));
    canvas.drawRRect(rr, _fill..color = const Color(0x8CBDEBFF));
    _stroke
      ..color = const Color(0xFFE8F8FF)
      ..strokeWidth = cell.width * 0.05;
    canvas.drawRRect(rr, _stroke);
    _stroke.strokeWidth = cell.width * 0.035;
    canvas.drawLine(
      r.topLeft + Offset(r.width * 0.2, r.height * 0.45),
      r.topLeft + Offset(r.width * 0.45, r.height * 0.2),
      _stroke,
    );
    canvas.drawLine(
      r.topLeft + Offset(r.width * 0.55, r.height * 0.85),
      r.topLeft + Offset(r.width * 0.85, r.height * 0.55),
      _stroke,
    );
  }

  /// A small arrow under an exit cell.
  static void exit(Canvas canvas, Rect cell) {
    final c = Offset(cell.center.dx, cell.bottom - cell.height * 0.06);
    final w = cell.width * 0.14;
    final path = Path()
      ..moveTo(c.dx - w, c.dy - w * 0.6)
      ..lineTo(c.dx, c.dy)
      ..lineTo(c.dx + w, c.dy - w * 0.6);
    _stroke
      ..color = const Color(0xFFFFE27A)
      ..strokeWidth = cell.width * 0.05;
    canvas.drawPath(path, _stroke);
  }

  static Paragraph _label(String text, double size) {
    final builder = ParagraphBuilder(ParagraphStyle(fontSize: size, fontWeight: FontWeight.w800))
      ..pushStyle(TextStyle(color: const Color(0xFFFFFFFF), shadows: const [Shadow(blurRadius: 2)]))
      ..addText(text);
    return builder.build()..layout(const ParagraphConstraints(width: double.infinity));
  }
}
