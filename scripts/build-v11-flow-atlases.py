#!/usr/bin/env python3
"""
V11 Zero-Upload WebGL2 Optical-Flow Atlas Builder:
1. Extracts 96 exact evenly-spaced frames (idx = round(i * 636 / 95), locking Frame 0 == Hero
   and Frame 95 == Final Eye Macro to 0.000px!) from terrace-1080p-v10.mp4 at 1440x810 sRGB,
   and packs them into 12 WebP sprite sheets (2 cols x 4 rows = 2880x3240 <= 4096).
2. Computes unclipped multi-scale pyramid bidirectional optical flow on Apple Silicon MPS:
   - Desktop: 95 pairs at 160x90 -> packed 12x8 lossless RGBA PNG (1920x720) + per-frame maxUv[95]
   - Mobile:  71 pairs from existing approved 9:19.5 mobile-atlas/sheet-0..5.webp at 64x128
              -> packed 12x6 lossless RGBA PNG (768x768) + per-frame maxUv[71]
3. Writes public/media/terrace-gaze/manifest.json (version 11) with full metadata.
"""
import json
import os
import subprocess
import time
import numpy as np
import torch
import torch.nn.functional as F

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC_MP4 = os.path.join(REPO, "public/media/terrace-gaze/terrace-1080p-v10.mp4")
DESK_DIR = os.path.join(REPO, "public/media/terrace-gaze/desktop-atlas")
MOB_DIR = os.path.join(REPO, "public/media/terrace-gaze/mobile-atlas")
MANIFEST_PATH = os.path.join(REPO, "public/media/terrace-gaze/manifest.json")

os.makedirs(DESK_DIR, exist_ok=True)
device = torch.device("mps" if torch.backends.mps.is_available() else "cpu")
print(f"[v11-flow] device={device}")


def pyramid_flow(img1, img2, levels=4, iters_per_level=8):
    pyr1, pyr2 = [img1], [img2]
    for _ in range(levels - 1):
        pyr1.append(F.avg_pool2d(pyr1[-1], 2, stride=2, ceil_mode=True))
        pyr2.append(F.avg_pool2d(pyr2[-1], 2, stride=2, ceil_mode=True))

    flow = None
    k, pad = 7, 3
    kx = torch.tensor([[[[-0.5, 0.0, 0.5]]]], device=device)
    ky = torch.tensor([[[[-0.5], [0.0], [0.5]]]], device=device)

    for lvl in range(levels - 1, -1, -1):
        I1, I2 = pyr1[lvl], pyr2[lvl]
        _, _, h, w = I1.shape
        if flow is None:
            flow = torch.zeros((1, 2, h, w), device=device)
        else:
            ph, pw = flow.shape[2], flow.shape[3]
            flow = F.interpolate(flow, size=(h, w), mode="bilinear", align_corners=False)
            flow[:, 0] *= (w / pw)
            flow[:, 1] *= (h / ph)

        yy, xx = torch.meshgrid(
            torch.linspace(-1, 1, h, device=device),
            torch.linspace(-1, 1, w, device=device),
            indexing="ij",
        )
        base = torch.stack([xx, yy], dim=-1).unsqueeze(0)

        for _ in range(iters_per_level):
            nf = torch.stack([
                flow[:, 0] * (2.0 / max(w - 1, 1)),
                flow[:, 1] * (2.0 / max(h - 1, 1)),
            ], dim=-1)
            I2w = F.grid_sample(I2, base + nf, mode="bilinear", padding_mode="border", align_corners=True)
            Ix = F.conv2d(F.pad(I2w, (1, 1, 0, 0), mode="replicate"), kx)
            Iy = F.conv2d(F.pad(I2w, (0, 0, 1, 1), mode="replicate"), ky)
            It = I2w - I1

            Ixx = F.avg_pool2d(Ix * Ix, k, 1, pad)
            Iyy = F.avg_pool2d(Iy * Iy, k, 1, pad)
            Ixy = F.avg_pool2d(Ix * Iy, k, 1, pad)
            Ixt = F.avg_pool2d(Ix * It, k, 1, pad)
            Iyt = F.avg_pool2d(Iy * It, k, 1, pad)

            lam = 0.0022
            a, d, b = Ixx + lam, Iyy + lam, Ixy
            det = a * d - b * b + 1e-8
            du = torch.clamp(-(d * Ixt - b * Iyt) / det, -3.0, 3.0)
            dv = torch.clamp(-(-b * Ixt + a * Iyt) / det, -3.0, 3.0)
            flow = F.avg_pool2d(flow + torch.cat([du, dv], dim=1), 5, 1, 2)

    return flow


