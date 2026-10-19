import 'dart:async';
import 'dart:math';
import 'dart:ui' hide TextStyle;

import 'package:flame/components.dart';
import 'package:flame/effects.dart';
import 'package:flame/events.dart';
import 'package:flutter/animation.dart';
import 'package:flutter/painting.dart' show TextStyle;

import '../logic/activation.dart';
import '../logic/board.dart';
import '../logic/clear_pass.dart' show propellerFlight;
import '../logic/gravity.dart';
import '../logic/models/pos.dart';
import '../logic/models/tile.dart';
import '../logic/turn_resolver.dart';
import 'fx_component.dart';
import 'particle_layer.dart';
import 'sprite_cache.dart';
import 'tile_painter.dart';
import 'tile_component.dart';

/// Draws the board and plays [TurnStep]s. It keeps its own map of which tile
/// sits where, because the logic board already holds the end-of-turn state
/// while the animation is still catching up.
class BoardComponent extends PositionComponent with DragCallbacks, TapCallbacks {
  BoardComponent({required this.board, required this.onSwap, this.onTapSpecial, this.onTapIntercept});

  final Board board;

  /// Called when the player drags or taps a tile toward a neighbor.
  final void Function(Pos from, Pos to) onSwap;

  /// Debug mode: tapping a booster fires it in place. Null in normal play.
  final void Function(Pos at)? onTapSpecial;

  /// Gets every tap first (e.g. to aim the hammer); returning true consumes it.
  final bool Function(Pos at)? onTapIntercept;

  double cell = 40;
  late final ClipComponent _layer;
  final Map<int, TileComponent> _tiles = {};
  final Map<Pos, int> _grid = {};
  Pos? _selected;
  Pos? _dragStart;
  final Vector2 _dragDelta = Vector2.zero();
  bool _dragDone = false;
  final List<(TileComponent, Effect)> _hint = [];

  // What the view shows for obstacles. Like the tiles, it catches up with the
  // board as the steps play.
  late final Map<Pos, int> _boxes = {
    for (final p in board.positions)
      if (board.cellAt(p).hasBox) p: board.cellAt(p).box,
  };
  late final Set<Pos> _grass = {
    for (final p in board.positions)
      if (board.cellAt(p).grass) p,
  };
  late final Set<Pos> _ice = {
    for (final p in board.positions)
      if (board.cellAt(p).locked) p,
  };

  static const _swapTime = 0.14;
  static const _clearTime = 0.16;

  final _particles = ParticleLayer();
  final _random = Random();

  /// The board's resting position; shaking moves it around this point.
  Vector2 _restPosition = Vector2.zero();
  double _shake = 0;

  /// Slots, grass and exit arrows, recorded once and replayed every frame
  /// until the grass changes or the board is resized.
  Picture? _background;

  static final _slotA = Paint()..color = const Color(0xCC2A3790);
  static final _slotB = Paint()..color = const Color(0xCC34449F);

  TileComponent _newTile(Tile t, Vector2 position) => TileComponent(
    tileId: t.id,
    color: t.color,
    special: t.special,
    isItem: t.isItem,
    cellSize: cell,
    position: position,
  );

  @override
  Future<void> onLoad() async {
    _layer = ClipComponent.rectangle(size: size);
    add(_layer);
    _layer.add(_ObstacleOverlay(this));
    _layer.add(_particles);
    for (final p in board.positions) {
      final t = board.tileAt(p);
      if (t == null) continue;
      final tc = _newTile(t, _center(Pos(p.r - board.rows - 1, p.c)));
      _tiles[t.id] = tc;
      _grid[p] = t.id;
      _layer.add(tc);
      tc.add(
        MoveEffect.to(
          _center(p),
          EffectController(duration: 0.45 + p.c * 0.03 + (board.rows - p.r) * 0.02, curve: Curves.easeIn),
        ),
      );
    }
  }

