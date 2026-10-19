import 'dart:convert';
import 'dart:io';

import 'package:crown_cascade/logic/meta/booster_type.dart';
import 'package:crown_cascade/logic/meta/clock.dart';
import 'package:crown_cascade/logic/meta/economy_config.dart';
import 'package:crown_cascade/logic/meta/profile.dart';
import 'package:crown_cascade/logic/meta/save_data.dart';
import 'package:flutter_test/flutter_test.dart';

const config = EconomyConfig();
final start = DateTime.utc(2026, 10, 18, 12);

Profile newProfile(FakeClock clock) => Profile(SaveData.fresh(config), config, clock);

/// Saves and reloads, like closing and reopening the app.
Profile reopen(Profile p, FakeClock clock) => Profile(SaveData.decode(p.data.encode(), config), config, clock);

void main() {
  group('lives', () {
    test('a new player has full lives', () {
      final p = newProfile(FakeClock(start));
      expect(p.lives, 5);
      expect(p.nextLifeIn, isNull);
    });

    test('winning costs no life; losing and quitting cost one each', () {
      final p = newProfile(FakeClock(start));
      p.startLevel(1);
      p.winLevel(1, 3, lastLevelId: 20);
      expect(p.lives, 5);
      p.startLevel(1);
      p.failLevel();
      p.startLevel(1);
      p.failLevel(); // quitting mid-level goes through the same path
      expect(p.lives, 3);
    });

    test('one life comes back every 30 minutes, up to the maximum', () {
      final clock = FakeClock(start);
      final p = newProfile(clock);
      for (var i = 0; i < 3; i++) {
        p.failLevel();
      }
      expect(p.lives, 2);
      expect(p.nextLifeIn, const Duration(minutes: 30));
      clock.advance(const Duration(minutes: 29));
      expect(p.lives, 2);
      expect(p.nextLifeIn, const Duration(minutes: 1));
      clock.advance(const Duration(minutes: 1));
      expect(p.lives, 3);
      expect(p.nextLifeIn, const Duration(minutes: 30));
      clock.advance(const Duration(hours: 5));
      expect(p.lives, 5);
      expect(p.nextLifeIn, isNull);
    });

    test('the countdown keeps its progress when a life is lost mid-refill', () {
      final clock = FakeClock(start);
      final p = newProfile(clock);
      p.failLevel();
      clock.advance(const Duration(minutes: 20));
      p.failLevel();
      expect(p.nextLifeIn, const Duration(minutes: 10));
    });

    test('refills count while the app is closed', () {
      final clock = FakeClock(start);
      var p = newProfile(clock);
      p.failLevel();
      p.failLevel();
      clock.advance(const Duration(minutes: 45));
      p = reopen(p, clock);
      expect(p.lives, 4);
      expect(p.nextLifeIn, const Duration(minutes: 15));
    });

    test('moving the clock back grants nothing, and moving it forward again only restores the honest state', () {
      final clock = FakeClock(start);
      var p = newProfile(clock);
      p.failLevel();
      p.failLevel();
      clock.advance(const Duration(minutes: 10));
      expect(p.lives, 3);
      clock.current = start.subtract(const Duration(hours: 5)); // back 5 hours
      p = reopen(p, clock);
      expect(p.lives, 3);
      clock.current = start.add(const Duration(minutes: 11)); // back to real time (+1 minute)
      p = reopen(p, clock);
      expect(p.lives, 3);
      expect(p.nextLifeIn, const Duration(minutes: 19));
    });

    test('a corrupted timestamp far in the future does not freeze refills', () {
      final clock = FakeClock(start);
      final p = newProfile(clock);
      p.failLevel();
      p.data
        ..lastSeenMs = start.add(const Duration(days: 300)).millisecondsSinceEpoch
        ..refillStartMs = start.add(const Duration(days: 300)).millisecondsSinceEpoch;
      expect(p.lives, 4);
      clock.advance(const Duration(minutes: 30));
      expect(p.lives, 5);
    });

    test('lives never go below zero and you cannot start a level without one', () {
      final p = newProfile(FakeClock(start));
      for (var i = 0; i < 8; i++) {
        p.failLevel();
      }
      expect(p.lives, 0);
      expect(p.startLevel(1), isFalse);
    });

    test('a level left open when the app closed costs a life on the next start', () {
      final clock = FakeClock(start);
      var p = newProfile(clock);
      p.startLevel(1);
      p = reopen(p, clock);
      expect(p.settleAbandonedLevel(), isTrue);
      expect(p.lives, 4);
      expect(p.settleAbandonedLevel(), isFalse);
    });

    test('refilling lives with coins', () {
      final p = newProfile(FakeClock(start));
      expect(p.refillLives(), isFalse, reason: 'already full');
      p.failLevel();
      final coins = p.coins;
      expect(p.refillLives(), isTrue);
      expect(p.lives, 5);
      expect(p.coins, coins - config.refillLivesPrice);
      p.failLevel();
      p.data.coins = 10;
      expect(p.refillLives(), isFalse);
    });
  });

  group('coins and levels', () {
    test('a win pays more for more stars and unlocks the next level', () {
      final p = newProfile(FakeClock(start));
      final c0 = p.coins;
      expect(p.winLevel(1, 1, lastLevelId: 20), config.winCoins[0]);
      expect(p.winLevel(2, 3, lastLevelId: 20), config.winCoins[2]);
      expect(p.coins, c0 + config.winCoins[0] + config.winCoins[2]);
      expect(p.data.highestLevel, 3);
      expect(p.isUnlocked(3), isTrue);
      expect(p.isUnlocked(4), isFalse);
    });

    test('replaying keeps the best stars and does not unlock past the last level', () {
      final p = newProfile(FakeClock(start));
      p.winLevel(1, 3, lastLevelId: 1);
      p.winLevel(1, 1, lastLevelId: 1);
      expect(p.starsFor(1), 3);
      expect(p.data.highestLevel, 1);
    });

    test('+5 moves costs coins and fails without enough', () {
      final p = newProfile(FakeClock(start));
      p.data.coins = config.extraMovesPrice;
      expect(p.buyExtraMoves(), isTrue);
      expect(p.coins, 0);
      expect(p.buyExtraMoves(), isFalse);
    });
  });

  group('boosters', () {
    test('each booster unlocks at its level', () {
      final p = newProfile(FakeClock(start));
      for (final b in BoosterType.values) {
        p.data.highestLevel = config.booster(b).unlockLevel - 1;
        expect(p.isBoosterUnlocked(b), isFalse, reason: b.name);
        p.data.highestLevel = config.booster(b).unlockLevel;
        expect(p.isBoosterUnlocked(b), isTrue, reason: b.name);
      }
    });

    for (final b in BoosterType.values) {
      test('buying and using ${b.name}', () {
        final p = newProfile(FakeClock(start));
        expect(p.useBooster(b), isFalse, reason: 'locked');
        expect(p.buyBooster(b), isFalse, reason: 'locked');
        p.data.highestLevel = 20;
        final count = p.boosterCount(b);
        final coins = p.coins;
        expect(p.buyBooster(b), isTrue);
        expect(p.boosterCount(b), count + config.booster(b).pack);
        expect(p.coins, coins - config.booster(b).price);
        expect(p.useBooster(b), isTrue);
        expect(p.boosterCount(b), count + config.booster(b).pack - 1);
        p.data.boosters[b] = 0;
        expect(p.useBooster(b), isFalse, reason: 'none left');
        p.data.coins = 0;
        expect(p.buyBooster(b), isFalse, reason: 'no coins');
      });
    }

    test('each unlocked booster gets its explanation once', () {
      final p = newProfile(FakeClock(start));
      expect(p.pendingTutorials, isEmpty);
      p.data.highestLevel = 7;
      expect(p.pendingTutorials, [BoosterType.rocket, BoosterType.bomb, BoosterType.hammer]);
      p.markTutorialSeen(BoosterType.rocket);
      expect(p.pendingTutorials, [BoosterType.bomb, BoosterType.hammer]);
    });
  });

  group('saving and loading', () {
    test('everything survives a round trip', () {
      final clock = FakeClock(start);
      final p = newProfile(clock)
        ..winLevel(1, 2, lastLevelId: 20)
        ..failLevel()
        ..markTutorialSeen(BoosterType.hammer);
      p.data.boosters[BoosterType.arrow] = 7;
      p.settings
        ..music = false
        ..vibration = false;
      final loaded = SaveData.decode(p.data.encode(), config);
      expect(loaded.toJson(), p.data.toJson());
    });

    test('a missing save gives a fresh player', () {
      final d = SaveData.decode(null, config);
      expect(d.coins, config.startingCoins);
      expect(d.lives, config.maxLives);
      expect(d.highestLevel, 1);
    });

    for (final (name, raw) in [
      ('not JSON', '{oops'),
      ('a JSON list', '[1, 2]'),
      ('empty', ''),
      ('from a newer version', '{"version": 99, "coins": 5}'),
    ]) {
      test('a save that is $name falls back to defaults', () {
        final problems = <String>[];
        final d = SaveData.decode(raw, config, onProblem: problems.add);
        expect(d.toJson(), SaveData.fresh(config).toJson());
        if (raw.isNotEmpty) expect(problems, isNotEmpty);
      });
    }

    test('bad fields fall back one by one and keep the rest', () {
      final problems = <String>[];
      final d = SaveData.decode(
        jsonEncode({
          'version': 1,
          'coins': -50,
          'lives': 'five',
          'highestLevel': 6,
          'stars': {'1': 3, '2': 9, 'x': 1},
          'boosters': {'hammer': 4, 'laser': 3, 'arrow': -1},
          'seenTutorials': ['rocket', 'nope'],
          'settings': {'sound': false, 'music': 'loud'},
          'refillStartMs': 'yesterday',
        }),
        config,
        onProblem: problems.add,
      );
      expect(d.coins, config.startingCoins);
      expect(d.lives, config.maxLives);
      expect(d.highestLevel, 6);
      expect(d.stars, {1: 3});
      expect(d.boosters[BoosterType.hammer], 4);
      expect(d.boosters[BoosterType.arrow], config.booster(BoosterType.arrow).starting);
      expect(d.seenTutorials, {BoosterType.rocket});
      expect(d.settings.sound, isFalse);
      expect(d.settings.music, isTrue);
      expect(d.refillStartMs, isNull);
      expect(problems, hasLength(3));
    });

    test('an old version-0 save is migrated', () {
      final d = SaveData.decode('{"coins": 777, "level": 5, "stars": [3, 2, 1, 0]}', config);
      expect(d.coins, 777);
      expect(d.highestLevel, 5);
      expect(d.stars, {1: 3, 2: 2, 3: 1, 4: 0});
      expect(d.lives, config.maxLives);
      expect(d.boosters[BoosterType.hammer], config.booster(BoosterType.hammer).starting);
      expect(jsonDecode(d.encode())['version'], SaveData.currentVersion);
    });
  });

  group('economy config', () {
    test('reads the shipped file without problems', () {
      final c = EconomyConfig.fromJson(jsonDecode(_shippedConfig()));
      expect(c.problems, isEmpty);
      expect(c.maxLives, 5);
      expect(c.lifeRefill, const Duration(minutes: 30));
    });

    test('bad values fall back to defaults and are reported', () {
      final c = EconomyConfig.fromJson({
        'maxLives': 0,
        'winCoins': [1, 2],
        'boosters': {
          'hammer': {'price': -5},
          'laser': {},
        },
      });
      expect(c.maxLives, 5);
      expect(c.winCoins, const EconomyConfig().winCoins);
      expect(c.booster(BoosterType.hammer).price, 150);
      expect(c.problems, hasLength(4));
    });

    test('a broken file gives the defaults', () {
      expect(EconomyConfig.fromJson('nope').problems, isNotEmpty);
    });
  });
}

String _shippedConfig() => File('assets/config/economy.json').readAsStringSync();
