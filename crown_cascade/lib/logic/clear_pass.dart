import 'dart:collection';
import 'dart:math';

import 'activation.dart';
import 'board.dart';
import 'match_finder.dart';
import 'models/pos.dart';
import 'models/tile.dart';
import 'special_rules.dart';
import 'turn_steps.dart';

/// Chooses where a propeller lands. [taken] cells are already being hit this
/// pass. The level session supplies a goal-aware picker; the default picks
/// any other tile.
typedef TargetPicker = Pos Function(Board board, Set<Pos> taken, Pos origin);

Pos randomTarget(Board board, Set<Pos> taken, Pos origin) {
  final options = [
    for (final (p, t) in board.tiles)
      if (!taken.contains(p) && p != origin && !t.isItem) p,
  ];
  return options.isEmpty ? origin : options[board.rng.nextInt(options.length)];
}

const pointsPerTile = 10;
const pointsPerBoxLayer = 20;
const pointsPerGrass = 10;
const pointsPerIce = 10;
const _lineStep = 0.035;
const _areaStep = 0.04;
const _chainDelay = 0.05;

/// Seconds a propeller is in the air; the view flies it for this long.
const propellerFlight = 0.45;

/// Source id for damage done by matches (activations use their index).
const _matchSource = -1;

/// Resolves one pass: clears the given match groups, fires the given
/// activations and every booster they hit (a chain), damages obstacles,
/// places the boosters the matches create, and reports it all as a
/// [ClearStep].
///
/// Obstacle rules:
/// - A box loses one layer per source that hits it this pass: adjacent
///   matches count as one source, and each booster activation is another.
///   Rockets pass through boxes. Rainbow balls only target tiles, so they
///   don't hurt boxes.
/// - A hit on an iced tile (by a match it is part of, or by any booster)
///   only breaks the ice; the tile stays.
/// - Grass goes when the tile on it is cleared.
/// - Items ignore matches and boosters.
class ClearPass {
  ClearPass(this.board, {this.pickTarget = randomTarget});

  final Board board;
  final TargetPicker pickTarget;

  final _clear = <Pos, double>{};
  final _boxSources = <Pos, Set<int>>{};
  final _boxDelay = <Pos, double>{};
  final _ice = <Pos, double>{};
  final _activated = <int>{};
  final _chosen = <Pos>{};
  final _queue = Queue<Activation>();
  final _done = <Activation>[];
  final _converted = <ConvertedTile>[];
  int _source = _matchSource;

  ClearStep? run({
    required List<MatchGroup> groups,
    List<Activation> activations = const [],
    List<Pos> swapCells = const [],
    int cascade = 0,
  }) {
    if (groups.isEmpty && activations.isEmpty) return null;

    // Boosters used up by a swap combo must not fire a second time when the
    // match or the blast reaches them.
    for (final a in activations) {
      for (final id in a.consume) {
        _activated.add(id);
        final p = _find(id);
        if (p != null) _min(_clear, p, a.delay);
      }
      _queue.add(a);
    }
    for (final g in groups) {
      for (final p in g.cells) {
        _hit(p, 0);
        for (final n in _neighbors(p)) {
          if (board.inBounds(n) && board.cellAt(n).hasBox) _hitBox(n, 0);
        }
      }
    }
    while (_queue.isNotEmpty) {
      final a = _queue.removeFirst();
      _source = _done.length;
      _done.add(a);
      _fire(a);
    }
    return _apply(groups, swapCells, cascade);
  }

  // ------------------------------------------------------------- hits

  static List<Pos> _neighbors(Pos p) => [
    p + const Pos(0, 1),
    p + const Pos(1, 0),
    p + const Pos(0, -1),
    p + const Pos(-1, 0),
  ];

  Pos? _find(int id) {
    for (final (p, t) in board.tiles) {
      if (t.id == id) return p;
    }
    return null;
  }

  static void _min(Map<Pos, double> map, Pos p, double delay) {
    final prev = map[p];
    if (prev == null || delay < prev) map[p] = delay;
  }

  void _hitBox(Pos p, double delay) {
    _boxSources.putIfAbsent(p, () => {}).add(_source);
    _min(_boxDelay, p, delay);
  }

  /// Hits the cell at [p] at [delay]: damages a box, breaks ice, or clears the
  /// tile (a booster there fires right after).
  void _hit(Pos p, double delay) {
    if (!board.inBounds(p)) return;
    final cell = board.cellAt(p);
    if (!cell.playable) return;
    if (cell.hasBox) return _hitBox(p, delay);
    final t = cell.tile;
    if (t == null || t.isItem) return;
    if (cell.locked) return _min(_ice, p, delay);
    _min(_clear, p, delay);
    if (t.isSpecial && _activated.add(t.id)) {
      _queue.add(Activation(ActivationKind.of(t.special), p, delay: delay + _chainDelay));
    }
  }

  Set<Pos> get _taken => {..._clear.keys, ..._boxSources.keys, ..._ice.keys, ..._chosen};

  int _mostCommonColor() {
    final counts = <int, int>{};
    for (final (p, t) in board.tiles) {
      if (t.isNormal && !_clear.containsKey(p)) counts[t.color] = (counts[t.color] ?? 0) + 1;
    }
    if (counts.isEmpty) return 0;
    return counts.entries.reduce((a, b) => b.value > a.value ? b : a).key;
  }

  // ------------------------------------------------------------- firing

