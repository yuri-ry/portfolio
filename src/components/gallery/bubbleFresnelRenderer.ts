/**
 * Single-context WebGL1 3D Refractive Soap-Bubble Engine.
 * - Subdivided polar 3D dome mesh (56x12 rings) with real GPU vertex water-wave displacement,
 *   Matter.js velocity squash-and-stretch, and collision/click concentric capillary ripples.
 * - True 3D spherical Snell refraction with RGB chromatic dispersion + procedural underwater
 *   Snell's-Window sun shafts & warm bottom-right caustic crescent.
 * - Visual DNA unified with the crystal-clear background mini-bubbles (.air-bubble):
 *   transparent hollow core, razor-sharp top-left curved specular arc & pinpoint glint,
 *   crisp aqua-white meniscus edge, and vivid thin-film Fresnel iridescence calibrated to 60%.
 */

export interface FresnelBubbleState {
  cx: number;
  cy: number;
  vx: number;
  vy: number;
  radius: number;
  opacity: number;
  hover: number;
  poke: number;
  phase: number;
  tint: [number, number, number];
}

const SEGMENTS = 56;
const RINGS = 12;

function buildPolarDomeMesh(): { vertices: Float32Array; indices: Uint16Array } {
  const verts: number[] = [0, 0]; // center vertex: (r0=0, theta=0)
  for (let ring = 1; ring <= RINGS; ring++) {
    // Cluster rings slightly denser near the curved outer silhouette for silky wave edges
    const r0 = Math.pow(ring / RINGS, 0.78);
    for (let s = 0; s <= SEGMENTS; s++) {
      const theta = (s / SEGMENTS) * Math.PI * 2;
      verts.push(r0, theta);
    }
  }

  const stride = SEGMENTS + 1;
  const idx: number[] = [];

  // Inner center fan (ring 1)
  for (let s = 0; s < SEGMENTS; s++) {
    idx.push(0, 1 + s, 1 + s + 1);
  }

  // Concentric ring quads (rings 1..RINGS-1)
  for (let ring = 1; ring < RINGS; ring++) {
    const rowA = 1 + (ring - 1) * stride;
    const rowB = 1 + ring * stride;
    for (let s = 0; s < SEGMENTS; s++) {
      const a = rowA + s;
      const b = a + 1;
      const c = rowB + s;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }

  return {
    vertices: new Float32Array(verts),
    indices: new Uint16Array(idx),
  };
}

const VERT_SRC = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
attribute vec2 aPolar; // x = r0 in [0..1], y = theta in [0..2*PI]
varying vec2 vLocal;
varying float vR0;
varying float vWaveH;

uniform vec2 uResolution;
uniform vec2 uCenter;
uniform vec2 uVel;
uniform float uRadius;
uniform float uTime;
uniform float uHover;
uniform float uPoke;
uniform float uPhase;

void main() {
  float r0 = aPolar.x;
  float theta = aPolar.y;
  vec2 dir = vec2(cos(theta), sin(theta));

  // Real GPU vertex water-wave harmonics (graceful capillary surface tension at rest, dramatic on poke/velocity)
  float edgeWeight = smoothstep(0.0, 0.92, r0);
  float activeAmp = 1.0 + uHover * 0.35;
  float w1 = sin(theta * 3.0 + uTime * 1.55 + uPhase) * 0.0105 * activeAmp;
  float w2 = cos(theta * 5.0 - uTime * 1.22 + uPhase * 1.37) * 0.0062 * activeAmp;
  float w3 = sin(theta * 2.0 + uTime * 0.92 - uPhase * 0.65) * 0.0055 * activeAmp;

  // Collision / pointer poke concentric capillary shockwave across the 3D dome
  float pokeRing = uPoke * 0.052 * sin(r0 * 12.0 - uTime * 18.0 + theta * 2.0) * smoothstep(0.0, 0.28, r0);
  float waveH = (w1 + w2 + w3) * edgeWeight + pokeRing;

  // Matter.js velocity-coupled liquid squash & stretch (subtle elastic inertia)
  float speed = length(uVel);
  vec2 stretchOffset = vec2(0.0);
  if (speed > 0.08) {
    vec2 vDir = uVel / speed;
    vec2 vPerp = vec2(-vDir.y, vDir.x);
    float stretchAmt = min(0.058, speed * 0.0085) * edgeWeight;
    float along = dot(dir * r0, vDir);
    float across = dot(dir * r0, vPerp);
    stretchOffset = vDir * (along * stretchAmt) - vPerp * (across * stretchAmt * 0.55);
  }

  // Slight organic breathing expansion on hover
  float hoverBreath = 1.0 + uHover * 0.012 * sin(uTime * 3.2 + uPhase);
  vec2 local = dir * (r0 * (1.0 + waveH) * hoverBreath) + stretchOffset;

  vLocal = local;
  vR0 = r0;
  vWaveH = waveH;

  vec2 px = uCenter + local * uRadius;
  vec2 clip = (px / uResolution) * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
}
`;

const FRAG_SRC = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 vLocal;
varying float vR0;
varying float vWaveH;

uniform float uTime;
uniform vec2 uMouseLocal;
uniform float uHover;
uniform float uPoke;
uniform float uPhase;
uniform float uOpacity;
uniform vec3 uTint;

// Procedural underwater Snell's-Window + sunlit ocean caustic dome sampled along 3D refracted rays
vec3 sampleUnderwaterEnv(vec3 dir, float t, float phase) {
  // Flip vertical slightly because a convex water/air dome bends light from above & below
  float up = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);

  // Traveling underwater caustic light ribbons refracted through the 3D sphere
  float c1 = sin(dir.x * 7.5 + dir.z * 4.2 + t * 1.15 + phase);
  float c2 = cos(dir.y * 6.8 - dir.x * 5.1 - t * 0.92 + phase * 0.7);
  float causticNet = pow(clamp(0.5 + 0.5 * (c1 * c2), 0.0, 1.0), 3.2);

  // Upper Snell's window bright sky-aqua shafts + lower warm yuzu-gold caustic bounce
  vec3 topSun = vec3(0.84, 0.99, 1.0);
  vec3 midAqua = vec3(0.42, 0.92, 1.0);
  vec3 warmBounce = vec3(1.0, 0.94, 0.76);

  vec3 env = mix(midAqua, topSun, smoothstep(0.45, 0.95, up));
  env += vec3(0.32, 0.42, 0.46) * causticNet * smoothstep(0.15, 0.90, up);
  // Warm golden seabed/yuzu caustic reflection tucked on lower-right refracted path
  float lowerRight = smoothstep(0.10, 0.85, -dir.y * 0.75 + dir.x * 0.65);
  env = mix(env, warmBounce, lowerRight * 0.58);
  return clamp(env, 0.0, 1.0);
}

void main() {
  if (uOpacity <= 0.005) discard;

  // Use displaced polar radial coordinate so the silhouette follows real GPU vertex waves
  float r = clamp(vR0, 0.0, 1.0);
  float rSafe = min(r, 0.999);
  float z = sqrt(max(0.0004, 1.0 - rSafe * rSafe));

  // Base 3D unit-sphere normal (y-up in lighting space, flipping screen-down vLocal.y)
  vec2 sp = vec2(vLocal.x, -vLocal.y);
  vec3 N0 = normalize(vec3(sp, z));

  // Real 3D surface capillary water-wave normal perturbation (dH/dx, dH/dy)
  float wx1 = sp.x * 5.6 + sp.y * 3.4 + uTime * 1.35 + uPhase;
  float wy1 = sp.y * 6.2 - sp.x * 3.8 - uTime * 1.08 + uPhase * 0.8;
  float pokeWave = uPoke * 0.34 * cos(r * 13.0 - uTime * 18.0);
  vec2 rippleGrad = vec2(
    cos(wx1) * 0.55 + sin(wy1) * 0.45,
    sin(wx1) * 0.45 - cos(wy1) * 0.55
  ) * (0.095 + 0.055 * uHover) + normalize(sp + vec2(0.0001)) * pokeWave;

  // Perturbed 3D sphere normal
  vec3 N = normalize(vec3(N0.xy + rippleGrad * (0.45 + 0.55 * r), N0.z));
  vec3 V = vec3(0.0, 0.0, 1.0);

  float ndotv = clamp(dot(N, V), 0.0, 1.0);
  // Steep Fresnel curve: crystal-transparent hollow core like background mini-bubbles!
  float fresnel = pow(1.0 - ndotv, 2.75);
  float outerShell = smoothstep(0.58, 0.985, r);

  // ================= 1. TRUE 3D SPHERICAL SNELL REFRACTION + RGB DISPERSION =================
  vec3 T_r = refract(-V, N, 1.0 / 1.300);
  vec3 T_g = refract(-V, N, 1.0 / 1.333);
  vec3 T_b = refract(-V, N, 1.0 / 1.372);
  vec3 refractCol = vec3(
    sampleUnderwaterEnv(T_r, uTime, uPhase).r,
    sampleUnderwaterEnv(T_g, uTime, uPhase).g,
    sampleUnderwaterEnv(T_b, uTime, uPhase).b
  );
  // Subtle chromatic prism split intensity strongest near the curved lens rim
  float refractStrength = (0.14 + 0.62 * fresnel) * outerShell;

  // ================= 2. 60% CALIBRATED VIVID THIN-FILM FRESNEL IRIDESCENCE =================
  float filmPhase = (1.0 - ndotv) * 5.0
                  + vWaveH * 22.0
                  + sin(sp.x * 3.6 + sp.y * 2.8 + uTime * 0.92 + uPhase + uMouseLocal.x * 2.2) * 0.72;
  // Vivid jewel-like soap-film spectrum (cyan -> lilac-pink -> yuzu-gold -> mint), luminous & never muddy
  vec3 irid = 0.56 + 0.44 * cos(6.28318 * (filmPhase * 0.38 + vec3(0.04, 0.36, 0.69)));
  // Keep luminance high so thin-film interference gleams over deep ocean without darkening
  irid = mix(vec3(0.86, 0.97, 1.0), irid, 0.76);
  vec3 brightTint = mix(vec3(0.68, 0.96, 1.0), 0.38 + uTint * 0.62, 0.60);
  vec3 filmCol = mix(irid, brightTint, 0.22 + 0.24 * uHover);

  // ================= 3. MINI-BUBBLE (.air-bubble) CRYSTAL SPECULAR & CAUSTIC DNA =================
  // (a) Crisp upper-left curved glass reflection arc at ~10:30 o'clock (exact kinship with .air-bubble::before)
  vec2 uTopLeft = vec2(-0.53, 0.85);
  vec2 tTopLeft = vec2(0.85, 0.53);
  float arcAlong = dot(sp + rippleGrad * 0.14, uTopLeft);
  float arcCross = dot(sp + rippleGrad * 0.14, tTopLeft);
  // Thin razor-sharp curved crescent hugging r in [0.80, 0.94]
  float arcBand = smoothstep(0.80, 0.87, r) * smoothstep(0.955, 0.895, r);
  float arcMask = smoothstep(0.58, 0.85, arcAlong) * smoothstep(0.52, 0.12, abs(arcCross));
  float arcSpec = arcBand * arcMask * (0.94 + 0.12 * sin(uTime * 1.4 + uPhase));

  // Secondary razor-crisp hairline along the outer curve of the top-left arc
  float arcHair = smoothstep(0.885, 0.935, r) * smoothstep(0.975, 0.945, r)
                * smoothstep(0.62, 0.87, arcAlong) * smoothstep(0.46, 0.08, abs(arcCross));

  // (b) Sharp 3D Phong specular glint tracking cursor smoothly
  vec3 L1 = normalize(vec3(-0.54 + uMouseLocal.x * 0.19, 0.64 + uMouseLocal.y * 0.19, 0.54));
  vec3 H1 = normalize(L1 + V);
  float specSun = pow(max(dot(N, H1), 0.0), 88.0);

  // (c) Signature mini-bubble pinpoint crystal glint dot tucked inside top-left (-0.43, +0.52)
  vec2 dotCenter = vec2(-0.43 + uMouseLocal.x * 0.035, 0.52 + uMouseLocal.y * 0.035);
  float pinDist = length(sp + rippleGrad * 0.16 - dotCenter);
  float pinDot = smoothstep(0.042, 0.015, pinDist) * 0.96 + smoothstep(0.085, 0.025, pinDist) * 0.22;

  // (d) Signature mini-bubble warm golden-yuzu + cyan caustic crescent at 4:30-5:00 o'clock lower-right rim
  vec2 uBotRight = vec2(0.45, -0.89);
  float botAlong = dot(sp - rippleGrad * 0.20, uBotRight);
  float botBand = smoothstep(0.72, 0.90, r) * smoothstep(0.992, 0.93, r);
  float botShimmer = 0.72 + 0.28 * sin(sp.x * 10.5 + sp.y * 5.0 + uTime * 1.65 + uPhase);
  float bottomCaustic = botBand * smoothstep(0.46, 0.85, botAlong) * botShimmer;

  // (e) Razor-crisp aqua-white glass water-membrane rim (exact kinship with .air-bubble outer ring)
  float edgeAA = smoothstep(1.0, 0.984, r);
  float rimLine = smoothstep(0.935, 0.986, r) * edgeAA;
  float innerAquaRing = smoothstep(0.78, 0.965, r) * smoothstep(1.0, 0.955, r);

  // ================= 4. LUMINOUS COMPOSITION (60% GLOW, ZERO MILKY FOG, ZERO DARKENING) =================
  float hoverBoost = 1.0 + uHover * 0.22;
  float glowScale = 0.60 * hoverBoost; // User-locked 60% outer Fresnel glow intensity

  // Combine bright optical terms — vivid 3D refracted chromatic caustic + thin-film soap-bubble iridescence
  vec3 shellColor = mix(refractCol, filmCol, 0.68);
  vec3 aquaRimCol = mix(vec3(0.76, 0.98, 1.0), filmCol, 0.42);
  vec3 warmGoldCol = vec3(1.0, 0.94, 0.74);
  vec3 pureWhite = vec3(1.0, 1.0, 1.0);

  // Crystal-clear hollow core (98.8% transparent) + razor-crisp 3D glass rim & 60% prismatic iridescence
  float aCore = 0.010;
  float aRefract = refractStrength * 0.26 * hoverBoost;
  float aIrid = fresnel * 0.64 * glowScale;
  float aRim = rimLine * 0.62 * (0.90 + 0.20 * uHover) + innerAquaRing * 0.16;
  float aBottom = bottomCaustic * 0.54;
  float aSpec = clamp(arcSpec * 0.84 + arcHair * 0.72 + specSun * 0.68 + pinDot * 0.94, 0.0, 0.96);

  vec3 premul =
      refractCol * (aCore + aRefract)
    + shellColor * aIrid
    + aquaRimCol * aRim
    + warmGoldCol * aBottom
    + pureWhite * aSpec;

  float rawAlpha = clamp(aCore + aRefract + aIrid + aRim + aBottom + aSpec, 0.0, 0.95);
  vec3 straightRgb = clamp(premul / max(rawAlpha, 0.0001), 0.0, 1.0);
  float finalAlpha = rawAlpha * edgeAA * uOpacity;
  gl_FragColor = vec4(straightRgb * finalAlpha, finalAlpha);
}
`;

export function hexToRgb01(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [0.35, 0.85, 0.95];
  const n = Number.parseInt(clean, 16);
  if (Number.isNaN(n)) return [0.35, 0.85, 0.95];
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export class BubbleFresnelRenderer {
  private gl: WebGLRenderingContext;
  private prog: WebGLProgram;
  private vbo: WebGLBuffer;
  private ibo: WebGLBuffer;
  private indexCount: number;
  private locs: {
    aPolar: number;
    uResolution: WebGLUniformLocation | null;
    uCenter: WebGLUniformLocation | null;
    uVel: WebGLUniformLocation | null;
    uRadius: WebGLUniformLocation | null;
    uTime: WebGLUniformLocation | null;
    uMouseLocal: WebGLUniformLocation | null;
    uHover: WebGLUniformLocation | null;
    uPoke: WebGLUniformLocation | null;
    uPhase: WebGLUniformLocation | null;
    uOpacity: WebGLUniformLocation | null;
    uTint: WebGLUniformLocation | null;
  };
  private width = 0;
  private height = 0;
  private dpr = 1;

  private constructor(
    gl: WebGLRenderingContext,
    prog: WebGLProgram,
    vbo: WebGLBuffer,
    ibo: WebGLBuffer,
    indexCount: number,
  ) {
    this.gl = gl;
    this.prog = prog;
    this.vbo = vbo;
    this.ibo = ibo;
    this.indexCount = indexCount;
    this.locs = {
      aPolar: gl.getAttribLocation(prog, 'aPolar'),
      uResolution: gl.getUniformLocation(prog, 'uResolution'),
      uCenter: gl.getUniformLocation(prog, 'uCenter'),
      uVel: gl.getUniformLocation(prog, 'uVel'),
      uRadius: gl.getUniformLocation(prog, 'uRadius'),
      uTime: gl.getUniformLocation(prog, 'uTime'),
      uMouseLocal: gl.getUniformLocation(prog, 'uMouseLocal'),
      uHover: gl.getUniformLocation(prog, 'uHover'),
      uPoke: gl.getUniformLocation(prog, 'uPoke'),
      uPhase: gl.getUniformLocation(prog, 'uPhase'),
      uOpacity: gl.getUniformLocation(prog, 'uOpacity'),
      uTint: gl.getUniformLocation(prog, 'uTint'),
    };
  }

  static create(canvas: HTMLCanvasElement): BubbleFresnelRenderer | null {
    const gl = canvas.getContext('webgl', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    });
    if (!gl) return null;

    const compile = (type: number, src: string) => {
      const shader = gl.createShader(type);
      if (!shader) return null;
      gl.shaderSource(shader, src);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        gl.deleteShader(shader);
        return null;
      }
      return shader;
    };

    const vs = compile(gl.VERTEX_SHADER, VERT_SRC);
    const fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) return null;

    const prog = gl.createProgram();
    if (!prog) return null;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      return null;
    }

    const mesh = buildPolarDomeMesh();
    const vbo = gl.createBuffer();
    const ibo = gl.createBuffer();
    if (!vbo || !ibo) {
      if (vbo) gl.deleteBuffer(vbo);
      if (ibo) gl.deleteBuffer(ibo);
      gl.deleteProgram(prog);
      return null;
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW);

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);

    return new BubbleFresnelRenderer(gl, prog, vbo, ibo, mesh.indices.length);
  }

  resize(cssWidth: number, cssHeight: number, dpr: number) {
    const clampedDpr = Math.min(2, Math.max(1, dpr));
    const w = Math.max(1, Math.round(cssWidth * clampedDpr));
    const h = Math.max(1, Math.round(cssHeight * clampedDpr));
    if (w === this.width && h === this.height && clampedDpr === this.dpr) return;
    this.width = w;
    this.height = h;
    this.dpr = clampedDpr;
    const canvas = this.gl.canvas as HTMLCanvasElement;
    canvas.width = w;
    canvas.height = h;
    this.gl.viewport(0, 0, w, h);
  }

  render(
    bubbles: FresnelBubbleState[],
    timeSec: number,
    pointer: { x: number; y: number; active: boolean },
  ) {
    const { gl, locs } = this;
    if (this.width <= 0 || this.height <= 0) return;

    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.enableVertexAttribArray(locs.aPolar);
    gl.vertexAttribPointer(locs.aPolar, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);

    const cssW = this.width / this.dpr;
    const cssH = this.height / this.dpr;
    gl.uniform2f(locs.uResolution, cssW, cssH);
    gl.uniform1f(locs.uTime, timeSec % 628.3185);

    for (const b of bubbles) {
      if (b.opacity <= 0.005 || b.radius <= 1) continue;
      let mx = 0.22;
      let my = 0.25;
      if (pointer.active) {
        mx = Math.max(-1, Math.min(1, (pointer.x - b.cx) / Math.max(1, b.radius * 1.4)));
        my = Math.max(-1, Math.min(1, -(pointer.y - b.cy) / Math.max(1, b.radius * 1.4)));
      }
      gl.uniform2f(locs.uCenter, b.cx, b.cy);
      gl.uniform2f(locs.uVel, b.vx, b.vy);
      gl.uniform1f(locs.uRadius, b.radius);
      gl.uniform2f(locs.uMouseLocal, mx, my);
      gl.uniform1f(locs.uHover, b.hover);
      gl.uniform1f(locs.uPoke, b.poke);
      gl.uniform1f(locs.uPhase, b.phase);
      gl.uniform1f(locs.uOpacity, b.opacity);
      gl.uniform3f(locs.uTint, b.tint[0], b.tint[1], b.tint[2]);
      gl.drawElements(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_SHORT, 0);
    }
  }

  dispose() {
    this.gl.deleteBuffer(this.vbo);
    this.gl.deleteBuffer(this.ibo);
    this.gl.deleteProgram(this.prog);
  }
}
