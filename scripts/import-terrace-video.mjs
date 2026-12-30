#!/usr/bin/env node
/**
 * High-clarity 1080p optical-flow dual-tier importer for V14 Terrace Gaze.
 *
 * Uses FFmpeg bidirectional motion-compensated optical flow (minterpolate) + Lanczos 1080p
 * upscale + Contrast Adaptive Sharpen (CAS) + light unsharp micro-detail enhancement so
 * scroll scrubbing delivers crisp, ghost-free single frames with zero 50/50 blend blur.
 *
 * Usage:
 *   node scripts/import-terrace-video.mjs <footage.mp4> [--fps=36] [--desktop-width=1920] [--mobile-width=960]
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const args = process.argv.slice(2);
const flags = Object.fromEntries(
  args
    .filter((a) => a.startsWith('--'))
    .map((a) => {
      const [k, v] = a.slice(2).split('=');
      return [k, v ?? 'true'];
    }),
);
const inputs = args.filter((a) => !a.startsWith('--'));

if (inputs.length === 0) {
  console.error(
    'Usage: node scripts/import-terrace-video.mjs <footage.mp4> [--fps=36] [--desktop-width=1920] [--mobile-width=960]',
  );
  process.exit(1);
}

const fps = Number(flags.fps || 36);
const desktopW = Number(flags['desktop-width'] || 1920);
const mobileW = Number(flags['mobile-width'] || 960);
const root = process.cwd();
const tmpDir = path.join(root, '.tmp-terrace-frames');
const outDesktop = path.join(root, 'public/media/terrace-gaze/frames');
const outMobile = path.join(root, 'public/media/terrace-gaze/frames-mobile');
const artDir = path.join(root, 'public/art/terrace-gaze');
const manifestPath = path.join(root, 'public/media/terrace-gaze/manifest.json');

fs.rmSync(tmpDir, { recursive: true, force: true });
fs.rmSync(outDesktop, { recursive: true, force: true });
fs.rmSync(outMobile, { recursive: true, force: true });
fs.mkdirSync(tmpDir, { recursive: true });
fs.mkdirSync(outDesktop, { recursive: true });
fs.mkdirSync(outMobile, { recursive: true });
fs.mkdirSync(artDir, { recursive: true });

const allPngs = [];

for (const [partIdx, inputPath] of inputs.entries()) {
  const resolved = path.resolve(inputPath);
  if (!fs.existsSync(resolved)) {
    console.error(`Input video not found: ${resolved}`);
    process.exit(1);
  }
  const partDir = path.join(tmpDir, `part-${partIdx}`);
  fs.mkdirSync(partDir, { recursive: true });
  // Bidirectional optical-flow 36fps + crisp 1080p Lanczos upscale + CAS + gentle micro-unsharp
  const vf = [
    `minterpolate=fps=${fps}:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1`,
    `scale=${desktopW}:-2:flags=lanczos`,
    'cas=strength=0.55',
    'unsharp=3:3:0.35:3:3:0.0',
  ].join(',');

  execFileSync(
    'ffmpeg',
    ['-y', '-v', 'error', '-i', resolved, '-vf', vf, path.join(partDir, 'raw-%04d.png')],
    { stdio: 'inherit' },
  );

  const pngs = fs
    .readdirSync(partDir)
    .filter((f) => f.endsWith('.png'))
    .sort()
    .map((f) => path.join(partDir, f));
  const slice = partIdx === 0 ? pngs : pngs.slice(1);
  allPngs.push(...slice);
}

const pyScript = `
import os, sys, json
from concurrent.futures import ThreadPoolExecutor
from PIL import Image

pngs = json.loads(sys.argv[1])
out_desk = sys.argv[2]
out_mob = sys.argv[3]
mob_w = int(sys.argv[4])
art_dir = sys.argv[5]

def convert_one(item):
    idx, src = item
    im = Image.open(src).convert("RGB")
    w, h = im.size
    mh = int(round(h * mob_w / w))
    if mh % 2 == 1:
        mh += 1
    fname = f"frame-{idx:04d}.webp"
    dp = os.path.join(out_desk, fname)
    mp = os.path.join(out_mob, fname)
    im.save(dp, "WEBP", quality=80, method=4)
    im_m = im.resize((mob_w, mh), Image.Resampling.LANCZOS)
    im_m.save(mp, "WEBP", quality=75, method=4)
    return (os.path.getsize(dp), os.path.getsize(mp), w, h, mob_w, mh)

with ThreadPoolExecutor(max_workers=8) as ex:
    results = list(ex.map(convert_one, enumerate(pngs, start=1)))

# Crisp native 1920x1080 Keyframe-0 hero plate matched pixel-for-pixel to frame 1
im0 = Image.open(pngs[0]).convert("RGB")
im0.save(os.path.join(art_dir, "kf-01-terrace.webp"), "WEBP", quality=90, method=6)

# Lightweight <= 52KB Keyframe-0 LCP poster
poster_src = im0.resize((1024, 576), Image.Resampling.LANCZOS)
poster_path = os.path.join(art_dir, "kf-01-poster.webp")
for q in (66, 60, 54, 48, 44):
    poster_src.save(poster_path, "WEBP", quality=q, method=6)
    if os.path.getsize(poster_path) <= 52 * 1024:
        break

desk_bytes = sum(r[0] for r in results)
mob_bytes = sum(r[1] for r in results)
_, _, dw, dh, mw, mh = results[0]
print(json.dumps({
    "frameCount": len(results),
    "desktop": {"width": dw, "height": dh, "totalKB": round(desk_bytes / 1024, 1), "avgKB": round(desk_bytes / len(results) / 1024, 1)},
    "mobile": {"width": mw, "height": mh, "totalKB": round(mob_bytes / 1024, 1), "avgKB": round(mob_bytes / len(results) / 1024, 1)},
    "posterKB": round(os.path.getsize(poster_path) / 1024, 1),
    "hero1080KB": round(os.path.getsize(os.path.join(art_dir, "kf-01-terrace.webp")) / 1024, 1),
}))
`;

const statsJson = execFileSync(
  'python3',
  ['-c', pyScript, JSON.stringify(allPngs), outDesktop, outMobile, String(mobileW), artDir],
  { encoding: 'utf8' },
).trim();
const stats = JSON.parse(statsJson);

const manifest = {
  version: 3,
  enabled: true,
  fps,
  frameCount: stats.frameCount,
  width: stats.desktop.width,
  height: stats.desktop.height,
  pattern: '/media/terrace-gaze/frames/frame-%04d.webp',
  mobile: {
    width: stats.mobile.width,
    height: stats.mobile.height,
    pattern: '/media/terrace-gaze/frames-mobile/frame-%04d.webp',
  },
  handoffP: 0.70,
  eyeAlignOffset: { x: -0.00859, y: -0.01667 },
};

fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
fs.rmSync(tmpDir, { recursive: true, force: true });

console.log('V14 1080p 36fps Import Summary:', JSON.stringify(stats, null, 2));
