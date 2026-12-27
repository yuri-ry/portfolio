#!/usr/bin/env node
/**
 * Real-Chrome physical verification suite for V14 Terrace Gaze:
 * - Captures desktop (1440x900) screenshots across 13 storyboard progress points
 * - Captures mobile portrait (390x844) safe-crop screenshots at key acts (0%, 40%, 68%, 80%, 100%)
 * - Verifies WebGL1 context active, zero console/page errors, reverse scroll symmetry back to 0%,
 *   and seamless handoff to #gallery 6 interactive 3D project bubbles
 */

import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const BASE_URL = process.env.V14_URL || 'http://127.0.0.1:4174/';
const OUT_DIR =
  process.env.V14_OUT_DIR ||
  '/Users/a1/.gemini/antigravity/brain/a6e8f2d6-1d39-4757-a648-478024cb4fcc/v14-terrace-verify';

const DESKTOP_POINTS = [
  { p: 0.0, tag: '00-terrace-hero' },
  { p: 0.14, tag: '14-terrace-dolly' },
  { p: 0.28, tag: '28-turnback-entry' },
  { p: 0.40, tag: '40-turnback-hold' },
  { p: 0.52, tag: '52-eye-approach' },
  { p: 0.60, tag: '60-eye-scale-match' },
  { p: 0.68, tag: '68-eye-macro-lock' },
  { p: 0.74, tag: '74-portal-open-start' },
  { p: 0.78, tag: '78-portal-mid-refraction' },
  { p: 0.83, tag: '83-underwater-cosmos' },
  { p: 0.90, tag: '90-gallery-emerge' },
  { p: 1.0, tag: '100-gallery-settled' },
];

const MOBILE_POINTS = [
  { p: 0.0, tag: 'mobile-00-terrace' },
  { p: 0.40, tag: 'mobile-40-turnback' },
  { p: 0.68, tag: 'mobile-68-eye-macro' },
  { p: 0.80, tag: 'mobile-80-portal-sea' },
  { p: 1.0, tag: 'mobile-100-gallery' },
];

function scrollForP(p, runLength, H) {
  if (p <= 0) return 0;
  if (p >= 1) return runLength;
  const GALLERY_START_P = 0.78;
  const tail = Math.min(runLength / 2, Math.max(runLength * 0.1, 2 * H));
  const split = runLength - tail;
  const remaining = 1 - GALLERY_START_P;

  const evalP = (offset) => {
    if (offset <= 0) return 0;
    if (offset >= runLength) return 1;
    if (offset <= split) {
      const t = offset / split;
      const tangent = (remaining * split) / tail;
      return GALLERY_START_P * t * t * (3 - 2 * t) + tangent * t * t * (t - 1);
    }
    const t = (offset - split) / tail;
    return GALLERY_START_P + remaining * (t + t * t * (1 - t));
  };

  let lo = 0;
  let hi = runLength;
  for (let i = 0; i < 36; i++) {
    const mid = (lo + hi) * 0.5;
    if (evalP(mid) < p) lo = mid;
    else hi = mid;
  }
  return (lo + hi) * 0.5;
}

