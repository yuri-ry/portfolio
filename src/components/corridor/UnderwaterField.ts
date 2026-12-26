import {
  InstancedMesh,
  Mesh,
  Object3D,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector3,
} from 'three';
import { plantBatch } from './BotanicalFlock';
import { columnGLSL, rayVertex, type DiveTextures, type Environment } from './SkyCloudDome';
import { smooth, waterHeight, windowWeight } from './timeline';
import type { DiveLayer, QualityProfile } from './types';

const waterColumn = /* glsl */ `
  ${columnGLSL}
  varying vec3 vRay;
  uniform vec3 uBrand;
  uniform float uDelta, uP, uClock;
  void main() {
    gl_FragColor = vec4(waterColumn(normalize(vRay),uBrand,uDelta,uP,uClock),1.);
    #include <colorspace_fragment>
  }
`;

// Integrate a small fan of soft shafts analytically, with origins sampled
// on the moving surface. The cone widens as light travels into the water.
const shafts = /* glsl */ `
  varying vec3 vRay;
  uniform float uRays, uClock;
  uniform vec3 uSun;
  uniform vec3 uBeam[RAYS];
  void main() {
    vec3 ray = normalize(vRay);
    vec3 glow = vec3(0.);
    for (int i=0;i<RAYS;i++) {
      vec3 b = uBeam[i];
      vec3 source = vec3(b.x,.06,b.z);
      vec3 beam = normalize(vec3(-.61*uSun.x+b.y,-1.,-.63*uSun.z+.045*cos(float(i))));
      vec3 diff = source-cameraPosition;
      float k = dot(beam,ray);
      float s = max(0.,(dot(diff,ray)-k*dot(diff,beam))/max(.02,1.-k*k));
      vec3 v = s*ray-diff;
      float t = max(0.,dot(v,beam));
      float r = length(v-beam*t);
      float width = .06+.044*t+.028*sin(float(i)*4.7);
      float scatter = exp(-r*r/(width*width))+.35*exp(-.18*r*r/(width*width));
      float flicker = .83+.17*sin(1.72*uClock+9.*b.x);
      vec3 hue = mix(vec3(.49,.78,1.),vec3(1.,.86,.58),.5+.5*sin(float(i)*3.7));
      glow += hue*scatter*exp(-.22*t-.094*s)*smoothstep(.12,1.25,s)*flicker;
    }
    float peak = max(glow.r,max(glow.g,glow.b));
    gl_FragColor = vec4(glow/max(.001,peak),min(.21,.23*peak)*uRays);
    #include <colorspace_fragment>
  }
`;

