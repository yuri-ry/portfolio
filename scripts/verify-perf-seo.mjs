import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const BASE_URL = process.env.VERIFY_URL || 'http://127.0.0.1:4174';
const PORTFOLIO_OUT_DIR = process.env.VERIFY_PORTFOLIO_OUT_DIR || '';
const ROOT_OUT_DIR = process.env.VERIFY_ROOT_OUT_DIR || path.resolve('out');

function extractLinks(html) {
  const hrefs = [];
  const re = /<a\b[^>]*\bhref="([^"]+)"/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    hrefs.push(m[1]);
  }
  return hrefs;
}

function extractImgSrcs(html) {
  const srcs = new Set();
  const re = /<img\b[^>]*>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const tag = m[0];
    const srcMatch = tag.match(/\bsrc="([^"]+)"/i);
    if (!srcMatch) continue;
    const lazy = /\bloading="lazy"/i.test(tag);
    srcs.add(JSON.stringify({ src: srcMatch[1], lazy }));
  }
  return Array.from(srcs).map((s) => JSON.parse(s));
}

function auditStaticExport(outDir, basePathPrefix) {
  const indexHtml = fs.readFileSync(path.join(outDir, 'index.html'), 'utf8');
  const homeLinks = extractLinks(indexHtml);
  const projectHrefPrefix = `${basePathPrefix}/projects/`;
  const discoveredProjectHrefs = Array.from(
    new Set(homeLinks.filter((h) => h.startsWith(projectHrefPrefix))),
  );

  // Measure actual eager first-screen image byte weight referenced in static HTML
  const homeImgs = extractImgSrcs(indexHtml);
  let eagerBytes = 0;
  let lazyBytes = 0;
  const imgBreakdown = [];
  for (const { src, lazy } of homeImgs) {
    const rel = basePathPrefix && src.startsWith(basePathPrefix) ? src.slice(basePathPrefix.length) : src;
    const diskPath = path.join(outDir, rel.replace(/^\/+/, ''));
    const exists = fs.existsSync(diskPath);
    const bytes = exists ? fs.statSync(diskPath).size : -1;
    if (bytes > 0) {
      if (lazy) lazyBytes += bytes;
      else eagerBytes += bytes;
    }
    imgBreakdown.push({ src, lazy, exists, kb: bytes > 0 ? Number((bytes / 1024).toFixed(1)) : -1 });
  }

  // Verify crawl graph with JS OFF & NO sitemap: home -> 6 projects -> back to #gallery
  const slugs = [
    'global-geo-growth',
    'citation-desk',
    'personal-context-os',
    'ai-video-pipeline',
    'ai-usb-installer',
    'local-ai-support-desk',
  ];
  const detailAudit = [];
  for (const slug of slugs) {
    const htmlPath = path.join(outDir, 'projects', slug, 'index.html');
    const txtPath = path.join(outDir, 'projects', slug, 'index.txt');
    const html = fs.readFileSync(htmlPath, 'utf8');
    const links = extractLinks(html);
    const expectedGalleryHref = `${basePathPrefix}/#gallery`;
    const hasGalleryBackLink = links.includes(expectedGalleryHref);
    const canonicalMatch = html.match(/<link rel="canonical" href="([^"]+)"/i);
    const hasAuthorId = html.includes(`${basePathPrefix}/#person`);
    detailAudit.push({
      slug,
      hasHtml: fs.existsSync(htmlPath),
      hasRscTxt: fs.existsSync(txtPath),
      hasGalleryBackLink,
      canonical: canonicalMatch?.[1] || null,
      hasAuthorId,
    });
  }

  const canonicalHome = indexHtml.match(/<link rel="canonical" href="([^"]+)"/i)?.[1] || null;
  const skipLinkHref = indexHtml.match(/<a[^>]+href="(#[^"]+)"[^>]*>跳至/i)?.[1] || null;
  const sitemapXml = fs.existsSync(path.join(outDir, 'sitemap.xml'))
    ? fs.readFileSync(path.join(outDir, 'sitemap.xml'), 'utf8')
    : '';
  const sitemapMatchesBase =
    basePathPrefix === '/portfolio'
      ? sitemapXml.includes('https://gry050820-ctrl.github.io/portfolio/projects/')
      : sitemapXml.includes('https://gry050820-ctrl.github.io/projects/');

  // Check legacy external report paths referenced inside MDX so deployment never blindly 404s them
  const legacyPaths = [
    'demos/personal-context-os',
    'reports/rongxing-geo-project-report.html',
  ];
  const legacyPreservationReminder = legacyPaths.map((p) => ({
    path: `/portfolio/${p}`,
    presentInOut: fs.existsSync(path.join(outDir, p)),
  }));

  return {
    outDir,
    basePathPrefix: basePathPrefix || '/',
    canonicalHome,
    skipLinkHref,
    sitemapMatchesBase,
    crawlDepth1ProjectLinks: discoveredProjectHrefs,
    crawlDiscoveredPages: 1 + discoveredProjectHrefs.length,
    eagerFirstScreenImagesKiB: Number((eagerBytes / 1024).toFixed(1)),
    lazyBubbleIconsKiB: Number((lazyBytes / 1024).toFixed(1)),
    imgBreakdown,
    detailAudit,
    legacyPreservationReminder,
  };
}

