// Both programs share one precision contract, including on mediump-only GPUs.
export const PRECISION = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
`;

export const QUAD = [-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1];
const CANOPY = [
  // LOCKED UNTOUCHED: 7 pink bougainvillea petals + 2 sunlit green leaves (slots 2 and 7)
  // wx, wy, wz, phase, ordered back to front.
  [-1.42, 0.94, 4.38, 0.21],
  [-1.12, 0.85, 3.52, 0.76],
  [-0.63, 0.91, 3.14, 0.35],
  [-1.38, 0.79, 2.79, 0.51],
  [-0.89, 0.86, 2.44, 0.11],
  [-1.41, 0.92, 2.13, 0.29],
  [-0.39, 0.87, 1.92, 0.67],
  [-1.19, 0.90, 1.54, 0.83],
  [-0.76, 0.84, 1.16, 0.56],
];

// Faithful V13 Yuzu UnderwaterField.ts 3D Bubble Progression (128 serene bubbles, ZERO twitch, ZERO gallery clutter!):
// - 0..17   (18): Quiet sparse ambient micro-bubbles that linger softly behind #gallery (<= 50% density)
// - 18..99  (82): V13 crisp small rising bubbles — Beat 1 (p=0.59 -> 0.72), fade cleanly out at p=0.80 -> 0.90
// - 100..127 (28): V13 iconic large refractive iridescent glass bubbles (exact UnderwaterField.ts LARGE Snell shader!) —
//                  Beat 2 (p=0.655 -> 0.785), then fade cleanly to ZERO (p=0.80 -> 0.895) as 6 project bubbles take over!
const BUBBLE_COUNT = 128;

// A single immutable triangle batch per scene. No instancing extension required.
export function particleVertices() {
  const vertices = new Float32Array(BUBBLE_COUNT * 6 * 7);
  let offset = 0;
  for (let i = 0; i < BUBBLE_COUNT; i++) {
    for (let j = 0; j < QUAD.length; j += 2) {
      vertices.set([QUAD[j]!, QUAD[j + 1]!, ...(CANOPY[i] ?? [0, 0, 0, 0]), i], offset);
      offset += 7;
    }
  }
  return vertices;
}

export const PARTICLE_VERT = `${PRECISION}
attribute vec2 aPos;
attribute vec4 aOrigin;
attribute float aId;
uniform float uTime, uAspect, uCameraTravelZ, uCanopyLive;
uniform float uSmallBubbles, uLargeBubbles, uBubbleRise, uP, uMode, uPixelHeight;
varying vec2 vLocal;
varying vec4 vStyle;

mat2 spin(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, s, -s, c);
}

float noise1(float n) {
  vec3 p = fract(n * vec3(0.1031, 0.11369, 0.13787));
  p += dot(p, p.yzx + 19.19);
  return fract((p.x + p.y) * p.z);
}

