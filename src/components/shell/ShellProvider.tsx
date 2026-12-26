'use client';

import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';

export type NavTone = 'dark' | 'light';

export interface ScrollController {
  scrollToElement: (element: HTMLElement, immediate?: boolean) => void;
  scrollToTop: (immediate?: boolean) => void;
}

interface ShellContextValue {
  navTone: NavTone;
  setNavTone: (tone: NavTone) => void;
  isAboutOpen: boolean;
  aboutFocusSection: 'default' | 'resume';
  openAbout: (options?: {
    focusSection?: 'default' | 'resume';
    triggerEl?: HTMLElement | null;
  }) => void;
  closeAbout: () => void;
  jumpToGallery: () => void;
  registerScrollController: (controller: ScrollController | null) => void;
}

const ShellContext = createContext<ShellContextValue | null>(null);

export function ShellProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [navTone, setNavTone] = useState<NavTone>('dark');
  const [isAboutOpen, setIsAboutOpen] = useState(false);
  const [aboutFocusSection, setAboutFocusSection] = useState<'default' | 'resume'>('default');
  const lastTriggerRef = useRef<HTMLElement | null>(null);
  const scrollControllerRef = useRef<ScrollController | null>(null);

  const registerScrollController = useCallback((controller: ScrollController | null) => {
    scrollControllerRef.current = controller;
  }, []);

  const openAbout = useCallback(
    (options?: { focusSection?: 'default' | 'resume'; triggerEl?: HTMLElement | null }) => {
      if (options?.triggerEl) {
        lastTriggerRef.current = options.triggerEl;
      } else if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
        lastTriggerRef.current = document.activeElement;
      }
      setAboutFocusSection(options?.focusSection ?? 'default');
      setIsAboutOpen(true);
    },
    [],
  );

  const closeAbout = useCallback(() => {
    setIsAboutOpen(false);
    const trigger = lastTriggerRef.current;
    if (trigger && typeof trigger.focus === 'function') {
      requestAnimationFrame(() => trigger.focus());
    }
  }, []);

  const jumpToGallery = useCallback(() => {
    const isHome = pathname === '/' || pathname === '';
    if (isHome) {
      const target = document.getElementById('gallery');
      if (target) {
        if (scrollControllerRef.current) {
          scrollControllerRef.current.scrollToElement(target, true);
        } else {
          target.scrollIntoView({ behavior: 'instant', block: 'start' });
        }
        setNavTone('light');
        if (typeof window !== 'undefined' && window.location.hash !== '#gallery') {
          window.history.replaceState(
            window.history.state,
            '',
            `${window.location.pathname}#gallery`,
          );
        }
      }
      return;
    }

    router.push('/#gallery');
  }, [pathname, router]);

  const value = useMemo<ShellContextValue>(
    () => ({
      navTone,
      setNavTone,
      isAboutOpen,
      aboutFocusSection,
      openAbout,
      closeAbout,
      jumpToGallery,
      registerScrollController,
    }),
    [
      navTone,
      isAboutOpen,
      aboutFocusSection,
      openAbout,
      closeAbout,
      jumpToGallery,
      registerScrollController,
    ],
  );

  return <ShellContext.Provider value={value}>{children}</ShellContext.Provider>;
}

export function useShell(): ShellContextValue {
  const ctx = useContext(ShellContext);
  if (!ctx) {
    throw new Error('useShell must be used inside ShellProvider');
  }
  return ctx;
}
