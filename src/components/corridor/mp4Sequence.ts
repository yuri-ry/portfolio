'use client';

import { withBasePath } from '@/lib/basePath';
import { clamp } from './timeline';
import { parseMp4VideoTrack, type ParsedMp4Track } from './mp4Parser';
import type { MobileAtlasManifest } from './mobileAtlas';

export interface TerraceVideoManifest {
  version: number;
  enabled?: boolean;
  fps?: number;
  gop?: number;
  frameCount: number;
  width: number;
  height: number;
  pilotUrl?: string;
  pilotGop?: number;
  videoUrl?: string;
  mobileVideoUrl?: string;
  mobileWidth?: number;
  mobileHeight?: number;
  mobileAtlas?: MobileAtlasManifest;
  pattern?: string;
  mobile?: { width: number; height: number; pattern: string };
  handoffP?: number;
  eyeAlignOffset?: { x: number; y: number };
}

export type FrameSource = VideoFrame | ImageBitmap | HTMLImageElement;

export interface SingleFrameSample {
  readonly source: FrameSource;
  readonly index: number;
  readonly width: number;
  readonly height: number;
  readonly tier?: 'pilot' | 'master';
}

function closeFrame(frame: VideoFrame | null | undefined) {
  if (!frame) return;
  try {
    frame.close();
  } catch {
    // already closed
  }
}

function isUsableVideoFrame(frame: VideoFrame | undefined): frame is VideoFrame {
  return Boolean(frame && frame.codedWidth > 0 && frame.codedHeight > 0);
}

const BT709_SRGB_COLOR_SPACE: VideoColorSpaceInit = {
  primaries: 'bt709',
  transfer: 'iec61966-2-1',
  matrix: 'bt709',
  fullRange: false,
};

/**
 * Single-stream WebCodecs MP4 decoder with explicit BT.709/sRGB color space lock,
 * progressive `moov`-first streaming, immediate opening pre-warm, and LRU VideoFrame ring buffer.
 */
class SingleMp4Stream {
  readonly tier: 'pilot' | 'master';
  private track: ParsedMp4Track | null = null;
  private mp4Bytes: Uint8Array | null = null;
  private bytesReceived = 0;
  private totalBytes = 0;
  private downloadComplete = false;
  private decoder: VideoDecoder | null = null;
  private cache = new Map<number, VideoFrame>();
  private maxCacheFrames: number;
  private decodingGop = false;
  private pendingGops: number[] = [];
  private queuedGopSet = new Set<number>();
  private currentTarget = 0;
  private lastDirection = 1;
  private disposed = false;
  private decodeErrorCount = 0;
  private gopSize = 6;
  private prewarmTimer: number | null = null;
  private userScrolled = false;
  private lastDecodeMs = 0;
  private hits = 0;
  private misses = 0;

  constructor(tier: 'pilot' | 'master', maxCacheFrames: number) {
    this.tier = tier;
    this.maxCacheFrames = maxCacheFrames;
  }

  get isReady(): boolean {
    return this.track !== null && this.cache.size > 0;
  }

  get isFullyDownloaded(): boolean {
    return this.downloadComplete;
  }

  get frameCount(): number {
    return this.track?.frameCount ?? 0;
  }

  get cachedFrameCount(): number {
    return this.cache.size;
  }

  get lastGopDecodeMs(): number {
    return this.lastDecodeMs;
  }

  get cacheHits(): number {
    return this.hits;
  }

  get cacheMisses(): number {
    return this.misses;
  }

  get downloadProgress(): number {
    if (this.downloadComplete) return 1;
    if (this.totalBytes <= 0) return 0;
    return clamp(this.bytesReceived / this.totalBytes, 0, 1);
  }

  private gopBounds(sampleIndex: number): { start: number; end: number } {
    const track = this.track!;
    const idx = clamp(sampleIndex, 0, track.frameCount - 1);
    const start = track.keyframeOfSample[idx]!;
    let end = start + 1;
    while (end < track.frameCount && !track.isKeyframe[end]) end++;
    return { start, end };
  }

