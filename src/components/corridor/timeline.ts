import type {
  CameraPose,
  DivePlantKind,
  DiveTimelineSample,
  HeroPose,
  RippleEvent,
  SplashState,
  UnderwaterState,
  Vec3Tuple,
  WaterState,
  WaterWaveSpec,
} from './types';

export const DEG_TO_RAD = Math.PI / 180;
export const RAD_TO_DEG = 180 / Math.PI;

export const CAMERA_NEAR = 0.03;
export const CAMERA_FAR = 128;
export const HERO_RADIUS = 0.18;
export const GRAVITY_ACCEL = 58; // world units / p^2
export const WATER_IOR = 1.333;
export const SNELL_CRITICAL_DEG = Math.asin(1 / WATER_IOR) * RAD_TO_DEG;
export const SNELL_MIN_ELEVATION_DEG = 90 - SNELL_CRITICAL_DEG;

export const GALLERY_START_P = 0.78;
/** Project bubbles begin rising cleanly right after compact V13-style small -> glass bubble waves */
export const PROJECT_BUBBLE_START_P = 0.785;
export const LIVE_PHYSICS_P = 0.9;
export const GALLERY_INTERACTIVE_P = 0.93;
export const VISUAL_COMPLETE_P = 0.994;
export const SETTLED_P = 1.0;

// Unified deep-ocean blue palette matching underwater dive -> gallery seamlessly
export const DEEP_OCEAN_GALLERY_HEX = '#0d6ea8';

export const GRAVITY_WEIGHTS: Record<DivePlantKind, number> = {
  whole: 1.0,
  slice: 0.62,
  leaf: 0.38,
  blossom: 0.3,
  petal: 0.22,
};

const SUN_LEN = Math.hypot(0.68, 0.72, -0.35);
export const SUN_DIRECTION: Vec3Tuple = {
  x: 0.68 / SUN_LEN,
  y: 0.72 / SUN_LEN,
  z: -0.35 / SUN_LEN,
};

export const KEYFRAME_PROGRESS_POINTS = [
  0, 0.08, 0.15, 0.23, 0.3, 0.38, 0.45, 0.5, 0.54, 0.58, 0.62, 0.68, 0.75, 0.82, 0.9, 1.0,
] as const;

export const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));

export const smooth = (lo: number, hi: number, value: number) => {
  if (hi <= lo) return value >= hi ? 1 : 0;
  const t = clamp((value - lo) / (hi - lo), 0, 1);
  return t * t * (3 - 2 * t);
};

export const windowWeight = (a: number, b: number, c: number, d: number, p: number) =>
  smooth(a, b, p) * (1 - smooth(c, d, p));

// Two Hermite segments share their tangent at the start of the 200dvh sticky runway.
export function passageProgress(offset: number, runLength: number, viewportHeight: number): number {
  const H = Math.max(1, viewportHeight);
  const L = Math.max(H * 1.25, runLength);
  if (offset <= 0) return 0;
  if (offset >= L) return 1;
  const tail = clamp(2 * H, L * 0.1, L / 2);
  const split = L - tail;
  const remaining = 1 - GALLERY_START_P;
  if (offset <= split) {
    const t = offset / split;
    const tangent = remaining * split / tail;
    return GALLERY_START_P * t * t * (3 - 2 * t) + tangent * t * t * (t - 1);
  }
  const t = (offset - split) / tail;
  return GALLERY_START_P + remaining * (t + t * t * (1 - t));
}

export function scrollOffsetForProgress(
  targetP: number,
  runLength: number,
  viewportHeight: number,
): number {
  const p = clamp(targetP, 0, 1);
  const L = Math.max(Math.max(1, viewportHeight) * 1.25, runLength);
  if (p <= 0) return 0;
  if (p >= 1) return L;
  let lo = 0;
  let hi = L;
  for (let i = 0; i < 36; i++) {
    const mid = (lo + hi) * 0.5;
    if (passageProgress(mid, L, viewportHeight) < p) lo = mid;
    else hi = mid;
  }
  return (lo + hi) * 0.5;
}

// ---------------------------------------------------------------------------
// Shape-preserving monotone cubic Hermite interpolation (PCHIP)
// ---------------------------------------------------------------------------
interface ScalarKnot {
  readonly p: number;
  readonly v: number;
  readonly m?: number;
}

function buildPchipTangents(knots: readonly ScalarKnot[]): number[] {
  const n = knots.length;
  const h: number[] = [];
  const d: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const dx = knots[i + 1]!.p - knots[i]!.p;
    h.push(dx);
    d.push((knots[i + 1]!.v - knots[i]!.v) / dx);
  }
  const m = new Array<number>(n).fill(0);
  m[0] = knots[0]!.m ?? d[0]!;
  m[n - 1] = knots[n - 1]!.m ?? d[n - 2]!;
  for (let i = 1; i < n - 1; i++) {
    if (knots[i]!.m !== undefined) {
      m[i] = knots[i]!.m!;
      continue;
    }
    const dPrev = d[i - 1]!;
    const dNext = d[i]!;
    if (dPrev * dNext <= 0) {
      m[i] = 0;
    } else {
      const w1 = 2 * h[i]! + h[i - 1]!;
      const w2 = h[i]! + 2 * h[i - 1]!;
      m[i] = (w1 + w2) / (w1 / dPrev + w2 / dNext);
    }
  }
  return m;
}

