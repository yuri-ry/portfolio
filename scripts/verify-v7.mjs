// Run against the exported root over HTTP with Playwright and an installed Chrome.
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const base = process.env.PREVIEW_URL || 'http://127.0.0.1:3000/';
const out = process.env.EVIDENCE_DIR || 'artifacts/v7';
mkdirSync(out, { recursive: true });
const save = (name, value) =>
  writeFileSync(out + '/' + name + '.json', JSON.stringify(value, null, 2) + '\n');
const desktop = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 };
const mobile = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
};
const errors = [];
const checks = [];
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const shot = async (page, name) => {
  const status = await page.evaluate(() => ({
    viewport: [innerWidth, innerHeight],
    scrollY,
    overflow: document.documentElement.scrollWidth - innerWidth,
    webglAttempts: window.webglAttempts,
    theme: document.querySelector('[data-project-theme]')?.dataset.projectTheme,
    constellations: document.querySelectorAll('main [data-testid="detail-constellation"]').length,
    pond: document.querySelector('main [data-demo-mode]')?.dataset.demoMode,
    bubbles: document.querySelectorAll('main [data-bubble-slug]').length,
  }));
  assert.equal(status.overflow, 0);
  if (status.viewport[0] === 390) assert.equal(status.webglAttempts, 0);
  if (status.theme) assert.equal(status.constellations, 1);
  else {
    assert.equal(status.pond, 'ripple-pond');
    assert.equal(status.constellations, 0);
    assert.equal(status.bubbles, 4);
  }
  checks.push({ name, ...status });
  await page.screenshot({ path: out + '/' + name + '.png', scale: 'css' });
  console.log(name, status.scrollY);
};
async function open(options) {
  const page = await browser.newPage(options);
  page.setDefaultTimeout(12000);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push([r.status(), new URL(r.url()).pathname]);
  });
  await page.addInitScript(() => {
    window.webglAttempts = 0;
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      if (type.includes('webgl')) window.webglAttempts++;
      return get.call(this, type, ...args);
    };
  });
  await page.goto(base, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  if (!options.isMobile && options.reducedMotion !== 'reduce') {
    await page.waitForSelector('.morning canvas');
    await page.waitForSelector('.macro-layer', { state: 'detached' });
  }
  await page.waitForTimeout(650);
  return page;
}
const idle = async (page) =>
  page.waitForSelector('[data-testid="burst-transition-overlay"]', { state: 'detached' });
