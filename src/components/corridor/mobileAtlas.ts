'use client';

import { withBasePath } from '@/lib/basePath';
import { clamp } from './timeline';

export interface MobileAtlasManifest {
  readonly version: number;
  readonly cols: number;
  readonly rows: number;
  readonly frameCount: number;
  readonly width: number;
  readonly height: number;
  readonly sheets: readonly string[];
}

export interface MobileAtlasSample {
  readonly sheetIndex: number;
  readonly image: HTMLImageElement;
  readonly frameIndex: number;
  readonly u0: number;
  readonly v0: number;
  readonly du: number;
  readonly dv: number;
}

/**
 * 100% Universal Mobile Portrait sRGB Sprite Atlas Controller:
 * - Zero dependency on WebCodecs VideoDecoder -> works identically on iOS Safari,
 *   WeChat/Douyin/Xiaohongshu WebViews, and Android Chrome!
 * - Loads Sheet 0 (~220KB, frames 0..11) FIRST so opening swipe is instant (~0.3s),
 *   then concurrently downloads Sheets 1..5 (~1.1MB total) in the background.
 * - Pure sRGB WebP -> zero YUV/BT.601 color darkening mismatch with Hero!
 */
export class MobileAtlasController {
  private config: MobileAtlasManifest | null = null;
  private sheets: Array<HTMLImageElement | null> = [];
  private disposed = false;

  get isReady(): boolean {
    return this.config !== null && this.sheets[0] !== null;
  }

  get frameCount(): number {
    return this.config?.frameCount ?? 0;
  }

  get aspect(): number {
    if (!this.config || !this.config.height) return 0.5;
    return this.config.width / this.config.height;
  }

  get loadedSheetCount(): number {
    return this.sheets.filter(Boolean).length;
  }

  get totalSheetCount(): number {
    return this.config?.sheets.length ?? 0;
  }

  get downloadProgress(): number {
    const total = this.totalSheetCount;
    return total > 0 ? this.loadedSheetCount / total : 0;
  }

  private loadImage(relUrl: string, version: number, highPriority: boolean): Promise<HTMLImageElement | null> {
    return new Promise((resolve) => {
      if (this.disposed) {
        resolve(null);
        return;
      }
      const img = new Image();
      img.decoding = 'async';
      if (highPriority) img.fetchPriority = 'high';
      img.onload = () => {
        if (this.disposed) {
          resolve(null);
          return;
        }
        resolve(img);
      };
      img.onerror = () => resolve(null);
      const sep = relUrl.includes('?') ? '&' : '?';
      img.src = withBasePath(`${relUrl}${sep}v=${version}`);
    });
  }

  async probe(config: MobileAtlasManifest): Promise<boolean> {
    if (this.disposed || !config.sheets.length) return false;
    this.config = config;
    this.sheets = new Array(config.sheets.length).fill(null);

    // 1. Load Sheet 0 first for instant mobile hero + opening push-in!
    const sheet0 = await this.loadImage(config.sheets[0]!, config.version, true);
    if (!sheet0 || this.disposed) return false;
    this.sheets[0] = sheet0;

    // 2. Immediately fetch Sheets 1..N concurrently in the background (only ~220KB each)
    for (let i = 1; i < config.sheets.length; i++) {
      const idx = i;
      void this.loadImage(config.sheets[idx]!, config.version, false).then((img) => {
        if (img && !this.disposed) this.sheets[idx] = img;
      });
    }
    return true;
  }

  getFrameForProgress(t: number): MobileAtlasSample | null {
    if (!this.config) return null;
    const { cols, rows, frameCount } = this.config;
    const perSheet = cols * rows;
    const maxIdx = frameCount - 1;
    const target = Math.round(clamp(t, 0, 1) * maxIdx);

    const makeSample = (idx: number): MobileAtlasSample | null => {
      const sheetIndex = Math.floor(idx / perSheet);
      const img = this.sheets[sheetIndex];
      if (!img) return null;
      const local = idx % perSheet;
      const col = local % cols;
      const row = Math.floor(local / cols);
      return {
        sheetIndex,
        image: img,
        frameIndex: idx,
        u0: col / cols,
        v0: row / rows,
        du: 1 / cols,
        dv: 1 / rows,
      };
    };

    const direct = makeSample(target);
    if (direct) return direct;

    // Graceful nearest loaded frame while remaining sheets stream in
    for (let r = 1; r <= maxIdx; r++) {
      if (target - r >= 0) {
        const hit = makeSample(target - r);
        if (hit) return hit;
      }
      if (target + r <= maxIdx) {
        const hit = makeSample(target + r);
        if (hit) return hit;
      }
    }
    return null;
  }

  dispose() {
    this.disposed = true;
    this.sheets = [];
    this.config = null;
  }
}