function evalPchip(knots: readonly ScalarKnot[], tangents: readonly number[], p: number): number {
  const clamped = clamp(p, knots[0]!.p, knots[knots.length - 1]!.p);
  if (clamped <= knots[0]!.p) return knots[0]!.v;
  const last = knots.length - 1;
  if (clamped >= knots[last]!.p) return knots[last]!.v;
  let i = 0;
  while (i < last - 1 && clamped > knots[i + 1]!.p) i++;
  const x0 = knots[i]!.p;
  const x1 = knots[i + 1]!.p;
  const dx = x1 - x0;
  const t = (clamped - x0) / dx;
  const t2 = t * t;
  const t3 = t2 * t;
  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + t;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;
  return (
    h00 * knots[i]!.v + h10 * dx * tangents[i]! + h01 * knots[i + 1]!.v + h11 * dx * tangents[i + 1]!
  );
}

// ---------------------------------------------------------------------------
// Underwater vertical descent: strictly monotone deceleration (0.62 -> 1.0)
// Camera keeps moving smoothly DOWNWARD and looking DOWNWARD (never pitches up!)
// ---------------------------------------------------------------------------
const UW_P = [0.62, 0.68, 0.75, 0.82, 0.9, 1.0] as const;
const UW_V = [15.5, 13.0, 10.2, 7.2, 3.6, 0.0] as const;
const UW_Y: number[] = (() => {
  const ys = [-0.72];
  for (let i = 0; i < UW_P.length - 1; i++) {
    const L = UW_P[i + 1]! - UW_P[i]!;
    const v0 = UW_V[i]!;
    const v1 = UW_V[i + 1]!;
    ys.push(ys[i]! - 0.5 * (v0 + v1) * L);
  }
  return ys;
})();

export function underwaterVerticalSpeed(p: number): number {
  const clamped = clamp(p, 0.62, 1.0);
  for (let i = 0; i < UW_P.length - 1; i++) {
    const p0 = UW_P[i]!;
    const p1 = UW_P[i + 1]!;
    if (clamped <= p1) {
      const t = (clamped - p0) / (p1 - p0);
      return UW_V[i]! + (UW_V[i + 1]! - UW_V[i]!) * t;
    }
  }
  return 0;
}

export function underwaterCameraY(p: number): number {
  const clamped = clamp(p, 0.62, 1.0);
  for (let i = 0; i < UW_P.length - 1; i++) {
    const p0 = UW_P[i]!;
    const p1 = UW_P[i + 1]!;
    if (clamped <= p1) {
      const delta = clamped - p0;
      const L = p1 - p0;
      const v0 = UW_V[i]!;
      const v1 = UW_V[i + 1]!;
      return UW_Y[i]! - v0 * delta - ((v1 - v0) * delta * delta) / (2 * L);
    }
  }
  return UW_Y[UW_Y.length - 1]!;
}

// ---------------------------------------------------------------------------
// V11.2 Smooth-Arc Cruise-to-Vertical-Plunge Camera Keyframes:
// 1. 0.00 -> 0.25: Steady level forward cruise from sandy shallows into deep blue sea
// 2. 0.25 -> 0.52: Wide, silky curved transition into vertical downward plunge (no jolt!)
// 3. 0.52 -> 0.58: Slow-motion water impact & smooth vertical breach through (0,0,0)
// 4. 0.58 -> 1.00: Continuous calm downward descent looking downward (NEVER pitches back up)
// ---------------------------------------------------------------------------
const CAM_X_KNOTS: ScalarKnot[] = [
  { p: 0.0, v: 0.0, m: 0 },
  { p: 0.2, v: -0.06 },
  { p: 0.34, v: -0.14, m: 0 },
  { p: 0.46, v: -0.04 },
  { p: 0.52, v: 0.0, m: 0 },
  { p: 1.0, v: 0.0, m: 0 },
];
const CAM_X_TANGENTS = buildPchipTangents(CAM_X_KNOTS);

// Impact & breach happens cleanly over pure deep blue water at world (0, 0, -4.2) ->
// Keep world impact center at (0, 0, 0) while pushing shoreline further back (+Z) so (0, 0, 0)
// is deep open pure-blue water! Camera starts at Z = 16.0, cruises steadily forward to Z = 3.2
// over deep water, then arcs smoothly down to (0, 0, 0).
const CAM_Y_DESKTOP_KNOTS: ScalarKnot[] = [
  { p: 0.0, v: 3.6, m: 0 },
  { p: 0.15, v: 3.58 },
  { p: 0.24, v: 3.52 },
  { p: 0.32, v: 3.28 },
  { p: 0.4, v: 2.66 },
  { p: 0.46, v: 1.82 },
  { p: 0.5, v: 1.24 },
  { p: 0.54, v: 0.88 },
  { p: 0.58, v: 0.0 },
  { p: 0.62, v: -0.72, m: -UW_V[0] },
];
const CAM_Y_DESKTOP_TANGENTS = buildPchipTangents(CAM_Y_DESKTOP_KNOTS);

