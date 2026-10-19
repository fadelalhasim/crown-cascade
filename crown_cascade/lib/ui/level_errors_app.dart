import 'package:flutter/material.dart';

import 'strings.dart';

/// Shown instead of the game when a level file is broken, listing every
/// problem so the level author can fix them.
class LevelErrorsApp extends StatelessWidget {
  const LevelErrorsApp({super.key, required this.error});

  final Object error;

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      debugShowCheckedModeBanner: false,
      home: Scaffold(
        backgroundColor: const Color(0xFF26338F),
        body: SafeArea(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(Strings.levelErrors, style: TextStyle(color: Colors.white, fontSize: 20)),
                const SizedBox(height: 12),
                SelectableText(
                  '$error',
                  style: const TextStyle(color: Color(0xFFFFE27A), fontFamily: 'monospace'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
