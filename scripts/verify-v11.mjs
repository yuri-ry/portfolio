import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { KEYFRAME_PROGRESS_POINTS, scrollOffsetForProgress } from '../src/components/corridor/timeline';

const BASE_URL = process.env.VERIFY_URL || 'http://127.0.0.1:3000';
const OUT_DIR = path.resolve(process.cwd(), 'artifacts/v11');
const DESKTOP_DIR = path.join(OUT_DIR, 'desktop');
const MOBILE_DIR = path.join(OUT_DIR, 'mobile');

fs.mkdirSync(DESKTOP_DIR, { recursive: true });
fs.mkdirSync(MOBILE_DIR, { recursive: true });

async function waitForServer(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Server at ${url} did not become ready within ${timeoutMs}ms`);
}

async function waitFrames(page, count = 4) {
  await page.evaluate(
    (n) =>
      new Promise((resolve) => {
        let i = 0;
        const tick = () => {
          if (++i >= n) resolve();
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
    count,
  );
}

async function measureStageGeometry(page) {
  return page.evaluate(() => {
    const passage = document.querySelector('.passage');
    const viewfinder = document.querySelector('.viewfinder');
    const gallery = document.getElementById('gallery');
    const pRect = passage.getBoundingClientRect();
    const vRect = viewfinder.getBoundingClientRect();
    const gRect = gallery.getBoundingClientRect();
    const hostTop = pRect.top + window.scrollY;
    const stageH = vRect.height || window.innerHeight;
    const runLength = Math.max(stageH, pRect.height - stageH);
    const galleryTop = gRect.top + window.scrollY;
    return {
      hostTop,
      stageH,
      runLength,
      galleryTop,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
}

async function scrollToProgress(page, p, geom) {
  const targetY = Math.round(geom.hostTop + scrollOffsetForProgress(p, geom.runLength, geom.stageH));
  await page.evaluate((y) => {
    window.scrollTo({ top: y, behavior: 'instant' });
  }, targetY);
  await waitFrames(page, 6);
  return targetY;
}

async function sampleScreenshotLuma(page, pngPath) {
  const b64 = fs.readFileSync(pngPath).toString('base64');
  return page.evaluate(async (dataUrl) => {
    const img = new Image();
    img.src = dataUrl;
    await img.decode();
    const probe = document.createElement('canvas');
    probe.width = 240;
    probe.height = 150;
    const ctx = probe.getContext('2d');
    ctx.drawImage(img, 0, 0, probe.width, probe.height);
    const { data } = ctx.getImageData(0, 0, probe.width, probe.height);
    let lumaSum = 0;
    let whiteCount = 0;
    const pixels = probe.width * probe.height;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i] / 255;
      const g = data[i + 1] / 255;
      const b = data[i + 2] / 255;
      lumaSum += 0.2126 * r + 0.7152 * g + 0.0722 * b;
      if (r > 0.975 && g > 0.975 && b > 0.975) whiteCount++;
    }
    return {
      meanLuma: Number((lumaSum / pixels).toFixed(4)),
      whitePixelRatio: Number((whiteCount / pixels).toFixed(5)),
    };
  }, `data:image/png;base64,${b64}`);
}

async function captureBubbleRects(page) {
  return page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll('[data-bubble-slug]'));
    const bySlug = {};
    for (const btn of buttons) {
      const slug = btn.getAttribute('data-bubble-slug');
      const r = btn.getBoundingClientRect();
      bySlug[slug] = {
        cx: r.left + r.width / 2,
        cy: r.top + r.height / 2,
        w: r.width,
        h: r.height,
      };
    }
    return { count: buttons.length, bySlug };
  });
}

async function main() {
  await waitForServer(BASE_URL);
  const browser = await chromium.launch({
    headless: true,
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    args: ['--use-gl=angle', '--enable-webgl', '--ignore-gpu-blocklist'],
  });

  const report = {
    url: BASE_URL,
    timestamp: new Date().toISOString(),
    desktop: {},
    mobile: {},
    reducedMotion: {},
  };

  // =========================================================================
  // 1. Desktop (1440x900) full 16-keyframe + handoff + scroll + interaction
  // =========================================================================
  const desktopCtx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  });
  const page = await desktopCtx.newPage();
  const desktopErrors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') desktopErrors.push(msg.text());
  });
  page.on('pageerror', (err) => desktopErrors.push(String(err)));

  await page.goto(BASE_URL, { waitUntil: 'networkidle' });
  await page.waitForSelector('.summer-stage[data-webgl="true"]', { timeout: 15000 });
  await waitFrames(page, 8);

  const geom = await measureStageGeometry(page);
  report.desktop.geometry = geom;

  // Idle motion check at p = 0 (2s apart)
  const t0Buf = await page.screenshot({ path: path.join(DESKTOP_DIR, 'p-000.png') });
  await page.waitForTimeout(2000);
  const t2Buf = await page.screenshot({ path: path.join(DESKTOP_DIR, 'p-000-t2.png') });
  let diffBytes = 0;
  for (let i = 0; i < Math.min(t0Buf.length, t2Buf.length); i++) {
    if (t0Buf[i] !== t2Buf[i]) diffBytes++;
  }
  report.desktop.idleAlive = { diffBytes, passed: diffBytes > 200 };

  // Capture all 16 required keyframes + V11.3 choreography frames in chronological order
  const desktopFrames = Array.from(
    new Set([...KEYFRAME_PROGRESS_POINTS, 0.86, 0.92, 0.94, 0.96, 0.98]),
  ).sort((a, b) => a - b);
  const lumaSamples = {};
  for (const p of desktopFrames) {
    const label = String(Math.round(p * 100)).padStart(3, '0');
    const shotPath = path.join(DESKTOP_DIR, `p-${label}.png`);
    if (p > 0) {
      await scrollToProgress(page, p, geom);
      if (p === 1) await page.waitForTimeout(550);
      await page.screenshot({ path: shotPath });
    }
    if (p === 0.54 || p === 0.58 || p === 0.62) {
      lumaSamples[`${Math.round(p * 100)}%`] = await sampleScreenshotLuma(page, shotPath);
    }
  }
  report.desktop.refractionLuma = lumaSamples;

  // V11.3 early physics & pointer repulsion check at p = 0.94 (BEFORE p = 1.0!)
  await scrollToProgress(page, 0.7, geom);
  await scrollToProgress(page, 0.94, geom);
  const earlyBefore = await page.evaluate(() => {
    const bubbles = Array.from(document.querySelectorAll('[data-bubble-slug]')).map((el) => {
      const r = el.getBoundingClientRect();
      return { id: el.getAttribute('data-bubble-slug'), cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
    });
    const drops = Array.from(document.querySelectorAll('[data-testid="liquid-bubble-pool"] > div.pointer-events-none')).map((el, i) => {
      const r = el.getBoundingClientRect();
      return { id: `drop-${i}`, cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
    });
    return { bubbles, drops };
  });
  // Move cursor near both a small droplet and a project bubble at p = 0.94
  if (earlyBefore.drops[0]) {
    await page.mouse.move(earlyBefore.drops[0].cx + 22, earlyBefore.drops[0].cy + 14, { steps: 6 });
    await page.waitForTimeout(350);
  }
  if (earlyBefore.bubbles[0]) {
    await page.mouse.move(earlyBefore.bubbles[0].cx + 60, earlyBefore.bubbles[0].cy + 30, { steps: 6 });
    await page.waitForTimeout(350);
  }
  const earlyAfter = await page.evaluate(() => {
    const bubbles = Array.from(document.querySelectorAll('[data-bubble-slug]')).map((el) => {
      const r = el.getBoundingClientRect();
      return { id: el.getAttribute('data-bubble-slug'), cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
    });
    const drops = Array.from(document.querySelectorAll('[data-testid="liquid-bubble-pool"] > div.pointer-events-none')).map((el, i) => {
      const r = el.getBoundingClientRect();
      return { id: `drop-${i}`, cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
    });
    return { bubbles, drops };
  });
  let maxEarlyBubbleMove = 0;
  for (let i = 0; i < earlyBefore.bubbles.length; i++) {
    const a = earlyBefore.bubbles[i], b = earlyAfter.bubbles[i];
    if (a && b) maxEarlyBubbleMove = Math.max(maxEarlyBubbleMove, Math.hypot(b.cx - a.cx, b.cy - a.cy));
  }
  let maxEarlyDropMove = 0;
  for (let i = 0; i < earlyBefore.drops.length; i++) {
    const a = earlyBefore.drops[i], b = earlyAfter.drops[i];
    if (a && b) maxEarlyDropMove = Math.max(maxEarlyDropMove, Math.hypot(b.cx - a.cx, b.cy - a.cy));
  }
  await page.mouse.move(10, 10);
  report.desktop.earlyPhysicsAt94 = {
    maxEarlyBubbleMovePx: Number(maxEarlyBubbleMove.toFixed(2)),
    maxEarlyDropMovePx: Number(maxEarlyDropMove.toFixed(2)),
    passed: maxEarlyBubbleMove > 1.0 && maxEarlyDropMove > 2.0,
  };

  // Reset back below 0.74 so handoff starts cleanly from canonical initial anchors
  await scrollToProgress(page, 0.72, geom);

  // Zero-jump handoff check across 0.994 / 0.995 / 0.999 / 1.000 (immediately adjacent frames)
  const handoffSamples = {};
  await scrollToProgress(page, 0.994, geom);
  handoffSamples['0.994'] = await captureBubbleRects(page);
  for (const p of [0.995, 0.999]) {
    const targetY = Math.round(geom.hostTop + scrollOffsetForProgress(p, geom.runLength, geom.stageH));
    await page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), targetY);
    await waitFrames(page, 1);
    handoffSamples[String(p)] = await captureBubbleRects(page);
  }
  const endY = Math.round(geom.hostTop + geom.runLength);
  await page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), endY);
  await waitFrames(page, 1);
  handoffSamples['1.0-first-frame'] = await captureBubbleRects(page);

  const refRects = handoffSamples['0.994'].bySlug;
  let maxCenterDelta = 0;
  let maxSizeDelta = 0;
  for (const key of ['0.995', '0.999', '1.0-first-frame']) {
    const cur = handoffSamples[key]?.bySlug;
    if (!cur) continue;
    for (const slug of Object.keys(refRects)) {
      const a = refRects[slug];
      const b = cur[slug];
      if (!b) continue;
      maxCenterDelta = Math.max(maxCenterDelta, Math.hypot(a.cx - b.cx, a.cy - b.cy));
      maxSizeDelta = Math.max(maxSizeDelta, Math.abs(a.w - b.w), Math.abs(a.h - b.h));
    }
  }
  report.desktop.handoff = {
    bubbleCount: handoffSamples['1.0-first-frame'].count,
    maxCenterDeltaPx: Number(maxCenterDelta.toFixed(3)),
    maxSizeDeltaPx: Number(maxSizeDelta.toFixed(3)),
    passed: maxCenterDelta < 1.0 && maxSizeDelta < 0.5 && handoffSamples['1.0-first-frame'].count === 6,
  };

  // Reverse scroll check (100% -> 58% -> 30% -> 0%)
  await scrollToProgress(page, 0.58, geom);
  await page.screenshot({ path: path.join(DESKTOP_DIR, 'reverse-058.png') });
  await scrollToProgress(page, 0.0, geom);
  const reverseTopOk = await page.evaluate(() => {
    const title = document.querySelector('.invitation');
    return Number(getComputedStyle(title).opacity) > 0.8;
  });

  // Fast jump check: wait for delayed navbar reveal, click "直达作品展厅" & verify full dossier bar visible in viewport
  await page.waitForSelector('[data-testid="unified-navbar"][data-nav-revealed="true"]', {
    timeout: 4000,
  });
  await page.getByRole('button', { name: /直达作品展厅/ }).click();
  await waitFrames(page, 8);
  const directJumpCheck = await page.evaluate(() => {
    const shell = document.querySelector('[data-testid="gallery-content-shell"]');
    const dossier = document.querySelector('.dossier');
    const dRect = dossier?.getBoundingClientRect();
    return {
      settled: shell?.getAttribute('data-dive-settled') === 'true',
      dossierBottom: dRect ? Math.round(dRect.bottom) : null,
      viewportHeight: window.innerHeight,
      dossierFullyVisible: dRect ? dRect.bottom <= window.innerHeight + 2 : false,
    };
  });
  const directJumpSettled = directJumpCheck.settled;

  // Verify clean centered guiding line (no category filter clutter)
  const guidingLineVisible = await page.getByTestId('gallery-guiding-line').isVisible();
  const filteredCount = await page.locator('[data-bubble-slug]').count();
  if (!guidingLineVisible) {
    throw new Error('gallery-guiding-line not visible');
  }

  // Hover dossier check (use real mouse coords since Matter.js bubbles gently float)
  const firstBubble = page.locator('[data-bubble-slug="personal-context-os"]');
  const box = await firstBubble.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await waitFrames(page, 6);
  const dossierVisible = await page.locator('[data-testid="bubble-dossier-bar"]').isVisible();
  await page.screenshot({ path: path.join(DESKTOP_DIR, 'gallery-hover.png') });

  // Drag bubble gently, then reverse-scroll up and back down to verify snapshot freeze
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 42, box.y + box.height / 2 - 24, { steps: 6 });
  await page.mouse.up();
  await waitFrames(page, 4);
  await scrollToProgress(page, 0.9, geom);
  await scrollToProgress(page, 1.0, geom);
  await waitFrames(page, 6);

  // Click into detail page, capture mid-burst circular diffusion frame, and verify return
  const box2 = await firstBubble.boundingBox();
  await page.mouse.click(box2.x + box2.width / 2, box2.y + box2.height / 2);
  await page.waitForTimeout(190);
  await page.screenshot({ path: path.join(DESKTOP_DIR, 'bubble-pop-mid.png') });
  await page.waitForURL('**/projects/personal-context-os**', { timeout: 10000 });
  await waitFrames(page, 6);
  const detailStarfieldPresent = await page
    .locator('canvas[data-testid="detail-constellation"]')
    .isVisible()
    .catch(() => false);
  await page.getByTestId('unified-navbar').getByRole('link', { name: '返回展厅' }).click();
  await page.waitForURL((u) => u.pathname === '/' || u.pathname === '', { timeout: 10000 });
  await waitFrames(page, 12);
  const returnSettled = await page.evaluate(() => {
    const shell = document.querySelector('[data-testid="gallery-content-shell"]');
    return shell?.getAttribute('data-dive-settled') === 'true';
  });

  report.desktop.interactions = {
    reverseTopOk,
    directJumpSettled,
    directJumpCheck,
    filteredCount,
    dossierVisible,
    detailStarfieldPresent,
    returnSettled,
    consoleErrors: desktopErrors,
  };
  await desktopCtx.close();

  // =========================================================================
  // 2. Mobile (390x844) WebGL mobile-lite key frames & overflow check
  // =========================================================================
  const mobileCtx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
  });
  const mPage = await mobileCtx.newPage();
  const mobileErrors = [];
  const mobile404s = [];
  mPage.on('console', (msg) => {
    if (msg.type() === 'error') mobileErrors.push(msg.text());
  });
  mPage.on('response', (res) => {
    if (res.status() >= 400) mobile404s.push(`${res.status()} ${res.url()}`);
  });
  mPage.on('pageerror', (err) => mobileErrors.push(String(err)));

  await mPage.goto(BASE_URL, { waitUntil: 'networkidle' });
  await mPage.waitForSelector('.summer-stage[data-webgl="true"]', { timeout: 15000 });
  await waitFrames(mPage, 8);
  const mGeom = await measureStageGeometry(mPage);
  report.mobile.geometry = mGeom;

  for (const p of [0, 0.15, 0.3, 0.45, 0.5, 0.54, 0.58, 0.68, 0.75, 0.9, 0.96, 1.0]) {
    const label = String(Math.round(p * 100)).padStart(3, '0');
    await scrollToProgress(mPage, p, mGeom);
    if (p === 1) await mPage.waitForTimeout(550);
    await mPage.screenshot({ path: path.join(MOBILE_DIR, `p-${label}.png`) });
  }
  report.mobile.consoleErrors = mobileErrors;
  report.mobile.httpErrors = mobile404s;
  await mobileCtx.close();

  // =========================================================================
  // 3. prefers-reduced-motion check
  // =========================================================================
  const reducedCtx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
  });
  const rPage = await reducedCtx.newPage();
  await rPage.goto(BASE_URL, { waitUntil: 'networkidle' });
  await waitFrames(rPage, 4);
  report.reducedMotion = await rPage.evaluate(() => {
    const passage = document.querySelector('.passage');
    const shell = document.querySelector('[data-testid="gallery-content-shell"]');
    const fallback = document.querySelector('[data-testid="corridor-css-fallback"]');
    return {
      passageHeight: passage?.getBoundingClientRect().height ?? 0,
      gallerySettled: shell?.getAttribute('data-dive-settled') === 'true',
      fallbackVisible: Boolean(fallback),
    };
  });
  await reducedCtx.close();

  await browser.close();
  fs.writeFileSync(path.join(OUT_DIR, 'verify-report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));

  if (
    desktopErrors.length > 0 ||
    mobileErrors.length > 0 ||
    geom.overflowX > 0 ||
    mGeom.overflowX > 0 ||
    !report.desktop.idleAlive.passed ||
    !report.desktop.handoff.passed ||
    !report.desktop.earlyPhysicsAt94.passed
  ) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