  /// Fits the board inside [area] (in the parent's coordinates).
  void layoutIn(Rect area) {
    cell = min(area.width / board.cols, area.height / board.rows).floorToDouble();
    size = Vector2(cell * board.cols, cell * board.rows);
    position = Vector2(area.left + (area.width - size.x) / 2, area.top + (area.height - size.y) / 2);
    _restPosition = position.clone();
    SpriteCache.configure(cellSize: cell, pixelRatio: PlatformDispatcher.instance.implicitView?.devicePixelRatio ?? 1);
    _invalidateBackground();
    if (!isLoaded) return;
    _layer.size = size;
    _snapAll();
    // A step that is still animating keeps moving tiles by old-sized offsets;
    // snap again once it ends.
    _snapAfterStep = true;
  }

  bool _snapAfterStep = false;

  /// Ends every running animation and puts each tile exactly on its cell.
  void _snapAll() {
    for (final entry in _grid.entries) {
      final tc = _tiles[entry.value]!;
      for (final effect in tc.children.whereType<Effect>().toList()) {
        effect.removeFromParent();
        effect.onComplete?.call();
      }
      tc
        ..size = Vector2.all(cell)
        ..scale = Vector2.all(1)
        ..position = _center(entry.key);
    }
  }

  Vector2 _center(Pos p) => Vector2((p.c + 0.5) * cell, (p.r + 0.5) * cell);

  Pos? _posAt(Vector2 local) {
    final p = Pos((local.y / cell).floor(), (local.x / cell).floor());
    return board.inBounds(p) && board.cellAt(p).playable ? p : null;
  }

  @override
  void render(Canvas canvas) => canvas.drawPicture(_background ??= _recordBackground());

  Picture _recordBackground() {
    final recorder = PictureRecorder();
    final canvas = Canvas(recorder);
    final inset = cell * 0.03;
    for (final p in board.positions) {
      if (!board.cellAt(p).playable) continue;
      canvas.drawRRect(
        RRect.fromRectAndRadius(
          Rect.fromLTWH(p.c * cell + inset, p.r * cell + inset, cell - 2 * inset, cell - 2 * inset),
          Radius.circular(cell * 0.14),
        ),
        (p.r + p.c).isEven ? _slotA : _slotB,
      );
      final rect = _rect(p);
      if (_grass.contains(p)) SpriteCache.draw(canvas, SpriteCache.grass(), rect);
      if (board.cellAt(p).exit && _showExits) SpriteCache.draw(canvas, SpriteCache.exit(), rect);
    }
    return recorder.endRecording();
  }

  void _invalidateBackground() {
    _background?.dispose();
    _background = null;
  }

  @override
  void update(double dt) {
    super.update(dt);
    if (_shake <= 0) return;
    _shake = max(0, _shake - dt * 2.2);
    final amp = cell * 0.16 * _shake;
    position = _restPosition + Vector2((_random.nextDouble() - 0.5) * amp, (_random.nextDouble() - 0.5) * amp);
    if (_shake == 0) position = _restPosition.clone();
  }

  /// Shakes the board; [amount] 0..1, stronger calls win over weaker ones.
  void shake(double amount) => _shake = max(_shake, amount);

  /// Big floating praise over the board ("Great!" ...).
  void showCombo(String text) {
    final label = TextComponent(
      text: text,
      anchor: Anchor.center,
      position: Vector2(size.x / 2, size.y * 0.45),
      priority: 120,
      textRenderer: TextPaint(
        style: TextStyle(
          fontSize: cell * 0.9,
          fontWeight: FontWeight.w900,
          color: const Color(0xFFFFE27A),
          shadows: const [
            Shadow(color: Color(0xFF8A4B0A), offset: Offset(0, 3)),
            Shadow(blurRadius: 10),
          ],
        ),
      ),
    )..scale = Vector2.all(0.3);
    add(label);
    label.add(
      SequenceEffect([
        ScaleEffect.to(Vector2.all(1.15), EffectController(duration: 0.18, curve: Curves.easeOutBack)),
        ScaleEffect.to(Vector2.all(1), EffectController(duration: 0.1)),
        MoveEffect.by(Vector2(0, -cell * 0.6), EffectController(duration: 0.5)),
        ScaleEffect.to(Vector2.zero(), EffectController(duration: 0.15, curve: Curves.easeIn)),
        RemoveEffect(),
      ]),
    );
  }

