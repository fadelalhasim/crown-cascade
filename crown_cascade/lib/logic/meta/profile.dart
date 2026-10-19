import 'dart:math';

import 'booster_type.dart';
import 'clock.dart';
import 'economy_config.dart';
import 'save_data.dart';

/// The player's meta game: lives, coins, boosters, level progress and
/// settings. Pure Dart over [SaveData]; the caller persists [data] after any
/// change (see `ProfileNotifier`).
///
/// Lives are never counted by timers: the count and the time the current
/// refill countdown started are saved, and every read works out how many
/// lives have come back since. So refills are right after the app was closed
/// or in the background.
class Profile {
  Profile(this.data, this.config, this.clock);

  final SaveData data;
  final EconomyConfig config;
  final Clock clock;

  /// How far the clock may seem to have gone back before we stop trusting
  /// the last time we saw: past this, a bad saved timestamp can't freeze
  /// refills forever.
  static const maxRewind = Duration(days: 2);

  // ------------------------------------------------------------- time

  /// "Now" for refills: never earlier than a time already seen, so moving the
  /// device clock back pauses refills instead of granting lives.
  int _trustedNowMs() {
    final now = clock.now().millisecondsSinceEpoch;
    final seen = data.lastSeenMs;
    if (seen == null || now >= seen || seen - now > maxRewind.inMilliseconds) {
      data.lastSeenMs = now;
      return now;
    }
    return seen;
  }

  // ------------------------------------------------------------- lives

  /// Adds the lives that refilled since the countdown started.
  void _refill() {
    final now = _trustedNowMs();
    final max = config.maxLives;
    if (data.lives >= max) {
      data.lives = max;
      data.refillStartMs = null;
      return;
    }
    final period = config.lifeRefill.inMilliseconds;
    var start = data.refillStartMs ?? now;
    if (start > now) start = now; // a start in the future can't be trusted
    final gained = (now - start) ~/ period;
    data.lives = min(max, data.lives + gained);
    data.refillStartMs = data.lives >= max ? null : start + gained * period;
  }

  int get lives {
    _refill();
    return data.lives;
  }

  bool get livesFull => lives >= config.maxLives;

  /// Time until the next life, or null when lives are full.
  Duration? get nextLifeIn {
    _refill();
    final start = data.refillStartMs;
    if (start == null) return null;
    final left = start + config.lifeRefill.inMilliseconds - _trustedNowMs();
    return Duration(milliseconds: max(0, left));
  }

  void _loseLife() {
    _refill();
    if (data.lives <= 0) return;
    if (data.lives >= config.maxLives) data.refillStartMs = _trustedNowMs();
    data.lives--;
  }

  /// Buys a full set of lives. False if lives are full or coins are short.
  bool refillLives() {
    if (livesFull || !_spend(config.refillLivesPrice)) return false;
    data.lives = config.maxLives;
    data.refillStartMs = null;
    return true;
  }

  // ------------------------------------------------------------- coins

  int get coins => data.coins;

  bool _spend(int price) {
    if (data.coins < price) return false;
    data.coins -= price;
    return true;
  }

  void addCoins(int amount) => data.coins += max(0, amount);

  /// Pays for "+N moves" after a loss. False if coins are short.
  bool buyExtraMoves() => _spend(config.extraMovesPrice);

  // ------------------------------------------------------------- levels

  bool isUnlocked(int levelId) => levelId <= data.highestLevel;
  int starsFor(int levelId) => data.stars[levelId] ?? 0;

  /// Starts a level, using a life only if it is lost or abandoned. False if
  /// there are no lives.
  bool startLevel(int levelId) {
    if (lives <= 0 || !isUnlocked(levelId)) return false;
    data.activeLevel = levelId;
    return true;
  }

  /// A win: keeps the best stars, unlocks the next level and pays coins.
  /// Returns the coins earned.
  int winLevel(int levelId, int stars, {required int lastLevelId}) {
    data.activeLevel = null;
    data.stars[levelId] = max(starsFor(levelId), stars);
    if (levelId == data.highestLevel && levelId < lastLevelId) data.highestLevel = levelId + 1;
    final reward = config.coinsForStars(stars);
    addCoins(reward);
    return reward;
  }

  /// A loss, or leaving a level mid-play: costs a life.
  void failLevel() {
    data.activeLevel = null;
    _loseLife();
  }

  /// Call at startup: a level still marked active means the app closed in
  /// the middle of it, which counts as leaving it. Returns true if a life
  /// was taken.
  bool settleAbandonedLevel() {
    if (data.activeLevel == null) return false;
    failLevel();
    return true;
  }

  // ------------------------------------------------------------- boosters

  bool isBoosterUnlocked(BoosterType type) => data.highestLevel >= config.booster(type).unlockLevel;
  int boosterCount(BoosterType type) => data.boosters[type] ?? 0;

  /// Buys one pack. False if the booster is locked or coins are short.
  bool buyBooster(BoosterType type) {
    if (!isBoosterUnlocked(type) || !_spend(config.booster(type).price)) return false;
    data.boosters[type] = boosterCount(type) + config.booster(type).pack;
    return true;
  }

  /// Takes one booster. False if it is locked or none are left.
  bool useBooster(BoosterType type) {
    if (!isBoosterUnlocked(type) || boosterCount(type) <= 0) return false;
    data.boosters[type] = boosterCount(type) - 1;
    return true;
  }

  /// Unlocked boosters whose first-time explanation hasn't been shown.
  List<BoosterType> get pendingTutorials => [
    for (final b in BoosterType.values)
      if (isBoosterUnlocked(b) && !data.seenTutorials.contains(b)) b,
  ];

  void markTutorialSeen(BoosterType type) => data.seenTutorials.add(type);

  Settings get settings => data.settings;
}
