'use client';

import { withBasePath } from '@/lib/basePath';
import { clamp } from './timeline';
import { parseMp4VideoTrack, type ParsedMp4Track } from './mp4Parser';

export interface TerraceVideoManifest {
  version: number;
  enabled?: boolean;
  fps?: number;
  gop?: number;
  frameCount: number;
  width: number;
  height: number;
  videoUrl?: string;
  mobileVideoUrl?: string;
  mobileWidth?: number;
  mobileHeight?: number;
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
}

export interface DualFrameSample {
  readonly primary: SingleFrameSample;
  readonly secondary: SingleFrameSample | null;
  readonly blend: number;
  readonly exactHit: boolean;
}

function shouldUseMobileTier(): boolean {
  if (typeof window === 'undefined') return false;
  const narrow = window.innerWidth < 820;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const conn = (
    navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }
  ).connection;
  // Never downgrade desktop Retina displays to 540p just because Chrome's effectiveType flickers to '3g' on VPN/localhost!
  const explicitSaveData = Boolean(conn?.saveData);
  return narrow || coarse || explicitSaveData;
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

/**
 * Progressive-Streaming Hardware WebCodecs MP4 Sequence Decoder:
 *
 * 1. Parses faststart `moov` box as soon as the first ~32KB arrives over the network (~150ms)
 *    and becomes playable the moment opening frames (0..7, ~400KB) arrive — ZERO waiting for 100% file download!
 * 2. Streams remaining bytes into a pre-allocated Uint8Array in the background while user scrolls.
 * 3. Generous NV12 hardware VideoFrame ring buffer (144 desktop / 64 mobile) + instant queue preemption on miss.
 * 4. Gentle idle pre-warming of opening frames once downloaded, yielding immediately on user scroll.
 */
export class TerraceMp4Controller {
  private manifest: TerraceVideoManifest | null = null;
  private track: ParsedMp4Track | null = null;
  private mp4Bytes: Uint8Array | null = null;
  private bytesReceived = 0;
  private totalBytes = 0;
  private downloadComplete = false;
  private decoder: VideoDecoder | null = null;
  private cache = new Map<number, VideoFrame>();
  private maxCacheFrames = 144;
  private decodingGop = false;
  private pendingGops: number[] = [];
  private queuedGopSet = new Set<number>();
  private currentTarget = 0;
  private lastDirection = 1;
  private disposed = false;
  private decodeErrorCount = 0;
  private gopSize = 4;
  private prewarmTimer: number | null = null;
  private userScrolled = false;

  // Telemetry counters for physical verification
  private lastDecodeMs = 0;
  private hits = 0;
  private misses = 0;

  get isReady(): boolean {
    return this.track !== null && this.cache.size > 0;
  }

  get frameCount(): number {
    return this.track?.frameCount ?? this.manifest?.frameCount ?? 0;
  }

  get eyeAlignOffset(): { x: number; y: number } {
    return this.manifest?.eyeAlignOffset ?? { x: 0, y: 0 };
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

  static isSupported(): boolean {
    return (
      typeof window !== 'undefined' &&
      typeof VideoDecoder === 'function' &&
      typeof EncodedVideoChunk === 'function'
    );
  }

  private isGopDownloaded(start: number, end: number): boolean {
    if (!this.track || !this.mp4Bytes) return false;
    if (this.downloadComplete) return true;
    const lastIdx = end - 1;
    const needBytes = this.track.sampleOffsets[lastIdx]! + this.track.sampleSizes[lastIdx]!;
    return needBytes <= this.bytesReceived;
  }

  async probe(manifest: TerraceVideoManifest): Promise<boolean> {
    if (this.disposed || !TerraceMp4Controller.isSupported()) return false;
    const useMobile = Boolean(manifest.mobileVideoUrl) && shouldUseMobileTier();
    const relUrl = useMobile ? manifest.mobileVideoUrl : manifest.videoUrl;
    if (!relUrl) return false;

    this.manifest = manifest;
    this.gopSize = Math.max(1, manifest.gop ?? 4);
    this.maxCacheFrames = useMobile ? 64 : 144;

    try {
      const sep = relUrl.includes('?') ? '&' : '?';
      const versionedUrl = `${relUrl}${sep}v=${manifest.version}`;
      const res = await fetch(withBasePath(versionedUrl), { cache: 'default' });
      if (!res.ok || this.disposed) return false;

      const contentLenHeader = res.headers.get('content-length');
      const contentLength = contentLenHeader ? Number.parseInt(contentLenHeader, 10) : 0;

      // Progressive streaming path when ReadableStream & Content-Length are available (GitHub Pages CDN!)
      if (res.body && Number.isFinite(contentLength) && contentLength > 65_536) {
        return await this.probeStreaming(res.body, contentLength, useMobile);
      }

      // Fallback full-buffer path (e.g., chunked transfer without Content-Length)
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
        const openingFrames = Math.min(parsed.frameCount - 1, useMobile ? 24 : 96);
        this.startIdlePrewarm(this.gopSize, openingFrames);
      }
      return this.cache.size > 0;
    } catch {
      return false;
    }
  }

