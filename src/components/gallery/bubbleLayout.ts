import type { ProjectMeta, ProjectWeight } from '@/content/schema';

export interface AmbientDropletSpec {
  readonly id: string;
  readonly radius: number;
  readonly tint: string;
  readonly initX: number;
  readonly initY: number;
}

export const DESKTOP_BASE_RADIUS: Record<ProjectWeight, number> = {
  L: 133,
  M: 103,
  S: 83,
};

export const COLLISION_PADDING_PX = 8;
export const MIN_SEPARATION_GAP_PX = 2;

export const AMBIENT_DROPLETS: readonly AmbientDropletSpec[] = [
  { id: 'drop-1', radius: 27, tint: 'rgba(250, 224, 102, 0.45)', initX: 0.14, initY: 0.24 },
  { id: 'drop-2', radius: 22, tint: 'rgba(176, 218, 104, 0.38)', initX: 0.84, initY: 0.22 },
  { id: 'drop-3', radius: 28, tint: 'rgba(246, 212, 84, 0.40)', initX: 0.87, initY: 0.74 },
  { id: 'drop-4', radius: 20, tint: 'rgba(255, 242, 168, 0.55)', initX: 0.13, initY: 0.76 },
  { id: 'drop-5', radius: 24, tint: 'rgba(164, 212, 112, 0.36)', initX: 0.52, initY: 0.15 },
  { id: 'drop-6', radius: 18, tint: 'rgba(248, 218, 92, 0.44)', initX: 0.48, initY: 0.85 },
] as const;

const PRIMARY_ANCHORS: ReadonlyArray<{ readonly x: number; readonly y: number }> = [
  { x: 0.32, y: 0.38 },
  { x: 0.675, y: 0.37 },
  { x: 0.39, y: 0.755 },
  { x: 0.655, y: 0.745 },
  { x: 0.135, y: 0.62 },
  { x: 0.875, y: 0.60 },
];

export interface PlacedBubble {
  readonly slug: string;
  readonly weight: ProjectWeight;
  readonly visualRadius: number;
  readonly collisionRadius: number;
  readonly x: number;
  readonly y: number;
}

export interface PlacedDroplet {
  readonly spec: AmbientDropletSpec;
  readonly visualRadius: number;
  readonly collisionRadius: number;
  readonly x: number;
  readonly y: number;
}

export interface BubblePoolLayout {
  readonly width: number;
  readonly height: number;
  readonly scaleFactor: number;
  readonly projects: readonly PlacedBubble[];
  readonly droplets: readonly PlacedDroplet[];
}

function clampToArena(
  x: number,
  y: number,
  collisionRadius: number,
  width: number,
  height: number,
): { x: number; y: number } {
  const pad = collisionRadius + 6;
  return {
    x: Math.max(pad, Math.min(width - pad, x)),
    y: Math.max(pad, Math.min(height - pad, y)),
  };
}

function hasOverlap(
  x: number,
  y: number,
  collisionRadius: number,
  placed: ReadonlyArray<{ x: number; y: number; collisionRadius: number }>,
): boolean {
  for (const other of placed) {
    const minDist = collisionRadius + other.collisionRadius + MIN_SEPARATION_GAP_PX;
    if (Math.hypot(x - other.x, y - other.y) < minDist - 1e-4) {
      return true;
    }
  }
  return false;
}

function findNearestClearSpot(
  prefX: number,
  prefY: number,
  collisionRadius: number,
  width: number,
  height: number,
  placed: ReadonlyArray<{ x: number; y: number; collisionRadius: number }>,
): { x: number; y: number } {
  const clamped = clampToArena(prefX, prefY, collisionRadius, width, height);
  if (!hasOverlap(clamped.x, clamped.y, collisionRadius, placed)) {
    return clamped;
  }

  let best: { x: number; y: number; score: number } | null = null;
  const maxRing = Math.hypot(width, height);
  for (let ring = 14; ring <= maxRing; ring += 14) {
    const steps = Math.max(16, Math.round((2 * Math.PI * ring) / 18));
    for (let s = 0; s < steps; s++) {
      const angle = (s / steps) * Math.PI * 2;
      const cx = clamped.x + Math.cos(angle) * ring;
      const cy = clamped.y + Math.sin(angle) * ring;
      const pt = clampToArena(cx, cy, collisionRadius, width, height);
      if (hasOverlap(pt.x, pt.y, collisionRadius, placed)) continue;
      const score = Math.hypot(pt.x - clamped.x, pt.y - clamped.y);
      if (!best || score < best.score) {
        best = { x: pt.x, y: pt.y, score };
      }
    }
    if (best) return { x: best.x, y: best.y };
  }

  return clamped;
}

