'use client';

import type React from 'react';
import { useLayoutEffect, useRef } from 'react';
import { withBasePath } from '@/lib/basePath';
import { onFrame } from './frameLoop';
import { useCardTransition } from './TransitionProvider';
import './transition.css';

// Deterministic radial burst beads around the popping bubble circumference
const BURST_BEADS = Array.from({ length: 12 }, (_, i) => {
  const angle = (i / 12) * Math.PI * 2 + (i % 2 === 0 ? 0.12 : -0.09);
  const dist = 76 + ((i * 29) % 66);
  const size = 6 + ((i * 5) % 8);
  const delayMs = 24 + (i % 3) * 16;
  return { angle, dist, size, delayMs };
});

export function BurstTransitionOverlay() {
  const { state, expanded, completeTransition, abortEntryToGallery } = useCardTransition();
  const { phase, payload, covered, slowNetwork, timedOut } = state;
  const track = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (phase !== 'return-settling' || !payload) return;
    const el = document.querySelector<HTMLElement>(
      'main [data-bubble-slug="' + payload.slug + '"]',
    );
    if (!el) return;
    function update() {
      const rect = el!.getBoundingClientRect();
      const to = payload!.rect;
      if (track.current) {
        track.current.style.transform = `translate3d(${(rect.left - to.left + (rect.width - to.width) / 2).toFixed(2)}px,${(rect.top - to.top + (rect.height - to.height) / 2).toFixed(2)}px,0)`;
      }
    }
    update();
    return onFrame(update);
  }, [phase, payload]);

  if (!payload || phase === 'idle') return null;

  const { rect, bgColor, accentColor, href } = payload;
  const vw = typeof window !== 'undefined' && window.innerWidth ? window.innerWidth : 1440;
  const vh = typeof window !== 'undefined' && window.innerHeight ? window.innerHeight : 900;
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  const r0 = Math.max(24, Math.max(rect.width, rect.height) * 0.5);
  const rMax = Math.ceil(Math.hypot(Math.max(x, vw - x), Math.max(y, vh - y)) * 1.06);

  // Compact 256px GPU texture (~1MB VRAM at 2x DPR) scaled smoothly on the compositor thread.
  // Multiply scaleFull by 1.24 so the 0%..84% 100%-opaque solid bgColor core covers 100% of every corner.
  const baseRadius = 128;
  const baseDiameter = baseRadius * 2;
  const scaleBubble = r0 / baseRadius;
  const scaleFull = (rMax / baseRadius) * 1.24;

  const settle = phase === 'return-settling';
  const returning = settle || phase === 'returning';
  const revealing = phase === 'revealing';
  const blockPointer = phase === 'entering' || phase === 'returning';

  return (
    <div
      aria-hidden={!timedOut}
      data-testid="burst-transition-overlay"
      data-phase={phase}
      data-covered={String(covered)}
      className={`fixed inset-0 z-50 overflow-hidden ${
        blockPointer ? 'pointer-events-auto' : 'pointer-events-none'
      }`}
      style={{ contain: 'strict' }}
    >
      {returning ? (
        <div ref={track} className="absolute inset-0 will-change-transform">
          <div
            key={settle ? 'return-settle' : 'return-hold'}
            className={`absolute rounded-full ${
              settle ? 'yuzu-return-circle-settle' : 'yuzu-return-circle-hold'
            }`}
            style={
              {
                left: x - baseRadius,
                top: y - baseRadius,
                width: baseDiameter,
                height: baseDiameter,
                '--s-full': String(scaleFull),
                '--s-bubble': String(scaleBubble),
                background: `radial-gradient(circle, ${bgColor} 0%, ${bgColor} 84%, rgba(164, 240, 255, 0.78) 96%, rgba(226, 252, 255, 0.94) 100%)`,
              } as React.CSSProperties
            }
            onAnimationEnd={(e) => {
              if (settle && e.animationName === 'yuzu-return-contract') {
                completeTransition('return-settling');
              }
            }}
          />

          {settle && (
            <div
              className="yuzu-return-rim-ring absolute rounded-full"
              style={{
                left: x - r0,
                top: y - r0,
                width: r0 * 2,
                height: r0 * 2,
                border: '2px solid rgba(210, 250, 255, 0.92)',
                boxShadow: '0 0 24px rgba(132, 236, 255, 0.65)',
              }}
            />
          )}
        </div>
      ) : (
        <div
          className={`absolute inset-0 ${revealing ? 'yuzu-veil-revealing' : ''}`}
          onAnimationEnd={(e) => {
            if (revealing && e.animationName === 'yuzu-veil-fade') {
              completeTransition('revealing');
            }
          }}
        >
          {/* Stage 2 full-opaque solid safety veil (100% solid bgColor once covered) */}
          {(covered || revealing) && (
            <div
              data-testid="burst-solid-veil"
              className="absolute inset-0"
              style={{ backgroundColor: bgColor }}
            />
          )}

          {/* Stage 1 pure-GPU CSS compositor liquid-membrane expansion */}
          {!revealing && (
            <div
              data-testid="burst-entry-circle"
              className="yuzu-entry-circle absolute rounded-full"
              style={
                {
                  left: x - baseRadius,
                  top: y - baseRadius,
                  width: baseDiameter,
                  height: baseDiameter,
                  '--s0': String(scaleBubble * 0.96),
                  '--s1': String(scaleBubble * 1.14),
                  '--s2': String(scaleFull),
                  background: `radial-gradient(circle, ${bgColor} 0%, ${bgColor} 84%, ${accentColor} 94%, rgba(210, 250, 255, 0.94) 100%)`,
                } as React.CSSProperties
              }
              onAnimationEnd={(e) => {
                if (e.animationName === 'yuzu-bubble-expand') {
                  expanded();
                }
              }}
            />
          )}

          {/* Primary & secondary pure-GPU circular shockwave rings + 12 radial water beads */}
          {!revealing && !covered && (
            <>
              <div
                className="yuzu-ring-1 absolute rounded-full"
                style={{
                  left: x - r0,
                  top: y - r0,
                  width: r0 * 2,
                  height: r0 * 2,
                  border: '2.5px solid rgba(226, 252, 255, 0.95)',
                  boxShadow:
                    '0 0 26px rgba(132, 236, 255, 0.78), inset 0 0 20px rgba(210, 250, 255, 0.55)',
                }}
              />
              <div
                className="yuzu-ring-2 absolute rounded-full"
                style={{
                  left: x - r0,
                  top: y - r0,
                  width: r0 * 2,
                  height: r0 * 2,
                  border: `1.5px solid ${accentColor}`,
                  boxShadow: '0 0 16px rgba(164, 244, 255, 0.5)',
                }}
              />

              {BURST_BEADS.map((b, i) => {
                const startX = x + Math.cos(b.angle) * (r0 * 0.96);
                const startY = y + Math.sin(b.angle) * (r0 * 0.96);
                const dx = Math.cos(b.angle) * b.dist;
                const dy = Math.sin(b.angle) * b.dist;
                return (
                  <span
                    key={i}
                    className="yuzu-bead absolute rounded-full"
                    style={
                      {
                        left: startX - b.size / 2,
                        top: startY - b.size / 2,
                        width: b.size,
                        height: b.size,
                        '--dx': `${dx.toFixed(1)}px`,
                        '--dy': `${dy.toFixed(1)}px`,
                        '--delay': `${b.delayMs}ms`,
                        background:
                          'radial-gradient(circle at 32% 30%, #ffffff 0%, rgba(190, 246, 255, 0.85) 55%, rgba(102, 224, 255, 0.2) 100%)',
                        boxShadow: '0 0 8px rgba(170, 244, 255, 0.72)',
                      } as React.CSSProperties
                    }
                  />
                );
              })}
            </>
          )}

          {/* Calm slow-network breathing cue & timeout recovery inside opaque veil (0 flash-back) */}
          {!revealing && slowNetwork && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-6 text-center">
              <span
                className="yuzu-slow-dot h-3.5 w-3.5 rounded-full"
                style={{
                  backgroundColor: accentColor,
                  boxShadow: `0 0 18px ${accentColor}`,
                }}
              />
              {timedOut && (
                <div
                  role="status"
                  className="flex flex-wrap items-center justify-center gap-3 rounded-full border border-black/10 bg-white/85 px-4 py-2 text-xs text-[#1c2912] shadow-lg backdrop-blur-md"
                >
                  <span>网络加载较慢</span>
                  <a
                    href={withBasePath(href)}
                    className="rounded-full bg-[#1c2912] px-3 py-1 font-medium text-[#fffbe4]"
                  >
                    直接打开
                  </a>
                  <button
                    type="button"
                    onClick={abortEntryToGallery}
                    className="cursor-pointer rounded-full px-2.5 py-1 font-medium underline underline-offset-2"
                  >
                    返回展厅
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
