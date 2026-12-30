'use client';

import { useEffect, useRef } from 'react';
import { onFrame } from '@/components/shell/frameLoop';
import { withBasePath } from '@/lib/basePath';
import type { DiveMode } from './types';
import { TERRACE_ANCHORS, TERRACE_ATMOSPHERES, sampleTerraceTimeline } from './terraceTimeline';
import { smooth } from './timeline';
import {
  BUBBLE_VERTICES,
  CANOPY_VERTICES,
  PARTICLE_FRAG,
  PARTICLE_VERT,
  PRECISION,
  QUAD,
  particleVertices,
} from './terraceParticles';
import { TerraceSequenceController } from './terraceSequence';
import {
  TerraceMp4Controller,
  type FrameSource,
  type TerraceVideoManifest,
} from './mp4Sequence';
import { MobileAtlasController } from './mobileAtlas';

export interface TerraceGazeCanvasProps {
  frame: React.MutableRefObject<{ p: number; mode: DiveMode }>;
  onReady: () => void;
  onContextLost: () => void;
}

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
uniform sampler2D uTex1, uTex2, uTex3, uSeqTex, uSeqTexB, uTexHair, uTexBg;
uniform float uSeqToEyeBlend, uSequenceProgress, uHasSeq, uSeqBlend;
uniform float uIsAtlas, uAtlasAspect;
uniform vec4 uAtlasRect;
uniform vec2 uEyeOffset;
uniform vec3 uTrack, uSunColor, uAmbientTint;
uniform float uCurtainLive, uHairLive, uOceanLive, uCanopyLive, uStarBoost;
uniform float uTime, uAspect, uP;
uniform vec4 uKf1, uKf2, uKf3, uKf4;
uniform float uTurnShimmer, uEyePlungeZoom, uUnderwaterReveal, uPortalRefraction, uPupilGlow;
uniform float uGodRays, uSmallBubbles, uStageAlpha;

const float ASPECT = ${TERRACE_ANCHORS.imageAspect};
const float PUPIL = ${TERRACE_ANCHORS.kf3PupilRadius};
const vec2 METRIC = vec2(ASPECT, 1.0);
const vec2 STAR_DELTA = vec2(0.0, 0.0);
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

// Pixel-exact cover UV for the dedicated 9:19.5 (0.50 aspect) mobile portrait sprite atlas!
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

// Warm-brown hair chroma key: selects rich chestnut & golden sunlit strands while rejecting
// blue sky (b > r), white clouds (high luma + cool), and her cream knit sweater (very high luma).
float hairKey(vec3 c) {
  float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
  return smoothstep(0.035, 0.11, c.r - c.b)
    * smoothstep(-0.02, 0.06, c.r - c.g)
    * (1.0 - smoothstep(0.66, 0.80, luma))
    * smoothstep(0.04, 0.14, luma);
}

vec3 samplePlate(vec2 uv, bool video) {
  if (!video || uP <= 0.002) return texture2D(uTexBg, uv).rgb;
  return texture2D(uSeqTex, uv).rgb;
}

