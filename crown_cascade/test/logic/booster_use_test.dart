import 'package:crown_cascade/logic/level/level_definition.dart';
import 'package:crown_cascade/logic/level/level_session.dart';
import 'package:crown_cascade/logic/meta/booster_type.dart';
import 'package:crown_cascade/logic/models/pos.dart';
import 'package:crown_cascade/logic/models/tile.dart';
import 'package:crown_cascade/logic/turn_resolver.dart';
import 'package:flutter_test/flutter_test.dart';

LevelDefinition level([Map<String, dynamic> changes = const {}]) => LevelDefinition.fromJson({
  'id': 1,
  'moves': 10,
  'colors': 5,
  'board': List.filled(6, '......'),
  'goals': [
    {'type': 'color', 'color': 0, 'count': 99},
  ],
  'stars': [1, 2, 3],
  ...changes,
});

void main() {
  group('hammer', () {
    test('clears one tile without using a move', () {
      final s = LevelSession(level(), seed: 1);
      final id = s.board.tileAt(const Pos(2, 2))!.id;
      final r = s.useHammer(const Pos(2, 2));
      expect(r.usedMove, isFalse);
      expect(s.movesLeft, 10);
      final cleared = r.steps.whereType<ClearStep>().first.cleared;
      expect(cleared.map((t) => t.tileId), contains(id));
    });

    test('removes one box layer', () {
      final s = LevelSession(
        level({
          'boxes': ['......', '..3...', '......', '......', '......', '......'],
          'goals': [
            {'type': 'boxes'},
          ],
        }),
        seed: 1,
      );
      s.useHammer(const Pos(1, 2));
      expect(s.board.cellAt(const Pos(1, 2)).box, 2);
    });

    test('breaks ice and leaves the tile', () {
      final s = LevelSession(
        level({
          'ice': ['......', '......', '..i...', '......', '......', '......'],
        }),
        seed: 1,
      );
      final id = s.board.tileAt(const Pos(2, 2))!.id;
      s.useHammer(const Pos(2, 2));
      expect(s.board.cellAt(const Pos(2, 2)).locked, isFalse);
      expect(s.board.tileAt(const Pos(2, 2))!.id, id);
    });

    test('fires a booster it hits', () {
      final s = LevelSession(level(), seed: 1);
      s.board.placeSpecial(const Pos(3, 3), SpecialType.rocketH);
      final r = s.useHammer(const Pos(3, 3));
      expect(r.steps.whereType<ClearStep>().first.activations.map((a) => a.kind.name), contains('rocketH'));
    });

    test('does nothing on an item or a hole (so it is not used up)', () {
      final s = LevelSession(
        level({
          'board': ['#.....', '......', '......', '......', '......', '......'],
          'items': ['..*...', '......', '......', '......', '......', '......'],
          'goals': [
            {'type': 'items'},
          ],
        }),
        seed: 1,
      );
      expect(s.useHammer(const Pos(0, 2)).steps, isEmpty);
      expect(s.useHammer(const Pos(0, 0)).steps, isEmpty);
    });
  });

  test('the arrow clears a row, through boxes and ice', () {
    final s = LevelSession(
      level({
        'boxes': ['......', '......', '.2....', '......', '......', '......'],
        'ice': ['......', '......', '....i.', '......', '......', '......'],
      }),
      seed: 1,
    );
    final r = s.useArrow(const Pos(2, 0));
    final first = r.steps.whereType<ClearStep>().first;
    // The arrow's own pass takes one layer (cascades afterwards may take more).
    expect(first.boxes.single.layersLeft, 1);
    expect(first.ice.single.pos, const Pos(2, 4));
    expect(first.cleared.map((t) => t.pos), containsAll([const Pos(2, 0), const Pos(2, 5)]));
    expect(s.movesLeft, 10);
  });

  test('the shuffle rearranges the board and leaves it playable', () {
    final s = LevelSession(level(), seed: 1);
    final r = s.useShuffle();
    expect(r.steps.first, isA<ShuffleStep>());
    expect(s.board.hasValidMove, isTrue);
    expect(s.movesLeft, 10);
  });

  group('win and lose checks around boosters', () {
    test('a booster that finishes the goals wins (after the bonus)', () {
      final s = LevelSession(
        level({
          'boxes': ['......', '..1...', '......', '......', '......', '......'],
          'goals': [
            {'type': 'boxes'},
          ],
        }),
        seed: 1,
      );
      s.useHammer(const Pos(1, 2));
      expect(s.state, SessionState.bonus);
      expect(s.movesLeftAtWin, 10);
    });

    test('a booster never causes a loss, and can not be used once the level is over', () {
      final s = LevelSession(level({'moves': 1}), seed: 1);
      final move = s.board.findValidMoves().first;
      s.swap(move.a, move.b);
      expect(s.state, SessionState.lost);
      expect(s.useHammer(const Pos(0, 0)).steps, isEmpty);
      expect(s.useArrow(const Pos(0, 0)).steps, isEmpty);
      expect(s.useShuffle().steps, isEmpty);
      expect(s.state, SessionState.lost);
    });

    test('boosters cannot be used during the bonus round', () {
      final s = LevelSession(
        level({
          'boxes': ['......', '..1...', '......', '......', '......', '......'],
          'goals': [
            {'type': 'boxes'},
          ],
        }),
        seed: 1,
      );
      s.useHammer(const Pos(1, 2));
      expect(s.useHammer(const Pos(3, 3)).steps, isEmpty);
    });
  });

  test('pre-level boosters are placed on the board at the start', () {
    final s = LevelSession(level(), seed: 3, preBoosters: [BoosterType.rocket, BoosterType.bomb, BoosterType.rainbow]);
    final specials = [for (final (_, t) in s.board.tiles) t.special];
    expect(specials.where((x) => x.isRocket), hasLength(1));
    expect(specials.where((x) => x == SpecialType.bomb), hasLength(1));
    expect(specials.where((x) => x == SpecialType.rainbow), hasLength(1));
    expect(s.movesLeft, 10);
  });

  test('pre-level boosters avoid iced tiles and items', () {
    final s = LevelSession(
      level({
        'board': ['......', '......', '......'],
        'ice': ['iiiiii', 'iiiiii', 'iii...'],
        'tiles': null,
      }),
      seed: 1,
      preBoosters: [BoosterType.bomb, BoosterType.bomb, BoosterType.bomb, BoosterType.bomb],
    );
    final placed = [
      for (final (p, t) in s.board.tiles)
        if (t.isSpecial) p,
    ];
    expect(placed, hasLength(3));
    expect(placed.every((p) => !s.board.cellAt(p).locked), isTrue);
  });
}
