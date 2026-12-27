import React from 'react';
import { withBasePath } from '@/lib/basePath';

export interface CorridorCssFallbackProps {
  /** True once WebGL has painted its first live frame; triggers a silky 360ms cross-fade out. */
  ready?: boolean;
}

/**
 * Pixel-exact Keyframe-0 WebGL poster displayed while Three.js/WebGL2 initializes,
 * under prefers-reduced-motion: reduce, or if WebGL context is unavailable.
 * Replaces the legacy 14-image CSS collage with 1 single responsive <picture> asset
 * for zero visual jump and dramatically faster First Contentful Paint.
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
          media="(max-width: 767px)"
          srcSet={withBasePath('/art/summer-dive/hero-poster-mobile.webp')}
          type="image/webp"
        />
        <img
          alt=""
          src={withBasePath('/art/summer-dive/hero-poster-desktop.webp')}
          className="fallback-poster"
          width={1440}
          height={900}
          fetchPriority="high"
          decoding="async"
        />
      </picture>
    </div>
  );
}
