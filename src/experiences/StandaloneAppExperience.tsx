'use client';

import React from 'react';
import { ExternalLink } from 'lucide-react';
import { withBasePath } from '@/lib/basePath';
import { getThemePreset } from '@/content/themes';
import { ExperienceFooterNav, type ExperienceProps } from './ExperienceFooterNav';

/**
 * 独立 HTML 微站点承载容器（standalone-html 模式）：
 * 将任意独立作品 HTML 放进 public/apps/<slug>/index.html 或 public/reports/*.html，
 * 在 MDX 中声明 experience: "standalone-html" 与 appUrl 即可自动成为一颗作品气泡，
 * 同时保留静态 HTML 的语义头部与搜索引擎可爬取摘要。
 */
export function StandaloneAppExperience({ project, prev, next }: ExperienceProps) {
  const preset = getThemePreset(project.theme);
  const src = project.appUrl ? withBasePath(project.appUrl) : '';

  return (
    <article
      data-project-slug={project.slug}
      data-bg={preset.bg}
      data-accent={project.accentColor}
      className="relative z-10 min-h-screen px-4 pt-24 sm:px-6 lg:px-8"
      style={{ color: 'var(--proj-fg)' }}
    >
      <header className="mx-auto max-w-6xl pb-6">
        <div className="flex flex-col justify-between gap-4 border-b pb-6 md:flex-row md:items-end" style={{ borderColor: 'var(--proj-border)' }}>
          <div>
            <p className="font-mono-tech text-xs uppercase tracking-[0.2em]" style={{ color: 'var(--proj-accent)' }}>
              {project.category} · STANDALONE MICRO-SITE
            </p>
            <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight sm:text-4xl">
              {project.title}
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed" style={{ color: 'var(--proj-muted)' }}>
              {project.summary}
            </p>
          </div>
          {src && (
            <a
              href={src}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-full px-5 text-xs font-semibold transition-opacity hover:opacity-85"
              style={{ backgroundColor: 'var(--proj-fg)', color: 'var(--proj-bg)' }}
            >
              <span>新窗口全屏打开</span>
              <ExternalLink size={14} aria-hidden="true" />
            </a>
          )}
        </div>
      </header>

      {src ? (
        <section className="mx-auto max-w-6xl">
          <div
            className="overflow-hidden rounded-2xl border shadow-xl"
            style={{ borderColor: 'var(--proj-border)', backgroundColor: 'var(--proj-surface-strong)' }}
          >
            <iframe
              title={project.title}
              src={src}
              loading="lazy"
              className="h-[78vh] min-h-[560px] w-full border-0"
            />
          </div>
        </section>
      ) : null}

      <ExperienceFooterNav project={project} prev={prev} next={next} />
    </article>
  );
}
