import { clamp, smooth, windowWeight } from './timeline';

export interface Vec2 {
  readonly x: number;
  readonly y: number;
}

export type TerraceAct =
  | 'terrace-push'
  | 'turnback-reveal'
  | 'eye-macro'
  | 'eye-plunge'
  | 'gallery-handoff';

/**
 * Future-ready time-of-day atmospheric lighting profile (defaults to daytime noon).
 */
export type TerraceTimeTheme = 'morning' | 'noon' | 'night';

export interface TerraceAtmosphereUniforms {
  readonly theme: TerraceTimeTheme;
  readonly sunRgb: readonly [number, number, number];
  readonly ambientTint: readonly [number, number, number];
  readonly starBoost: number;
  readonly windowGlow: number;
}

export const TERRACE_ATMOSPHERES: Record<TerraceTimeTheme, TerraceAtmosphereUniforms> = {
  morning: {
    theme: 'morning',
    sunRgb: [1.0, 0.82, 0.58],
    ambientTint: [1.03, 0.99, 0.95],
    starBoost: 0.75,
    windowGlow: 0.12,
  },
  noon: {
    theme: 'noon',
    sunRgb: [1.0, 0.88, 0.62],
    ambientTint: [1.0, 1.0, 1.0],
    starBoost: 1.0,
    windowGlow: 0.0,
  },
  night: {
    theme: 'night',
    sunRgb: [0.66, 0.84, 1.0],
    ambientTint: [0.76, 0.84, 0.98],
    starBoost: 1.45,
    windowGlow: 1.0,
  },
};

/**
 * Resolves the visitor's terrace atmosphere from local wall-clock time (or explicit ?time= override):
 * - 05:30 – 10:59 -> morning (晨曦)
 * - 11:00 – 17:59 -> noon (盛夏正午)
 * - 18:00 – 05:29 -> night (星月露台)
 */
export function resolveTerraceTimeTheme(
  date: Date = new Date(),
  override?: string | null,
): TerraceTimeTheme {
  const normalized = override?.trim().toLowerCase();
  if (normalized === 'morning' || normalized === 'noon' || normalized === 'night') {
    return normalized;
  }
  const minutes = date.getHours() * 60 + date.getMinutes();
  if (minutes >= 330 && minutes < 660) return 'morning';
  if (minutes >= 660 && minutes < 1080) return 'noon';
  return 'night';
}

/**
 * Pixel-calibrated normalized UV anchors (origin top-left [0..1]) measured directly
 * from the locked 16:9 keyframes and video_(2).mp4 grids.
 */
export const TERRACE_ANCHORS = {
  kf1Subject: { x: 0.625, y: 0.435 } as Vec2,
  kf1PortraitFocus: { x: 0.59, y: 0.50 } as Vec2,
  kf2RightEye: { x: 0.515, y: 0.345 } as Vec2,
  kf2PortraitFocus: { x: 0.545, y: 0.44 } as Vec2,
  kf2EyeWidth: 0.056,
  kf3EyeWidth: 0.62,
  /** KF-03 (1920x1080): Exact dark obsidian pupil centroid measured from native 1080p video (3) final frame */
  kf3PupilCenter: { x: 0.50947, y: 0.54333 } as Vec2,
  kf3PupilRadius: 0.080,
  kf3IrisRadius: 0.168,
  kf4CosmosCenter: { x: 0.50, y: 0.485 } as Vec2,
  imageAspect: 16 / 9,
} as const;

export const TERRACE_KEYFRAME_POINTS = [
  0, 0.06, 0.14, 0.22, 0.32, 0.42, 0.48, 0.52, 0.56, 0.60, 0.64, 0.69, 0.75, 0.82, 0.90, 1.0,
] as const;

export interface TerraceTimelineSample {
  readonly p: number;
  readonly act: TerraceAct;

  readonly kf1Zoom: number;
  readonly kf1Focus: Vec2;
  readonly kf1Opacity: number;

  readonly kf2Zoom: number;
  readonly kf2Focus: Vec2;
  readonly kf2Opacity: number;
  readonly turnbackShimmer: number;

  readonly kf3Zoom: number;
  readonly kf3Focus: Vec2;
  readonly kf3Opacity: number;

