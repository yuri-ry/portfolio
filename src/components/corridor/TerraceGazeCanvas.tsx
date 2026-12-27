'use client';

import { useEffect, useRef } from 'react';
import { onFrame } from '@/components/shell/frameLoop';
import { withBasePath } from '@/lib/basePath';
import type { DiveMode } from './types';
import { TERRACE_ANCHORS, sampleTerraceTimeline } from './terraceTimeline';
import { TerraceSequenceController } from './terraceSequence';

export interface TerraceGazeCanvasProps {
  frame: React.MutableRefObject<{ p: number; mode: DiveMode }>;
  onReady: () => void;
  onContextLost: () => void;
}

// Keep the varying precision identical on WebGL1 devices without fragment highp.
const PRECISION = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
`;

const VERT_SRC = `${PRECISION}
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = vec2(aPos.x, -aPos.y) * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FRAG_SRC = `${PRECISION}
varying vec2 vUv;
uniform sampler2D uTex1, uTex2, uTex3, uSeqTex;
uniform float uHasSeq, uTime, uAspect, uP;
uniform vec4 uKf1, uKf2, uKf3, uKf4; // top-left focus, zoom, opacity
uniform float uTurnShimmer, uPortalOpen, uPortalRefraction, uPupilGlow;
uniform float uGodRays, uRisingBubbles, uGalleryColorMatch, uStageAlpha;

const float ASPECT = ${TERRACE_ANCHORS.imageAspect};
const float PUPIL = ${TERRACE_ANCHORS.kf3PupilRadius};
const float IRIS = ${TERRACE_ANCHORS.kf3IrisRadius};
const vec2 METRIC = vec2(ASPECT, 1.0);
const vec3 OCEAN = vec3(13.0, 110.0, 168.0) / 255.0;
const vec3 SUN = vec3(1.0, 0.84, 0.57);
const vec3 FOAM = vec3(0.62, 0.93, 1.0);

float hash21(vec2 p) {
  vec3 h = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973));
  h += dot(h, h.yzx + 19.19);
  return fract((h.x + h.y) * h.z);
}

// All distances are in covered image heights, independent of device orientation.
vec2 coverUv(vec2 q, vec2 focus, float zoom) {
  vec2 halfSpan = 0.5 * vec2(uAspect, 1.0) / (max(1.0, uAspect / ASPECT) * METRIC * zoom);
  return clamp(focus, halfSpan, 1.0 - halfSpan) + q / (METRIC * zoom);
}

vec3 illuminate(vec3 base, vec3 light) {
  return base + (1.0 - base) * light;
}

// A shallow, symmetric rack of focus. Never blur across the optical axis.
vec3 dollySample(sampler2D tex, vec2 uv, vec2 delta) {
  vec3 c = texture2D(tex, uv).rgb;
  if (dot(delta, delta) > 0.0000001) {
    c = 0.5 * c + 0.25 * (texture2D(tex, uv + delta).rgb + texture2D(tex, uv - delta).rgb);
  }
  return c;
}

float motes(vec2 q, float t) {
  vec2 grid = q * 6.0 + vec2(-0.15, 0.09) * t;
  vec2 id = floor(grid);
  float seed = hash21(id);
  vec2 drift = vec2(sin(6.28 * seed + t * 0.63), cos(id.x + t * 0.48));
  vec2 d = fract(grid) - 0.5 - 0.23 * drift;
  float glow = 1.0 - smoothstep(0.0, 0.009 + 0.021 * seed, length(d));
  return glow * smoothstep(0.42, 0.85, seed) * (0.52 + 0.34 * sin(t * 1.31 + seed * 31.0));
}

vec3 terrace(vec2 q) {
  vec2 uv = coverUv(q, uKf1.xy, uKf1.z);
  float sea = smoothstep(0.451, 0.485, uv.y) * (1.0 - smoothstep(0.63, 0.721, uv.y))
    * smoothstep(0.38, 0.47, uv.x) * smoothstep(0.055, 0.074, abs(uv.x - 0.625));
  vec2 ripples = uv * vec2(89.0, 295.0);
  float wind = sin(ripples.y + sin(ripples.x * 0.41 + uTime) + uTime * 1.52);
  vec2 live = uv + vec2(0.00042, 0.00027) * wind * sea;
  vec3 c = dollySample(uTex1, live, (uv - uKf1.xy) * uTurnShimmer * 0.024);
  // Break up the painted reflections without bending the figure or railing.
  float spark = hash21(floor(ripples));
  float flash = smoothstep(0.74, 1.0, sin(38.0 * spark + uTime * 2.74 + wind));
  float glitter = sea * flash * smoothstep(0.52, 0.89, spark)
    * smoothstep(0.12, 0.44, c.b - c.r) * (0.18 + 0.46 * smoothstep(0.69, 0.96, uv.x));
  vec2 sun = (uv - vec2(0.99, 0.0)) * METRIC;
  float haze = (0.18 + 0.03 * sin(uTime * 0.83)) / (1.0 + 9.0 * dot(sun, sun));
  return illuminate(c, SUN * haze + vec3(1.0, 0.96, 0.79) * glitter);
}

vec3 turnback(vec2 q) {
  vec2 uv = coverUv(q, uKf2.xy, uKf2.z);
  float falloff = smoothstep(0.09, 0.64, length(q));
  float blur = 0.015 * uTurnShimmer + 0.038 * smoothstep(0.49, 0.6, uP);
  vec3 c = dollySample(uTex2, uv, (uv - uKf2.xy) * blur * falloff);
  float rim = 1.0 - smoothstep(0.0, 0.22, abs(uv.x + 0.19 * uv.y - 0.56));
  float breath = 0.054 + 0.019 * sin(uTime * 1.13 + uv.y * 5.0);
  return illuminate(c, SUN * rim * breath * (1.0 - smoothstep(0.46, 0.55, uP)));
}

vec3 daylight(vec2 q) {
  vec3 c = vec3(0.0);
  if (uKf1.w > 0.0) c = terrace(q);
  if (uKf2.w > 0.0) {
    // The incoming hair and shoulder occlude the departing silhouette
    // together, while the distant coast takes longer to come into focus.
    vec2 axis = vUv - vec2(0.54, 0.43);
    float x = length(vec2(axis.x + 0.08 * axis.y, axis.y * 0.37));
    // A tall crop contains little background. Carry the face across as
    // one plane instead of exposing a narrow strip down its center.
    float portrait = 1.0 - smoothstep(0.7, 1.4, uAspect);
    x = mix(x, 0.21 + 0.19 * x, portrait);
    float edge = (1.0 - uKf1.w) * 0.98 - 0.17;
    float softness = 0.15 + 0.08 * portrait;
    float reveal = 1.0 - smoothstep(edge - softness, edge + softness, x);
    c = mix(c, turnback(q), reveal);
    c = illuminate(c, SUN * uTurnShimmer * (0.07 + 0.32 * (1.0 - smoothstep(0.0, 0.32, abs(x - edge)))));
  }
  if (uP < 0.49) {
    float air = motes(q / uKf1.z, uTime) * (1.0 - smoothstep(0.30, 0.49, uP));
    c = illuminate(c, SUN * air);
  }
  return c;
}

// Replace detail from the pupil out. The macro can initially occupy less
// than one viewport. Only admit pixels inside its actual photographic bounds.
float macroMask(vec2 uv) {
  vec2 d = (uv - uKf3.xy) * vec2(1.0, 1.32);
  float finish = smoothstep(0.78, 1.13, uKf3.z);
  float front = uKf3.w * 1.07 - 0.11;
  float mask = 1.0 - smoothstep(front - 0.11, front + 0.11, length(d));
  // Round off the inset until its bounds extend beyond the frame.
  float outer = mix(0.49, 0.96, finish);
  float oval = 1.0 - smoothstep(outer - 0.24, outer, length(d));
  vec2 margin = min(uv, 1.0 - uv);
  return mask * oval * smoothstep(0.0, mix(0.21, 0.025, finish), min(margin.x, margin.y));
}

vec3 eye(vec2 q, float radius) {
  vec2 delta = q / uKf3.z;
  if (uPortalOpen > 0.0) {
    // Push the pupil boundary out while compressing the nearby iris fibers.
    float r = length(q);
    float lift = radius - PUPIL * uKf3.z;
    float stretch = 1.0 - smoothstep(0.0, IRIS * uKf3.z, max(0.0, r - radius));
    delta *= max(0.0, 1.0 - lift * stretch / max(r, 0.0001));
  }
  vec3 light = vec3(0.0);
  if (uPupilGlow > 0.0 && length(delta) < PUPIL) {
    vec2 local = delta / PUPIL;
    float arc = length(local + vec2(0.29, 0.48));
    float wave = arc * 18.0 + sin(delta.x * 44.0 + uTime) - uTime * 1.75;
    float film = uPupilGlow * (1.0 - smoothstep(0.78, 1.0, length(local)));
    delta += film * sin(wave) * vec2(0.0007, 0.0012);
    float glint = smoothstep(0.87, 1.0, cos(wave)) * smoothstep(0.18, 0.85, arc);
    light = mix(FOAM, SUN, 0.52 + 0.45 * local.x) * film * (0.04 + glint * 0.28);
  }
  vec3 c = texture2D(uTex3, uKf3.xy + delta / METRIC).rgb;
  // Match the portrait's softer exposure at the moving edge of the inset.
  float skin = smoothstep(IRIS, 0.41, length(delta));
  c *= 1.0 - vec3(0.105, 0.155, 0.13) * skin * (1.0 - smoothstep(0.625, 0.68, uP));
  return illuminate(c, light);
}

// Two counter-moving, domain-warped wave fields. Narrow folds collect light.
float caustic(vec2 p, float t) {
  p += 0.68 * sin(p.yx * 1.27 + vec2(t, -t));
  float fold = sin(p.x + t) + sin(p.y - t) + 0.62 * cos(p.x + p.y * 0.81);
  return 1.0 - smoothstep(0.0, 0.19, abs(fold));
}

float shafts(vec2 uv) {
  float depth = uv.y + 0.32;
  float a = (uv.x - 0.23) / depth;
  float phase = a * 24.0 + 1.6 * sin(a * 9.0 + uTime * 0.32);
  float streak = 0.5 + 0.5 * sin(phase + uTime * 0.27);
  float veil = 0.5 + 0.5 * sin(phase * 0.41 - uTime * 0.23);
  return (0.16 * streak * streak + 0.12 * veil) * exp(-2.7 * uv.y - 1.4 * a * a);
}

float bubbles(vec2 q) {
  float light = 0.0;
  for (int i = 0; i < 3; ++i) {
    float layer = float(i);
    float density = 19.0 - 6.0 * layer;
    vec2 grid = q * density;
    grid.y += uTime * (0.49 + 0.17 * layer) + 4.0 * uPortalOpen + layer * 7.0;
    vec2 id = floor(grid);
    float seed = hash21(id);
    if (seed > 0.76) {
      vec2 d = fract(grid) - 0.5;
      d.x += 0.15 * sin(uTime * 1.09 + seed * 61.0);
      d += 0.36 * (vec2(hash21(id + 3.1), hash21(id + 7.5)) - 0.5);
      d /= 0.036 + 0.053 * hash21(id + 11.7);
      float rim = 1.0 - smoothstep(0.0, 0.36, abs(length(d) - 0.84));
      float spec = 1.0 - smoothstep(0.0, 0.45, length(d + vec2(0.34, 0.49)));
      light += (0.39 * rim + 0.95 * spec) * (0.29 + 0.18 * layer);
    }
  }
  return min(light, 1.0);
}

// Pure procedural first-version sunlit deep ocean (no static bubble backdrop)
// matching #0d6ea8 gallery depth seamlessly with live surface shimmer & caustics.
vec3 samplePureOcean(vec2 uv, float depthShift) {
  float y = clamp(uv.y + depthShift, 0.0, 1.0);
  vec3 shallow = vec3(0.11, 0.69, 0.85);
  vec3 mid = OCEAN; // exact #0d6ea8 match with #gallery
  vec3 deep = vec3(0.032, 0.298, 0.486);
  vec3 waterCol = mix(shallow, mid, smoothstep(0.0, 0.56, y));
  waterCol = mix(waterCol, deep, smoothstep(0.54, 1.08, y));

  // Overhead translucent water surface & Snell sunlit window shimmer
  float surfWave =
    0.5 +
    0.32 * sin(uv.x * 24.0 + uTime * 1.15 + sin(uv.y * 18.0 - uTime * 0.85)) +
    0.18 * cos(uv.x * 43.0 - uTime * 1.55);
  float surfaceBand = (1.0 - smoothstep(0.0, 0.24, y));
  vec2 sunWin = vec2((uv.x - 0.32) * 1.45, y * 2.8);
  float snellWindow = exp(-2.4 * dot(sunWin, sunWin));
  waterCol = illuminate(waterCol, mix(FOAM, SUN, 0.58) * snellWindow * (0.28 + 0.14 * surfWave));
  waterCol = illuminate(waterCol, FOAM * surfaceBand * surfWave * 0.18);

  // Dual-layer animated underwater caustics web
  vec2 wCoord = uv * METRIC;
  float c1 = caustic(wCoord * 15.0 + vec2(0.0, depthShift * 4.0), uTime * 0.58);
  float c2 = caustic(wCoord.yx * 24.0 + 3.7, -uTime * 0.43);
  float causticField = (0.11 * c1 + 0.065 * c2) * (1.0 - smoothstep(0.45, 1.02, y));
  waterCol = illuminate(waterCol, mix(FOAM, SUN, 0.22) * causticField * (0.55 + 0.45 * uGodRays));
  return waterCol;
}

vec3 underwater(vec2 q, float radius) {
  vec2 uv = coverUv(q, uKf4.xy, uKf4.z);
  vec2 wave = sin(uv.yx * vec2(16.0, 12.0) + vec2(1.13, -0.89) * uTime);
  uv += wave * 0.0022;
  // Gentle downward dive feeling as the camera descends through the pupil into the ocean
  float depthShift = mix(-0.08, 0.18, smoothstep(0.72, 0.94, uP));
  vec3 c;
  if (uPortalRefraction > 0.0) {
    // Snell's law through a spherical air/water interface with gentle prism edge dispersion
    float rho = length(q) / radius;
    vec2 xy = q * (0.96 / (radius * max(1.0, rho)));
    vec3 normal = vec3(xy, sqrt(max(0.0, 1.0 - dot(xy, xy))));
    vec3 ray = refract(vec3(0.0, 0.0, -1.0), normal, 1.0 / 1.333);
    vec2 bend = ray.xy / (-ray.z * METRIC) * uPortalRefraction;
    uv += bend * min(0.42 * radius, 0.22) * normal.z;
    vec2 prism = bend * 0.008 * smoothstep(0.68, 1.0, rho);
    c.r = samplePureOcean(uv - prism, depthShift).r;
    c.g = samplePureOcean(uv, depthShift).g;
    c.b = samplePureOcean(uv + prism, depthShift).b;
  } else {
    c = samplePureOcean(uv, depthShift);
  }
  // Volumetric Tyndall sunlight shafts + 3-layer rising micro-bubbles
  float light = shafts(uv) * (0.45 + 0.85 * uGodRays);
  light += bubbles(q) * (0.25 + 0.95 * uRisingBubbles);
  return illuminate(c, FOAM * light);
}

void main() {
  vec2 halfView = 0.5 * vec2(uAspect, 1.0) / max(1.0, uAspect / ASPECT);
  vec2 q = (2.0 * vUv - 1.0) * halfView;
  float start = PUPIL * uKf3.z;
  float radius = mix(start, length(halfView) + 0.065, uPortalOpen * uPortalOpen);
  float d = length(q) - radius;
  float width = mix(0.006, 0.027, uPortalOpen);
  float mask = (1.0 - smoothstep(-width, width, d)) * uKf4.w;
  vec3 color = OCEAN;
  if (uHasSeq > 0.5 && uP < 0.73) {
    vec2 focus = mix(uKf1.xy, uKf2.xy, smoothstep(0.22, 0.46, uP));
    focus = mix(focus, uKf3.xy, smoothstep(0.52, 0.72, uP));
    vec2 uv = coverUv(q, focus, mix(1.0, uKf3.z, smoothstep(0.66, 0.72, uP)));
    color = texture2D(uSeqTex, uv).rgb;
    if (uP > 0.68) color = mix(color, eye(q, radius), smoothstep(0.68, 0.72, uP));
  } else {
    if (uKf1.w > 0.0 || uKf2.w > 0.0) color = daylight(q);
    if (uKf3.w > 0.0 && mask < 1.0) {
      float weight = 1.0;
      if (uKf2.w > 0.0) weight = macroMask(uKf3.xy + q / (METRIC * uKf3.z));
      color = mix(color, eye(q, radius), weight);
    }
  }
  if (uKf4.w > 0.0 && uGalleryColorMatch < 1.0) {
    if (mask > 0.0) color = mix(color, underwater(q, radius), mask);
    float edge = 1.0 - smoothstep(0.0, width * 1.5, abs(d));
    float glint = 0.5 + 0.5 * sin(dot(q, vec2(12.0, 9.0)) + uTime * 1.21);
    vec3 tint = mix(FOAM, SUN, smoothstep(-width, width, d));
    color = illuminate(color, tint * edge * uPortalRefraction * (0.16 + 0.24 * glint));
  }
  gl_FragColor = vec4(mix(color, OCEAN, uGalleryColorMatch), uStageAlpha);
}
`;

function compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function createPlaceholderTexture(gl: WebGLRenderingContext, rgba: [number, number, number, number]) {
  const tex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(rgba));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return tex;
}

function uploadImageTexture(
  gl: WebGLRenderingContext,
  tex: WebGLTexture,
  img: HTMLImageElement,
) {
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
}

export default function TerraceGazeCanvas({
  frame,
  onReady,
  onContextLost,
}: TerraceGazeCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext('webgl', {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
      premultipliedAlpha: false,
    });
    if (!gl) {
      onContextLost();
      return;
    }

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      onContextLost();
      return;
    }

    const program = gl.createProgram()!;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      onContextLost();
      return;
    }

    gl.useProgram(program);
    // One opaque-coverage quad outputs straight alpha. Compositing it here
    // as well as in the browser would square alpha and darken the handoff.
    gl.disable(gl.BLEND);

    const quadBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW,
    );
    const aPos = gl.getAttribLocation(program, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    // 3 locked keyframe textures + 1 optional sequence frame texture
    const textures = [
      createPlaceholderTexture(gl, [34, 134, 212, 255]),
      createPlaceholderTexture(gl, [48, 148, 206, 255]),
      createPlaceholderTexture(gl, [28, 108, 168, 255]),
    ];
    const seqTex = createPlaceholderTexture(gl, [34, 134, 212, 255]);

    const u = {
      uTex1: gl.getUniformLocation(program, 'uTex1'),
      uTex2: gl.getUniformLocation(program, 'uTex2'),
      uTex3: gl.getUniformLocation(program, 'uTex3'),
      uSeqTex: gl.getUniformLocation(program, 'uSeqTex'),
      uHasSeq: gl.getUniformLocation(program, 'uHasSeq'),
      uTime: gl.getUniformLocation(program, 'uTime'),
      uAspect: gl.getUniformLocation(program, 'uAspect'),
      uP: gl.getUniformLocation(program, 'uP'),
      uKf1: gl.getUniformLocation(program, 'uKf1'),
      uKf2: gl.getUniformLocation(program, 'uKf2'),
      uTurnShimmer: gl.getUniformLocation(program, 'uTurnShimmer'),
      uKf3: gl.getUniformLocation(program, 'uKf3'),
      uPortalOpen: gl.getUniformLocation(program, 'uPortalOpen'),
      uPortalRefraction: gl.getUniformLocation(program, 'uPortalRefraction'),
      uPupilGlow: gl.getUniformLocation(program, 'uPupilGlow'),
      uKf4: gl.getUniformLocation(program, 'uKf4'),
      uGodRays: gl.getUniformLocation(program, 'uGodRays'),
      uRisingBubbles: gl.getUniformLocation(program, 'uRisingBubbles'),
      uGalleryColorMatch: gl.getUniformLocation(program, 'uGalleryColorMatch'),
      uStageAlpha: gl.getUniformLocation(program, 'uStageAlpha'),
    };

    gl.uniform1i(u.uTex1, 0);
    gl.uniform1i(u.uTex2, 1);
    gl.uniform1i(u.uTex3, 2);
    gl.uniform1i(u.uSeqTex, 3);

    let disposed = false;
    let signaledReady = false;
    let loaded = 0;
    let lastSeqIdx = -1;
    const sequence = new TerraceSequenceController();
    void sequence.probe();

    const urls = [
      withBasePath('/art/terrace-gaze/kf-01-terrace.webp'),
      withBasePath('/art/terrace-gaze/kf-02-turnback.webp'),
      withBasePath('/art/terrace-gaze/kf-03-eye-macro.webp'),
    ];

    urls.forEach((src, i) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        if (disposed) return;
        gl.activeTexture(gl.TEXTURE0 + i);
        uploadImageTexture(gl, textures[i]!, img);
        loaded++;
      };
      img.onerror = () => {
        if (!disposed) onContextLost();
      };
      img.src = src;
    });

    let width = 1;
    let height = 1;
    const resize = () => {
      if (disposed) return;
      const rect = canvas.getBoundingClientRect();
      // Bound fragment cost on high-DPI screens. One full-screen triangle pair
      // needs no MSAA, and the plates themselves are at most 1672px wide.
      const pixelBudget = rect.width < 768 ? 950_000 : 2_100_000;
      const dpr = Math.min(
        window.devicePixelRatio || 1,
        2,
        Math.sqrt(pixelBudget / Math.max(1, rect.width * rect.height)),
      );
      const nextW = Math.max(1, Math.round(rect.width * dpr));
      const nextH = Math.max(1, Math.round(rect.height * dpr));
      if (nextW !== width || nextH !== height) {
        width = nextW;
        height = nextH;
        canvas.width = width;
        canvas.height = height;
        gl.viewport(0, 0, width, height);
      }
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const handleLost = (e: Event) => {
      e.preventDefault();
      if (!disposed) onContextLost();
    };
    canvas.addEventListener('webglcontextlost', handleLost, false);

    let cleared = false;
    const startTime = performance.now();
    const stopLoop = onFrame((now) => {
      if (disposed) return;
      const p = frame.current.p;
      if (loaded !== textures.length) return;
      if (p >= 0.992) {
        if (cleared) return;
        cleared = true;
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        return;
      }

      cleared = false;
      const aspect = width / height;
      const s = sampleTerraceTimeline(p, aspect);
      const elapsed = ((now - startTime) * 0.001) % 628.3185;

      // The three plates stay resident on units 0..2. Video only changes unit 3.
      // Optional true AI video sequence frame upload when available
      let hasSeq = 0;
      if (sequence.isReady && p < 0.73) {
        const hit = sequence.getFrameForProgress(s.sequenceProgress);
        if (hit) {
          hasSeq = 1;
          gl.activeTexture(gl.TEXTURE3);
          if (hit.index !== lastSeqIdx) {
            uploadImageTexture(gl, seqTex, hit.image);
            lastSeqIdx = hit.index;
          } else {
            gl.bindTexture(gl.TEXTURE_2D, seqTex);
          }
        }
      }

      gl.useProgram(program);
      gl.uniform1f(u.uHasSeq, hasSeq);
      gl.uniform1f(u.uTime, elapsed);
      gl.uniform1f(u.uAspect, aspect);
      gl.uniform1f(u.uP, p);

      gl.uniform4f(u.uKf1, s.kf1Focus.x, s.kf1Focus.y, s.kf1Zoom, s.kf1Opacity);

      gl.uniform4f(u.uKf2, s.kf2Focus.x, s.kf2Focus.y, s.kf2Zoom, s.kf2Opacity);
      gl.uniform1f(u.uTurnShimmer, s.turnbackShimmer);

      gl.uniform4f(u.uKf3, s.kf3Focus.x, s.kf3Focus.y, s.kf3Zoom, s.kf3Opacity);

      gl.uniform1f(u.uPortalOpen, s.portalOpen);
      gl.uniform1f(u.uPortalRefraction, s.portalRefraction);
      gl.uniform1f(u.uPupilGlow, s.pupilGlow);

      gl.uniform4f(u.uKf4, s.kf4Focus.x, s.kf4Focus.y, s.kf4Zoom, s.kf4Opacity);
      gl.uniform1f(u.uGodRays, s.underwaterGodRays);
      gl.uniform1f(u.uRisingBubbles, s.risingBubbles);

      gl.uniform1f(u.uGalleryColorMatch, s.galleryColorMatch);
      gl.uniform1f(u.uStageAlpha, s.stageAlpha);

      gl.drawArrays(gl.TRIANGLES, 0, 6);
      if (!signaledReady) {
        signaledReady = true;
        onReady();
      }
    }, 'draw');

    return () => {
      disposed = true;
      stopLoop();
      ro.disconnect();
      canvas.removeEventListener('webglcontextlost', handleLost);
      sequence.dispose();
      textures.forEach((t) => gl.deleteTexture(t));
      gl.deleteTexture(seqTex);
      gl.deleteBuffer(quadBuf);
      gl.deleteProgram(program);
    };
  }, [frame, onContextLost, onReady]);

  return (
    <canvas
      ref={canvasRef}
      data-testid="terrace-gaze-canvas"
      className="h-full w-full block"
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
    />
  );
}
