// Balancing tool: plays every level many times with the greedy bot and
// prints a Markdown table of win rates.
//
//   dart run tool/balance.dart                 # all levels, 200 runs each
//   dart run tool/balance.dart --runs 50       # fewer runs
//   dart run tool/balance.dart --level 7       # one level
//   dart run tool/balance.dart --dir path/to/levels
import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:crown_cascade/logic/bot/greedy_player.dart';
import 'package:crown_cascade/logic/level/level_definition.dart';
import 'package:crown_cascade/logic/level/level_session.dart';

void main(List<String> args) {
  String? option(String name) {
    final i = args.indexOf('--$name');
    return i >= 0 && i + 1 < args.length ? args[i + 1] : null;
  }

  final runs = int.parse(option('runs') ?? '200');
  final only = option('level') == null ? null : int.parse(option('level')!);
  final dir = Directory(option('dir') ?? 'assets/levels');

  final files = dir.listSync().whereType<File>().where((f) => f.path.endsWith('.json')).toList()
    ..sort((a, b) => a.path.compareTo(b.path));
  if (files.isEmpty) {
    stderr.writeln('No level files in ${dir.path}');
    exit(1);
  }

  stdout.writeln('Greedy bot, $runs runs per level\n');
  stdout.writeln(
    '| Level | Name | Moves | Win rate | Avg moves left (wins) | Avg stars (wins) | Win score p50 / p80 | Stars set |',
  );
  stdout.writeln('|---:|---|---:|---:|---:|---:|---:|---|');
  var failed = false;
  for (final file in files) {
    final name = file.uri.pathSegments.last;
    final LevelDefinition level;
    try {
      level = LevelDefinition.fromJson(jsonDecode(file.readAsStringSync()), source: name);
    } on LevelFormatException catch (e) {
      stderr.writeln(e);
      failed = true;
      continue;
    }
    if (only != null && level.id != only) continue;

    var wins = 0;
    var movesLeft = 0;
    var stars = 0;
    final winScores = <int>[];
    for (var i = 0; i < runs; i++) {
      final session = LevelSession(level, seed: i * 7919 + level.id * 31);
      final run = playOut(session, GreedyPlayer(Random(i)));
      if (run.won) {
        winScores.add(run.score);
        wins++;
        movesLeft += run.movesLeft;
        stars += run.stars;
      }
    }
    String avg(int total, int n) => n == 0 ? '-' : (total / n).toStringAsFixed(1);
    winScores.sort();
    String pct(double q) => winScores.isEmpty ? '-' : '${winScores[((winScores.length - 1) * q).round()]}';
    stdout.writeln(
      '| ${level.id} | ${level.name} | ${level.moves} | ${(100 * wins / runs).toStringAsFixed(0)}% '
      '| ${avg(movesLeft, wins)} | ${avg(stars, wins)} | ${pct(0.5)} / ${pct(0.8)} | ${level.stars.join(' / ')} |',
    );
  }
  if (failed) exit(1);
}
