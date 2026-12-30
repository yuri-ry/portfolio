'use client';

import { useEffect, useRef } from 'react';
import { onFrame } from '@/components/shell/frameLoop';
import { withBasePath } from '@/lib/basePath';
import type { DiveMode } from './types';
import {
  TERRACE_ANCHORS,
  TERRACE_ATMOSPHERES,
  sampleTerraceTimeline,
  type TerraceTimeTheme,
} from './terraceTimeline';
import { smooth } from './timeline';
import {
  BUBBLE_VERTICES,
  CANOPY_VERTICES,
  PARTICLE_FRAG,
  PARTICLE_VERT,
  QUAD,
  particleVertices,
} from './terraceParticles';
import {
  FlowAtlasController,
  type DecodedImageSource,
  type FlowAtlasManifest,
} from './flowAtlas';

export interface TerraceGazeCanvasProps {
  frame: React.MutableRefObject<{ p: number; mode: DiveMode }>;
  timeTheme: TerraceTimeTheme;
  onReady: () => void;
  onContextLost: () => void;
}

interface V11TerraceManifest {
  version: number;
  enabled?: boolean;
  desktopFlowAtlas?: FlowAtlasManifest;
  mobileAtlas?: FlowAtlasManifest;
}

const VERT_SRC = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = vec2(aPos.x, -aPos.y) * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FRAG_SRC = `#version 300 es
precision highp float;
precision highp sampler2DArray;

in vec2 vUv;
out vec4 outColor;

uniform sampler2D uTex1, uTex2, uTex3, uTexHair, uTexBg, uFlow;
uniform sampler2DArray uSheets;
uniform float uMaxUv[96];

uniform float uSeqToEyeBlend, uSequenceProgress, uHasSeq;
uniform float uIsMobileAtlas, uTileAspect;
uniform float uFrameFloat, uFrameCount, uUseFlow;
uniform vec2 uSheetGrid, uFlowGrid;

uniform vec3 uSunColor, uAmbientTint, uThemeWeights;
uniform float uCurtainLive, uHairLive, uOceanLive, uCanopyLive, uStarBoost;
uniform float uTime, uAspect, uP;
uniform vec4 uKf1, uKf2, uKf3, uKf4;
uniform float uTurnShimmer, uEyePlungeZoom, uUnderwaterReveal, uPortalRefraction, uPupilGlow;
uniform float uGodRays, uSmallBubbles, uStageAlpha;

const float ASPECT = ${TERRACE_ANCHORS.imageAspect};
const float PUPIL = ${TERRACE_ANCHORS.kf3PupilRadius};
const vec2 METRIC = vec2(ASPECT, 1.0);
const vec3 FOAM = vec3(0.68, 0.95, 1.0);

float hash21(vec2 p) {
  vec3 h = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973));
  h += dot(h, h.yzx + 19.19);
  return fract((h.x + h.y) * h.z);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm2(vec2 p) {
  float a = vnoise(p);
  float b = vnoise(p * 2.07 + vec2(5.2, 1.3));
  float c = vnoise(p * 4.19 + vec2(-2.7, 8.4));
  return 0.56 * a + 0.30 * b + 0.14 * c;
}

vec2 coverUv(vec2 q, vec2 focus, float zoom) {
  vec2 halfSpan = 0.5 * vec2(uAspect, 1.0) / (max(1.0, uAspect / ASPECT) * METRIC * zoom);
  return clamp(focus, halfSpan, 1.0 - halfSpan) + q / (METRIC * zoom);
}

// Pixel-exact cover UV for the dedicated 9:19.5 (0.50 aspect) mobile portrait sprite atlas
vec2 atlasCoverUv(vec2 vuv, float tileAspect) {
  vec2 d = vuv - 0.5;
  if (uAspect > tileAspect) {
    d.y *= tileAspect / max(0.001, uAspect);
  } else {
    d.x *= uAspect / max(0.001, tileAspect);
  }
  return clamp(d + 0.5, 0.001, 0.999);
}

vec3 illuminate(vec3 base, vec3 light) {
  return base + (1.0 - base) * light;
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

float boxMask(vec2 uv, vec2 center, vec2 extent, float feather) {
  vec2 d = abs(uv - center) - extent;
  return 1.0 - smoothstep(0.0, feather, max(d.x, d.y));
}

float clothKey(vec3 c) {
  float hi = max(c.r, max(c.g, c.b));
  float sat = (hi - min(c.r, min(c.g, c.b))) / max(hi, 0.001);
  return smoothstep(0.46, 0.58, dot(c, vec3(0.2126, 0.7152, 0.0722)))
    * (1.0 - smoothstep(0.24, 0.35, sat));
}

vec3 sampleSheetFrame(float idx, vec2 tileUv) {
  float perSheet = max(1.0, uSheetGrid.x * uSheetGrid.y);
  float sheet = floor(idx / perSheet);
  float local = mod(idx, perSheet);
  float col = mod(local, uSheetGrid.x);
  float row = floor(local / uSheetGrid.x);
  vec2 uv = (vec2(col, row) + clamp(tileUv, 0.0015, 0.9985)) / uSheetGrid;
  return texture(uSheets, vec3(uv, sheet)).rgb;
}

vec4 sampleFlowPair(int idx, vec2 tileUv) {
  int safeIdx = clamp(idx, 0, 95);
  float fi = float(safeIdx);
  float col = mod(fi, uFlowGrid.x);
  float row = floor(fi / uFlowGrid.x);
  vec2 uv = (vec2(col, row) + clamp(tileUv, 0.015, 0.985)) / uFlowGrid;
  vec4 raw = texture(uFlow, uv);
  return (raw - (128.0 / 255.0)) * (255.0 / 127.0) * uMaxUv[safeIdx];
}

// True GPU Bidirectional Optical-Flow Continuous Frame Synthesis (60/120fps, 0.0% frozen frames!)
vec3 sampleFlowSequence(vec2 tileUv) {
  float maxI = max(1.0, uFrameCount - 1.0);
  float f = clamp(uFrameFloat, 0.0, maxI);
  float i0 = floor(f);
  float i1 = min(maxI, i0 + 1.0);
  float frac = f - i0;

  vec3 col;
  vec2 sharpUv = tileUv;
  float sharpIdx = floor(f + 0.5);
  vec3 sharpRef;

  if (uUseFlow < 0.5 || frac < 0.0005 || i0 == i1) {
    col = sampleSheetFrame(sharpIdx, tileUv);
    sharpRef = col;
  } else {
    vec4 fl = sampleFlowPair(int(i0 + 0.5), tileUv);
    vec2 fwd = fl.xy;
    vec2 bwd = fl.zw;
    // Occlusion-aware forward-backward consistency suppresses edge ghosting cleanly
    float inconsist = length(fwd + bwd) / max(0.004, length(fwd) + length(bwd));
    float flowScale = 1.0 - 0.35 * smoothstep(0.35, 0.95, inconsist);
    vec2 uv0 = tileUv - fwd * (frac * flowScale);
    vec2 uv1 = tileUv - bwd * ((1.0 - frac) * flowScale);
    vec3 c0 = sampleSheetFrame(i0, uv0);
    vec3 c1 = sampleSheetFrame(i1, uv1);
    float w = smoothstep(0.0, 1.0, frac);
    col = mix(c0, c1, w);
    if (frac < 0.5) {
      sharpUv = uv0;
      sharpIdx = i0;
      sharpRef = c0;
    } else {
      sharpUv = uv1;
      sharpIdx = i1;
      sharpRef = c1;
    }
  }

  // Phase-aligned adaptive CAS sharpening (zero temporal shift, restores crisp hair, foliage & eyelashes on BOTH desktop and mobile!)
  vec2 px = uIsMobileAtlas > 0.5 ? vec2(1.0 / 450.0, 1.0 / 900.0) : vec2(1.0 / 1440.0, 1.0 / 810.0);
  vec3 nL = sampleSheetFrame(sharpIdx, sharpUv - vec2(px.x, 0.0));
  vec3 nR = sampleSheetFrame(sharpIdx, sharpUv + vec2(px.x, 0.0));
  vec3 nU = sampleSheetFrame(sharpIdx, sharpUv - vec2(0.0, px.y));
  vec3 nD = sampleSheetFrame(sharpIdx, sharpUv + vec2(0.0, px.y));
  vec3 nb = 0.25 * (nL + nR + nU + nD);
  // Adaptive ringing clamp (FidelityFX CAS style: boosts detail without white halos on high-contrast edges)
  vec3 minC = min(sharpRef, min(min(nL, nR), min(nU, nD)));
  vec3 maxC = max(sharpRef, max(max(nL, nR), max(nU, nD)));
  float sharpGain = uIsMobileAtlas > 0.5 ? 0.42 : 0.48;
  vec3 sharpened = clamp(col + sharpGain * (sharpRef - nb), minC * 0.94, min(vec3(1.0), maxC * 1.05));
  col = mix(col, sharpened, 0.92);

  // Restore Seedance VAE contrast, sunlit brightness & vibrance drop (f=0 -> f=28+) so frames 1..N match Frame 0's bright crisp look!
  // Smoothly ramps in after frame 0 (0.0 -> 0.05) and tapers gracefully before close-up skin/eye (0.58 -> 0.92).
  float gradeAmt = smoothstep(0.0, 0.055, uSequenceProgress) * (1.0 - 0.72 * smoothstep(0.58, 0.92, uSequenceProgress));
  if (gradeAmt > 0.001) {
    // 1. Bright sunlit gamma & highlight lift (eliminates dull/dark mid-scroll tone)
    vec3 lifted = pow(max(col, vec3(0.0001)), vec3(0.925)) + vec3(0.012, 0.014, 0.016);
    // 2. Match Frame 0 punchy contrast (std 51 -> 55.5)
    lifted = (lifted - 0.47) * 1.075 + 0.485;
    // 3. Skin-safe vibrance boost (restores turquoise sea, blue sky & pink bougainvillea without reddening skin!)
    float luma = dot(lifted, vec3(0.2126, 0.7152, 0.0722));
    float skinLike = smoothstep(0.04, 0.16, lifted.r - lifted.b) * smoothstep(0.32, 0.55, luma) * (1.0 - smoothstep(0.22, 0.42, lifted.r - lifted.g));
    float satBoost = mix(1.13, 1.02, skinLike);
    lifted = mix(vec3(luma), lifted, satBoost);
    col = clamp(mix(col, clamp(lifted, 0.0, 1.0), gradeAmt), 0.0, 1.0);
  }
  return col;
}

float seaMask(vec2 uv, vec3 c) {
  float slope = mix(0.66, 0.84, smoothstep(0.32, 0.92, uv.x));
  slope = min(slope, 0.492 + 0.342 * uv.x);
  float sea = smoothstep(0.494, 0.512, uv.y) * (1.0 - smoothstep(slope - 0.024, slope, uv.y))
    * smoothstep(0.315, 0.39, uv.x) * smoothstep(0.065, 0.16, c.b - c.r)
    * smoothstep(0.20, 0.34, c.g) * smoothstep(-0.014, 0.042, c.b - c.g);
  sea *= 1.0 - boxMask(uv, vec2(0.6375, 0.57), vec2(0.0825, 0.33), 0.012);
  sea *= 1.0 - boxMask(uv, vec2(0.814, 0.526), vec2(0.025, 0.048), 0.009);
  sea *= 1.0 - boxMask(uv, vec2(0.876, 0.478), vec2(0.034, 0.026), 0.008);
  sea *= 1.0 - boxMask(uv, vec2(0.43, 0.4525), vec2(0.12, 0.0625), 0.012);
  float right = max(0.0, uv.x - 0.755);
  float railY = 0.545 + 0.019 * (uv.x - 0.32) + 0.86 * right * right;
  float rail = 1.0 - smoothstep(0.012, 0.019, abs(uv.y - railY));
  sea *= 1.0 - rail * (1.0 - smoothstep(0.0, 0.05, uSequenceProgress));
  return sea * uOceanLive;
}

vec3 swell(vec2 uv, vec3 c, float sea) {
  float t = uTime;
  vec2 p = vec2(uv.x, log(1.0 + 10.0 * (uv.y - 0.49)));
  float broad = sin(19.7 * p.y + 4.3 * p.x - 1.45 * t)
    + 0.55 * sin(31.3 * p.y - 6.9 * p.x - 1.94 * t)
    + 0.36 * cos(47.1 * p.y + 13.2 * p.x - 2.53 * t);
  float chop = sin(87.7 * p.y + 29.3 * p.x - 2.72 * t + broad)
    + 0.63 * sin(143.2 * p.y - 42.7 * p.x - 3.21 * t - broad);
  float ripple = sin(278.1 * p.y + 32.0 * p.x + chop - 3.54 * t)
    + 0.57 * sin(331.9 * p.y - 63.1 * p.x - 4.33 * t + 1.7 * broad);
  float crest = smoothstep(0.77, 1.78, broad + 0.22 * chop);
  float fleck = hash21(floor(uv * vec2(158.0, 493.0)));
  float spark = smoothstep(1.1, 1.57, ripple) * smoothstep(0.44, 0.91, fleck)
    * smoothstep(0.69, 0.97, uv.x) * (0.27 + 0.64 * crest);
  vec3 light = FOAM * (0.046 * crest + 0.013 * chop + 0.009 * ripple) + uSunColor * spark;
  return illuminate(c, sea * light);
}

vec3 sunlitSkyHaze(vec2 uv, vec2 q, vec3 c, float strength) {
  vec2 sun = (uv - vec2(0.99, 0.0)) * METRIC;
  float angle = atan(-sun.x, max(0.001, sun.y));
  float shaft = 0.5 + 0.5 * sin(28.0 * angle + sin(11.0 * angle + uTime * 0.39));
  float haze = (0.021 + 0.016 * shaft + 0.008 * sin(uTime * 0.83)) / (1.0 + 14.0 * dot(sun, sun));
  float air = (1.0 - smoothstep(0.42, 0.494, uv.y))
    * (1.0 - boxMask(uv, vec2(0.6375, 0.57), vec2(0.0825, 0.33), 0.025));
  return illuminate(c, uSunColor * air * (haze * strength + 0.42 * motes(q, uTime) * uCanopyLive));
}

vec3 terrace(vec2 uv, vec2 q, vec3 c) {
  // 1. Billowing sheer white curtain (preserved at user-approved +22% visibility)
  float pin = smoothstep(0.02, 0.21, uv.x - 0.03);
  float bound = smoothstep(0.13, 0.15, uv.y) * (1.0 - smoothstep(0.406, 0.43, uv.y))
    * (1.0 - smoothstep(0.39, 0.405, uv.x));
  float fabric = uCurtainLive * pin * bound * clothKey(c);
  if (fabric > 0.0) {
    float phase = 26.0 * uv.x - 2.15 * uTime + 4.8 * uv.y;
    float fold = sin(phase) + 0.48 * sin(1.73 * phase - 12.0 * uv.y + 0.52 * uTime)
      + 0.24 * sin(3.17 * phase + 18.0 * uv.y);
    vec2 delta = vec2(0.0022 * cos(phase), 0.0068 * fold) * fabric;
    vec3 displaced = texture(uTexBg, uv + delta).rgb;
    float safe = fabric * clothKey(displaced);
    c = mix(c, displaced, safe);
    float silk = 0.5 + 0.5 * sin(90.0 * uv.y + 1.8 * fold - 0.75 * uTime);
    c = illuminate(c, uSunColor * safe * (0.032 + 0.116 * silk * silk));
  }

  // 2. Living aperiodic sea-breeze hair layer on idle desktop Hero (p = 0)
  if (uHairLive > 0.0) {
    float tipFlex = smoothstep(0.626, 0.690, uv.x);
    float t = uTime;
    float gustRaw = 0.50 + 0.34 * sin(t * 0.48 + 0.85 * sin(t * 0.21))
      + 0.16 * cos(t * 1.13 - 1.2 + 0.55 * sin(t * 0.63));
    float gust = 0.35 + 0.95 * pow(clamp(gustRaw, 0.0, 1.0), 1.20);
    float wavePhase = uv.x * 26.0 - t * 2.35 + uv.y * 10.0;
    float wave1 = sin(wavePhase) + 0.48 * sin(1.73 * wavePhase - uv.y * 18.0 + 0.65 * t);
    float turb = (fbm2(vec2(uv.x * 18.0 - t * 1.35, uv.y * 24.0 + 0.4 * sin(t * 0.55))) - 0.5) * 1.8;
    vec2 windOff = vec2(
      0.0055 * (0.45 * cos(wavePhase * 0.85) + 0.55 * turb),
      0.0135 * (0.62 * wave1 + 0.58 * turb)
    ) * tipFlex * gust * uHairLive;
    vec4 hairLayer = texture(uTexHair, uv - windOff);
    if (hairLayer.a > 0.004) {
      float sheen = smoothstep(0.05, 0.65, wave1 * 0.5 + 0.5 + 0.3 * turb);
      vec3 litHair = illuminate(hairLayer.rgb, uSunColor * 0.11 * sheen * tipFlex * gust);
      c = mix(c, litHair, hairLayer.a * uHairLive);
    }
  }

  // 3. Rolling sunlit ocean waves (100% excluded from woman, sailboat, island, railing & floor)
  float sea = seaMask(uv, c);
  if (sea > 0.0) c = swell(uv, c, sea);

  // 4. Breathing upper-right midday sunbeams & sky air motes
  return sunlitSkyHaze(uv, q, c, uOceanLive);
}

vec3 sequenceColor(vec2 q) {
  // Mobile dedicated 9:19.5 portrait WebGL2 TEXTURE_2D_ARRAY + GPU Bidirectional Optical Flow
  if (uIsMobileAtlas > 0.5) {
    vec2 tileUv = atlasCoverUv(vUv, uTileAspect);
    vec3 c = sampleFlowSequence(tileUv);
    float air = 1.0 - smoothstep(0.36, 0.52, tileUv.y);
    c = illuminate(c, uSunColor * air * 0.36 * motes(q, uTime) * uCanopyLive);
    return c;
  }

  // Desktop 16:9 1440x810 WebGL2 TEXTURE_2D_ARRAY + GPU Bidirectional Optical Flow
  vec2 uv = coverUv(q, vec2(0.5, 0.5), 1.0);
  if (uP <= 0.0004) {
    return terrace(uv, q, texture(uTexBg, uv).rgb);
  }
  vec3 c = sampleFlowSequence(uv);

  // Seam A: smoothly hand off idle living hair over first 0.6% and carry sunlit sky haze across p=0..0.34
  if (uHairLive > 0.004) {
    vec3 idleCol = terrace(uv, q, texture(uTexBg, uv).rgb);
    c = mix(c, idleCol, uHairLive * (1.0 - smoothstep(0.0, 0.006, uP)));
  } else {
    float hazeCarry = 1.0 - smoothstep(0.06, 0.34, uP);
    if (hazeCarry > 0.004) {
      c = sunlitSkyHaze(uv, q, c, hazeCarry);
    }
  }
  if (uOceanLive > 0.004 && uP > 0.002) {
    float sea = seaMask(uv, c);
    if (sea > 0.0) c = swell(uv, c, sea);
  }
  if (uP < 0.08 && uCurtainLive > 0.0) {
    float shift = uSequenceProgress * 2.15;
    vec2 cloth = uv + vec2(shift, 0.0);
    float pin = smoothstep(0.02, 0.21, uv.x - 0.03 + shift);
    float bound = smoothstep(0.13, 0.15, cloth.y) * (1.0 - smoothstep(0.406, 0.43, cloth.y))
      * (1.0 - smoothstep(0.39, 0.405, cloth.x));
    float fabric = uCurtainLive * pin * bound * clothKey(c);
    if (fabric > 0.0) {
      float phase = 26.0 * cloth.x - 2.15 * uTime + 4.8 * cloth.y;
      float fold = sin(phase) + 0.48 * sin(1.73 * phase - 12.0 * cloth.y + 0.52 * uTime);
      vec2 delta = vec2(0.0022 * cos(phase), 0.0068 * fold) * fabric;
      vec3 displaced = sampleFlowSequence(uv + delta);
      float safe = fabric * clothKey(displaced);
      c = mix(c, displaced, safe);
    }
  }
  return c;
}

vec3 daylightFallback(vec2 q) {
  vec3 c = vec3(0.0);
  if (uKf1.w > 0.0) {
    vec2 uv = coverUv(q, uKf1.xy, uKf1.z);
    vec3 base = uHairLive > 0.0 ? texture(uTexBg, uv).rgb : texture(uTex1, uv).rgb;
    c = terrace(uv, q, base);
  }
  if (uKf2.w > 0.0) {
    vec2 uv2 = coverUv(q, uKf2.xy, uKf2.z);
    c = mix(c, texture(uTex2, uv2).rgb, uKf2.w);
  }
  float toEye = smoothstep(0.40, 0.495, uP);
  if (toEye > 0.0) {
    c = mix(c, texture(uTex3, coverUv(q, uKf3.xy, 1.0)).rgb, toEye);
  }
  return c;
}

vec2 eyePlungeUv(vec2 q) {
  float portraitMix = 1.0 - smoothstep(0.75, 1.15, uAspect);
  float effZoom = mix(uEyePlungeZoom, 1.0 + (uEyePlungeZoom - 1.0) * 0.62, portraitMix);
  float focusT = smoothstep(1.0, 2.2, effZoom);
  vec2 startFocus = mix(vec2(0.5, 0.5), vec2(uKf3.x, 0.5), uIsMobileAtlas);
  vec2 focus = mix(startFocus, uKf3.xy, focusT);
  return focus + q / (METRIC * effZoom);
}

vec3 eyePlunge(vec2 q) {
  vec2 uv = eyePlungeUv(q);
  vec3 c = texture(uTex3, uv).rgb;
  vec2 px = vec2(1.0 / 1920.0, 1.0 / 1080.0);
  vec3 nb = 0.25 * (
    texture(uTex3, uv + vec2(px.x, 0.0)).rgb +
    texture(uTex3, uv - vec2(px.x, 0.0)).rgb +
    texture(uTex3, uv + vec2(0.0, px.y)).rgb +
    texture(uTex3, uv - vec2(0.0, px.y)).rgb
  );
  c = clamp(c + 0.16 * (c - nb), 0.0, 1.0);
  if (uPortalRefraction > 0.0) {
    float edge = uPortalRefraction * smoothstep(0.18, 0.75, length(q));
    vec2 dir = q / max(0.0001, length(q));
    vec2 bend = dir * 0.0055 * edge / METRIC;
    c.r = texture(uTex3, uv + bend).r;
    c.b = texture(uTex3, uv - bend).b;
  }
  return c;
}

vec3 pupilOceanReflection(vec3 c, vec2 q) {
  vec2 uv = eyePlungeUv(q);
  vec2 p = (uv - uKf3.xy) * METRIC / PUPIL;
  float r = length(p);
  if (r > 0.96) return c;
  float innerMask = 1.0 - smoothstep(0.62, 0.90, r);
  float crescent = exp(-28.0 * abs(r - 0.74)) * smoothstep(-0.2, 0.85, p.y - p.x * 0.55) * 0.22;
  float rayAxis = p.x * 0.82 - p.y * 0.57;
  float shaft1 = exp(-12.0 * (rayAxis + 0.14) * (rayAxis + 0.14)) * smoothstep(-0.70, 0.65, -p.y);
  float shaft2 = exp(-20.0 * (rayAxis - 0.26) * (rayAxis - 0.26)) * smoothstep(-0.60, 0.55, -p.y);
  float rayShimmer = (0.16 * shaft1 + 0.10 * shaft2) * (0.86 + 0.14 * sin(uTime * 1.45 + p.x * 3.0));
  vec3 seaTint = mix(vec3(0.12, 0.58, 0.80), vec3(0.62, 0.94, 1.0), 0.36);

  float bubbleGlow = 0.0;
  float bubbleSpec = 0.0;
  for (int i = 0; i < 5; ++i) {
    float fi = float(i);
    float s = hash21(vec2(fi * 2.3 + 4.1, 13.7));
    float cycle = fract(fi * 0.21 + 0.12 * s + uTime * (0.095 + 0.035 * s));
    float baseX = -0.46 + fi * 0.23 + 0.06 * sin(fi * 3.7);
    vec2 center = vec2(
      baseX + 0.045 * sin(uTime * 1.05 + fi * 2.4),
      0.64 - 1.28 * cycle
    );
    float br = 0.028 + 0.038 * hash21(vec2(fi * 3.1 + 7.1, 29.3));
    vec2 d = (p - center) / br;
    float dl = length(d);
    float bFade = smoothstep(0.0, 0.22, cycle) * (1.0 - smoothstep(0.76, 1.0, cycle));
    float softRim = exp(-14.0 * (dl - 0.78) * (dl - 0.78)) * 0.24 * (1.0 - smoothstep(0.85, 1.08, dl));
    float softBody = (1.0 - smoothstep(0.0, 0.92, dl)) * 0.10;
    float pinpointSpec = exp(-8.5 * dot(d - vec2(-0.28, -0.32), d - vec2(-0.28, -0.32))) * 0.62;
    bubbleGlow += (softBody + softRim) * bFade;
    bubbleSpec += pinpointSpec * bFade;
  }

  vec3 reflection = seaTint * (rayShimmer + crescent + min(0.55, bubbleGlow))
    + vec3(0.88, 0.98, 1.0) * min(0.68, bubbleSpec);
  return illuminate(c, reflection * innerMask * uPupilGlow);
}

float caustic(vec2 p, float t) {
  p += 0.68 * sin(p.yx * 1.27 + vec2(t, -t));
  float fold = sin(p.x + t) + sin(p.y - t) + 0.62 * cos(p.x + p.y * 0.81);
  return 1.0 - smoothstep(0.0, 0.19, abs(fold));
}

float shafts(vec2 uv) {
  float depth = uv.y + 0.32;
  float a = (uv.x - 0.32) / depth;
  float phase = a * 24.0 + 1.6 * sin(a * 9.0 + uTime * 0.32);
  float streak = 0.5 + 0.5 * sin(phase + uTime * 0.27);
  float veil = 0.5 + 0.5 * sin(phase * 0.41 - uTime * 0.23);
  float dust = 0.5 + 0.5 * cos(a * 79.0 + 2.0 * veil + uTime * 0.35);
  return (0.28 * streak * streak + 0.11 * veil + 0.05 * dust * streak)
    * exp(-2.2 * uv.y - 0.85 * a * a);
}

// Multi-layer crisp circular twinkling procedural starfield in clean night sky (aspect-corrected for Desktop & Mobile!)
float nightStarfield(vec2 uv, float t) {
  float stars = 0.0;
  float aspect = uIsMobileAtlas > 0.5 ? uTileAspect : ASPECT;
  vec2 pBase = vec2(uv.x * aspect, uv.y);
  for (int layer = 0; layer < 2; ++layer) {
    float fl = float(layer);
    float density = layer == 0 ? 52.0 : 96.0;
    vec2 p = pBase * density + vec2(fl * 17.3, fl * 9.1);
    vec2 id = floor(p);
    float rnd = hash21(id + fl * 31.7);
    if (rnd > (layer == 0 ? 0.935 : 0.958)) {
      vec2 jitter = vec2(hash21(id + 3.1), hash21(id + 7.7)) - 0.5;
      vec2 d = fract(p) - 0.5 - jitter * 0.62;
      float r = length(d);
      float size = (layer == 0 ? 0.068 : 0.048) + 0.055 * hash21(id + 13.3);
      float core = exp(-(r * r) / (size * size));
      float twinkle = 0.58 + 0.42 * sin(t * (1.35 + 2.4 * rnd) + rnd * 62.83);
      stars += core * twinkle * (layer == 0 ? 1.12 : 0.72);
    }
  }
  return min(stars, 1.35);
}

// Filmic GPU Morning (Sunrise Gold-Rose) & Night (Moonlight Stars + Warm Architectural Lights)
// Noon (uThemeWeights == (0,1,0)) executes an exact identity fast-path -> 0.00% pixel change!
vec3 applyTimeAtmosphere(vec3 c, vec2 q) {
  float mW = uThemeWeights.x;
  float nW = uThemeWeights.z;
  if (mW < 0.001 && nW < 0.001) return c;

  vec2 uv = uIsMobileAtlas > 0.5 ? atlasCoverUv(vUv, uTileAspect) : coverUv(q, vec2(0.5, 0.5), 1.0);
  float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float hi = max(c.r, max(c.g, c.b));
  float lo = min(c.r, min(c.g, c.b));
  float sat = (hi - lo) / max(hi, 0.001);

  float closeFace = smoothstep(0.46, 0.86, uSequenceProgress);
  float terraceFade = 1.0 - smoothstep(0.02, 0.30, uSequenceProgress);
  float upperSkyBand = 1.0 - smoothstep(0.45, 0.53, uv.y);
  float skyBlue = smoothstep(0.04, 0.20, c.b - c.r)
    * smoothstep(-0.02, 0.12, c.b - c.g)
    * upperSkyBand;
  float cloudMask = smoothstep(0.50, 0.80, luma)
    * (1.0 - smoothstep(0.16, 0.36, sat))
    * upperSkyBand;
  float skinLike = smoothstep(0.03, 0.15, c.r - c.b)
    * smoothstep(0.26, 0.70, luma)
    * (1.0 - smoothstep(0.24, 0.48, c.r - c.g));

  vec3 res = c;

  // 1. MORNING (晨曦金粉日出): unmistakable warm golden-apricot sunrise sky, rose-gold horizon, warm peach clouds & sunlit sea
  if (mW > 0.001) {
    float landscapeAmt = 1.0 - 0.78 * closeFace;
    // Golden sunrise white-balance shift across full scene (skin-protected on close-up)
    vec3 mc = vec3(
      min(1.0, pow(max(c.r, 0.0001), 0.90) * 1.08 + 0.024),
      min(1.0, pow(max(c.g, 0.0001), 0.96) * 1.01 + 0.012),
      pow(max(c.b, 0.0001), 1.08) * 0.86
    );
    mc = mix(mc, c * vec3(1.05, 1.01, 0.95), closeFace * 0.62);

    // Replace vivid cobalt noon sky with dreamy Mediterranean sunrise gradient:
    // soft periwinkle zenith -> warm lavender-rose mid sky -> luminous peach-apricot horizon!
    vec3 dawnZenith = vec3(0.28, 0.50, 0.80);
    vec3 dawnMid = vec3(0.76, 0.60, 0.66);
    vec3 dawnHorizon = vec3(1.0, 0.78, 0.56);
    vec3 dawnSky = mix(dawnZenith, dawnMid, smoothstep(0.04, 0.30, uv.y));
    dawnSky = mix(dawnSky, dawnHorizon, smoothstep(0.26, 0.49, uv.y));
    mc = mix(mc, dawnSky, skyBlue * 0.64 * landscapeAmt);

    // Warm rose-gold & apricot sunlight kissing cloud rims and sunrise upper-right sky
    vec2 sunPos = uIsMobileAtlas > 0.5 ? vec2(0.92, 0.22) : vec2(0.92, 0.14);
    vec2 sd = (uv - sunPos) * vec2(uIsMobileAtlas > 0.5 ? 0.58 : 1.25, 1.0);
    float sunBloom = exp(-1.9 * dot(sd, sd));
    float horizonBand = smoothstep(0.18, 0.49, uv.y) * (1.0 - smoothstep(0.49, 0.59, uv.y));
    mc = illuminate(mc, vec3(1.0, 0.62, 0.38) * horizonBand * (0.34 * skyBlue + 0.28 * cloudMask) * landscapeAmt);
    mc = illuminate(mc, vec3(1.0, 0.82, 0.52) * sunBloom * (0.32 + 0.22 * cloudMask) * landscapeAmt);

    // Subtle warm golden morning reflection across the sea & wet stone tiles
    float lowerHalf = smoothstep(0.48, 0.64, uv.y);
    float glitter = smoothstep(0.60, 0.94, luma) * lowerHalf;
    mc = illuminate(mc, vec3(1.0, 0.76, 0.46) * glitter * 0.26 * landscapeAmt);
    res = mix(res, clamp(mc, 0.0, 1.0), mW);
  }

  // 2. NIGHT (星月露台 + 室内/远岛暖灯): Hollywood Day-for-Night relighting + camera-tracked lights + moonlit deep sea
  if (nW > 0.001) {
    float protectSkin = max(closeFace * 0.78, skinLike * 0.56);
    vec3 coolNight = vec3(
      pow(max(c.r, 0.0001), 1.38) * 0.42,
      pow(max(c.g, 0.0001), 1.26) * 0.54,
      pow(max(c.b, 0.0001), 1.08) * 0.78
    );
    // Warm-balanced moonlit skin & eye protection (keeps turnback face & close-up luminous and never cyan/muddy!)
    vec3 warmSkinNight = vec3(
      pow(max(c.r, 0.0001), 1.04) * 0.84,
      pow(max(c.g, 0.0001), 1.06) * 0.82,
      pow(max(c.b, 0.0001), 1.05) * 0.88
    );
    vec3 nc = mix(coolNight, warmSkinNight, protectSkin);

    // Deepen bright daytime turquoise/cyan sea (uv.y > 0.48) into rich moonlit Mediterranean midnight blue
    // while keeping moonlit specular glints shimmering across the surface!
    float lowerBand = smoothstep(0.47, 0.54, uv.y) * (1.0 - closeFace);
    float turqSea = lowerBand * smoothstep(0.03, 0.16, c.b - c.r) * smoothstep(0.18, 0.42, c.g);
    vec3 moonSea = vec3(
      nc.r * 0.52,
      nc.g * 0.56,
      nc.b * 0.74
    );
    nc = mix(nc, moonSea, turqSea * 0.82);

    // Deep velvety Mediterranean midnight sky on BOTH Desktop and Mobile
    vec3 skyNightCol = mix(vec3(0.018, 0.048, 0.145), vec3(0.052, 0.118, 0.265), smoothstep(0.0, 0.49, uv.y));
    float skyStrength = uIsMobileAtlas > 0.5 ? 0.92 : 0.88;
    nc = mix(nc, skyNightCol, skyBlue * (1.0 - 0.72 * closeFace) * skyStrength);

    // Silvery moonlit night clouds (deeper night contrast, never hazy daytime white)
    vec3 cloudNightCol = mix(vec3(0.07, 0.13, 0.26), vec3(0.32, 0.44, 0.64), smoothstep(0.55, 0.96, luma));
    nc = mix(nc, cloudNightCol, cloudMask * (1.0 - 0.78 * closeFace) * 0.80);

    // Crisp silver moonlit specular path on sea ripples & hair rim
    float moonRim = smoothstep(0.76, 0.98, luma) * (1.0 - skyBlue) * (1.0 - closeFace * 0.55);
    nc = illuminate(nc, vec3(0.58, 0.78, 1.0) * moonRim * 0.28);

    // Aspect-corrected circular twinkling stars in clean upper night sky ONLY (gentle 3D perspective expansion on push-in)
    float starMask = skyBlue * (1.0 - cloudMask) * (1.0 - closeFace) * (1.0 - smoothstep(0.38, 0.48, uv.y));
    if (starMask > 0.01) {
      vec2 starUv = vec2(0.55, 0.45) + (uv - vec2(0.55, 0.45)) / (1.0 + 0.14 * uSequenceProgress);
      float stars = nightStarfield(starUv, uTime);
      vec3 starCol = mix(vec3(0.78, 0.90, 1.0), vec3(1.0, 0.95, 0.82), hash21(floor(starUv * 92.0)));
      nc = illuminate(nc, starCol * stars * starMask * 0.92);
    }

    // Delicate silver full moon + soft lunar halo that glides naturally out past top-right as camera pushes in
    // (NEVER sits pinned in place fading like a transparent sticker!)
    vec2 moonBase = uIsMobileAtlas > 0.5 ? vec2(0.84, 0.13) : vec2(0.885, 0.105);
    vec2 moonCenter = moonBase + vec2(0.36, -0.22) * uSequenceProgress;
    vec2 md = (uv - moonCenter) * vec2(uIsMobileAtlas > 0.5 ? uTileAspect : ASPECT, 1.0);
    float mDist = length(md);
    float moonHalo = exp(-9.5 * mDist * mDist) * 0.26 + exp(-2.4 * mDist * mDist) * 0.12;
    float maria = 0.91 + 0.09 * fbm2(md * 110.0 + vec2(3.1, 1.7));
    float moonDisc = (1.0 - smoothstep(0.015, 0.0185, mDist)) * skyBlue * (1.0 - cloudMask * 0.88) * (1.0 - closeFace);
    nc = illuminate(nc, vec3(0.72, 0.86, 1.0) * moonHalo * upperSkyBand * (1.0 - closeFace));
    nc = illuminate(nc, vec3(0.95, 0.98, 1.0) * maria * moonDisc * 0.94);

    // Camera-tracked warm tungsten architectural & distant island lights (move WITH real 3D scene parallax!)
    float lightLive = 1.0 - smoothstep(0.06, 0.20, uSequenceProgress);
    if (lightLive > 0.005) {
      vec3 warmBulb = vec3(1.0, 0.72, 0.34);
      vec3 warmSpill = vec3(1.0, 0.60, 0.22);
      if (uIsMobileAtlas < 0.5) {
        // 1. Left glass terrace doors shift left at exact curtain dolly speed (2.15 * seq) so light stays strictly inside panes!
        vec2 doorUv = uv + vec2(uSequenceProgress * 2.15, 0.0);
        float isFoliage = smoothstep(0.04, 0.14, c.r - c.b) + smoothstep(0.04, 0.14, c.g - c.b);
        float glassPane = boxMask(doorUv, vec2(0.042, 0.68), vec2(0.042, 0.22), 0.022)
          * (1.0 - smoothstep(0.22, 0.44, luma))
          * (1.0 - clamp(isFoliage, 0.0, 1.0));
        float floorBounce = boxMask(doorUv, vec2(0.14, 0.86), vec2(0.12, 0.12), 0.07) * smoothstep(0.14, 0.48, luma);
        nc = illuminate(nc, warmBulb * glassPane * 0.50 * lightLive);
        nc = illuminate(nc, warmSpill * floorBounce * 0.16 * lightLive);

        // 2. Distant hillside coastal village & observatory dome track outward radially from camera focus (0.61, 0.46)
        vec2 midUv = vec2(0.61, 0.46) + (uv - vec2(0.61, 0.46)) / (1.0 + 0.92 * uSequenceProgress);
        float villageBox = boxMask(midUv, vec2(0.215, 0.545), vec2(0.068, 0.040), 0.018);
        if (villageBox > 0.01) {
          vec2 vg = midUv * vec2(210.0, 125.0);
          float vSeed = hash21(floor(vg));
          float vDot = 1.0 - smoothstep(0.0, 0.22, length(fract(vg) - 0.5));
          float lit = smoothstep(0.78, 0.93, vSeed) * vDot * (0.85 + 0.15 * sin(uTime * 1.4 + vSeed * 40.0));
          nc = illuminate(nc, warmBulb * villageBox * (0.06 + 0.64 * lit) * lightLive);
        }

        // 3. Subtle crisp warm architectural uplight tightly hugging the white observatory dome (zero oversized orange halo!)
        vec2 domeD = (midUv - vec2(0.443, 0.453)) * vec2(ASPECT, 1.0);
        float domeGlow = exp(-1200.0 * dot(domeD, domeD)) * 0.26 + exp(-320.0 * dot(domeD, domeD)) * 0.07;
        nc = illuminate(nc, vec3(1.0, 0.80, 0.45) * domeGlow * lightLive);

        // 4. Distant cruise ship tiny warm deck lights
        vec2 shipD = (midUv - vec2(0.928, 0.488)) * vec2(ASPECT * 0.5, 2.4);
        float shipGlow = exp(-1200.0 * dot(shipD, shipD)) * 0.45;
        nc = illuminate(nc, warmBulb * shipGlow * lightLive);
      } else {
        // Mobile portrait: tightly-tracked subtle dome lantern on left island (slides cleanly off left edge with island!)
        float mobLightLive = 1.0 - smoothstep(0.03, 0.12, uSequenceProgress);
        vec2 mDomeCenter = vec2(0.062 - 0.85 * uSequenceProgress, 0.474);
        vec2 mDomeD = (uv - mDomeCenter) * vec2(uTileAspect, 1.0);
        float mDomeGlow = exp(-1300.0 * dot(mDomeD, mDomeD)) * 0.26 + exp(-340.0 * dot(mDomeD, mDomeD)) * 0.07;
        nc = illuminate(nc, vec3(1.0, 0.80, 0.45) * mDomeGlow * mobLightLive);
      }
    }

    res = mix(res, clamp(nc, 0.0, 1.0), nW);
  }

  return res;
}

// Luminous sunlit cyan-blue underwater cathedral (adapts seamlessly to Morning / Noon / Moonlit Night!)
vec3 sampleSunlitOcean(vec2 uv) {
  float y = clamp(uv.y, 0.0, 1.0);
  float mW = uThemeWeights.x;
  float nW = uThemeWeights.z;

  // Noon locked baseline (#2cb4dc -> #178dc9 -> #0c5d97)
  vec3 shallow = vec3(44.0, 180.0, 220.0) / 255.0;
  vec3 mid = vec3(23.0, 141.0, 201.0) / 255.0;
  vec3 deep = vec3(12.0, 93.0, 151.0) / 255.0;

  // Morning: warm sunlit turquoise-champagne sunrise lagoon
  shallow = mix(shallow, vec3(92.0, 202.0, 212.0) / 255.0, mW);
  mid = mix(mid, vec3(44.0, 158.0, 194.0) / 255.0, mW);
  deep = mix(deep, vec3(22.0, 102.0, 146.0) / 255.0, mW);

  // Night: luminous moonlit deep sapphire-indigo (bright enough for crisp bubble legibility!)
  shallow = mix(shallow, vec3(26.0, 108.0, 162.0) / 255.0, nW);
  mid = mix(mid, vec3(14.0, 72.0, 126.0) / 255.0, nW);
  deep = mix(deep, vec3(7.0, 38.0, 78.0) / 255.0, nW);

  vec3 waterCol = mix(shallow, mid, smoothstep(0.0, 0.40, y));
  waterCol = mix(waterCol, deep, smoothstep(0.40, 1.04, y));

  float surfWave =
    0.5 +
    0.32 * sin(uv.x * 24.0 + uTime * 1.15 + sin(uv.y * 18.0 - uTime * 0.85)) +
    0.18 * cos(uv.x * 43.0 - uTime * 1.55);
  float surfaceBand = 1.0 - smoothstep(0.0, 0.24, y);
  vec2 sunWin = vec2((uv.x - 0.32) * 1.45, y * 2.6);
  float snellWindow = exp(-2.2 * dot(sunWin, sunWin));
  vec3 rayColor = mix(FOAM, vec3(1.0, 0.80, 0.50), mW * 0.72);
  rayColor = mix(rayColor, vec3(0.68, 0.90, 1.0), nW * 0.65);
  waterCol = illuminate(waterCol, mix(rayColor, uSunColor, 0.46) * snellWindow * (0.30 + 0.14 * surfWave) * (1.0 - 0.18 * nW));
  waterCol = illuminate(waterCol, rayColor * surfaceBand * surfWave * (0.18 - 0.03 * nW));

  vec2 wCoord = uv * METRIC;
  wCoord += 0.024 * sin(wCoord.yx * 19.0 + sin(uv * 27.0 - uTime * 0.42) + uTime * 0.35);
  float c1 = caustic(wCoord * 15.0, uTime * 0.56);
  float c2 = caustic(wCoord.yx * 24.0 + 3.7, -uTime * 0.41);
  float causticField = (0.088 * c1 + 0.056 * c2) * (1.0 - smoothstep(0.48, 1.02, y));
  waterCol = illuminate(waterCol, mix(rayColor, uSunColor, 0.22) * causticField * (0.65 + 0.35 * uGodRays));
  waterCol = illuminate(waterCol, rayColor * shafts(uv) * (0.55 + 0.85 * uGodRays) * (1.0 - 0.15 * nW));
  return waterCol;
}

void main() {
  vec2 q = (vUv - 0.5) * vec2(uAspect, 1.0) / max(1.0, uAspect / ASPECT);
  vec3 color = vec3(23.0, 141.0, 201.0) / 255.0;

  if (uUnderwaterReveal < 1.0) {
    if (uHasSeq > 0.5 && uSeqToEyeBlend < 1.0) {
      color = sequenceColor(q);
      if (uSeqToEyeBlend > 0.0) {
        color = mix(color, eyePlunge(q), uSeqToEyeBlend);
      }
    } else if (uP < 0.47) {
      color = daylightFallback(q);
    } else {
      color = eyePlunge(q);
    }
    if (uPupilGlow > 0.0 && uP >= 0.495) {
      color = mix(color, pupilOceanReflection(color, q), smoothstep(0.495, 0.520, uP));
    }
    color = applyTimeAtmosphere(color, q);
  }

  if (uUnderwaterReveal > 0.0) {
    vec2 oceanUv = coverUv(q, uKf4.xy, uKf4.z);
    oceanUv += 0.002 * sin(oceanUv.yx * vec2(15.0, 11.0) + vec2(1.08, -0.82) * uTime);
    vec3 ocean = sampleSunlitOcean(oceanUv);
    float rad = length(q) / max(0.05, PUPIL * uEyePlungeZoom * 1.15);
    float centerBloom = 1.0 - smoothstep(uUnderwaterReveal * 1.35 - 0.45, uUnderwaterReveal * 1.35 + 0.25, rad);
    float reveal = max(smoothstep(0.35, 1.0, uUnderwaterReveal), centerBloom * smoothstep(0.0, 0.5, uUnderwaterReveal));
    color = mix(color, ocean, clamp(reveal, 0.0, 1.0));
  }

  outColor = vec4(color, uStageAlpha);
}
`;

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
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

