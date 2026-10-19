import 'package:crown_cascade/logic/activation.dart';
import 'package:crown_cascade/logic/board.dart';
import 'package:crown_cascade/logic/clear_pass.dart';
import 'package:crown_cascade/logic/gravity.dart';
import 'package:crown_cascade/logic/match_finder.dart';
import 'package:crown_cascade/logic/models/pos.dart';
import 'package:crown_cascade/logic/turn_resolver.dart';
import 'package:flutter_test/flutter_test.dart';

import 'helpers.dart';

/// Puts a box with [layers] on [p] (a box replaces the tile).
void box(Board b, Pos p, [int layers = 1]) {
  b.cellAt(p)
    ..tile = null
    ..box = layers;
}

ClearStep pass(Board b, {List<Activation> acts = const []}) =>
    ClearPass(b, pickTarget: (_, _, _) => const Pos(0, 0)).run(groups: findMatches(b), activations: acts)!;

Activation fire(Board b, Pos p) => singleActivation(b.tileAt(p)!, p);

void main() {
  group('boxes', () {
    test('an adjacent match removes one layer', () {
      final b = boardFrom(['......', '.555..', '......']);
      box(b, const Pos(2, 2), 2);
      final s = pass(b);
      expect(s.boxes.single.layersLeft, 1);
      expect(b.cellAt(const Pos(2, 2)).box, 1);
    });

    test('a box touching several matched tiles still loses one layer per pass', () {
      final b = boardFrom(['......', '.555..', '......']);
      box(b, const Pos(0, 2), 3);
      box(b, const Pos(2, 2), 3);
      final s = pass(b);
      expect(s.boxes.every((h) => h.layersLeft == 2), isTrue);
    });

    test('a rocket passes through boxes and hits each once', () {
      final b = boardFrom(['.......', 'H......', '.......']);
      box(b, const Pos(1, 2), 2);
      box(b, const Pos(1, 5), 1);
      final s = pass(b, acts: [fire(b, const Pos(1, 0))]);
      expect(b.cellAt(const Pos(1, 2)).box, 1);
      expect(b.cellAt(const Pos(1, 5)).box, 0);
      // Tiles beyond the boxes were cleared too.
      expect(s.cleared.map((t) => t.pos), contains(const Pos(1, 6)));
    });

    test('a bomb removes one layer, not all of them', () {
      final b = boardFrom(['.....', '..B..', '.....']);
      box(b, const Pos(2, 2), 3);
      pass(b, acts: [fire(b, const Pos(1, 2))]);
      expect(b.cellAt(const Pos(2, 2)).box, 2);
    });

    test('two boosters in the same pass remove two layers', () {
      final b = boardFrom(['..V....', 'H......', '.......']);
      box(b, const Pos(1, 2), 3);
      pass(b, acts: [fire(b, const Pos(1, 0)), fire(b, const Pos(0, 2))]);
      expect(b.cellAt(const Pos(1, 2)).box, 1);
    });

    test('a rainbow ball does not damage boxes', () {
      final b = boardFrom(['R5.', '.5.', '5..']);
      box(b, const Pos(1, 0), 1);
      pass(b, acts: [singleActivation(b.tileAt(const Pos(0, 0))!, const Pos(0, 0), color: 5)]);
      expect(b.cellAt(const Pos(1, 0)).box, 1);
    });

    test('a broken box empties its cell and gravity fills it', () {
      final b = boardFrom(['......', '.555..', '......']);
      box(b, const Pos(2, 2));
      pass(b);
      expect(b.cellAt(const Pos(2, 2)).hasBox, isFalse);
      applyGravity(b);
      expect(isFull(b), isTrue);
    });

    test('boxes do not fall and stop tiles above them', () {
      final b = boardFrom(['...', '...', '._.']);
      box(b, const Pos(1, 1));
      final above = b.tileAt(const Pos(0, 1))!.id;
      applyGravity(b);
      expect(b.cellAt(const Pos(1, 1)).box, 1);
      expect(b.tileAt(const Pos(0, 1))!.id, above);
      // The gap under the box was filled by a diagonal slide.
      expect(b.tileAt(const Pos(2, 1)), isNotNull);
    });
  });

  group('grass', () {
    test('a match on grass clears it', () {
      final b = boardFrom(['......', '.555..', '......']);
      b.cellAt(const Pos(1, 2)).grass = true;
      final s = pass(b);
      expect(s.grass.single.pos, const Pos(1, 2));
      expect(b.cellAt(const Pos(1, 2)).grass, isFalse);
    });

    test('a booster clears the grass under every tile it clears', () {
      final b = boardFrom(['.....', '..B..', '.....']);
      for (final p in [const Pos(0, 1), const Pos(2, 3), const Pos(2, 4)]) {
        b.cellAt(p).grass = true;
      }
      final s = pass(b, acts: [fire(b, const Pos(1, 2))]);
      expect(s.grass.map((g) => g.pos).toSet(), {const Pos(0, 1), const Pos(2, 3)});
      expect(b.cellAt(const Pos(2, 4)).grass, isTrue);
    });

    test('grass under an iced tile stays until the tile itself is cleared', () {
      final b = boardFrom(['......', '.555..', '......']);
      b.cellAt(const Pos(1, 2))
        ..grass = true
        ..locked = true;
      pass(b);
      expect(b.cellAt(const Pos(1, 2)).grass, isTrue);
    });
  });

  group('ice', () {
    test('an iced tile cannot be swapped', () {
      final b = boardFrom(['.55.5...', '........']);
      b.cellAt(const Pos(0, 3)).locked = true;
      expect(b.canSwap(const Pos(0, 3), const Pos(0, 4)), isFalse);
      expect(TurnResolver.swap(b, const Pos(0, 4), const Pos(0, 3)).steps, isEmpty);
    });

    test('a match that includes it breaks the ice but keeps the tile', () {
      final b = boardFrom(['......', '.555..', '......']);
      b.cellAt(const Pos(1, 2)).locked = true;
      final id = b.tileAt(const Pos(1, 2))!.id;
      final s = pass(b);
      expect(s.ice.single.pos, const Pos(1, 2));
      expect(b.cellAt(const Pos(1, 2)).locked, isFalse);
      expect(b.tileAt(const Pos(1, 2))!.id, id);
      expect(s.cleared.map((t) => t.pos), unorderedEquals([const Pos(1, 1), const Pos(1, 3)]));
    });

    test('a rocket breaks ice on its way and keeps going', () {
      final b = boardFrom(['......', 'H.....', '......']);
      b.cellAt(const Pos(1, 3)).locked = true;
      final s = pass(b, acts: [fire(b, const Pos(1, 0))]);
      expect(s.ice.single.pos, const Pos(1, 3));
      expect(b.tileAt(const Pos(1, 3)), isNotNull);
      expect(s.cleared.map((t) => t.pos), contains(const Pos(1, 5)));
    });

    test('an iced tile does not fall and blocks tiles above it', () {
      final b = boardFrom(['...', '...', '._.']);
      b.cellAt(const Pos(1, 1)).locked = true;
      final iced = b.tileAt(const Pos(1, 1))!.id;
      final above = b.tileAt(const Pos(0, 1))!.id;
      applyGravity(b);
      expect(b.tileAt(const Pos(1, 1))!.id, iced);
      expect(b.tileAt(const Pos(0, 1))!.id, above);
      expect(isFull(b), isTrue);
    });
  });

  group('items', () {
    test('items never match', () {
      expect(findMatches(boardFrom(['***', '...'])), isEmpty);
    });

    test('boosters do not affect items', () {
      final b = boardFrom(['......', 'H.*...', '......']);
      final s = pass(b, acts: [fire(b, const Pos(1, 0))]);
      expect(s.cleared.map((t) => t.pos), isNot(contains(const Pos(1, 2))));
      expect(b.tileAt(const Pos(1, 2))!.isItem, isTrue);
    });

    test('an item that falls onto an exit is collected', () {
      final b = boardFrom(['.*.', '...', '...', '.._']);
      // Clearing the middle column below the item lets it drop to the exit.
      final steps = <TurnStep>[];
      b.cellAt(const Pos(1, 1)).tile = null;
      b.cellAt(const Pos(2, 1)).tile = null;
      b.cellAt(const Pos(3, 1)).tile = null;
      steps.add(GravityStep(applyGravity(b)));
      TurnResolver.resolve(b, steps);
      final collect = steps.whereType<CollectStep>().single;
      expect(collect.collected.single.$2, const Pos(3, 1));
      expect(b.tiles.where((e) => e.$2.isItem), isEmpty);
    });

    test('an item swapped onto an exit is collected right away', () {
      final b = boardFrom(['.......', '..55*..', '....5..']);
      final result = TurnResolver.swap(b, const Pos(1, 4), const Pos(2, 4));
      expect(result.usedMove, isTrue);
      expect(result.steps.whereType<CollectStep>(), isNotEmpty);
    });

    test('pending items arrive through refills', () {
      final b = boardFrom(['......', '......', '......'])..pendingItems = 2;
      for (var i = 0; i < 200 && b.pendingItems > 0; i++) {
        for (final p in b.positions) {
          if (!(b.tileAt(p)?.isItem ?? false)) b.cellAt(p).tile = null;
        }
        applyGravity(b);
        b.collectItems();
      }
      expect(b.pendingItems, 0);
    });
  });
}
