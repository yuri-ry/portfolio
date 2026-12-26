import { describe, expect, it } from 'vitest';
import {
  MIN_SEPARATION_GAP_PX,
  computeBubblePoolLayout,
} from '@/components/gallery/bubbleLayout';
import type { ProjectWeight } from '@/content/schema';

function makeProjects(weights: ProjectWeight[]) {
  return weights.map((weight, i) => ({ slug: `proj-${i + 1}`, weight }));
}

describe('LiquidBubblePool zero-penetration initial layout solver', () => {
  it('eliminates the legacy 50.86px overlap between S-bubble and ambient droplets for default 4 projects', () => {
    const layout = computeBubblePoolLayout(makeProjects(['L', 'M', 'M', 'S']), 1080, 620);
    const all = [
      ...layout.projects.map((p) => ({ id: p.slug, x: p.x, y: p.y, r: p.collisionRadius })),
      ...layout.droplets.map((d) => ({ id: d.spec.id, x: d.x, y: d.y, r: d.collisionRadius })),
    ];

    for (let i = 0; i < all.length; i++) {
      const a = all[i]!;
      expect(a.x - a.r).toBeGreaterThanOrEqual(0);
      expect(a.x + a.r).toBeLessThanOrEqual(layout.width);
      expect(a.y - a.r).toBeGreaterThanOrEqual(0);
      expect(a.y + a.r).toBeLessThanOrEqual(layout.height);
      for (let j = i + 1; j < all.length; j++) {
        const b = all[j]!;
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        expect(dist).toBeGreaterThanOrEqual(a.r + b.r + MIN_SEPARATION_GAP_PX - 0.5);
      }
    }
  });

  it('handles 1, 7, and 9 projects deterministically with zero anchor collisions', () => {
    for (const weights of [
      ['L'] as ProjectWeight[],
      ['L', 'M', 'M', 'S', 'M', 'S', 'S'] as ProjectWeight[],
      ['L', 'L', 'M', 'M', 'M', 'S', 'S', 'S', 'S'] as ProjectWeight[],
    ]) {
      const first = computeBubblePoolLayout(makeProjects(weights), 1080, 620);
      const second = computeBubblePoolLayout(makeProjects(weights), 1080, 620);
      expect(first).toEqual(second);

      for (let i = 0; i < first.projects.length; i++) {
        for (let j = i + 1; j < first.projects.length; j++) {
          const a = first.projects[i]!;
          const b = first.projects[j]!;
          const dist = Math.hypot(a.x - b.x, a.y - b.y);
          expect(dist).toBeGreaterThanOrEqual(
            a.collisionRadius + b.collisionRadius + MIN_SEPARATION_GAP_PX - 0.5,
          );
        }
      }
    }
  });
});