async function enter(page, slug, keyboard = false) {
  const target = page.locator('main [data-bubble-slug="' + slug + '"]');
  if (keyboard) {
    await target.focus();
    await page.keyboard.press('Enter');
  } else {
    const box = await target.boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  }
  await page.waitForSelector('main [data-project-slug="' + slug + '"]');
  await idle(page);
  await page.waitForTimeout(260);
  await page.mouse.move(112, 420, { steps: 5 });
  await page.waitForTimeout(160);
}
async function back(page, native = false) {
  if (native) await page.goBack();
  else await page.getByRole('button', { name: '返回展厅', exact: true }).first().click();
  await page.waitForSelector('main #gallery');
  await idle(page);
  assert.ok(
    Math.abs(await page.locator('main #gallery').evaluate((el) => el.getBoundingClientRect().top)) <
      3,
  );
}
function stats(values) {
  const sorted = values.slice().sort((a, b) => a - b);
  const q = (p) => +sorted[Math.ceil(p * sorted.length) - 1].toFixed(3);
  return {
    count: values.length,
    median: q(0.5),
    p95: q(0.95),
    max: q(1),
    over18: values.filter((x) => x > 18).length,
    over50: values.filter((x) => x > 50).length,
  };
}
async function measure(page, index) {
  const info = await page.evaluate(() => {
    const canvas = document.querySelector('.morning canvas');
    const gl = canvas.getContext('webgl2');
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    const target = Math.round(
      document.getElementById('gallery').getBoundingClientRect().top + scrollY,
    );
    const samples = (window.frameSamples = []);
    function sample(t) {
      samples.push([+t.toFixed(3), +performance.now().toFixed(3), scrollY]);
      if (scrollY < target) requestAnimationFrame(sample);
    }
    requestAnimationFrame(sample);
    return {
      renderer: debug && gl.getParameter(debug.UNMASKED_RENDERER_WEBGL),
      target,
      viewport: [innerWidth, innerHeight],
      dpr: devicePixelRatio,
      canvas: [canvas.width, canvas.height],
    };
  });
  // Physical wheel delta is halved on Retina Chrome. Stop recording at first gallery crossing.
  for (let i = 0; i < 91; i++) await page.mouse.wheel(0, 28 * info.dpr);
  await page.waitForFunction((target) => scrollY >= target, info.target);
  await page.waitForTimeout(60);
  const samples = await page.evaluate(() => window.frameSamples);
  assert.equal(samples[0][2], 0);
  assert.ok(samples.at(-1)[2] >= info.target);
  assert.ok(samples.filter((v, i) => i > 0 && v[2] > samples[i - 1][2]).length > 80);
  const differences = (column) =>
    samples.slice(1).map((v, i) => +(v[column] - samples[i][column]).toFixed(3));
  const raf = stats(differences(0)),
    callback = stats(differences(1));
  const passed = raf.median <= 17.5 && raf.p95 <= 24 && raf.max <= 50;
  save('frames-' + index, {
    chrome: browser.version(),
    ...info,
    raf,
    callback,
    passed,
    columns: ['rafTimeMs', 'callbackTimeMs', 'scrollY'],
    samples,
  });
  console.log({ index, raf, callback, passed });
  return { index, ...info, raf, callback, passed };
}
// Time only the two indexed strip passes and the single Points draw. Profiling
// runs separately because a query boundary can cost a tile resolve on Metal.
async function measureEffects(page) {
  await page.evaluate(() =>
    scrollTo(
      0,
      0.55 * (document.querySelector('.passage').getBoundingClientRect().height - innerHeight),
    ),
  );
  await page.waitForTimeout(440);
  const probe = await page.evaluate(async () => {
    const gl = document.querySelector('.morning canvas').getContext('webgl2');
    const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    if (!ext) return { unavailable: true };
    const originalElements = gl.drawElements,
      originalArrays = gl.drawArrays;
    const queries = [];
    let active = false,
      draws = 0;
    gl.drawElements = function (...args) {
      if (args[1] === 9 * 72 * 6 && !active) {
        const query = gl.createQuery();
        gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
        queries.push(query);
        active = true;
      }
      if (active) draws++;
      originalElements.apply(gl, args);
    };
    gl.drawArrays = function (...args) {
      originalArrays.apply(gl, args);
      if (active && args[0] === gl.POINTS && args[2] === 90) {
        gl.endQuery(ext.TIME_ELAPSED_EXT);
        active = false;
        draws++;
      }
    };
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
    gl.getParameter(ext.GPU_DISJOINT_EXT);
    for (let i = 0; i < 90; i++) await frame();
    gl.drawElements = originalElements;
    gl.drawArrays = originalArrays;
    for (
      let i = 0;
      i < 60 && queries.some((q) => !gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE));
      i++
    )
      await frame();
    const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT);
    const timings = queries.map((q) => {
      const ns = gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)
        ? gl.getQueryParameter(q, gl.QUERY_RESULT)
        : null;
      gl.deleteQuery(q);
      return ns === null ? null : ns / 1e6;
    });
    return { disjoint, draws, timings };
  });
  const valid =
    !probe.disjoint &&
    probe.timings?.length > 0 &&
    probe.draws === probe.timings.length * 3 &&
    probe.timings.every((n) => n !== null) &&
    probe.timings.some((n) => n > 0);
  const combinedMs = valid ? stats(probe.timings) : null;
  save('gpu', {
    progress: 0.55,
    extension: 'EXT_disjoint_timer_query_webgl2',
    scope: 'tint + additive + points (ms)',
    combinedMs,
    ...probe,
  });
  console.log({ combinedMs, disjoint: probe.disjoint, unavailable: probe.unavailable });
}