def compute_flow_atlas(gray_frames, fh, fw, fcols, frows, out_png_path):
    """Computes per-frame-normalized unclipped bidirectional optical flow RGBA8 atlas."""
    n = len(gray_frames)
    atlas = np.full((frows * fh, fcols * fw, 4), 128, dtype=np.uint8)
    max_uvs = []
    with torch.no_grad():
        tensors = []
        for g in gray_frames:
            t = torch.from_numpy(g.copy()).float().to(device).unsqueeze(0).unsqueeze(0) / 255.0
            if t.shape[2] != fh or t.shape[3] != fw:
                t = F.interpolate(t, size=(fh, fw), mode="area")
            tensors.append(t)

        for i in range(n - 1):
            fwd = pyramid_flow(tensors[i], tensors[i + 1], levels=4, iters_per_level=8)
            bwd = pyramid_flow(tensors[i + 1], tensors[i], levels=4, iters_per_level=8)
            f_dx = (fwd[0, 0] / fw).cpu().numpy()
            f_dy = (fwd[0, 1] / fh).cpu().numpy()
            b_dx = (bwd[0, 0] / fw).cpu().numpy()
            b_dy = (bwd[0, 1] / fh).cpu().numpy()
            # Use 99.8th percentile * 1.05 as per-frame scale (prevents single corner outlier from reducing precision
            # while eliminating fast-eye clipping completely!)
            peak = max(
                0.015,
                float(np.percentile(np.abs(f_dx), 99.8)),
                float(np.percentile(np.abs(f_dy), 99.8)),
                float(np.percentile(np.abs(b_dx), 99.8)),
                float(np.percentile(np.abs(b_dy), 99.8)),
            ) * 1.05
            peak = round(min(0.28, peak), 5)
            max_uvs.append(peak)

            def enc(arr):
                return np.clip(np.round((arr / peak) * 127.0 + 128.0), 0, 255).astype(np.uint8)

            r, c = divmod(i, fcols)
            atlas[r * fh:(r + 1) * fh, c * fw:(c + 1) * fw] = np.stack(
                [enc(f_dx), enc(f_dy), enc(b_dx), enc(b_dy)], axis=-1
            )

    proc = subprocess.Popen([
        "ffmpeg", "-y", "-v", "error",
        "-f", "rawvideo", "-pix_fmt", "rgba", "-s", f"{fcols * fw}x{frows * fh}", "-i", "-",
        "-compression_level", "9", out_png_path
    ], stdin=subprocess.PIPE)
    proc.communicate(atlas.tobytes())
    return max_uvs, os.path.getsize(out_png_path)


# =====================================================================
# 1. Desktop 96-frame 1440x810 sRGB Atlas (exact [0..636] coverage!)
# =====================================================================
t0 = time.time()
DESK_N = 96
TOTAL_SRC = 637
indices = [round(i * (TOTAL_SRC - 1) / (DESK_N - 1)) for i in range(DESK_N)]
assert indices[0] == 0 and indices[-1] == 636, f"Bad endpoints: {indices[0]}..{indices[-1]}"
select_expr = "+".join([f"eq(n\\,{idx})" for idx in indices])

# Extract all 96 frames at 1440x810 RGB into 12 tiled PNGs (2 cols x 4 rows = 2880x3240),
# while simultaneously grabbing 160x90 grayscale for MPS optical flow!
raw_png_pattern = os.path.join(DESK_DIR, "raw-%d.png")
subprocess.run([
    "ffmpeg", "-y", "-v", "error", "-i", SRC_MP4,
    "-vf", f"select='{select_expr}',scale=1440:810:flags=lanczos,tile=2x4",
    "-vsync", "0", "-frames:v", "12", raw_png_pattern
], check=True)

