'use client';

import React, { useRef, useState } from 'react';
import Link from 'next/link';
import { motion, useMotionValue, useSpring } from 'framer-motion';
import { ArrowUpRight } from 'lucide-react';
import {
  STATUS_LABELS,
  WEIGHT_LABELS,
  type ProjectMeta,
} from '@/content/schema';
import type { HeightTier } from '@/content/layout';
import { getThemePreset, hexToSoftRgba } from '@/content/themes';
import { useCardTransition } from '@/components/shell/TransitionProvider';
import { ProjectArtwork } from './ProjectArtwork';

interface MagneticBentoCardProps {
  project: ProjectMeta;
  colSpanDesktop: number;
  heightTier: HeightTier;
}

const COL_SPAN_CLASS: Record<number, string> = {
  3: 'lg:col-span-3',
  4: 'lg:col-span-4',
  5: 'lg:col-span-5',
  6: 'lg:col-span-6',
  7: 'lg:col-span-7',
  8: 'lg:col-span-8',
  12: 'lg:col-span-12',
};

const HEIGHT_CLASS: Record<HeightTier, string> = {
  tall: 'min-h-[360px] lg:min-h-[410px]',
  medium: 'min-h-[300px] lg:min-h-[325px]',
  compact: 'min-h-[255px] lg:min-h-[270px]',
};

export function MagneticBentoCard({
  project,
  colSpanDesktop,
  heightTier,
}: MagneticBentoCardProps) {
  const cardRef = useRef<HTMLElement | null>(null);
  const { startCardTransition } = useCardTransition();
  const [spotlight, setSpotlight] = useState({ x: 50, y: 50, active: false });

  const rawRotateX = useMotionValue(0);
  const rawRotateY = useMotionValue(0);
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);

  const rotateX = useSpring(rawRotateX, { stiffness: 220, damping: 24 });
  const rotateY = useSpring(rawRotateY, { stiffness: 220, damping: 24 });
  const x = useSpring(rawX, { stiffness: 220, damping: 24 });
  const y = useSpring(rawY, { stiffness: 220, damping: 24 });

  const preset = getThemePreset(project.theme);
  const href = `/projects/${project.slug}`;
  const isFlagship = project.weight === 'L';

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType !== 'mouse') return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    const rect = cardRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;

    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    const nx = px * 2 - 1;
    const ny = py * 2 - 1;

    rawRotateY.set(nx * 3.2);
    rawRotateX.set(-ny * 3.2);
    rawX.set(nx * 4.5);
    rawY.set(ny * 4.5);
    setSpotlight({ x: Math.round(px * 100), y: Math.round(py * 100), active: true });
  };

  const handlePointerLeave = () => {
    rawRotateX.set(0);
    rawRotateY.set(0);
    rawX.set(0);
    rawY.set(0);
    setSpotlight((prev) => ({ ...prev, active: false }));
  };

  const handleNavigate = (e: React.MouseEvent<HTMLAnchorElement>) => {
    // 保留中键 / Cmd / Ctrl 新标签打开原语义
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    e.preventDefault();
    const rect = cardRef.current?.getBoundingClientRect() ?? {
      top: 120,
      left: 80,
      width: 420,
      height: 320,
    };

    startCardTransition({
      href,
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
  };

  const spanClass = COL_SPAN_CLASS[colSpanDesktop] ?? 'lg:col-span-6';
  const heightClass = HEIGHT_CLASS[heightTier];
  const mdSpanClass = isFlagship ? 'md:col-span-2' : 'md:col-span-1';

  return (
    <motion.article
      ref={cardRef}
      data-testid={`bento-card-${project.slug}`}
      data-weight={project.weight}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      whileTap={{ scale: 0.988 }}
      style={{
        rotateX,
        rotateY,
        x,
        y,
        transformPerspective: 1000,
      }}
      className={`group relative flex flex-col justify-between overflow-hidden rounded-[26px] border border-[rgba(20,28,23,0.11)] bg-white/84 p-5 shadow-[0_12px_36px_rgba(20,28,23,0.05)] backdrop-blur-sm transition-[border-color,box-shadow] duration-300 hover:border-[rgba(20,28,23,0.24)] hover:shadow-[0_18px_48px_rgba(20,28,23,0.10)] sm:p-6 ${mdSpanClass} ${spanClass} ${heightClass}`}
    >
      {/* 指针跟随柚光 / 项目色折射高光层 */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-300"
        style={{
          opacity: spotlight.active ? 1 : 0,
          background: `radial-gradient(360px circle at ${spotlight.x}% ${spotlight.y}%, ${hexToSoftRgba(project.accentColor, 0.14)}, transparent 65%)`,
        }}
      />

      {/* 整卡可点击且支持键盘 Tab 聚焦的主链接 */}
      <Link
        href={href}
        onClick={handleNavigate}
        aria-label={`查看 ${project.title} 完整案例`}
        className="absolute inset-0 z-10 rounded-[26px]"
      />

      <div className="relative z-0 flex flex-1 flex-col justify-between gap-4 pointer-events-none">
        {/* 顶部元数据栏 */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="font-mono-tech text-xs font-semibold text-[#141c17]">
              {project.indexLabel}
            </span>
            <span
              className="rounded-full px-2.5 py-0.5 text-[11px] font-medium"
              style={{
                backgroundColor: hexToSoftRgba(project.accentColor, 0.13),
                color: project.theme === 'obsidian-terminal' ? '#15803d' : project.accentColor,
              }}
            >
              {WEIGHT_LABELS[project.weight]}
            </span>
          </div>

          <span className="inline-flex items-center gap-1.5 text-[11px] font-mono-tech text-[#4a564e]">
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: project.accentColor }}
            />
            {STATUS_LABELS[project.status]}
          </span>
        </div>

        {/* 视觉封面（矢量几何图元或真实图片，杜绝 Emoji） */}
        <ProjectArtwork
          title={project.title}
          theme={project.theme}
          accentColor={project.accentColor}
          pattern={project.artworkPattern}
          cover={project.cover}
          compact={!isFlagship && heightTier === 'compact'}
        />

        {/* 核心标题、标签与 1 句成果 */}
        <div className="space-y-2.5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3
                className={`font-display font-semibold leading-snug tracking-tight text-[#141c17] line-clamp-2 ${
                  isFlagship ? 'text-2xl sm:text-3xl' : 'text-xl sm:text-2xl'
                }`}
              >
                {project.title}
              </h3>
              {project.subtitle && (
                <p className="mt-1 text-xs text-[#4a564e] line-clamp-1">{project.subtitle}</p>
              )}
            </div>
            <span
              aria-hidden="true"
              className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[rgba(20,28,23,0.12)] bg-[#f6f5f0] text-[#141c17] transition-all duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:border-transparent group-hover:bg-[#141c17] group-hover:text-[#d9ea4e]"
            >
              <ArrowUpRight className="h-4 w-4" />
            </span>
          </div>

          <p className="text-sm leading-relaxed text-[#2d3831] line-clamp-2">
            {project.outcome}
          </p>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[rgba(20,28,23,0.08)]">
            <div className="flex flex-wrap gap-1.5">
              {project.tags.slice(0, 3).map((tag) => (
                <span
                  key={tag}
                  className="rounded-md bg-[#eceae0] px-2 py-0.5 text-[11px] font-medium text-[#46534a]"
                >
                  {tag}
                </span>
              ))}
            </div>
            <span className="font-mono-tech text-[11px] text-[#4a564e]">
              {project.period}
            </span>
          </div>
        </div>
      </div>
    </motion.article>
  );
}
