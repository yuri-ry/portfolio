'use client';

import { onFrame } from '@/components/shell/frameLoop';
import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type Matter from 'matter-js';
import { ArrowUpRight } from 'lucide-react';
import { WEIGHT_LABELS, type ProjectMeta, type ProjectWeight } from '@/content/schema';
import { sortProjects } from '@/content/layout';
import { getThemePreset, hexToSoftRgba } from '@/content/themes';
import { withBasePath } from '@/lib/basePath';
import { useDiveBridge } from '@/components/corridor/DiveBridgeContext';
import {
  GALLERY_INTERACTIVE_P,
  LIVE_PHYSICS_P,
  galleryChromeReveal,
  galleryDecorReveal,
  sampleBubbleEmergence,
} from '@/components/corridor/timeline';
import { useCardTransition } from '@/components/shell/TransitionProvider';
import { computeBubblePoolLayout } from './bubbleLayout';
import {
  BubbleFresnelRenderer,
  hexToRgb01,
  type FresnelBubbleState,
} from './bubbleFresnelRenderer';
import './glass.css';

interface LiquidBubblePoolProps {
  projects: ProjectMeta[];
}

const MOBILE_DIAMETER: Record<ProjectWeight, number> = {
  L: 256,
  M: 214,
  S: 180,
};

const BUBBLE_ICONS = new Set([
  'personal-context-os',
  'geo-analyst-workspace',
  'ai-video-pipeline',
  'ai-usb-installer',
]);

function Lens({ project }: { project: ProjectMeta }) {
  const customIcon = project.bubbleIcon;
  const legacyIcon = BUBBLE_ICONS.has(project.slug)
    ? `/art/bubble-icons/${project.slug}.webp`
    : undefined;
  const iconSrc = customIcon ?? legacyIcon;
  const src = iconSrc ?? project.cover;
  return (
    <>
      {src && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          className={iconSrc ? undefined : 'cover'}
          src={withBasePath(src)}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
        />
      )}
      <span className="meniscus" aria-hidden="true" />
      <span
        className="glass-caption"
        data-long={project.title.replace(/[ -~]{2}/g, 'x').length > 15}
      >
        <small>{WEIGHT_LABELS[project.weight]}</small>
        <strong className="font-display">{project.title}</strong>
      </span>
    </>
  );
}

