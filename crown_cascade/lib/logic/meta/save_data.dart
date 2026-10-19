import 'dart:convert';

import 'booster_type.dart';
import 'economy_config.dart';

/// Player settings.
class Settings {
  Settings({this.sound = true, this.music = true, this.vibration = true});

  bool sound;
  bool music;
  bool vibration;

  Map<String, dynamic> toJson() => {'sound': sound, 'music': music, 'vibration': vibration};
}

/// Everything saved about the player, in one versioned JSON document.
class SaveData {
  SaveData({
    required this.coins,
    required this.lives,
    required this.boosters,
    this.refillStartMs,
    this.lastSeenMs,
    this.highestLevel = 1,
    Map<int, int>? stars,
    Set<BoosterType>? seenTutorials,
    Settings? settings,
    this.activeLevel,
  }) : stars = stars ?? {},
       seenTutorials = seenTutorials ?? {},
       settings = settings ?? Settings();

  /// A brand-new player.
  factory SaveData.fresh(EconomyConfig config) => SaveData(
    coins: config.startingCoins,
    lives: config.maxLives,
    boosters: {for (final b in BoosterType.values) b: config.booster(b).starting},
  );

  /// Bump this when the format changes, and add a step to [migrations].
  static const currentVersion = 1;

  int coins;

  /// Lives as of [refillStartMs]; the profile adds refills on top.
  int lives;

  /// When the countdown to the next life started (ms since epoch), or null
  /// when lives are full.
  int? refillStartMs;

  /// The latest time the game has seen, used to ignore the clock moving back.
  int? lastSeenMs;

  /// The highest unlocked level.
  int highestLevel;

  /// Best stars per level id.
  final Map<int, int> stars;
  final Map<BoosterType, int> boosters;

  /// Boosters whose first-time explanation was shown.
  final Set<BoosterType> seenTutorials;
  final Settings settings;

  /// The level being played, if any. If the app restarts while this is set,
  /// the level was abandoned and costs a life.
  int? activeLevel;

  Map<String, dynamic> toJson() => {
    'version': currentVersion,
    'coins': coins,
    'lives': lives,
    'refillStartMs': refillStartMs,
    'lastSeenMs': lastSeenMs,
    'highestLevel': highestLevel,
    'stars': {for (final e in stars.entries) '${e.key}': e.value},
    'boosters': {for (final e in boosters.entries) e.key.name: e.value},
    'seenTutorials': [for (final b in seenTutorials) b.name],
    'settings': settings.toJson(),
    'activeLevel': activeLevel,
  };

  String encode() => jsonEncode(toJson());

  /// Upgrades a document saved as version `v` to version `v + 1`.
  static final Map<int, Map<String, dynamic> Function(Map<String, dynamic>)> migrations = {
    // Version 0 was the prototype format: {"coins": n, "level": n, "stars": [n, ...]}
    // with stars listed by level order and no lives, boosters or settings.
    0: (old) => {
      'coins': old['coins'],
      'highestLevel': old['level'],
      'stars': {
        if (old['stars'] is List)
          for (var i = 0; i < (old['stars'] as List).length; i++) '${i + 1}': (old['stars'] as List)[i],
      },
    },
  };

  /// Reads a saved document. Never throws: missing, corrupted or unreadable
  /// data gives safe defaults (whole document or field by field), and each
  /// problem is passed to [onProblem].
  static SaveData decode(String? raw, EconomyConfig config, {void Function(String)? onProblem}) {
    final fresh = SaveData.fresh(config);
    if (raw == null || raw.isEmpty) return fresh;
    try {
      var json = jsonDecode(raw);
      if (json is! Map<String, dynamic>) {
        onProblem?.call('save is not a JSON object; starting fresh');
        return fresh;
      }
      final version = json['version'] is int ? json['version'] as int : 0;
      if (version > currentVersion) {
        onProblem?.call('save is from a newer version ($version); starting fresh');
        return fresh;
      }
      for (var v = version; v < currentVersion; v++) {
        json = migrations[v]!(json as Map<String, dynamic>);
      }
      return _fromJson(json as Map<String, dynamic>, config, fresh, onProblem);
    } catch (e) {
      onProblem?.call('save could not be read ($e); starting fresh');
      return fresh;
    }
  }

  static SaveData _fromJson(
    Map<String, dynamic> json,
    EconomyConfig config,
    SaveData fresh,
    void Function(String)? onProblem,
  ) {
    T read<T>(String key, T fallback, {bool Function(T)? valid}) {
      final v = json[key];
      if (v == null) return fallback;
      if (v is T && (valid == null || valid(v))) return v;
      onProblem?.call('"$key" was invalid ($v); using $fallback');
      return fallback;
    }

    int? readTime(String key) {
      final v = json[key];
      if (v == null) return null;
      if (v is int && v > 0) return v;
      onProblem?.call('"$key" was invalid ($v); ignoring it');
      return null;
    }

    final stars = <int, int>{};
    final rawStars = json['stars'];
    if (rawStars is Map) {
      rawStars.forEach((k, v) {
        final id = int.tryParse('$k');
        if (id != null && id > 0 && v is int && v >= 0 && v <= 3) stars[id] = v;
      });
    }
    final boosters = Map.of(fresh.boosters);
    final rawBoosters = json['boosters'];
    if (rawBoosters is Map) {
      rawBoosters.forEach((k, v) {
        final type = BoosterType.parse('$k');
        if (type != null && v is int && v >= 0) boosters[type] = v;
      });
    }
    final rawSeen = json['seenTutorials'];
    final seen = {
      if (rawSeen is List)
        for (final name in rawSeen) ?BoosterType.parse('$name'),
    };
    final rawSettings = json['settings'];
    final settings = Settings();
    if (rawSettings is Map) {
      if (rawSettings['sound'] is bool) settings.sound = rawSettings['sound'] as bool;
      if (rawSettings['music'] is bool) settings.music = rawSettings['music'] as bool;
      if (rawSettings['vibration'] is bool) settings.vibration = rawSettings['vibration'] as bool;
    }

    return SaveData(
      coins: read<int>('coins', fresh.coins, valid: (v) => v >= 0),
      lives: read<int>('lives', fresh.lives, valid: (v) => v >= 0 && v <= config.maxLives),
      refillStartMs: readTime('refillStartMs'),
      lastSeenMs: readTime('lastSeenMs'),
      highestLevel: read<int>('highestLevel', 1, valid: (v) => v >= 1),
      stars: stars,
      boosters: boosters,
      seenTutorials: seen,
      settings: settings,
      activeLevel: read<int?>('activeLevel', null, valid: (v) => v == null || v >= 0),
    );
  }
}