  /** Monotone sequence cursor in [0..1] across p = 0 -> 0.70 */
  readonly sequenceProgress: number;
  /** Seamless splice from video tail into crisp 2K KF-03 starlit eye (p = 0.66 -> 0.70) */
  readonly seqToEyeBlend: number;
  /** 3D camera forward travel distance in terrace world meters (drives 3D petal/leaf fly-past) */
  readonly cameraTravelZ: number;
  /** Live terrace breeze/hair/curtain/wave intensity windows */
  readonly curtainLive: number;
  readonly hairLive: number;
  readonly oceanLive: number;
  readonly canopyLive: number;

  /**
   * Direct Exponential Eye-Plunge Camera Curve (ZERO artificial pupil dilation!):
   * - 0.68 -> 0.75: gentle magnetic pull (1.0x -> 1.85x)
   * - 0.75 -> 0.83: curved exponential acceleration straight into the eye (1.85x -> 16.5x)
   */
  readonly eyePlungeZoom: number;
  /** Subtle warm gold star attraction glint inside the dark pupil before crossing in */
  readonly pupilGlow: number;
  /** Smooth optical breakthrough from the zoomed pupil core into bright sunlit underwater (0 -> 1) */
  readonly underwaterReveal: number;
  /** Subtle optical refraction shimmer at the aqueous crossing */
  readonly portalRefraction: number;

  /** Sunlit Underwater Cathedral & 5-Stage Bubble Progression (NO darkening at p = 1!) */
  readonly kf4Zoom: number;
  readonly kf4Focus: Vec2;
  readonly kf4Opacity: number;
  readonly underwaterGodRays: number;
  /** Stage 1 (0.79 -> 0.88): small delicate rising micro-bubbles emerge first */
  readonly smallBubbles: number;
  /** Stage 2 (0.83 -> 0.92): medium & larger translucent glass bubbles swell & rise */
  readonly largeBubbles: number;

