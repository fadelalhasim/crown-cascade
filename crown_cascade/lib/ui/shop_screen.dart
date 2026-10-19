import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../logic/meta/booster_type.dart';
import '../state/profile_provider.dart';
import 'strings.dart';
import 'widgets.dart';

/// Placeholder shop: coins are free, everything else costs coins. No real
/// payments.
class ShopScreen extends ConsumerWidget {
  const ShopScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final profile = ref.watch(profileProvider);
    final notifier = ref.read(profileProvider.notifier);
    void buy(bool Function() action) => showSnack(context, action() ? Strings.bought : Strings.notEnoughCoins);

    return Scaffold(
      appBar: AppBar(
        title: Text('${Strings.shop} · 🪙 ${profile.coins}'),
        backgroundColor: panelColor,
        foregroundColor: Colors.white,
      ),
      body: DecoratedBox(
        decoration: skyGradient,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            const Text(Strings.shopNote, style: TextStyle(color: Colors.white70)),
            const SizedBox(height: 10),
            _ShopItem(
              leading: const Text('🪙', style: TextStyle(fontSize: 32)),
              title: Strings.freeCoins,
              button: '+500',
              onBuy: () => notifier.act((p) => p.addCoins(500)),
            ),
            _ShopItem(
              leading: const Icon(Icons.favorite, color: Color(0xFFFF5A6E), size: 36),
              title: '${Strings.lives}: ${profile.lives}/${profile.config.maxLives}',
              button: Strings.refillLives(profile.config.refillLivesPrice),
              onBuy: profile.livesFull ? null : () => buy(() => notifier.act((p) => p.refillLives())),
            ),
            for (final b in BoosterType.values)
              _ShopItem(
                leading: profile.isBoosterUnlocked(b)
                    ? BoosterIcon(b, size: 40)
                    : const Icon(Icons.lock, color: Colors.white54, size: 36),
                title: '${Strings.boosterName(b)} (${profile.boosterCount(b)})',
                subtitle: profile.isBoosterUnlocked(b)
                    ? Strings.boosterHelp(b)
                    : Strings.unlocksAt(profile.config.booster(b).unlockLevel),
                button: Strings.buyPack(profile.config.booster(b).pack, profile.config.booster(b).price),
                onBuy: profile.isBoosterUnlocked(b) ? () => buy(() => notifier.act((p) => p.buyBooster(b))) : null,
              ),
          ],
        ),
      ),
    );
  }
}

class _ShopItem extends StatelessWidget {
  const _ShopItem({required this.leading, required this.title, required this.button, this.subtitle, this.onBuy});

  final Widget leading;
  final String title;
  final String? subtitle;
  final String button;
  final VoidCallback? onBuy;

  @override
  Widget build(BuildContext context) {
    return Card(
      color: panelColor,
      margin: const EdgeInsets.symmetric(vertical: 6),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Row(
          children: [
            SizedBox(width: 48, child: Center(child: leading)),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    title,
                    style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700),
                  ),
                  if (subtitle != null) Text(subtitle!, style: const TextStyle(color: Colors.white60, fontSize: 12)),
                ],
              ),
            ),
            const SizedBox(width: 8),
            FilledButton(
              onPressed: onBuy,
              style: FilledButton.styleFrom(backgroundColor: green),
              child: Text(button),
            ),
          ],
        ),
      ),
    );
  }
}
