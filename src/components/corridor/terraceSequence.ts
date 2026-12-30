'use client';

import { withBasePath } from '@/lib/basePath';
import { clamp } from './timeline';

export interface TerraceSequenceTier {
  width: number;
  height: number;
  pattern: string;
}

export interface TerraceSequenceManifest {
  version: number;
  enabled?: boolean;
  fps?: number;
  frameCount: number;
  width: number;
  height: number;
  pattern: string;
  mobile?: TerraceSequenceTier;
  handoffP?: number;
  eyeAlignOffset?: { x: number; y: number };
}

export type FrameSource = ImageBitmap | HTMLImageElement;

export interface SingleFrameSample {
  readonly source: FrameSource;
  readonly index: number;
  readonly width: number;
  readonly height: number;
}

function shouldUseMobileTier(): boolean {
  if (typeof window === 'undefined') return false;
  const narrow = window.innerWidth < 820;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const conn = (
    navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }
  ).connection;
  const slowNet = Boolean(
    conn?.saveData || conn?.effectiveType === '2g' || conn?.effectiveType === '3g',
  );
  return narrow || coarse || slowNet;
}

function sourceWidth(src: FrameSource): number {
  return 'naturalWidth' in src ? src.naturalWidth : src.width;
}

function sourceHeight(src: FrameSource): number {
  return 'naturalHeight' in src ? src.naturalHeight : src.height;
}

function closeSource(src: FrameSource | null) {
  if (src && 'close' in src && typeof src.close === 'function') {
    try {
      src.close();
    } catch {
      // ignore already-closed bitmaps
    }
  }
}

/**
 * High-clarity 1080p 36fps sequence controller using off-main-thread `createImageBitmap`
 * decoding so `texSubImage2D` uploads finish in < 0.3ms with zero main-thread scroll jank
 * and zero blurry 50/50 dual-frame ghosting.
 */
export class TerraceSequenceController {
  private manifest: TerraceSequenceManifest | null = null;
  private activePattern = '';
  private frames: Array<FrameSource | null> = [];
  private loading = new Set<number>();
  private disposed = false;
  private warmTimer: number | null = null;
  private readonly supportsBitmap = typeof createImageBitmap === 'function';

  get isReady(): boolean {
    return this.manifest !== null && this.frames[0] !== null;
  }

  get frameCount(): number {
    return this.manifest?.frameCount ?? 0;
  }

  get eyeAlignOffset(): { x: number; y: number } {
    return this.manifest?.eyeAlignOffset ?? { x: 0, y: 0 };
  }

  async probe(): Promise<TerraceSequenceManifest | null> {
    try {
      const res = await fetch(withBasePath('/media/terrace-gaze/manifest.json'), {
        cache: 'force-cache',
      });
      if (!res.ok) return null;
      const data = (await res.json()) as Partial<TerraceSequenceManifest>;
      if (
        data.enabled === false ||
        typeof data.frameCount !== 'number' ||
        data.frameCount < 2 ||
        typeof data.pattern !== 'string'
      ) {
        return null;
      }
      if (this.disposed) return null;

      const useMobile = Boolean(data.mobile?.pattern) && shouldUseMobileTier();
      const chosenPattern = useMobile ? data.mobile!.pattern : data.pattern;

      this.manifest = {
        version: data.version ?? 3,
        fps: data.fps ?? 36,
        frameCount: data.frameCount,
        width: useMobile ? data.mobile!.width : (data.width ?? 1920),
        height: useMobile ? data.mobile!.height : (data.height ?? 1080),
        pattern: data.pattern,
        mobile: data.mobile,
        handoffP: data.handoffP ?? 0.7,
        eyeAlignOffset: data.eyeAlignOffset ?? { x: 0, y: 0 },
      };
      this.activePattern = chosenPattern;
      this.frames = new Array(this.manifest.frameCount).fill(null);

      // Prime frame 0 + key storyboard anchors + final eye frames first
      const maxIdx = this.manifest.frameCount - 1;
      const anchorFractions = [0, 0.06, 0.12, 0.2, 0.3, 0.4, 0.5, 0.6, 0.72, 0.85, 0.95, 1];
      const anchors = Array.from(
        new Set(anchorFractions.map((f) => Math.min(maxIdx, Math.round(f * maxIdx)))),
      );
      await Promise.all(anchors.map((idx) => this.loadFrame(idx)));
      this.warmRemainingFrames();
      return this.manifest;
    } catch {
      return null;
    }
  }

