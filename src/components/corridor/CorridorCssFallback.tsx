import React from 'react';
import { withBasePath } from '@/lib/basePath';

export interface CorridorCssFallbackProps {
  /** True once WebGL has painted its first live frame; triggers a silky 360ms cross-fade out. */
  ready?: boolean;
}

/**
 * Pixel-exact Keyframe-0 LCP poster (< 52KB WebP, matched pixel-for-pixel to frame 0001)
 * displayed while the V14 Terrace Gaze WebGL optical compositor initializes, under
 * prefers-reduced-motion: reduce, or if a WebGL context is unavailable.
 */
export function CorridorCssFallback({ ready = false }: CorridorCssFallbackProps) {
  return (
    <div
      data-testid="corridor-css-fallback"
      data-ready={ready ? 'true' : 'false'}
      className="fallback-world"
      aria-hidden="true"
    >
      <picture className="fallback-picture">
        <source
          media="(max-width: 767px), (orientation: portrait)"
          srcSet={withBasePath('/art/terrace-gaze/kf-01-mobile-poster.webp?v=12')}
          type="image/webp"
        />
        <img
          alt=""
          src={withBasePath('/art/terrace-gaze/kf-01-poster.webp?v=10')}
          className="fallback-poster"
          width={1280}
          height={720}
          fetchPriority="high"
          decoding="async"
        />
      </picture>
    </div>
  );
}
