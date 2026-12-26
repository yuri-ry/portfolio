import React from 'react';
import type { ArtworkPattern, ProjectThemeId } from '@/content/schema';
import { getThemePreset, hexToSoftRgba } from '@/content/themes';
import { withBasePath } from '@/lib/basePath';

interface ProjectArtworkProps {
  title: string;
  theme: ProjectThemeId;
  accentColor: string;
  pattern?: ArtworkPattern;
  cover?: string;
  compact?: boolean;
}

export function ProjectArtwork({
  title,
  theme,
  accentColor,
  pattern,
  cover,
  compact = false,
}: ProjectArtworkProps) {
  const preset = getThemePreset(theme);
  const resolvedPattern = pattern ?? preset.defaultPattern;

  if (cover) {
    return (
      <div
        className={`relative w-full overflow-hidden rounded-2xl border border-black/10 ${
          compact ? 'h-32 sm:h-36' : 'h-40 sm:h-48'
        }`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={withBasePath(cover)}
          alt={`${title} 封面`}
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
        />
      </div>
    );
  }

  const softAccent = hexToSoftRgba(accentColor, preset.isDark ? 0.24 : 0.16);
  const hairline = preset.isDark ? 'rgba(237, 242, 239, 0.16)' : 'rgba(20, 28, 23, 0.12)';

  return (
    <div
      aria-hidden="true"
      className={`relative w-full overflow-hidden rounded-2xl border transition-transform duration-500 group-hover:scale-[1.015] ${
        compact ? 'h-28 sm:h-32' : 'h-36 sm:h-44'
      }`}
      style={{
        backgroundColor: preset.bg,
        borderColor: preset.border,
      }}
    >
      {/* 柔和径向柚光 / 项目色折射底光 */}
      <div
        className="absolute inset-0"
        style={{
          background: `radial-gradient(circle at 76% 28%, ${softAccent} 0%, transparent 64%)`,
        }}
      />

      {resolvedPattern === 'orbital-nodes' && (
        <svg viewBox="0 0 420 180" className="relative h-full w-full" fill="none">
          <circle cx="210" cy="90" r="64" stroke={hairline} strokeWidth="1" />
          <circle cx="210" cy="90" r="38" stroke={accentColor} strokeWidth="1.2" strokeOpacity="0.65" />
          <ellipse cx="210" cy="90" rx="116" ry="42" stroke={hairline} strokeWidth="1" strokeDasharray="3 5" />
          <line x1="94" y1="90" x2="326" y2="90" stroke={hairline} strokeWidth="1" />
          <circle cx="210" cy="90" r="6" fill={accentColor} />
          <circle cx="274" cy="90" r="4" fill={accentColor} fillOpacity="0.8" />
          <circle cx="152" cy="64" r="3.5" fill={preset.fg} fillOpacity="0.55" />
          <circle cx="292" cy="54" r="3" fill={preset.fg} fillOpacity="0.4" />
        </svg>
      )}

      {resolvedPattern === 'signal-grid' && (
        <svg viewBox="0 0 420 180" className="relative h-full w-full" fill="none">
          <g stroke={hairline} strokeWidth="1">
            <line x1="60" y1="20" x2="60" y2="160" />
            <line x1="140" y1="20" x2="140" y2="160" />
            <line x1="220" y1="20" x2="220" y2="160" />
            <line x1="300" y1="20" x2="300" y2="160" />
            <line x1="380" y1="20" x2="380" y2="160" />
            <line x1="24" y1="50" x2="396" y2="50" />
            <line x1="24" y1="95" x2="396" y2="95" />
            <line x1="24" y1="140" x2="396" y2="140" />
          </g>
          <path
            d="M32 138 L108 118 L172 124 L236 74 L300 82 L374 36"
            stroke={accentColor}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="236" cy="74" r="4.5" fill={accentColor} />
          <circle cx="374" cy="36" r="5" fill={accentColor} />
        </svg>
      )}

      {resolvedPattern === 'flow-ribbons' && (
        <svg viewBox="0 0 420 180" className="relative h-full w-full" fill="none">
          <path
            d="M20 120 C110 40, 175 150, 260 72 C320 20, 365 72, 404 52"
            stroke={accentColor}
            strokeWidth="2"
            strokeOpacity="0.88"
          />
          <path
            d="M20 138 C115 62, 185 162, 272 90 C328 44, 368 94, 404 76"
            stroke={hairline}
            strokeWidth="1.2"
          />
          <rect x="48" y="34" width="66" height="22" rx="6" stroke={hairline} strokeWidth="1" />
          <rect x="176" y="76" width="72" height="24" rx="6" stroke={accentColor} strokeWidth="1.2" strokeOpacity="0.7" />
          <rect x="304" y="114" width="68" height="22" rx="6" stroke={hairline} strokeWidth="1" />
        </svg>
      )}

      {resolvedPattern === 'modular-blocks' && (
        <svg viewBox="0 0 420 180" className="relative h-full w-full" fill="none">
          <rect x="44" y="34" width="118" height="112" rx="14" stroke={hairline} strokeWidth="1.2" />
          <rect x="176" y="34" width="84" height="50" rx="12" fill={softAccent} stroke={accentColor} strokeWidth="1.2" />
          <rect x="176" y="96" width="84" height="50" rx="12" stroke={hairline} strokeWidth="1.2" />
          <rect x="274" y="34" width="102" height="112" rx="14" stroke={hairline} strokeWidth="1.2" />
          <circle cx="103" cy="90" r="20" stroke={accentColor} strokeWidth="1.4" strokeOpacity="0.7" />
          <line x1="292" y1="68" x2="356" y2="68" stroke={hairline} strokeWidth="1.5" />
          <line x1="292" y1="88" x2="342" y2="88" stroke={hairline} strokeWidth="1.5" />
          <line x1="292" y1="108" x2="330" y2="108" stroke={accentColor} strokeWidth="1.8" strokeOpacity="0.8" />
        </svg>
      )}

      <span
        className="absolute bottom-2.5 right-3 rounded-full px-2.5 py-0.5 font-mono-tech text-[10px] tracking-wider uppercase"
        style={{
          color: preset.fg,
          backgroundColor: preset.isDark ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.78)',
          border: `1px solid ${preset.border}`,
        }}
      >
        {preset.label}
      </span>
    </div>
  );
}
