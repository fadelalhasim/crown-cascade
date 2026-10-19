import '../models/pos.dart';
import '../models/tile.dart';
import 'goal.dart';

/// A tile a level asks to start with at a given cell.
class StartTile {
  const StartTile({this.color, this.special = SpecialType.none});

  /// Null means "any color that doesn't make a match".
  final int? color;
  final SpecialType special;
}

/// Raised when a level file is malformed or can't be won. [errors] lists
/// every problem found, each with enough context to fix it.
class LevelFormatException implements Exception {
  LevelFormatException(this.source, this.errors);

  final String source;
  final List<String> errors;

  @override
  String toString() => 'Invalid level $source:\n${errors.map((e) => '  - $e').join('\n')}';
}

/// One level, parsed and validated from JSON. See README "Level files" for
/// the schema. Grids are lists of strings, one character per cell, all the
/// same size as `board`.
class LevelDefinition {
  LevelDefinition._({
    required this.id,
    required this.name,
    required this.moves,
    required this.colors,
    required this.shape,
    required this.boxes,
    required this.grass,
    required this.ice,
    required this.items,
    required this.exits,
    required this.startTiles,
    required this.goals,
    required this.itemSpawns,
    required this.stars,
  });

  final int id;
  final String name;
  final int moves;
  final int colors;

  /// '.' playable, '#' hole.
  final List<String> shape;
  final Map<Pos, int> boxes;
  final Set<Pos> grass;
  final Set<Pos> ice;
  final Set<Pos> items;

  /// Explicit exit cells; when empty, the lowest cell of every column is one.
  final Set<Pos> exits;
  final Map<Pos, StartTile> startTiles;
  final List<GoalSpec> goals;

  /// Extra items that drop in from the top during play.
  final int itemSpawns;

  /// Score needed for 1, 2 and 3 stars.
  final List<int> stars;

  int get rows => shape.length;
  int get cols => shape.first.length;
  int get totalItems => items.length + itemSpawns;

  bool isPlayable(Pos p) => shape[p.r][p.c] != '#';

  static const _specialChars = {
    'H': SpecialType.rocketH,
    'V': SpecialType.rocketV,
    'B': SpecialType.bomb,
    'P': SpecialType.propeller,
    'R': SpecialType.rainbow,
  };