const CAM_Y_PORTRAIT_KNOTS: ScalarKnot[] = [
  { p: 0.0, v: 3.6, m: 0 },
  { p: 0.15, v: 3.58 },
  { p: 0.24, v: 3.54 },
  { p: 0.32, v: 3.36 },
  { p: 0.4, v: 2.86 },
  { p: 0.46, v: 2.15 },
  { p: 0.5, v: 1.6 },
  { p: 0.54, v: 1.32 },
  { p: 0.58, v: 0.0 },
  { p: 0.62, v: -0.72, m: -UW_V[0] },
];
const CAM_Y_PORTRAIT_TANGENTS = buildPchipTangents(CAM_Y_PORTRAIT_KNOTS);

const CAM_Z_DESKTOP_KNOTS: ScalarKnot[] = [
  { p: 0.0, v: 16.0 },
  { p: 0.15, v: 10.6 },
  { p: 0.24, v: 7.4 },
  { p: 0.32, v: 4.9 },
  { p: 0.4, v: 2.55 },
  { p: 0.46, v: 0.92 },
  { p: 0.5, v: 0.2 },
  { p: 0.54, v: 0.09 },
  { p: 0.58, v: 0.0 },
  { p: 0.68, v: -0.06 },
  { p: 0.85, v: -0.1 },
  { p: 1.0, v: -0.1, m: 0 },
];
const CAM_Z_DESKTOP_TANGENTS = buildPchipTangents(CAM_Z_DESKTOP_KNOTS);

const CAM_Z_PORTRAIT_KNOTS: ScalarKnot[] = [
  { p: 0.0, v: 16.0 },
  { p: 0.15, v: 10.6 },
  { p: 0.24, v: 7.4 },
  { p: 0.32, v: 4.95 },
  { p: 0.4, v: 2.65 },
  { p: 0.46, v: 1.08 },
  { p: 0.5, v: 0.28 },
  { p: 0.54, v: 0.14 },
  { p: 0.58, v: 0.0 },
  { p: 0.68, v: -0.06 },
  { p: 0.85, v: -0.1 },
  { p: 1.0, v: -0.1, m: 0 },
];
const CAM_Z_PORTRAIT_TANGENTS = buildPchipTangents(CAM_Z_PORTRAIT_KNOTS);

// Wide-radius silky pitch curve: level cruise -> smooth curve down -> stays looking down (-84°)
// NEVER snaps vertically and NEVER pitches back up underwater!
const CAM_PITCH_KNOTS: ScalarKnot[] = [
  { p: 0.0, v: 0, m: 0 },
  { p: 0.15, v: -1.5 },
  { p: 0.24, v: -4 },
  { p: 0.32, v: -14 },
  { p: 0.4, v: -36 },
  { p: 0.46, v: -62 },
  { p: 0.5, v: -78 },
  { p: 0.54, v: -84, m: 0 },
  { p: 0.62, v: -84, m: 0 },
  { p: 0.78, v: -82 },
  { p: 1.0, v: -80, m: 0 },
];
const CAM_PITCH_TANGENTS = buildPchipTangents(CAM_PITCH_KNOTS);

const CAM_FOV_DESKTOP_KNOTS: ScalarKnot[] = [
  { p: 0.0, v: 46, m: 0 },
  { p: 0.15, v: 47.5 },
  { p: 0.3, v: 49 },
  { p: 0.45, v: 52 },
  { p: 0.54, v: 56 },
  { p: 0.58, v: 58, m: 0 },
  { p: 0.72, v: 53 },
  { p: 0.88, v: 48, m: 0 },
  { p: 1.0, v: 48, m: 0 },
];
const CAM_FOV_DESKTOP_TANGENTS = buildPchipTangents(CAM_FOV_DESKTOP_KNOTS);

const CAM_FOV_PORTRAIT_KNOTS: ScalarKnot[] = [
  { p: 0.0, v: 54, m: 0 },
  { p: 0.15, v: 55.5 },
  { p: 0.3, v: 57 },
  { p: 0.45, v: 60 },
  { p: 0.54, v: 64 },
  { p: 0.58, v: 65, m: 0 },
  { p: 0.72, v: 58 },
  { p: 0.88, v: 52, m: 0 },
  { p: 1.0, v: 52, m: 0 },
];
const CAM_FOV_PORTRAIT_TANGENTS = buildPchipTangents(CAM_FOV_PORTRAIT_KNOTS);

