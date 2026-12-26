'use client';

import { useEffect, useRef } from 'react';
import {
  LinearFilter,
  LinearMipmapLinearFilter,
  NoColorSpace,
  PerspectiveCamera,
  SRGBColorSpace,
  Scene,
  Texture,
  Vector2,
  Vector4,
  WebGLRenderer,
} from 'three';
import { onFrame } from '@/components/shell/frameLoop';
import { getAllDiveTextureManifest } from '@/lib/summerAssets';
import { useDiveBridge } from './DiveBridgeContext';
import { createEnvironment, createSkyCloudDome } from './SkyCloudDome';
import { createOceanSurface } from './OceanSurface';
import { createBotanicalFlock } from './BotanicalFlock';
import { createCrownSplash } from './CrownSplash';
import { createUnderwaterField } from './UnderwaterField';
import { createRefractionPostPass } from './RefractionPostPass';
import { getQualityProfile } from './quality';
import { applyCameraPoseToThree, sampleTimeline } from './timeline';
import type { DiveFrame, DiveMode, DiveViewport, QualityProfile } from './types';

export interface SummerDiveCanvasProps {
  frame: React.RefObject<{ p: number; mode: DiveMode }>;
  onReady: () => void;
  onContextLost: () => void;
}

const manifest = getAllDiveTextureManifest().filter((asset) => asset.required);

async function decodePaint() {
  return Promise.all(
    manifest.map(async (spec) => {
      const image = new Image();
      image.decoding = 'async';
      image.src = spec.url;
      await image.decode();
      return { spec, image };
    }),
  );
}

type Paint = Awaited<ReturnType<typeof decodePaint>>;

function uploadSource(image: HTMLImageElement, maxSize: number) {
  const factor = maxSize / Math.max(image.naturalWidth, image.naturalHeight);
  if (factor >= 1) return image;
  const reduced = document.createElement('canvas');
  reduced.width = Math.max(1, Math.round(image.naturalWidth * factor));
  reduced.height = Math.max(1, Math.round(image.naturalHeight * factor));
  const ctx = reduced.getContext('2d');
  if (!ctx) throw new Error('Cannot downsample summer artwork');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, reduced.width, reduced.height);
  return reduced;
}

function createEngine(renderer: WebGLRenderer, paint: Paint, quality: QualityProfile) {
  const textures = new Map<string, Texture>();
  const scene = new Scene(),
    camera = new PerspectiveCamera();
  // The adapter only ever writes 'YXZ'. Three types the order as EulerOrder,
  // whereas the frozen timeline accepts the broader string parameter.
  const lens = camera as Parameters<typeof applyCameraPoseToThree>[0];
  for (const { image, spec } of paint) {
    const limit = quality.tier === 'mobile-lite' ? Math.min(1024, spec.mobileMaxWidth) : Infinity;
    const texture = new Texture(uploadSource(image, limit));
    texture.name = spec.id;
    texture.colorSpace = NoColorSpace;
    texture.premultiplyAlpha = true;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.magFilter = LinearFilter;
    texture.needsUpdate = true;
    textures.set(spec.id, texture);
    renderer.initTexture(texture);
  }
  const env = createEnvironment(textures);
  const floating = [new Vector4(), new Vector4()];
  const post = createRefractionPostPass();
  const layers = [
    createSkyCloudDome(scene, env),
    createBotanicalFlock(scene, env, textures, quality, floating),
    createOceanSurface(scene, env, textures, quality, floating),
    createCrownSplash(scene, env, quality),
    createUnderwaterField(scene, env, textures, quality),
    post,
  ];
  return {
    quality,
    resize(viewport: DiveViewport) {
      for (const layer of layers) layer.resize(viewport, quality);
    },
    warmup() {
      return post.warmup(renderer, scene, camera);
    },
    draw(f: DiveFrame) {
      applyCameraPoseToThree(
        lens,
        f.camera,
        f.viewport.aspect,
        f.pointerX * 0.043 * f.ambientWeight,
        f.pointerY * 0.032 * f.ambientWeight,
      );
      camera.updateMatrixWorld();
      for (const layer of layers) layer.update(f, camera);
      post.renderWithPost(renderer, scene, camera, f);
    },
    dispose() {
      for (const layer of layers) layer.dispose();
      textures.forEach((texture) => texture.dispose());
      textures.clear();
      scene.clear();
    },
  };
}