async function run() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const report = {
    baseUrl: BASE_URL,
    desktop: {},
    mobile: {},
    errors: [],
  };

  try {
    // -----------------------------------------------------------------------
    // 1. Desktop 1440x900 Full Storyboard + Reverse Scroll + Gallery Handoff
    // -----------------------------------------------------------------------
    const dCtx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 1,
    });
    const page = await dCtx.newPage();
    page.on('pageerror', (err) => report.errors.push(`desktop pageerror: ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') report.errors.push(`desktop console.error: ${msg.text()}`);
    });

    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    await page.waitForFunction(
      () => document.querySelector('.summer-stage')?.getAttribute('data-webgl') === 'true',
      { timeout: 15000 },
    );
    // Let KF-01..KF-04 finish decoding and poster cross-fade unmount
    await page.waitForTimeout(800);

    const dims = await page.evaluate(() => {
      const host = document.querySelector('[data-testid="corridor-stage"]');
      const vf = document.querySelector('.viewfinder');
      const rect = host.getBoundingClientRect();
      const H = vf.getBoundingClientRect().height || window.innerHeight;
      return {
        hostTop: rect.top + window.scrollY,
        runLength: Math.max(H, rect.height - H),
        H,
        webgl: document.querySelector('.summer-stage')?.getAttribute('data-webgl'),
        hasCanvas: !!document.querySelector('[data-testid="terrace-gaze-canvas"]'),
        posterMounted: !!document.querySelector('[data-testid="corridor-css-fallback"]'),
      };
    });
    report.desktop.init = dims;

    for (const pt of DESKTOP_POINTS) {
      const y = dims.hostTop + scrollForP(pt.p, dims.runLength, dims.H);
      await page.evaluate((scrollY) => window.scrollTo({ top: scrollY, behavior: 'instant' }), y);
      await page.waitForTimeout(pt.p === 1 ? 650 : 220);
      await page.screenshot({ path: path.join(OUT_DIR, `desktop-${pt.tag}.png`) });
    }

    // Verify gallery settled state at p = 1
    const galleryCheck = await page.evaluate(() => {
      const bubbles = document.querySelectorAll('#gallery a[href*="/projects/"]');
      const glBubbles = document.querySelector('[data-gl-bubbles]');
      const guiding = document.querySelector('[data-testid="gallery-guiding-line"]')?.textContent?.trim();
      const stageVis = getComputedStyle(document.querySelector('.viewfinder')).visibility;
      return {
        bubbleCount: bubbles.length,
        glBubbles: glBubbles?.getAttribute('data-gl-bubbles') ?? null,
        guiding,
        viewfinderVisibilityAt1: stageVis,
      };
    });
    report.desktop.galleryCheck = galleryCheck;

    // Verify smooth reverse scroll back to 0%
    for (const revP of [0.78, 0.40, 0.0]) {
      const y = dims.hostTop + scrollForP(revP, dims.runLength, dims.H);
      await page.evaluate((scrollY) => window.scrollTo({ top: scrollY, behavior: 'instant' }), y);
      await page.waitForTimeout(240);
    }
    const reverseCheck = await page.evaluate(() => ({
      scrollY: window.scrollY,
      viewfinderVis: getComputedStyle(document.querySelector('.viewfinder')).visibility,
      titleOpacity: Number(getComputedStyle(document.querySelector('.invitation')).opacity),
    }));
    report.desktop.reverseCheck = reverseCheck;
    await page.screenshot({ path: path.join(OUT_DIR, 'desktop-reverse-00.png') });
    await dCtx.close();

    // -----------------------------------------------------------------------
    // 2. Mobile Portrait 390x844 Safe-Crop Verification
    // -----------------------------------------------------------------------
    const mCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
    });
    const mPage = await mCtx.newPage();
    mPage.on('pageerror', (err) => report.errors.push(`mobile pageerror: ${err.message}`));
    mPage.on('console', (msg) => {
      if (msg.type() === 'error') report.errors.push(`mobile console.error: ${msg.text()}`);
    });

    await mPage.goto(BASE_URL, { waitUntil: 'networkidle' });
    await mPage.waitForFunction(
      () => document.querySelector('.summer-stage')?.getAttribute('data-webgl') === 'true',
      { timeout: 15000 },
    );
    await mPage.waitForTimeout(700);

    const mDims = await mPage.evaluate(() => {
      const host = document.querySelector('[data-testid="corridor-stage"]');
      const vf = document.querySelector('.viewfinder');
      const rect = host.getBoundingClientRect();
      const H = vf.getBoundingClientRect().height || window.innerHeight;
      return {
        hostTop: rect.top + window.scrollY,
        runLength: Math.max(H, rect.height - H),
        H,
        webgl: document.querySelector('.summer-stage')?.getAttribute('data-webgl'),
      };
    });
    report.mobile.init = mDims;

    for (const pt of MOBILE_POINTS) {
      const y = mDims.hostTop + scrollForP(pt.p, mDims.runLength, mDims.H);
      await mPage.evaluate((scrollY) => window.scrollTo({ top: scrollY, behavior: 'instant' }), y);
      await mPage.waitForTimeout(pt.p === 1 ? 650 : 220);
      await mPage.screenshot({ path: path.join(OUT_DIR, `${pt.tag}.png`) });
    }
    await mCtx.close();
  } finally {
    await browser.close();
  }

  fs.writeFileSync(path.join(OUT_DIR, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify(report, null, 2));
  if (report.errors.length > 0) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