// Gentle, monotone v0 transition from 0.618 (horizon framing) to 0.50 (centered dive) — zero oscillation!
const CAM_V0_KNOTS: ScalarKnot[] = [
  { p: 0.0, v: 0.618, m: 0 },
  { p: 0.15, v: 0.608 },
  { p: 0.28, v: 0.56 },
  { p: 0.42, v: 0.51 },
  { p: 0.5, v: 0.5, m: 0 },
  { p: 1.0, v: 0.5, m: 0 },
];
const CAM_V0_TANGENTS = buildPchipTangents(CAM_V0_KNOTS);

export function landscapeBlend(aspect: number): number {
  return smooth(0.65, 1.15, aspect);
}

export function sampleCameraPose(p: number, aspect: number): CameraPose {
  const cp = clamp(p, 0, 1);
  const wLand = landscapeBlend(aspect);
  const x = evalPchip(CAM_X_KNOTS, CAM_X_TANGENTS, cp);
  const y =
    cp <= 0.62
      ? evalPchip(CAM_Y_PORTRAIT_KNOTS, CAM_Y_PORTRAIT_TANGENTS, cp) * (1 - wLand) +
        evalPchip(CAM_Y_DESKTOP_KNOTS, CAM_Y_DESKTOP_TANGENTS, cp) * wLand
      : underwaterCameraY(cp);
  const z =
    evalPchip(CAM_Z_PORTRAIT_KNOTS, CAM_Z_PORTRAIT_TANGENTS, cp) * (1 - wLand) +
    evalPchip(CAM_Z_DESKTOP_KNOTS, CAM_Z_DESKTOP_TANGENTS, cp) * wLand;
  const pitchDeg = evalPchip(CAM_PITCH_KNOTS, CAM_PITCH_TANGENTS, cp);
  const fov =
    evalPchip(CAM_FOV_PORTRAIT_KNOTS, CAM_FOV_PORTRAIT_TANGENTS, cp) * (1 - wLand) +
    evalPchip(CAM_FOV_DESKTOP_KNOTS, CAM_FOV_DESKTOP_TANGENTS, cp) * wLand;
  const v0 = evalPchip(CAM_V0_KNOTS, CAM_V0_TANGENTS, cp);

  return {
    position: { x, y, z },
    pitch: pitchDeg * DEG_TO_RAD,
    pitchDeg,
    fov,
    v0,
    near: CAMERA_NEAR,
    far: CAMERA_FAR,
  };
}

export function projectPoint(
  point: Vec3Tuple,
  camera: CameraPose,
  aspect: number,
): { u: number; v: number; D: number } {
  const sinT = Math.sin(camera.pitch);
  const cosT = Math.cos(camera.pitch);
  const dx = point.x - camera.position.x;
  const dy = point.y - camera.position.y;
  const dz = point.z - camera.position.z;
  const D = dy * sinT - dz * cosT;
  const upDot = dy * cosT + dz * sinT;
  const T = Math.tan((camera.fov * DEG_TO_RAD) / 2);
  const safeD = Math.abs(D) < 1e-6 ? (D < 0 ? -1e-6 : 1e-6) : D;
  const u = 0.5 + dx / (2 * safeD * aspect * T);
  const v = camera.v0 - upDot / (2 * safeD * T);
  return { u, v, D };
}

export function unprojectScreenPoint(
  u: number,
  v: number,
  D: number,
  camera: CameraPose,
  aspect: number,
): Vec3Tuple {
  const sinT = Math.sin(camera.pitch);
  const cosT = Math.cos(camera.pitch);
  const T = Math.tan((camera.fov * DEG_TO_RAD) / 2);
  const rightOff = 2 * D * aspect * T * (u - 0.5);
  const upOff = 2 * D * T * (camera.v0 - v);
  return {
    x: camera.position.x + rightOff,
    y: camera.position.y + D * sinT + upOff * cosT,
    z: camera.position.z - D * cosT + upOff * sinT,
  };
}

export function topRayElevationDeg(camera: CameraPose): number {
  const T = Math.tan((camera.fov * DEG_TO_RAD) / 2);
  return camera.pitchDeg + Math.atan(2 * camera.v0 * T) * RAD_TO_DEG;
}

export function applyCameraPoseToThree(
  camera: {
    position: { set: (x: number, y: number, z: number) => unknown };
    rotation: { set: (x: number, y: number, z: number, order?: string) => unknown };
    fov: number;
    near: number;
    far: number;
    aspect: number;
    projectionMatrix: { elements: ArrayLike<number> & { [index: number]: number } };
    projectionMatrixInverse: { copy: (m: unknown) => { invert: () => unknown } };
    updateProjectionMatrix: () => void;
  },
  pose: CameraPose,
  aspect: number,
  offsetX = 0,
  offsetY = 0,
) {
  camera.position.set(pose.position.x + offsetX, pose.position.y + offsetY, pose.position.z);
  camera.rotation.set(pose.pitch, 0, 0, 'YXZ');
  camera.fov = pose.fov;
  camera.near = pose.near;
  camera.far = pose.far;
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  const shift = 1 - 2 * pose.v0;
  camera.projectionMatrix.elements[9] = -shift;
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}

