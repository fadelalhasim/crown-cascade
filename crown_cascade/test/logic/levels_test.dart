import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:crown_cascade/logic/bot/greedy_player.dart';
import 'package:crown_cascade/logic/gravity.dart';
import 'package:crown_cascade/logic/level/goal.dart';
import 'package:crown_cascade/logic/level/level_definition.dart';
import 'package:crown_cascade/logic/level/level_session.dart';
import 'package:crown_cascade/logic/match_finder.dart';
import 'package:crown_cascade/logic/models/pos.dart';
import 'package:crown_cascade/logic/turn_resolver.dart';
import 'package:flutter_test/flutter_test.dart';

/// A valid little level; [changes] replace or add keys.
Map<String, dynamic> levelJson([Map<String, dynamic> changes = const {}]) => {
  'id': 1,
  'name': 'Test',
  'moves': 5,
  'colors': 3,
  'board': ['....', '....', '....', '....'],
  // No ready-made match; swapping (0,2) with (1,2) makes 0-0-0 in row 0.
  'tiles': ['0012', '1201', '2120', '0212'],
  'goals': [
    {'type': 'color', 'color': 0, 'count': 3},
  ],
  'stars': [10, 100000, 200000],
  ...changes,
};

LevelDefinition parse(Map<String, dynamic> json) => LevelDefinition.fromJson(json, source: 'test.json');

/// The error messages the parser reports for [json].
List<String> errorsOf(Map<String, dynamic> json) {
  try {
    parse(json);
  } on LevelFormatException catch (e) {
    return e.errors;
  }
  fail('expected the level to be rejected');
}

List<LevelDefinition> shippedLevels() {
  final files = Directory('assets/levels').listSync().whereType<File>().where((f) => f.path.endsWith('.json')).toList()
    ..sort((a, b) => a.path.compareTo(b.path));
  return [for (final f in files) LevelDefinition.fromJson(jsonDecode(f.readAsStringSync()), source: f.path)];
}

