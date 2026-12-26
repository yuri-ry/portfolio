'use client';

import React, { useEffect } from 'react';
import type { ProjectThemeId } from '@/content/schema';
import { getThemePreset, hexToSoftRgba } from '@/content/themes';
import { DetailConstellationBackdrop } from './DetailConstellationBackdrop';
import { useShell } from '@/components/shell/ShellProvider';

interface ProjectThemeScopeProps {
  theme: ProjectThemeId;
  accentColor: string;
  children: React.ReactNode;
}

export function ProjectThemeScope({
  theme,
  accentColor,
  children,
}: ProjectThemeScopeProps) {
  const { setNavTone } = useShell();
  const preset = getThemePreset(theme);

  useEffect(() => {
    setNavTone(preset.isDark ? 'dark' : 'light');
  }, [preset.isDark, setNavTone]);

  const customVars = {
    '--proj-accent': accentColor || preset.defaultAccent,
    '--proj-accent-soft': hexToSoftRgba(
      accentColor || preset.defaultAccent,
      preset.isDark ? 0.16 : 0.11,
    ),
  } as React.CSSProperties;

  return (
    <div
      data-testid="project-theme-scope"
      data-project-theme={preset.id}
      data-surface-tone={preset.isDark ? 'dark' : 'light'}
      style={{
        ...customVars,
        backgroundColor: 'var(--proj-bg)',
        color: 'var(--proj-fg)',
      }}
      className="relative min-h-screen w-full"
    >
      <DetailConstellationBackdrop theme={theme} />
      {children}
    </div>
  );
}
