'use client';

import React, { useEffect, useRef } from 'react';
import type { ProjectMeta } from '@/content/schema';
import { siteConfig } from '@/lib/siteConfig';
import { useShell } from '@/components/shell/ShellProvider';
import { useCardTransition } from '@/components/shell/TransitionProvider';
import { useDiveBridge } from '@/components/corridor/DiveBridgeContext';
import { GALLERY_INTERACTIVE_P, galleryChromeReveal } from '@/components/corridor/timeline';
import { LiquidBubblePool } from './LiquidBubblePool';
import { YuzuInteractiveBackdrop } from './YuzuInteractiveBackdrop';

interface BentoGalleryProps {
  projects: ProjectMeta[];
}

export function BentoGallery({ projects }: BentoGalleryProps) {
  const { openAbout } = useShell();
  const { state: transitionState } = useCardTransition();
  const bridge = useDiveBridge();

  const contentShellRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLDivElement>(null);
  const footerRef = useRef<HTMLElement>(null);
  const transitionPhaseRef = useRef(transitionState.phase);
  transitionPhaseRef.current = transitionState.phase;

  useEffect(() => {
    const apply = () => {
      const snap = bridge.current;
      const inTransition =
        transitionPhaseRef.current === 'entering' ||
        transitionPhaseRef.current === 'returning' ||
        transitionPhaseRef.current === 'return-settling';
      const settled = inTransition || snap.settled;
      const effectiveP = settled ? 1 : snap.p;
      const visible = settled || snap.reveal > 0;
      const interactive = settled || effectiveP >= GALLERY_INTERACTIVE_P;
      const chromeT = galleryChromeReveal(effectiveP);

      const shell = contentShellRef.current;
      if (shell) {
        shell.inert = !interactive;
        shell.style.pointerEvents = interactive ? '' : 'none';
        shell.style.visibility = visible ? 'visible' : 'hidden';
        shell.dataset.diveSettled = String(settled);
      }

      const header = headerRef.current;
      if (header) {
        header.style.opacity = String(chromeT);
        header.style.transform =
          chromeT >= 1 ? 'none' : `translate3d(0, ${((1 - chromeT) * 18).toFixed(2)}px, 0)`;
      }

      const footer = footerRef.current;
      if (footer) {
        footer.style.opacity = String(chromeT);
        footer.style.transform =
          chromeT >= 1 ? 'none' : `translate3d(0, ${((1 - chromeT) * 14).toFixed(2)}px, 0)`;
      }
    };

    apply();
    return bridge.subscribe(apply);
  }, [bridge, transitionState.phase]);

  return (
    <section
      id="gallery"
      data-testid="bento-gallery"
      data-surface-tone="dark"
      className="gallery-section w-full bg-transparent text-[#f4fbff]"
    >
      <div className="gallery-runway">
        <div className="gallery-sticky relative min-h-screen w-full pt-20 pb-20 sm:pt-24 sm:pb-24">
          <div className="pointer-events-none absolute inset-0" aria-hidden="true">
            <YuzuInteractiveBackdrop />
          </div>

          <div
            ref={contentShellRef}
            data-testid="gallery-content-shell"
            className="relative z-10 mx-auto max-w-6xl px-4 sm:px-6 lg:px-8"
          >
            <div
              ref={headerRef}
              className="flex flex-col items-center justify-center pb-3 text-center"
            >
              <h2
                data-testid="gallery-guiding-line"
                className="font-display text-lg font-medium tracking-[0.06em] text-[#f5fcff]/94 sm:text-xl md:text-[22px] drop-shadow-[0_2px_18px_rgba(4,34,62,0.42)]"
              >
                {siteConfig.gallery.heading}
              </h2>
              {siteConfig.gallery.lead ? (
                <p className="mt-1.5 text-xs tracking-wide text-[#ccecff]/85 sm:text-sm">
                  {siteConfig.gallery.lead}
                </p>
              ) : null}
            </div>

            {projects.length > 0 ? (
              <LiquidBubblePool projects={projects} />
            ) : (
              <div
                data-testid="gallery-empty-state"
                className="mt-12 flex flex-col items-center justify-center rounded-3xl border border-dashed border-white/25 bg-[#083c66]/55 px-6 py-16 text-center backdrop-blur-md"
              >
                <p className="font-display text-lg font-medium text-[#f4fbff]">暂无作品</p>
              </div>
            )}

            <footer
              ref={footerRef}
              className="mt-12 flex flex-col items-start justify-between gap-4 border-t border-white/14 pt-6 text-xs text-[#bce5fc] sm:flex-row sm:items-center"
            >
              <p>
                {siteConfig.realName}（{siteConfig.brandName}） · 个人作品集
              </p>
              <button
                type="button"
                onClick={(e) => openAbout({ focusSection: 'default', triggerEl: e.currentTarget })}
                className="inline-flex min-h-[44px] items-center text-xs font-medium text-[#fff9dc] underline underline-offset-4 hover:opacity-80 cursor-pointer"
              >
                关于我与简历
              </button>
            </footer>
          </div>
        </div>
        <div className="gallery-tail-spacer" aria-hidden="true" />
      </div>
    </section>
  );
}
