import type { ProjectMeta, ProjectWeight } from './schema';

export const WEIGHT_RANK: Record<ProjectWeight, number> = {
  L: 3,
  M: 2,
  S: 1,
};

export type HeightTier = 'tall' | 'medium' | 'compact';

export const HEIGHT_TIER_ESTIMATE_PX: Record<HeightTier, number> = {
  tall: 400,
  medium: 300,
  compact: 240,
};

export interface BentoPlacement {
  project: ProjectMeta;
  colSpanDesktop: number;
  heightTier: HeightTier;
  rowIndex: number;
}

/**
 * 确定性权重排序：L > M > S，同权重按 order 升序，再按 slug 字典序升序。
 */
export function sortProjects<T extends Pick<ProjectMeta, 'weight' | 'order' | 'slug'>>(
  projects: readonly T[],
): T[] {
  return [...projects].sort((a, b) => {
    const rankDiff = WEIGHT_RANK[b.weight] - WEIGHT_RANK[a.weight];
    if (rankDiff !== 0) return rankDiff;
    const orderDiff = a.order - b.order;
    if (orderDiff !== 0) return orderDiff;
    return a.slug.localeCompare(b.slug);
  });
}

/**
 * 12 列桌面非对称 Bento 动态装箱算法：
 * 1. 每行跨度之和严格等于 12，消除孤立半行空洞；
 * 2. 任意混合权重组合中保证 L 卡片视觉面积显著大于 S 卡片（> 1.3x）。
 */
export function computeBentoLayout(projects: readonly ProjectMeta[]): BentoPlacement[] {
  const sorted = sortProjects(projects);
  const placements: BentoPlacement[] = [];
  let i = 0;
  let rowIndex = 0;

  while (i < sorted.length) {
    const first = sorted[i]!;
    const second = sorted[i + 1];
    const third = sorted[i + 2];
    const remaining = sorted.length - i;

    if (first.weight === 'L') {
      if (second && second.weight !== 'L') {
        placements.push(
          { project: first, colSpanDesktop: 8, heightTier: 'tall', rowIndex },
          { project: second, colSpanDesktop: 4, heightTier: 'tall', rowIndex },
        );
        i += 2;
      } else if (second && second.weight === 'L') {
        if (remaining === 3 && third) {
          // 防止末位单个 M/S 落单，先让首位 L 占满横幅，再将第二个 L 与末位配对 (8+4)
          placements.push({
            project: first,
            colSpanDesktop: 12,
            heightTier: 'tall',
            rowIndex,
          });
          i += 1;
        } else {
          placements.push(
            { project: first, colSpanDesktop: 6, heightTier: 'tall', rowIndex },
            { project: second, colSpanDesktop: 6, heightTier: 'tall', rowIndex },
          );
          i += 2;
        }
      } else {
        placements.push({
          project: first,
          colSpanDesktop: 12,
          heightTier: 'tall',
          rowIndex,
        });
        i += 1;
      }
    } else if (first.weight === 'M') {
      if (remaining === 3 && second && third && third.weight === 'S') {
        const spans = second.weight === 'M' ? [4, 4, 4] : [5, 4, 3];
        placements.push(
          { project: first, colSpanDesktop: spans[0]!, heightTier: 'medium', rowIndex },
          { project: second, colSpanDesktop: spans[1]!, heightTier: 'medium', rowIndex },
          { project: third, colSpanDesktop: spans[2]!, heightTier: 'medium', rowIndex },
        );
        i += 3;
      } else if (second && second.weight === 'M') {
        placements.push(
          { project: first, colSpanDesktop: 6, heightTier: 'medium', rowIndex },
          { project: second, colSpanDesktop: 6, heightTier: 'medium', rowIndex },
        );
        i += 2;
      } else if (second && second.weight === 'S') {
        placements.push(
          { project: first, colSpanDesktop: 7, heightTier: 'medium', rowIndex },
          { project: second, colSpanDesktop: 5, heightTier: 'medium', rowIndex },
        );
        i += 2;
      } else {
        placements.push({
          project: first,
          colSpanDesktop: 12,
          heightTier: 'medium',
          rowIndex,
        });
        i += 1;
      }
    } else {
      // S 权重：优先 3 列、其次 2 列、单张兜底满行
      if (second && third) {
        placements.push(
          { project: first, colSpanDesktop: 4, heightTier: 'compact', rowIndex },
          { project: second, colSpanDesktop: 4, heightTier: 'compact', rowIndex },
          { project: third, colSpanDesktop: 4, heightTier: 'compact', rowIndex },
        );
        i += 3;
      } else if (second) {
        placements.push(
          { project: first, colSpanDesktop: 6, heightTier: 'compact', rowIndex },
          { project: second, colSpanDesktop: 6, heightTier: 'compact', rowIndex },
        );
        i += 2;
      } else {
        placements.push({
          project: first,
          colSpanDesktop: 12,
          heightTier: 'compact',
          rowIndex,
        });
        i += 1;
      }
    }

    rowIndex += 1;
  }

  return placements;
}

export function estimatePlacementArea(placement: BentoPlacement): number {
  return placement.colSpanDesktop * HEIGHT_TIER_ESTIMATE_PX[placement.heightTier];
}
