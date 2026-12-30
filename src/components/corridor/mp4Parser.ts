/**
 * Minimal, zero-dependency ISO-BMFF (MP4) H.264/AVC track parser for WebCodecs VideoDecoder.
 * Designed for short-GOP, zero-B-frame (`-bf 0`) progressive MP4 streams so decode order
 * equals display order and every frame index maps directly to its byte range and enclosing IDR.
 */

export interface ParsedMp4Track {
  readonly codec: string;
  readonly width: number;
  readonly height: number;
  readonly description: Uint8Array;
  readonly frameCount: number;
  readonly sampleOffsets: Uint32Array;
  readonly sampleSizes: Uint32Array;
  readonly isKeyframe: Uint8Array;
  readonly keyframeOfSample: Int32Array;
  readonly timescale: number;
  readonly durationUs: number;
}

interface BoxRange {
  readonly type: string;
  readonly start: number;
  readonly dataStart: number;
  readonly end: number;
}

function readAscii4(view: DataView, offset: number): string {
  return String.fromCharCode(
    view.getUint8(offset),
    view.getUint8(offset + 1),
    view.getUint8(offset + 2),
    view.getUint8(offset + 3),
  );
}

function iterBoxes(view: DataView, start: number, end: number): BoxRange[] {
  const out: BoxRange[] = [];
  let pos = start;
  while (pos + 8 <= end) {
    let size = view.getUint32(pos);
    const type = readAscii4(view, pos + 4);
    let headerSize = 8;
    if (size === 1) {
      if (pos + 16 > end) break;
      const hi = view.getUint32(pos + 8);
      const lo = view.getUint32(pos + 12);
      size = hi * 4294967296 + lo;
      headerSize = 16;
    } else if (size === 0) {
      size = end - pos;
    }
    if (size < headerSize || pos + size > end) break;
    out.push({ type, start: pos, dataStart: pos + headerSize, end: pos + size });
    pos += size;
  }
  return out;
}

function findBox(view: DataView, start: number, end: number, type: string): BoxRange | null {
  for (const box of iterBoxes(view, start, end)) {
    if (box.type === type) return box;
  }
  return null;
}

function toHex2(v: number): string {
  return v.toString(16).padStart(2, '0').toUpperCase();
}

