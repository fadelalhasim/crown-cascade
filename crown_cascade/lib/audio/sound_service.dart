import 'dart:async';

import 'package:flame_audio/flame_audio.dart';
import 'package:flutter/foundation.dart';

import 'juice_rules.dart';

/// Plays sound effects and the music loop, following the sound and music
/// settings. Audio failures (a missing file, a browser blocking autoplay)
/// are logged and never break the game.
class SoundService {
  SoundService._();

  static final instance = SoundService._();

  static const musicFile = 'music/theme.wav';

  final _pools = <Sfx, AudioPool>{};
  bool _soundOn = true;
  bool _musicOn = true;
  bool _inBackground = false;
  bool _musicStarted = false;
  bool _loaded = false;

  /// Loads every effect into a small pool of players so they start
  /// instantly and many can overlap without creating players each time.
  Future<void> load() async {
    if (_loaded) return;
    _loaded = true;
    await Future.wait([for (final s in Sfx.values) _loadOne(s)]);
  }

  Future<void> _loadOne(Sfx s) async {
    try {
      _pools[s] = await FlameAudio.createPool('sfx/${s.file}.wav', minPlayers: 1, maxPlayers: _poolSize(s));
    } catch (e) {
      debugPrint('sound ${s.file}: $e'); // that sound just stays silent
    }
  }

  static int _poolSize(Sfx s) => switch (s) {
    Sfx.boxBreak || Sfx.rocket || Sfx.iceBreak => 4,
    Sfx.win || Sfx.lose || Sfx.bonus => 1,
    _ => 2,
  };

  /// Applies the player's settings; starts or stops the music to match.
  void applySettings({required bool sound, required bool music}) {
    _soundOn = sound;
    _musicOn = music;
    _syncMusic();
  }

  void play(Sfx sound, {double volume = 1}) {
    if (!_soundOn || _inBackground) return;
    final pool = _pools[sound];
    if (pool == null) return;
    unawaited(pool.start(volume: volume).then<void>((_) {}, onError: (Object e) => debugPrint('sound: $e')));
  }

  /// Plays a step's cues at their delays.
  void playCues(List<SoundCue> cues) {
    for (final cue in cues) {
      if (cue.delay <= 0) {
        play(cue.sound);
      } else {
        Timer(Duration(microseconds: (cue.delay * 1e6).round()), () => play(cue.sound));
      }
    }
  }

  /// The app went to the background or came back: music pauses and resumes.
  void setBackground(bool background) {
    _inBackground = background;
    _syncMusic();
  }

  void _syncMusic() {
    final shouldPlay = _musicOn && !_inBackground;
    unawaited(
      _guard(() async {
        if (shouldPlay && !_musicStarted) {
          _musicStarted = true;
          await FlameAudio.bgm.play(musicFile, volume: 0.35);
        } else if (shouldPlay && !FlameAudio.bgm.isPlaying) {
          await FlameAudio.bgm.resume();
        } else if (!shouldPlay && FlameAudio.bgm.isPlaying) {
          await FlameAudio.bgm.pause();
        }
      }),
    );
  }

  /// Browsers refuse audio before the first tap; retry the music then.
  void onUserGesture() {
    if (_musicOn && !_inBackground && !FlameAudio.bgm.isPlaying) {
      _musicStarted = false;
      _syncMusic();
    }
  }

  static Future<void> _guard(Future<void> Function() action) async {
    try {
      await action();
    } catch (e) {
      debugPrint('music: $e');
    }
  }
}
