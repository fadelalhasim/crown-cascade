/// Size, colors and shape of a board.
///
/// [shape] rows use '.' for a playable cell and '#' for a blocked one. When it
/// is null the whole [rows] x [cols] grid is playable.
class BoardConfig {
  const BoardConfig({this.rows = 9, this.cols = 9, this.colorCount = 5, this.shape})
    : assert(colorCount >= 3 && colorCount <= 6);

  factory BoardConfig.fromShape(List<String> shape, {int colorCount = 5}) =>
      BoardConfig(rows: shape.length, cols: shape.first.length, colorCount: colorCount, shape: shape);

  final int rows;
  final int cols;
  final int colorCount;
  final List<String>? shape;

  bool isPlayable(int r, int c) => shape == null || shape![r][c] != '#';
}
