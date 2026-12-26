import React from 'react';
import { ArrowUpRight } from 'lucide-react';
import { withBasePath } from '@/lib/basePath';

export interface MetricItem {
  label: string;
  value: string;
  note?: string;
}

/**
 * 瑞士杂志标尺风格数据栏（取代圆角 SaaS 数据卡片）
 */
export function MetricGrid({ items }: { items: MetricItem[] }) {
  return (
    <div
      className="measurements my-10 grid grid-cols-1 gap-6 border-y py-7 sm:grid-cols-3"
      style={{ borderColor: 'var(--proj-border)' }}
    >
      {items.map((item) => (
        <div key={item.label} className="space-y-1.5">
          <p className="text-xs font-medium tracking-wider" style={{ color: 'var(--proj-muted)' }}>
            {item.label}
          </p>
          <p
            className="font-display text-3xl font-semibold tracking-tight sm:text-[32px]"
            style={{ color: 'var(--proj-accent)' }}
          >
            {item.value}
          </p>
          {item.note && (
            <p className="text-xs leading-relaxed" style={{ color: 'var(--proj-muted)' }}>
              {item.note}
            </p>
          )}
        </div>
      ))}
    </div>
  );
}

/**
 * 档案图版展示框：有真实图片直接全幅呈现；未配图时展示克制排印图版槽（绝不画廉价 SVG 流程图）
 */
