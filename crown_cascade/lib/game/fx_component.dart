import 'dart:ui';

import 'package:flame/components.dart';

/// A short-lived drawing (beam, ring, line burst) that starts after [delay]
/// seconds, runs for [duration] and then removes itself. [painter] gets the
/// progress from 0 to 1.
class FxComponent extends Component {
  FxComponent({required double delay, required this.duration, required this.painter})
    : _t = -delay,
      super(priority: 100);

  final double duration;
  final void Function(Canvas canvas, double progress) painter;
  double _t;

  @override
  void update(double dt) {
    _t += dt;
    if (_t >= duration) removeFromParent();
  }

  @override
  void render(Canvas canvas) {
    if (_t < 0) return;
    painter(canvas, (_t / duration).clamp(0.0, 1.0));
  }
}