  /// Parses and validates a level. Throws [LevelFormatException] listing
  /// every problem; [source] names the file in the messages.
  factory LevelDefinition.fromJson(Object? json, {String source = 'level'}) {
    final errors = <String>[];
    if (json is! Map<String, dynamic>) throw LevelFormatException(source, ['the file must contain a JSON object']);

    T? field<T>(String key, {bool required = true}) {
      final v = json[key];
      if (v == null) {
        if (required) errors.add('missing "$key"');
        return null;
      }
      if (v is! T) {
        errors.add('"$key" must be ${_typeName<T>()}, got ${v.runtimeType}');
        return null;
      }
      return v;
    }

    final id = field<int>('id') ?? 0;
    final name = field<String>('name', required: false) ?? 'Level $id';
    final moves = field<int>('moves') ?? 0;
    final colors = field<int>('colors') ?? 0;
    final itemSpawns = field<int>('itemSpawns', required: false) ?? 0;
    if (id < 1) errors.add('"id" must be 1 or more');
    if (moves < 1 || moves > 99) errors.add('"moves" must be between 1 and 99, got $moves');
    if (colors < 3 || colors > 6) errors.add('"colors" must be between 3 and 6, got $colors');
    if (itemSpawns < 0) errors.add('"itemSpawns" can\'t be negative');

    // --- grids
    List<String>? grid(String key, {bool required = false}) {
      final raw = field<List<dynamic>>(key, required: required);
      if (raw == null) return null;
      if (raw.any((r) => r is! String)) {
        errors.add('"$key" must be a list of strings');
        return null;
      }
      return raw.cast<String>();
    }

    final shape = grid('board', required: true) ?? const [];
    if (shape.isEmpty) throw LevelFormatException(source, [...errors, '"board" must have at least one row']);
    final rows = shape.length;
    final cols = shape.first.length;
    if (rows < 3 || rows > 12 || cols < 3 || cols > 12) {
      errors.add('the board must be between 3x3 and 12x12, got ${rows}x$cols');
    }

    bool sameSize(String key, List<String> g) {
      if (g.length != rows || g.any((r) => r.length != cols)) {
        final widths = g.map((r) => r.length).toSet().join('/');
        errors.add('"$key" must be $rows rows of $cols characters (like "board"), got ${g.length} rows of $widths');
        return false;
      }
      return true;
    }

    if (!sameSize('board', shape)) throw LevelFormatException(source, errors);

    String at(Pos p) => 'row ${p.r + 1}, column ${p.c + 1}';
    bool playable(Pos p) => shape[p.r][p.c] != '#';

    /// Reads a layer grid: every non-'.' character is passed to [onCell].
    void readGrid(String key, void Function(Pos p, String ch) onCell) {
      final g = grid(key);
      if (g == null || !sameSize(key, g)) return;
      for (var r = 0; r < rows; r++) {
        for (var c = 0; c < cols; c++) {
          final ch = g[r][c];
          if (ch == '.') continue;
          final p = Pos(r, c);
          if (key != 'board' && !playable(p)) {
            errors.add('"$key" puts something on a hole at ${at(p)}');
            continue;
          }
          onCell(p, ch);
        }
      }
    }

    for (var r = 0; r < rows; r++) {
      for (var c = 0; c < cols; c++) {
        if (!'.#'.contains(shape[r][c])) {
          errors.add('"board" has unknown character "${shape[r][c]}" at ${at(Pos(r, c))}; use "." or "#"');
        }
      }
    }

    final boxes = <Pos, int>{};
    readGrid('boxes', (p, ch) {
      final layers = int.tryParse(ch);
      if (layers == null || layers < 1 || layers > 3) {
        errors.add('"boxes" at ${at(p)} must be a layer count from 1 to 3, got "$ch"');
      } else {
        boxes[p] = layers;
      }
    });
    Set<Pos> marks(String key, String mark) {
      final set = <Pos>{};
      readGrid(key, (p, ch) {
        if (ch == mark) {
          set.add(p);
        } else {
          errors.add('"$key" at ${at(p)} must be "$mark" or ".", got "$ch"');
        }
      });
      return set;
    }

    final grass = marks('grass', 'g');
    final ice = marks('ice', 'i');
    final items = marks('items', '*');
    final exits = marks('exits', 'E');
    final startTiles = <Pos, StartTile>{};
    readGrid('tiles', (p, ch) {
      final color = int.tryParse(ch);
      if (color != null) {
        if (color >= colors) {
          errors.add('"tiles" at ${at(p)} uses color $color but the level has $colors colors (0-${colors - 1})');
        }
        startTiles[p] = StartTile(color: color);
      } else if (_specialChars.containsKey(ch)) {
        startTiles[p] = StartTile(special: _specialChars[ch]!);
      } else {
        errors.add('"tiles" at ${at(p)} has unknown character "$ch"; use a color digit, H, V, B, P, R or "."');
      }
    });

    // --- cells that can't share
    for (final p in boxes.keys) {
      for (final (set, what) in [(grass, 'grass'), (ice, 'ice'), (items, 'an item'), (exits, 'an exit')]) {
        if (set.contains(p)) errors.add('${at(p)} has a box and $what; a box fills its whole cell');
      }
      if (startTiles.containsKey(p)) errors.add('${at(p)} has a box and a starting tile');
    }
    for (final p in items) {
      if (ice.contains(p)) errors.add('${at(p)} has ice on an item; only tiles can be iced');
      if (exits.contains(p)) errors.add('${at(p)} starts an item on an exit');
      if (startTiles.containsKey(p)) errors.add('${at(p)} has an item and a starting tile');
    }

    // --- goals
    final goals = <GoalSpec>[];
    final rawGoals = field<List<dynamic>>('goals') ?? const [];
    if (rawGoals.isEmpty) errors.add('"goals" needs at least one goal');
    final seen = <String>{};
    for (var i = 0; i < rawGoals.length; i++) {
      final g = rawGoals[i];
      final where = 'goal ${i + 1}';
      if (g is! Map<String, dynamic>) {
        errors.add('$where must be an object like {"type": "boxes"}');
        continue;
      }
      final type = GoalType.parse('${g['type']}');
      if (type == null) {
        errors.add('$where has unknown type "${g['type']}"; use color, boxes, grass or items');
        continue;
      }
      final count = g['count'];
      if (count != null && (count is! int || count < 1)) {
        errors.add('$where "count" must be a whole number of 1 or more');
        continue;
      }
      final key = type == GoalType.color ? 'color ${g['color']}' : type.name;
      if (!seen.add(key)) errors.add('$where repeats the "$key" goal');
      switch (type) {
        case GoalType.color:
          final color = g['color'];
          if (color is! int || color < 0 || color >= colors) {
            errors.add('$where needs a "color" from 0 to ${colors - 1} (the level has $colors colors), got $color');
          } else if (count == null) {
            errors.add('$where (color) needs a "count"');
          } else {
            goals.add(GoalSpec(type, count as int, color: color));
          }
        case GoalType.boxes:
        case GoalType.grass:
        case GoalType.items:
          final available = switch (type) {
            GoalType.boxes => boxes.length,
            GoalType.grass => grass.length,
            _ => items.length + itemSpawns,
          };
          final what = switch (type) {
            GoalType.boxes => 'boxes',
            GoalType.grass => 'grass cells',
            _ => 'items (on the board plus "itemSpawns")',
          };
          if (available == 0) {
            errors.add('$where asks for ${type.name} but the level has no $what');
          } else if (count is int && count > available) {
            errors.add('$where asks for $count ${type.name} but the level only has $available $what');
          } else {
            goals.add(GoalSpec(type, (count as int?) ?? available));
          }
      }
    }
    if ((items.isNotEmpty || itemSpawns > 0) && !goals.any((g) => g.type == GoalType.items)) {
      errors.add('the level has items but no "items" goal');
    }
    if (exits.isNotEmpty && items.isEmpty && itemSpawns == 0) errors.add('"exits" are set but the level has no items');
    if ((items.isNotEmpty || itemSpawns > 0) && exits.isEmpty) {
      // Default exits are the lowest cell of each column; a box there would
      // hold every item in that column forever.
      for (var c = 0; c < cols; c++) {
        for (var r = rows - 1; r >= 0; r--) {
          final p = Pos(r, c);
          if (!playable(p)) continue;
          if (boxes.containsKey(p)) {
            errors.add(
              'the bottom cell of column ${c + 1} has a box, so items there can never exit; move the box or add "exits"',
            );
          }
          break;
        }
      }
    }

    // --- stars
    final rawStars = field<List<dynamic>>('stars') ?? const [];
    final stars = rawStars.whereType<int>().toList();
    if (stars.length != 3 || rawStars.length != 3) {
      errors.add('"stars" must be three whole-number scores, like [1000, 2500, 4000]');
    } else if (!(stars[0] > 0 && stars[0] < stars[1] && stars[1] < stars[2])) {
      errors.add('"stars" must be positive and increasing, got $stars');
    }

    if (errors.isNotEmpty) throw LevelFormatException(source, errors);
    return LevelDefinition._(
      id: id,
      name: name,
      moves: moves,
      colors: colors,
      shape: shape,
      boxes: boxes,
      grass: grass,
      ice: ice,
      items: items,
      exits: exits,
      startTiles: startTiles,
      goals: goals,
      itemSpawns: itemSpawns,
      stars: stars,
    );
  }

  /// A goal-less free-play board, used by the debug menu.
  factory LevelDefinition.sandbox({int rows = 9, int cols = 9, int colors = 5, int moves = 99}) => LevelDefinition._(
    id: 0,
    name: 'Sandbox',
    moves: moves,
    colors: colors,
    shape: List.filled(rows, '.' * cols),
    boxes: const {},
    grass: const {},
    ice: const {},
    items: const {},
    exits: const {},
    startTiles: const {},
    goals: const [],
    itemSpawns: 0,
    stars: const [1, 2, 3],
  );

  static String _typeName<T>() {
    if (T == int) return 'a whole number';
    if (T == String) return 'text';
    return 'a list';
  }
}