function resolvePairwiseRelaxation(
  bodies: Array<{ x: number; y: number; collisionRadius: number }>,
  width: number,
  height: number,
) {
  for (let iter = 0; iter < 90; iter++) {
    let moved = false;
    for (let i = 0; i < bodies.length; i++) {
      for (let j = i + 1; j < bodies.length; j++) {
        const a = bodies[i]!;
        const b = bodies[j]!;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        const minDist = a.collisionRadius + b.collisionRadius + MIN_SEPARATION_GAP_PX + 0.5;
        if (dist < minDist) {
          const ux = dist > 1e-4 ? dx / dist : Math.cos(i * 1.7 + j);
          const uy = dist > 1e-4 ? dy / dist : Math.sin(i * 1.7 + j);
          const push = (minDist - dist) * 0.52;
          a.x -= ux * push;
          a.y -= uy * push;
          b.x += ux * push;
          b.y += uy * push;
          const ca = clampToArena(a.x, a.y, a.collisionRadius, width, height);
          const cb = clampToArena(b.x, b.y, b.collisionRadius, width, height);
          a.x = ca.x;
          a.y = ca.y;
          b.x = cb.x;
          b.y = cb.y;
          moved = true;
        }
      }
    }
    if (!moved) break;
  }
}

/**
 * Deterministic zero-penetration initial layout solver for LiquidBubblePool.
 * Eliminates the legacy 50.86px overlap between S-bubble and droplet #4 and
 * scales cleanly to any N >= 1 without anchor wrap-around collisions.
 */
export function computeBubblePoolLayout(
  sortedProjects: readonly Pick<ProjectMeta, 'slug' | 'weight'>[],
  arenaWidth: number,
  arenaHeight: number,
): BubblePoolLayout {
  const width = Math.max(arenaWidth, 640);
  const baseScale = Math.max(0.76, Math.min(1.06, width / 1080));
  const extraRows = Math.max(0, Math.ceil((sortedProjects.length - 6) / 3));
  const height = Math.max(arenaHeight, 535 + extraRows * 220);

  // Keep 1..6 bubbles full-sized and airy inside one ocean stage; gently scale down for 7+.
  const densityScale =
    sortedProjects.length > 6 ? Math.max(0.62, Math.sqrt(6 / sortedProjects.length)) : 1;
  const scaleFactor = baseScale * densityScale;

  const placedProjects: Array<{
    slug: string;
    weight: ProjectWeight;
    visualRadius: number;
    collisionRadius: number;
    x: number;
    y: number;
  }> = [];

  sortedProjects.forEach((project, idx) => {
    const visualRadius = Math.round(DESKTOP_BASE_RADIUS[project.weight] * scaleFactor);
    const collisionRadius = visualRadius + COLLISION_PADDING_PX;

    let prefX: number;
    let prefY: number;
    if (sortedProjects.length === 1) {
      prefX = width * 0.5;
      prefY = height * 0.5;
    } else if (idx < PRIMARY_ANCHORS.length) {
      const anchor = PRIMARY_ANCHORS[idx]!;
      prefX = width * anchor.x;
      prefY = height * anchor.y;
    } else {
      // Golden-angle spiral candidate for 7th+ projects (never repeats PRIMARY_ANCHORS[idx % 6]).
      const k = idx - PRIMARY_ANCHORS.length + 1;
      const angle = k * 2.399963 + 0.5;
      const rx = width * Math.min(0.4, 0.18 + 0.05 * Math.sqrt(k));
      const ry = height * Math.min(0.4, 0.18 + 0.05 * Math.sqrt(k));
      prefX = width * 0.5 + Math.cos(angle) * rx;
      prefY = height * 0.5 + Math.sin(angle) * ry;
    }

    const spot = findNearestClearSpot(
      prefX,
      prefY,
      collisionRadius,
      width,
      height,
      placedProjects,
    );
    placedProjects.push({
      slug: project.slug,
      weight: project.weight,
      visualRadius,
      collisionRadius,
      x: spot.x,
      y: spot.y,
    });
  });

  resolvePairwiseRelaxation(placedProjects, width, height);

  const placedAll: Array<{ x: number; y: number; collisionRadius: number }> = [
    ...placedProjects,
  ];
  const placedDroplets: PlacedDroplet[] = [];

  for (const spec of AMBIENT_DROPLETS) {
    const visualRadius = Math.round(spec.radius * scaleFactor);
    const collisionRadius = visualRadius;
    const spot = findNearestClearSpot(
      width * spec.initX,
      height * spec.initY,
      collisionRadius,
      width,
      height,
      placedAll,
    );
    const droplet: PlacedDroplet = {
      spec,
      visualRadius,
      collisionRadius,
      x: spot.x,
      y: spot.y,
    };
    placedDroplets.push(droplet);
    placedAll.push({ x: spot.x, y: spot.y, collisionRadius });
  }

  return {
    width,
    height,
    scaleFactor,
    projects: placedProjects,
    droplets: placedDroplets,
  };
}