export default function SummerDiveCanvas({ frame, onReady, onContextLost }: SummerDiveCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const bridge = useDiveBridge();
  const callbacks = useRef({ onReady, onContextLost });
  useEffect(() => {
    callbacks.current = { onReady, onContextLost };
  }, [onReady, onContextLost]);
  useEffect(() => {
    const canvas = canvasRef.current!;
    const context = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      powerPreference: 'high-performance',
    });
    if (!context) {
      callbacks.current.onContextLost();
      return;
    }
    const renderer = new WebGLRenderer({ canvas, context, alpha: false, antialias: false });
    renderer.outputColorSpace = SRGBColorSpace;
    const fine = matchMedia('(pointer: fine)');
    const pointer = new Vector2(),
      target = new Vector2();
    let viewport: DiveViewport | undefined;
    let paint: Paint | undefined;
    let engine: ReturnType<typeof createEngine> | undefined;
    let stop: (() => void) | undefined;
    let disposed = false,
      failed = false,
      visible = false,
      ready = false,
      announced = false;
    let previous = 0,
      elapsed = 0;

    function pause() {
      stop?.();
      stop = undefined;
      previous = 0;
    }
    function fail(reason: unknown) {
      if (disposed || failed) return;
      failed = true;
      pause();
      if (reason instanceof Error) console.error('Summer Dive WebGL', reason);
      callbacks.current.onContextLost();
    }
    function lost(event: Event) {
      event.preventDefault();
      fail(event);
    }
    renderer.debug.onShaderError = (gl, program, vs, fs) => {
      fail(
        new Error(
          [gl.getProgramInfoLog(program), gl.getShaderInfoLog(vs), gl.getShaderInfoLog(fs)].join('\n'),
        ),
      );
    };
    function announce() {
      if (!announced && !failed) {
        announced = true;
        callbacks.current.onReady();
      }
    }
    function draw(now: number) {
      if (!engine || !viewport || !ready || failed || disposed) return;
      const reduced = frame.current.mode === 'reduced';
      const p = reduced ? 0 : frame.current.p;
      if (p >= 1) {
        canvas.style.opacity = '0';
        pause();
        announce();
        return;
      }
      const dt = previous ? Math.min(0.07, (now - previous) * 0.001) : 0;
      previous = now;
      elapsed += dt;
      pointer.lerp(target, 1 - Math.exp(-dt * 5.2));
      const input = !reduced && engine.quality.tier === 'desktop-high';
      const sample: DiveFrame = {
        ...sampleTimeline(p, viewport.aspect),
        viewport,
        quality: engine.quality,
        ambientTime: reduced ? 0 : elapsed,
        pointerX: input ? pointer.x : 0,
        pointerY: input ? pointer.y : 0,
      };
      try {
        engine.draw(sample);
        canvas.style.opacity = String(sample.underwater.canvasOpacity);
        announce();
      } catch (error) {
        fail(error);
      }
      if (reduced) pause();
    }
    function wake() {
      if (!ready || !visible || document.hidden || disposed || failed) {
        pause();
        return;
      }
      if (!stop) stop = onFrame(draw, 'draw');
    }
    function resize() {
      if (disposed || failed) return;
      const width = canvas.clientWidth,
        height = canvas.clientHeight;
      if (!width || !height) {
        pause();
        return;
      }
      const q = getQualityProfile(width, fine.matches);
      const dpr = Math.min(q.maxDpr, window.devicePixelRatio || 1);
      const changed =
        !viewport || viewport.width !== width || viewport.height !== height || viewport.dpr !== dpr;
      viewport = { width, height, dpr, aspect: width / height, isPortrait: width < height };
      if (changed) {
        renderer.setDrawingBufferSize(width, height, dpr);
      }
      if (!paint) return;
      try {
        if (engine?.quality !== q) {
          pause();
          ready = false;
          engine?.dispose();
          engine = createEngine(renderer, paint, q);
          engine.resize(viewport);
          engine.warmup();
          ready = true;
          if (frame.current.p >= 1 && frame.current.mode !== 'reduced') {
            canvas.style.opacity = '0';
            announce();
          }
          wake();
        } else {
          if (changed) engine.resize(viewport);
          wake();
        }
      } catch (error) {
        fail(error);
      }
    }
    function move(e: PointerEvent) {
      if (visible && e.pointerType === 'mouse' && fine.matches) {
        target.set((2 * e.clientX) / window.innerWidth - 1, 1 - (2 * e.clientY) / window.innerHeight);
      }
    }
    function leave() {
      target.set(0, 0);
    }
    const intersection = new IntersectionObserver(
      ([entry]) => {
        visible = !!entry?.isIntersecting && entry.intersectionRatio > 0;
        wake();
      },
      { threshold: [0, 0.0001] },
    );
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    intersection.observe(canvas);
    canvas.addEventListener('webglcontextlost', lost);
    document.addEventListener('visibilitychange', wake);
    fine.addEventListener('change', resize);
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', move, { passive: true });
    window.addEventListener('pointerleave', leave);
    window.addEventListener('scroll', wake, { passive: true });
    window.addEventListener('pageshow', wake);
    const unsubscribe = bridge.subscribe(wake);
    resize();
    decodePaint()
      .then((images) => {
        if (disposed || failed) return;
        paint = images;
        resize();
      })
      .catch(fail);
    return () => {
      disposed = true;
      pause();
      unsubscribe();
      observer.disconnect();
      intersection.disconnect();
      canvas.removeEventListener('webglcontextlost', lost);
      document.removeEventListener('visibilitychange', wake);
      fine.removeEventListener('change', resize);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerleave', leave);
      window.removeEventListener('scroll', wake);
      window.removeEventListener('pageshow', wake);
      const engineToDispose = engine;
      engine = undefined;
      paint = undefined;
      // Defer synchronous GPU buffer/context teardown past the 420ms bubble-burst animation
      // so leaving `/` never blocks the main thread mid-transition on Windows/mobile GPUs.
      window.setTimeout(() => {
        engineToDispose?.dispose();
        renderer.dispose();
      }, 480);
    };
  }, [frame, bridge]);
  return (
    <canvas
      aria-hidden="true"
      ref={canvasRef}
      className="absolute inset-0 h-full w-full"
      data-testid="corridor-webgl-container"
      style={{ opacity: 0 }}
    />
  );
}
