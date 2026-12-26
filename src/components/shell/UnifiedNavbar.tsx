'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowDownRight, ArrowLeft } from 'lucide-react';
import { siteConfig } from '@/lib/siteConfig';
import { withBasePath } from '@/lib/basePath';
import type { ProjectMeta } from '@/content/schema';
import { getThemePreset } from '@/content/themes';
import { useCardTransition } from './TransitionProvider';
import { useShell } from './ShellProvider';

type Entry = Pick<ProjectMeta, 'title' | 'slug' | 'theme' | 'indexLabel' | 'accentColor'>;

const HOME_NAV_REVEAL_DELAY_MS = 1450;

function BackToGalleryPill({ project, isDark }: { project: Entry; isDark: boolean }) {
  const { startReturnToGallery } = useCardTransition();
  return (
    <Link
      href="/#gallery"
      data-testid="detail-back-pill"
      className={`group inline-flex min-h-[42px] shrink-0 cursor-pointer items-center gap-2 rounded-full border px-4 py-1.5 text-[13px] font-semibold tracking-wide transition-all duration-200 ${
        isDark
          ? 'border-white/24 bg-white/14 text-[#f8fafc] shadow-[0_6px_22px_rgba(0,0,0,0.34)] hover:bg-white/22 hover:-translate-x-0.5'
          : 'border-[#141c17]/18 bg-[#141c17] text-[#f9f8f3] shadow-[0_6px_20px_rgba(20,28,23,0.18)] hover:bg-[#243228] hover:-translate-x-0.5'
      }`}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        e.preventDefault();
        startReturnToGallery({
          slug: project.slug,
          bgColor: getThemePreset(project.theme).bg,
          accentColor: project.accentColor,
        });
      }}
    >
      <ArrowLeft
        size={15}
        className="transition-transform duration-200 group-hover:-translate-x-0.5"
        aria-hidden="true"
      />
      <span>返回展厅</span>
    </Link>
  );
}