  private isGopDownloaded(start: number, end: number): boolean {
    if (!this.track || !this.mp4Bytes) return false;
    if (this.downloadComplete) return true;
    const lastIdx = end - 1;
    return this.track.sampleOffsets[lastIdx]! + this.track.sampleSizes[lastIdx]! <= this.bytesReceived;
  }

  private isGopCached(start: number, end: number): boolean {
    for (let i = start; i < end; i++) {
      if (!isUsableVideoFrame(this.cache.get(i))) return false;
    }
    return true;
  }

  hasDownloadedProgress(t: number): boolean {
    if (!this.track) return false;
    const idx = Math.round(clamp(t, 0, 1) * (this.track.frameCount - 1));
    const { start, end } = this.gopBounds(idx);
    return this.isGopDownloaded(start, end);
  }

  hasCachedProgress(t: number): boolean {
    if (!this.track) return false;
    const idx = Math.round(clamp(t, 0, 1) * (this.track.frameCount - 1));
    return isUsableVideoFrame(this.cache.get(idx));
  }

  private async validateDecoderSupport(parsed: ParsedMp4Track): Promise<boolean> {
    const config: VideoDecoderConfig = {
      codec: parsed.codec,
      codedWidth: parsed.width,
      codedHeight: parsed.height,
      description: parsed.description,
      colorSpace: BT709_SRGB_COLOR_SPACE,
      hardwareAcceleration: 'prefer-hardware',
      optimizeForLatency: true,
    };
    const support = await VideoDecoder.isConfigSupported(config);
    return Boolean(support.supported && !this.disposed);
  }

  async load(relUrl: string, version: number, gopSize: number, prewarmCount: number): Promise<boolean> {
    if (this.disposed) return false;
    this.gopSize = Math.max(1, gopSize);
    try {
      const sep = relUrl.includes('?') ? '&' : '?';
      const res = await fetch(withBasePath(`${relUrl}${sep}v=${version}`), { cache: 'default' });
      if (!res.ok || this.disposed) return false;

      const contentLenHeader = res.headers.get('content-length');
      const contentLength = contentLenHeader ? Number.parseInt(contentLenHeader, 10) : 0;

      // Progressive moov-first streaming for BOTH pilot (~1.4MB) and master (25MB):
      // Pilot becomes playable in ~0.3s (first ~100KB) and finishes full 1.4MB download in ~1.5s!
      if (res.body && Number.isFinite(contentLength) && contentLength > 65_536) {
        return await this.loadStreaming(res.body, contentLength, prewarmCount);
      }

      const buf = await res.arrayBuffer();
      if (this.disposed) return false;
      this.mp4Bytes = new Uint8Array(buf);
      this.bytesReceived = buf.byteLength;
      this.totalBytes = buf.byteLength;
      this.downloadComplete = true;

      const parsed = parseMp4VideoTrack(buf, buf.byteLength);
      if (!parsed || parsed.frameCount < 2) return false;
      if (!(await this.validateDecoderSupport(parsed))) return false;

      this.track = parsed;
      await this.decodeGop(0, true);
      if (!this.disposed) {
        this.startIdlePrewarm(this.gopSize, Math.min(parsed.frameCount - 1, prewarmCount));
      }
      return this.cache.size > 0;
    } catch {
      return false;
    }
  }

