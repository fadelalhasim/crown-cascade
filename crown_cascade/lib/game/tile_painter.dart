import 'dart:math';
import 'dart:ui';

import '../logic/models/tile.dart';

/// Placeholder art: one flat color and one simple shape per tile color, so
/// tiles stay readable for color-blind players. Boosters draw a white icon on
/// top of their color. Replace with sprites later.
class TilePainter {
  static const colors = [
    Color(0xFFE5484D), // red circle
    Color(0xFF3E8BFF), // blue square
    Color(0xFF3CC86A), // green diamond
    Color(0xFFFFC53D), // yellow triangle
    Color(0xFF9B5DE5), // purple hexagon
    Color(0xFFFF8A3D), // orange star
  ];

  static const _rainbow = [
    Color(0xFFE5484D),
    Color(0xFFFF8A3D),
    Color(0xFFFFC53D),
    Color(0xFF3CC86A),
    Color(0xFF3E8BFF),
    Color(0xFF9B5DE5),
    Color(0xFFE5484D),
  ];

  static final _sweep = Paint()
    ..shader = Gradient.sweep(Offset.zero, _rainbow, [
      for (var i = 0; i < _rainbow.length; i++) i / (_rainbow.length - 1),
    ]);
  static final _fill = Paint()..style = PaintingStyle.fill;
  static final _stroke = Paint()
    ..style = PaintingStyle.stroke
    ..strokeJoin = StrokeJoin.round
    ..strokeCap = StrokeCap.round;
  static final _shine = Paint()..color = const Color(0x73FFFFFF);
  static const _white = Color(0xFFFFFFFF);
  static const _ink = Color(0xFF1B1F3B);

  /// Paints a tile filling a [size] x [size] box whose top-left is the origin.
  /// [time] drives the spinning and pulsing of boosters.
  static void paint(Canvas canvas, int color, SpecialType special, double size, double time, {bool item = false}) {
    final center = Offset(size / 2, size / 2);
    if (item) {
      _paintItem(canvas, center, size, time);
      return;
    }
    if (special == SpecialType.rainbow) {
      _paintRainbow(canvas, center, size, time);
      return;
    }
    if (special == SpecialType.none) {
      _paintPiece(canvas, color, center, size);
      return;
    }
    // Boosters: a round badge in their color so they read as "special".
    final base = colors[color % colors.length];
    final r = size * 0.4;
    _stroke
      ..color = Color.lerp(base, _ink, 0.45)!
      ..strokeWidth = size * 0.07;
    canvas.drawCircle(center, r, _stroke);
    canvas.drawCircle(center, r, _fill..color = base);
    switch (special) {
      case SpecialType.rocketH:
        _paintArrows(canvas, center, size, horizontal: true);
      case SpecialType.rocketV:
        _paintArrows(canvas, center, size, horizontal: false);
      case SpecialType.bomb:
        _paintBomb(canvas, center, size, time);
      case SpecialType.propeller:
        _paintBlades(canvas, center, size, time);
      case SpecialType.none:
      case SpecialType.rainbow:
        break;
    }
  }

  static void _paintPiece(Canvas canvas, int color, Offset center, double size) {
    final base = colors[color % colors.length];
    final r = size * 0.38;
    final path = _shape(color % colors.length, center, r);
    _stroke
      ..color = Color.lerp(base, const Color(0xFF000000), 0.4)!
      ..strokeWidth = size * 0.07;
    canvas.drawPath(path, _stroke);
    canvas.drawPath(path, _fill..color = base);
    canvas.drawOval(
      Rect.fromCenter(center: center + Offset(-r * 0.32, -r * 0.38), width: r * 0.55, height: r * 0.28),
      _shine,
    );
  }

  /// A double-headed arrow along the direction the rocket clears.
  static void _paintArrows(Canvas canvas, Offset c, double size, {required bool horizontal}) {
    final l = size * 0.27;
    final head = size * 0.1;
    Offset at(double along, double across) => horizontal ? c + Offset(along, across) : c + Offset(across, along);
    final path = Path()
      ..moveTo(at(-l, 0).dx, at(-l, 0).dy)
      ..lineTo(at(l, 0).dx, at(l, 0).dy)
      ..moveTo(at(-l + head, -head).dx, at(-l + head, -head).dy)
      ..lineTo(at(-l, 0).dx, at(-l, 0).dy)
      ..lineTo(at(-l + head, head).dx, at(-l + head, head).dy)
      ..moveTo(at(l - head, -head).dx, at(l - head, -head).dy)
      ..lineTo(at(l, 0).dx, at(l, 0).dy)
      ..lineTo(at(l - head, head).dx, at(l - head, head).dy);
    _outlined(canvas, path, size * 0.075);
  }