// ---------------------------------------------------------------------------
// Shared Water Surface Height h(x, z, p) — Shallow Beach (+Z) -> Deep Blue Sea (Z <= 2)
// ---------------------------------------------------------------------------
export const WATER_WAVES: readonly WaterWaveSpec[] = [
  {
    wavelength: 5.4,
    amplitude: 0.125,
    angleDeg: 16,
    dirX: Math.cos(16 * DEG_TO_RAD),
    dirZ: Math.sin(16 * DEG_TO_RAD),
    speed: 1.18,
    phase: 0.4,
  },
  {
    wavelength: 2.55,
    amplitude: 0.068,
    angleDeg: -26,
    dirX: Math.cos(-26 * DEG_TO_RAD),
    dirZ: Math.sin(-26 * DEG_TO_RAD),
    speed: 1.65,
    phase: 1.9,
  },
  {
    wavelength: 1.15,
    amplitude: 0.026,
    angleDeg: 48,
    dirX: Math.cos(48 * DEG_TO_RAD),
    dirZ: Math.sin(48 * DEG_TO_RAD),
    speed: 2.25,
    phase: 3.1,
  },
  {
    wavelength: 0.48,
    amplitude: 0.008,
    angleDeg: -62,
    dirX: Math.cos(-62 * DEG_TO_RAD),
    dirZ: Math.sin(-62 * DEG_TO_RAD),
    speed: 2.95,
    phase: 4.7,
  },
] as const;

// Non-hero yuzus fall FIRST over deep water (hitP: 0.34 -> 0.47), BEFORE hero hits at 0.50!
export const RIPPLE_EVENTS: readonly RippleEvent[] = [
  { id: 0, plantId: 4, centerX: -1.45, centerZ: 1.85, hitP: 0.34, amplitude: 0.02, radialSpeed: 8.5, wavelength: 0.16, sigma: 0.13, decay: 12 },
  { id: 1, plantId: 5, centerX: 1.32, centerZ: 1.45, hitP: 0.36, amplitude: 0.021, radialSpeed: 9.2, wavelength: 0.15, sigma: 0.12, decay: 13 },
  { id: 2, plantId: 6, centerX: -0.95, centerZ: -0.65, hitP: 0.38, amplitude: 0.015, radialSpeed: 7.8, wavelength: 0.13, sigma: 0.1, decay: 14 },
  { id: 3, plantId: 7, centerX: 0.98, centerZ: -0.82, hitP: 0.4, amplitude: 0.017, radialSpeed: 8.4, wavelength: 0.14, sigma: 0.11, decay: 13.5 },
  { id: 4, plantId: 8, centerX: -0.56, centerZ: -1.65, hitP: 0.42, amplitude: 0.022, radialSpeed: 9.6, wavelength: 0.17, sigma: 0.14, decay: 11.5 },
  { id: 5, plantId: 9, centerX: 0.64, centerZ: -2.1, hitP: 0.44, amplitude: 0.02, radialSpeed: 9.0, wavelength: 0.16, sigma: 0.13, decay: 12 },
  { id: 6, plantId: 10, centerX: -1.05, centerZ: 0.55, hitP: 0.46, amplitude: 0.013, radialSpeed: 7.2, wavelength: 0.12, sigma: 0.095, decay: 15 },
  { id: 7, plantId: 11, centerX: 0.88, centerZ: 0.48, hitP: 0.478, amplitude: 0.014, radialSpeed: 7.5, wavelength: 0.125, sigma: 0.095, decay: 15 },
] as const;

// Shift shoreline slightly closer to the opening beach (+Z) so the plunge point (0,0,0)
// is solidly inside the pure-blue deep-water zone (no sandy floor under the plunge!).
export function shorelineZ(x: number): number {
  return 5.4 - 0.52 * x + 0.14 * Math.sin(1.3 * x);
}

export function waveClock(p: number): number {
  return p * 12.0;
}

export function impactMaskAt(x: number, z: number, p: number): number {
  const r = Math.hypot(x, z);
  return windowWeight(0.45, 0.495, 0.59, 0.64, p) * (1 - smooth(0.32, 0.88, r));
}

export function depressionDepthAt(p: number): number {
  return 0.135 * windowWeight(0.5, 0.524, 0.54, 0.565, p);
}

export function depressionHeightAt(x: number, z: number, p: number): number {
  const D = depressionDepthAt(p);
  if (D <= 1e-6) return 0;
  const r = Math.hypot(x, z);
  const pit = -D * Math.exp(-(r * r) / (2 * 0.13 * 0.13));
  const rim = 0.34 * D * Math.exp(-((r - 0.22) * (r - 0.22)) / (2 * 0.048 * 0.048));
  return pit + rim;
}

export function rippleHeightAt(x: number, z: number, p: number): number {
  let sum = 0;
  for (const ev of RIPPLE_EVENTS) {
    const t = p - ev.hitP;
    if (t <= 0) continue;
    const envelope = smooth(0, 0.006, t) * Math.exp(-ev.decay * t);
    if (envelope < 0.002) continue;
    const r = Math.hypot(x - ev.centerX, z - ev.centerZ);
    const q = r - ev.radialSpeed * t;
    const gauss = Math.exp(-(q * q) / (2 * ev.sigma * ev.sigma));
    if (gauss < 0.002) continue;
    sum += ev.amplitude * envelope * gauss * Math.sin((2 * Math.PI * q) / ev.wavelength);
  }
  return sum;
}