export function UnifiedNavbar({ projects }: { projects?: Entry[] }) {
  const { navTone, openAbout, jumpToGallery } = useShell();
  const pathname = usePathname();
  const isHome = pathname === '/' || pathname === '';
  const project = projects?.find((p) => p.slug === pathname.split('/')[2]);

  // On initial homepage hero landing (top of page, no #gallery hash), stay tucked off-screen
  // briefly so the summer coast opens unobstructed, then glide down smoothly on GPU compositor.
  const [revealed, setRevealed] = useState<boolean>(!isHome);

  useEffect(() => {
    if (!isHome) {
      setRevealed(true);
      return;
    }

    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const startsPastHero =
      typeof window !== 'undefined' &&
      (window.scrollY > 36 || window.location.hash === '#gallery');

    if (reducedMotion || startsPastHero) {
      setRevealed(true);
      return;
    }

    setRevealed(false);
    let done = false;
    const show = () => {
      if (done) return;
      done = true;
      setRevealed(true);
    };

    const timer = window.setTimeout(show, HOME_NAV_REVEAL_DELAY_MS);
    const onScroll = () => {
      if (window.scrollY > 28) show();
    };
    const onPointerMove = (e: PointerEvent) => {
      if (e.clientY < 76) show();
    };
    const onFocusIn = () => show();

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('focusin', onFocusIn);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('focusin', onFocusIn);
    };
  }, [isHome]);

  const isDark = project
    ? getThemePreset(project.theme).isDark
    : navTone === 'dark';

  // Airier, higher-transparency liquid glass so the sky/ocean artwork breathes underneath
  const barClasses = project
    ? isDark
      ? 'bg-[#0e1217]/58 border-white/14 text-[#f4f6f9] shadow-[0_8px_28px_rgba(0,0,0,0.32)]'
      : 'bg-[#ffffff]/58 border-[#141c17]/12 text-[#162018] shadow-[0_8px_26px_rgba(18,28,22,0.08)]'
    : isDark
      ? 'bg-[#072b4a]/34 border-white/18 text-[#f2fbff] shadow-[0_8px_28px_rgba(3,24,48,0.22)]'
      : 'bg-[#fffef8]/36 border-white/48 text-[#1d2e17] shadow-[0_8px_28px_rgba(14,54,96,0.08)]';

  const linkClasses = isDark
    ? 'text-[#eaf5ff]/88 hover:text-white'
    : 'text-[#283c1d]/90 hover:text-[#14200e]';

  return (
    <header
      data-testid="unified-navbar"
      data-surface-tone={isDark ? 'dark' : 'light'}
      data-nav-revealed={String(revealed)}
      className={`pointer-events-none fixed top-0 left-0 right-0 z-40 px-3 pt-2.5 sm:px-6 sm:pt-3.5 transition-[transform,opacity] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${
        revealed ? 'translate-y-0 opacity-100' : '-translate-y-[135%] opacity-0'
      }`}
    >
      <nav
        aria-label="主导航"
        className={`mx-auto flex max-w-6xl items-center justify-between gap-2 rounded-full border px-2 py-1 backdrop-blur-xl backdrop-saturate-150 transition-colors duration-300 sm:px-4 ${
          revealed ? 'pointer-events-auto' : 'pointer-events-none'
        } ${barClasses}`}
      >
        {project ? (
          <BackToGalleryPill project={project} isDark={isDark} />
        ) : (
          <Link
            href="/"
            onClick={(e) => {
              if (isHome && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
                e.preventDefault();
                history.replaceState(history.state, '', location.pathname);
                window.scrollTo({ top: 0, behavior: 'instant' });
              }
            }}
            className="inline-flex min-h-[40px] items-center gap-1.5 pl-1.5 sm:gap-2.5 text-sm tracking-tight transition-opacity hover:opacity-80"
          >
            <span
              aria-hidden="true"
              className="brand-orb"
              style={{
                background:
                  'radial-gradient(circle at 35% 35%, #fff9c8 0%, #f1cf4c 58%, #9db62d 100%)',
                boxShadow: '0 0 10px rgba(235, 198, 56, 0.5)',
              }}
            />
            <span className="font-display text-base font-semibold leading-none">
              {siteConfig.brandName}
            </span>
            <span
              className={`hidden text-[11px] min-[375px]:inline sm:text-xs ${
                isDark ? 'text-[#d2ecff]/78' : 'text-[#394d29]/80'
              }`}
            >
              {siteConfig.realName}
            </span>
          </Link>
        )}

        <div className="flex items-center gap-1 sm:gap-2.5">
          {!project && (
            <button
              type="button"
              onClick={jumpToGallery}
              className={`inline-flex min-h-[40px] items-center gap-1 rounded-full px-3 sm:px-3.5 text-xs font-medium tracking-wide transition-all sm:text-[13px] cursor-pointer ${
                isDark
                  ? 'bg-[#fff7d4]/90 text-[#0c3c60] hover:bg-[#fff7d4]'
                  : 'bg-[#1f3412]/82 text-[#fffbe4] hover:bg-[#1f3412]'
              }`}
            >
              <span>{isHome ? '直达作品展厅' : '作品展厅'}</span>
              <ArrowDownRight className="h-3.5 w-3.5 opacity-85" aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            onClick={(e) => openAbout({ focusSection: 'default', triggerEl: e.currentTarget })}
            className={`inline-flex min-h-[40px] min-w-[40px] justify-center items-center px-2 text-xs font-medium tracking-wide transition-colors sm:text-[13px] cursor-pointer ${linkClasses}`}
          >
            关于
          </button>

          {siteConfig.about.hasResumeFile ? (
            <a
              href={withBasePath(siteConfig.about.resumePath)}
              target="_blank"
              rel="noopener noreferrer"
              className={`inline-flex min-h-[40px] min-w-[40px] justify-center items-center px-2 text-xs font-medium tracking-wide transition-colors sm:text-[13px] ${linkClasses}`}
            >
              简历
            </a>
          ) : (
            <button
              type="button"
              onClick={(e) => openAbout({ focusSection: 'resume', triggerEl: e.currentTarget })}
              className={`inline-flex min-h-[40px] min-w-[40px] justify-center items-center px-2 text-xs font-medium tracking-wide transition-colors sm:text-[13px] cursor-pointer ${linkClasses}`}
            >
              简历
            </button>
          )}
        </div>
      </nav>
    </header>
  );
}
