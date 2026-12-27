import { clamp, smooth, windowWeight } from './timeline';

export interface Vec2 {
  readonly x: number;
  readonly y: number;
}

export type TerraceAct =
  | 'terrace-push'
  | 'turnback-reveal'
  | 'eye-macro'
  | 'iris-portal'
  | 'gallery-handoff';

/**
 * Pixel-calibrated normalized UV anchors (origin top-left [0..1]) measured directly
 * from the locked 16:9 keyframes via 20x20 coordinate grids.
 */
export const TERRACE_ANCHORS = {
  /** KF-01 (1672x941): Woman's upper-back / shoulder gaze anchor & silhouette center */
  kf1Subject: { x: 0.625, y: 0.435 } as Vec2,
  /** KF-01 portrait safe-crop focus (bias toward the full standing silhouette) */
  kf1PortraitFocus: { x: 0.59, y: 0.50 } as Vec2,
  /** KF-02 (1344x756): Viewer's right-side eye (closest to camera, inner corner left, outer right) */
  kf2RightEye: { x: 0.575, y: 0.278 } as Vec2,
  /** KF-02 portrait beauty focal center (face + bare off-shoulder collarbone) */
  kf2PortraitFocus: { x: 0.565, y: 0.415 } as Vec2,
  kf2EyeWidth: 0.056,
  kf3EyeWidth: 0.62,
  /** KF-03 (1344x756): Center of the miniature ocean-bubble sphere inside the right eye pupil */
  kf3PupilCenter: { x: 0.500, y: 0.490 } as Vec2,
  /** KF-03 normalized radii relative to image height */
  kf3PupilRadius: 0.115,
  kf3IrisRadius: 0.215,
  /** KF-04 (1344x756): Underwater bubble cosmos focal center */
  kf4CosmosCenter: { x: 0.545, y: 0.485 } as Vec2,
  /** Reference 16:9 aspect ratio shared by all 4 locked keyframes */
  imageAspect: 16 / 9,
} as const;

export const TERRACE_KEYFRAME_POINTS = [
  0, 0.1, 0.22, 0.34, 0.44, 0.48, 0.58, 0.62, 0.65, 0.68, 0.72, 0.78, 0.84, 0.9, 0.96, 1.0,
] as const;

export interface TerraceTimelineSample {
  readonly p: number;
  readonly act: TerraceAct;

  /** Layer 1 (KF-01 Terrace): zoom, focal UV, opacity */
  readonly kf1Zoom: number;
  readonly kf1Focus: Vec2;
  readonly kf1Opacity: number;

  /** Layer 2 (KF-02 Turn-back): zoom, focal UV, opacity, directional light-sweep warmth */
  readonly kf2Zoom: number;
  readonly kf2Focus: Vec2;
  readonly kf2Opacity: number;
  readonly turnbackShimmer: number;

  /** Layer 3 (KF-03 Right-Eye Macro): zoom, focal UV, opacity, radial blend softness */
  readonly kf3Zoom: number;
  readonly kf3Focus: Vec2;
  readonly kf3Opacity: number;

  /** Iris Portal transition (0 = closed eye reflection, 1 = full-viewport underwater cosmos) */
  readonly portalOpen: number;
  /** Optical refraction & chromatic dispersion energy peaking as camera crosses pupil film */
  readonly portalRefraction: number;
  /** Subtle warm sunlit glint inside pupil before breakthrough */
  readonly pupilGlow: number;

  /** Layer 4 (KF-04 Underwater Bubble Cosmos): zoom, focal UV, opacity, god-ray intensity */
  readonly kf4Zoom: number;
  readonly kf4Focus: Vec2;
  readonly kf4Opacity: number;
  readonly underwaterGodRays: number;
  readonly risingBubbles: number;

  /** Overall stage alpha (fades smoothly to 0 from 0.90..0.992 so #gallery 3D bubbles shine cleanly) */
  readonly stageAlpha: number;
  /** Blend toward #0d6ea8 deep-ocean gallery base color in final handoff */
  readonly galleryColorMatch: number;

  /** Optional sequence frame normalized cursor (0..1 across Acts 1-3 if video sequence is imported) */
  readonly sequenceProgress: number;