void main() {
  float seed = noise1(aId + 1.0);
  float phi = seed * 6.283185;
  vec2 screen;
  vLocal = aPos;
  if (uMode < 0.5) {
    // True 3D camera-space falling pink bougainvillea petals & tiny sunlit green leaves:
    // - Desktop (uAspect >= 1.2): 100% LOCKED UNTOUCHED world emitter coordinates!
    // - Portrait Mobile (uAspect < 1.0): adaptively gathers emitter into the lush top-left
    //   bougainvillea branch so petals gracefully drift across the mobile blue sky (never flung off-screen!)
    float age = fract(aOrigin.w + uTime * (0.052 + 0.032 * seed));
    float breeze = phi + uTime * 0.83;
    float portraitMix = 1.0 - smoothstep(0.65, 1.20, uAspect);
    vec3 world = aOrigin.xyz;
    // On portrait mobile, gather X into screen-left bougainvillea branch [-0.46 .. -0.02] & raise Y slightly
    world.x = mix(world.x, world.x * 0.34 + 0.06, portraitMix);
    world.y = mix(world.y, world.y + 0.06, portraitMix);
    world.x += mix(0.26, 0.19, portraitMix) * age + 0.024 * sin(breeze) + 0.013 * sin(2.3 * breeze);
    world.y -= mix(0.62, 0.58, portraitMix) * age + 0.014 * cos(breeze * 1.6);
    float dz = world.z - uCameraTravelZ;
    float leaf = (aId == 2.0 || aId == 7.0) ? 1.0 : 0.0;
    float fade = smoothstep(0.0, 0.11, age) * (1.0 - smoothstep(0.83, 1.0, age));
    float blur = 1.0 - smoothstep(0.28, 1.85, dz);
    float pitch = 1.34 * sin(breeze * 1.15) + 0.21 * cos(phi + uTime);
    float roll = phi + uTime * (0.42 + seed * 0.54) + 0.53 * sin(breeze);
    vec3 corner = vec3(aPos.x, aPos.y * cos(pitch), aPos.y * sin(pitch));
    corner.xy = spin(roll) * corner.xy;
    // Slightly scale down world corner radius on portrait so petals stay delicate & crisp after screen.x /= uAspect
    corner *= (0.025 + 0.013 * seed) * mix(1.0, 0.78, leaf) * (1.0 + blur) * mix(1.0, 0.74, portraitMix);
    float tanHalfFov = 0.54;
    screen = (world.xy + corner.xy) / (max(0.22, dz + corner.z) * tanHalfFov);
    vStyle = vec4(leaf, blur, 0.5 + 0.5 * cos(pitch + roll),
      fade * uCanopyLive * smoothstep(0.22, 0.45, dz) * (0.89 - 0.54 * blur));
  } else {
    // EXACT V13 YUZU UnderwaterField.ts 3D DEPTH EMERGENCE (small -> medium -> large glass -> clean exit):
    float isAmbientSmall = 1.0 - step(18.0, aId);
    float isLarge = step(100.0, aId);
    float isMedGlass = isLarge * (1.0 - step(114.0, aId));
    float isHeroGlass = step(114.0, aId);

    float j = aId + isLarge * 137.0;
    float s1 = noise1(j + 11.0);
    float s2 = noise1(j + 7.0);
    float s3 = noise1(j + 5.0);

    // Exact V13 staggered choreography windows:
    // - Small bubbles appear IMMEDIATELY on ocean entry (0.59 -> 0.65), fill Beat 1 cleanly
    // - Medium/Large V13 glass bubbles bloom prominently across Beat 2 (0.655 -> 0.785) BEFORE project bubbles!
    // - Transition glass & small bubbles fade cleanly out (0.80 -> 0.895) so #gallery stays crystal-clean!
    float microWeight = smoothstep(0.588, 0.635, uP) * mix(1.0 - smoothstep(0.80, 0.90, uP), mix(1.0, 0.46, smoothstep(0.80, 0.92, uP)), isAmbientSmall);
    float glassWeight = smoothstep(0.652, 0.710, uP) * (1.0 - smoothstep(0.80, 0.895, uP));
    float stageWeight = mix(microWeight, glassWeight, isLarge);

    // V13 UnderwaterField.ts calm upward/camera-approach depth loop (ZERO frantic twitch!)
    float tScroll = max(0.0, uP - mix(0.585, 0.648, isLarge));
    float scrollTravel = tScroll * (mix(4.6, 5.8, isLarge) + mix(3.4, 2.8, isLarge) * s1);
    float idleFloat = smoothstep(0.0, 0.04, tScroll) * uTime * mix(0.16 + 0.10 * s1, 0.11 + 0.07 * s1, isLarge);
    // Depth wraps smoothly across [0.42 .. 4.92] with invisible fade at both ends
    float depth = 4.92 - mod(seed * 4.5 + scrollTravel + idleFloat, 4.50);

    // Exact V13 golden-angle radial cone distribution
    float angle = j * 2.399963 + tScroll * 0.85;
    float spread = mix(0.32 + 2.05 * s2, 0.36 + 1.65 * s2, isLarge);
    vec2 radial = vec2(cos(angle) * uAspect, sin(angle)) * spread;
    // Calm depth-damped buoyancy sway (NEVER twitches near lens!)
    float swayAmp = 0.032 * smoothstep(0.45, 2.2, depth);
    vec2 sway = vec2(sin(phi + uTime * (0.55 + 0.25 * s1)), cos(phi * 1.15 + uTime * (0.45 + 0.20 * s1))) * swayAmp;
    float proj = 1.0 / max(0.48, depth);
    vec2 center = (radial + sway) * proj;

    // Exact V13 world radii (crisp delicate small bubbles + lush medium/large glass bubbles!)
    float worldR = mix(
      mix(0.008, 0.022, s3 * s3),
      mix(mix(0.042, 0.072, s3), mix(0.078, 0.132, s3), isHeroGlass),
      isLarge
    );
    // Gentle organic squash-stretch breath matching V13 (1. + 0.044*sin(vPhase))
    float breath = 1.0 + 0.038 * sin(angle + scrollTravel * 1.8 + uTime * 0.9);
    float radius = clamp(worldR * proj, 2.4 / uPixelHeight, mix(0.038, mix(0.115, 0.195, isHeroGlass), isLarge));
    screen = center + aPos * radius * vec2(1.0, breath);

    float farFade = 1.0 - smoothstep(3.75, 4.88, depth);
    float nearFade = smoothstep(0.48, 0.95, depth);
    float distAtten = exp(-0.095 * depth);
    float tierTag = isMedGlass * 0.55 + isHeroGlass * 1.0;
    vStyle = vec4(tierTag, angle + scrollTravel, depth, farFade * nearFade * distAtten * stageWeight);
  }
  screen.x /= uAspect;
  gl_Position = vec4(screen, 0.0, 1.0);
}
`;

export const PARTICLE_FRAG = `${PRECISION}
uniform float uMode, uStageAlpha;
uniform vec3 uSunColor, uAmbientTint;
varying vec2 vLocal;
varying vec4 vStyle;

