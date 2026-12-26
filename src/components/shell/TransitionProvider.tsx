'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { withBasePath } from '@/lib/basePath';

export type TransitionPhase = 'idle' | 'entering' | 'revealing' | 'returning' | 'return-settling';
export interface CardTransitionPayload {
  slug?: string;
  href: string;
  rect: Pick<DOMRect, 'top' | 'left' | 'width' | 'height'>;
  accentColor: string;
  bgColor: string;
  title: string;
}
export interface ScatterSignal {
  id: number;
  cx: number;
  cy: number;
}
type Destination = Partial<Pick<CardTransitionPayload, 'slug' | 'accentColor' | 'bgColor'>>;
interface TransitionState {
  phase: TransitionPhase;
  payload: CardTransitionPayload | null;
  covered: boolean;
  slowNetwork: boolean;
  timedOut: boolean;
}
interface TransitionContextValue {
  state: TransitionState;
  scatterSignal: ScatterSignal | null;
  surfacingId: number;
  startCardTransition: (payload: CardTransitionPayload) => void;
  startReturnToGallery: (fallback?: Destination) => void;
  expanded: () => void;
  completeTransition: (phase: TransitionPhase) => void;
  abortEntryToGallery: () => void;
}

const TransitionContext = createContext<TransitionContextValue | null>(null);
export const EXPAND_SAFETY_MS = 300;
export const SLOW_HINT_MS = 650;
export const WATCHDOG_TIMEOUT_MS = 4500;
export const REVEAL_SAFETY_MS = 280;
export const RETURN_SETTLE_SAFETY_MS = 480;
export const RETURN_WATCHDOG_MS = 1400;

const idle: TransitionState = {
  phase: 'idle',
  payload: null,
  covered: false,
  slowNetwork: false,
  timedOut: false,
};

const reduced = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function extractProjectSlug(path: string): string {
  const clean = path.replace(/\/+$/, '');
  const parts = clean.split('/');
  return parts[1] === 'projects' && parts[2] ? parts[2] : '';
}