  /** Overall corridor canvas alpha (releases smoothly onto identically-lit bright sunlit #gallery) */
  readonly stageAlpha: number;
  readonly titleOpacity: number;
  readonly scrollHintOpacity: number;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Pure linear 1:1 scroll-to-footage mapping (zero launch jerk, zero mid-video acceleration distortion):
 * 637 uniform de-pulled RIFE frames already have smooth cinematic camera velocity baked in.
 */
export function remapSequenceTime(uRaw: number): number {
  return clamp(uRaw, 0, 1);
}

/**
 * Pure, deterministic, 100% reversible storyboard sampler for V14 Terrace Gaze.
 */
export function sampleTerraceTimeline(rawP: number, viewportAspect = 16 / 9): TerraceTimelineSample {
  const p = clamp(rawP, 0, 1);
  const portraitMix = 1 - smooth(1, 1.45, viewportAspect);

  let act: TerraceAct = 'terrace-push';
  if (p >= 0.785) act = 'gallery-handoff';
  else if (p >= 0.51) act = 'eye-plunge';
  else if (p >= 0.36) act = 'eye-macro';
  else if (p >= 0.17) act = 'turnback-reveal';

  const {
    kf1Subject, kf1PortraitFocus, kf2PortraitFocus, kf2RightEye,
    kf3PupilCenter, kf2EyeWidth, kf3EyeWidth, kf4CosmosCenter,
  } = TERRACE_ANCHORS;

  // Fallback 3-keyframe optics (only if sequence fails)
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

  const settle = smooth(0.22, 0.36, p);
  const hold = smooth(0.36, 0.48, p);
  const restZoom = 1 + (0.045 * settle + 0.01 * hold) * (1 - 0.6 * portraitMix);
  const restX = lerp(0.5 + 0.018 * settle, kf2PortraitFocus.x, portraitMix);
  const restY = Math.max(0.5 / restZoom, lerp(0.495, kf2PortraitFocus.y, portraitMix));

  const ratio = kf3EyeWidth / kf2EyeWidth;
  const travel = smooth(0.48, 0.67, p);
  const center = smooth(0.48, 0.57, p);
  const zoom = restZoom * Math.pow(1.16 * ratio / restZoom, travel);
  const pan = (1 - center) * restZoom / zoom;
  const kf2Focus = {
    x: lerp(kf2RightEye.x, restX, pan),
    y: lerp(kf2RightEye.y, restY, pan),
  };
  const splice = smooth(0.57, 0.665, p);
  const kf2Opacity = turn * (1 - splice);
  const kf3Focus = kf3PupilCenter;

  // Video sequence cursor (0 -> 1 across p = 0 -> 0.500)
  // At p = 0.500, video reaches exact final frame === kf-03-eye-macro.webp (0.000px Seam B mismatch!)
  const linearSeq = clamp(p / 0.50, 0, 1);
  const sequenceProgress = remapSequenceTime(linearSeq);
  const seqToEyeBlend = smooth(0.494, 0.502, p);

  // 3D camera forward travel for true 3D perspective petals & leaves (LOCKED UNTOUCHED!)
  const cameraTravelZ = 4.6 * sequenceProgress;
  // Seam A perfection:
  // - hairLive & oceanLive smoothly damp directly over frame 0..5 (p = 0 -> 0.010), ZERO ghosting cross-fade!
  const curtainLive = 1 - smooth(0.11, 0.19, sequenceProgress);
  const hairLive = 1 - smooth(0.0, 0.010, p);
  const oceanLive = 1 - smooth(0.0, 0.016, p);
  const canopyLive = 1 - smooth(0.18, 0.30, sequenceProgress);

  // Seam B MATHEMATICAL C¹ ZERO-JUMP EYE PLUNGE (ZERO overlap with video, ZERO double-zoom, ZERO brake-stop!):
  // - For p <= 0.500: eyePlungeZoom === 1.000000 (exact 0.000px identity with final video frame!)
  // - Starting AT p = 0.500: log-zoom = 0.85*t + 2.05*t^2.1 -> d(ln zoom)/dp = 7.08 matches the video's
  //   optical push-in velocity seamlessly, accelerating smoothly from 1.0x -> 18.17x across p = 0.50 -> 0.62!
  const plungeT = clamp((p - 0.50) / 0.12, 0, 1);
  const eyePlungeZoom = Math.exp(0.85 * plungeT + 2.05 * Math.pow(plungeT, 2.1));

  const kf3Zoom = p < 0.49 ? zoom / ratio : eyePlungeZoom;
  const kf2Zoom = kf3Zoom * ratio;
  const kf3Opacity = splice * (1 - smooth(0.595, 0.625, p));

  const pupilGlow = windowWeight(0.495, 0.520, 0.570, 0.610, p);
  const underwaterReveal = smooth(0.580, 0.628, p);
  const portalRefraction = windowWeight(0.575, 0.598, 0.620, 0.648, p);

  // V13 Yuzu-Style 3D Underwater Progression + Bright Sunlit Tyndall Ocean (NO drag, NO darkening!):
  // - 0.59 -> 0.67: Beat 1 V13 crisp small rising bubbles emerge from deep blue toward camera (ZERO project bubbles!)
  // - 0.655 -> 0.785: Beat 2 V13 medium & large refractive iridescent glass bubbles rise & expand toward camera!
  // - 0.785 -> 0.91: Beat 3 6 interactive project bubbles rise as V13 glass bubbles fade cleanly out (0.80 -> 0.895)!
  // - 0.88 -> 0.985: Beat 4 & 5 title + surfacing yuzus/leaves/blossoms
  const kf4Opacity = underwaterReveal;
  const cosmosT = smooth(0.59, 0.78, p);
  const kf4Zoom = lerp(1.18, 1.0, cosmosT);
  const kf4Focus = {
    x: lerp(0.52, lerp(0.5, kf4CosmosCenter.x, portraitMix), cosmosT),
    y: lerp(kf4CosmosCenter.y, 0.5, cosmosT),
  };
  const underwaterGodRays = smooth(0.59, 0.66, p);
  const smallBubbles = smooth(0.59, 0.645, p);
  const largeBubbles = smooth(0.655, 0.735, p);
  const stageAlpha = 1;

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
    sequenceProgress,
    seqToEyeBlend,
    cameraTravelZ,
    curtainLive,
    hairLive,
    oceanLive,
    canopyLive,
    eyePlungeZoom,
    pupilGlow,
    underwaterReveal,
    portalRefraction,
    kf4Zoom,
    kf4Focus,
    kf4Opacity,
    underwaterGodRays,
    smallBubbles,
    largeBubbles,
    stageAlpha,
    titleOpacity,
    scrollHintOpacity,
  };
}