void main() {
  group('loading level files', () {
    test('reads every layer', () {
      final level = parse(
        levelJson({
          'boxes': ['....', '.2..', '....', '....'],
          'grass': ['g...', '....', '....', '....'],
          'ice': ['....', '....', '..i.', '....'],
          'items': ['...*', '....', '....', '....'],
          'itemSpawns': 2,
          'goals': [
            {'type': 'boxes'},
            {'type': 'grass'},
            {'type': 'items', 'count': 3},
          ],
          'tiles': null,
        }),
      );
      expect(level.boxes, {const Pos(1, 1): 2});
      expect(level.grass, {const Pos(0, 0)});
      expect(level.ice, {const Pos(2, 2)});
      expect(level.items, {const Pos(0, 3)});
      expect(level.totalItems, 3);
      expect(level.goals.map((g) => (g.type, g.count)), [
        (GoalType.boxes, 1),
        (GoalType.grass, 1),
        (GoalType.items, 3),
      ]);
    });

    test('box, grass and item goals default to everything on the level', () {
      final level = parse(
        levelJson({
          'boxes': ['1..1', '....', '....', '....'],
          'goals': [
            {'type': 'boxes'},
          ],
          'tiles': null,
        }),
      );
      expect(level.goals.single.count, 2);
    });

    test('every shipped level loads, with ids 1 to 20 in order', () {
      final levels = shippedLevels();
      expect(levels.map((l) => l.id), List.generate(20, (i) => i + 1));
    });
  });

  group('rejecting bad level files', () {
    test('a layer that does not match the board size', () {
      expect(
        errorsOf(
          levelJson({
            'boxes': ['....', '....', '....'],
          }),
        ),
        [contains('"boxes" must be 4 rows of 4')],
      );
    });

    test('an obstacle on a hole', () {
      final errors = errorsOf(
        levelJson({
          'board': ['#...', '....', '....', '....'],
          'grass': ['g...', '....', '....', '....'],
          'tiles': null,
        }),
      );
      expect(errors.single, contains('on a hole at row 1, column 1'));
    });

    test('a goal that asks for more than the level has', () {
      final errors = errorsOf(
        levelJson({
          'boxes': ['1...', '....', '....', '....'],
          'goals': [
            {'type': 'boxes', 'count': 4},
          ],
          'tiles': null,
        }),
      );
      expect(errors.single, contains('asks for 4 boxes but the level only has 1'));
    });

    test('a goal for something the level does not have', () {
      expect(
        errorsOf(
          levelJson({
            'goals': [
              {'type': 'grass'},
            ],
          }),
        ).single,
        contains('the level has no grass cells'),
      );
    });

    test('a color goal outside the level colors', () {
      expect(
        errorsOf(
          levelJson({
            'goals': [
              {'type': 'color', 'color': 3, 'count': 5},
            ],
          }),
        ).single,
        contains('from 0 to 2'),
      );
    });

    test('items without an items goal, and a box blocking their exit', () {
      final errors = errorsOf(
        levelJson({
          'items': ['*...', '....', '....', '....'],
          'boxes': ['....', '....', '....', '.1..'],
          'tiles': null,
        }),
      );
      expect(errors, contains(contains('no "items" goal')));
      expect(errors, contains(contains('bottom cell of column 2 has a box')));
    });

    test('a box sharing its cell with another obstacle', () {
      final errors = errorsOf(
        levelJson({
          'boxes': ['1...', '....', '....', '....'],
          'ice': ['i...', '....', '....', '....'],
          'tiles': null,
        }),
      );
      expect(errors.single, contains('has a box and ice'));
    });

    test('bad numbers and stars are all reported together', () {
      final errors = errorsOf(
        levelJson({
          'moves': 0,
          'colors': 9,
          'stars': [300, 200, 100],
        }),
      );
      expect(errors, contains(contains('"moves"')));
      expect(errors, contains(contains('"colors"')));
      expect(errors, contains(contains('"stars" must be positive and increasing')));
    });

    test('a missing field', () {
      final json = levelJson()..remove('moves');
      expect(errorsOf(json), contains('missing "moves"'));
    });
  });

  group('goals and game flow', () {
    test('completing the goals wins, after the bonus round', () {
      final s = LevelSession(parse(levelJson()), seed: 1);
      s.swap(const Pos(0, 2), const Pos(1, 2));
      expect(s.goals.allDone, isTrue);
      expect(s.state, SessionState.bonus);
      expect(s.movesLeftAtWin, 4);
      final before = s.score;
      final bonus = s.playBonus();
      expect(s.state, SessionState.won);
      expect(bonus.steps.whereType<BonusStep>().single.converted, hasLength(4));
      expect(s.score, greaterThanOrEqualTo(before + 4 * LevelSession.bonusPointsPerMove));
      expect(s.movesLeft, 0);
      expect(s.stars, 1);
    });

    test('stars follow the score thresholds', () {
      final s = LevelSession(
        parse(
          levelJson({
            'stars': [1, 2, 3],
          }),
        ),
        seed: 1,
      );
      s.swap(const Pos(0, 2), const Pos(1, 2));
      s.playBonus();
      expect(s.stars, 3);
    });

    test('running out of moves loses, and +5 moves resumes', () {
      final s = LevelSession(
        parse(
          levelJson({
            'moves': 1,
            'goals': [
              {'type': 'color', 'color': 0, 'count': 40},
            ],
          }),
        ),
        seed: 1,
      );
      s.swap(const Pos(0, 2), const Pos(1, 2));
      expect(s.state, SessionState.lost);
      expect(s.swap(const Pos(0, 0), const Pos(0, 1)).steps, isEmpty);
      s.addMoves();
      expect(s.state, SessionState.playing);
      expect(s.movesLeft, 5);
    });

    test('an invalid swap does not cost a move', () {
      final s = LevelSession(parse(levelJson()), seed: 1);
      s.swap(const Pos(3, 0), const Pos(3, 1));
      expect(s.movesLeft, 5);
    });

    test('the tracker counts colors, broken boxes, grass and items', () {
      final t = GoalTracker([
        const GoalSpec(GoalType.color, 2, color: 1),
        const GoalSpec(GoalType.boxes, 1),
        const GoalSpec(GoalType.grass, 1),
        const GoalSpec(GoalType.items, 1),
      ]);
      t.apply(
        const ClearStep(
          cleared: [ClearedTile(1, Pos(0, 0), 1, .none, 0), ClearedTile(2, Pos(0, 1), 1, .none, 0)],
          activations: [],
          created: [],
          converted: [],
          boxes: [BoxHit(Pos(1, 0), 1, 0)],
          grass: [CellEvent(Pos(0, 0), 0)],
          cascade: 0,
          score: 0,
        ),
      );
      expect(t.goals.map((g) => g.remaining), [0, 1, 0, 1]);
      t.apply(
        const ClearStep(
          cleared: [],
          activations: [],
          created: [],
          converted: [],
          boxes: [BoxHit(Pos(1, 0), 0, 0)],
          cascade: 0,
          score: 0,
        ),
      );
      t.apply(const CollectStep([(9, Pos(3, 0))]));
      expect(t.allDone, isTrue);
    });
  });

  test('every shipped level stays stable through real play', () {
    for (final level in shippedLevels()) {
      for (var seed = 0; seed < 3; seed++) {
        final s = LevelSession(level, seed: seed);
        expect(findMatches(s.board), isEmpty, reason: 'level ${level.id} starts with a match');
        final bot = GreedyPlayer(Random(seed));
        for (var turn = 0; turn < 12 && s.state == SessionState.playing; turn++) {
          final move = bot.choose(s)!;
          s.swap(move.a, move.b);
          final reason = 'level ${level.id}, seed $seed, turn $turn';
          expect(findMatches(s.board), isEmpty, reason: reason);
          expect(applyGravity(s.board).isEmpty, isTrue, reason: '$reason: tiles still falling');
          expect(s.board.hasValidMove, isTrue, reason: '$reason: no move left');
        }
      }
    }
  });
}