function bubbleLayer(q: QualityProfile, env: Environment, large: boolean) {
  const geometry = new PlaneGeometry(2, 2);
  const material = new ShaderMaterial({
    uniforms: { ...env, uWeight: { value: 0 } },
    defines: { LARGE: Number(large) },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      uniform float uP,uWeight;
      varying vec2 vPoint;
      varying float vAlpha,vPhase;
      float seed(float n) { return fract(sin(n*73.37+4.51)*1342.983); }
      void main() {
        float j = float(gl_InstanceID)+float(LARGE)*137.;
        float t = max(0.,uP-.56);
        float phase = j*2.399963 + t*1.6;
        float rise = t*(3.2+3.9*seed(j+11.));
        // Wrap in depth, with both ends invisible. Between wraps the camera
        // term cancels exactly, so each bubble rises in world Y.
        float depth = .16+4.8*fract(seed(j)+min(0.,cameraPosition.y-rise)/4.8);
        float span = 1./projectionMatrix[1][1];
        float aspect = projectionMatrix[1][1]/projectionMatrix[0][0];
        float spread = (.36+1.96*seed(j+7.))*span;
        vec2 radial = vec2(cos(phase)*aspect,sin(phase))*spread;
        vec2 sway = .064*vec2(sin(37.*t+j),cos(28.*t+j));
        float y = min(cameraPosition.y,rise)-depth;
        vec3 center = vec3(radial.x+sway.x,y,radial.y+sway.y-.32);
        vec4 pos = viewMatrix*vec4(center,1.);
        float radius = mix(.005,.017,pow(seed(j+8.),2.));
        #if LARGE
          radius = mix(.036,.098,seed(j+5.));
        #endif
        float d = -pos.z;
        float fade = smoothstep(.17,.56,depth)*(1.-smoothstep(4.21,4.94,depth));
        vAlpha = uWeight*fade*smoothstep(.19,.52,d)*exp(-.105*d);
        vPhase = phase+rise;
        pos.xy += position.xy*radius*vec2(1.,1.+.044*sin(vPhase));
        vPoint = position.xy;
        gl_Position = projectionMatrix*pos;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vPoint;
      varying float vAlpha,vPhase;
      uniform vec3 uBrand;
      void main() {
        float r = length(vPoint);
        float aa = min(.42,max(.012,fwidth(r)));
        float z = sqrt(max(0.,1.-r*r));
        vec3 n = vec3(vPoint,z);
        float rim = pow(1.-z,1.48);
        float glint = pow(max(0.,dot(n,normalize(vec3(.39,.58,.71)))),39.);
        float arc = exp(-78.*(r-.79)*(r-.79))*smoothstep(.08,.85,-vPoint.y);
        vec3 c = mix(uBrand,vec3(.65,.91,1.),.27+.66*rim);
        float alpha = .26+.64*rim+.86*glint+.36*arc;
        #if LARGE
          vec3 T = refract(vec3(0.,0.,-1.),n,1.333);
          vec3 spectrum = .5+.5*cos(14.*z+vPhase+vec3(.1,2.2,4.4));
          float focus = smoothstep(.03,.62,-T.y);
          c = mix(uBrand*.54,vec3(.37,.73,1.),.34+.39*focus+.24*rim);
          c += spectrum*(.074+.32*rim)+.27*arc;
          alpha = .095+.52*rim+.21*focus+.92*glint+.4*arc;
        #endif
        c += vec3(1.,.96,.85)*glint+vec3(.34,.32,.19)*arc;
        gl_FragColor = vec4(c,min(1.,alpha)*vAlpha*(1.-smoothstep(1.-aa,1.,r)));
        #include <colorspace_fragment>
      }
    `,
  });
  const count = large ? (q.tier === 'desktop-high' ? 24 : 18) : q.underwaterBubbleCount;
  const bubbles = new InstancedMesh(geometry, material, count);
  bubbles.frustumCulled = false;
  bubbles.renderOrder = large ? 45 : 44;
  return bubbles;
}

export function createUnderwaterField(
  scene: Scene,
  env: Environment,
  textures: DiveTextures,
  q: QualityProfile,
): DiveLayer {
  const screen = new PlaneGeometry(2, 2);
  const background = new Mesh(
    screen,
    new ShaderMaterial({
      uniforms: env,
      depthWrite: false,
      depthTest: false,
      vertexShader: rayVertex,
      fragmentShader: waterColumn,
    }),
  );
  const beams = Array.from({ length: q.godRayCount }, () => new Vector3());
  const volume = new Mesh(
    screen,
    new ShaderMaterial({
      uniforms: { ...env, uBeam: { value: beams }, uRays: { value: 0 } },
      defines: { RAYS: q.godRayCount },
      depthWrite: false,
      depthTest: false,
      transparent: true,
      vertexShader: rayVertex,
      fragmentShader: shafts,
    }),
  );
  background.renderOrder = -90;
  volume.renderOrder = 38;
  background.frustumCulled = volume.frustumCulled = false;
  const small = bubbleLayer(q, env, false);
  const large = bubbleLayer(q, env, true);
  scene.add(background, volume, small, large);
  const plants = (['slice', 'leaf', 'petal', 'blossom'] as const).map((kind) =>
    plantBatch(scene, kind, 3, env, textures, q),
  );
  const obj = new Object3D();
  return {
    name: 'UnderwaterField',
    resize() {},
    update({ p, underwater: uw, water, viewport }) {
      background.visible = water.underwaterWeight === 1;
      const rays = uw.activeWeight * (0.076 + 0.924 * uw.godRayWeight) * (1 - smooth(0.82, 0.92, p));
      volume.visible = rays > 0;
      volume.material.uniforms.uRays!.value = rays;
      const micro = windowWeight(0.56, 0.596, 0.875, 0.94, p);
      const glass = windowWeight(0.68, 0.746, 0.82, 0.925, p);
      small.visible = micro > 0;
      small.material.uniforms.uWeight!.value = micro;
      large.visible = glass > 0;
      large.material.uniforms.uWeight!.value = glass;
      for (const batch of plants) batch.reset();
      if (volume.visible) {
        const span = Math.min(viewport.aspect, 1.85);
        beams.forEach((b, i) => {
          const z = -0.45 - ((i * 1.37) % 1.86);
          const x = 1.66 + ((i + 0.5) / beams.length - 0.5) * span * 2.54 + 0.12 * Math.sin(6.2 * i);
          const slope =
            (waterHeight(x + 0.02, z, p, q.geometricWaveCount) -
              waterHeight(x - 0.02, z, p, q.geometricWaveCount)) /
            0.04;
          b.set(x, 0.145 * slope, z);
        });
        const alpha = windowWeight(0.58, 0.642, 0.754, 0.847, p) * uw.activeWeight;
        const count = q.tier === 'desktop-high' ? 10 : 5;
        for (let i = 0; i < count; i++) {
          const phase = i * 2.4,
            age = p - 0.54;
          const depth = 1.37 + ((i * 1.371) % 4.2);
          const x = (i % 2 ? -1 : 1) * (0.21 + 0.22 * ((i * 0.71) % 1)) * span * depth;
          const y = -1.42 - ((i * 0.863) % 3.14) + 1.54 * age;
          obj.position.set(x + 0.082 * Math.sin(age * 16 + phase), y, -depth);
          obj.rotation.set(
            0.47 + 0.32 * Math.cos(phase + age * 8),
            0.39 * Math.sin(phase + age * 7),
            phase + age * 2.3,
          );
          obj.scale.setScalar([0.119, 0.164, 0.059, 0.078][i % 4]!);
          plants[i % 4]!.add(obj, alpha * (0.71 - 0.21 * smooth(1, 4, depth)));
        }
      }
      for (const batch of plants) batch.commit();
    },
    dispose() {
      for (const batch of plants) batch.dispose();
      for (const mesh of [background, volume, small, large]) {
        mesh.removeFromParent();
        mesh.material.dispose();
      }
      screen.dispose();
      for (const layer of [small, large]) {
        layer.geometry.dispose();
        layer.dispose();
      }
    },
  };
}
