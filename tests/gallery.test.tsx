import React from 'react';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProjectMeta } from '@/content/schema';
import { ShellProvider } from '@/components/shell/ShellProvider';
import { TransitionProvider } from '@/components/shell/TransitionProvider';
import { DiveBridgeProvider } from '@/components/corridor/DiveBridgeContext';
import { BentoGallery } from '@/components/gallery/BentoGallery';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/',
}));

const sampleProjects: ProjectMeta[] = [
  {
    slug: 'alpha-flagship',
    title: '旗舰作品 A',
    weight: 'L',
    order: 1,
    theme: 'citrus-editorial',
    accentColor: '#5B7A11',
    category: 'AI 系统',
    tags: ['架构', 'Agent'],
    summary: '这是一个旗舰级别的测试项目摘要说明。',
    outcome: '核心指标达成旗舰验证闭环。',
    period: '2026.07',
    role: '作者',
    status: 'shipped',
    cover: '/art/proj-context-os.jpg',
    indexLabel: '01',
  },
  {
    slug: 'beta-small',
    title: '探索作品 B',
    weight: 'S',
    order: 1,
    theme: 'warm-paper',
    accentColor: '#B45309',
    category: '效率产品',
    tags: ['原型'],
    summary: '这是一个探索级别的测试项目摘要说明。',
    outcome: '完成轻量原型冷启动验证。',
    period: '2026.05',
    role: '作者',
    status: 'prototype',
    cover: '/art/proj-usb-craft.jpg',
    indexLabel: '02',
  },
];

describe('BentoGallery / LiquidBubblePool (REQ-004 / REQ-005)', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation(() => ({
        matches: false,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    });
  });

  it('renders weighted liquid-glass bubbles with centered guiding line and crawlable links (no category filter clutter)', () => {
    render(
      <ShellProvider>
        <TransitionProvider>
          <BentoGallery projects={sampleProjects} />
        </TransitionProvider>
      </ShellProvider>,
    );

    expect(screen.getByTestId('gallery-guiding-line')).toBeInTheDocument();
    expect(screen.queryByTestId('gallery-category-filters')).not.toBeInTheDocument();
    expect(screen.getByText('旗舰作品 A')).toBeInTheDocument();
    expect(screen.getByText('核心指标达成旗舰验证闭环。')).toBeInTheDocument();
    expect(screen.getByTestId('bento-card-alpha-flagship')).toHaveAttribute('data-weight', 'L');
    expect(screen.getByTestId('bento-card-beta-small')).toHaveAttribute('data-weight', 'S');

    const origin = screen.getByRole('link', { name: /查看 旗舰作品/ });
    expect(origin).toHaveAttribute('data-bubble-slug', 'alpha-flagship');
    expect(origin).toHaveAttribute('href', '/projects/alpha-flagship');
    expect(origin.querySelector('img')).toHaveAttribute('src', sampleProjects[0]!.cover);
  });

  it('shows structured empty state when project list is empty', () => {
    render(
      <ShellProvider>
        <TransitionProvider>
          <BentoGallery projects={[]} />
        </TransitionProvider>
      </ShellProvider>,
    );

    expect(screen.getByTestId('gallery-empty-state')).toBeInTheDocument();
  });

  it('keeps gallery interactive when mounted standalone (no DiveBridgeProvider) and settles cleanly when bridged', () => {
    const { unmount } = render(
      <ShellProvider>
        <TransitionProvider>
          <BentoGallery projects={sampleProjects} />
        </TransitionProvider>
      </ShellProvider>,
    );
    expect(screen.getByTestId('gallery-content-shell')).toHaveAttribute('data-dive-settled', 'true');
    unmount();

    render(
      <DiveBridgeProvider
        initialSnapshot={{
          p: 0.9,
          reveal: 0.35,
          visualComplete: false,
          settled: false,
          pinOffsetPx: 0,
          mode: 'scroll',
          layoutEpoch: 1,
        }}
      >
        <ShellProvider>
          <TransitionProvider>
            <BentoGallery projects={sampleProjects} />
          </TransitionProvider>
        </ShellProvider>
      </DiveBridgeProvider>,
    );
    expect(screen.getByTestId('gallery-content-shell')).toHaveAttribute(
      'data-dive-settled',
      'false',
    );
  });
});