vec4 botanical() {
  float leaf = vStyle.x, blur = vStyle.y;
  vec2 q = vLocal;
  q.x += 0.17 * (q.y * q.y - 0.27);
  float petal = length(vec2(q.x * (1.48 - 0.55 * q.y), q.y + 0.04)) - 0.69;
  petal += 0.085 * exp(-65.0 * q.x * q.x) * smoothstep(0.32, 0.68, q.y);
  float blade = abs(q.x) + 0.43 * q.y * q.y + 0.17 * abs(q.y) - 0.4;
  float sdf = mix(petal, blade, leaf);
  float soft = 0.068 + blur * 0.34;
  float vein = exp(-23.0 * abs(q.x + 0.08 * q.y));
  vec3 pigment = mix(vec3(0.93, 0.11, 0.39), vec3(0.44, 0.68, 0.13), leaf);
  vec3 edge = mix(vec3(1.0, 0.68, 0.79), vec3(0.89, 0.97, 0.43), leaf);
  vec3 c = mix(pigment, edge, clamp(0.33 + q.x * 0.6 + 0.26 * vStyle.z + 0.19 * vein, 0.0, 1.0));
  c += 0.16 * uSunColor * smoothstep(-0.23, 0.0, sdf);
  return vec4(c * uAmbientTint, vStyle.w * (1.0 - smoothstep(-soft, soft, sdf)));
}

// Faithful port of V13 UnderwaterField.ts spherical Fresnel + Snell refraction + iridescent glass bubble shader!
vec4 oceanBubble() {
  float tier = vStyle.x; // 0 = V13 small crisp bubble, 0.55..1.0 = V13 large refractive iridescent glass bubble
  float phase = vStyle.y;
  float r = length(vLocal);
  if (r > 0.99) discard;
  float z = sqrt(max(0.0, 1.0 - r * r));
  vec3 n = vec3(vLocal, z);
  float rim = pow(1.0 - z, 1.48);
  float glint = pow(max(0.0, dot(n, normalize(vec3(0.39, 0.58, 0.71)))), 39.0);
  float arc = exp(-78.0 * (r - 0.79) * (r - 0.79)) * smoothstep(0.08, 0.85, -vLocal.y);
  vec3 uBrand = vec3(0.085, 0.55, 0.79);

  // V13 Small bubble appearance
  vec3 cSmall = mix(uBrand, vec3(0.65, 0.91, 1.0), 0.27 + 0.66 * rim);
  float aSmall = 0.26 + 0.64 * rim + 0.86 * glint + 0.36 * arc;

  // V13 LARGE refractive soap-film glass bubble appearance
  vec3 T = refract(vec3(0.0, 0.0, -1.0), n, 1.333);
  vec3 spectrum = 0.5 + 0.5 * cos(14.0 * z + phase + vec3(0.1, 2.2, 4.4));
  float focus = smoothstep(0.03, 0.62, -T.y);
  vec3 cLarge = mix(uBrand * 0.54, vec3(0.37, 0.73, 1.0), 0.34 + 0.39 * focus + 0.24 * rim);
  cLarge += spectrum * (0.095 + 0.34 * rim) + 0.27 * arc;
  float aLarge = 0.11 + 0.54 * rim + 0.22 * focus + 0.92 * glint + 0.40 * arc;

  float isGlass = step(0.25, tier);
  vec3 c = mix(cSmall, cLarge, isGlass) + vec3(1.0, 0.96, 0.85) * glint + vec3(0.34, 0.32, 0.19) * arc;
  float alpha = mix(aSmall, aLarge, isGlass) * vStyle.w * (1.0 - smoothstep(0.92, 0.99, r)) * uStageAlpha;
  return vec4(c, min(1.0, alpha));
}

void main() {
  if (uMode < 0.5) gl_FragColor = botanical();
  else gl_FragColor = oceanBubble();
}
`;

export const CANOPY_VERTICES = CANOPY.length * 6;
export const BUBBLE_VERTICES = BUBBLE_COUNT * 6;