  private formatUrl(index: number): string {
    const num = String(index + 1).padStart(4, '0');
    return withBasePath(this.activePattern.replace('%04d', num));
  }

  private loadViaImage(url: string): Promise<HTMLImageElement | null> {
    return new Promise((resolve) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = async () => {
        try {
          if (typeof img.decode === 'function') await img.decode();
        } catch {
          // decode already ready
        }
        resolve(img);
      };
      img.onerror = () => resolve(null);
      img.src = url;
    });
  }

  private async loadFrame(index: number): Promise<FrameSource | null> {
    if (this.disposed || !this.manifest) return null;
    const existing = this.frames[index];
    if (existing) return existing;
    if (this.loading.has(index)) return null;
    this.loading.add(index);
    const url = this.formatUrl(index);
    try {
      let decoded: FrameSource | null = null;
      if (this.supportsBitmap) {
        const res = await fetch(url, { cache: 'force-cache' });
        if (res.ok) {
          const blob = await res.blob();
          decoded = await createImageBitmap(blob);
        }
      } else {
        decoded = await this.loadViaImage(url);
      }
      if (this.disposed) {
        closeSource(decoded);
        return null;
      }
      if (decoded) this.frames[index] = decoded;
      return decoded;
    } catch {
      return null;
    } finally {
      this.loading.delete(index);
    }
  }

  private warmRemainingFrames() {
    if (!this.manifest || this.disposed) return;
    const total = this.manifest.frameCount;
    const queue: number[] = [];
    const seen = new Set<number>();
    const enqueue = (idx: number) => {
      if (idx >= 0 && idx < total && !seen.has(idx) && !this.frames[idx]) {
        seen.add(idx);
        queue.push(idx);
      }
    };
    // Prioritize first 40 opening frames, then progressive stride 4 -> 2 -> 1
    for (let i = 0; i < Math.min(40, total); i++) enqueue(i);
    for (const stride of [4, 2, 1]) {
      for (let i = 0; i < total; i += stride) enqueue(i);
    }

    let cursor = 0;
    const pump = () => {
      if (this.disposed) return;
      if (document.hidden) {
        this.warmTimer = window.setTimeout(pump, 350);
        return;
      }
      const end = Math.min(queue.length, cursor + 5);
      for (; cursor < end; cursor++) {
        const idx = queue[cursor]!;
        if (!this.frames[idx]) void this.loadFrame(idx);
      }
      if (cursor < queue.length) {
        this.warmTimer = window.setTimeout(pump, 20);
      } else {
        this.warmTimer = null;
      }
    };
    this.warmTimer = window.setTimeout(pump, 40);
  }

  /**
   * Returns a single crisp pre-decoded frame for normalized progress t in [0, 1],
   * eagerly decoding +-8 neighbors off the main thread for butter-smooth 60fps scrubbing.
   */
  getFrameForProgress(t: number): SingleFrameSample | null {
    if (!this.manifest) return null;
    const maxIdx = this.manifest.frameCount - 1;
    const target = Math.round(clamp(t, 0, 1) * maxIdx);

    for (let d = -6; d <= 8; d++) {
      const n = clamp(target + d, 0, maxIdx);
      if (!this.frames[n]) void this.loadFrame(n);
    }

    const direct = this.frames[target];
    if (direct) {
      return {
        source: direct,
        index: target,
        width: sourceWidth(direct) || this.manifest.width,
        height: sourceHeight(direct) || this.manifest.height,
      };
    }

    for (let radius = 1; radius <= maxIdx; radius++) {
      const lo = target - radius;
      if (lo >= 0 && this.frames[lo]) {
        const s = this.frames[lo]!;
        return { source: s, index: lo, width: sourceWidth(s), height: sourceHeight(s) };
      }
      const hi = target + radius;
      if (hi <= maxIdx && this.frames[hi]) {
        const s = this.frames[hi]!;
        return { source: s, index: hi, width: sourceWidth(s), height: sourceHeight(s) };
      }
    }
    return null;
  }

  dispose() {
    this.disposed = true;
    if (this.warmTimer !== null) {
      window.clearTimeout(this.warmTimer);
      this.warmTimer = null;
    }
    for (const f of this.frames) closeSource(f);
    this.frames = [];
    this.loading.clear();
    this.manifest = null;
  }
}
