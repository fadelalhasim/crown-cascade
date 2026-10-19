import 'package:crown_cascade/audio/juice_rules.dart';
import 'package:crown_cascade/logic/activation.dart';
import 'package:crown_cascade/logic/gravity.dart';
import 'package:crown_cascade/logic/models/pos.dart';
import 'package:crown_cascade/logic/models/tile.dart';
import 'package:crown_cascade/logic/turn_steps.dart';
import 'package:flutter_test/flutter_test.dart';

ClearStep clear({
  int cascade = 0,
  List<ClearedTile> cleared = const [],
  List<Activation> activations = const [],
  List<BoxHit> boxes = const [],
  List<CellEvent> ice = const [],
  List<CellEvent> grass = const [],
  List<CreatedSpecial> created = const [],
}) => ClearStep(
  cleared: cleared,
  activations: activations,
  created: created,
  converted: const [],
  boxes: boxes,
  ice: ice,
  grass: grass,
  cascade: cascade,
  score: 0,
);

ClearedTile tile(double delay) => ClearedTile(1, const Pos(0, 0), 0, SpecialType.none, delay);

void main() {
  group('sound cues', () {
    test('a valid swap whooshes; an invalid one also buzzes after it', () {
      expect(cuesFor(const SwapStep(Pos(0, 0), Pos(0, 1), valid: true)).map((c) => c.sound), [Sfx.swap]);
      expect(cuesFor(const SwapStep(Pos(0, 0), Pos(0, 1), valid: false)).map((c) => c.sound), [Sfx.swap, Sfx.invalid]);
    });

    test('the match chime climbs with the cascade and tops out', () {
      expect(cuesFor(clear(cleared: [tile(0)])).single.sound, Sfx.match1);
      expect(cuesFor(clear(cascade: 2, cleared: [tile(0)])).single.sound, Sfx.match3);
      expect(cuesFor(clear(cascade: 9, cleared: [tile(0)])).single.sound, Sfx.match5);
    });

    test('a booster-only pass plays no match chime', () {
      final cues = cuesFor(
        clear(cleared: [tile(0.2)], activations: [Activation(ActivationKind.bomb, const Pos(1, 1))]),
      );
      expect(cues.map((c) => c.sound), [Sfx.bomb]);
    });

    test('each booster and obstacle has its sound, at its delay', () {
      final cues = cuesFor(
        clear(
          activations: [
            Activation(ActivationKind.cross, const Pos(0, 0)),
            Activation(ActivationKind.tripleProp, const Pos(0, 0), delay: 0.3),
            Activation(ActivationKind.rainbowConvert, const Pos(0, 0), delay: 0.6),
          ],
          boxes: const [BoxHit(Pos(1, 1), 0, 0.2)],
          ice: const [CellEvent(Pos(2, 2), 0.4)],
          grass: const [CellEvent(Pos(3, 3), 0.5)],
        ),
      );
      expect(cues.map((c) => '$c'), [
        'rocket@0.00',
        'boxBreak@0.20',
        'propeller@0.30',
        'iceBreak@0.40',
        'grass@0.50',
        'rainbow@0.60',
      ]);
    });

    test('a new booster gets its sound after the clear', () {
      final created = [CreatedSpecial(Tile(id: 9, color: 0, special: SpecialType.bomb), const Pos(0, 0))];
      final cues = cuesFor(clear(cleared: [tile(0), tile(0.3)], created: created));
      expect(cues.last.sound, Sfx.specialCreated);
      expect(cues.last.delay, greaterThan(0.3));
    });

    test('repeats are merged and capped so big chains do not drown everything', () {
      final cues = cuesFor(
        clear(
          boxes: [for (var i = 0; i < 20; i++) BoxHit(Pos(0, i % 9), 1, i * 0.01)],
          activations: [
            for (var i = 0; i < 10; i++) Activation(ActivationKind.rocketH, const Pos(0, 0), delay: i * 0.2),
          ],
        ),
      );
      // 20 hits over 0.19s: kept at 0, 0.08 and 0.16 (one per gap).
      expect(cues.where((c) => c.sound == Sfx.boxBreak), hasLength(3));
      expect(cues.where((c) => c.sound == Sfx.rocket), hasLength(maxCuesPerSound));
    });

    test('items, the bonus round and shuffles have sounds; falling does not', () {
      expect(cuesFor(const CollectStep([(1, Pos(8, 0))])).single.sound, Sfx.itemCollect);
      expect(cuesFor(const BonusStep([])).single.sound, Sfx.bonus);
      expect(cuesFor(const ShuffleStep({}, {})).single.sound, Sfx.swap);
      expect(cuesFor(const GravityStep(GravityResult([], []))), isEmpty);
    });
  });

  group('screen shake', () {
    test('plain matches do not shake', () {
      expect(shakeFor(clear(cleared: [tile(0), tile(0), tile(0)])), 0);
      expect(shakeFor(const CollectStep([])), 0);
    });

    test('bigger blasts shake harder, capped at 1', () {
      final bomb = shakeFor(clear(activations: [Activation(ActivationKind.bomb, const Pos(0, 0))]));
      final bigBomb = shakeFor(clear(activations: [Activation(ActivationKind.bigBomb, const Pos(0, 0))]));
      final everything = shakeFor(
        clear(
          activations: [
            Activation(ActivationKind.clearAll, const Pos(0, 0)),
            Activation(ActivationKind.bigBomb, const Pos(0, 0)),
          ],
        ),
      );
      expect(bomb, greaterThan(0));
      expect(bigBomb, greaterThan(bomb));
      expect(everything, 1);
    });
  });

  test('combo praise starts at the third pass and grows', () {
    expect([for (var c = 0; c <= 6; c++) comboLevel(c)], [0, 0, 1, 2, 2, 3, 3]);
  });
}
