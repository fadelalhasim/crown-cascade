import 'dart:ui';

import '../logic/models/tile.dart';
import 'obstacle_painter.dart';
import 'tile_painter.dart';

/// Rasterizes each tile, booster and obstacle look once per cell size, so a
/// frame draws ~80 cached images instead of rebuilding paths and gradients
/// for every tile. Images are made at the screen's pixel ratio to stay sharp,
/// and the whole cache is dropped when the cell size changes.
class SpriteCache {
  static final _images = <String, Image>{};
  static double _cellSize = 0;
  static double _pixelRatio = 1;
  static final _paint = Paint()..filterQuality = FilterQuality.medium;

  /// Call when the board is laid out; changing either value clears the cache.
  static void configure({required double cellSize, required double pixelRatio}) {
    if (cellSize == _cellSize && pixelRatio == _pixelRatio) return;
    clear();
    _cellSize = cellSize;
    _pixelRatio = pixelRatio;
  }

  static void clear() {
    for (final image in _images.values) {
      image.dispose();
    }
    _images.clear();
  }

  static int get cachedCount => _images.length;

  static Image tile(int color, SpecialType special, {bool item = false}) => _get(
    'tile:$color:${special.name}:$item',
    (canvas, size) => TilePainter.paint(canvas, color, special, size, 0, item: item),
  );

  static Image box(int layers) =>
      _get('box:$layers', (c, size) => ObstaclePainter.box(c, Offset.zero & Size.square(size), layers));
  static Image ice() => _get('ice', (c, size) => ObstaclePainter.ice(c, Offset.zero & Size.square(size)));
  static Image grass() => _get('grass', (c, size) => ObstaclePainter.grass(c, Offset.zero & Size.square(size)));
  static Image exit() => _get('exit', (c, size) => ObstaclePainter.exit(c, Offset.zero & Size.square(size)));

  /// Draws [image] filling [dst].
  static void draw(Canvas canvas, Image image, Rect dst) =>
      canvas.drawImageRect(image, Rect.fromLTWH(0, 0, image.width.toDouble(), image.height.toDouble()), dst, _paint);

  static Image _get(String key, void Function(Canvas canvas, double size) painter) {
    final cached = _images[key];
    if (cached != null) return cached;
    final size = _cellSize > 0 ? _cellSize : 48.0;
    final px = (size * _pixelRatio).ceil();
    final recorder = PictureRecorder();
    final canvas = Canvas(recorder)..scale(_pixelRatio);
    painter(canvas, size);
    final picture = recorder.endRecording();
    final image = picture.toImageSync(px, px);
    picture.dispose();
    return _images[key] = image;
  }
}
