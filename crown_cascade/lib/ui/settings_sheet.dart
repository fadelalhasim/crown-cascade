import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../state/profile_provider.dart';
import 'strings.dart';
import 'widgets.dart';

/// Sound, music and vibration switches (saved with the profile). [extra]
/// adds rows below them, e.g. "quit level" from the pause menu.
Future<void> showSettingsSheet(
  BuildContext context, {
  String title = Strings.settings,
  List<Widget> extra = const [],
}) => showModalBottomSheet<void>(
  context: context,
  backgroundColor: panelColor,
  showDragHandle: true,
  builder: (_) => _SettingsSheet(title: title, extra: extra),
);

class _SettingsSheet extends ConsumerWidget {
  const _SettingsSheet({required this.title, required this.extra});

  final String title;
  final List<Widget> extra;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final settings = ref.watch(profileProvider).settings;
    final notifier = ref.read(profileProvider.notifier);
    Widget toggle(String label, IconData icon, bool value, void Function(bool) set) => SwitchListTile(
      value: value,
      onChanged: (v) => notifier.act((_) => set(v)),
      title: Text(label, style: const TextStyle(color: Colors.white)),
      secondary: Icon(icon, color: gold),
      activeTrackColor: green,
    );
    return SafeArea(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            title,
            style: const TextStyle(color: gold, fontSize: 20, fontWeight: FontWeight.w800),
          ),
          toggle(Strings.sound, Icons.volume_up, settings.sound, (v) => settings.sound = v),
          toggle(Strings.music, Icons.music_note, settings.music, (v) => settings.music = v),
          toggle(Strings.vibration, Icons.vibration, settings.vibration, (v) => settings.vibration = v),
          ...extra,
          const SizedBox(height: 8),
        ],
      ),
    );
  }
}
