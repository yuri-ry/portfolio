import { describe, expect, it } from 'vitest';
import {
  computeBentoLayout,
  estimatePlacementArea,
  sortProjects,
} from '@/content/layout';
import type { ProjectMeta, ProjectWeight } from '@/content/schema';

function makeProject(slug: string, weight: ProjectWeight, order: number): ProjectMeta {
  return {
    slug,
    title: slug,
    weight,
    order,
    theme: 'citrus-editorial',
    accentColor: '#5B7A11',
    category: 'AI',
    tags: ['AI'],
    summary: '这是一段超过十个字的项目测试摘要文本。',
    outcome: '核心测试成果一句说明。',
    period: '2026.07',
    role: '作者',
    status: 'shipped',
    indexLabel: '01',
  };
}

describe('sortProjects and computeBentoLayout (REQ-004)', () => {
  it('sorts deterministically by weight (L > M > S), then order ascending, then slug', () => {
    const input = [
      makeProject('s-1', 'S', 1),
      makeProject('l-2', 'L', 2),
      makeProject('m-1', 'M', 1),
      makeProject('l-1', 'L', 1),
      makeProject('m-1b', 'M', 1),
    ];

    const sorted = sortProjects(input).map((p) => p.slug);
    expect(sorted).toEqual(['l-1', 'l-2', 'm-1', 'm-1b', 's-1']);
  });

  it('packs every desktop row to exactly 12 columns across 1..7 items with no orphan gaps', () => {
    const testCases: ProjectWeight[][] = [
      ['L'],
      ['L', 'S'],
      ['L', 'L', 'S'],
      ['L', 'M', 'M', 'S'],
      ['L', 'L', 'M', 'S'],
      ['L', 'M', 'M', 'S', 'S'],
      ['L', 'M', 'S', 'S', 'S'],
      ['L', 'L', 'M', 'M', 'S', 'S', 'S'],
    ];

    for (const weights of testCases) {
      const items = weights.map((w, idx) => makeProject(`p-${idx}`, w, idx + 1));
      const placements = computeBentoLayout(items);
      expect(placements).toHaveLength(items.length);

      const rowSums = new Map<number, number>();
      for (const p of placements) {
        rowSums.set(p.rowIndex, (rowSums.get(p.rowIndex) ?? 0) + p.colSpanDesktop);
      }
      for (const sum of rowSums.values()) {
        expect(sum).toBe(12);
      }

      const lItems = placements.filter((p) => p.project.weight === 'L');
      const sItems = placements.filter((p) => p.project.weight === 'S');
      if (lItems.length > 0 && sItems.length > 0) {
        const minLArea = Math.min(...lItems.map(estimatePlacementArea));
        const maxSArea = Math.max(...sItems.map(estimatePlacementArea));
        expect(minLArea).toBeGreaterThan(maxSArea * 1.3);
      }
    }
  });
});