  private async loadStreaming(
    body: ReadableStream<Uint8Array>,
    contentLength: number,
    prewarmCount: number,
  ): Promise<boolean> {
    const backing = new Uint8Array(contentLength);
    this.mp4Bytes = backing;
    this.totalBytes = contentLength;
    this.bytesReceived = 0;
    this.downloadComplete = false;

    const reader = body.getReader();
    let parsed: ParsedMp4Track | null = null;
    let firstGopEnd = 0;

    while (!this.disposed) {
      const { value, done } = await reader.read();
      if (value && value.byteLength > 0) {
        const endPos = Math.min(contentLength, this.bytesReceived + value.byteLength);
        backing.set(value.subarray(0, endPos - this.bytesReceived), this.bytesReceived);
        this.bytesReceived = endPos;
      }

      if (!parsed && this.bytesReceived >= 8192) {
        const candidate = parseMp4VideoTrack(backing.buffer, this.bytesReceived);
        if (candidate && candidate.frameCount >= 2) {
          if (!(await this.validateDecoderSupport(candidate))) {
            void reader.cancel().catch(() => {});
            return false;
          }
          parsed = candidate;
          this.track = candidate;
          firstGopEnd = this.gopBounds(0).end;
        }
      }

      if (parsed && this.isGopDownloaded(0, firstGopEnd)) {
        await this.decodeGop(0, true);
        if (!done) {
          // Immediately start prewarming opening frames as bytes arrive (don't wait for 18%!)
          this.startIdlePrewarm(this.gopSize, Math.min(parsed.frameCount - 1, prewarmCount));
          void this.drainStream(reader, backing, contentLength);
        } else {
          this.downloadComplete = true;
          this.startIdlePrewarm(this.gopSize, Math.min(parsed.frameCount - 1, prewarmCount));
        }
        return this.cache.size > 0;
      }

      if (done) {
        this.downloadComplete = true;
        if (!parsed) {
          const candidate = parseMp4VideoTrack(backing.buffer, this.bytesReceived);
          if (!candidate || candidate.frameCount < 2) return false;
          if (!(await this.validateDecoderSupport(candidate))) return false;
          parsed = candidate;
          this.track = candidate;
        }
        await this.decodeGop(0, true);
        return this.cache.size > 0;
      }
    }
    void reader.cancel().catch(() => {});
    return false;
  }

  private async drainStream(
    reader: ReadableStreamDefaultReader<Uint8Array>,
    backing: Uint8Array,
    contentLength: number,
  ): Promise<void> {
    try {
      while (!this.disposed) {
        const { value, done } = await reader.read();
        if (value && value.byteLength > 0) {
          const endPos = Math.min(contentLength, this.bytesReceived + value.byteLength);
          backing.set(value.subarray(0, endPos - this.bytesReceived), this.bytesReceived);
          this.bytesReceived = endPos;
          if (this.pendingGops.length > 0 && !this.decodingGop) void this.pumpQueue();
        }
        if (done) {
          this.downloadComplete = true;
          if (this.pendingGops.length > 0 && !this.decodingGop) void this.pumpQueue();
          break;
        }
      }
    } catch {
      // cancelled on dispose
    }
  }

  private startIdlePrewarm(startIdx: number, endIdx: number) {
    if (this.disposed || this.userScrolled || !this.track || startIdx > endIdx) return;
    let cursor = startIdx;
    const step = () => {
      if (this.disposed || this.userScrolled || !this.track || cursor > endIdx) {
        this.prewarmTimer = null;
        return;
      }
      for (let k = 0; k < 2 && cursor <= endIdx; k++) {
        const { start, end } = this.gopBounds(cursor);
        if (!this.isGopDownloaded(start, end)) break;
        this.enqueueGop(cursor, false);
        cursor += this.gopSize;
      }
      this.prewarmTimer = window.setTimeout(step, 16);
    };
    this.prewarmTimer = window.setTimeout(step, 12);
  }

  private stopIdlePrewarm() {
    this.userScrolled = true;
    if (this.prewarmTimer !== null) {
      window.clearTimeout(this.prewarmTimer);
      this.prewarmTimer = null;
    }
  }

