'use client';

import { useEffect, useRef } from 'react';
import { botanicalUrl, kinds, type Botanical } from '@/lib/botanicals';
import { useCardTransition, type ScatterSignal } from '@/components/shell/TransitionProvider';
import { useDiveBridge } from '@/components/corridor/DiveBridgeContext';
import { smooth } from '@/components/corridor/timeline';
import { onFrame } from '@/components/shell/frameLoop';
import { plantCount, emergeAt, freshScatter } from './water';

type Ripple = { x: number; y: number; start: number; plant?: number };
type Field = { scatter: (signal: ScatterSignal) => void; emerge: () => void };
const mask = 'linear-gradient(transparent 0px, rgba(0,0,0,.48) 38px, black 98px)';
const clamp = (v: number) => Math.max(0, Math.min(v, 1));

// Stable layout, launch angles and bead sizes across return trips.
function seed(i: number) {
  const v = Math.sin(i * 127.1 + 31.7) * 43758.5453;
  return v - Math.floor(v);
}

function splash(ctx: CanvasRenderingContext2D, r: Ripple, age: number, opacity: number) {
  if (r.plant === undefined || age > 560) return;
  const count = 4 + (r.plant % 3);
  for (let j = 0; j < count; j++) {
    const k = r.plant * 37 + j * 5;
    const t = clamp(age / (420 + 140 * seed(k)));
    if (t >= 1) continue;
    const angle = Math.PI * (j + 0.2 + 0.6 * seed(k + 1)) / count;
    const x = r.x + Math.cos(angle) * (6 + (24 + 22 * seed(k + 2)) * t);
    const y = r.y - Math.sin(angle) * (6 + (64 + 68 * seed(k + 3)) * t) + 98 * t * t;
    const size = (1.6 + 2.2 * seed(k + 4)) * (1 - 0.45 * t);
    ctx.globalAlpha = opacity * (1 - smooth(0.28, 1, t));
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fillStyle = '#76e4ff40';
    ctx.fill();
    ctx.strokeStyle = '#acf4ffad';
    ctx.lineWidth = 0.65;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x - size * 0.32, y - size * 0.36, size * 0.28, 0, Math.PI * 2);
    ctx.fillStyle = '#f0fbff';
    ctx.fill();
  }
}

