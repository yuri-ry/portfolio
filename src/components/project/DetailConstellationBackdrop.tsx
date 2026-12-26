'use client';

import { useEffect, useRef } from 'react';
import type { ProjectThemeId } from '@/content/schema';
import { onFrame } from '@/components/shell/frameLoop';

const palette: Record<ProjectThemeId, string> = {
  'citrus-editorial': 'rgb(132, 146, 44)',
  'obsidian-terminal': 'rgb(245, 168, 52)',
  'blueprint-lab': 'rgb(45, 92, 206)',
  'warm-paper': 'rgb(176, 102, 34)',
  'magazine-ivory': 'rgb(15, 118, 110)',
  'studio-slate': 'rgb(249, 115, 22)',
  'lab-mint': 'rgb(5, 150, 105)',
};

const halo = 180;
const reach = 115;
type Star = { x: number; y: number; vx: number; vy: number; radius: number; light: number };

function falloff(distance: number, radius: number) {
  const t = Math.min(1, (distance / radius) ** 2);
  return 1 - t * t * (3 - 2 * t);
}

function field(width: number, height: number, count: number): Star[] {
  let seed = 1886;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  return Array.from({ length: count }, () => {
    const angle = rand() * 2 * Math.PI;
    const speed = 4 + rand() * 6;
    return {
      x: rand() * width,
      y: rand() * height,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      radius: 0.6 + rand() * 0.5,
      light: 0,
    };
  });
}

export function DetailConstellationBackdrop({ theme }: { theme: ProjectThemeId }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const color = palette[theme];
  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)');
    const hover = matchMedia('(hover: hover) and (pointer: fine)');
    const pointer = { x: 0, y: 0, inside: false };
    const lit: Star[] = [];
    let stars: Star[] = [];
    let width = 0,
      height = 0,
      previous = 0,
      strength = 0;
    let stop: (() => void) | undefined;

    const draw = (now: number) => {
      const dt = previous ? Math.min(0.05, (now - previous) / 1000) : 0;
      previous = now;
      strength += ((pointer.inside ? 1 : 0) - strength) * (1 - Math.exp(-dt * 15));
      if (strength < 0.001) strength = 0;
      ctx.clearRect(0, 0, width, height);
      ctx.strokeStyle = color;
      ctx.lineWidth = 0.9;
      lit.length = 0;
      for (const star of stars) {
        // Integrate drift independently of the beam. Wrap off-screen, beyond the dot radius.
        star.x = ((star.x + star.vx * dt + width + 6) % (width + 4)) - 2;
        star.y = ((star.y + star.vy * dt + height + 6) % (height + 4)) - 2;
        star.light = strength * falloff(Math.hypot(star.x - pointer.x, star.y - pointer.y), halo);
        if (star.light > 0) lit.push(star);
      }

      const ambient = !hover.matches && !reduce.matches;
      const candidates = ambient ? stars : lit;
      const limit = ambient ? 34 : reach;
      for (let i = 1; i < candidates.length; i++) {
        const a = candidates[i]!;
        for (let j = 0; j < i; j++) {
          const b = candidates[j]!;
          const d2 = (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
          if (d2 >= limit * limit) continue;
          const weight = ambient ? 0.08 : 0.38 * Math.sqrt(a.light * b.light);
          ctx.globalAlpha = weight * falloff(Math.sqrt(d2), limit);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }
      for (const star of stars) {
        ctx.fillStyle = theme === 'citrus-editorial' && star.radius > 1 ? '#A58A28' : color;
        ctx.globalAlpha = 0.19 + (star.radius - 0.6) * 0.24 + star.light * 0.65;
        ctx.beginPath();
        ctx.arc(star.x, star.y, star.radius, 0, Math.PI * 2);
        ctx.fill();
      }
    };
    const mode = () => {
      stop?.();
      previous = strength = 0;
      pointer.inside = false;
      if (reduce.matches) draw(0);
      else stop = onFrame(draw);
    };
    const resize = () => {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      const ratio = Math.min(1.5, window.devicePixelRatio);
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      stars = field(width, height, width < 768 ? 64 : 150);
      mode();
    };
    const move = (e: PointerEvent) => {
      if (reduce.matches || !hover.matches || e.pointerType === 'touch') return;
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.inside = true;
    };
    const leave = () => {
      pointer.inside = false;
    };
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    reduce.addEventListener('change', mode);
    hover.addEventListener('change', mode);
    window.addEventListener('pointermove', move, { passive: true });
    document.addEventListener('pointerleave', leave);
    window.addEventListener('blur', leave);
    return () => {
      stop?.();
      ro.disconnect();
      reduce.removeEventListener('change', mode);
      hover.removeEventListener('change', mode);
      window.removeEventListener('pointermove', move);
      document.removeEventListener('pointerleave', leave);
      window.removeEventListener('blur', leave);
    };
  }, [color, theme]);

  return (
    <>
      <canvas
        ref={ref}
        aria-hidden="true"
        data-testid="detail-constellation"
        className="pointer-events-none fixed inset-0 z-0 h-full w-full"
      />
      <i aria-hidden="true" className="detail-meteor" style={{ color }} />
    </>
  );
}