  void _burstAt(Pos p, Color color, {int n = 8, double size = 0.09}) =>
      _particles.burst(_center(p).toOffset(), color, n: n, speed: cell * 4.5, size: cell * size);

  static const _wood = Color(0xFFB07840);
  static const _iceColor = Color(0xFFDDF4FF);
  static const _leaf = Color(0xFF7BD35A);
  static const _gold = Color(0xFFFFE27A);

  Rect _rect(Pos p) => Rect.fromLTWH(p.c * cell, p.r * cell, cell, cell);

  /// Exit arrows only matter on levels with items.
  late final bool _showExits = board.pendingItems > 0 || board.itemsOnBoard > 0;

  void _renderObstacles(Canvas canvas) {
    _boxes.forEach((p, layers) => SpriteCache.draw(canvas, SpriteCache.box(layers), _rect(p)));
    final ice = SpriteCache.ice();
    for (final p in _ice) {
      SpriteCache.draw(canvas, ice, _rect(p));
    }
  }

  // ------------------------------------------------------------- input

  @override
  void onDragStart(DragStartEvent event) {
    super.onDragStart(event);
    _dragStart = _posAt(event.localPosition);
    _dragDelta.setZero();
    _dragDone = false;
  }

  @override
  void onDragUpdate(DragUpdateEvent event) {
    final start = _dragStart;
    if (start == null || _dragDone) return;
    _dragDelta.add(event.localDelta);
    if (_dragDelta.length < cell * 0.35) return;
    _dragDone = true;
    final dir = _dragDelta.x.abs() > _dragDelta.y.abs()
        ? Pos(0, _dragDelta.x.sign.toInt())
        : Pos(_dragDelta.y.sign.toInt(), 0);
    _select(null);
    onSwap(start, start + dir);
  }

  @override
  void onDragEnd(DragEndEvent event) {
    super.onDragEnd(event);
    _dragStart = null;
  }

  @override
  void onTapUp(TapUpEvent event) {
    final p = _posAt(event.localPosition);
    if (p == null) return _select(null);
    if (onTapIntercept?.call(p) ?? false) return _select(null);
    final selected = _selected;
    final tapped = _tiles[_grid[p]];
    if (onTapSpecial != null && selected == null && tapped != null && tapped.special != SpecialType.none) {
      onTapSpecial!(p);
      return;
    }
    if (selected != null && selected.isAdjacent(p)) {
      _select(null);
      onSwap(selected, p);
    } else {
      _select(selected == p ? null : p);
    }
  }

  void _select(Pos? p) {
    final old = _selected;
    if (old != null) _tiles[_grid[old]]?.selected = false;
    _selected = p;
    if (p != null) _tiles[_grid[p]]?.selected = true;
  }

  // ------------------------------------------------------------- animation

  Future<void> play(TurnStep step) async {
    _snapAfterStep = false;
    await _playStep(step);
    if (_snapAfterStep) _snapAll();
  }

  Future<void> _playStep(TurnStep step) => switch (step) {
    SwapStep() => _playSwap(step),
    ClearStep() => _playClear(step),
    GravityStep() => _playGravity(step.result),
    ShuffleStep() => _playShuffle(step),
    CollectStep() => _playCollect(step),
    BonusStep() => _playBonus(step),
  };

  Future<void> _effect(Component target, Effect effect) {
    final done = Completer<void>();
    // Flame can report completion more than once (e.g. a sequence that
    // removes its own tile), and _snapAll may finish an effect early.
    effect.onComplete = () {
      if (!done.isCompleted) done.complete();
    };
    target.add(effect);
    return done.future;
  }

  Future<void> _moveTo(TileComponent tc, Pos to, double duration, Curve curve) =>
      _effect(tc, MoveEffect.to(_center(to), EffectController(duration: duration, curve: curve)));