export function VisualFrame({
  title,
  caption,
  src,
  variant = 'architecture',
}: {
  title: string;
  caption?: string;
  src?: string;
  variant?: 'architecture' | 'dashboard' | 'terminal' | 'editorial';
}) {
  return (
    <figure className="my-10">
      {src ? (
        <div className="overflow-hidden border-y" style={{ borderColor: 'var(--proj-border)' }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={withBasePath(src)} alt={title} className="h-auto w-full object-cover" />
        </div>
      ) : (
        <div
          className="flex min-h-[150px] flex-col justify-between border-t border-b py-6"
          style={{
            borderColor: 'var(--proj-border)',
            backgroundColor: 'var(--proj-accent-soft)',
            paddingLeft: '1.5rem',
            paddingRight: '1.5rem',
          }}
        >
          <div className="flex items-center justify-between font-mono-tech text-[10px] uppercase tracking-[0.22em]">
            <span style={{ color: 'var(--proj-accent)' }}>
              {
                {
                  architecture: '架构说明',
                  dashboard: '数据说明',
                  terminal: '工程记录',
                  editorial: '项目手记',
                }[variant]
              }
            </span>
          </div>
          <p className="mt-4 font-display text-lg font-medium" style={{ color: 'var(--proj-fg)' }}>
            {title}
          </p>
          {caption && (
            <p className="mt-1.5 text-xs leading-relaxed" style={{ color: 'var(--proj-muted)' }}>
              {caption}
            </p>
          )}
        </div>
      )}

      {src && caption && (
        <figcaption
          className="mt-3 font-mono-tech text-[11px] leading-relaxed"
          style={{ color: 'var(--proj-muted)' }}
        >
          {title} — {caption}
        </figcaption>
      )}
    </figure>
  );
}

/**
 * 编辑式双栏对比（细标尺分割，零圆角套娃卡片）
 */
export function CompareBlock({
  beforeTitle,
  beforeItems,
  afterTitle,
  afterItems,
}: {
  beforeTitle: string;
  beforeItems: string[];
  afterTitle: string;
  afterItems: string[];
}) {
  return (
    <div
      className="my-10 grid grid-cols-1 gap-8 border-t pt-7 md:grid-cols-2"
      style={{ borderColor: 'var(--proj-border)' }}
    >
      <div>
        <p
          className="font-mono-tech text-[10px] uppercase tracking-[0.22em]"
          style={{ color: 'var(--proj-muted)' }}
        >
          {beforeTitle}
        </p>
        <ul
          className="mt-4 space-y-2.5 text-sm leading-relaxed"
          style={{ color: 'var(--proj-muted)' }}
        >
          {beforeItems.map((item) => (
            <li key={item} className="flex items-start gap-2.5">
              <span
                className="mt-2 h-px w-3 shrink-0"
                style={{ backgroundColor: 'var(--proj-muted)' }}
              />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </div>

      <div
        className="border-t pt-6 md:border-t-0 md:border-l md:pt-0 md:pl-8"
        style={{ borderColor: 'var(--proj-border)' }}
      >
        <p
          className="font-mono-tech text-[10px] uppercase tracking-[0.22em]"
          style={{ color: 'var(--proj-accent)' }}
        >
          {afterTitle}
        </p>
        <ul
          className="mt-4 space-y-2.5 text-sm leading-relaxed"
          style={{ color: 'var(--proj-fg)' }}
        >
          {afterItems.map((item) => (
            <li key={item} className="flex items-start gap-2.5">
              <span
                className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full"
                style={{ backgroundColor: 'var(--proj-accent)' }}
              />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function CalloutNote({
  tone = 'evidence',
  title,
  children,
}: {
  tone?: 'evidence' | 'decision' | 'placeholder';
  title: string;
  children: React.ReactNode;
}) {
  return (
    <aside className="my-9 border-l-2 py-2 pl-5" style={{ borderColor: 'var(--proj-accent)' }}>
      <p className="text-xs font-medium tracking-wider" style={{ color: 'var(--proj-accent)' }}>
        {{ evidence: '依据', decision: '取舍', placeholder: '说明' }[tone]} · {title}
      </p>
      <div className="mt-2 text-sm leading-relaxed" style={{ color: 'var(--proj-muted)' }}>
        {children}
      </div>
    </aside>
  );
}

export interface ActionLink {
  label: string;
  href: string;
  variant?: 'primary' | 'secondary';
}

export function ActionBar({ links }: { links: ActionLink[] }) {
  return (
    <div className="my-10 flex flex-wrap items-center gap-3">
      {links.map((link) => {
        const isExternal = /^https?:\/\//i.test(link.href);
        const isPrimary = link.variant !== 'secondary';
        return (
          <a
            key={link.href + link.label}
            href={isExternal ? link.href : withBasePath(link.href)}
            target={isExternal ? '_blank' : undefined}
            rel={isExternal ? 'noopener noreferrer' : undefined}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full border px-5 text-sm font-medium transition-opacity hover:opacity-80"
            style={
              isPrimary
                ? {
                    backgroundColor: 'var(--proj-fg)',
                    borderColor: 'var(--proj-fg)',
                    color: 'var(--proj-bg)',
                  }
                : {
                    backgroundColor: 'transparent',
                    borderColor: 'var(--proj-border)',
                    color: 'var(--proj-fg)',
                  }
            }
          >
            <span>{link.label}</span>
            <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
          </a>
        );
      })}
    </div>
  );
}

export const mdxComponents = {
  MetricGrid,
  VisualFrame,
  CompareBlock,
  CalloutNote,
  ActionBar,
  h2: (props: React.HTMLAttributes<HTMLHeadingElement>) => (
    <h2
      {...props}
      className="mt-14 mb-4 font-display text-2xl font-semibold tracking-tight sm:text-3xl"
      style={{ color: 'var(--proj-fg)' }}
    />
  ),
  h3: (props: React.HTMLAttributes<HTMLHeadingElement>) => (
    <h3
      {...props}
      className="mt-9 mb-3 font-display text-xl font-semibold tracking-tight"
      style={{ color: 'var(--proj-fg)' }}
    />
  ),
  p: (props: React.HTMLAttributes<HTMLParagraphElement>) => (
    <p
      {...props}
      className="my-4 text-[15px] leading-[1.9] sm:text-base"
      style={{ color: 'var(--proj-fg)' }}
    />
  ),
  ol: (props: React.HTMLAttributes<HTMLOListElement>) => (
    <ol
      {...props}
      className="my-4 list-decimal space-y-2.5 pl-6 text-[15px] leading-[1.85] sm:text-base"
      style={{ color: 'var(--proj-fg)' }}
    />
  ),
  ul: (props: React.HTMLAttributes<HTMLUListElement>) => (
    <ul
      {...props}
      className="my-4 list-disc space-y-2.5 pl-6 text-[15px] leading-[1.85] sm:text-base"
      style={{ color: 'var(--proj-fg)' }}
    />
  ),
  a: ({ href, ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => {
    const isExternal = href ? /^https?:\/\//i.test(href) : false;
    return (
      <a
        href={href?.startsWith('/') ? withBasePath(href) : href}
        target={isExternal ? '_blank' : undefined}
        rel={isExternal ? 'noopener noreferrer' : undefined}
        className="underline underline-offset-4 transition-opacity hover:opacity-75"
        style={{ color: 'var(--proj-accent)' }}
        {...rest}
      />
    );
  },
};