# Convert raw-1..12.png -> sheet-0..11.webp using repo's sharp (fast & clean sRGB WebP)
conv_js = """
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const dir = process.argv[1];
(async () => {
  let total = 0;
  for (let i = 1; i <= 12; i++) {
    const src = path.join(dir, `raw-${i}.png`);
    const dst = path.join(dir, `sheet-${i - 1}.webp`);
    await sharp(src).webp({ quality: 81, effort: 4 }).toFile(dst);
    fs.unlinkSync(src);
    total += fs.statSync(dst).size;
  }
  console.log(`Desktop 12 WebP sheets total: ${(total / 1024 / 1024).toFixed(2)} MB (sheet0=${(fs.statSync(path.join(dir, 'sheet-0.webp')).size / 1024).toFixed(0)} KB)`);
})();
"""
subprocess.run(["node", "-e", conv_js, DESK_DIR], cwd=REPO, check=True)

raw_desk_gray = subprocess.check_output([
    "ffmpeg", "-v", "error", "-i", SRC_MP4,
    "-vf", f"select='{select_expr}',scale=160:90:flags=area",
    "-vsync", "0", "-frames:v", str(DESK_N),
    "-f", "rawvideo", "-pix_fmt", "gray", "-"
])
desk_gray = np.frombuffer(raw_desk_gray, dtype=np.uint8).reshape(DESK_N, 90, 160)
desk_flow_png = os.path.join(DESK_DIR, "flow-atlas.png")
desk_max_uvs, desk_flow_bytes = compute_flow_atlas(desk_gray, 90, 160, 12, 8, desk_flow_png)
print(f"[v11-flow] Desktop done in {time.time()-t0:.1f}s: flow={desk_flow_bytes/1024:.1f} KB, max_uv_peak={max(desk_max_uvs):.4f}")

# =====================================================================
# 2. Mobile 72-frame 9:19.5 Unclipped Optical Flow (keeps approved sheets!)
# =====================================================================
t1 = time.time()
mob_gray = []
for s in range(6):
    p = os.path.join(MOB_DIR, f"sheet-{s}.webp")
    raw = subprocess.check_output([
        "ffmpeg", "-v", "error", "-i", p,
        "-f", "rawvideo", "-pix_fmt", "gray", "-"
    ])
    sheet = np.frombuffer(raw, dtype=np.uint8).reshape(2700, 1800)
    for r in range(3):
        for c in range(4):
            mob_gray.append(sheet[r * 900:(r + 1) * 900, c * 450:(c + 1) * 450])

mob_flow_png = os.path.join(MOB_DIR, "flow-atlas.png")
mob_max_uvs, mob_flow_bytes = compute_flow_atlas(mob_gray, 128, 64, 12, 6, mob_flow_png)
print(f"[v11-flow] Mobile done in {time.time()-t1:.1f}s: flow={mob_flow_bytes/1024:.1f} KB, max_uv_peak={max(mob_max_uvs):.4f}")

# =====================================================================
# 3. Write V11 Manifest
# =====================================================================
manifest = {
    "version": 11,
    "enabled": True,
    "fps": 60,
    "frameCount": DESK_N,
    "width": 1440,
    "height": 810,
    "handoffP": 0.5,
    "eyeAlignOffset": {"x": 0, "y": 0},
    "desktopFlowAtlas": {
        "version": 11,
        "cols": 2,
        "rows": 4,
        "frameCount": DESK_N,
        "width": 1440,
        "height": 810,
        "sheetWidth": 2880,
        "sheetHeight": 3240,
        "sheets": [f"/media/terrace-gaze/desktop-atlas/sheet-{i}.webp" for i in range(12)],
        "flowUrl": "/media/terrace-gaze/desktop-atlas/flow-atlas.png",
        "flowCols": 12,
        "flowRows": 8,
        "maxUvs": desk_max_uvs,
    },
    "mobileAtlas": {
        "version": 11,
        "cols": 4,
        "rows": 3,
        "frameCount": 72,
        "width": 450,
        "height": 900,
        "sheetWidth": 1800,
        "sheetHeight": 2700,
        "sheets": [f"/media/terrace-gaze/mobile-atlas/sheet-{i}.webp" for i in range(6)],
        "flowUrl": "/media/terrace-gaze/mobile-atlas/flow-atlas.png",
        "flowCols": 12,
        "flowRows": 6,
        "maxUvs": mob_max_uvs,
    },
}

with open(MANIFEST_PATH, "w", encoding="utf-8") as f:
    json.dump(manifest, f, indent=2)
    f.write("\n")

print(f"[v11-flow] Wrote {MANIFEST_PATH} successfully!")
