import 'package:crown_cascade/logic/activation.dart';
import 'package:crown_cascade/logic/board.dart';
import 'package:crown_cascade/logic/clear_pass.dart';
import 'package:crown_cascade/logic/match_finder.dart';
import 'package:crown_cascade/logic/models/pos.dart';
import 'package:crown_cascade/logic/models/tile.dart';
import 'package:crown_cascade/logic/turn_resolver.dart';
import 'package:flutter_test/flutter_test.dart';

import 'helpers.dart';

/// Propellers in these tests always land on [target].
TargetPicker landOn(Pos target) =>
    (board, taken, origin) => target;

ClearStep pass(Board b, {List<Pos> swap = const [], List<Activation> acts = const [], Pos target = const Pos(0, 0)}) =>
    ClearPass(b, pickTarget: landOn(target)).run(groups: findMatches(b), activations: acts, swapCells: swap)!;

Set<Pos> clearedCells(ClearStep s) => s.cleared.map((t) => t.pos).toSet();

Activation combo(Board b, Pos moved, Pos other) => comboActivation(b.tileAt(moved)!, b.tileAt(other)!, moved);

Set<Pos> rect(int r0, int c0, int r1, int c1) => {
  for (var r = r0; r <= r1; r++)
    for (var c = c0; c <= c1; c++) Pos(r, c),
};

final open7 = List.filled(7, '.......');

List<String> withAt(List<String> rows, Map<Pos, String> marks) => [
  for (var r = 0; r < rows.length; r++)
    [for (var c = 0; c < rows[r].length; c++) marks[Pos(r, c)] ?? rows[r][c]].join(),
];