function drawAtmosphere(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  opacity: number,
  mobile: boolean,
) {
  if (opacity <= 0.005) return;
  ctx.save();

  // 1. Bright overhead sunlit cyan-turquoise water surface glow (Snell window matching WebGL ocean!)
  ctx.globalCompositeOperation = 'screen';
  const topGlow = ctx.createRadialGradient(w * 0.34, -h * 0.06, 12, w * 0.34, h * 0.08, Math.max(w, h) * 0.72);
  topGlow.addColorStop(0, `rgba(182, 246, 255, ${(0.34 * opacity).toFixed(4)})`);
  topGlow.addColorStop(0.35, `rgba(116, 224, 250, ${(0.18 * opacity).toFixed(4)})`);
  topGlow.addColorStop(1, 'rgba(20, 140, 200, 0)');
  ctx.fillStyle = topGlow;
  ctx.fillRect(0, 0, w, h * 0.78);

  // 2. Crisp luminous overhead diagonal Tyndall volumetric god-rays (retained permanently!)
  const rayCount = mobile ? 5 : 7;
  for (let i = 0; i < rayCount; i++) {
    const sway = Math.sin(t * (0.26 + i * 0.06) + i * 1.7);
    const originX = w * (0.06 + (i / (rayCount - 1)) * 0.78) + sway * 28;
    const beamWidth = w * (mobile ? 0.22 : 0.14) * (0.85 + 0.3 * (i % 2));
    const rayH = h * (0.82 + (i % 3) * 0.08);
    const pulse = (0.085 + 0.032 * Math.sin(t * 0.48 + i * 2.1)) * opacity;
    ctx.save();
    ctx.translate(originX, -30);
    ctx.rotate(0.22 + i * 0.015);
    const across = ctx.createLinearGradient(-beamWidth, 0, beamWidth, 0);
    across.addColorStop(0, 'rgba(155, 240, 255, 0)');
    across.addColorStop(0.28, `rgba(176, 244, 255, ${(pulse * 0.55).toFixed(4)})`);
    across.addColorStop(0.5, `rgba(228, 252, 255, ${(pulse * 1.25).toFixed(4)})`);
    across.addColorStop(0.72, `rgba(255, 248, 214, ${(pulse * 0.52).toFixed(4)})`);
    across.addColorStop(1, 'rgba(155, 240, 255, 0)');
    ctx.fillStyle = across;
    ctx.fillRect(-beamWidth, 0, beamWidth * 2, rayH);
    ctx.restore();
  }
  ctx.globalCompositeOperation = 'destination-out';
  const depthFade = ctx.createLinearGradient(0, h * 0.24, 0, h * 0.92);
  depthFade.addColorStop(0, 'rgba(0, 0, 0, 0)');
  depthFade.addColorStop(1, 'rgba(0, 0, 0, 1)');
  ctx.fillStyle = depthFade;
  ctx.fillRect(0, h * 0.24, w, h * 0.76);
  ctx.globalCompositeOperation = 'screen';

  // 3. Flowing dual-layer underwater caustic shimmer mesh across upper & mid ocean
  const ribbonRows = mobile ? 4 : 6;
  for (let r = 0; r < ribbonRows; r++) {
    const yBase = h * (0.06 + r * 0.115);
    const ribbonAlpha = (0.11 - r * 0.014) * opacity;
    ctx.strokeStyle =
      r % 2 === 0
        ? `rgba(216, 252, 255, ${ribbonAlpha.toFixed(4)})`
        : `rgba(148, 236, 255, ${(ribbonAlpha * 0.85).toFixed(4)})`;
    ctx.lineWidth = Math.max(2.2, 5.2 - r * 0.5);
    ctx.lineCap = 'round';
    ctx.beginPath();
    const steps = 16;
    for (let s = 0; s <= steps; s++) {
      const px = (w * s) / steps;
      const py =
        yBase +
        Math.sin(s * 0.85 + t * (0.62 + r * 0.11) + r * 1.9) * (14 + r * 3) +
        Math.cos(s * 1.55 - t * 0.42 + r) * 8;
      if (s === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  // 4. Rich multi-size rising sunlit underwater bubbles (small micro-bubbles + larger crystal bubbles)
  ctx.globalCompositeOperation = 'source-over';
  const moteCount = mobile ? 26 : 48;
  for (let m = 0; m < moteCount; m++) {
    const sx = seed(m * 19 + 3);
    const sy = seed(m * 19 + 7);
    const isMedium = m % 5 === 0;
    const sp = isMedium ? 14 + seed(m * 19 + 11) * 14 : 18 + seed(m * 19 + 11) * 22;
    const rad = isMedium
      ? 5.5 + seed(m * 19 + 13) * 7.5
      : 1.6 + seed(m * 19 + 13) * 3.0;
    const span = h + 80;
    const y = span - ((sy * span + t * sp) % span) - 40;
    const x = sx * w + Math.sin(t * (0.65 + sx * 0.6) + m * 1.7) * (isMedium ? 22 : 14);
    const edgeFade = smooth(0, 90, y) * (1 - smooth(h - 90, h, y));
    const a = (isMedium ? 0.48 : 0.34 + 0.34 * seed(m * 19 + 17)) * edgeFade * opacity;
    if (a <= 0.01) continue;
    ctx.globalAlpha = a;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fillStyle = isMedium ? 'rgba(180, 244, 255, 0.14)' : 'rgba(196, 246, 255, 0.28)';
    ctx.fill();
    ctx.strokeStyle = isMedium ? 'rgba(232, 253, 255, 0.72)' : 'rgba(236, 253, 255, 0.66)';
    ctx.lineWidth = isMedium ? 1.05 : 0.75;
    ctx.stroke();
    if (rad > 2.2) {
      ctx.beginPath();
      ctx.arc(x - rad * 0.32, y - rad * 0.34, rad * 0.26, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
    }
  }
  ctx.restore();
}

// Cache sharp and underwater thumbnails across client-side navigation.
type Tiles = { clear: HTMLCanvasElement; soft: HTMLCanvasElement };
const sprites = new Map<Botanical, Tiles>();
async function prepareSprite(kind: Botanical) {
  if (sprites.has(kind)) return;
  const image = new Image();
  image.src = botanicalUrl(kind);
  try {
    await image.decode();
  } catch {
    return;
  }
  if (sprites.has(kind)) return;
  const clear = document.createElement('canvas');
  const soft = document.createElement('canvas');
  clear.width = clear.height = soft.width = soft.height = 160;
  const paint = clear.getContext('2d');
  const diffuse = soft.getContext('2d');
  if (!paint || !diffuse) return;
  paint.imageSmoothingQuality = 'high';
  paint.filter = 'saturate(84%)';
  paint.drawImage(image, 0, 0, 160, 160);
  diffuse.filter = 'blur(4px)';
  diffuse.drawImage(clear, 0, 0);
  sprites.set(kind, { clear, soft });
}

export function YuzuInteractiveBackdrop() {
  const bridge = useDiveBridge();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { scatterSignal, surfacingId } = useCardTransition();
  const field = useRef<Field | null>(null);
  const lastHandledScatterIdRef = useRef(scatterSignal?.id ?? 0);
  const lastEmerge = useRef(surfacingId);
  useEffect(() => {
    const canvas = canvasRef.current!;
    if (typeof ResizeObserver === 'undefined') return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)');
    let w = 0,
      h = 0,
      active = false,
      disposed = false,
      previous = 0;
    let leaving = 0;
    let stop: (() => void) | undefined;
    let captions: { top: number; bottom: number }[] = [];
    let ripples: Ripple[] = [];
    const pointer = { x: -999, y: -999, time: 0, ripple: 0 };
    const makeField = () => {
      const mobile = w < 768;
      const plants = plantCount(mobile);
      const cols = mobile ? 3 : 7;
      const rows = Math.ceil(plants / cols);
      const top = mobile ? 94 : 84;
      // Keep a few silhouettes under the navbar even on a long, stacked mobile gallery.
      const crown: [number, number][] = mobile
        ? [
            [0.055, 0],
            [0.46, 2],
            [0.926, 0],
          ]
        : [
            [0.065, 30],
            [0.2, 1],
            [0.335, 8],
            [0.45, 23],
            [0.59, 2],
            [0.735, 6],
            [0.93, 41],
          ];
      const palette: Botanical[] = [
        'leaf',
        'slice',
        'blossom',
        'whole',
        'leaf',
        'blossom',
        'slice',
        'leaf',
      ];
      return Array.from({ length: plants }, (_, i) => {
        const row = Math.floor(i / cols);
        const angle = seed(i * 7 + 2) * 6.28;
        const x =
          row === 0
            ? w * (crown[i]![0] + (seed(i * 7) - 0.5) * 0.025)
            : (w * ((i % cols) + 0.14 + seed(i * 7) * 0.72)) / cols;
        const y =
          row === 0
            ? top + crown[i]![1] + seed(i * 7 + 1) * (mobile ? 3 : 8)
            : top + ((h - top) * (row + 0.18 + seed(i * 7 + 1) * 0.64)) / rows;
        const kind = palette[i % palette.length]!;
        return {
          kind,
          x,
          y,
          homeX: x,
          homeY: y,
          vx: 0,
          vy: 0,
          spin: 0,
          angle,
          homeAngle: angle,
          surfaceP: 0.915 + 0.07 * ((i * 13) % plants) / (plants - 1),
          phase: i * 2.41,
          alpha: 0.58 + seed(i * 7 + 3) * 0.24,
          born: -1,
          splashed: true,
          size: (mobile ? 22 : 30) + seed(i * 7 + 4) * (mobile ? 21 : 36),
        };
      });
    };
    let items: ReturnType<typeof makeField> = [];
    let progress = 0;
    function syncSurface() {
      const { p, mode } = bridge.current;
      const instant = reduce.matches || mode === 'reduced' ||
        (mode === 'direct' && progress < 0.985);
      const submerged = progress < 0.89 && p < 0.89;
      progress = p;
      if (submerged && !instant) return;
      const now = performance.now();
      for (const a of items) {
        if (instant || (a.born < 0 && (mode === 'return' || mode === 'direct'))) {
          a.born = 0;
          a.splashed = true;
        } else if (a.born < 0 && p >= a.surfaceP) {
          a.born = now;
          a.splashed = false;
        } else if (a.born >= 0 && p < Math.max(0.89, a.surfaceP - 0.03)) {
          a.born = -1;
          a.x = a.homeX;
          a.y = a.homeY;
          a.angle = a.homeAngle;
          a.vx = a.vy = a.spin = 0;
        }
      }
      if (instant || p < 0.89) {
        ripples = [];
        leave();
      }
    }
    function schedule() {
      stop?.();
      if (!active || disposed) return;
      if (reduce.matches) draw(performance.now());
      else stop = onFrame(draw);
    }
    function resize() {
      const width = canvas.clientWidth,
        height = canvas.clientHeight;
      if (!width || !height) return;
      const top = canvas.getBoundingClientRect().top;
      if (width === w && height === h) return;
      const dpr = Math.min(1.5, devicePixelRatio);
      const oldW = w,
        oldH = h;
      w = width;
      h = height;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      captions = Array.from(canvas.closest('.gallery-sticky')!.querySelectorAll('.mobile-outcome')).map(
        (node) => {
          const rect = node.getBoundingClientRect();
          return { top: rect.top - top - 20, bottom: rect.bottom - top + 20 };
        },
      );
      if (!oldW || oldW < 768 !== w < 768 || Math.abs(oldH - h) > h * 0.24) items = makeField();
      else
        for (const a of items) {
          a.x *= w / oldW;
          a.homeX *= w / oldW;
          a.y *= h / oldH;
          a.homeY *= h / oldH;
        }
      syncSurface();
      schedule();
    }
    resize();
    const unsubscribe = bridge.subscribe(syncSurface);
    field.current = {
      scatter(signal) {
        if (reduce.matches) return;
        const rect = canvas.getBoundingClientRect();
        leaving = performance.now();
        ripples = [];
        for (const a of items) {
          const dx = a.x + rect.left - signal.cx,
            dy = a.y + rect.top - signal.cy;
          const k = (8 + seed(a.phase) * 10) / Math.max(1, Math.hypot(dx, dy));
          a.vx = dx * k;
          a.vy = dy * k;
        }
      },
      emerge() {
        leaving = 0;
        ripples = [];
        const now = performance.now();
        for (const a of items) {
          a.born = reduce.matches ? 0 : emergeAt(now, seed(a.phase));
          a.splashed = false;
          a.vx = a.vy = 0;
          a.x = a.homeX;
          a.y = a.homeY;
        }
        schedule();
      },
    };
    void Promise.all(kinds.map(prepareSprite)).then(schedule);

    function move(e: PointerEvent) {
      if (!active || reduce.matches || progress < 0.915 || e.pointerType === 'touch') return;
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left,
        y = e.clientY - rect.top,
        now = performance.now();
      const speed = Math.hypot(x - pointer.x, y - pointer.y) / Math.max(1, now - pointer.time);
      if (pointer.time && speed > 0.26 && now - pointer.ripple >= 110 && y > 0 && y < rect.height) {
        ripples.push({ x, y, start: now });
        pointer.ripple = now;
      }
      pointer.x = x;
      pointer.y = y;
      pointer.time = now;
    }
    function leave() {
      pointer.x = pointer.y = -999;
      pointer.time = 0;
    }
    function draw(now: number) {
      if (!ctx || !active || disposed) return;
      const still = reduce.matches;
      const dt = still ? 0 : Math.min(2, (now - previous) / 16.667);
      previous = now;
      const t = still ? 0 : now * 0.001;
      const exit = leaving ? 1 - clamp((now - leaving) / 420) : 1;
      ctx.clearRect(0, 0, w, h);
      // When CorridorStage WebGL sunlit ocean is live behind #gallery, keep 2D atmosphere ultra-light
      // so we don't draw straight 2D wave lines on top of the organic WebGL caustics!
      const glOceanLive =
        document.querySelector('.summer-stage')?.getAttribute('data-webgl') === 'true';
      const atmoOpacity = glOceanLive ? 0 : (still ? 1 : smooth(0.84, 0.915, progress)) * exit;
      drawAtmosphere(ctx, w, h, t, atmoOpacity, w < 768);
      for (let i = 0; i < items.length; i++) {
        const a = items[i]!;
        if (!still && a.born < 0) continue;
        const f = still || !a.born ? 1 : clamp((now - a.born) / 480);
        const depth = still ? 1 : smooth(Math.max(0.89, a.surfaceP - 0.03), a.surfaceP, progress);
        const visibility = smooth(0, 0.54, f) * depth * exit;
        if (!visibility) continue;
        const dx = a.x - pointer.x,
          dy = a.y - pointer.y;
        const dist = Math.max(1, Math.hypot(dx, dy));
        if (!leaving) {
          const wave = Math.sin(t * (i % 2 ? 0.34 : 0.21) + a.phase);
          const nearTitle = w < 768 && i < 3;
          const k = dist < 165 ? (1.8 * (1 - dist / 165) ** 2) / (1 + (dist / 70) ** 2) : 0;
          a.vx += ((a.homeX + wave * (nearTitle ? 9 : 19) - a.x) * 0.002 + (k * dx) / dist) * dt;
          a.vy +=
            ((a.homeY + Math.cos(t * 0.26 + a.phase) * (nearTitle ? 7 : 16) - a.y) * 0.002 +
              (k * dy) / dist) *
            dt;
          a.spin = (a.spin + k * 0.003 * dt) * 0.946 ** dt;
          a.vx *= 0.922 ** dt;
          a.vy *= 0.922 ** dt;
        }
        a.x += a.vx * dt;
        a.y += a.vy * dt;
        a.angle += (Math.sin(a.phase) * 0.0015 + a.spin) * dt;
        const rise = Math.min(f, depth);
        const y = a.y + 24 * (1 - rise) ** 2;
        const radius = a.size * (0.34 + 0.75 * smooth(0, 0.62, rise) - 0.09 * smooth(0.62, 1, rise));
        const image = sprites.get(a.kind);
        if (!image) continue;
        if (!a.splashed && f > 0.15 && !still) {
          ripples.push({ x: a.x, y: a.y, start: now, plant: i });
          a.splashed = true;
        }
        ctx.save();
        ctx.translate(a.x, y);
        ctx.rotate(a.angle + 0.34 * Math.sin(a.phase) * (1 - rise) ** 2);
        const atCaption =
          captions.some((box) => y > box.top && y < box.bottom) ||
          (w < 768 && y < 200 && a.x > 12 && a.x < w * 0.82);
        ctx.globalAlpha =
          visibility * a.alpha * (atCaption ? 0.12 : 0.46 + 0.54 * clamp((y - 148) / 88));
        const alpha = ctx.globalAlpha;
        const clarity = smooth(0.22, 0.85, rise);
        if (clarity < 1) {
          ctx.globalAlpha = alpha * (1 - clarity);
          ctx.drawImage(image.soft, -radius / 2, -radius / 2, radius, radius);
        }
        ctx.globalAlpha = alpha * clarity;
        ctx.drawImage(image.clear, -radius / 2, -radius / 2, radius, radius);
        ctx.restore();
      }
      ripples = ripples.filter((r) =>
        now - r.start < 850 && (r.plant === undefined || (items[r.plant]?.born ?? -1) >= 0),
      );
      for (const r of ripples) {
        const small = r.plant !== undefined;
        splash(ctx, r, now - r.start, exit * 0.86);
        for (let j = 0; j < 2; j++) {
          const f = clamp((now - r.start - j * 104) / 730);
          if (!f || f === 1) continue;
          ctx.globalAlpha = (1 - f) * (small ? 0.38 : 0.68) * exit;
          ctx.strokeStyle = j ? '#f0fbff' : '#8be6fb';
          ctx.lineWidth = small ? 0.85 : j ? 1.8 : 1.2;
          ctx.beginPath();
          ctx.arc(r.x, r.y, small ? 6 + 38 * f : 10 + 95 * f, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
      if (!exit) stop?.();
    }
    const io = new IntersectionObserver(([entry]) => {
      active = !!entry?.isIntersecting;
      schedule();
    });
    const ro = new ResizeObserver(resize);
    io.observe(canvas);
    ro.observe(canvas);
    const passage = document.querySelector('.passage');
    if (passage) ro.observe(passage);
    reduce.addEventListener('change', schedule);
    window.addEventListener('pointermove', move, { passive: true });
    document.addEventListener('pointerleave', leave);
    return () => {
      disposed = true;
      unsubscribe();
      field.current = null;
      io.disconnect();
      ro.disconnect();
      stop?.();
      reduce.removeEventListener('change', schedule);
      window.removeEventListener('pointermove', move);
      document.removeEventListener('pointerleave', leave);
    };
  }, [bridge]);
  useEffect(() => {
    if (scatterSignal && freshScatter(scatterSignal.id, lastHandledScatterIdRef.current)) {
      lastHandledScatterIdRef.current = scatterSignal.id;
      field.current?.scatter(scatterSignal);
    }
  }, [scatterSignal]);
  useEffect(() => {
    if (lastEmerge.current === surfacingId) return;
    lastEmerge.current = surfacingId;
    field.current?.emerge();
  }, [surfacingId]);

  return (
    <canvas
      ref={canvasRef}
      data-testid="yuzu-interactive-backdrop"
      data-demo-mode="ripple-pond"
      className="pointer-events-none absolute inset-0 h-full w-full"
      aria-hidden="true"
      style={{ maskImage: mask, WebkitMaskImage: mask }}
    />
  );
}
