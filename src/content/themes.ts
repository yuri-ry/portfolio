import type { ArtworkPattern, ProjectThemeId } from './schema';

export interface ProjectThemePreset {
  id: ProjectThemeId;
  label: string;
  isDark: boolean;
  bg: string;
  surface: string;
  surfaceStrong: string;
  fg: string;
  muted: string;
  border: string;
  defaultAccent: string;
  defaultPattern: ArtworkPattern;
}

export const PROJECT_THEME_PRESETS: Record<ProjectThemeId, ProjectThemePreset> = {
  'citrus-editorial': {
    id: 'citrus-editorial',
    label: '柚光画布',
    isDark: false,
    bg: '#F6F5EE',
    surface: '#ECEAE0',
    surfaceStrong: '#FFFFFF',
    fg: '#141C17',
    muted: '#46534A',
    border: 'rgba(20, 28, 23, 0.12)',
    defaultAccent: '#5B7A11',
    defaultPattern: 'orbital-nodes',
  },
  'obsidian-terminal': {
    id: 'obsidian-terminal',
    label: '暗房监视器',
    isDark: true,
    bg: '#0B0D10',
    surface: '#14181F',
    surfaceStrong: '#1A2029',
    fg: '#F3F5F8',
    muted: '#9CA6B4',
    border: 'rgba(243, 245, 248, 0.14)',
    defaultAccent: '#F59E0B',
    defaultPattern: 'flow-ribbons',
  },
  'blueprint-lab': {
    id: 'blueprint-lab',
    label: '蓝图档案',
    isDark: false,
    bg: '#EDF3F8',
    surface: '#E1EBF4',
    surfaceStrong: '#FFFFFF',
    fg: '#0F1F33',
    muted: '#425870',
    border: 'rgba(15, 31, 51, 0.14)',
    defaultAccent: '#1D4ED8',
    defaultPattern: 'signal-grid',
  },
  'warm-paper': {
    id: 'warm-paper',
    label: '暖纸手记',
    isDark: false,
    bg: '#F5EFE6',
    surface: '#EAE0D2',
    surfaceStrong: '#FCF9F4',
    fg: '#241C16',
    muted: '#5A4D42',
    border: 'rgba(36, 28, 22, 0.13)',
    defaultAccent: '#B45309',
    defaultPattern: 'modular-blocks',
  },
  'magazine-ivory': {
    id: 'magazine-ivory',
    label: '国际专刊',
    isDark: false,
    bg: '#F8F7F4',
    surface: '#EFECE6',
    surfaceStrong: '#FFFFFF',
    fg: '#121519',
    muted: '#4E5661',
    border: 'rgba(18, 21, 25, 0.14)',
    defaultAccent: '#0F766E',
    defaultPattern: 'signal-grid',
  },
  'studio-slate': {
    id: 'studio-slate',
    label: '桌面工坊',
    isDark: true,
    bg: '#101216',
    surface: '#181B21',
    surfaceStrong: '#20242C',
    fg: '#F5F7FA',
    muted: '#9AA2B0',
    border: 'rgba(255, 255, 255, 0.12)',
    defaultAccent: '#F97316',
    defaultPattern: 'orbital-nodes',
  },
  'lab-mint': {
    id: 'lab-mint',
    label: '工科实验台',
    isDark: false,
    bg: '#F0F7F5',
    surface: '#E2EFEA',
    surfaceStrong: '#FFFFFF',
    fg: '#0E2421',
    muted: '#3F625B',
    border: 'rgba(14, 36, 33, 0.13)',
    defaultAccent: '#059669',
    defaultPattern: 'flow-ribbons',
  },
};

export function getThemePreset(themeId?: string | null): ProjectThemePreset {
  if (themeId && themeId in PROJECT_THEME_PRESETS) {
    return PROJECT_THEME_PRESETS[themeId as ProjectThemeId];
  }
  return PROJECT_THEME_PRESETS['citrus-editorial'];
}

export function isDarkTheme(themeId?: string | null): boolean {
  return getThemePreset(themeId).isDark;
}

export function hexToSoftRgba(hex: string, alpha = 0.13): string {
  const clean = hex.replace('#', '');
  if (!/^[0-9A-Fa-f]{6}$/.test(clean)) {
    return `rgba(91, 122, 17, ${alpha})`;
  }
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
