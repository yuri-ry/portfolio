import type { QualityProfile, QualityTier } from './types';

export const DESKTOP_QUALITY: QualityProfile = {
  tier: 'desktop-high',
  maxDpr: 1.5,
  oceanMainSegX: 160,
  oceanMainSegZ: 128,
  oceanImpactSeg: 96,
  oceanImpactSpan: 2.4,
  geometricWaveCount: 4,
  detailNormalLayers: 2,
  causticLayers: 2,
  botanicalCount: 31,
  heroSphereSegW: 48,
  heroSphereSegH: 32,
  crownSegRadial: 128,
  crownSegHeight: 12,
  splashDropletCount: 48,
  underwaterBubbleCount: 96,
  airDustCount: 72,
  godRayCount: 7,
  refractionRtScale: 1.0,
} as const;

export const MOBILE_QUALITY: QualityProfile = {
  tier: 'mobile-lite',
  maxDpr: 1.25,
  oceanMainSegX: 96,
  oceanMainSegZ: 64,
  oceanImpactSeg: 48,
  oceanImpactSpan: 2.4,
  geometricWaveCount: 2,
  detailNormalLayers: 1,
  causticLayers: 1,
  botanicalCount: 15,
  heroSphereSegW: 32,
  heroSphereSegH: 20,
  crownSegRadial: 64,
  crownSegHeight: 8,
  splashDropletCount: 24,
  underwaterBubbleCount: 44,
  airDustCount: 32,
  godRayCount: 4,
  refractionRtScale: 0.75,
} as const;

export function selectQualityTier(width: number, finePointer: boolean): QualityTier {
  return width >= 768 && finePointer ? 'desktop-high' : 'mobile-lite';
}

export function getQualityProfile(width: number, finePointer: boolean): QualityProfile {
  return selectQualityTier(width, finePointer) === 'desktop-high'
    ? DESKTOP_QUALITY
    : MOBILE_QUALITY;
}