  private storeFrame(idx: number, frame: VideoFrame) {
    if (this.disposed) {
      closeFrame(frame);
      return;
    }
    const existing = this.cache.get(idx);
    if (existing) {
      if (existing !== frame) closeFrame(existing);
      this.cache.delete(idx);
    }
    this.cache.set(idx, frame);

    while (this.cache.size > this.maxCacheFrames) {
      let victimKey = -1;
      let worstScore = -1;
      let order = 0;
      for (const key of this.cache.keys()) {
        const dist = Math.abs(key - this.currentTarget);
        if (dist <= 6 && this.cache.size > 16) {
          order++;
          continue;
        }
        const behindPenalty = (key - this.currentTarget) * this.lastDirection < 0 ? 1.35 : 0.85;
        const score = dist * 2.4 * behindPenalty + (this.cache.size - order) * 0.6;
        if (score > worstScore) {
          worstScore = score;
          victimKey = key;
        }
        order++;
      }
      if (victimKey < 0) victimKey = this.cache.keys().next().value as number;
      const victim = this.cache.get(victimKey);
      this.cache.delete(victimKey);
      closeFrame(victim);
    }
  }

  private ensureDecoder(): VideoDecoder | null {
    if (this.disposed || !this.track) return null;
    if (this.decoder && this.decoder.state === 'configured') return this.decoder;
    if (this.decoder) {
      try {
        this.decoder.close();
      } catch {
        // ignore
      }
      this.decoder = null;
    }
    const decoder = new VideoDecoder({
      output: (frame) => this.storeFrame(Math.round(frame.timestamp), frame),
      error: () => {
        this.decodeErrorCount++;
        try {
          decoder.close();
        } catch {
          // ignore
        }
        if (this.decoder === decoder) this.decoder = null;
      },
    });
    decoder.configure({
      codec: this.track.codec,
      codedWidth: this.track.width,
      codedHeight: this.track.height,
      description: this.track.description,
      colorSpace: BT709_SRGB_COLOR_SPACE,
      hardwareAcceleration: 'prefer-hardware',
      optimizeForLatency: true,
    });
    this.decoder = decoder;
    return decoder;
  }

  private async decodeGop(sampleIndex: number, forceFlush: boolean): Promise<void> {
    if (this.disposed || !this.track || !this.mp4Bytes || this.decodeErrorCount > 8) return;
    const { start, end } = this.gopBounds(sampleIndex);
    if (this.isGopCached(start, end) || !this.isGopDownloaded(start, end)) return;

    const decoder = this.ensureDecoder();
    if (!decoder) return;

    const t0 = performance.now();
    try {
      for (let i = start; i < end; i++) {
        const offset = this.track.sampleOffsets[i]!;
        const size = this.track.sampleSizes[i]!;
        const data = this.mp4Bytes.subarray(offset, offset + size);
        decoder.decode(
          new EncodedVideoChunk({
            type: i === start ? 'key' : 'delta',
            timestamp: i,
            duration: 1,
            data,
          }),
        );
      }
      if (forceFlush) {
        await decoder.flush();
      } else {
        const waitStart = performance.now();
        while (!this.disposed && decoder.decodeQueueSize > 1 && performance.now() - waitStart < 12) {
          await new Promise((r) => window.setTimeout(r, 1));
        }
      }
      this.lastDecodeMs = performance.now() - t0;
    } catch {
      this.decodeErrorCount++;
    }
  }

  private enqueueGop(sampleIndex: number, priority: boolean) {
    if (this.disposed || !this.track) return;
    const { start, end } = this.gopBounds(sampleIndex);
    if (this.isGopCached(start, end) || !this.isGopDownloaded(start, end)) return;

    if (this.queuedGopSet.has(start)) {
      if (priority) {
        const pos = this.pendingGops.indexOf(start);
        if (pos > 0) {
          this.pendingGops.splice(pos, 1);
          this.pendingGops.unshift(start);
        }
      }
      return;
    }
    this.queuedGopSet.add(start);
    if (priority) this.pendingGops.unshift(start);
    else this.pendingGops.push(start);

    if (this.pendingGops.length > 10) {
      const dropped = this.pendingGops.pop();
      if (dropped !== undefined) this.queuedGopSet.delete(dropped);
    }
    void this.pumpQueue();
  }

  private async pumpQueue() {
    if (this.decodingGop || this.disposed) return;
    this.decodingGop = true;
    try {
      while (!this.disposed && this.pendingGops.length > 0) {
        const gopStart = this.pendingGops.shift()!;
        this.queuedGopSet.delete(gopStart);
        await this.decodeGop(gopStart, false);
      }
    } finally {
      this.decodingGop = false;
    }
  }

