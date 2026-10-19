import 'package:crown_cascade/logic/match_finder.dart';
import 'package:crown_cascade/logic/models/pos.dart';
import 'package:flutter_test/flutter_test.dart';

import 'helpers.dart';

void main() {
  test('filler never matches', () {
    expect(findMatches(boardFrom(List.filled(9, '.........'))), isEmpty);
  });

  test('finds a horizontal line of three', () {
    final groups = findMatches(boardFrom(['........', '.555....', '........']));
    expect(groups, hasLength(1));
    expect(groups.single.cells, unorderedEquals([const Pos(1, 1), const Pos(1, 2), const Pos(1, 3)]));
    expect(groups.single.longestHorizontal, 3);
    expect(groups.single.isLOrT, isFalse);
  });

  test('finds a vertical line of four', () {
    final groups = findMatches(boardFrom(['..5.', '..5.', '..5.', '..5.', '....']));
    expect(groups.single.longestVertical, 4);
    expect(groups.single.cells, hasLength(4));
  });

  test('merges an L shape into one group with its corner', () {
    final groups = findMatches(boardFrom(['5.....', '5.....', '555...', '......']));
    expect(groups, hasLength(1));
    expect(groups.single.cells, hasLength(5));
    expect(groups.single.isLOrT, isTrue);
    expect(groups.single.intersection, const Pos(2, 0));
  });

  test('merges a T shape', () {
    final groups = findMatches(boardFrom(['555...', '.5....', '.5....', '......']));
    expect(groups.single.cells, hasLength(5));
    expect(groups.single.intersection, const Pos(0, 1));
  });

  test('keeps separate lines of the same color apart', () {
    final groups = findMatches(boardFrom(['555.....', '........', '.....555']));
    expect(groups, hasLength(2));
  });

  test('blocked cells break a line', () {
    expect(findMatches(boardFrom(['55#5....', '........'])), isEmpty);
  });
}
