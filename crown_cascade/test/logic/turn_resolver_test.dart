import 'package:crown_cascade/logic/match_finder.dart';
import 'package:crown_cascade/logic/models/pos.dart';
import 'package:crown_cascade/logic/turn_resolver.dart';
import 'package:flutter_test/flutter_test.dart';

import 'helpers.dart';

void main() {
  test('an invalid swap is reported and undone', () {
    final b = boardFrom(['....', '....', '....']);
    final before = b.tileAt(const Pos(0, 0))!.id;
    final result = TurnResolver.swap(b, const Pos(0, 0), const Pos(0, 1));
    expect(result.usedMove, isFalse);
    expect(result.steps.single, isA<SwapStep>().having((s) => s.valid, 'valid', false));
    expect(b.tileAt(const Pos(0, 0))!.id, before);
  });

  test('non-adjacent swaps do nothing', () {
    final b = boardFrom(['....', '....']);
    expect(TurnResolver.swap(b, const Pos(0, 0), const Pos(1, 1)).steps, isEmpty);
  });

  test('a valid swap clears, refills and leaves a stable board', () {
    final b = boardFrom(['.........', '.55.5....', '.........', '.........']);
    final result = TurnResolver.swap(b, const Pos(1, 4), const Pos(1, 3));
    expect(result.usedMove, isTrue);
    expect(result.steps.first, isA<SwapStep>().having((s) => s.valid, 'valid', true));
    final firstClear = result.steps.whereType<ClearStep>().first;
    expect(firstClear.cleared.map((t) => t.pos), unorderedEquals([const Pos(1, 1), const Pos(1, 2), const Pos(1, 3)]));
    expect(firstClear.score, 30);
    expect(result.steps[2], isA<GravityStep>());
    expect(isFull(b), isTrue);
    expect(findMatches(b), isEmpty);
  });

  test('a match that drops tiles into a new line cascades', () {
    // Swapping the 4 in row 3 makes 4-4-4; column 1 then drops into 5-5-5.
    final b = boardFrom(['.4......', '.5......', '.5......', '4.44....', '.5......']);
    final result = TurnResolver.swap(b, const Pos(3, 0), const Pos(3, 1));
    final clears = result.steps.whereType<ClearStep>().toList();
    expect(clears.length, greaterThanOrEqualTo(2));
    expect(clears[0].cascade, 0);
    expect(clears[1].cascade, 1);
    expect(clears[1].cleared.map((t) => t.pos), containsAll([const Pos(2, 1), const Pos(3, 1), const Pos(4, 1)]));
    expect(clears[1].score, clears[1].cleared.length * 20);
    expect(isFull(b), isTrue);
    expect(findMatches(b), isEmpty);
  });
}