async function measureWindowedFrames(page, fn, totalMs = 950, expandCutoffMs = 260) {
  await page.evaluate((dur) => {
    window.__prof = { start: performance.now(), frames: [], longTasks: [] };
    const po = new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        window.__prof.longTasks.push({
          t: Math.round(e.startTime - window.__prof.start),
          dur: Math.round(e.duration),
        });
      }
    });
    try {
      po.observe({ type: 'longtask', buffered: false });
    } catch {
      // ignore if unsupported
    }
    let last = performance.now();
    const start = last;
    function tick(now) {
      window.__prof.frames.push({
        t: Math.round(now - start),
        dt: Number((now - last).toFixed(1)),
      });
      last = now;
      if (now - start < dur) requestAnimationFrame(tick);
      else po.disconnect();
    }
    requestAnimationFrame(tick);
  }, totalMs);
  await fn();
  await page.waitForTimeout(totalMs + 60);
  return page.evaluate((cutoff) => {
    const all = window.__prof.frames;
    const expandFrames = all.filter((f) => f.t <= cutoff).map((f) => f.dt);
    const allDt = all.map((f) => f.dt);
    const expandLongTasks = window.__prof.longTasks.filter((lt) => lt.t < cutoff && lt.dur >= 50);
    return {
      count: allDt.length,
      expandMaxFrameMs: Math.max(...expandFrames, 0),
      expandLongTasks,
      totalMaxFrameMs: Math.max(...allDt, 0),
      jankCount: allDt.filter((x) => x > 25).length,
      topFrames: [...allDt].sort((a, b) => b - a).slice(0, 5),
      longTasks: window.__prof.longTasks,
    };
  }, expandCutoffMs);
}

async function runProfile(browser, { label, viewport, dpr, throttle, isMobile = false, coldCache = false }) {
  const ctx = await browser.newContext({
    viewport,
    deviceScaleFactor: dpr,
    hasTouch: isMobile,
    isMobile,
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));

  if (throttle > 1) {
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
  }

  if (coldCache) {
    // Land directly on #gallery without waiting for background prefetch/networkidle
    await page.goto(`${BASE_URL}/#gallery`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-bubble-slug="global-geo-growth"]', { timeout: 15000 });
    await page.waitForTimeout(250);
  } else {
    await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.summer-stage[data-webgl="true"]', { timeout: 20000 });
    await page.waitForSelector('[data-testid="unified-navbar"][data-nav-revealed="true"]', {
      timeout: 4000,
    });
    await page.getByRole('button', { name: /直达作品展厅/ }).click();
    await page.waitForTimeout(700);
  }

  const bubble = page.locator('[data-bubble-slug="global-geo-growth"]');
  await bubble.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'center' }));
  await page.waitForTimeout(120);
  const box = await bubble.boundingBox();
  const open = await measureWindowedFrames(
    page,
    async () => {
      if (isMobile) await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
      else await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    },
    950,
    255,
  );
  await page.waitForURL('**/projects/global-geo-growth**', { timeout: 10000 });
  await page.waitForTimeout(350);

  const ret = await measureWindowedFrames(
    page,
    async () => {
      await page.getByTestId('unified-navbar').getByRole('link', { name: '返回展厅' }).click();
    },
    900,
    450,
  );

  // External physical proof of deferred WebGL: returning to #gallery does NOT create WebGL!
  const webglMountedOnReturn = await page.evaluate(() =>
    Boolean(document.querySelector('[data-testid="corridor-webgl-container"]')),
  );
  await page.evaluate(() => window.scrollTo({ top: 100, behavior: 'instant' }));
  await page.waitForSelector('.summer-stage[data-webgl="true"]', { timeout: 15000 });
  const webglMountedAfterScrollUp = await page.evaluate(() =>
    Boolean(document.querySelector('.summer-stage[data-webgl="true"]')),
  );

  await ctx.close();
  return {
    label,
    coldCache,
    open,
    ret,
    webglMountedOnReturn,
    webglMountedAfterScrollUp,
    errors,
  };
}