void main() {
  group('creating specials', () {
    test('horizontal 4 makes a row rocket where the player swapped', () {
      final s = pass(boardFrom(['........', '.5555...', '........']), swap: [const Pos(1, 3)]);
      expect(s.created.single.tile.special, SpecialType.rocketH);
      expect(s.created.single.pos, const Pos(1, 3));
      expect(s.created.single.tile.color, 5);
    });

    test('vertical 4 makes a column rocket', () {
      final s = pass(boardFrom(['..5.', '..5.', '..5.', '..5.', '....']), swap: [const Pos(0, 2)]);
      expect(s.created.single.tile.special, SpecialType.rocketV);
      expect(s.created.single.pos, const Pos(0, 2));
    });

    test('an L shape makes a bomb at the corner when made by a cascade', () {
      final s = pass(boardFrom(['5.....', '5.....', '555...', '......']));
      expect(s.created.single.tile.special, SpecialType.bomb);
      expect(s.created.single.pos, const Pos(2, 0));
    });

    test('a T shape makes a bomb', () {
      final s = pass(boardFrom(['555...', '.5....', '.5....', '......']));
      expect(s.created.single.tile.special, SpecialType.bomb);
      expect(s.created.single.pos, const Pos(0, 1));
    });

    test('a 2x2 square makes a propeller', () {
      final s = pass(boardFrom(['......', '.55...', '.55...', '......']), swap: [const Pos(2, 2)]);
      expect(s.created.single.tile.special, SpecialType.propeller);
      expect(s.created.single.pos, const Pos(2, 2));
      expect(s.cleared, hasLength(4));
    });

    test('5 in a line makes a colorless rainbow ball', () {
      final s = pass(boardFrom(['.......', '.55555.', '.......']));
      expect(s.created.single.tile.special, SpecialType.rainbow);
      expect(s.created.single.tile.color, -1);
    });

    test('a cascade places the booster at the middle of the match', () {
      final s = pass(boardFrom(['........', '.5555...', '........']));
      expect(s.created.single.pos, const Pos(1, 2));
    });

    test('a line of 3 makes nothing', () {
      expect(pass(boardFrom(['......', '.555..', '......'])).created, isEmpty);
    });
  });

  group('priority: 5 > L/T > 2x2 > 4', () {
    test('a line of 5 with a branch makes a rainbow, not a bomb', () {
      final s = pass(boardFrom(['55555', '..5..', '..5..', '.....']));
      expect(s.created.single.tile.special, SpecialType.rainbow);
    });

    test('an L that contains a square makes a bomb, not a propeller', () {
      final s = pass(boardFrom(['55....', '555...', '5.....', '......']));
      expect(s.created.single.tile.special, SpecialType.bomb);
    });

    test('a line of 4 with a square makes a propeller, not a rocket', () {
      final s = pass(boardFrom(['5555..', '55....', '......']));
      expect(s.created.single.tile.special, SpecialType.propeller);
    });
  });

  group('activating specials', () {
    test('a matched rocket clears its row', () {
      final s = pass(boardFrom(['........', '.55h....', '........']));
      expect(clearedCells(s), rect(1, 0, 1, 7));
      expect(s.activations.single.kind, ActivationKind.rocketH);
    });

    test('a matched vertical rocket clears its column', () {
      final s = pass(boardFrom(['....', '.55v', '....', '....']));
      expect(clearedCells(s), {...rect(0, 3, 3, 3), const Pos(1, 1), const Pos(1, 2)});
    });

    test('a matched bomb clears the 3x3 around it', () {
      final s = pass(boardFrom(['.....', '.....', '.55b.', '.....', '.....']));
      expect(clearedCells(s), {...rect(1, 2, 3, 4), const Pos(2, 1)});
    });

    test('a matched propeller hits its neighbors and its target', () {
      final s = pass(boardFrom(['......', '......', '.55p..', '......', '.....5']), target: const Pos(4, 5));
      expect(clearedCells(s), containsAll([const Pos(1, 3), const Pos(3, 3), const Pos(2, 4), const Pos(4, 5)]));
      expect(s.activations.single.targets, [const Pos(4, 5)]);
    });

    test('a rainbow swapped with a tile clears every tile of that color', () {
      final b = boardFrom(['5.....', '..R5..', '......', '....5.']);
      final result = TurnResolver.swap(b, const Pos(1, 2), const Pos(1, 3));
      final s = result.steps.whereType<ClearStep>().first;
      expect(s.activations.first.kind, ActivationKind.rainbow);
      expect(s.activations.first.color, 5);
      expect(s.cleared.where((t) => t.color == 5), hasLength(3));
    });
  });

  group('chain reactions', () {
    test('a rocket that hits another booster sets it off', () {
      final b = boardFrom(['........', 'H....V..', '........', '........']);
      final s = pass(b, acts: [singleActivation(b.tileAt(const Pos(1, 0))!, const Pos(1, 0))]);
      expect(s.activations.map((a) => a.kind), [ActivationKind.rocketH, ActivationKind.rocketV]);
      expect(clearedCells(s), {...rect(1, 0, 1, 7), ...rect(0, 5, 3, 5)});
    });

    test('chains go several boosters deep and fire later each time', () {
      final b = boardFrom(['.......', 'H..V...', '.......', '...B...', '.......']);
      final s = pass(b, acts: [singleActivation(b.tileAt(const Pos(1, 0))!, const Pos(1, 0))]);
      expect(s.activations.map((a) => a.kind), [ActivationKind.rocketH, ActivationKind.rocketV, ActivationKind.bomb]);
      final delays = s.activations.map((a) => a.delay).toList();
      expect(delays[1], greaterThan(delays[0]));
      expect(delays[2], greaterThan(delays[1]));
      expect(clearedCells(s), containsAll(rect(2, 2, 4, 4)));
    });

    test('a rainbow hit by a blast clears the most common color', () {
      final b = boardFrom(['H..R...', '1.1.1.1', '.......']);
      final s = pass(b, acts: [singleActivation(b.tileAt(const Pos(0, 0))!, const Pos(0, 0))]);
      final rainbow = s.activations.firstWhere((a) => a.kind == ActivationKind.rainbow);
      expect(rainbow.color, isNotNull);
      expect(s.cleared.where((t) => t.color == rainbow.color && t.pos.r > 0), isNotEmpty);
    });

    test('each booster fires only once even if hit twice', () {
      final b = boardFrom(['.......', 'H..V...', '...V...', '.......']);
      final s = pass(b, acts: [singleActivation(b.tileAt(const Pos(1, 0))!, const Pos(1, 0))]);
      expect(s.activations, hasLength(3));
    });
  });

  group('combos', () {
    test('rocket + rocket clears a cross', () {
      final b = boardFrom(withAt(open7, {const Pos(3, 3): 'H', const Pos(3, 4): 'V'}));
      final s = pass(b, acts: [combo(b, const Pos(3, 4), const Pos(3, 3))]);
      expect(s.activations.first.kind, ActivationKind.cross);
      expect(clearedCells(s), {...rect(3, 0, 3, 6), ...rect(0, 4, 6, 4)});
    });

    test('rocket + bomb clears three rows and three columns', () {
      final b = boardFrom(withAt(open7, {const Pos(3, 3): 'H', const Pos(3, 4): 'B'}));
      final s = pass(b, acts: [combo(b, const Pos(3, 3), const Pos(3, 4))]);
      expect(s.activations.first.kind, ActivationKind.bigCross);
      expect(clearedCells(s), {...rect(2, 0, 4, 6), ...rect(0, 2, 6, 4)});
    });

    test('bomb + bomb clears a 5x5 area', () {
      final b = boardFrom(withAt(open7, {const Pos(3, 3): 'B', const Pos(3, 4): 'B'}));
      final s = pass(b, acts: [combo(b, const Pos(3, 3), const Pos(3, 4))]);
      expect(s.activations.first.kind, ActivationKind.bigBomb);
      expect(clearedCells(s), rect(1, 1, 5, 5));
    });

    test('propeller + rocket flies the rocket to the target', () {
      final b = boardFrom(withAt(open7, {const Pos(3, 3): 'P', const Pos(3, 4): 'H'}));
      final s = pass(b, acts: [combo(b, const Pos(3, 3), const Pos(3, 4))], target: const Pos(6, 1));
      expect(s.activations.map((a) => a.kind), [ActivationKind.propeller, ActivationKind.rocketH]);
      expect(s.activations[1].origin, const Pos(6, 1));
      expect(clearedCells(s), containsAll(rect(6, 0, 6, 6)));
    });

    test('propeller + bomb drops the bomb on the target', () {
      final b = boardFrom(withAt(open7, {const Pos(3, 3): 'B', const Pos(3, 4): 'P'}));
      final s = pass(b, acts: [combo(b, const Pos(3, 3), const Pos(3, 4))], target: const Pos(0, 0));
      expect(s.activations[1].kind, ActivationKind.bomb);
      expect(clearedCells(s), containsAll(rect(0, 0, 1, 1)));
    });

    test('propeller + propeller sends out three propellers', () {
      final b = boardFrom(withAt(open7, {const Pos(3, 3): 'P', const Pos(3, 4): 'P'}));
      final s = ClearPass(b).run(groups: const [], activations: [combo(b, const Pos(3, 3), const Pos(3, 4))])!;
      expect(s.activations.first.kind, ActivationKind.tripleProp);
      expect(s.activations.first.targets.toSet(), hasLength(3));
    });

    for (final (letter, kind) in [('h', SpecialType.rocketH), ('b', SpecialType.bomb), ('p', SpecialType.propeller)]) {
      test('rainbow + ${kind.name} turns that color into ${kind.name}s that all fire', () {
        final b = boardFrom(
          withAt(open7, {
            const Pos(3, 3): 'R',
            const Pos(3, 4): letter,
            const Pos(0, 0): '5',
            const Pos(6, 6): '5',
            const Pos(0, 6): '5',
          }),
        );
        final s = pass(b, acts: [combo(b, const Pos(3, 3), const Pos(3, 4))]);
        expect(s.activations.first.kind, ActivationKind.rainbowConvert);
        expect(s.converted.map((c) => c.pos).toSet(), {const Pos(0, 0), const Pos(6, 6), const Pos(0, 6)});
        for (final c in s.converted) {
          expect(kind == SpecialType.rocketH ? c.special.isRocket : c.special == kind, isTrue);
        }
        // The three converted tiles fire too.
        expect(s.activations.length, greaterThanOrEqualTo(4));
      });
    }

    test('rainbow + rainbow clears the whole board', () {
      final b = boardFrom(withAt(open7, {const Pos(3, 3): 'R', const Pos(3, 4): 'R'}));
      final s = pass(b, acts: [combo(b, const Pos(3, 3), const Pos(3, 4))]);
      expect(s.activations.first.kind, ActivationKind.clearAll);
      expect(s.cleared, hasLength(49));
    });

    test('swapping two specials goes through the resolver as a combo', () {
      final b = boardFrom(withAt(open7, {const Pos(3, 3): 'H', const Pos(3, 4): 'V'}));
      final result = TurnResolver.swap(b, const Pos(3, 3), const Pos(3, 4));
      expect(result.usedMove, isTrue);
      final s = result.steps.whereType<ClearStep>().first;
      expect(s.activations.first.kind, ActivationKind.cross);
      expect(s.activations.first.origin, const Pos(3, 4));
    });
  });

  group('swap rules', () {
    test('two specials can always be swapped', () {
      final b = boardFrom(['HB..', '....']);
      expect(b.findValidMoves().any((m) => {m.a, m.b}.containsAll({const Pos(0, 0), const Pos(0, 1)})), isTrue);
    });

    test('a rainbow can swap with any tile', () {
      final b = boardFrom(['R...', '....']);
      expect(b.findValidMoves().where((m) => m.a == const Pos(0, 0) || m.b == const Pos(0, 0)), hasLength(2));
    });

    test('a rocket next to a plain tile needs a match', () {
      final b = boardFrom(['H.', '..']);
      expect(TurnResolver.swap(b, const Pos(0, 0), const Pos(0, 1)).usedMove, isFalse);
    });

    test('colored boosters match with their color', () {
      final b = boardFrom(['......', '.55h..', '......']);
      expect(findMatches(b).single.cells, hasLength(3));
    });
  });

  group('hints and shuffle', () {
    test('the hint is a valid move', () {
      final b = boardFrom(['........', '.55.5...', '........']);
      final hint = b.findHint()!;
      expect({hint.a, hint.b}, {const Pos(1, 3), const Pos(1, 4)});
    });

    test('a dead board has no hint and shuffling gives it a move', () {
      final b = Board.fromRows(['012', '120', '201'], colorCount: 3);
      expect(b.hasValidMove, isFalse);
      expect(b.findHint(), isNull);
      b.shuffle();
      expect(b.hasValidMove, isTrue);
    });

    test('shuffle guarantees a move even when the colors cannot be arranged', () {
      // Two colors in a 2x4 block: no arrangement avoids every match.
      final b = Board.fromRows(['0101', '1010'], colorCount: 2);
      b.shuffle();
      expect(b.hasValidMove, isTrue);
    });

    test('shuffle leaves boosters where they are', () {
      final b = boardFrom(['H.......', '........', '........', '.......B']);
      final rocket = b.tileAt(const Pos(0, 0))!.id;
      b.shuffle();
      expect(b.tileAt(const Pos(0, 0))!.id, rocket);
    });

    test('the resolver shuffles a dead board and reports it', () {
      final b = Board.fromRows(['012', '120', '201'], colorCount: 3);
      final steps = <TurnStep>[];
      TurnResolver.resolve(b, steps);
      expect(steps.whereType<ShuffleStep>(), hasLength(1));
      expect(b.hasValidMove, isTrue);
      expect(findMatches(b), isEmpty);
    });
  });
}
