import 'package:crown_cascade/logic/gravity.dart';
import 'package:crown_cascade/logic/models/pos.dart';
import 'package:flutter_test/flutter_test.dart';

import 'helpers.dart';

void main() {
  test('tiles fall into the gap and the column refills from the top', () {
    final b = boardFrom(['...', '._.', '._.', '...']);
    final topId = b.tileAt(const Pos(0, 1))!.id;
    final result = applyGravity(b);
    expect(isFull(b), isTrue);
    expect(b.tileAt(const Pos(2, 1))!.id, topId);
    expect(result.falls.single.from, const Pos(0, 1));
    expect(result.falls.single.to, const Pos(2, 1));
    expect(result.spawns.map((s) => s.to), [const Pos(1, 1), const Pos(0, 1)]);
    expect(result.spawns.map((s) => s.startRow), [-1, -2]);
  });

  test('tiles fall through blocked cells', () {
    final b = boardFrom(['...', '.#.', '._.']);
    final topId = b.tileAt(const Pos(0, 1))!.id;
    applyGravity(b);
    expect(b.tileAt(const Pos(2, 1))!.id, topId);
    expect(b.tileAt(const Pos(1, 1)), isNull);
    expect(isFull(b), isTrue);
  });

  test('a full board does nothing', () {
    expect(applyGravity(boardFrom(['...', '...'])).isEmpty, isTrue);
  });
}