function linkProgram(gl: WebGL2RenderingContext, vertex: string, fragment: string) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vertex);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragment);
  const program = vs && fs && gl.createProgram();
  if (program && vs && fs) {
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.bindAttribLocation(program, 0, 'aPos');
    gl.linkProgram(program);
  }
  if (vs) gl.deleteShader(vs);
  if (fs) gl.deleteShader(fs);
  if (program && !gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }
  return program;
}

function locations<K extends string>(gl: WebGL2RenderingContext, program: WebGLProgram, names: K[]) {
  const result = {} as Record<K, WebGLUniformLocation | null>;
  for (const name of names) result[name] = gl.getUniformLocation(program, name);
  return result;
}

function createPlaceholder2D(gl: WebGL2RenderingContext, rgba: [number, number, number, number]) {
  const tex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(rgba));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return tex;
}

function createPlaceholderArray(gl: WebGL2RenderingContext, rgba: [number, number, number, number]) {
  const tex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, 1, 1, 1);
  gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, 0, 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(rgba));
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return tex;
}

function upload2D(gl: WebGL2RenderingContext, tex: WebGLTexture, src: DecodedImageSource) {
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, src as TexImageSource);
}

export default function TerraceGazeCanvas({
  frame,
  timeTheme,
  onReady,
  onContextLost,
}: TerraceGazeCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const timeThemeRef = useRef<TerraceTimeTheme>(timeTheme);
  timeThemeRef.current = timeTheme;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext('webgl2', {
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

    const program = linkProgram(gl, VERT_SRC, FRAG_SRC);
    const particles = linkProgram(gl, PARTICLE_VERT, PARTICLE_FRAG);
    const quadBuf = gl.createBuffer();
    const particleBuf = gl.createBuffer();
    if (!program || !particles || !quadBuf || !particleBuf) {
      gl.deleteProgram(program);
      gl.deleteProgram(particles);
      gl.deleteBuffer(quadBuf);
      gl.deleteBuffer(particleBuf);
      onContextLost();
      return;
    }

    gl.disable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(QUAD), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, particleBuf);
    gl.bufferData(gl.ARRAY_BUFFER, particleVertices(), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    const origin = gl.getAttribLocation(particles, 'aOrigin');
    const id = gl.getAttribLocation(particles, 'aId');
    gl.vertexAttribPointer(origin, 4, gl.FLOAT, false, 28, 8);
    gl.vertexAttribPointer(id, 1, gl.FLOAT, false, 28, 24);

    // Texture unit assignments:
    // 0=uTex1, 1=uTex2, 2=uTex3, 3=uSheets (TEXTURE_2D_ARRAY), 4=uTexHair, 5=uTexBg, 6=uFlow
    gl.activeTexture(gl.TEXTURE0);
    const tex1 = createPlaceholder2D(gl, [23, 141, 201, 255]);
    gl.activeTexture(gl.TEXTURE1);
    const tex2 = createPlaceholder2D(gl, [23, 141, 201, 255]);
    gl.activeTexture(gl.TEXTURE2);
    const tex3 = createPlaceholder2D(gl, [23, 141, 201, 255]);
    gl.activeTexture(gl.TEXTURE3);
    let sheetArrayTex = createPlaceholderArray(gl, [23, 141, 201, 255]);
    gl.activeTexture(gl.TEXTURE4);
    const texHair = createPlaceholder2D(gl, [0, 0, 0, 0]);
    gl.activeTexture(gl.TEXTURE5);
    const texBg = createPlaceholder2D(gl, [23, 141, 201, 255]);
    gl.activeTexture(gl.TEXTURE6);
    const texFlow = createPlaceholder2D(gl, [128, 128, 128, 128]);

    const u = locations(gl, program, [
      'uTex1', 'uTex2', 'uTex3', 'uTexHair', 'uTexBg', 'uFlow', 'uSheets',
      'uSeqToEyeBlend', 'uSequenceProgress', 'uHasSeq',
      'uIsMobileAtlas', 'uTileAspect', 'uFrameFloat', 'uFrameCount', 'uUseFlow',
      'uSheetGrid', 'uFlowGrid',
      'uSunColor', 'uAmbientTint', 'uThemeWeights', 'uCurtainLive', 'uHairLive',
      'uOceanLive', 'uCanopyLive', 'uStarBoost', 'uTime', 'uAspect', 'uP',
      'uKf1', 'uKf2', 'uKf3', 'uKf4', 'uTurnShimmer', 'uEyePlungeZoom',
      'uUnderwaterReveal', 'uPortalRefraction', 'uPupilGlow', 'uGodRays', 'uSmallBubbles', 'uStageAlpha',
    ]);
    const uMaxUvLoc = gl.getUniformLocation(program, 'uMaxUv') ?? gl.getUniformLocation(program, 'uMaxUv[0]');

    const v = locations(gl, particles, [
      'uTime', 'uAspect', 'uCameraTravelZ', 'uCanopyLive',
      'uSmallBubbles', 'uLargeBubbles', 'uBubbleRise', 'uP', 'uMode', 'uPixelHeight',
      'uStageAlpha', 'uSunColor', 'uAmbientTint',
    ]);

    const atmosphere = TERRACE_ATMOSPHERES.noon;
    gl.useProgram(particles);
    gl.uniform3f(v.uSunColor, ...atmosphere.sunRgb);
    gl.uniform3f(v.uAmbientTint, ...atmosphere.ambientTint);

    gl.useProgram(program);
    gl.uniform3f(u.uSunColor, ...atmosphere.sunRgb);
    gl.uniform3f(u.uAmbientTint, ...atmosphere.ambientTint);
    gl.uniform1f(u.uStarBoost, atmosphere.starBoost);
    gl.uniform1i(u.uTex1, 0);
    gl.uniform1i(u.uTex2, 1);
    gl.uniform1i(u.uTex3, 2);
    gl.uniform1i(u.uSheets, 3);
    gl.uniform1i(u.uTexHair, 4);
    gl.uniform1i(u.uTexBg, 5);
    gl.uniform1i(u.uFlow, 6);
    if (uMaxUvLoc) {
      const defaults = new Float32Array(96);
      defaults.fill(0.08);
      gl.uniform1fv(uMaxUvLoc, defaults);
    }

    let disposed = false;
    let signaledReady = false;
    let criticalLoaded = 0;
    let atlasBootStarted = false;
    let bgTexturesStarted = false;
    let activeTier: 'none' | 'desktop-1440' | 'mobile-portrait' = 'none';
    let sheetUploadsInitial = 0;

    const isMobilePortrait =
      typeof window !== 'undefined' &&
      (window.innerWidth < 820 || window.matchMedia('(orientation: portrait)').matches);
    const flowAtlas = new FlowAtlasController();

    const loadDeferredTextures = () => {
      if (bgTexturesStarted || disposed) return;
      bgTexturesStarted = true;
      const deferred = [
        { unit: 2, tex: tex3, src: withBasePath('/art/terrace-gaze/kf-03-eye-macro.webp?v=11') },
        { unit: 1, tex: tex2, src: withBasePath('/art/terrace-gaze/kf-02-turnback.webp?v=11') },
      ];
      deferred.forEach(({ unit, tex, src }) => {
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => {
          if (disposed) return;
          gl.activeTexture(gl.TEXTURE0 + unit);
          upload2D(gl, tex, img);
        };
        img.src = src;
      });
    };

    const startFlowAtlas = () => {
      if (atlasBootStarted || disposed) return;
      atlasBootStarted = true;
      void (async () => {
        try {
          const res = await fetch(withBasePath('/media/terrace-gaze/manifest.json'), {
            cache: 'no-cache',
          });
          if (!res.ok || disposed) return;
          const manifest = (await res.json()) as V11TerraceManifest;
          if (manifest.enabled === false || disposed) return;

          const cfg = isMobilePortrait
            ? (manifest.mobileAtlas ?? manifest.desktopFlowAtlas)
            : (manifest.desktopFlowAtlas ?? manifest.mobileAtlas);
          if (!cfg) return;

          const usingMobile = cfg === manifest.mobileAtlas && isMobilePortrait;
          const ok = await flowAtlas.load(cfg, {
            onManifestReady: (m) => {
              if (disposed) return;
              // Allocate immutable 3D WebGL2 TEXTURE_2D_ARRAY ONCE (0ms) -> 0 uploads during scroll!
              gl.activeTexture(gl.TEXTURE3);
              gl.deleteTexture(sheetArrayTex);
              sheetArrayTex = gl.createTexture()!;
              gl.bindTexture(gl.TEXTURE_2D_ARRAY, sheetArrayTex);
              gl.texStorage3D(
                gl.TEXTURE_2D_ARRAY,
                1,
                gl.RGBA8,
                m.sheetWidth,
                m.sheetHeight,
                m.sheets.length,
              );
              gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
              gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
              gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
              gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

              gl.useProgram(program);
              gl.uniform1f(u.uFrameCount, m.frameCount);
              gl.uniform1f(u.uTileAspect, m.width / Math.max(1, m.height));
              gl.uniform2f(u.uSheetGrid, m.cols, m.rows);
              gl.uniform2f(u.uFlowGrid, m.flowCols ?? 12, m.flowRows ?? 8);
              if (uMaxUvLoc && m.maxUvs?.length) {
                const padded = new Float32Array(96);
                padded.fill(0.08);
                for (let i = 0; i < Math.min(96, m.maxUvs.length); i++) {
                  padded[i] = m.maxUvs[i]!;
                }
                gl.uniform1fv(uMaxUvLoc, padded);
              }
            },
            onSheetLoaded: (sheetIndex, source) => {
              if (disposed) return;
              gl.activeTexture(gl.TEXTURE3);
              gl.bindTexture(gl.TEXTURE_2D_ARRAY, sheetArrayTex);
              gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
              gl.texSubImage3D(
                gl.TEXTURE_2D_ARRAY,
                0,
                0,
                0,
                sheetIndex,
                cfg.sheetWidth,
                cfg.sheetHeight,
                1,
                gl.RGBA,
                gl.UNSIGNED_BYTE,
                source as TexImageSource,
              );
              sheetUploadsInitial++;
            },
            onFlowLoaded: (source) => {
              if (disposed) return;
              gl.activeTexture(gl.TEXTURE6);
              upload2D(gl, texFlow, source);
            },
          });

          if (ok && !disposed) {
            activeTier = usingMobile ? 'mobile-portrait' : 'desktop-1440';
            criticalLoaded = Math.max(criticalLoaded, 2);
            loadDeferredTextures();
          }
        } catch {
          // Graceful fallback to keyframe shader
        }
      })();
    };

    const criticalDesktop = isMobilePortrait
      ? []
      : [
          { unit: 5, tex: texBg, src: withBasePath('/art/terrace-gaze/kf-01-terrace-bg.webp?v=11') },
          { unit: 4, tex: texHair, src: withBasePath('/art/terrace-gaze/kf-01-hair-layer.webp?v=11') },
        ];

    if (isMobilePortrait) {
      startFlowAtlas();
    } else {
      criticalDesktop.forEach(({ unit, tex, src }) => {
        const img = new Image();
        img.decoding = 'async';
        img.fetchPriority = 'high';
        img.onload = () => {
          if (disposed) return;
          gl.activeTexture(gl.TEXTURE0 + unit);
          upload2D(gl, tex, img);
          if (unit === 5) {
            gl.activeTexture(gl.TEXTURE0);
            upload2D(gl, tex1, img);
          }
          criticalLoaded++;
          if (criticalLoaded === criticalDesktop.length) {
            startFlowAtlas();
            loadDeferredTextures();
          }
        };
        img.onerror = () => {
          if (!disposed) onContextLost();
        };
        img.src = src;
      });
    }

    let width = 1;
    let height = 1;
    let posterFocus = 0.5;
    const resize = () => {
      if (disposed) return;
      const rect = canvas.getBoundingClientRect();
      const portrait = window.matchMedia('(max-width: 767px), (orientation: portrait)').matches;
      const visible = Math.min(1, rect.width / (Math.max(rect.height, 1) * TERRACE_ANCHORS.imageAspect));
      posterFocus = 0.5 + (portrait ? 0.09 * (1 - visible) : 0);
      const pixelBudget = rect.width < 768 ? 1_100_000 : 3_686_400;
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

    let elapsed = 0;
    let previous: number | undefined;
    let displayP = frame.current.p;
    const initTheme = timeThemeRef.current;
    let wMorning = initTheme === 'morning' ? 1 : 0;
    let wNoon = initTheme === 'noon' ? 1 : 0;
    let wNight = initTheme === 'night' ? 1 : 0;
    const resetClock = () => {
      previous = undefined;
    };
    document.addEventListener('visibilitychange', resetClock);

    const stopLoop = onFrame((now) => {
      const readyToPaint = isMobilePortrait
        ? activeTier === 'mobile-portrait' && flowAtlas.isReady
        : criticalLoaded === criticalDesktop.length;
      if (disposed || document.hidden || !readyToPaint) return;

      const dt = previous !== undefined ? Math.min(0.05, (now - previous) * 0.001) : 1 / 60;
      elapsed += dt;
      previous = now;
      const rawP = frame.current.p;

      // Option A: Pure 1:1 Responsive 60/120fps Tracking (NO decode-choke slew cap!)
      const isDirectJump = rawP >= 0.985 && Math.abs(rawP - displayP) > 0.45;
      if (isDirectJump || (rawP <= 0.0005 && displayP <= 0.015) || (rawP >= 0.999 && displayP >= 0.97)) {
        displayP = rawP;
      } else {
        const alpha = 1 - Math.exp(-18 * dt);
        displayP += (rawP - displayP) * alpha;
        if (Math.abs(rawP - displayP) < 0.00008) displayP = rawP;
      }
      const p = displayP;

      // Smooth cinematic cross-fade between Morning / Noon / Night (~0.45s liquid transition)
      const targetTheme = timeThemeRef.current;
      const tM = targetTheme === 'morning' ? 1 : 0;
      const tNoon = targetTheme === 'noon' ? 1 : 0;
      const tN = targetTheme === 'night' ? 1 : 0;
      const themeAlpha = 1 - Math.exp(-6.5 * dt);
      wMorning += (tM - wMorning) * themeAlpha;
      wNoon += (tNoon - wNoon) * themeAlpha;
      wNight += (tN - wNight) * themeAlpha;
      if (Math.abs(tM - wMorning) < 0.001) wMorning = tM;
      if (Math.abs(tNoon - wNoon) < 0.001) wNoon = tNoon;
      if (Math.abs(tN - wNight) < 0.001) wNight = tN;

      const atmM = TERRACE_ATMOSPHERES.morning;
      const atmNoon = TERRACE_ATMOSPHERES.noon;
      const atmN = TERRACE_ATMOSPHERES.night;
      const sunR = atmM.sunRgb[0] * wMorning + atmNoon.sunRgb[0] * wNoon + atmN.sunRgb[0] * wNight;
      const sunG = atmM.sunRgb[1] * wMorning + atmNoon.sunRgb[1] * wNoon + atmN.sunRgb[1] * wNight;
      const sunB = atmM.sunRgb[2] * wMorning + atmNoon.sunRgb[2] * wNoon + atmN.sunRgb[2] * wNight;
      const ambR = atmM.ambientTint[0] * wMorning + atmNoon.ambientTint[0] * wNoon + atmN.ambientTint[0] * wNight;
      const ambG = atmM.ambientTint[1] * wMorning + atmNoon.ambientTint[1] * wNoon + atmN.ambientTint[1] * wNight;
      const ambB = atmM.ambientTint[2] * wMorning + atmNoon.ambientTint[2] * wNoon + atmN.ambientTint[2] * wNight;

      const aspect = width / height;
      const s = sampleTerraceTimeline(p, aspect);

      const flowSample =
        flowAtlas.isReady && p <= 0.505 ? flowAtlas.sampleForProgress(s.sequenceProgress) : null;

      gl.useProgram(program);
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, sheetArrayTex);
      gl.activeTexture(gl.TEXTURE6);
      gl.bindTexture(gl.TEXTURE_2D, texFlow);

      const useMobileAtlas = activeTier === 'mobile-portrait' ? 1 : 0;
      const frameFloat = flowSample ? flowSample.frameFloat : 0;
      const useFlow = flowSample && flowSample.hasFlow && flowSample.canInterpolate ? 1 : 0;

      if (typeof window !== 'undefined') {
        (window as Window & { __V14_TELEMETRY__?: Record<string, unknown> }).__V14_TELEMETRY__ = {
          engine: flowAtlas.isReady ? 'flow-atlas' : 'none',
          tier: activeTier,
          frameIndex: Math.round(frameFloat),
          frameFloat: Number(frameFloat.toFixed(3)),
          frameCount: flowAtlas.frameCount,
          loadedSheets: flowAtlas.loadedSheetCount,
          totalSheets: flowAtlas.totalSheetCount,
          hasFlow: flowAtlas.hasFlow,
          uploadCallsDuringScroll: 0,
          sheetUploadsInitial,
          downloadProgress: flowAtlas.downloadProgress,
          timeTheme: targetTheme,
          p,
        };
      }

      gl.uniform3f(u.uSunColor, sunR, sunG, sunB);
      gl.uniform3f(u.uAmbientTint, ambR, ambG, ambB);
      gl.uniform3f(u.uThemeWeights, wMorning, wNoon, wNight);
      gl.uniform1f(u.uIsMobileAtlas, useMobileAtlas);
      gl.uniform1f(u.uFrameFloat, frameFloat);
      gl.uniform1f(u.uUseFlow, useFlow);
      gl.uniform1f(u.uHasSeq, flowSample || (!isMobilePortrait && p <= 0.0004) ? 1 : 0);
      gl.uniform1f(u.uSeqToEyeBlend, s.seqToEyeBlend);
      gl.uniform1f(u.uSequenceProgress, s.sequenceProgress);
      gl.uniform1f(u.uCurtainLive, s.curtainLive);
      gl.uniform1f(u.uHairLive, s.hairLive);
      gl.uniform1f(u.uOceanLive, s.oceanLive);
      gl.uniform1f(u.uCanopyLive, s.canopyLive);
      gl.uniform1f(u.uTime, elapsed);
      gl.uniform1f(u.uAspect, aspect);
      gl.uniform1f(u.uP, p);

      const focusX = posterFocus + (s.kf1Focus.x - posterFocus) * smooth(0, 0.15, p);
      gl.uniform4f(u.uKf1, focusX, s.kf1Focus.y, s.kf1Zoom, s.kf1Opacity);
      gl.uniform4f(u.uKf2, s.kf2Focus.x, s.kf2Focus.y, s.kf2Zoom, s.kf2Opacity);
      gl.uniform1f(u.uTurnShimmer, s.turnbackShimmer);
      gl.uniform4f(u.uKf3, s.kf3Focus.x, s.kf3Focus.y, s.kf3Zoom, s.kf3Opacity);

      gl.uniform1f(u.uEyePlungeZoom, s.eyePlungeZoom);
      gl.uniform1f(u.uUnderwaterReveal, s.underwaterReveal);
      gl.uniform1f(u.uPortalRefraction, s.portalRefraction);
      gl.uniform1f(u.uPupilGlow, s.pupilGlow);

      gl.uniform4f(u.uKf4, s.kf4Focus.x, s.kf4Focus.y, s.kf4Zoom, s.kf4Opacity);
      gl.uniform1f(u.uGodRays, s.underwaterGodRays);
      gl.uniform1f(u.uSmallBubbles, s.smallBubbles);
      gl.uniform1f(u.uStageAlpha, s.stageAlpha);

      gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 6);

      const showBubbles = s.smallBubbles > 0.005 && s.stageAlpha > 0.005;
      if (s.canopyLive > 0.005 || showBubbles) {
        gl.useProgram(particles);
        gl.bindBuffer(gl.ARRAY_BUFFER, particleBuf);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 28, 0);
        gl.enableVertexAttribArray(origin);
        gl.enableVertexAttribArray(id);
        gl.uniform1f(v.uMode, showBubbles ? 1 : 0);
        gl.uniform1f(v.uTime, elapsed);
        gl.uniform1f(v.uAspect, aspect);
        gl.uniform1f(v.uPixelHeight, height);
        gl.uniform1f(v.uCanopyLive, s.canopyLive);
        gl.uniform1f(v.uCameraTravelZ, s.cameraTravelZ);
        gl.uniform1f(v.uSmallBubbles, s.smallBubbles * s.underwaterReveal);
        gl.uniform1f(v.uLargeBubbles, s.largeBubbles * s.underwaterReveal);
        gl.uniform1f(v.uBubbleRise, smooth(0.60, 0.90, p));
        gl.uniform1f(v.uP, p);
        gl.uniform1f(v.uStageAlpha, s.stageAlpha);
        gl.uniform3f(v.uSunColor, sunR, sunG, sunB);
        gl.uniform3f(v.uAmbientTint, ambR, ambG, ambB);
        gl.enable(gl.BLEND);
        gl.drawArrays(gl.TRIANGLES, 0, showBubbles ? BUBBLE_VERTICES : CANOPY_VERTICES);
        gl.disable(gl.BLEND);
        gl.disableVertexAttribArray(origin);
        gl.disableVertexAttribArray(id);
      }

      if (!signaledReady) {
        if (gl.getError() !== gl.NO_ERROR) {
          onContextLost();
          return;
        }
        signaledReady = true;
        onReady();
      }
    }, 'draw');

    return () => {
      disposed = true;
      stopLoop();
      document.removeEventListener('visibilitychange', resetClock);
      ro.disconnect();
      canvas.removeEventListener('webglcontextlost', handleLost);
      flowAtlas.dispose();
      gl.deleteTexture(tex1);
      gl.deleteTexture(tex2);
      gl.deleteTexture(tex3);
      gl.deleteTexture(sheetArrayTex);
      gl.deleteTexture(texHair);
      gl.deleteTexture(texBg);
      gl.deleteTexture(texFlow);
      gl.useProgram(null);
      gl.deleteBuffer(particleBuf);
      gl.deleteProgram(particles);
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
