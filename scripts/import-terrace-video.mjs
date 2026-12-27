#!/usr/bin/env node
/**
 * One-command importer for AI start/end-frame video footage into V14 Terrace Gaze.
 *
 * Usage:
 *   node scripts/import-terrace-video.mjs <partA-turnback.mp4> [partB-eye-push.mp4] [--fps=24] [--width=1344]
 *
 * Extracts clean sequential WebP frames into `public/media/terrace-gaze/frames/frame-0001.webp ...`
 * and writes `public/media/terrace-gaze/manifest.json` so `TerraceGazeCanvas` automatically upgrades
 * Acts 1-3 to silky 60fps scroll-scrubbed real motion footage with zero code edits.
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
    'Usage: node scripts/import-terrace-video.mjs <partA.mp4> [partB.mp4] [--fps=24] [--width=1344]',
  );
  process.exit(1);
}

const fps = Number(flags.fps || 24);
const width = Number(flags.width || 1344);
const root = process.cwd();
const tmpDir = path.join(root, '.tmp-terrace-frames');
const outDir = path.join(root, 'public/media/terrace-gaze/frames');
const manifestPath = path.join(root, 'public/media/terrace-gaze/manifest.json');

fs.rmSync(tmpDir, { recursive: true, force: true });
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(tmpDir, { recursive: true });
fs.mkdirSync(outDir, { recursive: true });

let globalIndex = 0;

for (const [partIdx, inputPath] of inputs.entries()) {
  const resolved = path.resolve(inputPath);
  if (!fs.existsSync(resolved)) {
    console.error(`Input video not found: ${resolved}`);
    process.exit(1);
  }
  const partDir = path.join(tmpDir, `part-${partIdx}`);
  fs.mkdirSync(partDir, { recursive: true });
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-i',
      resolved,
      '-vf',
      `fps=${fps},scale=${width}:-2:flags=lanczos`,
      path.join(partDir, 'raw-%04d.png'),
    ],
    { stdio: 'inherit' },
  );

  const pngs = fs
    .readdirSync(partDir)
    .filter((f) => f.endsWith('.png'))
    .sort();
  // Drop duplicate seam frame on part 2+
  const slice = partIdx === 0 ? pngs : pngs.slice(1);
  for (const f of slice) {
    globalIndex += 1;
    const srcPng = path.join(partDir, f);
    const dstWebp = path.join(outDir, `frame-${String(globalIndex).padStart(4, '0')}.webp`);
    execFileSync(
      'python3',
      [
        '-c',
        `from PIL import Image; Image.open(${JSON.stringify(srcPng)}).convert('RGB').save(${JSON.stringify(dstWebp)}, 'WEBP', quality=82, method=5)`,
      ],
      { stdio: 'inherit' },
    );
  }
}

// Measure final output dimensions from frame 1
const dimStr = execFileSync(
  'python3',
  [
    '-c',
    `from PIL import Image; im = Image.open(${JSON.stringify(path.join(outDir, 'frame-0001.webp'))}); print(im.size[0], im.size[1])`,
  ],
  { encoding: 'utf8' },
).trim();
const [finalW, finalH] = dimStr.split(' ').map(Number);

const manifest = {
  version: 1,
  enabled: true,
  frameCount: globalIndex,
  width: finalW,
  height: finalH,
  pattern: '/media/terrace-gaze/frames/frame-%04d.webp',
  handoffP: 0.72,
};

fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
fs.rmSync(tmpDir, { recursive: true, force: true });

console.log(`Imported ${globalIndex} WebP frames (${finalW}x${finalH}) -> ${manifestPath}`);