  private async validateDecoderSupport(parsed: ParsedMp4Track): Promise<boolean> {
    const config: VideoDecoderConfig = {
      codec: parsed.codec,
      codedWidth: parsed.width,
      codedHeight: parsed.height,
      description: parsed.description,
      hardwareAcceleration: 'prefer-hardware',
      optimizeForLatency: true,
    };
    const support = await VideoDecoder.isConfigSupported(config);
    return Boolean(support.supported && !this.disposed);
  }

  private async probeStreaming(
    body: ReadableStream<Uint8Array>,
    contentLength: number,
    useMobile: boolean,
  ): Promise<boolean> {
    const backing = new Uint8Array(contentLength);
    this.mp4Bytes = backing;
    this.totalBytes = contentLength;
    this.bytesReceived = 0;
    this.downloadComplete = false;

    const reader = body.getReader();
    let parsed: ParsedMp4Track | null = null;
    let firstGopEnd = 0;

    // Stream chunks synchronously ONLY until `moov` + opening GOP 0 (~250-500KB) arrive!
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
          const g0 = this.gopBounds(0);
          firstGopEnd = g0.end;
        }
      }

      if (parsed && this.isGopDownloaded(0, firstGopEnd)) {
        await this.decodeGop(0, true);
        if (!done) {
          // Continue draining the rest of the MP4 in the background with ZERO blocking!
          void this.drainStream(reader, backing, contentLength, useMobile);
        } else {
          this.downloadComplete = true;
          const openingFrames = Math.min(parsed.frameCount - 1, useMobile ? 24 : 96);
          this.startIdlePrewarm(this.gopSize, openingFrames);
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
    useMobile: boolean,
  ): Promise<void> {
    let prewarmStarted = false;
    try {
      while (!this.disposed) {
        const { value, done } = await reader.read();
        if (value && value.byteLength > 0) {
          const endPos = Math.min(contentLength, this.bytesReceived + value.byteLength);
          backing.set(value.subarray(0, endPos - this.bytesReceived), this.bytesReceived);
          this.bytesReceived = endPos;
          // Kick queued decodes if newly arrived bytes unlocked the user's target GOP
          if (this.pendingGops.length > 0 && !this.decodingGop) {
            void this.pumpQueue();
          }
          if (!prewarmStarted && !this.userScrolled && this.track && this.bytesReceived >= contentLength * 0.18) {
            prewarmStarted = true;
            const openingFrames = Math.min(this.track.frameCount - 1, useMobile ? 24 : 96);
            this.startIdlePrewarm(this.gopSize, openingFrames);
          }
        }
        if (done) {
          this.downloadComplete = true;
          if (!prewarmStarted && !this.userScrolled && this.track) {
            const openingFrames = Math.min(this.track.frameCount - 1, useMobile ? 24 : 96);
            this.startIdlePrewarm(this.gopSize, openingFrames);
          }
          if (this.pendingGops.length > 0 && !this.decodingGop) {
            void this.pumpQueue();
          }
          break;
        }
      }
    } catch {
      // Stream cancelled on unmount/dispose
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
      this.prewarmTimer = window.setTimeout(step, 28);
    };
    this.prewarmTimer = window.setTimeout(step, 40);
  }

  private stopIdlePrewarm() {
    this.userScrolled = true;
    if (this.prewarmTimer !== null) {
      window.clearTimeout(this.prewarmTimer);
      this.prewarmTimer = null;
    }
  }

  private gopBounds(sampleIndex: number): { start: number; end: number } {
    const track = this.track!;
    const idx = clamp(sampleIndex, 0, track.frameCount - 1);
    const start = track.keyframeOfSample[idx]!;
    let end = start + 1;
    while (end < track.frameCount && !track.isKeyframe[end]) {
      end++;
    }
    return { start, end };
  }

  private isGopCached(start: number, end: number): boolean {
    for (let i = start; i < end; i++) {
      if (!isUsableVideoFrame(this.cache.get(i))) return false;
    }
    return true;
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
      if (victimKey < 0) {
        victimKey = this.cache.keys().next().value as number;
      }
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
      output: (frame) => {
        const idx = Math.round(frame.timestamp);
        this.storeFrame(idx, frame);
      },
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
      hardwareAcceleration: 'prefer-hardware',
      optimizeForLatency: true,
    });
    this.decoder = decoder;
    return decoder;
  }

  private async decodeGop(sampleIndex: number, forceFlush: boolean): Promise<void> {
    if (this.disposed || !this.track || !this.mp4Bytes || this.decodeErrorCount > 8) return;
    const { start, end } = this.gopBounds(sampleIndex);
    if (this.isGopCached(start, end)) return;
    if (!this.isGopDownloaded(start, end)) return;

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
        while (
          !this.disposed &&
          decoder.decodeQueueSize > 1 &&
          performance.now() - waitStart < 12
        ) {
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
    if (this.isGopCached(start, end)) return;
    if (!this.isGopDownloaded(start, end)) return;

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

  private scheduleLookahead(lo: number, hi: number, isMiss: boolean) {
    if (!this.track) return;
    const maxIdx = this.track.frameCount - 1;
    const gop = this.gopSize;

    if (isMiss && this.pendingGops.length > 0) {
      this.pendingGops.length = 0;
      this.queuedGopSet.clear();
    }

    if (hi !== lo) this.enqueueGop(hi, true);
    this.enqueueGop(lo, true);

    const dir = this.lastDirection >= 0 ? 1 : -1;
    for (let step = 1; step <= 6; step++) {
      const idx = lo + dir * gop * step;
      if (idx >= 0 && idx <= maxIdx) this.enqueueGop(idx, false);
    }
    for (let step = 1; step <= 2; step++) {
      const idx = lo - dir * gop * step;
      if (idx >= 0 && idx <= maxIdx) this.enqueueGop(idx, false);
    }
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
    this.scheduleLookahead(target, target, !hit);

    if (hit) {
      this.hits++;
      this.cache.delete(target);
      this.cache.set(target, exact);
      return {
        source: exact,
        index: target,
        width: this.track.width,
        height: this.track.height,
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
      };
    }
    return null;
  }

  getDualFramesForProgress(t: number): DualFrameSample | null {
    if (!this.track) return null;
    if (t > 0.002) this.stopIdlePrewarm();
    const maxIdx = this.track.frameCount - 1;
    const exact = clamp(t, 0, 1) * maxIdx;
    const lo = Math.floor(exact);
    const hi = Math.min(maxIdx, lo + 1);
    const frac = exact - lo;
    if (lo !== this.currentTarget) {
      this.lastDirection = lo > this.currentTarget ? 1 : -1;
      this.currentTarget = lo;
    }

    const frameA = this.cache.get(lo);
    const frameB = hi !== lo ? this.cache.get(hi) : undefined;
    const hitA = isUsableVideoFrame(frameA);
    const hitB = hi === lo || isUsableVideoFrame(frameB);

    this.scheduleLookahead(lo, hi, !hitA || !hitB);

    if (hitA) {
      this.hits++;
      this.cache.delete(lo);
      this.cache.set(lo, frameA);
      const primary: SingleFrameSample = {
        source: frameA,
        index: lo,
        width: this.track.width,
        height: this.track.height,
      };
      if (isUsableVideoFrame(frameB) && frac > 0.004) {
        this.cache.delete(hi);
        this.cache.set(hi, frameB);
        return {
          primary,
          secondary: {
            source: frameB,
            index: hi,
            width: this.track.width,
            height: this.track.height,
          },
          blend: frac,
          exactHit: true,
        };
      }
      return { primary, secondary: null, blend: 0, exactHit: hitB };
    }

    const fallback = this.getFrameForProgress(t);
    return fallback ? { primary: fallback, secondary: null, blend: 0, exactHit: false } : null;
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
    this.manifest = null;
  }
}