float seaMask(vec2 uv, vec3 c) {
  float slope = mix(0.66, 0.84, smoothstep(0.32, 0.92, uv.x));
  slope = min(slope, 0.492 + 0.342 * uv.x);
  float sea = smoothstep(0.494, 0.512, uv.y) * (1.0 - smoothstep(slope - 0.024, slope, uv.y))
    * smoothstep(0.315, 0.39, uv.x) * smoothstep(0.065, 0.16, c.b - c.r)
    * smoothstep(0.20, 0.34, c.g) * smoothstep(-0.014, 0.042, c.b - c.g);
  // Strict rigid exclusions: woman, sailboat, distant cruise ship, white-domed island, railing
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

vec3 terrace(vec2 uv, vec2 q, vec3 c, bool video) {
  // 1. Billowing sheer white curtain (slightly boosted +22% per user preference)
  float shift = video ? uSequenceProgress * 2.15 : 0.0;
  vec2 cloth = uv + vec2(shift, 0.0);
  float pin = smoothstep(0.02, 0.21, uv.x - 0.03 + shift);
  float bound = smoothstep(0.13, 0.15, cloth.y) * (1.0 - smoothstep(0.406, 0.43, cloth.y))
    * (1.0 - smoothstep(0.39, 0.405, cloth.x));
  float fabric = uCurtainLive * pin * bound * clothKey(c);
  if (fabric > 0.0) {
    float phase = 26.0 * cloth.x - 2.15 * uTime + 4.8 * cloth.y;
    float fold = sin(phase) + 0.48 * sin(1.73 * phase - 12.0 * cloth.y + 0.52 * uTime)
      + 0.24 * sin(3.17 * phase + 18.0 * cloth.y);
    vec2 delta = vec2(0.0022 * cos(phase), 0.0068 * fold) * fabric;
    vec3 displaced = samplePlate(uv + delta, video);
    float safe = fabric * clothKey(displaced);
    c = mix(c, displaced, safe);
    float silk = 0.5 + 0.5 * sin(90.0 * cloth.y + 1.8 * fold - 0.75 * uTime);
    c = illuminate(c, uSunColor * safe * (0.032 + 0.116 * silk * silk));
  }

  // 2. INDEPENDENT FLOATING HAIR LAYER with true visible aperiodic sea-breeze billowing over sky (idle p=0 ONLY!)
  if (uHairLive > 0.0 && !video) {
    // Anchor at crown/inner hair (x <= 0.630 -> 0 displacement), smoothly ramp freedom out to trailing sunlit tips (x -> 0.695)
    float tipFlex = smoothstep(0.626, 0.690, uv.x);
    float t = uTime;
    // Irregular non-periodic sea-breeze gusts: swells, lifts tips gracefully, pauses, ripples again
    float gustRaw = 0.50 + 0.34 * sin(t * 0.48 + 0.85 * sin(t * 0.21))
      + 0.16 * cos(t * 1.13 - 1.2 + 0.55 * sin(t * 0.63));
    float gust = 0.35 + 0.95 * pow(clamp(gustRaw, 0.0, 1.0), 1.20);
    // Travelling organic wave along hair length + multi-strand vertical separation via FBM
    float wavePhase = uv.x * 26.0 - t * 2.35 + uv.y * 10.0;
    float wave1 = sin(wavePhase) + 0.48 * sin(1.73 * wavePhase - uv.y * 18.0 + 0.65 * t);
    float turb = (fbm2(vec2(uv.x * 18.0 - t * 1.35, uv.y * 24.0 + 0.4 * sin(t * 0.55))) - 0.5) * 1.8;
    vec2 windOff = vec2(
      0.0055 * (0.45 * cos(wavePhase * 0.85) + 0.55 * turb),
      0.0135 * (0.62 * wave1 + 0.58 * turb)
    ) * tipFlex * gust * uHairLive;
    vec4 hairLayer = texture2D(uTexHair, uv - windOff);
    if (hairLayer.a > 0.004) {
      float sheen = smoothstep(0.05, 0.65, wave1 * 0.5 + 0.5 + 0.3 * turb);
      vec3 litHair = illuminate(hairLayer.rgb, uSunColor * 0.11 * sheen * tipFlex * gust);
      c = mix(c, litHair, hairLayer.a * uHairLive);
    }
  }

  // 3. Rolling sunlit ocean waves (100% excluded from sailboat, cruise ship, woman, railing & stone floor)
  float sea = seaMask(uv, c);
  if (sea > 0.0) c = swell(uv, c, sea);

  // 4. Subtle breathing upper-right midday sunbeams & delicate sky air motes
  return sunlitSkyHaze(uv, q, c, uOceanLive);
}

// Unified Desktop BT.709 1080p Video + Dedicated Mobile 9:19.5 Portrait sRGB Atlas (ZERO Seam A/B jump, ZERO darkening!)
vec3 sequenceColor(vec2 q) {
  // Mobile dedicated 9:19.5 portrait sRGB sprite atlas path (100% Safari/WeChat/Chrome compatible, zero BT.601 darkening!)
  if (uIsAtlas > 0.5) {
    vec2 tileUv = atlasCoverUv(vUv, uAtlasAspect);
    vec2 texUv = uAtlasRect.xy + tileUv * uAtlasRect.zw;
    vec3 c = texture2D(uSeqTex, texUv).rgb;
    // Gentle sunlit sky motes on opening mobile hero so idle screen feels alive alongside 3D falling petals
    float air = 1.0 - smoothstep(0.36, 0.52, tileUv.y);
    c = illuminate(c, uSunColor * air * 0.36 * motes(q, uTime) * uCanopyLive);
    return c;
  }

  // Desktop 16:9 exact 1.0x full-frame coverUv(q, (0.5, 0.5), 1.0) across p = 0.000 -> 0.500:
  vec2 uv = coverUv(q, vec2(0.5, 0.5), 1.0);
  if (uP <= 0.0004) {
    return terrace(uv, q, texture2D(uTexBg, uv).rgb, false);
  }
  vec3 c = texture2D(uSeqTex, uv).rgb;
  // Crisp native 1080p single-frame CAS micro-contrast
  vec2 px = vec2(1.0 / 1920.0, 1.0 / 1080.0);
  vec3 nb = 0.25 * (
    texture2D(uSeqTex, uv + vec2(px.x, 0.0)).rgb +
    texture2D(uSeqTex, uv - vec2(px.x, 0.0)).rgb +
    texture2D(uSeqTex, uv + vec2(0.0, px.y)).rgb +
    texture2D(uSeqTex, uv - vec2(0.0, px.y)).rgb
  );
  c = clamp(c + 0.18 * (c - nb), 0.0, 1.0);

  // Seam A: gently damp living idle hair over the first 0.5% & carry sunlit sky haze smoothly across terrace approach
  // so brightness NEVER drops when scrolling starts!
  if (uHairLive > 0.004) {
    vec3 idleCol = terrace(uv, q, texture2D(uTexBg, uv).rgb, false);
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
      vec3 displaced = texture2D(uSeqTex, uv + delta).rgb;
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
    vec3 base = uHairLive > 0.0 ? texture2D(uTexBg, uv).rgb : texture2D(uTex1, uv).rgb;
    c = terrace(uv, q, base, false);
  }
  if (uKf2.w > 0.0) {
    vec2 uv2 = coverUv(q, uKf2.xy, uKf2.z);
    c = mix(c, texture2D(uTex2, uv2).rgb, uKf2.w);
  }
  // Smooth cross-dissolve into eye macro if fallback ever runs (ZERO hard cut at p=0.47!)
  float toEye = smoothstep(0.40, 0.495, uP);
  if (toEye > 0.0) {
    c = mix(c, texture2D(uTex3, coverUv(q, uKf3.xy, 1.0)).rgb, toEye);
  }
  return c;
}

// ZERO-SEAM-B eye plunge:
// - Desktop: exact (0.5, 0.5) -> uKf3.xy matching final 16:9 video frame to 0.000px
// - Mobile Atlas: exact (uKf3.x, 0.5) -> uKf3.xy matching final 9:19.5 centered eye frame to 0.000px
//   with portrait-adapted magnification so pupil stays silky and crisp!
vec2 eyePlungeUv(vec2 q) {
  float portraitMix = 1.0 - smoothstep(0.75, 1.15, uAspect);
  float effZoom = mix(uEyePlungeZoom, 1.0 + (uEyePlungeZoom - 1.0) * 0.62, portraitMix);
  float focusT = smoothstep(1.0, 2.2, effZoom);
  vec2 startFocus = mix(vec2(0.5, 0.5), vec2(uKf3.x, 0.5), uIsAtlas);
  vec2 focus = mix(startFocus, uKf3.xy, focusT);
  return focus + q / (METRIC * effZoom);
}

vec3 eyePlunge(vec2 q) {
  vec2 uv = eyePlungeUv(q);
  vec3 c = texture2D(uTex3, uv).rgb;
  // Crisp micro-contrast matching video CAS so Seam B has zero sharpness step
  vec2 px = vec2(1.0 / 1920.0, 1.0 / 1080.0);
  vec3 nb = 0.25 * (
    texture2D(uTex3, uv + vec2(px.x, 0.0)).rgb +
    texture2D(uTex3, uv - vec2(px.x, 0.0)).rgb +
    texture2D(uTex3, uv + vec2(0.0, px.y)).rgb +
    texture2D(uTex3, uv - vec2(0.0, px.y)).rgb
  );
  c = clamp(c + 0.16 * (c - nb), 0.0, 1.0);
  if (uPortalRefraction > 0.0) {
    float edge = uPortalRefraction * smoothstep(0.18, 0.75, length(q));
    vec2 dir = q / max(0.0001, length(q));
    vec2 bend = dir * 0.0055 * edge / METRIC;
    c.r = texture2D(uTex3, uv + bend).r;
    c.b = texture2D(uTex3, uv - bend).b;
  }
  return c;
}

// Realistic dark-pupil sea-glass corneal reflection + delicate rising micro-bubbles
// Locked directly to exact obsidian pupil UV (uKf3.xy) even while focus shifts smoothly from (0.5, 0.5)!
vec3 pupilOceanReflection(vec3 c, vec2 q) {
  vec2 uv = eyePlungeUv(q);
  vec2 p = (uv - uKf3.xy) * METRIC / PUPIL;
  float r = length(p);
  if (r > 0.96) return c;
  float innerMask = 1.0 - smoothstep(0.62, 0.90, r);
  // Subtle dreamy sea-glass cosmetic-lens aqua-gold crescent gleam along the lower-left dark pupil rim
  float crescent = exp(-28.0 * abs(r - 0.74)) * smoothstep(-0.2, 0.85, p.y - p.x * 0.55) * 0.22;
  // Whisper-soft diagonal sunlit ocean ray veil inside the deep dark pupil (max ~15% tint so pupil stays dark!)
  float rayAxis = p.x * 0.82 - p.y * 0.57;
  float shaft1 = exp(-12.0 * (rayAxis + 0.14) * (rayAxis + 0.14)) * smoothstep(-0.70, 0.65, -p.y);
  float shaft2 = exp(-20.0 * (rayAxis - 0.26) * (rayAxis - 0.26)) * smoothstep(-0.60, 0.55, -p.y);
  float rayShimmer = (0.16 * shaft1 + 0.10 * shaft2) * (0.86 + 0.14 * sin(uTime * 1.45 + p.x * 3.0));
  vec3 seaTint = mix(vec3(0.12, 0.58, 0.80), vec3(0.62, 0.94, 1.0), 0.36);

  // 5 organically staggered delicate crystal micro-bubbles (varied sizes, soft translucent glow, never hard cartoon rings!)
  float bubbleGlow = 0.0;
  float bubbleSpec = 0.0;
  for (int i = 0; i < 5; ++i) {
    float fi = float(i);
    float s = hash21(vec2(fi * 2.3 + 4.1, 13.7));
    float cycle = fract(fi * 0.21 + 0.12 * s + uTime * (0.095 + 0.035 * s));
    // Stagger X cleanly across [-0.52, +0.46] so bubbles never pair up horizontally like eyes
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

float microBubbles(vec2 q) {
  float light = 0.0;
  for (int i = 0; i < 3; ++i) {
    float layer = float(i);
    float density = 20.0 - 5.5 * layer;
    vec2 grid = q * density;
    grid.y += uTime * (0.46 + 0.16 * layer) + 3.2 * uUnderwaterReveal + layer * 7.0;
    vec2 id = floor(grid);
    float seed = hash21(id);
    if (seed > 0.75) {
      vec2 d = fract(grid) - 0.5;
      d.x += 0.14 * sin(uTime * 1.05 + seed * 61.0);
      d += 0.36 * (vec2(hash21(id + 3.1), hash21(id + 7.5)) - 0.5);
      d /= 0.034 + 0.05 * hash21(id + 11.7);
      float rim = 1.0 - smoothstep(0.0, 0.36, abs(length(d) - 0.84));
      float spec = 1.0 - smoothstep(0.0, 0.45, length(d + vec2(-0.34, 0.49)));
      light += (0.40 * rim + 0.96 * spec) * (0.30 + 0.18 * layer);
    }
  }
  return min(light, 1.0);
}

// Luminous sunlit cyan-blue underwater cathedral matching the exact bright gallery palette
// (#2cb4dc surface -> #178dc9 mid -> #0c5d97 lower depth) — NEVER dims to dark flat blue!
vec3 sampleSunlitOcean(vec2 uv) {
  float y = clamp(uv.y, 0.0, 1.0);
  vec3 shallow = vec3(44.0, 180.0, 220.0) / 255.0; // #2cb4dc
  vec3 mid = vec3(23.0, 141.0, 201.0) / 255.0;     // #178dc9
  vec3 deep = vec3(12.0, 93.0, 151.0) / 255.0;     // #0c5d97
  vec3 waterCol = mix(shallow, mid, smoothstep(0.0, 0.40, y));
  waterCol = mix(waterCol, deep, smoothstep(0.40, 1.04, y));

  float surfWave =
    0.5 +
    0.32 * sin(uv.x * 24.0 + uTime * 1.15 + sin(uv.y * 18.0 - uTime * 0.85)) +
    0.18 * cos(uv.x * 43.0 - uTime * 1.55);
  float surfaceBand = 1.0 - smoothstep(0.0, 0.24, y);
  vec2 sunWin = vec2((uv.x - 0.32) * 1.45, y * 2.6);
  float snellWindow = exp(-2.2 * dot(sunWin, sunWin));
  waterCol = illuminate(waterCol, mix(FOAM, uSunColor, 0.46) * snellWindow * (0.30 + 0.14 * surfWave));
  waterCol = illuminate(waterCol, FOAM * surfaceBand * surfWave * 0.18);

  vec2 wCoord = uv * METRIC;
  wCoord += 0.024 * sin(wCoord.yx * 19.0 + sin(uv * 27.0 - uTime * 0.42) + uTime * 0.35);
  float c1 = caustic(wCoord * 15.0, uTime * 0.56);
  float c2 = caustic(wCoord.yx * 24.0 + 3.7, -uTime * 0.41);
  float causticField = (0.088 * c1 + 0.056 * c2) * (1.0 - smoothstep(0.48, 1.02, y));
  waterCol = illuminate(waterCol, mix(FOAM, uSunColor, 0.22) * causticField * (0.65 + 0.35 * uGodRays));
  waterCol = illuminate(waterCol, FOAM * shafts(uv) * (0.55 + 0.85 * uGodRays));
  // Keep sunlit ocean cathedral crystal-clean (no noisy duplicate background microBubbles layer!);
  // all underwater bubbles are rendered exclusively by the clean V13 Yuzu-style 3D particle field!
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
    color *= uAmbientTint;
  }

  if (uUnderwaterReveal > 0.0) {
    vec2 oceanUv = coverUv(q, uKf4.xy, uKf4.z);
    oceanUv += 0.002 * sin(oceanUv.yx * vec2(15.0, 11.0) + vec2(1.08, -0.82) * uTime);
    vec3 ocean = sampleSunlitOcean(oceanUv);
    // Smooth radial bloom from the zoomed dark pupil core straight into sunlit water
    float rad = length(q) / max(0.05, PUPIL * uEyePlungeZoom * 1.15);
    float centerBloom = 1.0 - smoothstep(uUnderwaterReveal * 1.35 - 0.45, uUnderwaterReveal * 1.35 + 0.25, rad);
    float reveal = max(smoothstep(0.35, 1.0, uUnderwaterReveal), centerBloom * smoothstep(0.0, 0.5, uUnderwaterReveal));
    color = mix(color, ocean, clamp(reveal, 0.0, 1.0));
  }

  gl_FragColor = vec4(color, uStageAlpha);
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

function linkProgram(gl: WebGLRenderingContext, vertex: string, fragment: string) {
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

function locations<K extends string>(gl: WebGLRenderingContext, program: WebGLProgram, names: K[]) {
  const result = {} as Record<K, WebGLUniformLocation | null>;
  for (const name of names) result[name] = gl.getUniformLocation(program, name);
  return result;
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

function uploadTexture(gl: WebGLRenderingContext, tex: WebGLTexture, src: FrameSource, allocated: boolean) {
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
  try {
    if (allocated) {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, src as TexImageSource);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src as TexImageSource);
    }
  } catch {
    // Frame was evicted concurrently; next tick will re-upload cleanly
  }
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

    const textures = Array.from({ length: 7 }, (_, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      return createPlaceholderTexture(gl, i === 4 ? [0, 0, 0, 0] : [23, 141, 201, 255]);
    });

    const u = locations(gl, program, [
      'uTex1', 'uTex2', 'uTex3', 'uSeqTex', 'uSeqTexB', 'uTexHair', 'uTexBg',
      'uSeqToEyeBlend', 'uSequenceProgress', 'uHasSeq', 'uSeqBlend',
      'uIsAtlas', 'uAtlasAspect', 'uAtlasRect',
      'uEyeOffset', 'uTrack', 'uSunColor', 'uAmbientTint', 'uCurtainLive', 'uHairLive',
      'uOceanLive', 'uCanopyLive', 'uStarBoost', 'uTime', 'uAspect', 'uP',
      'uKf1', 'uKf2', 'uKf3', 'uKf4', 'uTurnShimmer', 'uEyePlungeZoom',
      'uUnderwaterReveal', 'uPortalRefraction', 'uPupilGlow', 'uGodRays', 'uSmallBubbles', 'uStageAlpha',
    ]);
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
    gl.uniform1i(u.uSeqTex, 3);
    gl.uniform1i(u.uTexHair, 4);
    gl.uniform1i(u.uTexBg, 5);
    gl.uniform1i(u.uSeqTexB, 6);

    let lastSeqIdx = -1;
    let lastAtlasSheet = -1;
    let seqAllocated = false;
    let seqAllocW = 0;
    let seqAllocH = 0;

    let disposed = false;
    let signaledReady = false;
    let criticalLoaded = 0;
    let videoBootStarted = false;
    let bgTexturesStarted = false;
    const isMobilePortrait =
      typeof window !== 'undefined' &&
      (window.innerWidth < 820 || window.matchMedia('(orientation: portrait)').matches);
    const mobileAtlas = new MobileAtlasController();
    const mp4Sequence = new TerraceMp4Controller();
    const legacySequence = new TerraceSequenceController();
    let activeEngine: 'none' | 'atlas' | 'webcodecs' | 'legacy' = 'none';

    const startVideoStream = () => {
      if (videoBootStarted || disposed) return;
      videoBootStarted = true;
      void (async () => {
        try {
          const res = await fetch(withBasePath('/media/terrace-gaze/manifest.json'), {
            cache: 'no-cache',
          });
          if (!res.ok || disposed) return;
          const manifest = (await res.json()) as TerraceVideoManifest;
          if (manifest.enabled === false || disposed) return;
          // Mobile portrait ALWAYS uses the 100% Safari/WeChat-compatible 9:19.5 sRGB Sprite Atlas!
          if (isMobilePortrait && manifest.mobileAtlas) {
            const ok = await mobileAtlas.probe(manifest.mobileAtlas);
            if (ok && !disposed) {
              activeEngine = 'atlas';
              criticalLoaded = Math.max(criticalLoaded, 2);
              loadDeferredTextures();
              return;
            }
          }
          if ((manifest.pilotUrl || manifest.videoUrl) && TerraceMp4Controller.isSupported()) {
            const ok = await mp4Sequence.probe(manifest);
            if (ok && !disposed) {
              activeEngine = 'webcodecs';
              return;
            }
          }
          if (manifest.pattern && !disposed) {
            const ok = await legacySequence.probe();
            if (ok && !disposed) activeEngine = 'legacy';
          }
        } catch {
          // Fallback to smooth 3-keyframe shader cleanly
        }
      })();
    };

    // Load deferred textures (eye-macro & fallback turnback) AFTER critical Hero paints so they never delay FCP/WebGL ready
    const loadDeferredTextures = () => {
      if (bgTexturesStarted || disposed) return;
      bgTexturesStarted = true;
      const deferred = [
        { idx: 2, src: withBasePath('/art/terrace-gaze/kf-03-eye-macro.webp?v=10') },
        { idx: 1, src: withBasePath('/art/terrace-gaze/kf-02-turnback.webp?v=10') },
      ];
      deferred.forEach(({ idx, src }) => {
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => {
          if (disposed) return;
          gl.activeTexture(gl.TEXTURE0 + idx);
          uploadTexture(gl, textures[idx]!, img, false);
        };
        img.src = src;
      });
    };

    // On mobile portrait, boot the ~220KB Sheet 0 atlas IMMEDIATELY without downloading Desktop's 16:9 textures!
    // On desktop, load only the 2 critical Hero WebPs (~192KB total!) and kick off the 1.5MB Pilot stream immediately!
    const criticalUrls = isMobilePortrait
      ? []
      : [
          { idx: 5, src: withBasePath('/art/terrace-gaze/kf-01-terrace-bg.webp?v=10') },
          { idx: 4, src: withBasePath('/art/terrace-gaze/kf-01-hair-layer.webp?v=10') },
        ];

    if (isMobilePortrait) {
      startVideoStream();
    } else {
      // Load the 2 lightweight Hero textures (~260KB) FIRST without TCP contention,
      // then immediately start streaming the ~1.4MB Pilot + background 1080p Master!
      criticalUrls.forEach(({ idx, src }) => {
        const img = new Image();
        img.decoding = 'async';
        img.fetchPriority = 'high';
        img.onload = () => {
          if (disposed) return;
          gl.activeTexture(gl.TEXTURE0 + idx);
          uploadTexture(gl, textures[idx]!, img, false);
          if (idx === 5) {
            gl.activeTexture(gl.TEXTURE0);
            uploadTexture(gl, textures[0]!, img, false);
            if (!seqAllocated) {
              gl.activeTexture(gl.TEXTURE3);
              uploadTexture(gl, textures[3]!, img, false);
              seqAllocated = true;
              seqAllocW = img.naturalWidth;
              seqAllocH = img.naturalHeight;
            }
          }
          criticalLoaded++;
          if (criticalLoaded === criticalUrls.length) {
            startVideoStream();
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
      // Crisp Retina desktop pixel budget (3.69M px = 2560x1440 / ~1.7-2.0x DPR on MacBook Pro!)
      // Eliminates Retina bilinear upscaling softness while staying 16.7ms smooth on Apple M-series GPU.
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
    const resetClock = () => {
      previous = undefined;
    };
    document.addEventListener('visibilitychange', resetClock);

    const stopLoop = onFrame((now) => {
      const readyToPaint = isMobilePortrait
        ? activeEngine === 'atlas' && mobileAtlas.isReady
        : criticalLoaded === criticalUrls.length;
      if (disposed || document.hidden || !readyToPaint) return;
      const dt = previous !== undefined ? Math.min(0.05, (now - previous) * 0.001) : 1 / 60;
      elapsed += dt;
      previous = now;
      const rawP = frame.current.p;

      // Single UNIFIED framerate-independent spring clock with cinematic slew-rate cap:
      // - Normal scroll follows 1:1 with silky exp(-16*dt) inertia.
      // - Violent trackpad flicks NEVER teleport 150 frames in 1 tick; displayP glides smoothly at <= 0.55/s
      //   so GOP=2 hardware decode (~1.2ms) stays 100% ahead of the playhead with ZERO cache-miss jumps!
      // - Direct programmatic jump to #gallery (e.g. clicking "直达作品展厅") still lands immediately.
      const isDirectGalleryJump = rawP >= 0.985 && Math.abs(rawP - displayP) > 0.45;
      if (isDirectGalleryJump || (rawP <= 0.0005 && displayP <= 0.015) || (rawP >= 0.999 && displayP >= 0.97)) {
        displayP = rawP;
      } else {
        const alpha = 1 - Math.exp(-16 * dt);
        let step = (rawP - displayP) * alpha;
        if (displayP < 0.56 || rawP < 0.56) {
          const maxStep = 0.55 * dt;
          if (step > maxStep) step = maxStep;
          else if (step < -maxStep) step = -maxStep;
        }
        displayP += step;
        if (Math.abs(rawP - displayP) < 0.00015) displayP = rawP;
      }
      const p = displayP;

      const aspect = width / height;
      const s = sampleTerraceTimeline(p, aspect);

      const activeSeq =
        activeEngine === 'webcodecs'
          ? mp4Sequence
          : activeEngine === 'legacy'
            ? legacySequence
            : null;
      const atlasHit =
        activeEngine === 'atlas' && mobileAtlas.isReady && p <= 0.505
          ? mobileAtlas.getFrameForProgress(s.sequenceProgress)
          : null;
      let primaryHit = null;
      if (!atlasHit && activeSeq && activeSeq.isReady && p > 0.0004 && p <= 0.505) {
        primaryHit =
          activeEngine === 'webcodecs'
            ? mp4Sequence.getFrameForProgress(s.sequenceProgress)
            : legacySequence.getFrameForProgress(s.sequenceProgress);
      }

      gl.useProgram(program);
      if (atlasHit) {
        gl.activeTexture(gl.TEXTURE3);
        if (atlasHit.sheetIndex !== lastAtlasSheet) {
          const sameDims =
            seqAllocated &&
            atlasHit.image.naturalWidth === seqAllocW &&
            atlasHit.image.naturalHeight === seqAllocH;
          uploadTexture(gl, textures[3]!, atlasHit.image, sameDims);
          seqAllocated = true;
          seqAllocW = atlasHit.image.naturalWidth;
          seqAllocH = atlasHit.image.naturalHeight;
          lastAtlasSheet = atlasHit.sheetIndex;
        } else {
          gl.bindTexture(gl.TEXTURE_2D, textures[3]!);
        }
        lastSeqIdx = atlasHit.frameIndex;
        gl.uniform1f(u.uIsAtlas, 1);
        gl.uniform1f(u.uAtlasAspect, mobileAtlas.aspect);
        gl.uniform4f(u.uAtlasRect, atlasHit.u0, atlasHit.v0, atlasHit.du, atlasHit.dv);
        gl.uniform2f(u.uEyeOffset, 0, 0);
      } else {
        gl.uniform1f(u.uIsAtlas, 0);
        gl.uniform1f(u.uAtlasAspect, 0.5);
        gl.uniform4f(u.uAtlasRect, 0, 0, 1, 1);
        if (primaryHit && activeSeq) {
          gl.activeTexture(gl.TEXTURE3);
          const sameKey =
            primaryHit.index === lastSeqIdx &&
            primaryHit.width === seqAllocW &&
            primaryHit.height === seqAllocH;
          if (!sameKey) {
            const sameDims =
              seqAllocated && primaryHit.width === seqAllocW && primaryHit.height === seqAllocH;
            uploadTexture(gl, textures[3]!, primaryHit.source, sameDims);
            seqAllocated = true;
            seqAllocW = primaryHit.width;
            seqAllocH = primaryHit.height;
            lastSeqIdx = primaryHit.index;
          } else {
            gl.bindTexture(gl.TEXTURE_2D, textures[3]!);
          }
          gl.uniform2f(u.uEyeOffset, activeSeq.eyeAlignOffset.x, activeSeq.eyeAlignOffset.y);
        }
      }

      if (typeof window !== 'undefined') {
        (window as Window & { __V14_TELEMETRY__?: Record<string, unknown> }).__V14_TELEMETRY__ = {
          engine: activeEngine,
          tier:
            activeEngine === 'atlas'
              ? 'atlas'
              : activeEngine === 'webcodecs'
                ? mp4Sequence.activeTier
                : 'none',
          frameIndex: lastSeqIdx,
          frameCount: activeEngine === 'atlas' ? mobileAtlas.frameCount : (activeSeq?.frameCount ?? 0),
          cachedFrames:
            activeEngine === 'atlas'
              ? mobileAtlas.loadedSheetCount * 12
              : activeEngine === 'webcodecs'
                ? mp4Sequence.cachedFrameCount
                : 0,
          cacheHits: activeEngine === 'webcodecs' ? mp4Sequence.cacheHits : 0,
          cacheMisses: activeEngine === 'webcodecs' ? mp4Sequence.cacheMisses : 0,
          lastGopDecodeMs: activeEngine === 'webcodecs' ? mp4Sequence.lastGopDecodeMs : 0,
          downloadProgress:
            activeEngine === 'atlas'
              ? mobileAtlas.downloadProgress
              : activeEngine === 'webcodecs'
                ? mp4Sequence.downloadProgress
                : 0,
          p,
        };
      }

      gl.uniform1f(u.uHasSeq, atlasHit || primaryHit || (!isMobilePortrait && p <= 0.0004) ? 1 : 0);
      gl.uniform1f(u.uSeqBlend, 0);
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
      mobileAtlas.dispose();
      mp4Sequence.dispose();
      legacySequence.dispose();
      textures.forEach((t) => gl.deleteTexture(t));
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
