// Writes the placeholder sounds and music to assets/audio/ as WAV files.
// Everything is synthesized here (tones, noise, envelopes), so the sounds are
// original and can be regenerated or tweaked at any time:
//
//   dart run tool/generate_placeholder_audio.dart
//
// Replace any file with a real sound of the same name to upgrade it; no code
// changes are needed.
import 'dart:io';
import 'dart:math';
import 'dart:typed_data';

const rate = 22050;
final _random = Random(7);

enum Wave { sine, triangle, square, saw }

/// A mono buffer of samples in -1..1 that sounds are mixed into.
class Track {
  Track(double seconds) : samples = Float64List((seconds * rate).ceil());

  final Float64List samples;

  /// A note with an attack/decay envelope; [to] slides the pitch.
  void tone(
    double at,
    double freq,
    double dur, {
    Wave wave = Wave.sine,
    double vol = 0.5,
    double? to,
    double attack = 0.005,
  }) {
    final start = (at * rate).round();
    final n = (dur * rate).round();
    var phase = 0.0;
    for (var i = 0; i < n && start + i < samples.length; i++) {
      final t = i / n;
      final f = to == null ? freq : freq * pow(to / freq, t);
      phase += f / rate;
      final p = phase % 1.0;
      final v = switch (wave) {
        Wave.sine => sin(2 * pi * p),
        Wave.triangle => 1 - 4 * (p - 0.5).abs(),
        Wave.square => p < 0.5 ? 0.6 : -0.6,
        Wave.saw => 2 * p - 1,
      };
      final env = min(1.0, i / (attack * rate)) * pow(1 - t, 2);
      samples[start + i] += v * env * vol;
    }
  }

  /// Filtered noise: [cutoff] 0..1 (low = dull rumble, high = hiss), sliding
  /// to [cutoffTo].
  void noise(double at, double dur, {double vol = 0.4, double cutoff = 0.3, double? cutoffTo, bool crisp = false}) {
    final start = (at * rate).round();
    final n = (dur * rate).round();
    var low = 0.0;
    var prev = 0.0;
    for (var i = 0; i < n && start + i < samples.length; i++) {
      final t = i / n;
      final c = cutoffTo == null ? cutoff : cutoff + (cutoffTo - cutoff) * t;
      final white = _random.nextDouble() * 2 - 1;
      low += c * (white - low);
      final v = crisp ? white - prev : low; // a crude high-pass for cracks
      prev = white;
      samples[start + i] += v * pow(1 - t, 2) * vol;
    }
  }

  /// 16-bit PCM WAV bytes, normalized so the loudest sample is at [peak].
  Uint8List wav({double peak = 0.85}) {
    final loudest = samples.fold<double>(0.0001, (m, s) => max(m, s.abs()));
    final gain = min(peak / loudest, 4.0);
    final data = ByteData(44 + samples.length * 2);
    void str(int o, String s) {
      for (var i = 0; i < s.length; i++) {
        data.setUint8(o + i, s.codeUnitAt(i));
      }
    }

    str(0, 'RIFF');
    data.setUint32(4, 36 + samples.length * 2, Endian.little);
    str(8, 'WAVE');
    str(12, 'fmt ');
    data.setUint32(16, 16, Endian.little);
    data.setUint16(20, 1, Endian.little); // PCM
    data.setUint16(22, 1, Endian.little); // mono
    data.setUint32(24, rate, Endian.little);
    data.setUint32(28, rate * 2, Endian.little);
    data.setUint16(32, 2, Endian.little);
    data.setUint16(34, 16, Endian.little);
    str(36, 'data');
    data.setUint32(40, samples.length * 2, Endian.little);
    for (var i = 0; i < samples.length; i++) {
      data.setInt16(44 + i * 2, (samples[i] * gain * 32767).round().clamp(-32768, 32767), Endian.little);
    }
    return data.buffer.asUint8List();
  }
}

/// Frequency of a note [semitones] above C5.
double note(num semitones) => 523.25 * pow(2, semitones / 12);

