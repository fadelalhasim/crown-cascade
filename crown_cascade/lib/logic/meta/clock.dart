/// Where "now" comes from, so time-based rules (life refills) can be tested
/// with a fake clock.
abstract class Clock {
  DateTime now();
}

class SystemClock implements Clock {
  const SystemClock();

  @override
  DateTime now() => DateTime.now();
}

/// A clock tests move by hand, including backwards.
class FakeClock implements Clock {
  FakeClock(this.current);

  DateTime current;

  void advance(Duration d) => current = current.add(d);

  @override
  DateTime now() => current;
}
