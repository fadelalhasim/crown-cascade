import 'match_finder.dart';
import 'models/pos.dart';
import 'models/tile.dart';

/// Which booster a match group creates. When a group qualifies for several,
/// the priority is: line of 5 > L/T > 2x2 square > line of 4.
SpecialType specialFor(MatchGroup g) {
  if (g.longestLine >= 5) return SpecialType.rainbow;
  if (g.isLOrT) return SpecialType.bomb;
  if (g.hasSquare) return SpecialType.propeller;
  if (g.longestHorizontal == 4) return SpecialType.rocketH;
  if (g.longestVertical == 4) return SpecialType.rocketV;
  return SpecialType.none;
}

/// Where a new booster appears: on the tile the player moved if it is part of
/// the group, otherwise at the L/T corner, otherwise at the cell nearest the
/// middle of the group.
Pos spawnPosition(MatchGroup g, List<Pos> swapCells) {
  for (final p in swapCells) {
    if (g.cells.contains(p)) return p;
  }
  if (g.intersection != null) return g.intersection!;
  final cr = g.cells.fold<double>(0, (s, p) => s + p.r) / g.cells.length;
  final cc = g.cells.fold<double>(0, (s, p) => s + p.c) / g.cells.length;
  var best = g.cells.first;
  var bestDist = double.infinity;
  for (final p in g.cells) {
    final d = (p.r - cr) * (p.r - cr) + (p.c - cc) * (p.c - cc);
    if (d < bestDist) {
      best = p;
      bestDist = d;
    }
  }
  return best;
}
