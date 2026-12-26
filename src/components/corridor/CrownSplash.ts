import {
  BackSide,
  BufferAttribute,
  DoubleSide,
  DynamicDrawUsage,
  FrontSide,
  InstancedBufferAttribute,
  InstancedMesh,
  Mesh,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import { sampleTimeline, smooth, waterHeight } from './timeline';
import type { DiveLayer, QualityProfile, SplashState } from './types';
import type { Environment } from './SkyCloudDome';

const tau = Math.PI * 2;
// Integer harmonics keep the wrap seamless. Phase warping breaks the
// picket-fence spacing, with isolated jets above a lower, curling sheet.
function lobes(a: number) {
  const warp = a + 0.049 * Math.sin(5 * a + 1.4) + 0.031 * Math.cos(3 * a);
  const fold = 0.5 + 0.5 * Math.sin(13 * warp + 0.71 * Math.cos(7 * a));
  return (0.46 + 0.29 * Math.sin(4 * a + 1.3) + 0.18 * Math.cos(9 * a)) * fold ** 3
    + 0.16 * Math.sin(7 * warp) + 0.09 * Math.sin(25 * a + 0.27);
}

export function crownPoint(
  out: Vector3,
  a: number,
  u: number,
  p: number,
  state: SplashState,
  waveCount: number,
  fit = 1,
) {
  const l = lobes(a),
    c = Math.cos(a),
    s = Math.sin(a);
  const spread = state.crownOpen * 0.098;
  const foot = state.crownRadius - spread - 0.016;
  const curl = Math.sin(Math.PI * u);
  const flare = (0.018 * Math.sin(5 * a + u) + 0.028 * l) * u * u;
  const r = foot + spread * u + flare - 0.024 * curl * state.crownOpen;
  const root = waterHeight(foot * c * fit, foot * s * fit, p, waveCount);
  const crest = (0.102 + 0.102 * l + 0.017 * Math.cos(3 * a)) * u + 0.016 * curl;
  return out.set(r * c * fit, root + state.crownHeightMask * crest, r * s * fit);
}

const filmVertex = /* glsl */ `
  varying vec3 vN,vWorld;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vN = normal;
    vWorld = position;
    gl_Position = projectionMatrix*viewMatrix*vec4(position,1.);
  }
`;
const filmFragment = /* glsl */ `
  varying vec3 vN,vWorld;
  varying vec2 vUv;
  uniform vec3 uSun;
  uniform float uWeight,uStrength,uSplash;
  void main() {
    vec3 V = normalize(cameraPosition-vWorld);
    vec3 N = normalize(vN);
    if (!gl_FrontFacing) N = -N;
    float rim = pow(1.-abs(clamp(dot(N,V),-1.,1.)),2.4);
    float a = vUv.x*6.2831853, h = vUv.y;
    float flow = 3.7*h-9.*uSplash;
    float channel = 26.*a+1.8*sin(11.*a+flow*.42)+.65*sin(7.*a-h);
    float streak = .5+.5*cos(channel+.68*sin(flow+5.*a));
    float thread = pow(streak,9.)*(.54+.46*cos(3.*flow+13.*a));
    float lip = smoothstep(.82,.98,h)*(1.-smoothstep(.976,1.,h));
    vec3 T = refract(-V,N,.75);
    float shine = pow(max(dot(reflect(-V,N),uSun),0.),36.);
    float edge = .37*rim+.25*streak+.18*abs(T.x)+.18*h;
    vec3 mint = mix(vec3(.013,.39,.49),vec3(.46,.99,.85),edge);
    vec3 color = mix(mint,vec3(1.,.905,.69),lip*(.48+.48*abs(dot(N,uSun))));
    color += vec3(.64,.84,1.)*(.6*thread+.54*shine+.16*rim);
    float thickness = .72+.23*sin(5.*a+1.7*sin(3.*a)+flow*.6)+.12*cos(17.*a-2.*h);
    float alpha = (.14+.22*rim+.42*lip+.39*thread+.24*shine)*uWeight*uStrength*thickness;
    alpha *= smoothstep(.0,.23,h)*(1.-smoothstep(.976,1.,h));
    gl_FragColor = vec4(color,alpha*smoothstep(.045,.136,length(cameraPosition-vWorld)));
    #include <colorspace_fragment>
  }
`;

function sprayAngles(n: number) {
  const peaks: number[] = [];
  const step = tau / n;
  for (let j = 0; j < n; j++) {
    const a = j * step;
    if (lobes(a) >= lobes(a - step) && lobes(a) > lobes(a + step)) peaks.push(a);
  }
  return peaks;
}

// Thin tapered ribbons follow the current lip. Dissolve the ends into
// a widening halo of spray, without a second opaque shell.
function makeSpray(peaks: number[], env: Environment) {
  const geometry = new PlaneGeometry(2, 1, 1, 10);
  const count = peaks.length * 2;
  const tips = new InstancedBufferAttribute(new Float32Array(count * 3), 3);
  tips.setUsage(DynamicDrawUsage);
  geometry.setAttribute('aTip', tips);
  const material = new ShaderMaterial({
    uniforms: { ...env, uFit: { value: 1 }, uSpray: { value: 0 }, uSplash: { value: 0 } },
    transparent: true, depthWrite: false, side: DoubleSide, forceSinglePass: true,
    vertexShader: /* glsl */ `
      attribute vec3 aTip;
      uniform float uSplash,uFit;
      varying vec2 vQ;
      varying float vSeed;
      void main() {
        float j = float(gl_InstanceID);
        float seed = fract(.618034*j+.24);
        float t = uv.y;
        vec2 dir = normalize(aTip.xz);
        vec2 tangent = vec2(-dir.y,dir.x);
        vec3 p = aTip;
        float arc = t*(.23+.77*seed)*smoothstep(.03,.21,uSplash);
        p.xz += uFit*arc*(dir*(.042+.095*uSplash)+tangent*.048*sin(8.*j+1.7*t));
        p.y += arc*(.135-.092*t)-.008;
        vec4 mv = viewMatrix*vec4(p,1.);
        mv.xy += uFit*position.x*vec2(tangent.x,-tangent.y)*(.009+.021*t);
        gl_Position = projectionMatrix*mv;
        vQ = vec2(position.x,t);
        vSeed = j;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vQ;
      varying float vSeed;
      uniform float uSpray,uSplash;
      void main() {
        float t = vQ.y;
        float f = abs(vQ.x+.047*sin(9.*t+vSeed));
        float w = .135*(1.-t)+.018;
        float silk = 1.-smoothstep(.0,w+fwidth(f),f);
        vec2 cell = (vQ-vec2(0.,uSplash*2.))*vec2(6.,15.);
        float hash = fract(sin(dot(floor(cell),vec2(47.31,13.72))+vSeed)*153.21);
        float mist = smoothstep(.69,.98,hash)*(1.-smoothstep(.0,.5,length(fract(cell)-.5)));
        float fade = smoothstep(.0,.09,t)*(1.-smoothstep(.48,1.,t));
        float fracture = .5+.5*sin(19.*t+vSeed*17.-uSplash*27.);
        float strand = silk*(.26+.35*fracture)*(1.-smoothstep(.17,.84,t));
        float alpha = (strand+(.68*mist+.089)*(1.-smoothstep(.14,1.,f)))*fade;
        gl_FragColor = vec4(mix(vec3(.61,.91,1.),vec3(1.,.96,.78),silk),alpha*uSpray);
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new InstancedMesh(geometry, material, count);
  mesh.frustumCulled = false;
  mesh.renderOrder = 40;
  return { mesh, tips };
}

function makeDrops(q: QualityProfile, env: Environment, peaks: number[]) {
  const desktop = q.tier === 'desktop-high';
  const count = desktop ? 88 : 40;
  const geometry = new SphereGeometry(1, desktop ? 14 : 10, desktop ? 10 : 8);
  const birth = new Float32Array(count * 4), velocity = new Float32Array(count * 4);
  const origin = new Vector3();
  for (let i = 0; i < count; i++) {
    const a = peaks[i % peaks.length]!;
    const f = (i * 0.618034 + 0.19) % 1;
    const p = 0.513 + 0.019 * f;
    const { splash } = sampleTimeline(p);
    crownPoint(origin, a, 1, p, splash, q.geometricWaveCount);
    birth.set([origin.x, origin.y, origin.z, splash.clock], i * 4);
    const angle = a + 0.22 * Math.sin(i * 11.8);
    // Stagger the release and fan the faster droplets toward the long
    // axis of the frame. Allow for gravity and perspective at 54%.
    const speed = 0.96 + 1.16 * ((i * 0.371) % 1);
    velocity.set([
      speed * Math.cos(angle),
      0.31 + 0.58 * ((i * 0.317) % 1),
      speed * Math.sin(angle),
      0.003 + 0.011 * ((i * 0.439) % 1) ** 2,
    ], i * 4);
  }
  geometry.setAttribute('aBirth', new InstancedBufferAttribute(birth, 4));
  geometry.setAttribute('aVelocity', new InstancedBufferAttribute(velocity, 4));
  const material = new ShaderMaterial({
    uniforms: { ...env, uFit: { value: 1 }, uSplash: { value: 0 }, uDrops: { value: 0 } },
    depthWrite: false, transparent: true,
    vertexShader: /* glsl */ `
      attribute vec4 aBirth, aVelocity;
      uniform float uSplash,uDrops,uLand,uFit;
      varying vec3 vN,vView;
      varying float vAlpha;
      void main() {
        float t = max(0.,uSplash-aBirth.w);
        vec3 velocity = aVelocity.xyz;
        velocity.xz *= mix(vec2(.72,1.27),vec2(1.18,.61),uLand);
        vec3 x = aBirth.xyz+velocity*t-vec3(0.,1.94*t*t,0.);
        x.xz *= uFit;
        vec4 center = viewMatrix*vec4(x,1.);
        vAlpha = uDrops*smoothstep(.08,.24,-center.z)*smoothstep(0.,.013,t);
        vN = mat3(viewMatrix)*normal;
        center.xyz += vN*aVelocity.w;
        vView = -center.xyz;
        gl_Position = projectionMatrix*center;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vN,vView;
      varying float vAlpha;
      void main() {
        vec3 N = normalize(vN), V = normalize(vView);
        vec3 H = normalize(V+normalize(vec3(.52,.76,.39)));
        vec3 T = refract(-V,N,.75);
        float rim = pow(1.-max(0.,dot(N,V)),1.7);
        float focus = smoothstep(.02,.34,T.y+.13*T.x);
        float spec = pow(max(0.,dot(N,H)),48.);
        vec3 c = mix(vec3(.047,.34,.62),vec3(.61,.99,.92),focus);
        c = mix(c,vec3(.009,.103,.24),rim*.82);
        c += vec3(1.,.96,.84)*(1.29*spec+.39*rim*smoothstep(-.1,.72,N.y));
        gl_FragColor = vec4(c,vAlpha*min(.98,.61+.27*rim+.5*spec+.13*focus));
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new InstancedMesh(geometry, material, count);
  mesh.renderOrder = 41;
  mesh.frustumCulled = false;
  return mesh;
}

export function createCrownSplash(scene: Scene, env: Environment, q: QualityProfile): DiveLayer {
  const n = q.crownSegRadial,
    rows = q.crownSegHeight;
  const geometry = new PlaneGeometry(1, 1, n, rows);
  const pos = geometry.getAttribute('position') as BufferAttribute;
  const normal = geometry.getAttribute('normal') as BufferAttribute;
  pos.setUsage(DynamicDrawUsage);
  normal.setUsage(DynamicDrawUsage);
  const strength = { value: 0 },
    clock = { value: 0 };
  const membranes = [BackSide, FrontSide].map((side, i) => {
    const material = new ShaderMaterial({
      uniforms: { ...env, uWeight: strength, uSplash: clock, uStrength: { value: i ? 0.91 : 0.53 } },
      vertexShader: filmVertex,
      fragmentShader: filmFragment,
      transparent: true,
      depthWrite: false,
      side,
    });
    const mesh = new Mesh(geometry, material);
    mesh.renderOrder = 30 + i;
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  });
  const peaks = sprayAngles(n);
  const spray = makeSpray(peaks, env);
  const drops = makeDrops(q, env, peaks);
  scene.add(spray.mesh, drops);
  const point = new Vector3(),
    du = new Vector3(),
    da = new Vector3();
  const index = (i: number, j: number) => j * (n + 1) + i;
  let fit = 1;
  return {
    name: 'CrownSplash',
    resize({ aspect }) {
      // Reserve an 8% margin on either side of the widest jet at peak.
      fit = Math.min(1, 1.72 * aspect);
      spray.mesh.material.uniforms.uFit!.value = drops.material.uniforms.uFit!.value = fit;
    },
    update({ p, splash, water }) {
      clock.value = splash.clock;
      strength.value =
        splash.crownHeightMask * (1 - smooth(0.545, 0.578, p)) * (1 - water.underwaterWeight);
      const release = 1 - smooth(0.554, 0.582, p);
      const weight = splash.dropletWeight * release;
      drops.visible = weight > 0;
      spray.mesh.visible = weight > 0 && strength.value > 0;
      spray.mesh.material.uniforms.uSpray!.value = weight * (1 - smooth(0.56, 0.578, p));
      spray.mesh.material.uniforms.uSplash!.value = splash.clock;
      drops.material.uniforms.uDrops!.value = weight;
      drops.material.uniforms.uSplash!.value = splash.clock;
      for (const mesh of membranes) mesh.visible = strength.value > 0;
      if (!strength.value) return;
      if (spray.mesh.visible) {
        for (let i = 0; i < spray.mesh.count; i++) {
          const a = peaks[i % peaks.length]! + 0.065 * Math.sin(i * 13.4);
          crownPoint(point, a, 1, p, splash, q.geometricWaveCount, fit);
          spray.tips.setXYZ(i, point.x, point.y, point.z);
        }
        spray.tips.needsUpdate = true;
      }
      for (let i = 0; i <= n; i++)
        for (let j = 0; j <= rows; j++) {
          crownPoint(point, (tau * (i % n)) / n, 1 - j / rows, p, splash, q.geometricWaveCount, fit);
          pos.setXYZ(index(i, j), point.x, point.y, point.z);
        }
      // Periodic centered tangents, including both duplicated UV seam vertices.
      for (let i = 0; i <= n; i++)
        for (let j = 0; j <= rows; j++) {
          da.fromBufferAttribute(pos, index((i + 1) % n, j)).sub(
            point.fromBufferAttribute(pos, index((i + n - 1) % n, j)),
          );
          du.fromBufferAttribute(pos, index(i, Math.max(0, j - 1))).sub(
            point.fromBufferAttribute(pos, index(i, Math.min(rows, j + 1))),
          );
          point.crossVectors(da, du).normalize();
          normal.setXYZ(index(i, j), point.x, point.y, point.z);
        }
      pos.needsUpdate = normal.needsUpdate = true;
    },
    dispose() {
      for (const m of membranes) {
        m.removeFromParent();
        m.material.dispose();
      }
      geometry.dispose();
      for (const mesh of [drops, spray.mesh]) {
        mesh.removeFromParent();
        mesh.material.dispose();
        mesh.geometry.dispose();
        mesh.dispose();
      }
    },
  };
}