export function waterHeight(x: number, z: number, p: number, waveCount = 4): number {
  const tau = waveClock(p);
  let hBase = 0;
  const count = Math.min(waveCount, WATER_WAVES.length);
  for (let i = 0; i < count; i++) {
    const w = WATER_WAVES[i]!;
    const k = (2 * Math.PI) / w.wavelength;
    const phi = k * (w.dirX * x + w.dirZ * z) - w.speed * tau + w.phase;
    hBase += w.amplitude * Math.sin(phi);
  }
  const hRip = rippleHeightAt(x, z, p);
  const mask = impactMaskAt(x, z, p);
  return (hBase + hRip) * (1 - mask) + depressionHeightAt(x, z, p);
}

// ---------------------------------------------------------------------------
// Hero Protagonist Two-Leaf Golden Yuzu (ALWAYS continuously visible! Zero vanishing bug!)
// Non-hero yuzus drop first -> Hero follows & guides camera smoothly into vertical deep dive,
// staying safely ahead of the camera lens (D >= 0.65) as both sink smoothly into the deep sea.
// ---------------------------------------------------------------------------
const HERO_U_KNOTS: ScalarKnot[] = [
  { p: 0.0, v: 0.167, m: 0 },
  { p: 0.12, v: 0.22 },
  { p: 0.24, v: 0.38 },
  { p: 0.34, v: 0.48 },
  { p: 0.42, v: 0.5, m: 0 },
  { p: 0.5, v: 0.5, m: 0 },
];
const HERO_U_TANGENTS = buildPchipTangents(HERO_U_KNOTS);

const HERO_U_PORTRAIT_KNOTS: ScalarKnot[] = [
  { p: 0.0, v: 0.235, m: 0 },
  { p: 0.12, v: 0.28 },
  { p: 0.24, v: 0.42 },
  { p: 0.34, v: 0.49 },
  { p: 0.42, v: 0.5, m: 0 },
  { p: 0.5, v: 0.5, m: 0 },
];
const HERO_U_PORTRAIT_TANGENTS = buildPchipTangents(HERO_U_PORTRAIT_KNOTS);

const HERO_V_KNOTS: ScalarKnot[] = [
  { p: 0.0, v: 0.61, m: 0 },
  { p: 0.15, v: 0.595 },
  { p: 0.28, v: 0.575 },
  { p: 0.4, v: 0.545 },
  { p: 0.5, v: 0.5, m: 0 },
];
const HERO_V_TANGENTS = buildPchipTangents(HERO_V_KNOTS);

const HERO_V_PORTRAIT_KNOTS: ScalarKnot[] = [
  { p: 0.0, v: 0.665, m: 0 },
  { p: 0.15, v: 0.62 },
  { p: 0.28, v: 0.585 },
  { p: 0.4, v: 0.55 },
  { p: 0.5, v: 0.5, m: 0 },
];
const HERO_V_PORTRAIT_TANGENTS = buildPchipTangents(HERO_V_PORTRAIT_KNOTS);

const HERO_D_DESKTOP_KNOTS: ScalarKnot[] = [
  { p: 0.0, v: 2.35, m: 0 },
  { p: 0.15, v: 2.0 },
  { p: 0.3, v: 1.72 },
  { p: 0.42, v: 1.4 },
  { p: 0.5, v: 1.02 },
];
const HERO_D_DESKTOP_TANGENTS = buildPchipTangents(HERO_D_DESKTOP_KNOTS);

const HERO_D_PORTRAIT_KNOTS: ScalarKnot[] = [
  { p: 0.0, v: 2.95, m: 0 },
  { p: 0.15, v: 2.52 },
  { p: 0.3, v: 2.12 },
  { p: 0.42, v: 1.75 },
  { p: 0.5, v: 1.42 },
];
const HERO_D_PORTRAIT_TANGENTS = buildPchipTangents(HERO_D_PORTRAIT_KNOTS);