async function verifyVisuals() {
  const page = await open(desktop);
  const span = await page.evaluate(
    () => document.querySelector('.passage').getBoundingClientRect().height - innerHeight,
  );
  for (const [name, p] of [
    ['01-home', 0],
    ['02-dolly-35', 0.35],
    ['03-dolly-55', 0.55],
    ['04-dolly-78', 0.78],
    ['05-seam', 0.94],
  ]) {
    await page.evaluate((y) => scrollTo(0, y), span * p);
    await page.waitForTimeout(300);
    await shot(page, name);
  }
  await page.getByRole('button', { name: '直达作品展厅' }).click();
  await page.waitForTimeout(1000);
  await page.mouse.move(52, 300);
  await page.mouse.move(270, 470, { steps: 15 });
  await page.waitForTimeout(190);
  await shot(page, '06-pond');
  await enter(page, 'personal-context-os');
  await shot(page, '07-citrus');
  await back(page);
  await shot(page, '08-resurfacing');
  await page.waitForTimeout(860);
  await shot(page, '09-return');
  await enter(page, 'ai-video-pipeline', true);
  await shot(page, '10-obsidian');
  await back(page, true);
  await page.waitForTimeout(920);
  await shot(page, '11-history');
  for (const [slug, name] of [
    ['geo-analyst-workspace', '12-blueprint'],
    ['ai-usb-installer', '13-paper'],
  ]) {
    await enter(page, slug);
    await shot(page, name);
    await back(page);
    await page.waitForTimeout(670);
  }
  await page.close();
  const phone = await open(mobile);
  await shot(phone, '14-mobile-home');
  await phone.getByRole('button', { name: '直达作品展厅' }).tap();
  await phone.waitForTimeout(450);
  await shot(phone, '15-mobile-pond');
  await phone.locator('main [data-bubble-slug="personal-context-os"]').tap();
  await phone.waitForSelector('main [data-testid="detail-constellation"]');
  await idle(phone);
  await phone.waitForTimeout(310);
  await shot(phone, '16-mobile-detail');
  await phone.close();
  const still = await open({ ...desktop, reducedMotion: 'reduce' });
  assert.equal(await still.evaluate(() => window.webglAttempts), 0);
  await still.goto(new URL('projects/ai-video-pipeline/', base).href);
  await still.waitForTimeout(480);
  const snapshot = () => still.getByTestId('detail-constellation').evaluate((c) => c.toDataURL());
  const a = await snapshot();
  await still.mouse.move(290, 167);
  await still.waitForTimeout(270);
  assert.ok(a.length > 30000 && a === (await snapshot()), 'Static constellation changed / blank');
  checks.push({ reducedMotionStatic: true });
  await still.close();
  save('checks', { chrome: browser.version(), checks, errors });
  assert.deepEqual(errors, []);
}
try {
  if (!process.argv.includes('--visual-only') && !process.argv.includes('--gpu-only')) {
    const runs = [];
    for (const deviceScaleFactor of [2, 2, 1]) {
      const page = await open({ ...desktop, deviceScaleFactor });
      runs.push(await measure(page, runs.length + 1));
      await page.close();
    }
    save('frames', { chrome: browser.version(), runs });
    if (runs.some((run) => !run.passed)) process.exitCode = 1;
  }
  if (!process.argv.includes('--visual-only')) {
    const page = await open(desktop);
    await measureEffects(page);
    await page.close();
  }
  if (!process.argv.includes('--frames-only') && !process.argv.includes('--gpu-only'))
    await verifyVisuals();
  assert.deepEqual(errors, []);
} finally {
  if (errors.length) console.error(errors);
  await browser.close();
}
