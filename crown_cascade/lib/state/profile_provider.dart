import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../data/save_store.dart';
import '../logic/level/level_definition.dart';
import '../logic/meta/clock.dart';
import '../logic/meta/economy_config.dart';
import '../logic/meta/profile.dart';
import '../logic/meta/save_data.dart';

/// What the app loads before it starts. Provided by `main` through an
/// override.
class Boot {
  const Boot({required this.levels, required this.config, required this.store, this.clock = const SystemClock()});

  final List<LevelDefinition> levels;
  final EconomyConfig config;
  final SaveStore store;
  final Clock clock;
}

final bootProvider = Provider<Boot>((ref) => throw StateError('bootProvider must be overridden in main'));

/// The player's profile. Every change goes through [act], which saves right
/// away, so progress survives the app being killed at any point.
class ProfileNotifier extends Notifier<Profile> {
  @override
  Profile build() {
    final boot = ref.watch(bootProvider);
    final profile = Profile(SaveData.decode(boot.store.read(), boot.config), boot.config, boot.clock);
    profile.settleAbandonedLevel();
    _write(boot, profile);
    return profile;
  }

  /// Applies [change], saves, and refreshes listeners. Returns what
  /// [change] returns.
  T act<T>(T Function(Profile p) change) {
    final result = change(state);
    save();
    ref.notifyListeners();
    return result;
  }

  void save() => _write(ref.read(bootProvider), state);

  /// Re-reads time-based values (lives) without changing anything.
  void refresh() => ref.notifyListeners();

  /// Debug: back to a brand-new player.
  void reset() {
    final boot = ref.read(bootProvider);
    state = Profile(SaveData.fresh(boot.config), boot.config, boot.clock);
    save();
  }

  static void _write(Boot boot, Profile profile) => boot.store.write(profile.data.encode());
}

final profileProvider = NotifierProvider<ProfileNotifier, Profile>(ProfileNotifier.new);
