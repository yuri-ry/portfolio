import {
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  CylinderGeometry,
  DoubleSide,
  DynamicDrawUsage,
  FrontSide,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  LatheGeometry,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PlaneGeometry,
  Points,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector2,
  Vector4,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  DEG_TO_RAD,
  freeFallDrop,
  GRAVITY_ACCEL,
  GRAVITY_WEIGHTS,
  landscapeBlend,
  RIPPLE_EVENTS,
  sampleCameraPose,
  smooth,
  unprojectScreenPoint,
  waterHeight,
} from './timeline';
import { pigmentGLSL, type DiveTextures, type Environment } from './SkyCloudDome';
import type { DiveFrame, DiveLayer, DivePlantKind, QualityProfile, RippleEvent } from './types';

const plantVertex = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vN, vWorld, vStyle;
  varying float vPeel;
  uniform float uClock, uBreeze;
  void main() {
    mat4 model = modelMatrix * instanceMatrix;
    vec3 p = position;
    vec3 n = normal;
    vStyle = instanceColor;
    vUv = uv;
    vPeel = 0.;
    #ifdef FOLIAGE
      float u = position.x+1.;
      float phase = uClock+uBreeze+model[3].x*2.;
      float arc = .22+.053*sin(phase);
      p.z += arc*(1.-p.x*p.x)+.095*p.y*sin(u*3.+phase);
      n = vec3(2.*arc*p.x-.285*p.y*cos(u*3.+phase),-.095*sin(u*3.+phase),1.);
    #endif
    #ifdef SLICE
      vPeel = step(.99,uv.x-1.);
      if (vPeel>.5) vUv = vec2(uv.x-2.,position.z);
    #endif
    vN = normalize(mat3(model)*n);
    #ifdef WHOLE
      // Orthographic pigment projection onto a real sphere in a local
      // camera-facing basis, even for a fruit near the edge of the lens.
      vec3 front = normalize(cameraPosition-model[3].xyz);
      vec3 right = normalize(cross(vec3(viewMatrix[0].y,viewMatrix[1].y,viewMatrix[2].y),front));
      vec2 q = vec2(dot(right,vN),dot(cross(front,right),vN));
      float roll = vStyle.z;
      q = mat2(cos(roll),-sin(roll),sin(roll),cos(roll))*q;
      vUv = vec2(.492,.465) + q*vec2(.431,.404);
    #endif
    vec4 w = model * vec4(p,1.);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const plantFragment = /* glsl */ `
  ${pigmentGLSL}
  varying vec2 vUv;
  varying vec3 vN, vWorld, vStyle;
  varying float vPeel;
  uniform float uP, uImmersion;
  uniform vec3 uSun, uBrand;
  uniform sampler2D uPaint;
  void main() {
    vec3 V = normalize(cameraPosition-vWorld);
    vec3 N = normalize(vN);
    if (!gl_FrontFacing) N = -N;
    float rim = pow(1.-clamp(dot(V,N),0.,1.),2.35);
    vec3 key = normalize(uSun+.8*V);
    float day = smoothstep(-.65,.84,dot(N,key));
    vec4 t = pigment(texture2D(uPaint,vUv,vStyle.y));
    #ifdef WHOLE
      t = vec4(mix(vec3(.95,.426,.008),t.rgb,t.a),1.);
    #endif
    #ifdef SLICE
      if (vPeel>.5) {
        float pores = sin(vUv.x*691.)*sin(vUv.y*152.+sin(431.*vUv.x));
        vec3 peel = mix(vec3(.63,.19,.005),vec3(1.,.565,.021),day+.09*pores);
        t = vec4(mix(peel,vec3(1.,.84,.47),smoothstep(.081,.117,abs(vUv.y))),1.);
      } else {
        t = vec4(mix(vec3(1.,.85,.51),t.rgb,t.a),1.);
      }
    #endif
    float opacity = vStyle.x*t.a;
    if (opacity < .012) discard;
    vec3 lit = t.rgb * mix(vec3(.71,.64,.48),vec3(1.08,1.045,.995),day);
    float spec = max(0.,dot(N,normalize(key+V)));
    #ifdef WHOLE
      float aqua = smoothstep(.08,.93,dot(N,vec3(-.4,-.89,.08)));
      lit = mix(lit,vec3(.023,.68,.53),aqua*(.19+.39*rim));
      lit += vec3(1.,.83,.48)*(.076*pow(spec,14.)+.27*pow(spec,84.));
    #else
      lit += vec3(1.,.86,.56)*(.11*pow(spec,41.)+.085*max(0.,dot(V,-uSun)));
    #endif
    lit += vec3(1.,.714,.229)*rim*(.086+.41*max(dot(N,uSun),0.));
    float dist = length(cameraPosition-vWorld);
    float waterFog = 1.-exp(-.24*dist);
    float floating = smoothstep(-.44,-.04,vWorld.y);
    vec3 backlit = mix(lit*vec3(.81,.68,.38),vec3(.89,.36,.015),.39)+rim*vec3(1.,.61,.102);
    vec3 submerged = mix(lit*vec3(.67,.96,.92),backlit,floating);
    // The camera can still be in air while the fruit is below the interface.
    float wet = smoothstep(.01,.24,-vWorld.y)*smoothstep(.5,.54,uP);
    float airHaze = .44;
    #if defined(WHOLE) || defined(SLICE)
      airHaze = .25;
    #endif
    lit = mix(mix(lit,vec3(.51,.795,.94),airHaze*smoothstep(7.,24.,dist)),
              mix(submerged,uBrand,waterFog),max(wet,uImmersion));
    gl_FragColor = vec4(max(lit,vec3(0.)),opacity);
    #include <colorspace_fragment>
  }
`;

function sliceGeometry(segments: number) {
  const rind = new LatheGeometry(
    [
      new Vector2(0.965, -0.115),
      new Vector2(0.99, -0.092),
      new Vector2(1, 0),
      new Vector2(0.99, 0.092),
      new Vector2(0.965, 0.115),
    ],
    segments,
  ).rotateX(Math.PI / 2);
  const side = rind.getAttribute('uv');
  for (let i = 0; i < side.count; i++) side.setX(i, 2 + side.getX(i));
  const face = new CircleGeometry(0.965, segments).translate(0, 0, 0.115);
  const uv = face.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, 0.498 + (uv.getX(i) - 0.5) * 0.919, 0.5 + (uv.getY(i) - 0.5) * 0.919);
  }
  const back = face.clone().rotateY(Math.PI);
  const geometry = mergeGeometries([face, rind, back]);
  for (const g of [face, rind, back]) g.dispose();
  return geometry;
}

