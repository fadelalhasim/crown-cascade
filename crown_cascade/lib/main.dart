import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'app.dart';
import 'data/config_loader.dart';
import 'data/level_repository.dart';
import 'data/save_store.dart';
import 'state/profile_provider.dart';
import 'ui/level_errors_app.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await SystemChrome.setPreferredOrientations([DeviceOrientation.portraitUp]);
  final config = await loadEconomyConfig();
  final store = await PrefsSaveStore.open();
  try {
    final levels = await LevelRepository().loadAll();
    runApp(
      ProviderScope(
        overrides: [bootProvider.overrideWithValue(Boot(levels: levels, config: config, store: store))],
        child: const CrownCascadeApp(),
      ),
    );
  } catch (e) {
    // A broken level file: show every problem instead of a half-working game.
    runApp(LevelErrorsApp(error: e));
  }
}
