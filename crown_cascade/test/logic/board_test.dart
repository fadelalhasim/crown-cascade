import 'package:crown_cascade/logic/board.dart';
import 'package:crown_cascade/logic/match_finder.dart';
import 'package:crown_cascade/logic/models/board_config.dart';
import 'package:crown_cascade/logic/models/pos.dart';
import 'package:flutter_test/flutter_test.dart';

import 'helpers.dart';

void main() {
  test('generated boards have no matches and at least one move', () {
    for (var seed = 0; seed < 50; seed++) {
      final b = Board.generate(const BoardConfig(colorCount: 5), seed: seed);
      expect(findMatches(b), isEmpty, reason: 'seed $seed');
      expect(b.hasValidMove, isTrue, reason: 'seed $seed');
      expect(isFull(b), isTrue);
    }
  });

  test('generation respects the level shape', () {
    final b = Board.generate(BoardConfig.fromShape(['#...#', '.....', '.....', '#...#']), seed: 3);
    expect(b.tileAt(const Pos(0, 0)), isNull);
    expect(b.tileAt(const Pos(0, 1)), isNotNull);
    expect(findMatches(b), isEmpty);
  });

  test('finds valid moves', () {
    final b = boardFrom(['........', '.55.5...', '........']);
    final moves = b.findValidMoves();
    expect(moves.any((m) => {m.a, m.b}.containsAll({const Pos(1, 3), const Pos(1, 4)})), isTrue);
  });

  test('shuffle keeps the same tiles and leaves a playable board', () {
    final b = Board.generate(const BoardConfig(colorCount: 5), seed: 9);
    final ids = b.positions.map((p) => b.tileAt(p)!.id).toSet();
    b.shuffle();
    expect(b.positions.map((p) => b.tileAt(p)!.id).toSet(), ids);
    expect(findMatches(b), isEmpty);
    expect(b.hasValidMove, isTrue);
  });
}
