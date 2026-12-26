import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

const BASE_URL = process.env.MICROSITE_BASE_URL || 'http://127.0.0.1:4173';
const OUT_DIR =
  process.env.MICROSITE_OUT_DIR ||
  path.join(os.tmpdir(), 'yuzu-verify-microsites');

const SLUGS = [
  'global-geo-growth',
  'citation-desk',
  'personal-context-os',
  'ai-video-pipeline',
  'ai-usb-installer',
  'local-ai-support-desk',
];

fs.mkdirSync(OUT_DIR, { recursive: true });

async function main() {
  const browser = await chromium.launch({
    headless: true,
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    args: ['--use-gl=angle', '--enable-webgl', '--ignore-gpu-blocklist'],
  });

  const report = {
    baseUrl: BASE_URL,
    gallery: {},
    sites: [],
  };

  const dCtx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const dPage = await dCtx.newPage();
  const dErrors = [];
  dPage.on('console', (m) => { if (m.type() === 'error') dErrors.push(m.text()); });
  dPage.on('pageerror', (e) => dErrors.push(String(e)));

  await dPage.goto(`${BASE_URL}/#gallery`, { waitUntil: 'networkidle' });
  await dPage.waitForTimeout(600);
  const galleryInfo = await dPage.evaluate(() => ({
    guidingLine: document.querySelector('[data-testid="gallery-guiding-line"]')?.textContent?.trim(),
    bubbleCount: document.querySelectorAll('[data-bubble-slug]').length,
    overflowX: document.documentElement.scrollWidth - window.innerWidth,
  }));
  await dPage.screenshot({ path: path.join(OUT_DIR, 'gallery-6-bubbles-desktop.png') });
  report.gallery = { ...galleryInfo, errors: dErrors };

  const mCtx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const mPage = await mCtx.newPage();

  for (const slug of SLUGS) {
    const siteErrors = [];
    const onConsole = (m) => { if (m.type() === 'error') siteErrors.push(m.text()); };
    const onErr = (e) => siteErrors.push(String(e));
    dPage.on('console', onConsole);
    dPage.on('pageerror', onErr);

    await dPage.goto(`${BASE_URL}/projects/${slug}/`, { waitUntil: 'networkidle' });
    // Move mouse over left margin to ignite the 180px circular starfield flashlight!
    await dPage.mouse.move(72, 420);
    await dPage.waitForTimeout(550);

    const dAudit = await dPage.evaluate(() => {
      const article = document.querySelector('article[data-project-slug]');
      const canvas = document.querySelector('[data-testid="detail-constellation"]');
      const articleBg = article ? getComputedStyle(article).backgroundColor : '';
      const isArticleTransparent =
        articleBg === 'rgba(0, 0, 0, 0)' || articleBg === 'transparent';
      const imgs = [...document.querySelectorAll('img')];
      const brokenImgs = imgs.filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.src);
      return {
        slugAttr: article?.getAttribute('data-project-slug'),
        bgAttr: article?.getAttribute('data-bg'),
        hasConstellationCanvas: Boolean(canvas),
        articleBgColor: articleBg,
        constellationUnobstructed: Boolean(canvas) && isArticleTransparent,
        docHeight: document.documentElement.scrollHeight,
        textChars: (article?.textContent || '').replace(/\s+/g, '').length,
        overflowX: document.documentElement.scrollWidth - window.innerWidth,
        brokenImgs,
      };
    });
    await dPage.screenshot({ path: path.join(OUT_DIR, `site-${slug}-desktop.png`), fullPage: false });
    await dPage.screenshot({ path: path.join(OUT_DIR, `site-${slug}-desktop-full.png`), fullPage: true });

    await mPage.goto(`${BASE_URL}/projects/${slug}/`, { waitUntil: 'networkidle' });
    await mPage.waitForTimeout(400);
    const mOverflowX = await mPage.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    await mPage.screenshot({ path: path.join(OUT_DIR, `site-${slug}-mobile.png`), fullPage: false });

    dPage.off('console', onConsole);
    dPage.off('pageerror', onErr);

    report.sites.push({
      slug,
      ...dAudit,
      mobileOverflowX: mOverflowX,
      errors: siteErrors,
    });
  }

  await browser.close();
  fs.writeFileSync(path.join(OUT_DIR, 'flagships-report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));

  const failed =
    report.gallery.bubbleCount !== 6 ||
    report.gallery.overflowX > 0 ||
    report.sites.some(
      (s) =>
        s.slugAttr !== s.slug ||
        !s.constellationUnobstructed ||
        s.overflowX > 0 ||
        s.mobileOverflowX > 0 ||
        s.brokenImgs.length > 0 ||
        s.errors.length > 0,
    );
  if (failed) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
