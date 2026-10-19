import 'board.dart';
import 'models/pos.dart';

/// A set of same-colored tiles that clear together. Lines and 2x2 squares that
/// share a tile are merged, so L and T shapes come out as one group.
class MatchGroup {
  const MatchGroup({
    required this.cells,
    required this.color,
    required this.longestHorizontal,
    required this.longestVertical,
    this.intersection,
    this.hasSquare = false,
  });

  final List<Pos> cells;
  final int color;
  final int longestHorizontal;
  final int longestVertical;

  /// The tile shared by a horizontal and a vertical line (L/T corner), if any.
  final Pos? intersection;

  /// Whether the group contains a 2x2 block.
  final bool hasSquare;

  bool get isLOrT => longestHorizontal >= 3 && longestVertical >= 3;
  int get longestLine => longestHorizontal > longestVertical ? longestHorizontal : longestVertical;
}

/// Finds every horizontal/vertical line of 3+ and every 2x2 square of
/// matchable tiles, merging shapes that share a tile (union-find).
List<MatchGroup> findMatches(Board board) {
  final rows = board.rows;
  final cols = board.cols;
  final n = rows * cols;
  final parent = List<int>.generate(n, (i) => i);
  int find(int i) {
    while (parent[i] != i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  }

  void union(int a, int b) => parent[find(a)] = find(b);

  final hLen = List<int>.filled(n, 0);
  final vLen = List<int>.filled(n, 0);
  final matched = List<bool>.filled(n, false);
  final square = List<bool>.filled(n, false);

  for (var r = 0; r < rows; r++) {
    var c = 0;
    while (c < cols) {
      final color = board.colorAt(r, c);
      var e = c;
      if (color >= 0) {
        while (e + 1 < cols && board.colorAt(r, e + 1) == color) {
          e++;
        }
      }
      final len = e - c + 1;
      if (color >= 0 && len >= 3) {
        for (var k = c; k <= e; k++) {
          final i = r * cols + k;
          matched[i] = true;
          hLen[i] = len;
          union(i, r * cols + c);
        }
      }
      c = e + 1;
    }
  }
  for (var c = 0; c < cols; c++) {
    var r = 0;
    while (r < rows) {
      final color = board.colorAt(r, c);
      var e = r;
      if (color >= 0) {
        while (e + 1 < rows && board.colorAt(e + 1, c) == color) {
          e++;
        }
      }
      final len = e - r + 1;
      if (color >= 0 && len >= 3) {
        for (var k = r; k <= e; k++) {
          final i = k * cols + c;
          matched[i] = true;
          vLen[i] = len;
          union(i, r * cols + c);
        }
      }
      r = e + 1;
    }
  }

  for (var r = 0; r + 1 < rows; r++) {
    for (var c = 0; c + 1 < cols; c++) {
      final color = board.colorAt(r, c);
      if (color < 0 ||
          board.colorAt(r, c + 1) != color ||
          board.colorAt(r + 1, c) != color ||
          board.colorAt(r + 1, c + 1) != color) {
        continue;
      }
      for (final i in [r * cols + c, r * cols + c + 1, (r + 1) * cols + c, (r + 1) * cols + c + 1]) {
        matched[i] = true;
        square[i] = true;
        union(i, r * cols + c);
      }
    }
  }

  final byRoot = <int, List<int>>{};
  for (var i = 0; i < n; i++) {
    if (matched[i]) byRoot.putIfAbsent(find(i), () => []).add(i);
  }

  return [
    for (final idxs in byRoot.values)
      () {
        var maxH = 0;
        var maxV = 0;
        Pos? corner;
        var hasSquare = false;
        for (final i in idxs) {
          if (hLen[i] > maxH) maxH = hLen[i];
          if (vLen[i] > maxV) maxV = vLen[i];
          if (hLen[i] >= 3 && vLen[i] >= 3) corner = Pos(i ~/ cols, i % cols);
          if (square[i]) hasSquare = true;
        }
        final first = idxs.first;
        return MatchGroup(
          cells: [for (final i in idxs) Pos(i ~/ cols, i % cols)],
          color: board.colorAt(first ~/ cols, first % cols),
          longestHorizontal: maxH,
          longestVertical: maxV,
          intersection: corner,
          hasSquare: hasSquare,
        );
      }(),
  ];
}
