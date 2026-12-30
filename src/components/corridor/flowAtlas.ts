'use client';

import { withBasePath } from '@/lib/basePath';
import { clamp } from './timeline';

export interface FlowAtlasManifest {
  readonly version: number;
  readonly cols: number;
  readonly rows: number;
  readonly frameCount: number;
  readonly width: number;
  readonly height: number;
  readonly sheetWidth: number;
  readonly sheetHeight: number;
  readonly sheets: readonly string[];
  readonly flowUrl?: string;
  readonly flowCols?: number;
  readonly flowRows?: number;
  readonly maxUvs?: readonly number[];
}

export type DecodedImageSource = ImageBitmap | HTMLImageElement;

export interface FlowAtlasCallbacks {
  readonly onManifestReady: (config: FlowAtlasManifest) => void;
  readonly onSheetLoaded: (sheetIndex: number, source: DecodedImageSource) => void;
  readonly onFlowLoaded: (source: DecodedImageSource) => void;
}

export interface FlowFrameQuery {
  readonly frameFloat: number;
  readonly hasFlow: boolean;
  readonly canInterpolate: boolean;
}

function closeDecoded(src: DecodedImageSource) {
  if (typeof ImageBitmap !== 'undefined' && src instanceof ImageBitmap) {
    try {
      src.close();
    } catch {
      // already closed
    }
  }
}

async function fetchDecodedImage(
  relUrl: string,
  version: number,
  highPriority: boolean,
): Promise<DecodedImageSource | null> {
  const sep = relUrl.includes('?') ? '&' : '?';
  const url = withBasePath(`${relUrl}${sep}v=${version}`);
  try {
    if (typeof createImageBitmap === 'function') {
      const init: RequestInit & { priority?: string } = { cache: 'default' };
      if (highPriority) init.priority = 'high';
      const res = await fetch(url, init);
      if (!res.ok) return null;
      const blob = await res.blob();
      // colorSpaceConversion: 'default' guarantees faithful sRGB decoding matching Hero WebP
      return await createImageBitmap(blob, {
        premultiplyAlpha: 'none',
        colorSpaceConversion: 'default',
      });
    }
  } catch {
    // Fall back cleanly to HTMLImageElement below
  }

  return await new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    if (highPriority) img.fetchPriority = 'high';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/**
 * Zero-Upload-During-Scroll Progressive WebGL2 Optical-Flow Atlas Controller:
 * - Downloads Sheet 0 + Bidirectional Optical Flow PNG first in parallel -> instant playable!
 * - Streams Sheets 1..N sequentially (2-way concurrent workers) using off-main-thread
 *   `createImageBitmap`, uploading each sheet ONCE into its pre-allocated TEXTURE_2D_ARRAY slice.
 * - During scrolling, ZERO texture uploads and ZERO video decoding ever happen -> 60/120fps silk!
 */
export class FlowAtlasController {
  private config: FlowAtlasManifest | null = null;
  private loadedSheets = new Set<number>();
  private flowLoaded = false;
  private disposed = false;

  get isReady(): boolean {
    return this.config !== null && this.loadedSheets.has(0);
  }

  get hasFlow(): boolean {
    return this.flowLoaded && Boolean(this.config?.flowUrl);
  }

  get manifest(): FlowAtlasManifest | null {
    return this.config;
  }

  get frameCount(): number {
    return this.config?.frameCount ?? 0;
  }

  get aspect(): number {
    if (!this.config || !this.config.height) return 16 / 9;
    return this.config.width / this.config.height;
  }

  get loadedSheetCount(): number {
    return this.loadedSheets.size;
  }

  get totalSheetCount(): number {
    return this.config?.sheets.length ?? 0;
  }

  get downloadProgress(): number {
    const total = this.totalSheetCount;
    return total > 0 ? this.loadedSheets.size / total : 0;
  }

  async load(config: FlowAtlasManifest, callbacks: FlowAtlasCallbacks): Promise<boolean> {
    if (this.disposed || !config.sheets.length) return false;
    this.config = config;
    this.loadedSheets.clear();
    this.flowLoaded = false;
    callbacks.onManifestReady(config);

    // 1. Fetch Sheet 0 + Bidirectional Optical Flow atlas in parallel for instant smooth opening!
    const [sheet0, flowImg] = await Promise.all([
      fetchDecodedImage(config.sheets[0]!, config.version, true),
      config.flowUrl ? fetchDecodedImage(config.flowUrl, config.version, true) : Promise.resolve(null),
    ]);

    if (this.disposed) {
      if (sheet0) closeDecoded(sheet0);
      if (flowImg) closeDecoded(flowImg);
      return false;
    }
    if (!sheet0) {
      if (flowImg) closeDecoded(flowImg);
      return false;
    }

    callbacks.onSheetLoaded(0, sheet0);
    closeDecoded(sheet0);
    this.loadedSheets.add(0);

    if (flowImg) {
      callbacks.onFlowLoaded(flowImg);
      closeDecoded(flowImg);
      this.flowLoaded = true;
    }

    // 2. Stream remaining sheets sequentially (2-way concurrent workers) so sheets load ahead of scroll
    if (config.sheets.length > 1) {
      let nextIdx = 1;
      const worker = async () => {
        while (!this.disposed && nextIdx < config.sheets.length) {
          const idx = nextIdx++;
          const bmp = await fetchDecodedImage(config.sheets[idx]!, config.version, false);
          if (this.disposed) {
            if (bmp) closeDecoded(bmp);
            return;
          }
          if (bmp) {
            callbacks.onSheetLoaded(idx, bmp);
            closeDecoded(bmp);
            this.loadedSheets.add(idx);
          }
        }
      };
      void Promise.all([worker(), worker()]);
    }

    return true;
  }

  sampleForProgress(t: number): FlowFrameQuery | null {
    if (!this.config || !this.loadedSheets.size) return null;
    const { cols, rows, frameCount } = this.config;
    const perSheet = cols * rows;
    const maxIdx = frameCount - 1;
    const desired = clamp(t, 0, 1) * maxIdx;

    const i0 = Math.floor(desired);
    const i1 = Math.min(maxIdx, i0 + 1);
    const s0 = Math.floor(i0 / perSheet);
    const s1 = Math.floor(i1 / perSheet);

    if (this.loadedSheets.has(s0) && this.loadedSheets.has(s1)) {
      return {
        frameFloat: desired,
        hasFlow: this.flowLoaded,
        canInterpolate: true,
      };
    }

    // Graceful nearest loaded sheet frame while background sheets finish streaming
    if (this.loadedSheets.has(s0)) {
      return {
        frameFloat: i0,
        hasFlow: false,
        canInterpolate: false,
      };
    }
    const targetIdx = Math.round(desired);
    for (let r = 1; r <= maxIdx; r++) {
      if (targetIdx - r >= 0 && this.loadedSheets.has(Math.floor((targetIdx - r) / perSheet))) {
        return { frameFloat: targetIdx - r, hasFlow: false, canInterpolate: false };
      }
      if (targetIdx + r <= maxIdx && this.loadedSheets.has(Math.floor((targetIdx + r) / perSheet))) {
        return { frameFloat: targetIdx + r, hasFlow: false, canInterpolate: false };
      }
    }
    return null;
  }

  dispose() {
    this.disposed = true;
    this.loadedSheets.clear();
    this.flowLoaded = false;
    this.config = null;
  }
}