  Future<void> _playSwap(SwapStep step) async {
    final a = _tiles[_grid[step.a]]!;
    final b = _tiles[_grid[step.b]]!;
    await Future.wait([
      _moveTo(a, step.b, _swapTime, Curves.easeInOut),
      _moveTo(b, step.a, _swapTime, Curves.easeInOut),
    ]);
    if (step.valid) {
      _grid[step.a] = b.tileId;
      _grid[step.b] = a.tileId;
      return;
    }
    await Future.wait([
      _moveTo(a, step.a, _swapTime, Curves.easeInOut),
      _moveTo(b, step.b, _swapTime, Curves.easeInOut),
    ]);
  }

  Future<void> _playClear(ClearStep step) async {
    for (final a in step.activations) {
      _activationFx(a);
    }
    final pops = <Future<void>>[];
    for (final converted in step.converted) {
      final tc = _tiles[converted.tileId];
      if (tc != null) pops.add(_later(converted.delay, () => tc.special = converted.special));
    }
    for (final cleared in step.cleared) {
      final tc = _tiles.remove(cleared.tileId);
      _grid.remove(cleared.pos);
      if (tc == null) continue;
      final burstColor = cleared.special != SpecialType.none || cleared.color < 0
          ? _gold
          : TilePainter.colors[cleared.color % TilePainter.colors.length];
      pops.add(
        _later(cleared.delay, () {
          _burstAt(cleared.pos, burstColor);
          return _effect(
            tc,
            SequenceEffect([
              ScaleEffect.to(Vector2.all(1.2), EffectController(duration: _clearTime * 0.35)),
              ScaleEffect.to(Vector2.zero(), EffectController(duration: _clearTime * 0.65, curve: Curves.easeIn)),
              RemoveEffect(),
            ]),
          );
        }),
      );
    }
    for (final hit in step.boxes) {
      pops.add(
        _later(hit.delay, () {
          if (hit.layersLeft > 0) {
            _boxes[hit.pos] = hit.layersLeft;
          } else {
            _boxes.remove(hit.pos);
          }
          _blast(hit.pos, 0.6, 0);
          _burstAt(hit.pos, _wood, n: hit.layersLeft == 0 ? 14 : 7, size: 0.11);
        }),
      );
    }
    for (final g in step.grass) {
      pops.add(
        _later(g.delay, () {
          _grass.remove(g.pos);
          _invalidateBackground();
          _burstAt(g.pos, _leaf, n: 6, size: 0.07);
        }),
      );
    }
    for (final i in step.ice) {
      pops.add(
        _later(i.delay, () {
          _ice.remove(i.pos);
          _blast(i.pos, 0.5, 0);
          _burstAt(i.pos, _iceColor, n: 10, size: 0.08);
        }),
      );
    }
    await Future.wait(pops);
    final grows = <Future<void>>[];
    for (final created in step.created) {
      final tc = _newTile(created.tile, _center(created.pos))..scale = Vector2.zero();
      _tiles[created.tile.id] = tc;
      _grid[created.pos] = created.tile.id;
      _layer.add(tc);
      grows.add(
        _effect(tc, ScaleEffect.to(Vector2.all(1), EffectController(duration: 0.22, curve: Curves.easeOutBack))),
      );
    }
    await Future.wait(grows);
  }

  /// Runs [action] after [delay] seconds and waits for what it returns.
  Future<void> _later(double delay, FutureOr<void> Function() action) async {
    if (delay > 0) await Future<void>.delayed(Duration(microseconds: (delay * 1e6).round()));
    await action();
  }

  // ------------------------------------------------------------- booster visuals

  static final _beam = Paint()..color = const Color(0xFFFFF4C2);
  static final _ring = Paint()
    ..style = PaintingStyle.stroke
    ..color = const Color(0xFFFFE08A);
  static final _line = Paint()
    ..style = PaintingStyle.stroke
    ..strokeCap = StrokeCap.round;