export function parseMp4VideoTrack(buffer: ArrayBuffer, validLength = buffer.byteLength): ParsedMp4Track | null {
  const limit = Math.min(buffer.byteLength, validLength);
  if (limit < 32) return null;
  const view = new DataView(buffer, 0, limit);
  const bytes = new Uint8Array(buffer, 0, limit);
  const moov = findBox(view, 0, limit, 'moov');
  if (!moov) return null;

  for (const trak of iterBoxes(view, moov.dataStart, moov.end)) {
    if (trak.type !== 'trak') continue;
    const mdia = findBox(view, trak.dataStart, trak.end, 'mdia');
    if (!mdia) continue;
    const hdlr = findBox(view, mdia.dataStart, mdia.end, 'hdlr');
    if (!hdlr || hdlr.dataStart + 12 > hdlr.end) continue;
    const handler = readAscii4(view, hdlr.dataStart + 8);
    if (handler !== 'vide') continue;

    // Parse mdhd timescale & duration
    let timescale = 60000;
    let durationUnits = 0;
    const mdhd = findBox(view, mdia.dataStart, mdia.end, 'mdhd');
    if (mdhd && mdhd.dataStart + 24 <= mdhd.end) {
      const version = view.getUint8(mdhd.dataStart);
      if (version === 1 && mdhd.dataStart + 32 <= mdhd.end) {
        timescale = view.getUint32(mdhd.dataStart + 20) || 60000;
        const hi = view.getUint32(mdhd.dataStart + 24);
        const lo = view.getUint32(mdhd.dataStart + 28);
        durationUnits = hi * 4294967296 + lo;
      } else {
        timescale = view.getUint32(mdhd.dataStart + 12) || 60000;
        durationUnits = view.getUint32(mdhd.dataStart + 16);
      }
    }

    const minf = findBox(view, mdia.dataStart, mdia.end, 'minf');
    if (!minf) continue;
    const stbl = findBox(view, minf.dataStart, minf.end, 'stbl');
    if (!stbl) continue;

    // 1. stsd -> avc1 / avc3 -> width, height, avcC description
    const stsd = findBox(view, stbl.dataStart, stbl.end, 'stsd');
    if (!stsd || stsd.dataStart + 8 > stsd.end) return null;
    const entries = iterBoxes(view, stsd.dataStart + 8, stsd.end);
    const avcEntry = entries.find((b) => b.type === 'avc1' || b.type === 'avc3');
    if (!avcEntry || avcEntry.dataStart + 78 > avcEntry.end) return null;

    const width = view.getUint16(avcEntry.dataStart + 24);
    const height = view.getUint16(avcEntry.dataStart + 26);
    const avcC = findBox(view, avcEntry.dataStart + 78, avcEntry.end, 'avcC');
    if (!avcC || avcC.dataStart + 4 > avcC.end) return null;

    const description = bytes.slice(avcC.dataStart, avcC.end);
    const codec = `avc1.${toHex2(description[1]!)}${toHex2(description[2]!)}${toHex2(description[3]!)}`;

    // 2. stsz -> sample sizes
    const stsz = findBox(view, stbl.dataStart, stbl.end, 'stsz');
    if (!stsz || stsz.dataStart + 12 > stsz.end) return null;
    const uniformSize = view.getUint32(stsz.dataStart + 4);
    const sampleCount = view.getUint32(stsz.dataStart + 8);
    if (sampleCount === 0) return null;

    const sampleSizes = new Uint32Array(sampleCount);
    if (uniformSize > 0) {
      sampleSizes.fill(uniformSize);
    } else {
      for (let i = 0; i < sampleCount; i++) {
        sampleSizes[i] = view.getUint32(stsz.dataStart + 12 + i * 4);
      }
    }

    // 3. stco / co64 -> chunk offsets
    const stco = findBox(view, stbl.dataStart, stbl.end, 'stco');
    const co64 = findBox(view, stbl.dataStart, stbl.end, 'co64');
    let chunkOffsets: number[] = [];
    if (stco && stco.dataStart + 8 <= stco.end) {
      const count = view.getUint32(stco.dataStart + 4);
      chunkOffsets = new Array<number>(count);
      for (let i = 0; i < count; i++) {
        chunkOffsets[i] = view.getUint32(stco.dataStart + 8 + i * 4);
      }
    } else if (co64 && co64.dataStart + 8 <= co64.end) {
      const count = view.getUint32(co64.dataStart + 4);
      chunkOffsets = new Array<number>(count);
      for (let i = 0; i < count; i++) {
        const hi = view.getUint32(co64.dataStart + 8 + i * 8);
        const lo = view.getUint32(co64.dataStart + 12 + i * 8);
        chunkOffsets[i] = hi * 4294967296 + lo;
      }
    } else {
      return null;
    }

    // 4. stsc -> sample-to-chunk runs -> compute byte offset of every sample
    const stsc = findBox(view, stbl.dataStart, stbl.end, 'stsc');
    if (!stsc || stsc.dataStart + 8 > stsc.end) return null;
    const runCount = view.getUint32(stsc.dataStart + 4);
    const runs: Array<{ firstChunk: number; samplesPerChunk: number }> = [];
    for (let i = 0; i < runCount; i++) {
      const base = stsc.dataStart + 8 + i * 12;
      runs.push({
        firstChunk: view.getUint32(base),
        samplesPerChunk: view.getUint32(base + 4),
      });
    }

    const sampleOffsets = new Uint32Array(sampleCount);
    let sampleIdx = 0;
    for (let r = 0; r < runs.length && sampleIdx < sampleCount; r++) {
      const run = runs[r]!;
      const startChunk = run.firstChunk - 1;
      const endChunk = r + 1 < runs.length ? runs[r + 1]!.firstChunk - 1 : chunkOffsets.length;
      for (let c = startChunk; c < endChunk && sampleIdx < sampleCount; c++) {
        let offset = chunkOffsets[c]!;
        for (let s = 0; s < run.samplesPerChunk && sampleIdx < sampleCount; s++) {
          sampleOffsets[sampleIdx] = offset;
          offset += sampleSizes[sampleIdx]!;
          sampleIdx++;
        }
      }
    }

    // 5. stss -> sync samples (IDR keyframes). If absent, all samples are keyframes (All-Intra).
    const isKeyframe = new Uint8Array(sampleCount);
    const stss = findBox(view, stbl.dataStart, stbl.end, 'stss');
    if (stss && stss.dataStart + 8 <= stss.end) {
      const syncCount = view.getUint32(stss.dataStart + 4);
      for (let i = 0; i < syncCount; i++) {
        const idx = view.getUint32(stss.dataStart + 8 + i * 4) - 1;
        if (idx >= 0 && idx < sampleCount) isKeyframe[idx] = 1;
      }
    } else {
      isKeyframe.fill(1);
    }
    isKeyframe[0] = 1;

    const keyframeOfSample = new Int32Array(sampleCount);
    let lastKey = 0;
    for (let i = 0; i < sampleCount; i++) {
      if (isKeyframe[i]) lastKey = i;
      keyframeOfSample[i] = lastKey;
    }

    return {
      codec,
      width,
      height,
      description,
      frameCount: sampleCount,
      sampleOffsets,
      sampleSizes,
      isKeyframe,
      keyframeOfSample,
      timescale,
      durationUs: Math.round((durationUnits / timescale) * 1_000_000),
    };
  }

  return null;
}
