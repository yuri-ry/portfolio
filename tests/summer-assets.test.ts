import { afterEach, describe, expect, it } from 'vitest';
import {
  REQUIRED_SUMMER_ASSET_KEYS,
  SUMMER_ASSET_SPECS,
  getAllDiveTextureManifest,
  getRequiredSummerAssetUrls,
  summerAssetUrl,
} from '@/lib/summerAssets';

const originalBasePath = process.env.NEXT_PUBLIC_BASE_PATH;

afterEach(() => {
  if (originalBasePath === undefined) {
    delete process.env.NEXT_PUBLIC_BASE_PATH;
  } else {
    process.env.NEXT_PUBLIC_BASE_PATH = originalBasePath;
  }
});

describe('V11 summerAssets manifest', () => {
  it('declares exactly 5 required layered assets and 1 optional angled slice', () => {
    expect(REQUIRED_SUMMER_ASSET_KEYS).toEqual([
      'cloudsLeft',
      'cloudsRight',
      'distantIsland',
      'shorelineSand',
      'yuzuPetal',
    ]);
    expect(SUMMER_ASSET_SPECS.filter((s) => !s.required).map((s) => s.key)).toEqual([
      'yuzuSliceAngled',
    ]);
  });

  it('normalizes paths cleanly for both root and /portfolio basePath', () => {
    delete process.env.NEXT_PUBLIC_BASE_PATH;
    expect(summerAssetUrl('cloudsLeft')).toBe('/art/summer-dive/clouds-left.webp');
    expect(Object.values(getRequiredSummerAssetUrls()).every((u) => u.startsWith('/art/'))).toBe(
      true,
    );

    process.env.NEXT_PUBLIC_BASE_PATH = '/portfolio';
    expect(summerAssetUrl('distantIsland')).toBe(
      '/portfolio/art/summer-dive/distant-island-lighthouse.webp',
    );
    const manifest = getAllDiveTextureManifest();
    expect(manifest.length).toBe(10); // 4 reused botanicals + 5 required + 1 optional
    expect(manifest.every((entry) => entry.url.startsWith('/portfolio/art/'))).toBe(true);
  });
});
