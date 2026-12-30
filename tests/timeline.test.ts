import { describe, expect, it } from 'vitest';
import {
  DEEP_OCEAN_GALLERY_HEX,
  HERO_RADIUS,
  KEYFRAME_PROGRESS_POINTS,
  SETTLED_P,
  bubbleEmergenceWindow,
  freeFallDrop,
  galleryChromeReveal,
  galleryDecorReveal,
  passageProgress,
  projectPoint,
  sampleBubbleEmergence,
  sampleCameraPose,
  sampleTimeline,
  scrollOffsetForProgress,
  underwaterVerticalSpeed,
  waterHeight,
} from '@/components/corridor/timeline';

describe('V11.3 SUMMER DIVE smooth-arc deep-ocean timeline contracts', () => {
  it('produces finite values across all 16 keyframe progress points on desktop and mobile', () => {
    for (const aspect of [1440 / 900, 390 / 844]) {
      for (const p of KEYFRAME_PROGRESS_POINTS) {
        const s = sampleTimeline(p, aspect);
        expect(Number.isFinite(s.camera.position.x)).toBe(true);
        expect(Number.isFinite(s.camera.position.y)).toBe(true);
        expect(Number.isFinite(s.camera.position.z)).toBe(true);
        expect(Number.isFinite(s.camera.pitchDeg)).toBe(true);
        expect(Number.isFinite(s.camera.fov)).toBe(true);
        expect(Number.isFinite(s.hero.position.y)).toBe(true);
        expect(Number.isFinite(s.water.deltaCamera)).toBe(true);
        expect(Number.isFinite(s.splash.refractionStrength)).toBe(true);
      }
    }
  });

  it('is 100% forward/reverse deterministic across 1001 uniform samples', () => {
    const forward = Array.from({ length: 1001 }, (_, i) => sampleTimeline(i / 1000, 1440 / 900));
    const reverse = Array.from({ length: 1001 }, (_, i) =>
      sampleTimeline((1000 - i) / 1000, 1440 / 900),
    ).reverse();
    for (let i = 0; i <= 1000; i++) {
      expect(reverse[i]).toEqual(forward[i]);
    }
  });

  it('maintains C1 slope continuity at p = 0.78 and monotonic invertibility in passageProgress', () => {
    for (const [H, mult] of [
      [900, 8.2],
      [844, 5.8],
    ] as const) {
      const L = H * mult;
      const B = L - 2 * H;
      expect(passageProgress(0, L, H)).toBe(0);
      expect(passageProgress(B, L, H)).toBeCloseTo(0.78, 6);
      expect(passageProgress(L, L, H)).toBe(1);
      expect(passageProgress(L - 0.25, L, H)).toBeLessThan(1);
      for (let i = 1; i <= 1000; i++) {
        expect(passageProgress((i * L) / 1000, L, H)).toBeGreaterThan(
          passageProgress(((i - 1) * L) / 1000, L, H),
        );
      }

      const eps = 1e-3;
      const leftSlope = (passageProgress(B, L, H) - passageProgress(B - eps, L, H)) / eps;
      const rightSlope = (passageProgress(B + eps, L, H) - passageProgress(B, L, H)) / eps;
      expect(leftSlope).toBeCloseTo(0.11 / H, 9);
      expect(rightSlope).toBeCloseTo(0.11 / H, 9);

      for (const p of [0.08, 0.3, 0.54, 0.75, 0.78, 0.85, 0.92, 0.99999]) {
        const s = scrollOffsetForProgress(p, L, H);
        expect(passageProgress(s, L, H)).toBeCloseTo(p, 9);
      }
    }
  });

  it('curves smoothly from level cruise into vertical downward plunge and NEVER pitches back up underwater', () => {
    const at0 = sampleCameraPose(0.0, 1440 / 900);
    const at24 = sampleCameraPose(0.24, 1440 / 900);
    const at40 = sampleCameraPose(0.4, 1440 / 900);
    const at54 = sampleCameraPose(0.54, 1440 / 900);
    expect(at0.pitchDeg).toBeCloseTo(0, 2);
    expect(at24.pitchDeg).toBeGreaterThan(-8); // still cruising forward into deep water
    expect(at40.pitchDeg).toBeLessThan(-25); // smoothly arcing downward
    expect(at40.pitchDeg).toBeGreaterThan(-50); // NOT an abrupt vertical snap!
    expect(at54.pitchDeg).toBeLessThan(-80); // vertical downward plunge

    // Underwater 0.58 -> 1.00: camera stays looking downward (never pitches up > -75 deg)
    for (let i = 58; i <= 100; i++) {
      const cam = sampleCameraPose(i / 100, 1440 / 900);
      expect(cam.pitchDeg).toBeLessThanOrEqual(-75);
    }
  });

  it('keeps hero continuously visible through impact & breach (zero disappearance dip) and tangent at p = 0.50', () => {
    const at50 = sampleTimeline(0.5, 1440 / 900);
    expect(waterHeight(0, 0, 0.5)).toBe(0);
    expect(at50.hero.position.x).toBeCloseTo(0, 6);
    expect(at50.hero.position.z).toBeCloseTo(0, 6);
    expect(at50.hero.position.y - HERO_RADIUS - waterHeight(0, 0, 0.5)).toBeCloseTo(0, 6);

    // Hero stays safely ahead of camera (never vanishes or clips near plane) across 0.45 -> 0.68
    for (let i = 45; i <= 68; i++) {
      const s = sampleTimeline(i / 100, 1440 / 900);
      expect(s.hero.opacity).toBeGreaterThan(0.95);
      const proj = projectPoint(s.hero.position, s.camera, 1440 / 900);
      expect(proj.D).toBeGreaterThan(0.5);
    }
  });

  it('keeps the 54% crown splash envelope cleanly inside viewport on both desktop and mobile', () => {
    const crownRadius = 0.27;
    const crownTop = 0.18;
    for (const aspect of [1440 / 900, 390 / 844]) {
      const cam = sampleCameraPose(0.54, aspect);
      const pts = [
        { x: -crownRadius, y: 0, z: 0 },
        { x: crownRadius, y: 0, z: 0 },
        { x: 0, y: crownTop, z: -crownRadius },
        { x: 0, y: crownTop, z: crownRadius },
      ];
      for (const pt of pts) {
        const proj = projectPoint(pt, cam, aspect);
        expect(proj.D).toBeGreaterThan(cam.near + 0.05);
        expect(proj.u).toBeGreaterThan(0.08);
        expect(proj.u).toBeLessThan(0.92);
        expect(proj.v).toBeGreaterThan(0.08);
        expect(proj.v).toBeLessThan(0.92);
      }
    }
  });

  it('passes camera cleanly through origin (0,0,0) with deltaCamera = 0 at p = 0.58', () => {
    for (const aspect of [1440 / 900, 390 / 844]) {
      const s = sampleTimeline(0.58, aspect);
      expect(s.camera.position.x).toBeCloseTo(0, 6);
      expect(s.camera.position.y).toBeCloseTo(0, 6);
      expect(s.camera.position.z).toBeCloseTo(0, 6);
      expect(s.water.deltaCamera).toBeCloseTo(0, 6);
      expect(s.splash.refractionStrength).toBeGreaterThan(0.5);
    }
  });

  it('guarantees strictly monotonic underwater vertical deceleration from 0.62 to 1.00', () => {
    let prevSpeed = Infinity;
    for (let i = 0; i <= 38; i++) {
      const p = 0.62 + i * 0.01;
      const speed = underwaterVerticalSpeed(p);
      expect(speed).toBeGreaterThanOrEqual(0);
      expect(speed).toBeLessThanOrEqual(prevSpeed + 1e-9);
      prevSpeed = speed;
    }
    expect(underwaterVerticalSpeed(1.0)).toBe(0);
  });

  it('orders free-fall displacement strictly whole > slice > leaf > petal', () => {
    const dt = 0.12;
    expect(freeFallDrop('whole', dt)).toBeGreaterThan(freeFallDrop('slice', dt));
    expect(freeFallDrop('slice', dt)).toBeGreaterThan(freeFallDrop('leaf', dt));
    expect(freeFallDrop('leaf', dt)).toBeGreaterThan(freeFallDrop('petal', dt));
  });

  it('choreographs 5-stage deep-ocean reveal: small -> large glass -> project bubbles -> gallery text -> floating decor', () => {
    // Strictly ZERO project bubbles at p <= 0.785 so compact V13-style small & glass waves play cleanly first!
    expect(sampleBubbleEmergence(0, 6, 0.74).opacity).toBe(0);
    expect(sampleBubbleEmergence(0, 6, 0.78).opacity).toBe(0);
    expect(sampleBubbleEmergence(0, 4, 0.80).opacity).toBeGreaterThan(0);
    expect(sampleBubbleEmergence(1, 4, 0.80).opacity).toBe(0);
    expect(galleryChromeReveal(0.88)).toBe(0);
    expect(galleryChromeReveal(0.9)).toBeGreaterThan(0);
    expect(galleryDecorReveal(0.91)).toBe(0);
    expect(galleryChromeReveal(0.955)).toBe(1);
    expect(galleryDecorReveal(0.955)).toBeGreaterThan(0);
    expect(galleryDecorReveal(0.985)).toBe(1);

    for (const total of [1, 4, 5, 7, 20]) {
      for (let i = 0; i < total; i++) {
        const w = bubbleEmergenceWindow(i, total);
        expect(w.start).toBeCloseTo(0.785 + (i * 0.068) / Math.max(3, total - 1), 6);
        expect(w.end - w.start).toBeCloseTo(0.088, 6);
        expect(w.end).toBeLessThanOrEqual(0.95);
        expect(sampleBubbleEmergence(i, total, w.start).offsetY).toBeGreaterThanOrEqual(230);
        const done = sampleBubbleEmergence(i, total, w.end);
        expect(done).toEqual({ t: 1, scale: 1, offsetY: 0, opacity: 1, sheen: 0 });
      }
    }

    const at995 = sampleTimeline(0.995, 1440 / 900);
    expect(at995.galleryVisualComplete).toBe(true);
    expect(at995.gallerySettled).toBe(false);

    const at100 = sampleTimeline(SETTLED_P, 1440 / 900);
    expect(at100.galleryVisualComplete).toBe(true);
    expect(at100.gallerySettled).toBe(true);
    expect(at100.underwater.brandColorHex).toBe(DEEP_OCEAN_GALLERY_HEX);
  });
});