export function sampleHeroPose(p: number, camera: CameraPose, aspect: number): HeroPose {
  const cp = clamp(p, 0, 1);
  const wLand = landscapeBlend(aspect);

  let pos: Vec3Tuple;
  if (cp <= 0.5) {
    const u =
      evalPchip(HERO_U_PORTRAIT_KNOTS, HERO_U_PORTRAIT_TANGENTS, cp) * (1 - wLand) +
      evalPchip(HERO_U_KNOTS, HERO_U_TANGENTS, cp) * wLand;
    const v =
      evalPchip(HERO_V_PORTRAIT_KNOTS, HERO_V_PORTRAIT_TANGENTS, cp) * (1 - wLand) +
      evalPchip(HERO_V_KNOTS, HERO_V_TANGENTS, cp) * wLand;
    const D =
      evalPchip(HERO_D_PORTRAIT_KNOTS, HERO_D_PORTRAIT_TANGENTS, cp) * (1 - wLand) +
      evalPchip(HERO_D_DESKTOP_KNOTS, HERO_D_DESKTOP_TANGENTS, cp) * wLand;
    const projected = unprojectScreenPoint(u, v, D, camera, aspect);
    const lock = smooth(0.44, 0.5, cp);
    pos = {
      x: projected.x * (1 - lock),
      y: projected.y * (1 - lock) + HERO_RADIUS * lock,
      z: projected.z * (1 - lock),
    };
  } else {
    // Continuously visible ahead of the vertically diving camera (NEVER crosses near plane!).
    // Leads the viewer smoothly downward into the deep ocean and drifts softly aside as bubbles rise.
    const t = clamp((cp - 0.5) / 0.3, 0, 1);
    const leadDepth = 1.0 + 0.35 * smooth(0.5, 0.62, cp) + 1.15 * smooth(0.62, 0.8, cp);
    const lateral = smooth(0.58, 0.78, cp);
    pos = {
      x: -0.34 * lateral,
      y: Math.min(HERO_RADIUS - 0.42 * smooth(0.5, 0.54, cp), camera.position.y - leadDepth),
      z: -0.22 * lateral - 0.1 * t,
    };
  }

  const surfaceY = waterHeight(pos.x, pos.z, cp, 4);
  const submersion = clamp((surfaceY - (pos.y - HERO_RADIUS)) / (2 * HERO_RADIUS), 0, 1);
  // Hero remains continuously visible through impact, breach, and early deep-sea descent,
  // then dissolves gently into the deep ocean mist as project bubbles take center stage.
  const opacity = 1 - smooth(0.7, 0.82, cp);

  return {
    position: pos,
    radius: HERO_RADIUS,
    roll: 0.12 * Math.sin(cp * 5.6),
    leafSway: Math.sin(cp * 12.0) * (1 - smooth(0.5, 0.6, cp)),
    submersion,
    opacity,
  };
}

export function freeFallDrop(kind: DivePlantKind, elapsedP: number): number {
  const t = Math.max(0, elapsedP);
  return 0.5 * GRAVITY_ACCEL * GRAVITY_WEIGHTS[kind] * t * t;
}

// ---------------------------------------------------------------------------
// Unified Deep-Ocean Blue Color Band (NO jarring blue -> green jump!)
// ---------------------------------------------------------------------------
interface ColorStop {
  readonly p: number;
  readonly hex: string;
  readonly rgb: readonly [number, number, number];
}