async function runSlowNetworkFlashbackTest(browser) {
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));

  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

  // Intercept static export RSC payloads (.txt) with a realistic 1500ms slow GitHub Pages delay
  let delayedRscRequests = 0;
  await page.route('**/*.txt*', async (route) => {
    if (route.request().url().includes('/projects/citation-desk')) {
      delayedRscRequests += 1;
      await new Promise((r) => setTimeout(r, 1500));
    }
    await route.continue();
  });

  await page.goto(`${BASE_URL}/#gallery`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-bubble-slug="citation-desk"]', { timeout: 15000 });
  await page.waitForTimeout(300);

  const bubble = page.locator('[data-bubble-slug="citation-desk"]');
  const box = await bubble.boundingBox();

  await page.evaluate(() => {
    window.__slowTrace = [];
    const start = performance.now();
    function sample(now) {
      const ov = document.querySelector('[data-testid="burst-transition-overlay"]');
      const solid = document.querySelector('[data-testid="burst-solid-veil"]');
      window.__slowTrace.push({
        t: Math.round(now - start),
        path: location.pathname,
        phase: ov?.getAttribute('data-phase') || 'none',
        covered: ov?.getAttribute('data-covered') === 'true',
        hasSolidVeil: Boolean(solid),
      });
      if (now - start < 2600) requestAnimationFrame(sample);
    }
    requestAnimationFrame(sample);
  });

  // Rapid double-click test during slow network!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(45);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);

  await page.waitForURL('**/projects/citation-desk**', { timeout: 10000 });
  await page.waitForTimeout(600);

  const trace = await page.evaluate(() => window.__slowTrace);
  // Check: once covered === true and BEFORE path changes to /projects/citation-desk,
  // how many frames did the overlay disappear (flash back to underwater gallery)?
  let sawCover = false;
  let flashBackFrames = 0;
  let firstCoverT = null;
  let firstDetailPathT = null;
  let sawRevealing = false;
  let finalPhase = trace[trace.length - 1]?.phase || 'none';

  for (const s of trace) {
    if (s.covered && firstCoverT === null) firstCoverT = s.t;
    if (s.covered) sawCover = true;
    if (s.path.includes('/projects/citation-desk') && firstDetailPathT === null) {
      firstDetailPathT = s.t;
    }
    if (s.phase === 'revealing') sawRevealing = true;
    if (sawCover && !s.path.includes('/projects/citation-desk') && !s.hasSolidVeil) {
      flashBackFrames += 1;
    }
  }

  // Test browser Back button cleanly returns to /#gallery
  await page.goBack();
  await page.waitForTimeout(700);
  const backPath = await page.evaluate(() => location.pathname + location.hash);

  await ctx.close();
  return {
    delayedRscRequests,
    firstCoverT,
    firstDetailPathT,
    pushStrictlyAfterCover: firstCoverT !== null && firstDetailPathT !== null && firstDetailPathT >= firstCoverT,
    flashBackFrames,
    sawRevealing,
    finalPhase,
    backPath,
    errors,
  };
}

async function runMultiRunConsistency(browser, runs = 5) {
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
  });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

  await page.goto(`${BASE_URL}/#gallery`, { waitUntil: 'networkidle' });
  await page.waitForSelector('[data-bubble-slug="global-geo-growth"]', { timeout: 15000 });
  await page.waitForTimeout(350);

  const expandMaxList = [];
  const retMaxList = [];
  for (let i = 0; i < runs; i++) {
    const bubble = page.locator('[data-bubble-slug="global-geo-growth"]');
    await bubble.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'center' }));
    await page.waitForTimeout(120);
    const box = await bubble.boundingBox();
    const open = await measureWindowedFrames(
      page,
      async () => {
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      },
      700,
      255,
    );
    await page.waitForURL('**/projects/global-geo-growth**', { timeout: 10000 });
    await page.waitForTimeout(250);
    const ret = await measureWindowedFrames(
      page,
      async () => {
        await page.getByTestId('unified-navbar').getByRole('link', { name: '返回展厅' }).click();
      },
      700,
      450,
    );
    await page.waitForTimeout(250);
    expandMaxList.push(open.expandMaxFrameMs);
    retMaxList.push(ret.totalMaxFrameMs);
  }
  await ctx.close();
  const median = (arr) => {
    const s = [...arr].sort((a, b) => a - b);
    return s[Math.floor(s.length / 2)];
  };
  return {
    runs,
    expandMaxList,
    expandMedianMs: median(expandMaxList),
    expandWorstMs: Math.max(...expandMaxList),
    retMaxList,
    retMedianMs: median(retMaxList),
    retWorstMs: Math.max(...retMaxList),
  };
}

