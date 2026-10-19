import 'booster_type.dart';

/// Price, pack size, unlock level and starting stock of one booster.
class BoosterConfig {
  const BoosterConfig({required this.price, required this.pack, required this.unlockLevel, required this.starting});

  /// Coins for one pack.
  final int price;

  /// Boosters in one pack.
  final int pack;

  /// The booster becomes available once this level is unlocked.
  final int unlockLevel;

  /// How many a new player starts with.
  final int starting;
}

/// Every tunable number of the meta game, read from
/// `assets/config/economy.json`. Missing or invalid entries fall back to the
/// defaults below and are reported in [problems].
class EconomyConfig {
  const EconomyConfig({
    this.maxLives = 5,
    this.lifeRefill = const Duration(minutes: 30),
    this.startingCoins = 300,
    this.winCoins = const [40, 60, 100],
    this.extraMoves = 5,
    this.extraMovesPrice = 100,
    this.refillLivesPrice = 150,
    this.boosters = defaultBoosters,
    this.problems = const [],
  });

  final int maxLives;
  final Duration lifeRefill;
  final int startingCoins;

  /// Coins for winning with 1, 2 and 3 stars.
  final List<int> winCoins;
  final int extraMoves;
  final int extraMovesPrice;
  final int refillLivesPrice;
  final Map<BoosterType, BoosterConfig> boosters;

  /// What was wrong with the config file, if anything.
  final List<String> problems;

  static const defaultBoosters = {
    BoosterType.rocket: BoosterConfig(price: 120, pack: 3, unlockLevel: 4, starting: 2),
    BoosterType.bomb: BoosterConfig(price: 150, pack: 3, unlockLevel: 6, starting: 2),
    BoosterType.rainbow: BoosterConfig(price: 250, pack: 2, unlockLevel: 11, starting: 1),
    BoosterType.hammer: BoosterConfig(price: 150, pack: 3, unlockLevel: 7, starting: 2),
    BoosterType.arrow: BoosterConfig(price: 180, pack: 3, unlockLevel: 9, starting: 2),
    BoosterType.shuffle: BoosterConfig(price: 100, pack: 3, unlockLevel: 13, starting: 1),
  };

  BoosterConfig booster(BoosterType type) => boosters[type]!;

  int coinsForStars(int stars) => stars <= 0 ? 0 : winCoins[(stars - 1).clamp(0, winCoins.length - 1)];

  factory EconomyConfig.fromJson(Object? json) {
    const d = EconomyConfig();
    final problems = <String>[];
    if (json is! Map<String, dynamic>) {
      return const EconomyConfig(problems: ['the economy config must be a JSON object; using defaults']);
    }
    int number(Map<String, dynamic> map, String key, int fallback, {int min = 0, String where = ''}) {
      final v = map[key];
      if (v == null) return fallback;
      if (v is! int || v < min) {
        problems.add('$where"$key" must be a whole number of at least $min; using $fallback');
        return fallback;
      }
      return v;
    }

    var winCoins = d.winCoins;
    final rawWin = json['winCoins'];
    if (rawWin != null) {
      if (rawWin is List && rawWin.length == 3 && rawWin.every((v) => v is int && v >= 0)) {
        winCoins = rawWin.cast<int>();
      } else {
        problems.add('"winCoins" must be three whole numbers (1, 2 and 3 stars); using $winCoins');
      }
    }

    final boosters = Map.of(defaultBoosters);
    final rawBoosters = json['boosters'];
    if (rawBoosters is Map<String, dynamic>) {
      rawBoosters.forEach((name, raw) {
        final type = BoosterType.parse(name);
        if (type == null || raw is! Map<String, dynamic>) {
          problems.add('unknown booster "$name"; known: ${BoosterType.values.map((b) => b.name).join(', ')}');
          return;
        }
        final base = defaultBoosters[type]!;
        final where = 'boosters.$name: ';
        boosters[type] = BoosterConfig(
          price: number(raw, 'price', base.price, min: 1, where: where),
          pack: number(raw, 'pack', base.pack, min: 1, where: where),
          unlockLevel: number(raw, 'unlockLevel', base.unlockLevel, min: 1, where: where),
          starting: number(raw, 'starting', base.starting, where: where),
        );
      });
    } else if (rawBoosters != null) {
      problems.add('"boosters" must be an object');
    }

    return EconomyConfig(
      maxLives: number(json, 'maxLives', d.maxLives, min: 1),
      lifeRefill: Duration(minutes: number(json, 'lifeRefillMinutes', d.lifeRefill.inMinutes, min: 1)),
      startingCoins: number(json, 'startingCoins', d.startingCoins),
      winCoins: winCoins,
      extraMoves: number(json, 'extraMoves', d.extraMoves, min: 1),
      extraMovesPrice: number(json, 'extraMovesPrice', d.extraMovesPrice),
      refillLivesPrice: number(json, 'refillLivesPrice', d.refillLivesPrice),
      boosters: boosters,
      problems: problems,
    );
  }
}