function hexToRgb01(hex: string): readonly [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function rgb01ToHex(rgb: readonly [number, number, number]): string {
  const ch = (v: number) =>
    Math.round(clamp(v, 0, 1) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${ch(rgb[0])}${ch(rgb[1])}${ch(rgb[2])}`;
}

function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function linearToSrgb(c: number): number {
  return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

const BRAND_STOPS: readonly ColorStop[] = [
  { p: 0.56, hex: '#1488bf', rgb: hexToRgb01('#1488bf') },
  { p: 0.68, hex: '#117cb5', rgb: hexToRgb01('#117cb5') },
  { p: 0.8, hex: '#0e73ad', rgb: hexToRgb01('#0e73ad') },
  { p: 0.9, hex: DEEP_OCEAN_GALLERY_HEX, rgb: hexToRgb01(DEEP_OCEAN_GALLERY_HEX) },
  { p: 1.0, hex: DEEP_OCEAN_GALLERY_HEX, rgb: hexToRgb01(DEEP_OCEAN_GALLERY_HEX) },
];

export function sampleBrandColor(p: number): {
  hex: string;
  rgb: readonly [number, number, number];
} {
  const cp = clamp(p, BRAND_STOPS[0]!.p, 1.0);
  for (let i = 0; i < BRAND_STOPS.length - 1; i++) {
    const a = BRAND_STOPS[i]!;
    const b = BRAND_STOPS[i + 1]!;
    if (cp <= b.p) {
      const t = smooth(a.p, b.p, cp);
      const r = linearToSrgb(srgbToLinear(a.rgb[0]) * (1 - t) + srgbToLinear(b.rgb[0]) * t);
      const g = linearToSrgb(srgbToLinear(a.rgb[1]) * (1 - t) + srgbToLinear(b.rgb[1]) * t);
      const bl = linearToSrgb(srgbToLinear(a.rgb[2]) * (1 - t) + srgbToLinear(b.rgb[2]) * t);
      const rgb: readonly [number, number, number] = [r, g, bl];
      return { hex: rgb01ToHex(rgb), rgb };
    }
  }
  const last = BRAND_STOPS[BRAND_STOPS.length - 1]!;
  return { hex: last.hex, rgb: last.rgb };
}

// ---------------------------------------------------------------------------
// 5-Stage Underwater Choreography Windows:
// 1. Small bubbles rise continuously:        0.56 -> 0.94
// 2. Larger refractive bubbles rise:         0.68 -> 0.925
// 3. Project liquid bubbles rise in order:   0.78 -> 0.950 (sticky gallery window)
// 4. Gallery typography & controls fade in:  0.88 -> 0.955
// 5. Floating botanicals & small droplets:   0.91 -> 0.992 (last to surface!)
// ---------------------------------------------------------------------------
export interface BubbleEmergenceWindow {
  readonly start: number;
  readonly end: number;
}

export interface BubbleEmergenceSample {
  readonly t: number;
  readonly scale: number;
  readonly offsetY: number;
  readonly opacity: number;
  readonly sheen: number;
}

export function bubbleEmergenceWindow(index: number, totalCount: number): BubbleEmergenceWindow {
  const step = 0.068 / Math.max(3, totalCount - 1);
  const start = Number((PROJECT_BUBBLE_START_P + index * step).toFixed(6));
  const end = Number((start + 0.088).toFixed(6));
  return { start, end };
}

export function sampleBubbleEmergence(
  index: number,
  totalCount: number,
  p: number,
): BubbleEmergenceSample {
  if (p >= VISUAL_COMPLETE_P) {
    return { t: 1, scale: 1, offsetY: 0, opacity: 1, sheen: 0 };
  }
  const { start, end } = bubbleEmergenceWindow(index, totalCount);
  const t = clamp((p - start) / (end - start));
  // Ease into the rise, peak early and coast to rest with zero endpoint velocities.
  const e = t * t * (6 - 8 * t + 3 * t * t);
  return {
    t,
    scale: 0.36 + 0.64 * e,
    offsetY: (1 - e) * Math.min(285, 235 + 14 * index),
    opacity: smooth(0, 0.84, t),
    sheen: 1 - t,
  };
}

export function galleryChromeReveal(p: number): number {
  return smooth(0.88, 0.955, p);
}

export function galleryDecorReveal(p: number): number {
  return smooth(0.91, 0.985, p);
}

// ---------------------------------------------------------------------------
// Master Timeline Sampler (100% deterministic pure function of p and aspect)
// ---------------------------------------------------------------------------
export function sampleTimeline(p: number, aspect = 16 / 10): DiveTimelineSample {
  const cp = clamp(p, 0, 1);
  const camera = sampleCameraPose(cp, aspect);
  const hero = sampleHeroPose(cp, camera, aspect);

  const camWaterY = waterHeight(camera.position.x, camera.position.z, cp, 4);
  const deltaCamera = camera.position.y - camWaterY;
  const underwaterWeight = 1 - smooth(-0.12, 0.12, deltaCamera);

  const water: WaterState = {
    impactMask: impactMaskAt(0, 0, cp),
    depressionDepth: depressionDepthAt(cp),
    reflectionWeight: windowWeight(0.42, 0.46, 0.5, 0.525, cp),
    hintWeight: windowWeight(0.44, 0.478, 0.5, 0.515, cp),
    deltaCamera,
    underwaterWeight,
    waveClock: waveClock(cp),
  };

  const splashRaw = clamp((cp - 0.5) / 0.125, 0, 1);
  const splashClock =
    splashRaw < 0.44 ? splashRaw * 0.64 : 0.2816 + ((splashRaw - 0.44) / 0.56) * 0.7184;
  const crownHeightMask = windowWeight(0.504, 0.538, 0.552, 0.61, cp);
  const splash: SplashState = {
    clock: splashClock,
    crownHeightMask,
    crownRadius: 0.14 + 0.13 * smooth(0.504, 0.552, cp) + 0.3 * smooth(0.552, 0.615, cp),
    crownOpen: smooth(0.508, 0.565, cp),
    dropletWeight: windowWeight(0.508, 0.534, 0.585, 0.632, cp),
    refractionStrength: windowWeight(0.525, 0.565, 0.6, 0.655, cp),
  };

  const brand = sampleBrandColor(cp);
  const underwater: UnderwaterState = {
    activeWeight: smooth(0.54, 0.6, cp),
    godRayWeight: windowWeight(0.58, 0.66, 0.86, 0.95, cp),
    snellWindowWeight: 0, // Never pitch up underwater; downward deep-sea view only!
    bubbleFieldWeight: windowWeight(0.56, 0.62, 0.93, 0.992, cp),
    brandColorHex: brand.hex,
    brandColorRgb: brand.rgb,
    canvasOpacity: 1 - smooth(0.93, 0.992, cp),
  };

  return {
    p: cp,
    ambientWeight: 1 - smooth(0.24, 0.42, cp),
    titleOpacity: 1 - smooth(0.03, 0.145, cp),
    scrollHintOpacity: 1 - smooth(0.015, 0.08, cp),
    camera,
    hero,
    water,
    splash,
    underwater,
    lightDirection: SUN_DIRECTION,
    galleryReveal: smooth(GALLERY_START_P, VISUAL_COMPLETE_P, cp),
    galleryVisualComplete: cp >= VISUAL_COMPLETE_P,
    gallerySettled: cp >= SETTLED_P,
  };
}
