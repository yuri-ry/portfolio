'use client';

import React, { useEffect } from 'react';
import Lenis from 'lenis';
import { onFrame } from './frameLoop';
import { useShell } from './ShellProvider';

export function SmoothScrollProvider({ children }: { children: React.ReactNode }) {
  const { registerScrollController } = useShell();

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const desktopFineQuery = window.matchMedia('(min-width: 768px) and (pointer: fine)');
    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

    let lenis: Lenis | null = null;
    let unsubscribe: (() => void) | undefined;

    const teardown = () => {
      unsubscribe?.();
      unsubscribe = undefined;
      if (lenis) {
        lenis.destroy();
        lenis = null;
      }
      registerScrollController(null);
    };

    const setup = () => {
      teardown();
      const shouldEnableLenis = desktopFineQuery.matches && !reducedMotionQuery.matches;
      if (!shouldEnableLenis) {
        registerScrollController({
          scrollToElement: (el, immediate) => {
            el.scrollIntoView({
              behavior: immediate || reducedMotionQuery.matches ? 'instant' : 'smooth',
              block: 'start',
            });
          },
          scrollToTop: (immediate) => {
            window.scrollTo({
              top: 0,
              behavior: immediate || reducedMotionQuery.matches ? 'instant' : 'smooth',
            });
          },
        });
        return;
      }

      lenis = new Lenis({
        autoRaf: false,
        lerp: 0.155,
        smoothWheel: true,
        touchMultiplier: 1,
      });

      unsubscribe = onFrame((time) => lenis?.raf(time), 'scroll');

      registerScrollController({
        scrollToElement: (el, immediate) => {
          lenis?.scrollTo(el, { immediate: Boolean(immediate), duration: 0.64 });
        },
        scrollToTop: (immediate) => {
          lenis?.scrollTo(0, { immediate: Boolean(immediate), duration: 0.8 });
        },
      });
    };

    setup();
    desktopFineQuery.addEventListener('change', setup);
    reducedMotionQuery.addEventListener('change', setup);

    return () => {
      desktopFineQuery.removeEventListener('change', setup);
      reducedMotionQuery.removeEventListener('change', setup);
      teardown();
    };
  }, [registerScrollController]);

  return <>{children}</>;
}