  static void _paintBomb(Canvas canvas, Offset c, double size, double time) {
    final r = size * 0.18;
    canvas.drawCircle(c + Offset(0, size * 0.03), r + size * 0.03, _fill..color = _ink);
    canvas.drawCircle(c + Offset(0, size * 0.03), r, _fill..color = _white);
    final fuse = Path()
      ..moveTo(c.dx + r * 0.5, c.dy - r * 0.7)
      ..quadraticBezierTo(c.dx + r * 1.2, c.dy - r * 1.8, c.dx + r * 1.6, c.dy - r * 1.5);
    _outlined(canvas, fuse, size * 0.05);
    final spark = size * (0.05 + 0.02 * sin(time * 20));
    canvas.drawCircle(Offset(c.dx + r * 1.6, c.dy - r * 1.5), spark, _fill..color = const Color(0xFFFFE14A));
  }

  static void _paintBlades(Canvas canvas, Offset c, double size, double time) {
    canvas.save();
    canvas.translate(c.dx, c.dy);
    canvas.rotate(time * 4);
    for (var k = 0; k < 3; k++) {
      canvas.rotate(2 * pi / 3);
      final blade = Rect.fromCenter(center: Offset(0, -size * 0.14), width: size * 0.13, height: size * 0.24);
      canvas.drawOval(blade.inflate(size * 0.025), _fill..color = _ink);
      canvas.drawOval(blade, _fill..color = _white);
    }
    canvas.drawCircle(Offset.zero, size * 0.06, _fill..color = _ink);
    canvas.restore();
  }

  static void _paintRainbow(Canvas canvas, Offset c, double size, double time) {
    final r = size * 0.4;
    canvas.drawCircle(c, r + size * 0.035, _fill..color = _white);
    canvas.save();
    canvas.translate(c.dx, c.dy);
    canvas.rotate(time * 2);
    canvas.drawCircle(Offset.zero, r, _sweep);
    canvas.restore();
    canvas.drawCircle(c, r * 0.35, _fill..color = _white);
  }

  /// Collectible placeholder: a golden egg with a sparkle.
  static void _paintItem(Canvas canvas, Offset c, double size, double time) {
    final egg = Rect.fromCenter(center: c + Offset(0, size * 0.03), width: size * 0.56, height: size * 0.72);
    canvas.drawOval(egg.inflate(size * 0.035), _fill..color = const Color(0xFF8A5A00));
    canvas.drawOval(egg, _fill..color = const Color(0xFFFFC93C));
    canvas.drawOval(
      Rect.fromCenter(center: egg.center + Offset(-size * 0.08, -size * 0.14), width: size * 0.14, height: size * 0.22),
      _fill..color = const Color(0xCCFFF6D0),
    );
    final twinkle = size * (0.05 + 0.02 * sin(time * 6));
    canvas.drawCircle(egg.topRight + Offset(-size * 0.04, size * 0.08), twinkle, _fill..color = _white);
  }

  /// White strokes with a dark outline so icons read on every tile color.
  static void _outlined(Canvas canvas, Path path, double width) {
    canvas.drawPath(
      path,
      _stroke
        ..color = _ink
        ..strokeWidth = width * 1.9,
    );
    canvas.drawPath(
      path,
      _stroke
        ..color = _white
        ..strokeWidth = width,
    );
  }

  static Path _shape(int kind, Offset c, double r) {
    switch (kind) {
      case 0:
        return Path()..addOval(Rect.fromCircle(center: c, radius: r));
      case 1:
        return Path()
          ..addRRect(RRect.fromRectAndRadius(Rect.fromCircle(center: c, radius: r * 0.9), Radius.circular(r * 0.3)));
      case 2:
        return _polygon(c, r * 1.1, 4, -pi / 2);
      case 3:
        return _polygon(c.translate(0, r * 0.15), r * 1.1, 3, -pi / 2);
      case 4:
        return _polygon(c, r, 6, 0);
      default:
        return _star(c, r * 1.08);
    }
  }

  static Path _polygon(Offset c, double r, int sides, double start) {
    final path = Path();
    for (var i = 0; i < sides; i++) {
      final a = start + i * 2 * pi / sides;
      final p = c + Offset(cos(a) * r, sin(a) * r);
      i == 0 ? path.moveTo(p.dx, p.dy) : path.lineTo(p.dx, p.dy);
    }
    return path..close();
  }

  static Path _star(Offset c, double r) {
    final path = Path();
    for (var i = 0; i < 10; i++) {
      final a = -pi / 2 + i * pi / 5;
      final rad = i.isEven ? r : r * 0.5;
      final p = c + Offset(cos(a) * rad, sin(a) * rad);
      i == 0 ? path.moveTo(p.dx, p.dy) : path.lineTo(p.dx, p.dy);
    }
    return path..close();
  }
}