  void _fire(Activation a) {
    final o = a.origin;
    final d = a.delay;
    void row(int r) {
      for (var c = 0; c < board.cols; c++) {
        _hit(Pos(r, c), d + (c - o.c).abs() * _lineStep);
      }
    }

    void col(int c) {
      for (var r = 0; r < board.rows; r++) {
        _hit(Pos(r, c), d + (r - o.r).abs() * _lineStep);
      }
    }

    void area(int radius) {
      for (var dr = -radius; dr <= radius; dr++) {
        for (var dc = -radius; dc <= radius; dc++) {
          _hit(Pos(o.r + dr, o.c + dc), d + max(dr.abs(), dc.abs()) * _areaStep);
        }
      }
    }

    switch (a.kind) {
      case ActivationKind.rocketH:
        row(o.r);
      case ActivationKind.rocketV:
        col(o.c);
      case ActivationKind.cross:
        row(o.r);
        col(o.c);
      case ActivationKind.bigCross:
        for (var k = -1; k <= 1; k++) {
          row(o.r + k);
          col(o.c + k);
        }
      case ActivationKind.hit:
        _hit(o, d);
      case ActivationKind.bomb:
        area(1);
      case ActivationKind.bigBomb:
        area(2);
      case ActivationKind.clearAll:
        for (final p in board.positions) {
          _hit(p, d + ((p.r - o.r).abs() + (p.c - o.c).abs()) * 0.03);
        }
      case ActivationKind.rainbow:
        _hit(o, d);
        final color = a.color != null && a.color! >= 0 ? a.color! : _mostCommonColor();
        a.color = color;
        var k = 0;
        for (final (p, t) in board.tiles.toList()) {
          if (!t.matchable || t.color != color || _clear.containsKey(p)) continue;
          a.targets.add(p);
          _hit(p, d + 0.15 + k++ * 0.02);
        }
      case ActivationKind.rainbowConvert:
        _hit(o, d);
        final color = a.color != null && a.color! >= 0 ? a.color! : _mostCommonColor();
        a.color = color;
        var k = 0;
        for (final (p, t) in board.tiles.toList()) {
          if (!t.isNormal || t.color != color || _clear.containsKey(p)) continue;
          final delay = d + 0.35 + k++ * 0.04;
          a.targets.add(p);
          if (!board.cellAt(p).locked) {
            final special = a.carry.isRocket
                ? (board.rng.nextBool() ? SpecialType.rocketH : SpecialType.rocketV)
                : a.carry;
            t.special = special;
            _converted.add(ConvertedTile(t.id, p, special, d + 0.1));
          }
          _hit(p, delay);
        }
      case ActivationKind.propeller:
      case ActivationKind.tripleProp:
        _hit(o, d);
        for (final n in _neighbors(o)) {
          _hit(n, d + _chainDelay);
        }
        final flights = a.kind == ActivationKind.tripleProp ? 3 : 1;
        for (var k = 0; k < flights; k++) {
          final target = pickTarget(board, _taken, o);
          _chosen.add(target);
          a.targets.add(target);
          final landing = d + propellerFlight;
          if (a.carry != SpecialType.none) {
            _queue.add(Activation(ActivationKind.of(a.carry), target, delay: landing));
          }
          _hit(target, landing);
        }
    }
  }

  // ------------------------------------------------------------- result

  ClearStep _apply(List<MatchGroup> groups, List<Pos> swapCells, int cascade) {
    final cleared = <ClearedTile>[];
    final grass = <CellEvent>[];
    _clear.forEach((p, delay) {
      final cell = board.cellAt(p);
      final t = cell.tile;
      if (t == null) return;
      cleared.add(ClearedTile(t.id, p, t.color, t.special, delay));
      cell.tile = null;
      if (cell.grass) {
        cell.grass = false;
        grass.add(CellEvent(p, delay));
      }
    });
    final ice = <CellEvent>[];
    _ice.forEach((p, delay) {
      board.cellAt(p).locked = false;
      ice.add(CellEvent(p, delay));
    });
    final boxes = <BoxHit>[];
    var layers = 0;
    _boxSources.forEach((p, sources) {
      final cell = board.cellAt(p);
      final damage = min(sources.length, cell.box);
      cell.box -= damage;
      layers += damage;
      boxes.add(BoxHit(p, cell.box, _boxDelay[p]!));
    });
    final created = <CreatedSpecial>[];
    for (final g in groups) {
      final special = specialFor(g);
      if (special == SpecialType.none) continue;
      final p = _freeSpawnCell(g, swapCells);
      if (p == null) continue;
      final tile = board.newTile(special == SpecialType.rainbow ? -1 : g.color, special);
      board.cellAt(p).tile = tile;
      created.add(CreatedSpecial(tile, p));
    }
    return ClearStep(
      cleared: cleared,
      activations: _done,
      created: created,
      converted: _converted,
      boxes: boxes,
      grass: grass,
      ice: ice,
      cascade: cascade,
      score:
          cleared.length * pointsPerTile * (cascade + 1) +
          layers * pointsPerBoxLayer +
          grass.length * pointsPerGrass +
          ice.length * pointsPerIce,
    );
  }

  /// The usual spawn cell, or another emptied cell of the group if an iced
  /// tile is still standing there.
  Pos? _freeSpawnCell(MatchGroup g, List<Pos> swapCells) {
    bool free(Pos p) => board.cellAt(p).tile == null && board.cellAt(p).playable;
    final preferred = spawnPosition(g, swapCells);
    if (free(preferred)) return preferred;
    for (final p in g.cells) {
      if (free(p)) return p;
    }
    return null;
  }
}
