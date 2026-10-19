import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'audio/sound_service.dart';
import 'state/profile_provider.dart';
import 'ui/map_screen.dart';
import 'ui/strings.dart';

class CrownCascadeApp extends ConsumerStatefulWidget {
  const CrownCascadeApp({super.key});

  @override
  ConsumerState<CrownCascadeApp> createState() => _CrownCascadeAppState();
}

class _CrownCascadeAppState extends ConsumerState<CrownCascadeApp> {
  /// Saves when the app leaves the foreground, and re-reads lives when it
  /// comes back (they may have refilled meanwhile).
  late final AppLifecycleListener _lifecycle = AppLifecycleListener(
    onHide: _toBackground,
    onPause: _toBackground,
    onDetach: () => ref.read(profileProvider.notifier).save(),
    onResume: () {
      SoundService.instance.setBackground(false);
      ref.read(profileProvider.notifier).refresh();
    },
  );

  void _toBackground() {
    ref.read(profileProvider.notifier).save();
    SoundService.instance.setBackground(true);
  }

  void _applySoundSettings() {
    final s = ref.read(profileProvider).settings;
    SoundService.instance.applySettings(sound: s.sound, music: s.music);
  }

  @override
  void initState() {
    super.initState();
    _lifecycle; // start listening
    SoundService.instance.load().then((_) {
      if (mounted) _applySoundSettings();
    });
  }

  @override
  void dispose() {
    _lifecycle.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    // Settings switches take effect right away.
    ref.listen(profileProvider, (_, _) => _applySoundSettings());
    return MaterialApp(
      title: Strings.appTitle,
      debugShowCheckedModeBanner: false,
      theme: ThemeData(colorSchemeSeed: const Color(0xFF6A45E0), useMaterial3: true),
      builder: (context, child) => Listener(
        // Browsers only allow audio after a tap; start the music on the first one.
        onPointerDown: (_) => SoundService.instance.onUserGesture(),
        child: Directionality(textDirection: TextDirection.rtl, child: child!),
      ),
      home: const MapScreen(),
    );
  }
}