// Radius is expressed in world units. The instance attributes carry opacity,
// mip bias and paint rotation without creating a material for each fruit.
export function plantBatch(
  parent: Object3D,
  kind: DivePlantKind,
  count: number,
  env: Environment,
  textures: DiveTextures,
  q: QualityProfile,
  hero = false,
) {
  const round = kind === 'whole';
  const slice = kind === 'slice';
  const geometry = round
    ? new SphereGeometry(1, hero ? q.heroSphereSegW : 24, hero ? q.heroSphereSegH : 16)
    : slice
      ? sliceGeometry(q.tier === 'desktop-high' ? 72 : 44)
      : new PlaneGeometry(2, 2, 14, 10);
  if (kind === 'leaf') geometry.rotateZ(-0.77).scale(0.796, 0.796, 0.796);
  if (kind === 'petal') geometry.scale(1.46, 1.46, 1);
  const material = new ShaderMaterial({
    uniforms: {
      ...env,
      uPaint: { value: textures.get(kind === 'petal' ? 'summer:yuzuPetal' : 'botanical:' + kind) },
    },
    defines: round ? { WHOLE: 1 } : slice ? { SLICE: 1 } : { FOLIAGE: 1 },
    vertexShader: plantVertex,
    fragmentShader: plantFragment,
    transparent: true,
    depthWrite: true,
    side: round || slice ? FrontSide : DoubleSide,
    forceSinglePass: true,
  });
  const mesh = new InstancedMesh(geometry, material, count);
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(count * 3), 3);
  mesh.instanceColor.setUsage(DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.renderOrder = round || slice ? 5 : 12;
  parent.add(mesh);
  return {
    mesh,
    reset() {
      mesh.count = 0;
    },
    add(object: Object3D, opacity: number, lod = 0, roll = 0) {
      if (opacity <= 0.001) return;
      object.updateMatrix();
      mesh.setMatrixAt(mesh.count, object.matrix);
      mesh.instanceColor!.setXYZ(mesh.count++, opacity, lod, roll);
    },
    commit() {
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
    },
    dispose() {
      mesh.removeFromParent();
      mesh.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}

// Desktop u,v / portrait u,v / depth / diameter in opening frame heights / roll.
// Entries 4–11 are keyed to the eight immutable timeline events.
type Anchor = [DivePlantKind, number, number, number, number, number, number, number];
const cast: Anchor[] = [
  ['leaf', 0.063, 0.077, 0.044, 0.064, 1.55, 0.44, 2.46],
  ['leaf', 0.932, 0.935, 0.947, 0.952, 1.28, 0.425, 0.56],
  ['slice', 0.84, 0.41, 0.765, 0.355, 3.48, 0.303, -0.27],
  ['slice', 0.235, 0.215, 0.235, 0.225, 8.4, 0.143, 0.29],
  ['leaf', 0.305, 0.756, 0.154, 0.811, 9.8, 0.128, 1.05],
  ['blossom', 0.78, 0.694, 0.805, 0.652, 11.5, 0.08, -0.52],
  ['petal', 0.396, 0.795, 0.466, 0.803, 10.7, 0.047, -0.25],
  ['leaf', 0.786, 0.573, 0.921, 0.607, 12.4, 0.098, 0.75],
  ['whole', 0.414, 0.573, 0.394, 0.598, 18.7, 0.032, -0.11],
  ['whole', 0.307, 0.267, 0.32, 0.278, 15.7, 0.054, 0.23],
  ['petal', 0.555, 0.932, 0.66, 0.881, 8.5, 0.054, 0.05],
  ['blossom', 0.252, 0.664, 0.397, 0.72, 7.2, 0.096, -0.24],
  ['blossom', 0.693, 0.287, 0.692, 0.196, 6.1, 0.098, -0.36],
  ['slice', 0.89, 0.633, 0.858, 0.78, 5.82, 0.13, 0.47],
  ['petal', 0.463, 0.15, 0.49, 0.117, 6.9, 0.041, 0.39],
  ['blossom', 0.52, 0.115, 0.418, 0.155, 13.4, 0.068, 0.54],
  ['leaf', 0.58, 0.137, 0.544, 0.188, 8.8, 0.085, 0.55],
  ['slice', 0.527, 0.247, 0.46, 0.248, 14.7, 0.074, -0.27],
  ['blossom', 0.455, 0.232, 0.4, 0.27, 10.1, 0.05, 0.3],
  ['leaf', 0.913, 0.263, 0.93, 0.21, 4.75, 0.176, 0.98],
  ['petal', 0.716, 0.432, 0.801, 0.356, 6.57, 0.032, 0.52],
  ['petal', 0.082, 0.699, 0.109, 0.721, 3.8, 0.052, -0.42],
  ['petal', 0.854, 0.1, 0.81, 0.135, 12.5, 0.035, 0.31],
  ['leaf', 0.369, 0.069, 0.351, 0.12, 7.8, 0.053, -0.48],
  ['petal', 0.385, 0.292, 0.391, 0.299, 14.2, 0.021, 0.56],
  ['petal', 0.982, 0.5, 0.902, 0.605, 6.35, 0.054, 0.78],
  ['petal', 0.797, 0.862, 0.732, 0.831, 9.5, 0.063, -0.21],
  ['petal', 0.042, 0.65, 0.056, 0.64, 12.5, 0.028, 1.19],
  ['whole', 0.439, 0.586, 0.447, 0.63, 20.5, 0.017, -0.43],
  ['whole', 0.309, 0.581, 0.31, 0.625, 20.2, 0.018, 0.2],
  ['petal', 0.749, 0.261, 0.75, 0.24, 8.21, 0.033, 0.32],
];

// Append after tier selection to preserve every original parallax anchor/ID.
// The three distant fruit land beside the leaf, petal and blossom ripples.
const rearCast: Anchor[] = [
  ['whole', 0.633, 0.48, 0.681, 0.486, 18.4, 0.046, 0.32],
  ['slice', 0.355, 0.448, 0.286, 0.462, 19.6, 0.036, -0.48],
  ['whole', 0.583, 0.591, 0.599, 0.611, 22.8, 0.023, -0.19],
];
const rearEvents = [3, 2, 7].map((index) => {
  const event = RIPPLE_EVENTS[index]!;
  return { ...event, centerX: event.centerX + Math.sign(event.centerX) * 0.24 };
});

export function impactPose(
  event: RippleEvent,
  kind: DivePlantKind,
  delay: number,
  support: number,
  p: number,
  waves: number,
) {
  const { centerX: x, centerZ: z, hitP } = event;
  const dt = p - hitP,
    duration = hitP - delay;
  const base = waterHeight(x, z, hitP, waves);
  const initial = base + support + freeFallDrop(kind, duration);
  if (dt < 0) return { x, y: initial - freeFallDrop(kind, p - delay), z, initial };
  const distance = Math.hypot(x, z);
  const drift = (event.id === 4 || event.id === 5 ? 0.36 : 2.8) * dt * smooth(0, 0.04, dt);
  const fx = x * (1 + drift / distance),
    fz = z * (1 + drift / distance);
  const h = waterHeight(fx, fz, p, waves);
  const settle = 0.032;
  const t = Math.min(1, dt / settle);
  const float = support * 0.49 + 0.014 * Math.sin(dt * 61) * Math.exp(-11 * dt);
  const waterSpeed =
    (waterHeight(x, z, hitP + 0.0001, waves) - waterHeight(x, z, hitP - 0.0001, waves)) / 0.0002;
  const slope = -GRAVITY_ACCEL * GRAVITY_WEIGHTS[kind] * duration - waterSpeed;
  const offset =
    MathUtils.lerp(support, float, smooth(0, 1, t)) + slope * settle * t * (1 - t) ** 2;
  return { x: fx, y: h + offset, z: fz, initial };
}

function plantLayout(aspect: number, count: number) {
  const cam = sampleCameraPose(0, aspect),
    wide = landscapeBlend(aspect);
  return [...cast.slice(0, count), ...rearCast].map(([kind, u, v, mu, mv, d, size, roll], i) => {
    const rear = i - count;
    const id = rear < 0 ? i : cast.length + rear;
    const a = MathUtils.lerp(mu, u, wide),
      b = MathUtils.lerp(mv, v, wide);
    const start = unprojectScreenPoint(a, b, d, cam, aspect);
    const scale = MathUtils.lerp(id < 2 ? 0.63 : id === 2 ? 0.36 : 0.52, 1, wide);
    const radius = d * Math.tan((cam.fov * DEG_TO_RAD) / 2) * size * scale;
    const event = rearEvents[rear] ?? RIPPLE_EVENTS.find((e) => e.plantId === id);
    const delay =
      kind === 'whole' || kind === 'slice'
        ? 0.18 + ((id * 5) % 9) * 0.01
        : 0.15 + (id % 5) * 0.006;
    return { kind, start, radius, roll, event, delay, id };
  });
}

export function createBotanicalFlock(
  scene: Scene,
  env: Environment,
  textures: DiveTextures,
  q: QualityProfile,
  floating: Vector4[],
): DiveLayer {
  const root = new Group();
  const pivot = new Group();
  root.add(pivot);
  scene.add(root);
  const fruit = plantBatch(root, 'whole', 1, env, textures, q, true);
  const pair = plantBatch(pivot, 'leaf', 2, env, textures, q);
  const stem = new Mesh(
    new CylinderGeometry(0.026, 0.047, 0.236, 10),
    new MeshBasicMaterial({ color: 0x71822a, transparent: true }),
  );
  stem.rotation.z = -0.39;
  stem.position.set(0.039, 1.069, 0);
  root.add(stem);
  pivot.position.set(0.081, 1.17, 0);
  const batches = {
    whole: plantBatch(scene, 'whole', q.botanicalCount, env, textures, q),
    leaf: plantBatch(scene, 'leaf', q.botanicalCount, env, textures, q),
    blossom: plantBatch(scene, 'blossom', q.botanicalCount, env, textures, q),
    slice: plantBatch(scene, 'slice', q.botanicalCount, env, textures, q),
    petal: plantBatch(scene, 'petal', q.botanicalCount, env, textures, q),
  };
  const plants = Object.values(batches);
  const air = airParticles(scene, env, q);
  const obj = new Object3D();
  let layout = plantLayout(1, q.botanicalCount);
  function heroPose(f: DiveFrame) {
    const { hero, ambientWeight: a, ambientTime: time } = f;
    const opacity = hero.opacity;
    root.visible = opacity > 0;
    if (!root.visible) return;
    const bob = a * Math.sin(time * 1.08);
    root.position.set(
      hero.position.x + 0.009 * a * Math.sin(time * 0.82),
      hero.position.y + 0.013 * bob,
      hero.position.z,
    );
    root.scale.setScalar(hero.radius);
    const follow = 0.46 + 0.44 * smooth(0.44, 0.54, f.p);
    root.rotation.set(f.camera.pitch * follow, 0.1 * Math.sin(f.p * 13), hero.roll + 0.019 * bob, 'ZXY');
    stem.material.opacity = opacity;
    obj.position.set(0, 0, 0);
    obj.rotation.set(0, 0, 0);
    obj.scale.setScalar(1);
    fruit.reset();
    fruit.add(obj, opacity, 0, hero.roll);
    fruit.commit();
    pair.reset();
    for (let i = 0; i < 2; i++) {
      const width = i ? 0.598 : 0.582;
      obj.scale.setScalar(width);
      obj.rotation.set(
        i ? -0.31 : 0.29,
        (i ? 148 : 43) * DEG_TO_RAD,
        (i ? -0.237 : -0.076) + 0.043 * hero.leafSway + 0.046 * bob,
        'YZX',
      );
      obj.position.set(width * 0.964, 0, 0).applyQuaternion(obj.quaternion);
      pair.add(obj, opacity);
    }
    pair.commit();
  }
  return {
    name: 'BotanicalFlock',
    resize({ aspect }) {
      layout = plantLayout(aspect, q.botanicalCount);
    },
    update(f, camera) {
      heroPose(f);
      const { p, ambientTime: time, ambientWeight: breath } = f;
      for (const batch of plants) batch.reset();
      for (const { kind, start, radius, roll, event, delay, id } of layout) {
        const phase = id * 2.39996;
        const t = Math.max(0, p - delay);
        const spin = kind === 'whole' ? 0.8 : kind === 'slice' ? 3.8 : 8.1;
        const sway = breath * Math.sin(time * 0.78 + phase);
        let x = start.x,
          y = start.y,
          z = start.z;
        let size = radius;
        let pitch = (id === 2 ? -0.61 : id === 13 ? -0.84 : 0.245 * Math.cos(phase)) + t * spin;
        let yaw = (id === 2 ? 0.16 : 0.34 * Math.sin(phase)) + 0.074 * sway;
        let angle = roll + 0.046 * sway + t * spin * 0.64;
        let alpha = 1 - smooth(0.48, 0.575, p);
        if (event) {
          const round = kind === 'whole';
          const landingRadius = round ? (id === 8 ? 0.137 : 0.16) : kind === 'petal' ? 0.054 : 0.112;
          const support = round ? landingRadius : 0.012;
          const impact = impactPose(event, kind, delay, support, p, q.geometricWaveCount);
          const fall =
            round || kind === 'slice' ? smooth(delay, event.hitP, p) : smooth(0.04, delay, p);
          const approach = smooth(0.078, event.hitP, p);
          const flat = smooth(event.hitP - 0.105, event.hitP, p);
          x = MathUtils.lerp(start.x, impact.x, approach);
          z = MathUtils.lerp(start.z, impact.z, approach);
          y = MathUtils.lerp(start.y, impact.y, fall);
          size = MathUtils.lerp(radius, landingRadius, approach);
          if (!round) {
            pitch = MathUtils.lerp(
              pitch,
              -Math.PI / 2 + 0.083 * Math.sin((p - event.hitP) * 32),
              flat,
            );
            yaw *= 1 - flat;
            angle *= 1 - flat;
          }
          if (round && (event.id === 4 || event.id === 5)) {
            floating[event.id - 4]!.set(x, y, z, size);
            alpha = 1 - smooth(0.76, 0.845, p);
          }
        } else {
          // Distant unpaired fruit also reach the sea before the hero.
          // Keep their opening world positions and parallax unchanged.
          if (kind === 'whole' || kind === 'slice') {
            const hit = RIPPLE_EVENTS[id % RIPPLE_EVENTS.length]!.hitP;
            y -= start.y * (t / (hit - delay)) ** 2;
            alpha *= 1 - smooth(hit, hit + 0.02, p);
          } else {
            y -= freeFallDrop(kind, t);
          }
          x += Math.sin(phase + 7 * t) * t * 0.95;
        }
        const drift = breath * (1 - smooth(0.035, delay, p));
        obj.position.set(
          x + 0.014 * drift * Math.cos(phase + 0.64 * time),
          y + 0.019 * drift * Math.sin(phase + 0.83 * time),
          z,
        );
        obj.scale.setScalar(size);
        obj.rotation.set(pitch, yaw, angle, 'ZXY');
        const D =
          (obj.position.y - camera.position.y) * Math.sin(f.camera.pitch) -
          (obj.position.z - camera.position.z) * Math.cos(f.camera.pitch);
        alpha *= smooth(0.05, 0.24, D - size * 0.65);
        batches[kind].add(obj, alpha, id < 2 ? (id ? 2.18 : 1.48) : 0, angle);
      }
      for (const batch of plants) batch.commit();
      air.visible = p < 0.53;
      air.material.uniforms.uPixels!.value = f.viewport.height * f.viewport.dpr;
    },
    dispose() {
      for (const batch of [...plants, fruit, pair]) batch.dispose();
      root.removeFromParent();
      stem.geometry.dispose();
      stem.material.dispose();
      air.removeFromParent();
      air.geometry.dispose();
      air.material.dispose();
    },
  };
}

function airParticles(scene: Scene, env: Environment, q: QualityProfile) {
  const geometry = new BufferGeometry();
  const seeds = new Float32Array(q.airDustCount * 3);
  let seed = 0x11ce57;
  for (let i = 0; i < seeds.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    seeds[i] = seed / 4294967296;
  }
  geometry.setAttribute('position', new BufferAttribute(seeds, 3));
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { ...env, uPixels: { value: 1 } },
    vertexShader: /* glsl */ `
      uniform float uP, uBreeze, uPixels;
      uniform vec2 uSkySize;
      varying float vWeight, vDrop, vStretch;
      void main() {
        float d = 1.2+position.z*15.;
        float t = max(0.,uP-.15-.035*position.x);
        vec2 a = (position.xy-vec2(.5,.38))*d*uSkySize;
        float phi = position.z*136.;
        a += vec2(.065*sin(phi+uBreeze),.07*cos(phi+uBreeze*.8));
        vDrop = step(.62,sin(phi*1.2));
        vec3 p = vec3(a.x,3.6+a.y-t*t*mix(7.,36.,vDrop),16.-d);
        vec4 mv = viewMatrix*vec4(p,1.);
        gl_Position = projectionMatrix*mv;
        vWeight = smoothstep(.1,.7,-mv.z)*(1.-smoothstep(.37,.53,uP))*smoothstep(0.,.11,p.y);
        vStretch = 1.+min(1.6,t*8.)*vDrop;
        gl_PointSize = clamp(uPixels*(.0025+vDrop*(.002+.008*position.z))*vStretch*d/max(.2,-mv.z),1.,32.);
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vWeight, vDrop, vStretch;
      void main() {
        vec2 p = (gl_PointCoord*2.-1.)*vec2(vStretch,1.);
        float r = length(p);
        float ring = smoothstep(.49,.78,r)*(1.-smoothstep(.79,1.,r));
        float gleam = 1.-smoothstep(.09,.32,length(p-vec2(.36,-.53)));
        float a = mix(.54*(1.-smoothstep(.0,1.,r)),.49*ring+gleam,vDrop);
        gl_FragColor = vec4(1.,.94,.78,vWeight*min(1.,a));
        #include <colorspace_fragment>
      }
    `,
  });
  const points = new Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 42;
  scene.add(points);
  return points;
}