  void _fx(double delay, double duration, void Function(Canvas, double) painter) =>
      _layer.add(FxComponent(delay: delay, duration: duration, painter: painter));

  void _rowBeam(int r, double delay) => _fx(delay, 0.35, (canvas, p) {
    _beam.color = _beam.color.withValues(alpha: 1 - p);
    canvas.drawRect(Rect.fromLTWH(0, (r + 0.5 - 0.22 * (1 - p)) * cell, size.x, 0.44 * (1 - p) * cell), _beam);
  });

  void _colBeam(int c, double delay) => _fx(delay, 0.35, (canvas, p) {
    _beam.color = _beam.color.withValues(alpha: 1 - p);
    canvas.drawRect(Rect.fromLTWH((c + 0.5 - 0.22 * (1 - p)) * cell, 0, 0.44 * (1 - p) * cell, size.y), _beam);
  });

  void _blast(Pos at, double radius, double delay) => _fx(delay, 0.35, (canvas, p) {
    _ring
      ..color = _ring.color.withValues(alpha: 1 - p)
      ..strokeWidth = cell * 0.25 * (1 - p);
    canvas.drawCircle(_center(at).toOffset(), (0.3 + radius * p) * cell, _ring);
  });

  void _activationFx(Activation a) {
    final o = a.origin;
    final d = a.delay;
    switch (a.kind) {
      case ActivationKind.rocketH:
        _rowBeam(o.r, d);
      case ActivationKind.rocketV:
        _colBeam(o.c, d);
      case ActivationKind.cross:
        _rowBeam(o.r, d);
        _colBeam(o.c, d);
      case ActivationKind.bigCross:
        for (var k = -1; k <= 1; k++) {
          _rowBeam(o.r + k, d);
          _colBeam(o.c + k, d);
        }
      case ActivationKind.hit:
        _blast(o, 0.9, d);
      case ActivationKind.bomb:
        _blast(o, 1.6, d);
      case ActivationKind.bigBomb:
        _blast(o, 2.8, d);
      case ActivationKind.clearAll:
        _blast(o, max(board.rows, board.cols).toDouble(), d);
      case ActivationKind.propeller:
      case ActivationKind.tripleProp:
        for (final target in a.targets) {
          _fx(d, propellerFlight, (canvas, p) {
            final from = _center(o);
            final to = _center(target);
            final x = from.x + (to.x - from.x) * p;
            final y = from.y + (to.y - from.y) * p - sin(p * pi) * cell * 1.2;
            canvas.save();
            canvas.translate(x - cell / 2, y - cell / 2);
            TilePainter.paint(canvas, 1, SpecialType.propeller, cell, p * 6);
            canvas.restore();
          });
        }
      case ActivationKind.rainbow:
      case ActivationKind.rainbowConvert:
        final targets = List.of(a.targets);
        _fx(d, 0.5, (canvas, p) {
          final from = _center(o).toOffset();
          final alpha = p < 0.3 ? p / 0.3 : 1 - (p - 0.3) / 0.7;
          _line.strokeWidth = cell * 0.07;
          for (var i = 0; i < targets.length; i++) {
            _line.color = TilePainter.colors[i % TilePainter.colors.length].withValues(alpha: alpha);
            canvas.drawLine(from, _center(targets[i]).toOffset(), _line);
          }
        });
    }
  }

  // ------------------------------------------------------------- hint

  /// Gently pulses the two tiles of a suggested move.
  void showHint(Move move) {
    clearHint();
    for (final p in {move.a, move.b}) {
      final tc = _tiles[_grid[p]];
      if (tc == null) continue;
      final pulse = ScaleEffect.to(
        Vector2.all(1.14),
        EffectController(duration: 0.35, alternate: true, infinite: true, curve: Curves.easeInOut),
      );
      tc.add(pulse);
      _hint.add((tc, pulse));
    }
  }

  void clearHint() {
    for (final (tc, pulse) in _hint) {
      pulse.removeFromParent();
      tc.scale = Vector2.all(1);
    }
    _hint.clear();
  }