async function main() {
  const staticRootAudit = auditStaticExport(ROOT_OUT_DIR, '');
  const staticPortfolioAudit = PORTFOLIO_OUT_DIR
    ? auditStaticExport(PORTFOLIO_OUT_DIR, '/portfolio')
    : null;

  const browser = await chromium.launch({
    headless: true,
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    args: ['--use-gl=angle', '--enable-webgl', '--ignore-gpu-blocklist'],
  });

  const desktop1x = await runProfile(browser, {
    label: 'Desktop 1440x900 2x Retina (1x CPU - Mac)',
    viewport: { width: 1440, height: 900 },
    dpr: 2,
    throttle: 1,
  });

  const desktop4xWarm = await runProfile(browser, {
    label: 'Desktop 1440x900 2x Retina (4x CPU - Warm)',
    viewport: { width: 1440, height: 900 },
    dpr: 2,
    throttle: 4,
  });

  const desktop4xCold = await runProfile(browser, {
    label: 'Desktop 1440x900 2x Retina (4x CPU - Cold #gallery)',
    viewport: { width: 1440, height: 900 },
    dpr: 2,
    throttle: 4,
    coldCache: true,
  });

  const mobile4x = await runProfile(browser, {
    label: 'Mobile 390x844 2x (4x CPU - Phone)',
    viewport: { width: 390, height: 844 },
    dpr: 2,
    throttle: 4,
    isMobile: true,
  });

  const slowNetwork = await runSlowNetworkFlashbackTest(browser);
  const consistency4x = await runMultiRunConsistency(browser, 5);

  await browser.close();

  const report = {
    staticRootAudit,
    staticPortfolioAudit,
    desktop1x,
    desktop4xWarm,
    desktop4xCold,
    mobile4x,
    slowNetwork,
    consistency4x,
  };
  console.log(JSON.stringify(report, null, 2));

  const audits = [staticRootAudit, ...(staticPortfolioAudit ? [staticPortfolioAudit] : [])];
  const staticFailed = audits.some(
    (a) =>
      a.crawlDiscoveredPages !== 7 ||
      a.skipLinkHref !== '#main-content' ||
      !a.sitemapMatchesBase ||
      a.eagerFirstScreenImagesKiB > 1500 ||
      a.detailAudit.some((d) => !d.hasHtml || !d.hasRscTxt || !d.hasGalleryBackLink || !d.hasAuthorId),
  );

  const failed =
    staticFailed ||
    desktop1x.errors.length > 0 ||
    desktop4xWarm.errors.length > 0 ||
    desktop4xCold.errors.length > 0 ||
    mobile4x.errors.length > 0 ||
    slowNetwork.errors.length > 0 ||
    desktop1x.webglMountedOnReturn ||
    !desktop1x.webglMountedAfterScrollUp ||
    desktop1x.ret.totalMaxFrameMs > 40 ||
    desktop4xWarm.ret.totalMaxFrameMs > 50 ||
    mobile4x.ret.totalMaxFrameMs > 50 ||
    desktop4xWarm.open.expandMaxFrameMs > 50 ||
    desktop4xWarm.open.expandLongTasks.length > 0 ||
    mobile4x.open.expandMaxFrameMs > 50 ||
    mobile4x.open.expandLongTasks.length > 0 ||
    slowNetwork.flashBackFrames > 0 ||
    !slowNetwork.pushStrictlyAfterCover ||
    !slowNetwork.sawRevealing ||
    slowNetwork.finalPhase !== 'none' ||
    consistency4x.expandMedianMs > 50 ||
    consistency4x.retMedianMs > 50;

  if (failed) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
