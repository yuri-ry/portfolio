'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useShell } from '@/components/shell/ShellProvider';
import { useCardTransition } from '@/components/shell/TransitionProvider';
import { onFrame } from '@/components/shell/frameLoop';
import { siteConfig } from '@/lib/siteConfig';
import { CorridorCssFallback } from './CorridorCssFallback';
import { useDiveBridge } from './DiveBridgeContext';
import type { TerraceGazeCanvasProps } from './TerraceGazeCanvas';
import { sampleTerraceTimeline } from './terraceTimeline';
import {
  GALLERY_START_P,
  SETTLED_P,
  VISUAL_COMPLETE_P,
  passageProgress,
  scrollOffsetForProgress,
  smooth,
} from './timeline';
import type { DiveMode } from './types';
import './stage.css';

export function CorridorStage() {
  const { setNavTone } = useShell();
  const { state: transitionState } = useCardTransition();
  const bridge = useDiveBridge();
  const section = useRef<HTMLElement>(null);
  const frame = useRef<{ p: number; mode: DiveMode }>({ p: 0, mode: 'scroll' });
  const [Canvas, setCanvas] = useState<React.ComponentType<TerraceGazeCanvasProps> | null>(null);
  const [ready, setReady] = useState(false);
  const [posterMounted, setPosterMounted] = useState(true);
  const failed = useRef(false);
  const transitionPhaseRef = useRef(transitionState.phase);
  transitionPhaseRef.current = transitionState.phase;

  const onReady = useCallback(() => setReady(true), []);
  const onContextLost = useCallback(() => {
    failed.current = true;
    setCanvas(null);
    setReady(false);
    setPosterMounted(true);
  }, []);

  // Unmount poster after its 360ms cross-fade completes so zero extra layer lingers during scroll
  useEffect(() => {
    if (!ready) {
      setPosterMounted(true);
      return;
    }
    const t = window.setTimeout(() => setPosterMounted(false), 420);
    return () => window.clearTimeout(t);
  }, [ready]);

  useEffect(() => {
    const returning =
      transitionState.phase === 'returning' || transitionState.phase === 'return-settling';
    if (!returning) return;
    const gallery = document.getElementById('gallery');
    if (gallery) {
      gallery.scrollIntoView({ block: 'start', behavior: 'instant' });
    }
    frame.current = { p: 1, mode: 'return' };
    bridge.publish({
      p: 1,
      reveal: 1,
      visualComplete: true,
      settled: true,
      pinOffsetPx: 0,
      mode: 'return',
      layoutEpoch: bridge.current.layoutEpoch,
    });
  }, [transitionState.phase, bridge]);

  useLayoutEffect(() => {
    setNavTone('light');
    const host = section.current!;
    const viewfinder = host.querySelector<HTMLElement>('.viewfinder')!;
    const stage = viewfinder.querySelector<HTMLElement>('.summer-stage')!;
    const invitation = viewfinder.querySelector<HTMLElement>('.invitation')!;
    const lines = viewfinder.querySelectorAll<HTMLElement>('[data-line]');
    const hint = viewfinder.querySelector<HTMLElement>('.scroll-cue')!;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)');

    let active = true;
    let visible = true;
    let pending = false;
    let canvasLoaded = false;
    let hostTop = 0;
    let runLength = 0;
    let stageH = 0;
    let layoutEpoch = 0;
    let lastWidth = 0;
    let lastOrientation = '';
    let lastP = -1;
    let stopPose: (() => void) | undefined;
    let canvasDeferTimer: number | undefined;
    const heroImgCleanups: Array<() => void> = [];

    const clearHeroDefer = () => {
      if (canvasDeferTimer !== undefined) {
        window.clearTimeout(canvasDeferTimer);
        canvasDeferTimer = undefined;
      }
      while (heroImgCleanups.length > 0) {
        heroImgCleanups.pop()?.();
      }
    };

    const loadCanvas = async () => {
      const returning =
        transitionPhaseRef.current === 'returning' ||
        transitionPhaseRef.current === 'return-settling';
      if (
        canvasLoaded ||
        pending ||
        failed.current ||
        reduce.matches ||
        document.hidden ||
        returning ||
        frame.current.p >= 0.96
      ) {
        return;
      }
      pending = true;
      try {
        const mod = await import('./TerraceGazeCanvas');
        if (active && !reduce.matches && !failed.current) {
          canvasLoaded = true;
          setCanvas(() => mod.default);
        }
      } catch {
        if (active) onContextLost();
      } finally {
        pending = false;
      }
    };

    const scheduleCanvasLoad = (immediate: boolean) => {
      if (canvasLoaded || pending || failed.current || reduce.matches || frame.current.p >= 0.96) {
        return;
      }
      if (immediate) {
        clearHeroDefer();
        void loadCanvas();
        return;
      }
      if (canvasDeferTimer !== undefined) return;
      // Wait for the single Keyframe-0 hero poster to finish downloading before fetching the
      // 3D WebGL chunk, preventing bandwidth contention on slow links (capped at 900ms).
      const posterImg = stage.querySelector<HTMLImageElement>('img.fallback-poster');
      if (!posterImg || posterImg.complete) {
        void loadCanvas();
        return;
      }
      const onHeroSettled = () => {
        clearHeroDefer();
        void loadCanvas();
      };
      posterImg.addEventListener('load', onHeroSettled, { once: true });
      posterImg.addEventListener('error', onHeroSettled, { once: true });
      heroImgCleanups.push(() => {
        posterImg.removeEventListener('load', onHeroSettled);
        posterImg.removeEventListener('error', onHeroSettled);
      });
      canvasDeferTimer = window.setTimeout(() => {
        clearHeroDefer();
        void loadCanvas();
      }, 250);
    };

    function applyTypography(p: number) {
      const sample = sampleTerraceTimeline(p, Math.max(0.4, window.innerWidth / Math.max(1, stageH)));
      const exit = 1 - sample.titleOpacity;
      invitation.style.opacity = String(0.96 * sample.titleOpacity);
      invitation.style.visibility = sample.titleOpacity <= 0.004 ? 'hidden' : 'visible';
      lines.forEach((el) => {
        const kind = el.dataset.line;
        const sign = kind === 'top' || kind === 'eyebrow' ? -1 : 1;
        const isHeadline = kind === 'top' || kind === 'bottom';
        el.style.transform = `translate3d(${isHeadline ? -exit * 3.5 : 0}vw,${exit * sign * (isHeadline ? 2.2 : 4.0)}vh,0) scale(${1 + exit * (isHeadline ? 0.12 : 0.08)})`;
      });
      hint.style.opacity = String(sample.scrollHintOpacity);
      hint.style.visibility = sample.scrollHintOpacity <= 0.004 ? 'hidden' : 'visible';
    }

    function paint() {
      const returning =
        transitionPhaseRef.current === 'returning' ||
        transitionPhaseRef.current === 'return-settling';

      if (reduce.matches) {
        frame.current = { p: 0, mode: 'reduced' };
        applyTypography(0);
        viewfinder.style.visibility = 'visible';
        stage.style.opacity = '1';
        bridge.publish({
          p: 0,
          reveal: 1,
          visualComplete: true,
          settled: true,
          pinOffsetPx: 0,
          mode: 'reduced',
          layoutEpoch,
        });
        lastP = 0;
        return;
      }

      // Native scroll positions can round a fractional dvh endpoint down.
      const offset = window.scrollY - hostTop;
      const p = returning || offset >= runLength - 0.5
        ? 1
        : passageProgress(offset, runLength, stageH);
      const mode: DiveMode = returning
        ? 'return'
        : p >= 1 && location.hash === '#gallery'
          ? 'direct'
          : failed.current
            ? 'fallback'
            : 'scroll';

      frame.current = { p, mode };

      if (p !== lastP || lastP < 0) {
        if (lastP < 0 || lastP < 0.2 || p < 0.2) {
          applyTypography(p);
        }
        // Keep .summer-stage & .viewfinder (pointer-events: none, z-index 20) alive behind #gallery (z-index 30)
        // so the bright sunlit Tyndall god-rays, organic caustics & micro-bubbles NEVER darken at p = 1.
        stage.style.opacity = '1';
        viewfinder.style.visibility = 'visible';

        const fallbackEl = stage.querySelector<HTMLElement>('.fallback-world');
        if (fallbackEl) {
          fallbackEl.style.transform = `scale(${1 + p * 0.24})`;
          fallbackEl.style.opacity = String(1 - smooth(0.76, 0.95, p));
        }

        // Lazily wake WebGL only once the user is actually above the settled gallery (p < 0.985),
        // keeping return-to-gallery and direct #gallery landings (p === 1) 100% free of WebGL shader compile jank.
        if (!canvasLoaded && !returning && p < 0.985) {
          scheduleCanvasLoad(p > 0.002);
        }
        const reveal = smooth(GALLERY_START_P, VISUAL_COMPLETE_P, p);
        bridge.publish({
          p,
          reveal,
          visualComplete: p >= VISUAL_COMPLETE_P,
          settled: p >= SETTLED_P,
          pinOffsetPx: 0,
          mode,
          layoutEpoch,
        });
        lastP = p;
      }
    }

    function measure(preserveProgress: boolean) {
      const prevP = lastP >= 0 ? lastP : 0;
      const hostRect = host.getBoundingClientRect();
      const viewRect = viewfinder.getBoundingClientRect();
      const nextH = Math.max(1, viewRect.height || window.innerHeight);
      const nextRun = reduce.matches
        ? nextH
        : Math.max(nextH, hostRect.height - nextH);
      const orientation = window.innerWidth >= nextH ? 'landscape' : 'portrait';
      const significantLayoutChange =
        preserveProgress &&
        lastWidth > 0 &&
        (Math.abs(window.innerWidth - lastWidth) > 24 || orientation !== lastOrientation);

      hostTop = hostRect.top + window.scrollY;
      stageH = nextH;
      runLength = nextRun;
      lastWidth = window.innerWidth;
      lastOrientation = orientation;
      layoutEpoch += 1;

      if (significantLayoutChange && !reduce.matches && prevP > 0 && prevP < 1) {
        const targetScrollY = hostTop + scrollOffsetForProgress(prevP, runLength, stageH);
        window.scrollTo({ top: targetScrollY, behavior: 'instant' });
      }
      lastP = -1;
      paint();
    }

    function syncLoop() {
      stopPose?.();
      stopPose = undefined;
      if (reduce.matches) {
        canvasLoaded = false;
        setCanvas(null);
        setReady(false);
      } else if (frame.current.p < 0.96) {
        scheduleCanvasLoad(frame.current.p > 0.002);
      }
      if (visible && !reduce.matches) {
        stopPose = onFrame(paint, 'pose');
      }
      paint();
    }

    function handleGalleryHash() {
      if (location.hash !== '#gallery') return;
      window.scrollTo({ top: hostTop + runLength, behavior: 'instant' });
      lastP = -1;
      paint();
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = !!entry?.isIntersecting && entry.intersectionRatio > 0;
        viewfinder.style.setProperty('--drift-state', visible ? 'running' : 'paused');
        syncLoop();
      },
      { threshold: [0, 0.0001] },
    );

    const ro = new ResizeObserver(() => measure(true));
    measure(false);
    handleGalleryHash();

    observer.observe(host);
    ro.observe(host);
    ro.observe(viewfinder);
    function onMotionChange() {
      measure(false);
      syncLoop();
    }
    reduce.addEventListener('change', onMotionChange);
    window.addEventListener('scroll', paint, { passive: true });
    window.addEventListener('hashchange', handleGalleryHash);
    window.addEventListener('pageshow', paint);
    document.addEventListener('visibilitychange', loadCanvas);

    return () => {
      active = false;
      clearHeroDefer();
      stopPose?.();
      observer.disconnect();
      ro.disconnect();
      reduce.removeEventListener('change', onMotionChange);
      window.removeEventListener('scroll', paint);
      window.removeEventListener('hashchange', handleGalleryHash);
      window.removeEventListener('pageshow', paint);
      document.removeEventListener('visibilitychange', loadCanvas);
    };
  }, [bridge, onContextLost, setNavTone]);

  const copy = siteConfig.corridor;
  return (
    <section
      ref={section}
      className="passage"
      data-testid="corridor-stage"
      data-surface-tone="light"
    >
      <div className="viewfinder">
        <div className="summer-stage" data-webgl={ready} aria-hidden="true">
          {Canvas && <Canvas frame={frame} onReady={onReady} onContextLost={onContextLost} />}
          {posterMounted && <CorridorCssFallback ready={ready} />}
        </div>

        <div className="invitation">
          {copy.eyebrow ? <p data-line="eyebrow">{copy.eyebrow}</p> : null}
          <h1 className="font-display">
            <span data-line="top">{copy.headlineTop}</span>
            <span data-line="bottom">{copy.headlineBottom}</span>
          </h1>
          {copy.subline ? <p data-line="sub">{copy.subline}</p> : null}
        </div>

        <div className="scroll-cue">{copy.scrollHint}</div>
      </div>
    </section>
  );
}