  Future<void> _playGravity(GravityResult result) async {
    final moves = <Future<void>>[];
    for (final fall in result.falls) {
      _grid.remove(fall.from);
    }
    for (final fall in result.falls) {
      _grid[fall.to] = fall.tileId;
      moves.add(_moveAlong(_tiles[fall.tileId]!, fall.path));
    }
    for (final spawn in result.spawns) {
      final tc = _newTile(spawn.tile, _center(spawn.path.first));
      _tiles[spawn.tile.id] = tc;
      _grid[spawn.to] = spawn.tile.id;
      _layer.add(tc);
      moves.add(_moveAlong(tc, spawn.path));
    }
    await Future.wait(moves);
  }

  /// Drops a tile through [path]: straight falls speed up, diagonal slides
  /// take one short hop each.
  Future<void> _moveAlong(TileComponent tc, List<Pos> path) => _fall(tc, path).then((_) => _squash(tc));

  /// A little squash-and-stretch as a falling tile lands.
  void _squash(TileComponent tc) {
    if (!tc.isMounted) return;
    tc.add(
      SequenceEffect([
        ScaleEffect.to(Vector2(1.12, 0.86), EffectController(duration: 0.06)),
        ScaleEffect.to(Vector2.all(1), EffectController(duration: 0.12, curve: Curves.easeOutBack)),
      ]),
    );
  }

  Future<void> _fall(TileComponent tc, List<Pos> path) {
    if (path.length <= 2) return _moveTo(tc, path.last, _fallTime(path.last.r - path.first.r), Curves.easeIn);
    return _effect(
      tc,
      SequenceEffect([
        for (var i = 1; i < path.length; i++)
          MoveEffect.to(
            _center(path[i]),
            EffectController(
              duration: _fallTime(max(1, path[i].r - path[i - 1].r)),
              curve: i == 1 ? Curves.easeIn : Curves.linear,
            ),
          ),
      ]),
    );
  }

  Future<void> _playCollect(CollectStep step) async {
    final exits = <Future<void>>[];
    for (final (id, pos) in step.collected) {
      final tc = _tiles.remove(id);
      _grid.remove(pos);
      if (tc == null) continue;
      _blast(pos, 0.8, 0);
      _burstAt(pos, _gold, n: 16, size: 0.1);
      exits.add(
        _effect(
          tc,
          SequenceEffect([
            ScaleEffect.to(Vector2.all(1.3), EffectController(duration: 0.15)),
            MoveEffect.by(Vector2(0, cell * 0.8), EffectController(duration: 0.25, curve: Curves.easeIn)),
            ScaleEffect.to(Vector2.zero(), EffectController(duration: 0.12)),
            RemoveEffect(),
          ]),
        ),
      );
    }
    await Future.wait(exits);
  }

  Future<void> _playBonus(BonusStep step) async {
    await Future.wait([
      for (final c in step.converted)
        _later(c.delay, () {
          final tc = _tiles[c.tileId];
          if (tc == null) return;
          tc.special = c.special;
          _blast(c.pos, 0.6, 0);
        }),
    ]);
  }

  /// Like a falling object: time grows with the square root of the drop.
  double _fallTime(int cells) => 0.06 + sqrt(max(cells, 1)) * 0.085;

  Future<void> _playShuffle(ShuffleStep step) async {
    _grid.clear();
    final moves = <Future<void>>[];
    step.positions.forEach((id, pos) {
      final tc = _tiles[id]!;
      tc.color = step.colors[id] ?? tc.color;
      _grid[pos] = id;
      moves.add(_moveTo(tc, pos, 0.4, Curves.easeInOutBack));
    });
    await Future.wait(moves);
  }
}

/// Draws boxes and ice above the tiles (and below booster effects).
class _ObstacleOverlay extends Component {
  _ObstacleOverlay(this.view) : super(priority: 50);

  final BoardComponent view;

  @override
  void render(Canvas canvas) => view._renderObstacles(canvas);
}
