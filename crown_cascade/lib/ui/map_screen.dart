import 'dart:async';
import 'dart:math';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../logic/level/level_definition.dart';
import '../state/profile_provider.dart';
import 'debug_sheet.dart';
import 'game_screen.dart';
import 'pre_level_dialog.dart';
import 'settings_sheet.dart';
import 'shop_screen.dart';
import 'strings.dart';
import 'widgets.dart';

/// The level map: a winding path of levels (level 1 at the bottom) showing
/// which are open and the stars earned, with lives and coins on top.
class MapScreen extends ConsumerStatefulWidget {
  const MapScreen({super.key});

  @override
  ConsumerState<MapScreen> createState() => _MapScreenState();
}

class _MapScreenState extends ConsumerState<MapScreen> {
  final _currentKey = GlobalKey();

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _scrollToCurrent(animate: false);
      _showTutorials();
    });
  }

  void _scrollToCurrent({bool animate = true}) {
    final ctx = _currentKey.currentContext;
    if (ctx == null) return;
    Scrollable.ensureVisible(
      ctx,
      alignment: 0.5,
      duration: animate ? const Duration(milliseconds: 500) : Duration.zero,
    );
  }

  /// Explains each newly unlocked booster once.
  Future<void> _showTutorials() async {
    final notifier = ref.read(profileProvider.notifier);
    for (final booster in ref.read(profileProvider).pendingTutorials) {
      if (!mounted) return;
      await showBoosterTutorial(context, booster);
      notifier.act((p) => p.markTutorialSeen(booster));
    }
  }

  Future<void> _openLevel(LevelDefinition level) async {
    final profile = ref.read(profileProvider);
    if (!profile.isUnlocked(level.id)) {
      showSnack(context, Strings.locked);
      return;
    }
    if (profile.lives <= 0) {
      await showNoLivesDialog(context, ref);
      if (ref.read(profileProvider).lives <= 0) return;
    }
    if (!mounted) return;
    final boosters = await showPreLevelDialog(context, level);
    if (boosters == null || !mounted) return;
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => GameScreen.level(level: level, preBoosters: boosters),
      ),
    );
    if (!mounted) return;
    _scrollToCurrent();
    await _showTutorials();
  }

  @override
  Widget build(BuildContext context) {
    final levels = ref.watch(bootProvider).levels;
    final profile = ref.watch(profileProvider);
    final current = profile.data.highestLevel;
    return Scaffold(
      body: DecoratedBox(
        decoration: skyGradient,
        child: SafeArea(
          child: Column(
            children: [
              const _TopBar(),
              Expanded(
                child: SingleChildScrollView(
                  reverse: true,
                  padding: const EdgeInsets.symmetric(vertical: 40),
                  child: Column(
                    children: [
                      for (final level in levels.reversed)
                        _LevelNode(
                          key: level.id == current ? _currentKey : null,
                          level: level,
                          offset: sin(level.id * 0.9) * 0.55,
                          unlocked: profile.isUnlocked(level.id),
                          current: level.id == current,
                          stars: profile.starsFor(level.id),
                          onTap: () => _openLevel(level),
                        ),
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Lives with a live countdown, coins, and the shop/settings/debug buttons.
class _TopBar extends ConsumerStatefulWidget {
  const _TopBar();

  @override
  ConsumerState<_TopBar> createState() => _TopBarState();
}

class _TopBarState extends ConsumerState<_TopBar> {
  // Only redraws the countdown; the lives themselves come from saved
  // timestamps, never from this timer.
  late final Timer _tick = Timer.periodic(const Duration(seconds: 1), (_) => setState(() {}));

  @override
  void initState() {
    super.initState();
    _tick;
  }

  @override
  void dispose() {
    _tick.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final profile = ref.watch(profileProvider);
    final lives = profile.lives;
    final next = profile.nextLifeIn;
    return Padding(
      padding: const EdgeInsets.fromLTRB(10, 10, 10, 4),
      child: Row(
        children: [
          _Pill(
            icon: const Icon(Icons.favorite, color: Color(0xFFFF5A6E)),
            text: '$lives',
            sub: next == null ? Strings.livesFull : formatCountdown(next),
            onTap: lives < profile.config.maxLives ? () => showNoLivesDialog(context, ref) : null,
          ),
          const SizedBox(width: 8),
          _Pill(
            icon: const Text('🪙', style: TextStyle(fontSize: 20)),
            text: '${profile.coins}',
            onTap: () => Navigator.push(context, MaterialPageRoute<void>(builder: (_) => const ShopScreen())),
          ),
          const Spacer(),
          IconButton.filled(
            onPressed: () => Navigator.push(context, MaterialPageRoute<void>(builder: (_) => const ShopScreen())),
            icon: const Icon(Icons.storefront),
            tooltip: Strings.shop,
            style: IconButton.styleFrom(backgroundColor: purple),
          ),
          IconButton.filled(
            onPressed: () => showSettingsSheet(context),
            icon: const Icon(Icons.settings),
            tooltip: Strings.settings,
            style: IconButton.styleFrom(backgroundColor: purple),
          ),
          IconButton.filled(
            onPressed: () => showDebugSheet(context),
            icon: const Icon(Icons.bug_report),
            tooltip: Strings.debug,
            style: IconButton.styleFrom(backgroundColor: const Color(0xFF8A7A30)),
          ),
        ],
      ),
    );
  }
}

class _Pill extends StatelessWidget {
  const _Pill({required this.icon, required this.text, this.sub, this.onTap});

  final Widget icon;
  final String text;
  final String? sub;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(20),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
        decoration: BoxDecoration(
          color: Colors.black26,
          borderRadius: BorderRadius.circular(20),
          border: Border.all(color: Colors.white30, width: 2),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            icon,
            const SizedBox(width: 6),
            Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  text,
                  style: const TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.w800),
                ),
                if (sub != null) Text(sub!, style: const TextStyle(color: Colors.white70, fontSize: 11)),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _LevelNode extends StatelessWidget {
  const _LevelNode({
    super.key,
    required this.level,
    required this.offset,
    required this.unlocked,
    required this.current,
    required this.stars,
    required this.onTap,
  });

  final LevelDefinition level;

  /// Horizontal position along the path, -1 (one side) to 1 (the other).
  final double offset;
  final bool unlocked;
  final bool current;
  final int stars;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final size = current ? 76.0 : 62.0;
    final color = !unlocked ? Colors.blueGrey.shade400 : (current ? const Color(0xFF52D35A) : gold);
    return SizedBox(
      height: 104,
      child: Align(
        alignment: Alignment(offset, 0),
        child: GestureDetector(
          onTap: onTap,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Container(
                width: size,
                height: size,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: color,
                  shape: BoxShape.circle,
                  border: Border.all(color: Colors.white, width: current ? 5 : 3),
                  boxShadow: [
                    BoxShadow(color: Colors.black.withValues(alpha: 0.3), blurRadius: 8, offset: const Offset(0, 4)),
                    if (current) const BoxShadow(color: Color(0xAAFFFFFF), blurRadius: 18, spreadRadius: 2),
                  ],
                ),
                child: unlocked
                    ? Text(
                        '${level.id}',
                        style: TextStyle(
                          fontSize: current ? 28 : 22,
                          fontWeight: FontWeight.w900,
                          color: const Color(0xFF3A2A00),
                        ),
                      )
                    : const Icon(Icons.lock, color: Colors.white),
              ),
              const SizedBox(height: 2),
              Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  for (var i = 1; i <= 3; i++)
                    Icon(Icons.star_rounded, size: 18, color: i <= stars ? gold : Colors.white24),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}
