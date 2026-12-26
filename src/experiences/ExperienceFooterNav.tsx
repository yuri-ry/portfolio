'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import type { ProjectMeta } from '@/content/schema';
import { getThemePreset } from '@/content/themes';
import { useCardTransition } from '@/components/shell/TransitionProvider';

export interface ExperienceProps {
  project: ProjectMeta;
  prev: ProjectMeta | null;
  next: ProjectMeta | null;
  children?: React.ReactNode;
}

export function ExperienceFooterNav({
  project,
  prev,
  next,
  className = '',
}: {
  project: ProjectMeta;
  prev: ProjectMeta | null;
  next: ProjectMeta | null;
  className?: string;
}) {
  const { startReturnToGallery } = useCardTransition();
  const preset = getThemePreset(project.theme);

  const handleBack = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    startReturnToGallery({
      slug: project.slug,
      accentColor: project.accentColor,
      bgColor: preset.bg,
    });
  };

  return (
    <nav
      aria-label="上下篇作品导航"
      className={`mx-auto mt-16 grid max-w-6xl grid-cols-1 gap-4 border-t pt-8 pb-20 sm:grid-cols-2 ${className}`}
      style={{ borderColor: 'var(--proj-border)' }}
    >
      {[prev, next].map((item, i) =>
        item ? (
          <Link
            key={item.slug}
            href={`/projects/${item.slug}`}
            className="group flex flex-col justify-between gap-2 rounded-2xl border p-5 transition-all duration-200 hover:-translate-y-0.5"
            style={{
              borderColor: 'var(--proj-border)',
              backgroundColor: 'var(--proj-surface)',
              color: 'var(--proj-fg)',
            }}
          >
            <span
              className="inline-flex items-center gap-1.5 font-mono-tech text-[11px] uppercase tracking-[0.18em]"
              style={{ color: 'var(--proj-muted)' }}
            >
              {i === 0 ? (
                <>
                  <ArrowLeft size={14} aria-hidden="true" />
                  上一个气泡
                </>
              ) : (
                <>
                  下一个气泡
                  <ArrowRight size={14} aria-hidden="true" />
                </>
              )}
            </span>
            <strong className="font-display text-lg font-semibold tracking-tight group-hover:underline">
              {item.title}
            </strong>
          </Link>
        ) : (
          <Link
            key={`back-${i}`}
            href="/#gallery"
            onClick={handleBack}
            className="group flex flex-col justify-between gap-2 rounded-2xl border p-5 transition-all duration-200 hover:-translate-y-0.5"
            style={{
              borderColor: 'var(--proj-border)',
              backgroundColor: 'var(--proj-surface)',
              color: 'var(--proj-fg)',
            }}
          >
            <span
              className="inline-flex items-center gap-1.5 font-mono-tech text-[11px] uppercase tracking-[0.18em]"
              style={{ color: 'var(--proj-muted)' }}
            >
              <ArrowLeft size={14} aria-hidden="true" />
              返回深海展厅
            </span>
            <strong className="font-display text-lg font-semibold tracking-tight group-hover:underline">
              查看全部作品气泡
            </strong>
          </Link>
        ),
      )}
    </nav>
  );
}
