import '../logic/activation.dart';
import '../logic/turn_steps.dart';

/// Every sound the game plays. Each maps to `assets/audio/sfx/<file>.wav`.
enum Sfx {
  swap('swap'),
  invalid('invalid'),
  match1('match_1'),
  match2('match_2'),
  match3('match_3'),
  match4('match_4'),
  match5('match_5'),
  specialCreated('special_created'),
  rocket('rocket'),
  bomb('bomb'),
  propeller('propeller'),
  rainbow('rainbow'),
  boxBreak('box_break'),
  iceBreak('ice_break'),
  grass('grass'),
  itemCollect('item_collect'),
  bonus('bonus'),
  win('win'),
  lose('lose'),
  button('button');

  const Sfx(this.file);

  final String file;

  /// The match chime for a cascade depth (0 = the player's own match); it
  /// climbs with each chained pass and tops out at the fifth.
  static Sfx matchFor(int cascade) => const [match1, match2, match3, match4, match5][cascade.clamp(0, 4)];
}

/// A sound to play [delay] seconds after a step starts, in step with its
/// animation.
class SoundCue {
  const SoundCue(this.sound, this.delay);

  final Sfx sound;
  final double delay;

  @override
  String toString() => '${sound.name}@${delay.toStringAsFixed(2)}';
}

/// Most cues of one sound per step, so a 30-tile rainbow doesn't play 30 times.
const maxCuesPerSound = 4;

/// Two cues of the same sound closer than this merge into one.
const minCueGap = 0.08;

Sfx? _activationSound(ActivationKind kind) => switch (kind) {
  ActivationKind.rocketH || ActivationKind.rocketV || ActivationKind.cross || ActivationKind.bigCross => Sfx.rocket,
  ActivationKind.bomb || ActivationKind.bigBomb || ActivationKind.clearAll || ActivationKind.hit => Sfx.bomb,
  ActivationKind.propeller || ActivationKind.tripleProp => Sfx.propeller,
  ActivationKind.rainbow || ActivationKind.rainbowConvert => Sfx.rainbow,
};

/// The sounds for one step of a turn, timed to its animation.
List<SoundCue> cuesFor(TurnStep step) {
  final raw = <SoundCue>[];
  switch (step) {
    case SwapStep(:final valid):
      raw.add(const SoundCue(Sfx.swap, 0));
      if (!valid) raw.add(const SoundCue(Sfx.invalid, 0.15));
    case ClearStep():
      final matched = step.cleared.any((t) => t.delay == 0);
      if (matched) raw.add(SoundCue(Sfx.matchFor(step.cascade), 0));
      for (final a in step.activations) {
        final s = _activationSound(a.kind);
        if (s != null) raw.add(SoundCue(s, a.delay));
      }
      for (final b in step.boxes) {
        raw.add(SoundCue(Sfx.boxBreak, b.delay));
      }
      for (final i in step.ice) {
        raw.add(SoundCue(Sfx.iceBreak, i.delay));
      }
      if (step.grass.isNotEmpty) raw.add(SoundCue(Sfx.grass, step.grass.first.delay));
      if (step.created.isNotEmpty) raw.add(SoundCue(Sfx.specialCreated, step.duration + 0.15));
    case CollectStep():
      raw.add(const SoundCue(Sfx.itemCollect, 0));
    case BonusStep():
      raw.add(const SoundCue(Sfx.bonus, 0));
    case ShuffleStep():
      raw.add(const SoundCue(Sfx.swap, 0));
    case GravityStep():
      break;
  }
  return _thin(raw);
}

/// Merges near-simultaneous repeats of a sound and caps each sound's count.
List<SoundCue> _thin(List<SoundCue> cues) {
  final out = <SoundCue>[];
  final bySound = <Sfx, List<double>>{};
  for (final cue in [...cues]..sort((a, b) => a.delay.compareTo(b.delay))) {
    final times = bySound.putIfAbsent(cue.sound, () => []);
    if (times.length >= maxCuesPerSound) continue;
    if (times.isNotEmpty && cue.delay - times.last < minCueGap) continue;
    times.add(cue.delay);
    out.add(cue);
  }
  return out;
}

/// How hard the board shakes for a step, 0 (none) to 1: big blasts and long
/// chains shake, ordinary matches don't.
double shakeFor(TurnStep step) {
  if (step is! ClearStep) return 0;
  var shake = 0.0;
  for (final a in step.activations) {
    shake += switch (a.kind) {
      ActivationKind.clearAll => 1.0,
      ActivationKind.bigBomb || ActivationKind.rainbowConvert => 0.7,
      ActivationKind.bigCross || ActivationKind.tripleProp => 0.5,
      ActivationKind.bomb || ActivationKind.cross => 0.35,
      _ => 0.1,
    };
  }
  if (step.cleared.length >= 20) shake += 0.3;
  return shake.clamp(0.0, 1.0);
}

/// Which combo praise to show after a clear pass: 0 for none, then 1–3 as
/// chains get longer (the HUD maps these to "Great!", "Amazing!", ...).
int comboLevel(int cascade) => switch (cascade) {
  < 2 => 0,
  2 => 1,
  3 || 4 => 2,
  _ => 3,
};
