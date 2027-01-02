import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import GlobalGeoGrowthExperience from '@/experiences/global-geo-growth';
import { getProjectBySlug } from '@/content/projects';

vi.mock('@/experiences/ExperienceFooterNav', () => ({
  ExperienceFooterNav: () => <nav data-testid="mock-footer-nav" />,
}));

beforeEach(() => {
  // jsdom lacks ResizeObserver & IntersectionObserver & matchMedia
  class MockObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  vi.stubGlobal('ResizeObserver', MockObserver);
  vi.stubGlobal('IntersectionObserver', MockObserver);
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }));
});

describe('GlobalGeoGrowthExperience', () => {
  it('renders normalized benchmarks without leaking client names or teammate comparisons', () => {
    const project = getProjectBySlug('global-geo-growth');
    expect(project).not.toBeNull();

    const { container } = render(
      <GlobalGeoGrowthExperience project={project!} prev={null} next={null} />,
    );

    const fullText = container.textContent ?? '';
    expect(fullText).toContain('10.67%');
    expect(fullText).toContain('0.89×');
    expect(fullText).toContain('有效正向渗透率');
    expect(fullText).toContain('26,925');

    // Privacy & red-team boundaries
    expect(fullText.toLowerCase()).not.toContain('tapstitch');
    expect(fullText.toLowerCase()).not.toContain('knitseek');
    expect(fullText).not.toContain('T-106');
    expect(fullText).not.toContain('较同期同事');
  });

  it('syncs interactive 2x2 archetype scatter selection with detail caption', () => {
    const project = getProjectBySlug('global-geo-growth')!;
    render(<GlobalGeoGrowthExperience project={project} prev={null} next={null} />);

    // Default active sample is A; both SVG bubble and table row expose accessible button controls
    const sampleDControls = screen.getAllByRole('button', { name: /诊断反例 D/i });
    expect(sampleDControls).toHaveLength(2);
    fireEvent.click(sampleDControls[1]!);
    expect(sampleDControls[0]).toHaveAttribute('aria-pressed', 'true');
    expect(sampleDControls[1]).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/当前选中 · 诊断反例 D/)).toBeInTheDocument();
  });

  it('renders 5-stage web code pipeline with <=10 char briefs and fault simulation', () => {
    const project = getProjectBySlug('global-geo-growth')!;
    const { container } = render(
      <GlobalGeoGrowthExperience project={project} prev={null} next={null} />,
    );

    const briefs = Array.from(container.querySelectorAll('.gg-node-brief')).map((el) =>
      (el.textContent ?? '').trim(),
    );
    expect(briefs).toHaveLength(5);
    for (const brief of briefs) {
      expect(brief.length).toBeGreaterThan(0);
      expect(brief.length).toBeLessThanOrEqual(10);
    }

    // Select stage 02 (源码与渲染) and simulate fault
    const stage02Btn = screen.getByRole('tab', { name: /源码与渲染/ });
    fireEvent.click(stage02Btn);
    expect(stage02Btn).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText(/首包 HTML 源码/)).toBeInTheDocument();

    const faultBtn = screen.getByRole('button', { name: /模拟第 02 层卡点/ });
    fireEvent.click(faultBtn);
    expect(faultBtn).toHaveAttribute('aria-pressed', 'true');
    expect(stage02Btn).toHaveAttribute('data-state', 'fault');

    const stage03Btn = screen.getByRole('tab', { name: /索引与拓扑/ });
    expect(stage03Btn).toHaveAttribute('data-state', 'lost');
    expect(screen.getByText(/SIGNAL LOST/)).toBeInTheDocument();
  });
});