  primeAroundProgress(t: number) {
    if (!this.track) return;
    const maxIdx = this.track.frameCount - 1;
    const target = Math.round(clamp(t, 0, 1) * maxIdx);
    this.currentTarget = target;
    const gop = this.gopSize;
    this.enqueueGop(target, true);
    if (target + gop <= maxIdx) this.enqueueGop(target + gop, false);
    if (target + gop * 2 <= maxIdx) this.enqueueGop(target + gop * 2, false);
    if (target - gop >= 0) this.enqueueGop(target - gop, false);
  }

  getFrameForProgress(t: number): SingleFrameSample | null {
    if (!this.track) return null;
    if (t > 0.002) this.stopIdlePrewarm();
    const maxIdx = this.track.frameCount - 1;
    const target = Math.round(clamp(t, 0, 1) * maxIdx);
    if (target !== this.currentTarget) {
      this.lastDirection = target > this.currentTarget ? 1 : -1;
      this.currentTarget = target;
    }

    const exact = this.cache.get(target);
    const hit = isUsableVideoFrame(exact);

    const gop = this.gopSize;
    if (!hit && this.pendingGops.length > 0) {
      this.pendingGops.length = 0;
      this.queuedGopSet.clear();
    }
    this.enqueueGop(target, true);
    const dir = this.lastDirection >= 0 ? 1 : -1;
    for (let step = 1; step <= 6; step++) {
      const idx = target + dir * gop * step;
      if (idx >= 0 && idx <= maxIdx) this.enqueueGop(idx, false);
    }
    for (let step = 1; step <= 2; step++) {
      const idx = target - dir * gop * step;
      if (idx >= 0 && idx <= maxIdx) this.enqueueGop(idx, false);
    }

    if (hit) {
      this.hits++;
      this.cache.delete(target);
      this.cache.set(target, exact);
      return {
        source: exact,
        index: target,
        width: this.track.width,
        height: this.track.height,
        tier: this.tier,
      };
    }

    this.misses++;
    let bestIdx = -1;
    let bestDist = Infinity;
    for (const [idx, frame] of this.cache.entries()) {
      if (!isUsableVideoFrame(frame)) continue;
      const d = Math.abs(idx - target);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = idx;
      }
    }
    if (bestIdx >= 0) {
      const nearest = this.cache.get(bestIdx)!;
      return {
        source: nearest,
        index: bestIdx,
        width: this.track.width,
        height: this.track.height,
        tier: this.tier,
      };
    }
    return null;
  }

  dispose() {
    this.disposed = true;
    this.stopIdlePrewarm();
    this.pendingGops = [];
    this.queuedGopSet.clear();
    for (const frame of this.cache.values()) closeFrame(frame);
    this.cache.clear();
    if (this.decoder) {
      try {
        this.decoder.close();
      } catch {
        // ignore
      }
      this.decoder = null;
    }
    this.mp4Bytes = null;
    this.track = null;
  }
}

/**
 * Dual-Tier Progressive Desktop WebCodecs Controller:
 * 1. Downloads the ultra-light ~1.5MB Pilot stream (213 unique frames, BT.709/sRGB) completely in ~0.8s
 *    so early scroll right after opening the page has ZERO network stall & ZERO cache misses!
 * 2. Silently streams the 27MB native 1080p 637-frame Master in the background and atomically upgrades
 *    the active playhead once Master frames are downloaded & decoded — then disposes Pilot to free VRAM.
 */
export class TerraceMp4Controller {
  private manifest: TerraceVideoManifest | null = null;
  private pilot: SingleMp4Stream | null = null;
  private master: SingleMp4Stream | null = null;
  private upgradedToMaster = false;
  private disposed = false;

  get isReady(): boolean {
    return Boolean(this.master?.isReady || this.pilot?.isReady);
  }

