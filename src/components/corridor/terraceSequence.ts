'use client';

import { withBasePath } from '@/lib/basePath';
import { clamp } from './timeline';

export interface TerraceSequenceManifest {
  version: number;
  enabled?: boolean;
  frameCount: number;
  width: number;
  height: number;
  /** Path template relative to public/, e.g. "/media/terrace-gaze/frames/frame-%04d.webp" */
  pattern: string;
  /** Progress p at which the sequence ends and hands off to the real-time Iris Portal shader */
  handoffP?: number;
}

/**
 * Optional progressive frame-sequence loader for true AI-generated turn-back + eye-push footage.
 * If `/media/terrace-gaze/manifest.json` is not present (default before footage import),
 * `probe()` resolves cleanly to `null` and the renderer runs its 4-keyframe WebGL optical engine.
 */
export class TerraceSequenceController {
  private manifest: TerraceSequenceManifest | null = null;
  private frames: Array<HTMLImageElement | null> = [];
  private loading = new Set<number>();
  private disposed = false;

  get isReady(): boolean {
    return this.manifest !== null && this.frames[0] !== null;
  }

  get frameCount(): number {
    return this.manifest?.frameCount ?? 0;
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
      this.manifest = {
        version: data.version ?? 1,
        frameCount: data.frameCount,
        width: data.width ?? 1344,
        height: data.height ?? 756,
        pattern: data.pattern,
        handoffP: data.handoffP ?? 0.72,
      };
      this.frames = new Array(this.manifest.frameCount).fill(null);

      // Prime anchor frames first (0%, 25%, 50%, 75%, 100%) for instant scrubbing
      const anchors = [0, 0.25, 0.5, 0.75, 1].map((t) =>
        Math.min(this.manifest!.frameCount - 1, Math.round(t * (this.manifest!.frameCount - 1))),
      );
      await Promise.all(anchors.map((idx) => this.loadFrame(idx)));
      // Warm remaining frames gently in idle slices
      this.warmAllFrames();
      return this.manifest;
    } catch {
      return null;
    }
  }

  private formatUrl(index: number): string {
    const num = String(index + 1).padStart(4, '0');
    return withBasePath(this.manifest!.pattern.replace('%04d', num));
  }

  private loadFrame(index: number): Promise<HTMLImageElement | null> {
    if (this.disposed || !this.manifest) return Promise.resolve(null);
    const existing = this.frames[index];
    if (existing) return Promise.resolve(existing);
    if (this.loading.has(index)) return Promise.resolve(null);
    this.loading.add(index);
    return new Promise((resolve) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        this.loading.delete(index);
        if (!this.disposed) this.frames[index] = img;
        resolve(img);
      };
      img.onerror = () => {
        this.loading.delete(index);
        resolve(null);
      };
      img.src = this.formatUrl(index);
    });
  }

  private warmAllFrames() {
    if (!this.manifest) return;
    const total = this.manifest.frameCount;
    let cursor = 0;
    const step = () => {
      if (this.disposed) return;
      const batchEnd = Math.min(total, cursor + 4);
      for (; cursor < batchEnd; cursor++) {
        if (!this.frames[cursor]) void this.loadFrame(cursor);
      }
      if (cursor < total) {
        window.setTimeout(step, 48);
      }
    };
    window.setTimeout(step, 120);
  }

  /**
   * Returns the nearest loaded frame for normalized sequence cursor t in [0, 1],
   * eagerly prefetching nearby neighbor frames for buttery scrolling.
   */
  getFrameForProgress(t: number): { image: HTMLImageElement; index: number } | null {
    if (!this.manifest) return null;
    const maxIdx = this.manifest.frameCount - 1;
    const target = Math.round(clamp(t, 0, 1) * maxIdx);

    // Prefetch +-3 neighbors around current scroll cursor
    for (let d = -3; d <= 3; d++) {
      const n = clamp(target + d, 0, maxIdx);
      if (!this.frames[n]) void this.loadFrame(n);
    }

    const direct = this.frames[target];
    if (direct) return { image: direct, index: target };

    // Fallback to nearest already-loaded neighbor so scrubbing never flashes blank
    for (let radius = 1; radius <= maxIdx; radius++) {
      const lo = target - radius;
      if (lo >= 0 && this.frames[lo]) return { image: this.frames[lo]!, index: lo };
      const hi = target + radius;
      if (hi <= maxIdx && this.frames[hi]) return { image: this.frames[hi]!, index: hi };
    }
    return null;
  }

  dispose() {
    this.disposed = true;
    this.frames = [];
    this.loading.clear();
    this.manifest = null;
  }
}
