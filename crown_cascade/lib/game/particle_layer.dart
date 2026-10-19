import 'dart:math';
import 'dart:ui';

import 'package:flame/components.dart';

/// All particles in one component with plain lists, instead of one component
/// per particle: cheap to update and draw even during big chains.
class ParticleLayer extends Component {
  ParticleLayer() : super(priority: 90);

  static const maxParticles = 400;
  static const _gravity = 900.0;

  final _random = Random();
  final _x = <double>[];
  final _y = <double>[];
  final _vx = <double>[];
  final _vy = <double>[];
  final _life = <double>[];
  final _maxLife = <double>[];
  final _size = <double>[];
  final _color = <Color>[];
  final _paint = Paint();

  int get count => _x.length;

  /// Sprays [n] bits of [color] from [center]; [speed] in pixels per second.
  void burst(Offset center, Color color, {int n = 8, double speed = 220, double size = 5}) {
    for (var i = 0; i < n && _x.length < maxParticles; i++) {
      final angle = _random.nextDouble() * 2 * pi;
      final v = speed * (0.4 + _random.nextDouble() * 0.8);
      _x.add(center.dx);
      _y.add(center.dy);
      _vx.add(cos(angle) * v);
      _vy.add(sin(angle) * v - speed * 0.5);
      _life.add(0);
      _maxLife.add(0.35 + _random.nextDouble() * 0.3);
      _size.add(size * (0.6 + _random.nextDouble() * 0.7));
      _color.add(color);
    }
  }

  @override
  void update(double dt) {
    for (var i = _x.length - 1; i >= 0; i--) {
      _life[i] += dt;
      if (_life[i] >= _maxLife[i]) {
        _removeAt(i);
        continue;
      }
      _vy[i] += _gravity * dt;
      _x[i] += _vx[i] * dt;
      _y[i] += _vy[i] * dt;
    }
  }

  void _removeAt(int i) {
    // Swap with the last one: order doesn't matter, removal stays O(1).
    final last = _x.length - 1;
    _x[i] = _x[last];
    _y[i] = _y[last];
    _vx[i] = _vx[last];
    _vy[i] = _vy[last];
    _life[i] = _life[last];
    _maxLife[i] = _maxLife[last];
    _size[i] = _size[last];
    _color[i] = _color[last];
    for (final list in <List<Object>>[_x, _y, _vx, _vy, _life, _maxLife, _size, _color]) {
      list.removeLast();
    }
  }

  @override
  void render(Canvas canvas) {
    for (var i = 0; i < _x.length; i++) {
      final fade = 1 - _life[i] / _maxLife[i];
      _paint.color = _color[i].withValues(alpha: fade);
      canvas.drawCircle(Offset(_x[i], _y[i]), _size[i] * (0.5 + 0.5 * fade), _paint);
    }
  }
}
