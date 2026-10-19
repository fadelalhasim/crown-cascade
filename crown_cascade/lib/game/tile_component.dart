import 'dart:ui';

import 'package:flame/components.dart';

import '../logic/models/tile.dart';
import 'sprite_cache.dart';

/// The visual for one logic tile, matched by [tileId]. Positioned by its
/// center so scale effects pop around the middle.
class TileComponent extends PositionComponent {
  TileComponent({
    required this.tileId,
    required this.color,
    required double cellSize,
    this.special = SpecialType.none,
    this.isItem = false,
    super.position,
  }) : super(size: Vector2.all(cellSize), anchor: Anchor.center);

  final int tileId;
  int color;
  SpecialType special;
  final bool isItem;
  bool selected = false;
  double _time = 0;

  static final _selection = Paint()
    ..style = PaintingStyle.stroke
    ..color = const Color(0xFFFFFFFF);

  @override
  void update(double dt) {
    if (special != SpecialType.none || isItem) _time += dt;
  }

  @override
  void render(Canvas canvas) {
    final image = SpriteCache.tile(color, special, item: isItem);
    final box = Rect.fromLTWH(0, 0, size.x, size.y);
    // Propellers and rainbow balls are round, so spinning the cached image
    // animates them for free.
    final spin = switch (special) {
      SpecialType.propeller => 4.0,
      SpecialType.rainbow => 2.0,
      _ => 0.0,
    };
    if (spin == 0) {
      SpriteCache.draw(canvas, image, box);
    } else {
      canvas
        ..save()
        ..translate(size.x / 2, size.y / 2)
        ..rotate(_time * spin)
        ..translate(-size.x / 2, -size.y / 2);
      SpriteCache.draw(canvas, image, box);
      canvas.restore();
    }
    if (selected) {
      _selection.strokeWidth = size.x * 0.06;
      canvas.drawRRect(
        RRect.fromRectAndRadius(
          Rect.fromLTWH(size.x * 0.05, size.y * 0.05, size.x * 0.9, size.y * 0.9),
          Radius.circular(size.x * 0.18),
        ),
        _selection,
      );
    }
  }
}
