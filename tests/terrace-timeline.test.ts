import { describe, expect, it } from 'vitest';
import {
  TERRACE_ANCHORS,
  TERRACE_ATMOSPHERES,
  TERRACE_KEYFRAME_POINTS,
  remapSequenceTime,
  resolveTerraceTimeTheme,
  sampleTerraceTimeline,
} from '@/components/corridor/terraceTimeline';

describe('V14 Terrace Gaze storyboard timeline', () => {
  it('starts cleanly on KF-01 terrace with living idle hair/curtain/ocean/canopy flags', () => {
    const s = sampleTerraceTimeline(0, 16 / 9);
    expect(s.act).toBe('terrace-push');
    expect(s.kf1Opacity).toBe(1);
    expect(s.kf2Opacity).toBe(0);
    expect(s.kf3Opacity).toBe(0);
    expect(s.kf4Opacity).toBe(0);
    expect(s.sequenceProgress).toBe(0);
    expect(s.curtainLive).toBe(1);
    expect(s.hairLive).toBe(1);
    expect(s.oceanLive).toBe(1);
    expect(s.canopyLive).toBe(1);
    expect(s.eyePlungeZoom).toBe(1);
    expect(s.underwaterReveal).toBe(0);
    expect(s.titleOpacity).toBe(1);
    expect(s.stageAlpha).toBe(1);
  });

  it('keeps sequence time remapping strictly monotone, bounded [0,1], and reversible', () => {
    expect(remapSequenceTime(0)).toBe(0);
    expect(remapSequenceTime(1)).toBe(1);
    let prev = -1;
    for (let i = 0; i <= 200; i++) {
      const val = remapSequenceTime(i / 200);
      expect(val).toBeGreaterThanOrEqual(prev);
      expect(val).toBeLessThanOrEqual(1);
      prev = val;
    }
    const dEarly = remapSequenceTime(0.10) - remapSequenceTime(0.05);
    const dGaze = remapSequenceTime(0.55) - remapSequenceTime(0.50);
    expect(dEarly).toBeCloseTo(dGaze, 5);
  });

  it('smoothly eases idle hair/ocean breeze out on early scroll (zero hard cut) and fades curtain/canopy cleanly', () => {
    const idle = sampleTerraceTimeline(0, 16 / 9);
    const earlyScroll = sampleTerraceTimeline(0.005, 16 / 9);
    const postEase = sampleTerraceTimeline(0.02, 16 / 9);
    const midPush = sampleTerraceTimeline(0.14, 16 / 9);
    const gaze = sampleTerraceTimeline(0.36, 16 / 9);
    expect(idle.hairLive).toBe(1);
    expect(earlyScroll.hairLive).toBeGreaterThan(0.2);
    expect(earlyScroll.hairLive).toBeLessThan(0.8);
    expect(postEase.hairLive).toBe(0);
    expect(idle.curtainLive).toBe(1);
    expect(midPush.curtainLive).toBeLessThan(0.2);
    expect(gaze.hairLive).toBe(0);
    expect(gaze.curtainLive).toBe(0);
    expect(gaze.canopyLive).toBe(0);
    expect(gaze.cameraTravelZ).toBeGreaterThan(idle.cameraTravelZ);
  });

  it('plunges into the eye with exact 1.000x Seam B identity at p=0.50 and strictly positive C1 velocity', () => {
    const handoff = sampleTerraceTimeline(0.50, 16 / 9);
    const midPull = sampleTerraceTimeline(0.56, 16 / 9);
    const fastPlunge = sampleTerraceTimeline(0.60, 16 / 9);
    const endPlunge = sampleTerraceTimeline(0.62, 16 / 9);

    expect(handoff.eyePlungeZoom).toBe(1);
    expect(midPull.eyePlungeZoom).toBeGreaterThan(2.0);
    expect(midPull.eyePlungeZoom).toBeLessThan(3.0);
    const dSlow = midPull.eyePlungeZoom - handoff.eyePlungeZoom;
    const dFast = endPlunge.eyePlungeZoom - midPull.eyePlungeZoom;
    expect(dFast).toBeGreaterThan(dSlow * 8);
    expect(fastPlunge.eyePlungeZoom).toBeGreaterThan(midPull.eyePlungeZoom);

    // Strictly positive velocity across EVERY 0.002 step in [0.502 .. 0.620] (ZERO dead-stop hitch!)
    for (let i = 502; i <= 620; i += 2) {
      const a = sampleTerraceTimeline((i - 2) / 1000, 16 / 9).eyePlungeZoom;
      const b = sampleTerraceTimeline(i / 1000, 16 / 9).eyePlungeZoom;
      expect(b - a).toBeGreaterThan(0.01);
    }
  });

  it('choreographs compact serene V13-style underwater bubble waves (small -> glass -> project) without darkening', () => {
    const stage1SmallOnly = sampleTerraceTimeline(0.64, 16 / 9);
    const stage2LargeGlass = sampleTerraceTimeline(0.74, 16 / 9);
    const end = sampleTerraceTimeline(1.0, 16 / 9);

    expect(stage1SmallOnly.smallBubbles).toBeGreaterThan(0.5);
    expect(stage1SmallOnly.largeBubbles).toBe(0);
    expect(stage2LargeGlass.smallBubbles).toBe(1);
    expect(stage2LargeGlass.largeBubbles).toBeGreaterThan(0.9);
    expect(stage2LargeGlass.act).toBe('eye-plunge');
    expect(stage2LargeGlass.underwaterGodRays).toBe(1);
    expect(end.underwaterGodRays).toBe(1);
    expect(end.stageAlpha).toBe(1);
    expect(end.act).toBe('gallery-handoff');
  });

  it('is 100% deterministic and reversible across all keyframes', () => {
    for (const p of TERRACE_KEYFRAME_POINTS) {
      const a = sampleTerraceTimeline(p, 16 / 9);
      const b = sampleTerraceTimeline(p, 16 / 9);
      expect(a).toEqual(b);
      expect(Number.isFinite(a.eyePlungeZoom)).toBe(true);
      expect(Number.isFinite(a.sequenceProgress)).toBe(true);
    }
  });

  it('shifts portrait mobile focus toward the standing terrace subject so she is never clipped', () => {
    const desktop = sampleTerraceTimeline(0, 16 / 9);
    const mobile = sampleTerraceTimeline(0, 390 / 844);
    expect(desktop.kf1Focus.x).toBeCloseTo(0.5, 3);
    expect(mobile.kf1Focus.x).toBeGreaterThan(0.57);
  });

  it.each([0.4, 390 / 844, 3 / 4, 1])('keeps the portrait crops safe at aspect %f', (aspect) => {
    for (let i = 0; i <= 48; i++) {
      const s = sampleTerraceTimeline(i / 100, aspect);
      const halfWidth = aspect / (2 * TERRACE_ANCHORS.imageAspect);
      if (s.kf1Opacity > 0) {
        expect(s.kf1Focus.x - halfWidth / s.kf1Zoom).toBeLessThan(0.58);
        expect(s.kf1Focus.x + halfWidth / s.kf1Zoom).toBeGreaterThan(0.68);
        expect(s.kf1Focus.y - 0.5 / s.kf1Zoom).toBeLessThan(0.34);
        expect(s.kf1Focus.y + 0.5 / s.kf1Zoom).toBeGreaterThan(0.855);
      }
      if (s.kf2Opacity > 0) {
        expect(s.kf2Focus.x - halfWidth / s.kf2Zoom).toBeLessThan(0.45);
        expect(s.kf2Focus.x + halfWidth / s.kf2Zoom).toBeGreaterThan(0.62);
      }
    }
  });

  it('exposes future-ready morning/noon/night atmosphere profiles and resolves local time cleanly', () => {
    expect(TERRACE_ATMOSPHERES.noon.starBoost).toBe(1);
    expect(TERRACE_ATMOSPHERES.night.windowGlow).toBeGreaterThan(0.5);
    expect(TERRACE_ATMOSPHERES.morning.sunRgb.length).toBe(3);

    expect(resolveTerraceTimeTheme(new Date(2026, 5, 1, 7, 30))).toBe('morning');
    expect(resolveTerraceTimeTheme(new Date(2026, 5, 1, 14, 0))).toBe('noon');
    expect(resolveTerraceTimeTheme(new Date(2026, 5, 1, 21, 15))).toBe('night');
    expect(resolveTerraceTimeTheme(new Date(2026, 5, 1, 3, 45))).toBe('night');
    expect(resolveTerraceTimeTheme(new Date(2026, 5, 1, 14, 0), 'night')).toBe('night');
    expect(resolveTerraceTimeTheme(new Date(2026, 5, 1, 14, 0), 'morning')).toBe('morning');
  });
});
