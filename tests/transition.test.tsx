import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  EXPAND_SAFETY_MS,
  REVEAL_SAFETY_MS,
  TransitionProvider,
  WATCHDOG_TIMEOUT_MS,
  useCardTransition,
} from '@/components/shell/TransitionProvider';
import { BurstTransitionOverlay } from '@/components/shell/BurstTransitionOverlay';

const pushMock = vi.fn();
const prefetchMock = vi.fn();
let currentPath = '/';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock, prefetch: prefetchMock }),
  usePathname: () => currentPath,
}));

function TriggerButton() {
  const { state, startCardTransition } = useCardTransition();
  return (
    <div>
      <span data-testid="phase">{state.phase}</span>
      <span data-testid="covered">{String(state.covered)}</span>
      <span data-testid="timed-out">{String(state.timedOut)}</span>
      <button
        type="button"
        onClick={() =>
          startCardTransition({
            slug: 'personal-context-os',
            href: '/projects/personal-context-os',
            rect: { top: 100, left: 80, width: 220, height: 220 },
            accentColor: '#5B7A11',
            bgColor: '#F6F5F0',
            title: 'Personal Context OS',
          })
        }
      >
        触发转场
      </button>
    </div>
  );
}

describe('TransitionProvider & BurstTransitionOverlay V11.6 two-stage GPU flow', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    pushMock.mockReset();
    prefetchMock.mockReset();
    currentPath = '/';
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation(() => ({
        matches: false,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('sequences expand -> opaque cover -> single push -> slow-network hold (1500ms) -> reveal -> idle', () => {
    const { rerender } = render(
      <TransitionProvider>
        <TriggerButton />
        <BurstTransitionOverlay />
      </TransitionProvider>,
    );

    expect(screen.getByTestId('phase')).toHaveTextContent('idle');
    fireEvent.click(screen.getByText('触发转场'));

    // Stage 1: pure-GPU expansion starts immediately; router.push is NOT called on click frame
    expect(screen.getByTestId('phase')).toHaveTextContent('entering');
    expect(screen.getByTestId('covered')).toHaveTextContent('false');
    expect(screen.getByTestId('burst-transition-overlay')).toBeInTheDocument();
    expect(prefetchMock).toHaveBeenCalledWith('/projects/personal-context-os');
    expect(pushMock).toHaveBeenCalledTimes(0);

    // Double-click guard while expanding
    fireEvent.click(screen.getByText('触发转场'));
    expect(pushMock).toHaveBeenCalledTimes(0);

    // Stage 2: expansion completes -> solid opaque veil activates -> single router.push
    act(() => {
      vi.advanceTimersByTime(EXPAND_SAFETY_MS);
    });
    expect(screen.getByTestId('covered')).toHaveTextContent('true');
    expect(screen.getByTestId('burst-solid-veil')).toBeInTheDocument();
    expect(pushMock).toHaveBeenCalledTimes(1);
    expect(pushMock).toHaveBeenCalledWith('/projects/personal-context-os');

    // Slow-network 1500ms: opaque veil MUST stay up (0 flash-back to gallery!)
    act(() => {
      vi.advanceTimersByTime(1500);
    });
    expect(screen.getByTestId('phase')).toHaveTextContent('entering');
    expect(screen.getByTestId('burst-solid-veil')).toBeInTheDocument();
    expect(screen.getByTestId('timed-out')).toHaveTextContent('false');

    // Target detail route mounts -> revealing -> idle
    currentPath = '/projects/personal-context-os';
    rerender(
      <TransitionProvider>
        <TriggerButton />
        <BurstTransitionOverlay />
      </TransitionProvider>,
    );
    act(() => {
      vi.advanceTimersByTime(32);
    });
    expect(screen.getByTestId('phase')).toHaveTextContent('revealing');

    // Watchdog is cancelled on revealing; reveal finishes cleanly to idle
    act(() => {
      vi.advanceTimersByTime(REVEAL_SAFETY_MS);
    });
    expect(screen.getByTestId('phase')).toHaveTextContent('idle');
    expect(screen.queryByTestId('burst-transition-overlay')).not.toBeInTheDocument();
  });

  it('offers in-veil recovery after slow-network watchdog timeout without flashing gallery prematurely', () => {
    render(
      <TransitionProvider>
        <TriggerButton />
        <BurstTransitionOverlay />
      </TransitionProvider>,
    );

    fireEvent.click(screen.getByText('触发转场'));
    act(() => {
      vi.advanceTimersByTime(EXPAND_SAFETY_MS + WATCHDOG_TIMEOUT_MS);
    });
    expect(screen.getByTestId('phase')).toHaveTextContent('entering');
    expect(screen.getByTestId('timed-out')).toHaveTextContent('true');
    expect(screen.getByRole('link', { name: '直接打开' })).toHaveAttribute(
      'href',
      '/projects/personal-context-os',
    );

    fireEvent.click(screen.getByRole('button', { name: '返回展厅' }));
    expect(screen.getByTestId('phase')).toHaveTextContent('idle');
  });

  it('bypasses overlay animation immediately when prefers-reduced-motion is enabled', () => {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((q: string) => ({
        matches: q.includes('prefers-reduced-motion'),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    });

    render(
      <TransitionProvider>
        <TriggerButton />
        <BurstTransitionOverlay />
      </TransitionProvider>,
    );

    fireEvent.click(screen.getByText('触发转场'));
    expect(pushMock).toHaveBeenCalledWith('/projects/personal-context-os');
    expect(screen.queryByTestId('burst-transition-overlay')).not.toBeInTheDocument();
  });

  it('lets return preempt an in-flight entry so stale expand callbacks never push again', () => {
    function ReturnHarness() {
      const { state, startReturnToGallery } = useCardTransition();
      return (
        <button
          type="button"
          onClick={() => startReturnToGallery({ slug: 'beta', bgColor: '#112233' })}
        >
          {state.phase} / {state.payload?.slug}
        </button>
      );
    }

    render(
      <TransitionProvider>
        <TriggerButton />
        <ReturnHarness />
      </TransitionProvider>,
    );

    fireEvent.click(screen.getByText('触发转场'));
    fireEvent.click(screen.getByRole('button', { name: /entering/ }));
    expect(pushMock).toHaveBeenCalledTimes(1);
    expect(pushMock).toHaveBeenLastCalledWith('/#gallery');
    expect(screen.getByText('returning / beta')).toBeInTheDocument();

    // Advance past EXPAND_SAFETY_MS: stale entry timer MUST NOT fire push for old project
    act(() => {
      vi.advanceTimersByTime(EXPAND_SAFETY_MS + 100);
    });
    expect(pushMock).toHaveBeenCalledTimes(1);
  });
});
