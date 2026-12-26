import type React from 'react';
import { botanicalUrl, type Botanical } from '@/lib/botanicals';
import { summerAssetUrl } from '@/lib/summerAssets';

type Crop = [x: number, y: number, size: number, angle: number];

const subjects: [Botanical | 'petal', Crop, Crop][] = [
  ['leaf', [5, 10, 32, -24], [4, 10, 34, -22]],
  ['leaf', [95, 92, 30, 14], [95, 92, 32, 12]],
  ['whole', [16.7, 61, 20, -6], [23.5, 66.5, 30, -6]],
  ['leaf', [16.2, 48.5, 13, -18], [22.5, 57, 17, -18]],
  ['slice', [84, 41, 22, 16], [76.5, 35.5, 29, 14]],
  ['slice', [23.5, 21.5, 11, -12], [23.5, 22.5, 16, -10]],
  ['blossom', [25, 68, 9, 10], [34, 72, 13, 12]],
  ['blossom', [70, 24, 8, -14], [64, 23, 11, -12]],
  ['petal', [48, 22, 5.5, 18], [50, 20, 7, 18]],
  ['petal', [76, 67, 6, -28], [76, 69, 8, -24]],
];

/**
 * Lightweight summer coastline fallback rendered while WebGL initializes,
 * under prefers-reduced-motion: reduce, or if WebGL context is unavailable.
 */
export function CorridorCssFallback() {
  return (
    <div data-testid="corridor-css-fallback" className="fallback-world" aria-hidden="true">
      <div className="fallback-sky" />
      <div className="fallback-sun" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        alt=""
        src={summerAssetUrl('cloudsLeft')}
        className="fallback-cloud fallback-cloud-left"
        width={1536}
        height={1024}
        fetchPriority="high"
        decoding="async"
      />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        alt=""
        src={summerAssetUrl('cloudsRight')}
        className="fallback-cloud fallback-cloud-right"
        width={1536}
        height={1024}
        decoding="async"
      />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        alt=""
        src={summerAssetUrl('distantIsland')}
        className="fallback-island"
        width={1024}
        height={512}
        fetchPriority="low"
        decoding="async"
      />
      <div className="fallback-sea" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        alt=""
        src={summerAssetUrl('shorelineSand')}
        className="fallback-shore"
        width={1536}
        height={1024}
        fetchPriority="high"
        decoding="async"
      />
      <div className="macro-layer">
        {subjects.map(([kind, wide, tall], i) => {
          const src = kind === 'petal' ? summerAssetUrl('yuzuPetal') : botanicalUrl(kind);
          const isPrimaryHeroYuzu = kind === 'whole';
          return (
            <div
              key={i}
              style={
                {
                  '--x': `${wide[0]}%`,
                  '--y': `${wide[1]}%`,
                  '--size': `${wide[2]}vmin`,
                  '--roll': `${wide[3]}deg`,
                  '--tx': `${tall[0]}%`,
                  '--ty': `${tall[1]}%`,
                  '--ts': `${tall[2]}vmin`,
                  '--tr': `${tall[3]}deg`,
                } as React.CSSProperties
              }
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                alt=""
                width={512}
                height={512}
                src={src}
                fetchPriority={isPrimaryHeroYuzu ? undefined : 'low'}
                decoding="async"
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
