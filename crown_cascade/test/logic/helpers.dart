import 'package:crown_cascade/logic/board.dart';

/// Builds a board from an overlay: '.' becomes a filler color that never
/// matches ((r + 2c) % 5), '5' is the test color, '#' blocked, '_' empty.
Board boardFrom(List<String> overlay, {int seed = 1}) {
  final rows = [
    for (var r = 0; r < overlay.length; r++)
      [for (var c = 0; c < overlay[r].length; c++) overlay[r][c] == '.' ? '${(r + 2 * c) % 5}' : overlay[r][c]].join(),
  ];
  return Board.fromRows(rows, colorCount: 6, seed: seed);
}

bool isFull(Board b) => b.positions.every((p) => !b.cellAt(p).playable || b.tileAt(p) != null);
