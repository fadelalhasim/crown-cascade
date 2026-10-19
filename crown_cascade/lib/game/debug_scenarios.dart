import '../logic/board.dart';
import '../logic/models/pos.dart';
import '../logic/models/tile.dart';

const _h = SpecialType.rocketH;
const _v = SpecialType.rocketV;
const _b = SpecialType.bomb;
const _p = SpecialType.propeller;
const _r = SpecialType.rainbow;

/// Boards for testing boosters by hand. Each places boosters on a normal
/// board, keeping the tiles' colors so no new matches appear. In debug mode
/// tapping a booster fires it on the spot.
enum DebugScenario {
  rocketRocket('صاروخ + صاروخ', [(Pos(4, 3), _h), (Pos(4, 4), _v)]),
  rocketBomb('صاروخ + قنبلة', [(Pos(4, 3), _h), (Pos(4, 4), _b)]),
  bombBomb('قنبلة + قنبلة', [(Pos(4, 3), _b), (Pos(4, 4), _b)]),
  propellerPropeller('مروحة + مروحة', [(Pos(4, 3), _p), (Pos(4, 4), _p)]),
  propellerRocket('مروحة + صاروخ', [(Pos(4, 3), _p), (Pos(4, 4), _h)]),
  propellerBomb('مروحة + قنبلة', [(Pos(4, 3), _p), (Pos(4, 4), _b)]),
  rainbowRocket('قوس قزح + صاروخ', [(Pos(4, 3), _r), (Pos(4, 4), _v)]),
  rainbowBomb('قوس قزح + قنبلة', [(Pos(4, 3), _r), (Pos(4, 4), _b)]),
  rainbowPropeller('قوس قزح + مروحة', [(Pos(4, 3), _r), (Pos(4, 4), _p)]),
  rainbowRainbow('قوس قزح + قوس قزح', [(Pos(4, 3), _r), (Pos(4, 4), _r)]),
  rainbowTile('قوس قزح + قطعة عادية', [(Pos(4, 4), _r)]),
  singles('كل معزز وحده (اضغط عليه)', [
    (Pos(1, 1), _h),
    (Pos(1, 7), _v),
    (Pos(7, 1), _b),
    (Pos(7, 7), _p),
    (Pos(4, 4), _r),
  ]),
  chain('سلسلة: صاروخ ← صاروخ ← قنبلة', [(Pos(2, 0), _h), (Pos(2, 6), _v), (Pos(7, 6), _b), (Pos(8, 5), _h)]),
  everything('كل المعززات معاً', [
    (Pos(0, 0), _h),
    (Pos(0, 1), _v),
    (Pos(0, 3), _h),
    (Pos(0, 4), _b),
    (Pos(0, 6), _b),
    (Pos(0, 7), _b),
    (Pos(2, 0), _p),
    (Pos(2, 1), _p),
    (Pos(2, 3), _p),
    (Pos(2, 4), _h),
    (Pos(2, 6), _p),
    (Pos(2, 7), _b),
    (Pos(4, 0), _r),
    (Pos(4, 1), _v),
    (Pos(4, 3), _r),
    (Pos(4, 4), _b),
    (Pos(4, 6), _r),
    (Pos(4, 7), _p),
    (Pos(6, 0), _r),
    (Pos(6, 1), _r),
    (Pos(6, 4), _r),
    (Pos(8, 1), _h),
    (Pos(8, 3), _v),
    (Pos(8, 5), _b),
    (Pos(8, 7), _p),
  ]);

  const DebugScenario(this.label, this.specials);

  final String label;
  final List<(Pos, SpecialType)> specials;

  void applyTo(Board board) {
    for (final (p, special) in specials) {
      if (board.inBounds(p) && board.tileAt(p) != null) board.placeSpecial(p, special);
    }
  }
}
