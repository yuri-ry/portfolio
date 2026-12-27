import { describe, expect, it } from 'vitest';
import {
  TERRACE_ANCHORS,
  TERRACE_KEYFRAME_POINTS,
  sampleTerraceTimeline,
} from '@/components/corridor/terraceTimeline';

describe('V14 Terrace Gaze storyboard timeline', () => {
  it('starts cleanly on KF-01 terrace with visible typography and zero portal bleed', () => {
    const s = sampleTerraceTimeline(0, 16 / 9);
    expect(s.act).toBe('terrace-push');
    expect(s.kf1Opacity).toBe(1);
    expect(s.kf2Opacity).toBe(0);
    expect(s.kf3Opacity).toBe(0);
    expect(s.kf4Opacity).toBe(0);
    expect(s.portalOpen).toBe(0);
    expect(s.titleOpacity).toBe(1);
    expect(s.stageAlpha).toBe(1);
  });

  it('holds cleanly on KF-02 turn-back around mid-scroll before zooming into the viewer-right eye', () => {
    const mid = sampleTerraceTimeline(0.42, 16 / 9);
    expect(mid.act).toBe('turnback-reveal');
    expect(mid.kf2Opacity).toBeGreaterThan(0.95);
    expect(mid.kf1Opacity).toBe(0);

    const eyeLock = sampleTerraceTimeline(0.60, 16 / 9);
    expect(eyeLock.kf2Focus.x).toBeCloseTo(TERRACE_ANCHORS.kf2RightEye.x, 3);
    expect(eyeLock.kf2Focus.y).toBeCloseTo(TERRACE_ANCHORS.kf2RightEye.y, 3);
    expect(eyeLock.kf2Zoom).toBeGreaterThan(2.5);
  });

  it('centers KF-03 right-eye pupil and opens the iris portal monotonically from 0.72 to 0.88', () => {
    const macro = sampleTerraceTimeline(0.68, 16 / 9);
    expect(macro.act).toBe('eye-macro');
    expect(macro.kf3Opacity).toBeGreaterThan(0.95);
    expect(macro.kf3Focus.x).toBeCloseTo(TERRACE_ANCHORS.kf3PupilCenter.x, 4);
    expect(macro.kf3Focus.y).toBeCloseTo(TERRACE_ANCHORS.kf3PupilCenter.y, 4);

    let prevPortal = -1;
    for (let i = 72; i <= 88; i++) {
      const s = sampleTerraceTimeline(i / 100, 16 / 9);
      expect(s.portalOpen).toBeGreaterThanOrEqual(prevPortal);
      prevPortal = s.portalOpen;
    }
    expect(prevPortal).toBe(1);
  });

  it('harmonizes to deep-ocean gallery and releases stage alpha cleanly at p = 1', () => {
    const end = sampleTerraceTimeline(1, 16 / 9);
    expect(end.act).toBe('gallery-handoff');
    expect(end.stageAlpha).toBe(0);
    expect(end.galleryColorMatch).toBe(1);
    expect(end.kf4Opacity).toBe(1);
  });

  it('is 100% deterministic and reversible across all keyframes', () => {
    for (const p of TERRACE_KEYFRAME_POINTS) {
      const a = sampleTerraceTimeline(p, 16 / 9);
      const b = sampleTerraceTimeline(p, 16 / 9);
      expect(a).toEqual(b);
      expect(Number.isFinite(a.kf1Zoom)).toBe(true);
      expect(Number.isFinite(a.kf2Zoom)).toBe(true);
      expect(Number.isFinite(a.kf3Zoom)).toBe(true);
      expect(Number.isFinite(a.kf4Zoom)).toBe(true);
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
        // Left hand, loose hair, top of head and boot soles on the terrace.
        expect(s.kf1Focus.x - halfWidth / s.kf1Zoom).toBeLessThan(0.58);
        expect(s.kf1Focus.x + halfWidth / s.kf1Zoom).toBeGreaterThan(0.68);
        expect(s.kf1Focus.y - 0.5 / s.kf1Zoom).toBeLessThan(0.34);
        expect(s.kf1Focus.y + 0.5 / s.kf1Zoom).toBeGreaterThan(0.855);
      }
      if (s.kf2Opacity > 0) {
        // Include the near shoulder, both eyes and the visible earring until the push.
        expect(s.kf2Focus.x - halfWidth / s.kf2Zoom).toBeLessThan(0.45);
        expect(s.kf2Focus.x + halfWidth / s.kf2Zoom).toBeGreaterThan(0.65);
      }
    }
  });

  it('locks both axes and the projected eye width throughout the entire macro splice', () => {
    for (const aspect of [390 / 844, 16 / 9, 21 / 9]) {
      let overlap = 0;
      let lastZoom = 0;
      for (let i = 480; i <= 720; i++) {
        const s = sampleTerraceTimeline(i / 1000, aspect);
        expect(s.kf3Zoom).toBeGreaterThanOrEqual(lastZoom);
        lastZoom = s.kf3Zoom;
        if (!s.kf2Opacity || !s.kf3Opacity) continue;
        overlap++;
        expect(s.kf2Focus).toEqual(TERRACE_ANCHORS.kf2RightEye);
        expect(s.kf3Focus).toEqual(TERRACE_ANCHORS.kf3PupilCenter);
        expect(s.kf2Zoom * 0.056).toBeCloseTo(s.kf3Zoom * 0.62, 12);
        expect(s.kf2Opacity + s.kf3Opacity).toBeCloseTo(1, 12);
      }
      expect(overlap).toBeGreaterThan(0);
    }
  });

  it('lights the reflection before breakthrough and reaches gallery blue before releasing alpha', () => {
    const reflection = sampleTerraceTimeline(0.71);
    expect(reflection.pupilGlow).toBeGreaterThan(0.95);
    expect(reflection.kf4Opacity).toBe(0);
    expect(reflection.portalOpen).toBe(0);
    const ocean = sampleTerraceTimeline(0.86);
    expect(ocean.galleryColorMatch).toBe(0);
    expect(ocean.underwaterGodRays).toBe(1);
    expect(ocean.risingBubbles).toBe(1);
    const fade = sampleTerraceTimeline(0.96);
    expect(fade.galleryColorMatch).toBe(1);
    expect(fade.stageAlpha).toBeGreaterThan(0);
    expect(sampleTerraceTimeline(0.992).stageAlpha).toBe(0);
  });
});