export function TransitionProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [state, setState] = useState<TransitionState>(idle);
  const [scatterSignal, setScatter] = useState<ScatterSignal | null>(null);
  const [surfacingId, setSurface] = useState(0);

  const phase = useRef<TransitionPhase>('idle');
  const previousPath = useRef(pathname);
  const last = useRef<CardTransitionPayload | null>(null);
  const sequence = useRef(0);

  const expandTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const slowTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const guard = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const revealTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const raf = useRef(0);

  const entry = useRef({
    navId: 0,
    targetSlug: '',
    covered: false,
    pushed: false,
    ready: false,
  });

  const clear = useCallback(() => {
    clearTimeout(expandTimer.current);
    clearTimeout(slowTimer.current);
    clearTimeout(guard.current);
    clearTimeout(revealTimer.current);
    cancelAnimationFrame(raf.current);
  }, []);

  const reset = useCallback(
    (bumpSurface = false) => {
      clear();
      sequence.current += 1;
      entry.current = { navId: sequence.current, targetSlug: '', covered: false, pushed: false, ready: false };
      if (bumpSurface) setSurface((n) => n + 1);
      phase.current = 'idle';
      setState(idle);
      setScatter(null);
    },
    [clear],
  );

  useEffect(() => clear, [clear]);

  const completeTransition = useCallback(
    (from: TransitionPhase) => {
      if (phase.current === from) reset(false);
    },
    [reset],
  );

  const abortEntryToGallery = useCallback(() => {
    if (phase.current === 'entering') reset(false);
  }, [reset]);

  const startReveal = useCallback(
    (navId: number) => {
      if (
        phase.current !== 'entering' ||
        entry.current.navId !== navId ||
        !entry.current.ready ||
        !entry.current.covered
      ) {
        return;
      }
      clearTimeout(guard.current);
      clearTimeout(slowTimer.current);
      phase.current = 'revealing';
      setState((s) => ({
        ...s,
        phase: 'revealing',
        covered: true,
        slowNetwork: false,
        timedOut: false,
      }));
      revealTimer.current = setTimeout(() => {
        if (phase.current === 'revealing') reset(false);
      }, REVEAL_SAFETY_MS);
    },
    [reset],
  );

  const commitNavigation = useCallback(
    (navId: number) => {
      if (
        phase.current !== 'entering' ||
        entry.current.navId !== navId ||
        entry.current.pushed
      ) {
        return;
      }
      clearTimeout(expandTimer.current);
      entry.current.covered = true;
      entry.current.pushed = true;
      setState((s) => (s.phase === 'entering' ? { ...s, covered: true } : s));

      const href = last.current?.href;
      if (!href) {
        reset(false);
        return;
      }

      // Stage 2: Commit route navigation strictly behind the 100% opaque GPU veil (never during expansion!)
      router.push(href);

      // Slow-network indicator only if route takes > 650ms after push; never flashes back to gallery.
      slowTimer.current = setTimeout(() => {
        if (phase.current === 'entering' && entry.current.navId === navId) {
          setState((s) => (s.phase === 'entering' ? { ...s, slowNetwork: true } : s));
        }
      }, SLOW_HINT_MS);

      // Realistic slow-network fallback measured from push (4.5s): offer in-veil recovery instead of ripping veil off.
      guard.current = setTimeout(() => {
        if (phase.current === 'entering' && entry.current.navId === navId) {
          setState((s) =>
            s.phase === 'entering' ? { ...s, slowNetwork: true, timedOut: true } : s,
          );
        }
      }, WATCHDOG_TIMEOUT_MS);

      if (entry.current.ready) {
        startReveal(navId);
      }
    },
    [reset, router, startReveal],
  );

  const expanded = useCallback(() => {
    commitNavigation(entry.current.navId);
  }, [commitNavigation]);

  const startCardTransition = useCallback(
    (payload: CardTransitionPayload) => {
      if (phase.current !== 'idle') return;
      const targetSlug = payload.slug ?? extractProjectSlug(payload.href);
      const normalizedPayload: CardTransitionPayload = { ...payload, slug: targetSlug };
      last.current = normalizedPayload;

      if (location.hash !== '#gallery' && document.getElementById('gallery')) {
        history.replaceState(history.state, '', location.pathname + '#gallery');
      }

      // Warm prefetch in parallel at t=0 without triggering React tree commit yet.
      router.prefetch?.(normalizedPayload.href);

      if (reduced()) {
        router.push(normalizedPayload.href);
        return;
      }

      clear();
      const navId = ++sequence.current;
      phase.current = 'entering';
      entry.current = {
        navId,
        targetSlug,
        covered: false,
        pushed: false,
        ready: false,
      };
      // Keep the live underwater gallery calm (zero scatter fade / zero Matter impulse stall)
      // while the pure-GPU opaque liquid circle expands over it in 260ms.
      setScatter(null);
      setState({
        phase: 'entering',
        payload: normalizedPayload,
        covered: false,
        slowNetwork: false,
        timedOut: false,
      });

      // Fallback in case CSS animationend is skipped (background tab / reduced frame / JSDOM).
      expandTimer.current = setTimeout(() => commitNavigation(navId), EXPAND_SAFETY_MS);
    },
    [clear, commitNavigation, router],
  );

  const beginReturn = useCallback(
    (fallback: Destination = {}, native = false) => {
      if (phase.current === 'returning' || phase.current === 'return-settling') return;
      clear();
      sequence.current += 1;
      entry.current = { navId: sequence.current, targetSlug: '', covered: false, pushed: false, ready: false };
      setScatter(null);
      const current = document.querySelector<HTMLElement>('main [data-project-slug]');
      const slug = fallback.slug ?? current?.dataset.projectSlug ?? last.current?.slug;
      const saved = last.current?.slug === slug ? last.current : null;
      if (!reduced()) {
        phase.current = 'returning';
        setState({
          phase: 'returning',
          covered: true,
          slowNetwork: false,
          timedOut: false,
          payload: {
            slug,
            href: '/#gallery',
            title: saved?.title ?? '',
            bgColor: fallback.bgColor ?? current?.dataset.bg ?? saved?.bgColor ?? '#0d6ea8',
            accentColor:
              fallback.accentColor ?? current?.dataset.accent ?? saved?.accentColor ?? '#6ee7ff',
            rect: saved?.rect ?? {
              top: innerHeight / 2 - 90,
              left: innerWidth / 2 - 90,
              width: 180,
              height: 180,
            },
          },
        });
        guard.current = setTimeout(() => reset(false), RETURN_WATCHDOG_MS);
      } else {
        reset(false);
      }
      if (!native) router.push('/#gallery');
    },
    [clear, reset, router],
  );

  useEffect(() => {
    function pop() {
      // If user hits Back while entering/waiting on slow network, cleanly abort stale entry.
      if (phase.current === 'entering') {
        reset(false);
        return;
      }
      if (
        previousPath.current.startsWith('/projects/') &&
        location.pathname === withBasePath('/')
      ) {
        if (location.hash !== '#gallery') {
          history.replaceState(history.state, '', location.pathname + '#gallery');
        }
        beginReturn({ slug: extractProjectSlug(previousPath.current) }, true);
      }
    }
    window.addEventListener('popstate', pop);
    return () => window.removeEventListener('popstate', pop);
  }, [beginReturn, reset]);

  useLayoutEffect(() => {
    if (previousPath.current === pathname) return;
    previousPath.current = pathname;
    setScatter(null);

    const arrivedSlug = extractProjectSlug(pathname);
    if (arrivedSlug) {
      if (phase.current === 'entering') {
        const navId = entry.current.navId;
        if (!entry.current.targetSlug || arrivedSlug === entry.current.targetSlug) {
          entry.current.ready = true;
          clearTimeout(guard.current);
          clearTimeout(slowTimer.current);
          // Let the newly mounted detail page commit paint for 1 frame behind the opaque veil.
          raf.current = requestAnimationFrame(() => {
            startReveal(navId);
          });
        }
      } else if (phase.current === 'returning' || phase.current === 'return-settling') {
        reset(false);
      }
      return;
    }

    if (pathname === '/' && phase.current === 'entering') {
      reset(false);
      return;
    }

    if (pathname !== '/' || phase.current !== 'returning') return;
    clearTimeout(guard.current);
    const gallery = document.getElementById('gallery');
    gallery?.scrollIntoView({ behavior: 'instant', block: 'start' });
    raf.current = requestAnimationFrame(() => {
      raf.current = requestAnimationFrame(() => {
        if (phase.current !== 'returning') return;
        const target = document.querySelector<HTMLElement>(
          'main [data-bubble-slug="' + state.payload?.slug + '"]',
        );
        if (target) {
          const rect = target.getBoundingClientRect();
          if (rect.top < 70 || rect.bottom > innerHeight) {
            target.scrollIntoView({ block: 'center', behavior: 'instant' });
          }
          target.focus({ preventScroll: true });
        }
        const rect = target?.getBoundingClientRect();
        phase.current = 'return-settling';
        setState((s) => ({
          ...s,
          phase: 'return-settling',
          payload: rect && s.payload ? { ...s.payload, rect } : s.payload,
        }));
        setSurface((n) => n + 1);
        revealTimer.current = setTimeout(() => {
          if (phase.current === 'return-settling') reset(false);
        }, RETURN_SETTLE_SAFETY_MS);
      });
    });
  }, [pathname, reset, startReveal, state.payload]);

  return (
    <TransitionContext.Provider
      value={{
        state,
        scatterSignal,
        surfacingId,
        startCardTransition,
        startReturnToGallery: beginReturn,
        expanded,
        completeTransition,
        abortEntryToGallery,
      }}
    >
      {children}
    </TransitionContext.Provider>
  );
}

export function useCardTransition() {
  const ctx = useContext(TransitionContext);
  if (!ctx) throw new Error('useCardTransition must be used inside TransitionProvider');
  return ctx;
}
