import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

import '../logic/meta/economy_config.dart';

/// Reads `assets/config/economy.json`, falling back to the built-in defaults
/// if the file is missing or broken (problems are logged in debug builds).
Future<EconomyConfig> loadEconomyConfig({AssetBundle? bundle}) async {
  EconomyConfig config;
  try {
    config = EconomyConfig.fromJson(jsonDecode(await (bundle ?? rootBundle).loadString('assets/config/economy.json')));
  } catch (e) {
    config = EconomyConfig(problems: ['could not read economy.json ($e); using defaults']);
  }
  for (final p in config.problems) {
    debugPrint('economy.json: $p');
  }
  return config;
}