  /** Hero typography & scroll-cue opacities */
  readonly titleOpacity: number;
  readonly scrollHintOpacity: number;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Pure, deterministic, 100% reversible storyboard sampler for V14 Terrace Gaze.
 * Synchronizes cleanly with the existing gallery handoff breakpoints (GALLERY_START_P = 0.78,
 * GALLERY_INTERACTIVE_P = 0.93, VISUAL_COMPLETE_P = 0.994, SETTLED_P = 1.0).
 */
export function sampleTerraceTimeline(rawP: number, viewportAspect = 16 / 9): TerraceTimelineSample {
  const p = clamp(rawP, 0, 1);
  const portraitMix = 1 - smooth(1, 1.45, viewportAspect);

  // Determine narrative act for diagnostics & telemetry
  let act: TerraceAct = 'terrace-push';
  if (p >= 0.88) act = 'gallery-handoff';
  else if (p >= 0.72) act = 'iris-portal';
  else if (p >= 0.50) act = 'eye-macro';
  else if (p >= 0.24) act = 'turnback-reveal';

  // The terrace camera arcs around her shoulder. On phones, limit the push
  // and tilt down just enough to keep the boots above the bottom crop.
  const {
    kf1Subject, kf1PortraitFocus, kf2PortraitFocus, kf2RightEye,
    kf3PupilCenter, kf2EyeWidth, kf3EyeWidth, kf4CosmosCenter,
  } = TERRACE_ANCHORS;
  const push = smooth(0, 0.305, p);
  const arc = 4 * push * (1 - push);
  const approach = smooth(0.185, 0.305, p) * (1 - portraitMix);
  const kf1Zoom = 1 + lerp(0.72, 0.32, portraitMix) * push + 3.05 * approach;
  const kf1Focus = {
    x: lerp(lerp(0.5, kf1PortraitFocus.x, portraitMix), kf1Subject.x, push)
      - lerp(0.025, 0.004, portraitMix) * arc - 0.012 * approach,
    y: lerp(0.5, lerp(kf1Subject.y, 0.51, portraitMix), push) - 0.008 * arc,
  };
  const turn = smooth(0.22, 0.32, p);
  const kf1Opacity = 1 - turn;
  const turnbackShimmer = windowWeight(0.215, 0.267, 0.276, 0.355, p);

  // Ease through the turn, then travel only 1% during the gaze hold.
  const settle = smooth(0.22, 0.36, p);
  const hold = smooth(0.36, 0.48, p);
  const restZoom = 1 + (0.045 * settle + 0.01 * hold) * (1 - 0.6 * portraitMix);
  const restX = lerp(0.5 + 0.018 * settle, kf2PortraitFocus.x - 0.01, portraitMix);
  const restY = Math.max(0.5 / restZoom, lerp(0.495, kf2PortraitFocus.y, portraitMix));

  // One log-space dolly. Recenter in screen space so magnification never
  // amplifies residual pan. Both optical axes are locked before the splice.
  const ratio = kf3EyeWidth / kf2EyeWidth;
  const travel = smooth(0.48, 0.685, p);
  const center = smooth(0.48, 0.575, p);
  const zoom = restZoom * Math.pow(1.16 * ratio / restZoom, travel);
  const pan = (1 - center) * restZoom / zoom;
  const kf2Focus = {
    x: lerp(kf2RightEye.x, restX, pan),
    y: lerp(kf2RightEye.y, restY, pan),
  };
  const splice = smooth(0.575, 0.675, p);
  const kf2Opacity = turn * (1 - splice);
  const kf3Opacity = splice * (1 - smooth(0.86, 0.88, p));
  const kf3Focus = kf3PupilCenter;
  const kf3Zoom = zoom / ratio + 0.16 * smooth(0.66, 0.74, p)
    + 1.65 * smooth(0.72, 0.88, p);
  const kf2Zoom = kf3Zoom * ratio;
  const pupilGlow = windowWeight(0.605, 0.695, 0.723, 0.765, p);

  // Dissolve only the miniature reflection first. Keep the surrounding
  // iris opaque until the refracting aperture has cleared every corner.
  const portalOpen = smooth(0.72, 0.88, p);
  const portalRefraction = windowWeight(0.72, 0.765, 0.81, 0.88, p);
  const kf4Opacity = smooth(0.72, 0.755, p);
  const cosmosT = smooth(0.72, 0.90, p);
  const kf4Zoom = lerp(1.32, 1.025, cosmosT);
  const kf4Focus = {
    x: lerp(0.58, lerp(0.5, kf4CosmosCenter.x + 0.035, portraitMix), cosmosT),
    y: lerp(kf4CosmosCenter.y, 0.5, cosmosT),
  };
  const underwaterGodRays = windowWeight(0.73, 0.82, 0.90, 0.965, p);
  const risingBubbles = windowWeight(0.745, 0.84, 0.91, 0.975, p);
  const galleryColorMatch = smooth(0.86, 0.955, p);
  const stageAlpha = 1 - smooth(0.90, 0.992, p);
  const sequenceProgress = clamp(p / 0.72, 0, 1);

  // Typography exits gracefully as camera leaves terrace balustrade
  const titleOpacity = 1 - smooth(0.02, 0.15, p);
  const scrollHintOpacity = 1 - smooth(0.01, 0.09, p);

  return {
    p,
    act,
    kf1Zoom,
    kf1Focus,
    kf1Opacity,
    kf2Zoom,
    kf2Focus,
    kf2Opacity,
    turnbackShimmer,
    kf3Zoom,
    kf3Focus,
    kf3Opacity,
    portalOpen,
    portalRefraction,
    pupilGlow,
    kf4Zoom,
    kf4Focus,
    kf4Opacity,
    underwaterGodRays,
    risingBubbles,
    stageAlpha,
    galleryColorMatch,
    sequenceProgress,
    titleOpacity,
    scrollHintOpacity,
  };
}
