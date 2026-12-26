'use client';

import Link from 'next/link';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { STATUS_LABELS, WEIGHT_LABELS, type ProjectMeta } from '@/content/schema';
import { getThemePreset } from '@/content/themes';
import { withBasePath } from '@/lib/basePath';
import { useCardTransition } from '@/components/shell/TransitionProvider';

interface ProjectShellProps {
  project: ProjectMeta;
  totalCount: number;
  prev: ProjectMeta | null;
  next: ProjectMeta | null;
  children: React.ReactNode;
}

export function ProjectShell({ project, prev, next, children }: ProjectShellProps) {
  const { startReturnToGallery } = useCardTransition();
  const preset = getThemePreset(project.theme);
  const back = () =>
    startReturnToGallery({
      slug: project.slug,
      accentColor: project.accentColor,
      bgColor: preset.bg,
    });

  return (
    <article
      data-project-slug={project.slug}
      data-bg={preset.bg}
      data-accent={project.accentColor}
      className="case-study"
    >
      <header className="cover-spread">
        <div className="cover-type">
          <p className="case-rubric">
            {project.category}　/　{WEIGHT_LABELS[project.weight]}
          </p>
          <h1>
            {project.title.split(/(一键)/).map((part, i) =>
              i % 2 ? (
                <span key={i} className="whitespace-nowrap">
                  {part}
                </span>
              ) : (
                part
              ),
            )}
          </h1>
          {project.subtitle && <p className="standfirst">{project.subtitle}</p>}
        </div>
        {project.cover && (
          <div className="cover-image">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={withBasePath(project.cover)}
              alt={project.title + ' 主视觉'}
              fetchPriority="high"
            />
          </div>
        )}
        <div className="case-summary">
          <p className="case-result">{project.outcome}</p>
          <dl>
            <div>
              <dt>周期</dt>
              <dd>{project.period}</dd>
            </div>
            <div>
              <dt>状态</dt>
              <dd>{STATUS_LABELS[project.status]}</dd>
            </div>
            <div>
              <dt>我的角色</dt>
              <dd>{project.role}</dd>
            </div>
            <div>
              <dt>方向</dt>
              <dd>{project.tags.join(' · ')}</dd>
            </div>
          </dl>
        </div>
      </header>
      <div className="case-body">{children}</div>
      <nav aria-label="上下篇作品导航" className="case-more">
        {[prev, next].map((item, i) =>
          item ? (
            <Link key={item.slug} href={'/projects/' + item.slug}>
              <span>
                {i === 0 ? (
                  <>
                    <ArrowLeft size={15} />
                    上一篇
                  </>
                ) : (
                  <>
                    下一篇
                    <ArrowRight size={15} />
                  </>
                )}
              </span>
              <strong>{item.title}</strong>
            </Link>
          ) : (
            <Link
              key={`back-${i}`}
              href="/#gallery"
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                back();
              }}
            >
              <span>
                <ArrowLeft size={15} />
                返回展厅
              </span>
              <strong>全部作品</strong>
            </Link>
          ),
        )}
      </nav>
    </article>
  );
}
