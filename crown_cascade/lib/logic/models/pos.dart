/// A cell coordinate on the board: row [r] (0 = top) and column [c].
class Pos {
  const Pos(this.r, this.c);

  final int r;
  final int c;

  bool isAdjacent(Pos other) => (r - other.r).abs() + (c - other.c).abs() == 1;

  Pos operator +(Pos other) => Pos(r + other.r, c + other.c);

  @override
  bool operator ==(Object other) => other is Pos && other.r == r && other.c == c;

  @override
  int get hashCode => Object.hash(r, c);

  @override
  String toString() => '($r,$c)';
}
