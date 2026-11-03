import { describe, expect, it } from 'vitest';
import { ICONS, splitIcons } from '../src/uiIcons';

describe('interface icons', () => {
  it('every emoji points at a real file', () => {
    const files = import.meta.glob(['../src/assets/ui/*.png', '../src/assets/art/special_*.png'], { eager: true, import: 'default', query: '?url' }) as Record<string, string>;
    const names = Object.keys(files).map((p) => p.split('/').pop()!.replace('.png', ''));
    for (const icon of Object.values(ICONS)) expect(names, icon).toContain(icon);
  });

  it('splits text around the icons and keeps the rest', () => {
    expect(splitIcons('🪙 30')).toEqual([{ icon: 'currency_coin' }, ' 30']);
    expect(splitIcons('معك 🪙 5، ينقصك 🪙 2')).toEqual(['معك ', { icon: 'currency_coin' }, ' 5، ينقصك ', { icon: 'currency_coin' }, ' 2']);
    expect(splitIcons('🔥🔥')).toEqual([{ icon: 'nav_streak' }, { icon: 'nav_streak' }]);
  });

  it('matches with or without the variation selector', () => {
    expect(splitIcons('⚙️')).toEqual([{ icon: 'nav_settings' }]);
    expect(splitIcons('⚙')).toEqual([{ icon: 'nav_settings' }]);
    expect(splitIcons('↔️ اختر')).toEqual([{ icon: 'booster_row' }, ' اختر']);
  });

  it('the heart with an infinity sign is one icon', () => {
    expect(splitIcons('❤️∞ 30 د')).toEqual([{ icon: 'currency_heart_infinite' }, ' 30 د']);
    expect(splitIcons('❤️')).toEqual([{ icon: 'currency_heart' }]);
  });

  it('leaves text with no known emoji alone', () => {
    expect(splitIcons('المستوى 5')).toBeNull();
    expect(splitIcons('🕯️')).toBeNull();
    expect(splitIcons('')).toBeNull();
  });
});