Map<String, Track> sounds() {
  final s = <String, Track>{};
  s['swap'] = Track(0.12)..tone(0, 420, 0.1, wave: Wave.triangle, to: 720, vol: 0.4);
  s['invalid'] = Track(0.2)
    ..tone(0, 220, 0.07, wave: Wave.square, vol: 0.25)
    ..tone(0.1, 196, 0.08, wave: Wave.square, vol: 0.25);
  // One chime per cascade depth, climbing a major scale.
  const scale = [0, 2, 4, 7, 9];
  for (var i = 0; i < scale.length; i++) {
    s['match_${i + 1}'] = Track(0.3)
      ..tone(0, note(scale[i]), 0.22, vol: 0.5)
      ..tone(0.03, note(scale[i] + 7), 0.22, vol: 0.25)
      ..tone(0, note(scale[i] + 12), 0.12, wave: Wave.triangle, vol: 0.12);
  }
  s['special_created'] = Track(0.3)..tone(0, 600, 0.28, wave: Wave.triangle, to: 1400, vol: 0.45);
  s['rocket'] = Track(0.4)
    ..noise(0, 0.38, cutoff: 0.08, cutoffTo: 0.6, vol: 0.5)
    ..tone(0, 300, 0.35, wave: Wave.saw, to: 1200, vol: 0.15);
  s['bomb'] = Track(0.6)
    ..noise(0, 0.55, cutoff: 0.25, cutoffTo: 0.02, vol: 0.8)
    ..tone(0, 130, 0.5, to: 38, vol: 0.7);
  s['propeller'] = Track(0.4);
  for (var k = 0; k < 6; k++) {
    s['propeller']!.tone(k * 0.055, 480 + k * 90, 0.05, wave: Wave.square, vol: 0.2);
  }
  s['rainbow'] = Track(0.5);
  for (var k = 0; k < 6; k++) {
    s['rainbow']!.tone(k * 0.05, note([0, 4, 7, 12, 16, 19][k]), 0.25, vol: 0.3);
  }
  s['box_break'] = Track(0.18)
    ..noise(0, 0.14, crisp: true, vol: 0.5)
    ..tone(0, 180, 0.08, wave: Wave.square, vol: 0.2);
  s['ice_break'] = Track(0.3)
    ..tone(0, 2200, 0.15, vol: 0.25)
    ..tone(0.04, 2900, 0.18, vol: 0.2)
    ..noise(0, 0.1, crisp: true, vol: 0.25);
  s['grass'] = Track(0.15)..noise(0, 0.13, cutoff: 0.12, vol: 0.4);
  s['item_collect'] = Track(0.45)
    ..tone(0, note(7), 0.2, vol: 0.4)
    ..tone(0.12, note(12), 0.3, vol: 0.4);
  s['bonus'] = Track(0.6)..tone(0, 400, 0.55, wave: Wave.triangle, to: 1600, vol: 0.4);
  s['win'] = Track(1.4);
  for (final (k, st) in [0, 4, 7, 12, 16, 19, 24].indexed) {
    s['win']!.tone(k * 0.1, note(st), 0.5, wave: Wave.triangle, vol: 0.35);
  }
  s['lose'] = Track(1.2);
  for (final (k, st) in [7, 4, 0, -5].indexed) {
    s['lose']!.tone(k * 0.22, note(st), 0.35, wave: Wave.triangle, vol: 0.35);
  }
  s['button'] = Track(0.06)..tone(0, 900, 0.045, wave: Wave.triangle, vol: 0.3);
  return s;
}

/// A calm looping tune: four chords (C, A minor, F, G), arpeggios over a bass.
Track music() {
  const bpm = 104.0;
  const beat = 60 / bpm;
  const chords = [
    [0, 4, 7],
    [-3, 0, 4],
    [-7, -3, 0],
    [-5, -1, 2],
  ];
  final t = Track(chords.length * 4 * beat * 2); // each chord for two bars
  var time = 0.0;
  for (var repeat = 0; repeat < 2; repeat++) {
    for (final chord in chords) {
      t.tone(time, note(chord[0] - 24), beat * 4, wave: Wave.triangle, vol: 0.35, attack: 0.02);
      for (var i = 0; i < 8; i++) {
        final st = chord[i % 3] + (i >= 4 ? 12 : 0);
        t.tone(time + i * beat / 2, note(st - 12), beat * 0.45, wave: Wave.sine, vol: 0.18);
      }
      time += beat * 4;
    }
  }
  return t;
}

void main() {
  final sfx = Directory('assets/audio/sfx')..createSync(recursive: true);
  final bgm = Directory('assets/audio/music')..createSync(recursive: true);
  for (final entry in sounds().entries) {
    File('${sfx.path}/${entry.key}.wav').writeAsBytesSync(entry.value.wav());
  }
  File('${bgm.path}/theme.wav').writeAsBytesSync(music().wav(peak: 0.6));
  stdout.writeln('Wrote ${sounds().length} sounds and 1 music loop to assets/audio/');
}