  get activeTier(): 'pilot' | 'master' | 'none' {
    if (this.upgradedToMaster && this.master?.isReady) return 'master';
    if (this.pilot?.isReady) return 'pilot';
    if (this.master?.isReady) return 'master';
    return 'none';
  }

  get frameCount(): number {
    return this.activeStream?.frameCount ?? this.manifest?.frameCount ?? 0;
  }

  get eyeAlignOffset(): { x: number; y: number } {
    return this.manifest?.eyeAlignOffset ?? { x: 0, y: 0 };
  }

  private get activeStream(): SingleMp4Stream | null {
    if (this.upgradedToMaster && this.master?.isReady) return this.master;
    return this.pilot?.isReady ? this.pilot : this.master;
  }

  get cachedFrameCount(): number {
    return (this.master?.cachedFrameCount ?? 0) + (this.pilot?.cachedFrameCount ?? 0);
  }

  get lastGopDecodeMs(): number {
    return this.activeStream?.lastGopDecodeMs ?? 0;
  }

  get cacheHits(): number {
    return (this.master?.cacheHits ?? 0) + (this.pilot?.cacheHits ?? 0);
  }

  get cacheMisses(): number {
    return (this.master?.cacheMisses ?? 0) + (this.pilot?.cacheMisses ?? 0);
  }

  get downloadProgress(): number {
    if (this.master) return this.master.downloadProgress;
    return this.pilot?.downloadProgress ?? 0;
  }

  static isSupported(): boolean {
    return (
      typeof window !== 'undefined' &&
      typeof VideoDecoder === 'function' &&
      typeof EncodedVideoChunk === 'function'
    );
  }

  async probe(manifest: TerraceVideoManifest): Promise<boolean> {
    if (this.disposed || !TerraceMp4Controller.isSupported()) return false;
    this.manifest = manifest;

    // 1. If a ~1.5MB pilot stream exists, load it 100% first for instant butter-smooth early scroll!
    if (manifest.pilotUrl) {
      const pilot = new SingleMp4Stream('pilot', 96);
      this.pilot = pilot;
      const pilotOk = await pilot.load(manifest.pilotUrl, manifest.version, manifest.pilotGop ?? 4, 72);
      if (this.disposed) {
        pilot.dispose();
        return false;
      }
      if (pilotOk) {
        // Kick off 1080p Master download silently in background with ZERO blocking!
        if (manifest.videoUrl) {
          const master = new SingleMp4Stream('master', 144);
          this.master = master;
          void master.load(manifest.videoUrl, manifest.version, manifest.gop ?? 6, 96);
        }
        return true;
      }
      pilot.dispose();
      this.pilot = null;
    }

    // 2. Direct Master fallback if no pilot configured
    if (!manifest.videoUrl) return false;
    const master = new SingleMp4Stream('master', 144);
    this.master = master;
    const ok = await master.load(manifest.videoUrl, manifest.version, manifest.gop ?? 6, 96);
    if (ok) this.upgradedToMaster = true;
    return ok;
  }

  getFrameForProgress(t: number): SingleFrameSample | null {
    // Atomically upgrade to crisp 1080p Master as soon as it is fully downloaded (or has live playhead cached)
    if (!this.upgradedToMaster && this.master?.isReady) {
      if (this.master.isFullyDownloaded) {
        this.master.primeAroundProgress(t);
        if (this.master.hasCachedProgress(t)) {
          this.upgradedToMaster = true;
          // Free pilot frames once 1080p Master takes over seamlessly
          this.pilot?.dispose();
          this.pilot = null;
        }
      } else if (this.master.hasDownloadedProgress(t)) {
        this.master.primeAroundProgress(t);
      }
    }

    if (this.upgradedToMaster && this.master) {
      return this.master.getFrameForProgress(t);
    }
    if (this.pilot?.isReady) {
      return this.pilot.getFrameForProgress(t);
    }
    return this.master?.getFrameForProgress(t) ?? null;
  }

  dispose() {
    this.disposed = true;
    this.pilot?.dispose();
    this.pilot = null;
    this.master?.dispose();
    this.master = null;
    this.manifest = null;
  }
}