export function LiquidBubblePool({ projects }: LiquidBubblePoolProps) {
  const router = useRouter();
  const bridge = useDiveBridge();
  const sorted = useMemo(() => sortProjects(projects), [projects]);
  const {
    startCardTransition,
    scatterSignal,
    surfacingId,
    state: transitionState,
  } = useCardTransition();

  const arenaRef = useRef<HTMLDivElement | null>(null);
  const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const glRendererRef = useRef<BubbleFresnelRenderer | null>(null);
  const renderGlFrameRef = useRef<((timeSec: number) => void) | null>(null);
  const orbNodeRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const emergenceNodeRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const emergenceStateRef = useRef<Map<string, { opacity: number; offsetY: number; scale: number }>>(
    new Map(),
  );
  const pokeRef = useRef<Map<string, number>>(new Map());
  const hoverLerpRef = useRef<Map<string, number>>(new Map());
  const dropletNodeRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const dossierRef = useRef<HTMLDivElement | null>(null);
  const hoveredSlugRef = useRef<string | null>(null);
  const pointerPosRef = useRef<{ x: number; y: number; active: boolean }>({
    x: -9999,
    y: -9999,
    active: false,
  });

  const dragStateRef = useRef<{
    slug: string | null;
    body: Matter.Body | null;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    moved: boolean;
  }>({
    slug: null,
    body: null,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    moved: false,
  });

  const bodiesBySlugRef = useRef<Map<string, Matter.Body>>(new Map());
  const dropletBodiesRef = useRef<Matter.Body[]>([]);
  const matterModRef = useRef<typeof Matter | null>(null);
  const prefetchedRef = useRef(false);
  const suppressClickSlugRef = useRef<string | null>(null);
  const transitionPhaseRef = useRef(transitionState.phase);
  transitionPhaseRef.current = transitionState.phase;

  const [activeSlug, setActiveSlug] = useState<string | null>(null);
  const [isDesktopPhysics, setIsDesktopPhysics] = useState(false);
  const [matterMod, setMatterMod] = useState<typeof Matter | null>(null);
  const [glActive, setGlActive] = useState(false);
  const [arenaSize, setArenaSize] = useState({ width: 1080, height: 620 });
  const [isSurfacing, setIsSurfacing] = useState(false);

  const returning =
    transitionState.phase === 'returning' || transitionState.phase === 'return-settling';
  const returningRef = useRef(returning);
  returningRef.current = returning;
  const isSurfacingRef = useRef(isSurfacing);
  isSurfacingRef.current = isSurfacing;
  const transitionSourceSlugRef = useRef<string | null>(transitionState.payload?.slug ?? null);
  transitionSourceSlugRef.current = transitionState.payload?.slug ?? null;
  const lastSurface = useRef(surfacingId);

  const layout = useMemo(() => {
    // Fit the layout solver's 520px minimum into short laptop viewports.
    const { width, height } = arenaSize;
    const scale = Math.min(1, height / 520);
    const pool = computeBubblePoolLayout(sorted, width / scale, height / scale);
    if (scale === 1) return pool;
    const fit = <T extends (typeof pool.projects | typeof pool.droplets)[number]>(b: T) => ({
      ...b,
      x: b.x * scale,
      y: b.y * scale,
      visualRadius: b.visualRadius * scale,
      collisionRadius: b.collisionRadius * scale,
    });
    return { width, height, projects: pool.projects.map(fit), droplets: pool.droplets.map(fit) };
  }, [sorted, arenaSize]);

  // 延迟预加载详情路由：避开首屏 0% 窄带宽抢占，滚近展厅（p >= 0.70）或直达 #gallery 时再预热
  useEffect(() => {
    const maybePrefetch = () => {
      if (prefetchedRef.current) return;
      const snap = bridge.current;
      const nearGallery =
        snap.settled ||
        snap.visualComplete ||
        snap.p >= 0.7 ||
        (typeof window !== 'undefined' && window.location.hash === '#gallery');
      if (!nearGallery) return;
      prefetchedRef.current = true;
      for (const p of sorted) {
        router.prefetch(`/projects/${p.slug}`);
      }
    };
    maybePrefetch();
    return bridge.subscribe(maybePrefetch);
  }, [bridge, router, sorted]);

  // 仅桌面端且接近展厅（或直达 #gallery）时按需动态加载 matter-js（移动端 0 KB，首屏 0 抢带宽）
  useEffect(() => {
    if (!isDesktopPhysics || matterMod) return;
    let cancelled = false;
    let loading = false;

    const triggerLoad = () => {
      if (cancelled || loading || matterModRef.current) return;
      const snap = bridge.current;
      const inTransition =
        transitionPhaseRef.current === 'returning' ||
        transitionPhaseRef.current === 'return-settling';
      const shouldLoad =
        inTransition ||
        snap.settled ||
        snap.visualComplete ||
        snap.p >= 0.4 ||
        (typeof window !== 'undefined' && window.location.hash === '#gallery');
      if (!shouldLoad) return;
      loading = true;
      void import('matter-js').then((mod) => {
        if (cancelled) return;
        const resolved = (mod.default ?? mod) as typeof Matter;
        matterModRef.current = resolved;
        setMatterMod(resolved);
      });
    };

    triggerLoad();
    const unsub = bridge.subscribe(triggerLoad);
    return () => {
      cancelled = true;
      unsub();
    };
  }, [bridge, isDesktopPhysics, matterMod, transitionState.phase]);

  // matter-js 尚未加载前的静态锚点定位，确保任何瞬间无跳动
  useLayoutEffect(() => {
    if (!isDesktopPhysics || matterMod) return;
    for (const placed of layout.projects) {
      const node = orbNodeRefs.current.get(placed.slug);
      if (node) {
        node.style.transform = `translate3d(${(placed.x - placed.visualRadius).toFixed(2)}px, ${(placed.y - placed.visualRadius).toFixed(2)}px, 0)`;
      }
    }
    for (const placed of layout.droplets) {
      const node = dropletNodeRefs.current.get(placed.spec.id);
      if (node) {
        node.style.transform = `translate3d(${(placed.x - placed.visualRadius).toFixed(2)}px, ${(placed.y - placed.visualRadius).toFixed(2)}px, 0)`;
      }
    }
  }, [isDesktopPhysics, matterMod, layout]);

  useEffect(() => {
    setActiveSlug((prev) => {
      if (prev && sorted.some((p) => p.slug === prev)) return prev;
      return null;
    });
  }, [sorted]);

  // 点击泡泡进详情时，给池中其余泡泡和微泡施加真实 Matter.js 径向外推脉冲
  useEffect(() => {
    const Matter = matterModRef.current;
    if (!scatterSignal || !Matter) return;
    const arena = arenaRef.current;
    if (!arena) return;
    const rect = arena.getBoundingClientRect();
    const ox = scatterSignal.cx - rect.left;
    const oy = scatterSignal.cy - rect.top;

    const pushBody = (body: Matter.Body, speed: number) => {
      const dx = body.position.x - ox;
      const dy = body.position.y - oy;
      const dist = Math.hypot(dx, dy);
      if (dist < 10) return;
      Matter.Body.setVelocity(body, {
        x: (dx / dist) * speed,
        y: (dy / dist) * speed,
      });
    };

    for (const body of bodiesBySlugRef.current.values()) {
      pushBody(body, 19);
    }
    for (const dBody of dropletBodiesRef.current) {
      pushBody(dBody, 24);
    }
  }, [scatterSignal]);

  // 从详情页返回时，触发泡泡浮出呼吸动画
  useEffect(() => {
    if (surfacingId === lastSurface.current) return;
    lastSurface.current = surfacingId;
    setIsSurfacing(true);
    const t = setTimeout(() => setIsSurfacing(false), 680);
    return () => clearTimeout(t);
  }, [surfacingId]);

  useLayoutEffect(() => {
    if (typeof window === 'undefined') return;
    const desktopQuery = window.matchMedia('(min-width: 768px) and (pointer: fine)');
    const reducedQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const updateMode = () => setIsDesktopPhysics(desktopQuery.matches && !reducedQuery.matches);
    updateMode();
    desktopQuery.addEventListener('change', updateMode);
    reducedQuery.addEventListener('change', updateMode);
    return () => {
      desktopQuery.removeEventListener('change', updateMode);
      reducedQuery.removeEventListener('change', updateMode);
    };
  }, []);

  useLayoutEffect(() => {
    const arena = arenaRef.current;
    if (!arena) return;
    const measure = () => {
      const w = arena.clientWidth;
      const h = arena.clientHeight;
      if (w > 100 && h > 100) {
        setArenaSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
      }
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 100 && rect.height > 100) {
        setArenaSize((prev) =>
          prev.width === rect.width && prev.height === rect.height
            ? prev
            : { width: rect.width, height: rect.height },
        );
      }
    });
    ro.observe(arena);
    return () => ro.disconnect();
  }, [isDesktopPhysics]);

  // Single-source EmergenceNode transform driver (zero overlap with OrbPositionNode / Matter.js)
  useEffect(() => {
    const applyEmergence = () => {
      const snap = bridge.current;
      const inTransition =
        transitionPhaseRef.current === 'entering' ||
        transitionPhaseRef.current === 'returning' ||
        transitionPhaseRef.current === 'return-settling';
      const done = inTransition || snap.settled || snap.visualComplete;
      const p = done ? 1 : snap.p;

      sorted.forEach((project, idx) => {
        const node = emergenceNodeRefs.current.get(project.slug);
        const em = sampleBubbleEmergence(idx, sorted.length, p);
        emergenceStateRef.current.set(project.slug, {
          opacity: em.opacity,
          offsetY: em.offsetY,
          scale: em.scale,
        });
        if (!node) return;
        node.style.opacity = String(em.opacity);
        node.style.transform =
          em.t >= 1
            ? 'none'
            : `translate3d(0, ${em.offsetY.toFixed(2)}px, 0) scale(${em.scale.toFixed(4)})`;
        node.style.setProperty('--emerge-sheen', em.sheen.toFixed(4));
      });
      renderGlFrameRef.current?.(performance.now() * 0.001);

      const dossier = dossierRef.current;
      if (dossier) {
        const dt = galleryChromeReveal(p);
        dossier.style.opacity = String(dt);
        dossier.style.transform =
          dt >= 1 ? 'none' : `translate3d(0, ${((1 - dt) * 16).toFixed(2)}px, 0)`;
      }

      if (isDesktopPhysics) {
        const dropT = galleryDecorReveal(p);
        for (const d of layout.droplets) {
          const el = dropletNodeRefs.current.get(d.spec.id);
          if (!el) continue;
          el.style.setProperty('--drop-emerge', String(dropT));
        }
      }
    };

    applyEmergence();
    return bridge.subscribe(applyEmergence);
  }, [bridge, sorted, isDesktopPhysics, layout.droplets, transitionState.phase]);

  // Matter owns only the outer position nodes throughout the handoff.
  useEffect(() => {
    if (!isDesktopPhysics || !matterMod || sorted.length === 0) return;
    const Matter = matterMod;

    const { width, height } = layout;
    const engine = Matter.Engine.create({
      gravity: { x: 0, y: 0, scale: 0 },
    });
    const world = engine.world;

    const wallThick = 80;
    const walls = [
      Matter.Bodies.rectangle(width / 2, -wallThick / 2, width + wallThick * 2, wallThick, {
        isStatic: true,
        restitution: 0.78,
      }),
      Matter.Bodies.rectangle(width / 2, height + wallThick / 2, width + wallThick * 2, wallThick, {
        isStatic: true,
        restitution: 0.78,
      }),
      Matter.Bodies.rectangle(-wallThick / 2, height / 2, wallThick, height + wallThick * 2, {
        isStatic: true,
        restitution: 0.78,
      }),
      Matter.Bodies.rectangle(
        width + wallThick / 2,
        height / 2,
        wallThick,
        height + wallThick * 2,
        {
          isStatic: true,
          restitution: 0.78,
        },
      ),
    ];
    Matter.Composite.add(world, walls);

    const projectBySlug = new Map(sorted.map((p) => [p.slug, p]));
    const projectBodies = layout.projects.map((placed, idx) => {
      const project = projectBySlug.get(placed.slug)!;
      const density = 0.003;
      const body = Matter.Bodies.circle(placed.x, placed.y, placed.collisionRadius, {
        restitution: 0.84,
        friction: 0.01,
        frictionAir: 0.026,
        density,
        label: project.slug,
      });
      Matter.Body.setMass(body, density * Math.PI * placed.visualRadius * placed.visualRadius);
      // Start at rest so the first visible frame matches the layout solver.
      Matter.Body.setVelocity(body, { x: 0, y: 0 });
      Matter.Body.setAngularVelocity(body, 0);

      return {
        project,
        body,
        radius: placed.visualRadius,
        initialX: placed.x,
        initialY: placed.y,
        anchorX: placed.x,
        anchorY: placed.y,
        phase: idx * 1.4,
        tint: hexToRgb01(project.accentColor),
      };
    });

    const map = new Map<string, Matter.Body>();
    for (const item of projectBodies) {
      map.set(item.project.slug, item.body);
    }
    bodiesBySlugRef.current = map;

    // Trigger liquid soap-film ripple on physical bubble collisions
    Matter.Events.on(engine, 'collisionStart', (event) => {
      for (const pair of event.pairs) {
        const relSpeed = Math.hypot(
          pair.bodyA.velocity.x - pair.bodyB.velocity.x,
          pair.bodyA.velocity.y - pair.bodyB.velocity.y,
        );
        if (relSpeed < 0.7) continue;
        const impulse = Math.min(0.85, relSpeed * 0.14);
        for (const b of [pair.bodyA, pair.bodyB]) {
          if (map.has(b.label)) {
            const cur = pokeRef.current.get(b.label) ?? 0;
            pokeRef.current.set(b.label, Math.min(1, Math.max(cur, impulse)));
          }
        }
      }
    });

    // Shared single-context WebGL Fresnel soap-bubble shell renderer
    const canvas = glCanvasRef.current;
    const renderer = canvas ? BubbleFresnelRenderer.create(canvas) : null;
    glRendererRef.current = renderer;
    setGlActive(Boolean(renderer));
    if (renderer) {
      renderer.resize(width, height, window.devicePixelRatio || 1);
    }
    const glStates: FresnelBubbleState[] = projectBodies.map((item) => ({
      cx: item.initialX,
      cy: item.initialY,
      vx: 0,
      vy: 0,
      radius: item.radius,
      opacity: 1,
      hover: 0,
      poke: 0,
      phase: item.phase,
      tint: item.tint,
    }));
    const glStartMs = performance.now();

    const drawGlBubbles = (timeSec: number) => {
      if (!renderer) return;
      const inReturnHide = returningRef.current && !isSurfacingRef.current;
      const entering = transitionPhaseRef.current === 'entering';
      const srcSlug = transitionSourceSlugRef.current;

      for (let i = 0; i < projectBodies.length; i++) {
        const item = projectBodies[i]!;
        const slug = item.project.slug;
        const st = glStates[i]!;
        const em = emergenceStateRef.current.get(slug);
        const hovered = hoveredSlugRef.current === slug ? 1 : 0;
        const prevHover = hoverLerpRef.current.get(slug) ?? 0;
        const nextHover = prevHover + (hovered - prevHover) * 0.18;
        hoverLerpRef.current.set(slug, Math.abs(nextHover) < 0.002 ? 0 : nextHover);

        const prevPoke = pokeRef.current.get(slug) ?? 0;
        const nextPoke = prevPoke > 0.008 ? prevPoke * 0.91 : 0;
        pokeRef.current.set(slug, nextPoke);

        const isSource = srcSlug === slug;
        const visOpacity = (inReturnHide && !isSource) || (entering && isSource) ? 0 : 1;
        const emScale = em ? em.scale : 1;
        const emOpacity = em ? em.opacity : 1;
        const emOffsetY = em ? em.offsetY : 0;

        st.cx = item.body.position.x;
        st.cy = item.body.position.y + emOffsetY;
        st.vx = item.body.velocity.x;
        st.vy = item.body.velocity.y;
        st.radius = item.radius * emScale * (1 + nextHover * 0.052);
        st.opacity = emOpacity * visOpacity;
        st.hover = nextHover;
        st.poke = nextPoke;
      }
      renderer.render(glStates, timeSec, pointerPosRef.current);
    };
    renderGlFrameRef.current = drawGlBubbles;

    const dropletBodies = layout.droplets.map((placed, idx) => {
      const body = Matter.Bodies.circle(placed.x, placed.y, placed.collisionRadius, {
        restitution: 0.9,
        friction: 0.005,
        frictionAir: 0.018,
        density: 0.001,
        label: placed.spec.id,
      });
      Matter.Body.setVelocity(body, { x: 0, y: 0 });
      Matter.Body.setAngularVelocity(body, 0);
      return {
        droplet: placed.spec,
        body,
        radius: placed.visualRadius,
        initialX: placed.x,
        initialY: placed.y,
        phase: idx * 0.9,
      };
    });
    dropletBodiesRef.current = dropletBodies.map((d) => d.body);

    const allBodies = [...projectBodies, ...dropletBodies];
    Matter.Composite.add(world, allBodies.map(({ body }) => body));

    const lenses = projectBodies.map(({ project }) => ({
      image: orbNodeRefs.current.get(project.slug)?.querySelector('img'),
      x: 0,
      y: 0,
    }));

    function commitPositions() {
      for (const item of projectBodies) {
        const node = orbNodeRefs.current.get(item.project.slug);
        if (!node) continue;
        const x = item.body.position.x - item.radius;
        const y = item.body.position.y - item.radius;
        node.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`;
      }
      for (const item of dropletBodies) {
        const node = dropletNodeRefs.current.get(item.droplet.id);
        if (!node) continue;
        const x = item.body.position.x - item.radius;
        const y = item.body.position.y - item.radius;
        node.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`;
      }
      drawGlBubbles((performance.now() - glStartMs) * 0.001);
    }

    function freezeAtCurrentPositions() {
      for (const item of projectBodies) {
        item.anchorX = item.body.position.x;
        item.anchorY = item.body.position.y;
      }
      // Sleeping also clears Matter's cached collision impulses after a drag.
      for (const { body } of allBodies) {
        Matter.Sleeping.set(body, true);
      }
    }

    function resetToInitialAnchors() {
      for (const item of projectBodies) {
        item.anchorX = item.initialX;
        item.anchorY = item.initialY;
      }
      for (const { body, initialX, initialY } of allBodies) {
        Matter.Body.setPosition(body, { x: initialX, y: initialY });
        Matter.Body.setAngle(body, 0);
      }
      for (const lens of lenses) {
        lens.x = lens.y = 0;
        if (lens.image) lens.image.style.transform = '';
      }
      hoveredSlugRef.current = null;
      pointerPosRef.current.active = false;
      setActiveSlug(null);
      commitPositions();
    }

    let stop: (() => void) | undefined;
    let intersecting = false;
    let live = false;
    let atAnchors = true;
    let elapsed = 0;
    let lastTime = 0;

    const advancePhysics = (now: number) => {
      if (!lastTime) {
        lastTime = now;
        return;
      }
      const dt = Math.min(1000 / 60, Math.max(4, now - lastTime));
      lastTime = now;
      elapsed += dt;
      const t = elapsed * 0.001;
      const ramp = Math.min(1, t / 0.72) ** 2;
      const ptr = pointerPosRef.current;

      for (const item of projectBodies) {
        const { body, anchorX, anchorY, phase, project, radius } = item;
        if (dragStateRef.current.body === body) continue;

        const targetX = anchorX + Math.sin(t * 0.42 + phase) * 24 * ramp;
        const targetY = anchorY + Math.cos(t * 0.36 + phase * 1.2) * 19 * ramp;
        const dxCenter = targetX - body.position.x;
        const dyCenter = targetY - body.position.y;
        const springK = project.weight === 'L' ? 0.000017 : 0.000014;
        Matter.Body.applyForce(body, body.position, {
          x: dxCenter * springK * body.mass,
          y: dyCenter * springK * body.mass,
        });

        const hovered = hoveredSlugRef.current === project.slug;
        if (hovered) {
          Matter.Body.setVelocity(body, {
            x: body.velocity.x * 0.85,
            y: body.velocity.y * 0.85,
          });
        }
        if (ptr.active) {
          const dx = body.position.x - ptr.x;
          const dy = body.position.y - ptr.y;
          const dist = Math.hypot(dx, dy);
          const influence = radius + 120;
          if (dist > 4 && dist < influence) {
            const strength = (1 - dist / influence) ** 2 * (hovered ? 0.00024 : 0.001) * body.mass;
            Matter.Body.applyForce(body, body.position, {
              x: (dx / dist) * strength,
              y: (dy / dist) * strength,
            });
          }
        }
      }

      for (const item of dropletBodies) {
        const { body, phase, radius } = item;
        Matter.Body.applyForce(body, body.position, {
          x: Math.sin(t * 0.7 + phase) * 0.00005 * ramp * body.mass,
          y: Math.cos(t * 0.55 + phase) * 0.00005 * ramp * body.mass,
        });

        if (ptr.active) {
          const dx = body.position.x - ptr.x;
          const dy = body.position.y - ptr.y;
          const dist = Math.hypot(dx, dy);
          const influence = radius + 150;
          if (dist > 2 && dist < influence) {
            const strength = (1 - dist / influence) ** 2 * 0.002 * body.mass;
            Matter.Body.applyForce(body, body.position, {
              x: (dx / dist) * strength,
              y: (dy / dist) * strength,
            });
          }
        }
      }

      Matter.Engine.update(engine, dt);

      for (const [index, item] of projectBodies.entries()) {
        const lens = lenses[index]!;
        if (lens.image) {
          const { position, velocity } = item.body;
          const influence = ptr.active
            ? Math.max(
                0,
                1 - Math.hypot(position.x - ptr.x, position.y - ptr.y) / (item.radius * 2.4),
              )
            : 0;
          const offset = (delta: number, v: number) =>
            Math.max(-5, Math.min(5, (delta * influence * 8) / item.radius - v * 0.48));
          lens.x += (offset(position.x - ptr.x, velocity.x) - lens.x) * 0.17;
          lens.y += (offset(position.y - ptr.y, velocity.y) - lens.y) * 0.17;
          lens.image.style.transform = `translate3d(${lens.x.toFixed(2)}px,${lens.y.toFixed(2)}px,0)`;
        }
      }

      commitPositions();
    };

    const syncPhysicsGate = () => {
      const snap = bridge.current;
      const inTransition =
        transitionPhaseRef.current === 'entering' ||
        transitionPhaseRef.current === 'returning' ||
        transitionPhaseRef.current === 'return-settling';
      if (!snap.settled && snap.p < GALLERY_INTERACTIVE_P) {
        hoveredSlugRef.current = null;
        dragStateRef.current.body = null;
        dragStateRef.current.slug = null;
      }
      const next = inTransition || snap.settled || snap.p >= (live ? 0.88 : LIVE_PHYSICS_P);
      if (live && !next) freezeAtCurrentPositions();
      if (!live && next) {
        for (const { body } of allBodies) Matter.Sleeping.set(body, false);
      }
      live = next;
      if (!live && snap.p < 0.76 && !atAnchors) {
        resetToInitialAnchors();
        elapsed = 0;
        atAnchors = true;
      }
      if (live && intersecting && !stop) {
        atAnchors = false;
        lastTime = 0;
        stop = onFrame(advancePhysics);
      } else if ((!live || !intersecting) && stop) {
        stop();
        stop = undefined;
      }
    };

    const arena = arenaRef.current!;
    const observer = new IntersectionObserver(([entry]) => {
      intersecting = !!entry?.isIntersecting;
      syncPhysicsGate();
    });
    observer.observe(arena);

    const unsubscribe = bridge.subscribe(syncPhysicsGate);
    // Commit exact zero-penetration initial centers WITHOUT calling Matter.Engine.update().
    commitPositions();
    syncPhysicsGate();

    return () => {
      unsubscribe();
      observer.disconnect();
      stop?.();
      renderGlFrameRef.current = null;
      renderer?.dispose();
      glRendererRef.current = null;
      setGlActive(false);
      Matter.World.clear(world, false);
      Matter.Engine.clear(engine);
      bodiesBySlugRef.current.clear();
      dropletBodiesRef.current = [];
    };
  }, [isDesktopPhysics, matterMod, sorted, layout, bridge]);

  // 0ms 立即并行破泡与路由加载（零人为卡顿延迟）
  const triggerBubblePop = useCallback(
    (project: ProjectMeta, element: HTMLElement | null) => {
      const preset = getThemePreset(project.theme);
      const rect = element?.getBoundingClientRect() ?? {
        top: 180,
        left: 220,
        width: 240,
        height: 240,
      };
      startCardTransition({
        slug: project.slug,
        href: `/projects/${project.slug}`,
        rect: {
          top: rect.top,
          left: rect.left,
          width: rect.width,
          height: rect.height,
        },
        accentColor: project.accentColor,
        bgColor: preset.bg,
        title: project.title,
      });
    },
    [startCardTransition],
  );

  useEffect(() => {
    if (!isDesktopPhysics) return;
    const move = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || bridge.current.p < 0.88) return;
      const rect = arenaRef.current?.getBoundingClientRect();
      if (!rect) return;
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      pointerPosRef.current = { x, y, active: true };

      const drag = dragStateRef.current;
      if (drag.body && bridge.current.p >= GALLERY_INTERACTIVE_P) {
        if (Math.hypot(x - drag.startX, y - drag.startY) >= 8) {
          drag.moved = true;
        }
        if (!drag.moved) return;
        const vx = (x - drag.lastX) * 0.45;
        const vy = (y - drag.lastY) * 0.45;
        const r = drag.body.circleRadius ?? 0;
        const Matter = matterModRef.current;
        if (!Matter) return;
        Matter.Body.setPosition(drag.body, {
          x: Math.min(rect.width - r, Math.max(r, x)),
          y: Math.min(rect.height - r, Math.max(r, y)),
        });
        Matter.Body.setVelocity(drag.body, {
          x: Math.max(-18, Math.min(18, vx)),
          y: Math.max(-18, Math.min(18, vy)),
        });
        drag.lastX = x;
        drag.lastY = y;
      }
    };

    const leave = () => {
      pointerPosRef.current.active = false;
    };
    window.addEventListener('pointermove', move, { passive: true });
    document.addEventListener('pointerleave', leave);
    window.addEventListener('blur', leave);
    return () => {
      window.removeEventListener('pointermove', move);
      document.removeEventListener('pointerleave', leave);
      window.removeEventListener('blur', leave);
    };
  }, [bridge, isDesktopPhysics]);

  const handleArenaPointerLeave = () => {
    pointerPosRef.current.active = false;
    dragStateRef.current.body = null;
    dragStateRef.current.slug = null;
  };

  const activeProject = sorted.find((p) => p.slug === activeSlug);
  const placedBySlug = useMemo(
    () => new Map(layout.projects.map((p) => [p.slug, p])),
    [layout.projects],
  );

  return (
    <div className="relative mt-4">
      {isDesktopPhysics ? (
        <div className="relative">
          <div
            ref={arenaRef}
            data-testid="liquid-bubble-pool"
            data-has-active={Boolean(activeSlug)}
            data-gl-bubbles={glActive ? 'true' : 'false'}
            onPointerUp={() => {
              dragStateRef.current.body = null;
              dragStateRef.current.slug = null;
            }}
            className="bubble-arena relative w-full overflow-visible select-none"
          >
            {/* 单上下文 WebGL GLSL Fresnel 菲涅尔肥皂泡薄膜层（外围炫光精准收敛至 60%） */}
            <canvas
              ref={glCanvasRef}
              aria-hidden="true"
              data-testid="bubble-fresnel-canvas"
              className="bubble-gl-layer pointer-events-none absolute inset-0 z-20 h-full w-full"
            />
            {/* 水下微泡 */}
            {layout.droplets.map((placed, idx) => {
              const d = placed.spec;
              const r = placed.visualRadius;
              return (
                <div
                  key={d.id}
                  ref={(el) => {
                    if (el) dropletNodeRefs.current.set(d.id, el);
                    else dropletNodeRefs.current.delete(d.id);
                  }}
                  aria-hidden="true"
                  className="air-bubble pointer-events-none absolute top-0 left-0 rounded-full"
                  style={{
                    width: r * 2,
                    height: r * 2,
                    opacity: 'var(--drop-emerge, 1)',
                    transitionProperty: returning ? 'opacity' : 'none',
                    transitionDuration: '0.3s',
                    transitionDelay: isSurfacing ? `${idx * 75}ms` : '0ms',
                    willChange: 'transform, opacity',
                  }}
                />
              );
            })}

            {/* 作品液态玻璃果囊泡泡（OrbPositionNode 与 EmergenceNode 属性严格分离） */}
            {sorted.map((project, idx) => {
              const placed = placedBySlug.get(project.slug);
              const radius = placed?.visualRadius ?? 100;
              const diameter = radius * 2;
              const source = transitionState.payload?.slug === project.slug;
              const isFocused = activeSlug === project.slug;

              return (
                <div
                  key={project.slug}
                  ref={(el) => {
                    if (el) orbNodeRefs.current.set(project.slug, el);
                    else orbNodeRefs.current.delete(project.slug);
                  }}
                  data-testid={`bento-card-${project.slug}`}
                  data-weight={project.weight}
                  className="absolute top-0 left-0 will-change-transform"
                  style={{
                    width: diameter,
                    height: diameter,
                    opacity: returning && !source && !isSurfacing ? 0 : 1,
                    transitionProperty: 'opacity',
                    transitionDuration: '0.46s',
                    transitionDelay: isSurfacing && !source ? idx * 65 + 'ms' : '0ms',
                  }}
                >
                  <div
                    ref={(el) => {
                      if (el) emergenceNodeRefs.current.set(project.slug, el);
                      else emergenceNodeRefs.current.delete(project.slug);
                    }}
                    className="emerge-node h-full w-full"
                    data-emerge-slug={project.slug}
                  >
                    <Link
                      href={`/projects/${project.slug}`}
                      draggable={false}
                      data-bubble-slug={project.slug}
                      data-active={isFocused}
                      aria-label={`查看 ${project.title} 完整案例 — ${project.outcome}`}
                      onPointerEnter={() => {
                        hoveredSlugRef.current = project.slug;
                        setActiveSlug(project.slug);
                        router.prefetch(`/projects/${project.slug}`);
                      }}
                      onPointerMove={(e) => {
                        const r = e.currentTarget.getBoundingClientRect();
                        const gx = ((e.clientX - r.left) / Math.max(1, r.width)) * 100;
                        const gy = ((e.clientY - r.top) / Math.max(1, r.height)) * 100;
                        e.currentTarget.style.setProperty('--gx', `${gx.toFixed(1)}%`);
                        e.currentTarget.style.setProperty('--gy', `${gy.toFixed(1)}%`);
                      }}
                      onPointerLeave={() => {
                        const hovered = hoveredSlugRef.current === project.slug;
                        if (hovered) {
                          hoveredSlugRef.current = null;
                        }
                      }}
                      onFocus={() => {
                        setActiveSlug(project.slug);
                        router.prefetch(`/projects/${project.slug}`);
                      }}
                      onPointerDown={(e) => {
                        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
                          return;
                        }
                        if (!bridge.current.settled && bridge.current.p < GALLERY_INTERACTIVE_P) return;
                        const rect = arenaRef.current?.getBoundingClientRect();
                        const body = bodiesBySlugRef.current.get(project.slug);
                        if (!rect || !body) return;
                        try {
                          e.currentTarget.setPointerCapture(e.pointerId);
                        } catch {
                          // ignore synthetic pointer events
                        }
                        const px = e.clientX - rect.left;
                        const py = e.clientY - rect.top;
                        suppressClickSlugRef.current = null;
                        pokeRef.current.set(project.slug, 0.95);
                        dragStateRef.current = {
                          slug: project.slug,
                          body,
                          startX: px,
                          startY: py,
                          lastX: px,
                          lastY: py,
                          moved: false,
                        };
                        setActiveSlug(project.slug);
                      }}
                      onPointerUp={() => {
                        const drag = dragStateRef.current;
                        if (drag.slug === project.slug && drag.moved) {
                          suppressClickSlugRef.current = project.slug;
                        }
                        dragStateRef.current.body = null;
                        dragStateRef.current.slug = null;
                        dragStateRef.current.moved = false;
                      }}
                      onPointerCancel={handleArenaPointerLeave}
                      onClick={(e) => {
                        if (suppressClickSlugRef.current === project.slug) {
                          suppressClickSlugRef.current = null;
                          e.preventDefault();
                          return;
                        }
                        if (!bridge.current.settled && bridge.current.p < GALLERY_INTERACTIVE_P) {
                          e.preventDefault();
                          return;
                        }
                        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
                          return;
                        }
                        e.preventDefault();
                        triggerBubblePop(project, e.currentTarget);
                      }}
                      className="project-lens cursor-grab active:cursor-grabbing"
                      style={
                        {
                          '--bubble-glow': hexToSoftRgba(project.accentColor, 0.42),
                        } as React.CSSProperties
                      }
                    >
                      <Lens project={project} />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>

          {/* 池底深海磨砂玻璃档案条（常态紧凑呼吸胶囊 -> 悬停舒展项目档案） */}
          <div ref={dossierRef} className="will-change-transform">
            {activeProject ? (
              <div
                data-testid="bubble-dossier-bar"
                aria-live="polite"
                className="dossier dossier-active"
                style={
                  {
                    '--dossier-accent': activeProject.accentColor,
                    '--dossier-glow': hexToSoftRgba(activeProject.accentColor, 0.28),
                  } as React.CSSProperties
                }
              >
                <div>
                  <p className="text-xs text-[#b8e4fc]">
                    {activeProject.period} · {activeProject.role}
                  </p>
                  <div className="mt-1 flex flex-wrap items-baseline gap-x-3">
                    <p className="font-display text-lg font-semibold text-[#ffffff]">
                      {activeProject.title}
                    </p>
                    <p className="text-sm text-[#dff4ff]">{activeProject.outcome}</p>
                  </div>
                </div>
                <Link
                  href={`/projects/${activeProject.slug}`}
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                    e.preventDefault();
                    const orbEl = orbNodeRefs.current.get(activeProject.slug);
                    triggerBubblePop(activeProject, orbEl ?? e.currentTarget);
                  }}
                  className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-full bg-[#fff7d4] px-5 text-xs font-semibold tracking-wide text-[#0c3c60] transition-opacity hover:opacity-90"
                >
                  <span>破泡进入</span>
                  <ArrowUpRight className="h-3.5 w-3.5 text-[#0c3c60]" aria-hidden="true" />
                </Link>
              </div>
            ) : (
              <div className="dossier dossier-idle">
                <span className="dossier-dot" aria-hidden="true" />
                <span>悬停或拖动气泡查看成果 · 轻点破泡进入</span>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div data-testid="liquid-bubble-mobile-list" className="relative flex flex-col gap-12 py-4">
          {sorted.map((project, idx) => {
            const diameter = MOBILE_DIAMETER[project.weight];
            const alignRight = idx % 2 === 1;

            return (
              <article
                key={project.slug}
                data-testid={`bento-card-${project.slug}`}
                data-weight={project.weight}
                className={`flex flex-col ${alignRight ? 'items-end text-right' : 'items-start text-left'}`}
              >
                <div
                  ref={(el) => {
                    if (el) emergenceNodeRefs.current.set(project.slug, el);
                    else emergenceNodeRefs.current.delete(project.slug);
                  }}
                  className="emerge-node inline-flex flex-col"
                  style={{ alignItems: alignRight ? 'flex-end' : 'flex-start' }}
                  data-emerge-slug={project.slug}
                >
                  <Link
                    href={`/projects/${project.slug}`}
                    draggable={false}
                    onClick={(e) => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
                        return;
                      }
                      e.preventDefault();
                      triggerBubblePop(project, e.currentTarget);
                    }}
                    aria-label={`查看 ${project.title} 完整案例`}
                    data-bubble-slug={project.slug}
                    onFocus={() => router.prefetch(`/projects/${project.slug}`)}
                    className="project-lens cursor-pointer"
                    style={{ width: diameter, height: diameter }}
                  >
                    <Lens project={project} />
                  </Link>

                  <div className="mobile-outcome mt-4 max-w-[300px] space-y-1.5">
                    <p className="text-xs text-[#b8e4fc]">
                      {project.period} · {project.role}
                    </p>
                    <p className="text-sm leading-relaxed text-[#eef9ff]">{project.outcome}</p>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
