import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseMp4VideoTrack } from '@/components/corridor/mp4Parser';

describe('parseMp4VideoTrack (zero-dep ISO-BMFF parser for WebCodecs)', () => {
  it('parses a real FFmpeg short-GOP zero-B-frame H.264 MP4 accurately', () => {
    const tmp = path.join(os.tmpdir(), `yuzu-mp4-test-${Date.now()}.mp4`);
    try {
      execFileSync(
        'ffmpeg',
        [
          '-y',
          '-v',
          'error',
          '-f',
          'lavfi',
          '-i',
          'testsrc2=size=320x180:rate=60:duration=0.4',
          '-c:v',
          'libx264',
          '-profile:v',
          'high',
          '-pix_fmt',
          'yuv420p',
          '-g',
          '8',
          '-keyint_min',
          '8',
          '-sc_threshold',
          '0',
          '-bf',
          '0',
          '-movflags',
          '+faststart',
          tmp,
        ],
        { stdio: 'pipe' },
      );

      const raw = fs.readFileSync(tmp);
      const ab = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
      const track = parseMp4VideoTrack(ab);

      expect(track).not.toBeNull();
      expect(track!.width).toBe(320);
      expect(track!.height).toBe(180);
      expect(track!.codec).toMatch(/^avc1\.[0-9A-F]{6}$/);
      expect(track!.description.byteLength).toBeGreaterThan(10);
      expect(track!.frameCount).toBe(24);
      expect(track!.sampleOffsets.length).toBe(24);
      expect(track!.sampleSizes.length).toBe(24);

      // Every 8th frame must be an IDR keyframe (0, 8, 16)
      expect(track!.isKeyframe[0]).toBe(1);
      expect(track!.isKeyframe[8]).toBe(1);
      expect(track!.isKeyframe[16]).toBe(1);
      expect(track!.keyframeOfSample[0]).toBe(0);
      expect(track!.keyframeOfSample[7]).toBe(0);
      expect(track!.keyframeOfSample[8]).toBe(8);
      expect(track!.keyframeOfSample[15]).toBe(8);
      expect(track!.keyframeOfSample[23]).toBe(16);

      // Sample byte ranges must sit strictly inside file bounds
      for (let i = 0; i < track!.frameCount; i++) {
        expect(track!.sampleSizes[i]).toBeGreaterThan(0);
        expect(track!.sampleOffsets[i]! + track!.sampleSizes[i]!).toBeLessThanOrEqual(
          ab.byteLength,
        );
      }
    } finally {
      if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
    }
  });
});
