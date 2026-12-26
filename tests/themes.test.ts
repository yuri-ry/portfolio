import { describe, expect, it } from 'vitest';
import {
  PROJECT_THEME_PRESETS,
  getThemePreset,
  hexToSoftRgba,
  isDarkTheme,
} from '@/content/themes';

describe('Project Theme Presets (REQ-008 / NFR-003)', () => {
  it('defines all 7 distinct theme presets with required palette tokens', () => {
    const keys = Object.keys(PROJECT_THEME_PRESETS);
    expect(keys).toEqual([
      'citrus-editorial',
      'obsidian-terminal',
      'blueprint-lab',
      'warm-paper',
      'magazine-ivory',
      'studio-slate',
      'lab-mint',
    ]);

    for (const preset of Object.values(PROJECT_THEME_PRESETS)) {
      expect(preset.bg).toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(preset.fg).toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(preset.surface).toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(preset.defaultAccent).toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(typeof preset.isDark).toBe('boolean');
    }
  });

  it('marks dark and light micro-site presets accurately', () => {
    expect(isDarkTheme('obsidian-terminal')).toBe(true);
    expect(isDarkTheme('studio-slate')).toBe(true);
    expect(isDarkTheme('citrus-editorial')).toBe(false);
    expect(isDarkTheme('blueprint-lab')).toBe(false);
    expect(isDarkTheme('warm-paper')).toBe(false);
    expect(isDarkTheme('magazine-ivory')).toBe(false);
    expect(isDarkTheme('lab-mint')).toBe(false);
  });

  it('falls back safely to citrus-editorial on unknown or null theme ids', () => {
    expect(getThemePreset('unknown-theme').id).toBe('citrus-editorial');
    expect(getThemePreset(null).id).toBe('citrus-editorial');
    expect(getThemePreset(undefined).id).toBe('citrus-editorial');
  });

  it('converts valid hex colors to soft rgba and safely handles invalid hex', () => {
    expect(hexToSoftRgba('#1D4ED8', 0.2)).toBe('rgba(29, 78, 216, 0.2)');
    expect(hexToSoftRgba('invalid', 0.15)).toBe('rgba(91, 122, 17, 0.15)');
  });
});
