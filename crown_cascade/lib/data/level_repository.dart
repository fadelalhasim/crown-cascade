import 'dart:convert';

import 'package:flutter/services.dart';

import '../logic/level/level_definition.dart';

/// Loads every level file in `assets/levels/`. Files are picked up from the
/// asset manifest, so adding a level needs only a new JSON file; levels are
/// ordered by their "id".
class LevelRepository {
  LevelRepository({AssetBundle? bundle}) : _bundle = bundle ?? rootBundle;

  final AssetBundle _bundle;

  static const folder = 'assets/levels/';

  /// Throws a [LevelFormatException] (or several, joined) if any file is
  /// invalid, so authors see every problem at once.
  Future<List<LevelDefinition>> loadAll() async {
    final manifest = await AssetManifest.loadFromAssetBundle(_bundle);
    final paths = manifest.listAssets().where((p) => p.startsWith(folder) && p.endsWith('.json')).toList()..sort();
    final levels = <LevelDefinition>[];
    final problems = <LevelFormatException>[];
    for (final path in paths) {
      final name = path.substring(folder.length);
      try {
        levels.add(LevelDefinition.fromJson(jsonDecode(await _bundle.loadString(path)), source: name));
      } on LevelFormatException catch (e) {
        problems.add(e);
      } on FormatException catch (e) {
        problems.add(LevelFormatException(name, ['not valid JSON: ${e.message}']));
      }
    }
    final ids = <int>{};
    for (final l in levels) {
      if (!ids.add(l.id)) problems.add(LevelFormatException('level ${l.id}', ['two files use "id": ${l.id}']));
    }
    if (problems.isNotEmpty) throw LevelLoadException(problems);
    return levels..sort((a, b) => a.id.compareTo(b.id));
  }
}

class LevelLoadException implements Exception {
  LevelLoadException(this.problems);

  final List<LevelFormatException> problems;

  @override
  String toString() => problems.join('\n\n');
}
