import {
  BufferGeometry,
  DoubleSide,
  EqualDepth,
  Float32BufferAttribute,
  Mesh,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector4,
} from 'three';
import { RIPPLE_EVENTS, shorelineZ, WATER_IOR, WATER_WAVES } from './timeline';
import { rayVertex, shoreGLSL, skyGLSL, type DiveTextures, type Environment } from './SkyCloudDome';
import type { DiveLayer, QualityProfile } from './types';

// A single indexed surface. Split only the triangles adjoining the aperture
// into fans that reference the actual fine edge. No overlapping skirts or T-junctions.
export function oceanGeometry(q: QualityProfile) {
  const nx = q.oceanMainSegX,
    nz = q.oceanMainSegZ,
    n = q.oceanImpactSeg;
  const m = n === 96 ? 16 : 12;
  const left = (nx - m) / 2,
    top = Math.floor((nz - m) * 0.61);
  const half = q.oceanImpactSpan / 2;
  const vertices: number[] = [],
    faces: number[] = [];
  function point(x: number, z: number) {
    vertices.push(x, shorelineZ(x), z);
    return vertices.length / 3 - 1;
  }
  const fine = (x: number, z: number) => z * (n + 1) + x;
  for (let z = 0; z <= n; z++)
    for (let x = 0; x <= n; x++) {
      point(half * ((2 * x) / n - 1), half * ((2 * z) / n - 1));
      if (x && z) {
        const k = fine(x, z);
        faces.push(k - n - 2, k - 1, k - n - 1, k - n - 1, k - 1, k);
      }
    }
  function axis(i: number, start: number, end: number, extent: number) {
    if (i >= start && i <= start + m) return half * ((2 * (i - start)) / m - 1);
    const side = i < start ? -1 : 1;
    const count = side < 0 ? start : end - start - m;
    const d = side < 0 ? start - i : i - start - m;
    return side * (half + d * 0.12 + (extent - half - count * 0.12) * (d / count) ** 3);
  }
  const grid: number[] = [];
  for (let z = 0; z <= nz; z++)
    for (let x = 0; x <= nx; x++) {
      const ix = x - left,
        iz = z - top;
      grid.push(
        ix >= 0 && iz >= 0 && ix <= m && iz <= m
          ? fine((ix * n) / m, (iz * n) / m)
          : point(axis(x, left, nx, 106), axis(z, top, nz, z < top ? 109 : 25)),
      );
    }
  const fineEnd = (n + 1) ** 2;
  function triangle(a: number, b: number, c: number) {
    if (a < fineEnd && b < fineEnd) {
      const step = ((b - a) * m) / n;
      for (let j = 0; j < n / m; j++) faces.push(a + j * step, a + (j + 1) * step, c);
    } else if (b < fineEnd && c < fineEnd) triangle(b, c, a);
    else if (c < fineEnd && a < fineEnd) triangle(c, a, b);
    else faces.push(a, b, c);
  }
  for (let z = 0; z < nz; z++)
    for (let x = 0; x < nx; x++) {
      if (x >= left && x < left + m && z >= top && z < top + m) continue;
      const k = z * (nx + 1) + x;
      const a = grid[k]!,
        b = grid[k + 1]!,
        c = grid[k + nx + 1]!,
        d = grid[k + nx + 2]!;
      triangle(a, c, b);
      triangle(b, c, d);
    }
  const mesh = new BufferGeometry();
  mesh.setAttribute('position', new Float32BufferAttribute(vertices, 3));
  mesh.setIndex(faces);
  return mesh;
}

// Generate constants from the frozen table. Evaluate h and its analytic
// gradient together, including the derivatives of the mask and the Gaussian rim.
function heightGLSL(q: QualityProfile) {
  const f = (x: number) => x.toFixed(10);
  const waves = WATER_WAVES.slice(0, q.geometricWaveCount).map((w) => {
    const k = (2 * Math.PI) / w.wavelength;
    return `wave(h,drift,jac,x,vec2(${f(k * w.dirX)},${f(k * w.dirZ)}),${f(w.amplitude)},${f(w.phase)}-${f(w.speed)}*uClock,0.);`;
  });
  // Wavelength, amplitude, heading, phase. Only these waves use wall time.
  const live = [
    [15.7, 0.245, 78, 1.3], [10.3, 0.158, 124, 4.9], [8.1, 0.114, 38, 2.6],
    [4.67, 0.083, 102, 0.2], [2.83, 0.044, -47, 3.7],
    [1.79, 0.027, 61, 5.6], [1.17, 0.014, 151, 2.1],
  ] as const;
  const swells = live.slice(0, q.tier === 'desktop-high' ? 7 : 5).map(([length, a, angle, phase]) => {
    const k = 2 * Math.PI / length;
    const theta = angle * Math.PI / 180;
    return `wave(h,drift,jac,x,vec2(${f(k * Math.cos(theta))},${f(k * Math.sin(theta))}),${f(a)},${f(phase)}-${f(Math.sqrt(9.81 * k))}*clock,.78);`;
  });
  const rings = RIPPLE_EVENTS.map(
    (e) =>
      `ripple(h,x-vec2(${f(e.centerX)},${f(e.centerZ)}),uP-${f(e.hitP)},vec4(${f(e.amplitude)},${f(e.radialSpeed)},${f((2 * Math.PI) / e.wavelength)},${f(e.decay)}),${f(e.sigma ** 2)});`,
  );
  return /* glsl */ `
    uniform float uP, uClock, uMask, uPit, uLiveTime, uLiveMix, uLiveShade;
    float shoreAt(vec2 x) { return 5.4-.52*x.x+.14*sin(1.3*x.x)-x.y; }
    void wave(inout vec3 h, inout vec2 drift, inout mat2 jac, vec2 x, vec2 k,
              float a, float phase, float steepness) {
      float phi = dot(k,x)+phase;
      vec2 sc = vec2(sin(phi),cos(phi));
      h += a*vec3(sc.x, k*sc.y);
      vec2 orbit = steepness*a*normalize(k);
      drift += orbit*sc.y;
      jac -= outerProduct(orbit,k)*sc.x;
    }
    void ripple(inout vec3 h, vec2 d, float t, vec4 waveSpec, float variance) {
      if (t <= 0.) return;
      float E = smoothstep(0.,.006,t)*exp(-waveSpec.w*t);
      if (E < .002) return;
      float r = length(d), q = r-waveSpec.y*t;
      float g = exp(-.5*q*q/variance);
      if(g < .002) return;
      float s = sin(q*waveSpec.z);
      h += waveSpec.x*E*g*vec3(s,d/max(.00001,r)*(waveSpec.z*cos(q*waveSpec.z)-q*s/variance));
    }
    vec3 water(vec2 x, out vec2 drift) {
      drift = vec2(0.);
      mat2 jac = mat2(1.);
      vec3 h = vec3(0.);
      if (uLiveMix<1.) {
        ${waves.join('\n')}
      }
      if (uLiveMix>0.) {
        vec3 contact = h;
        h = vec3(0.);
        float clock = .68*uLiveTime + .4*uClock;
        ${swells.join('\n')}
        // Attenuate the swell over the sand shelf. The shared contact field
        // is restored before any ripple event, including horizontal drift.
        float weight = uLiveMix*mix(.32,1.,smoothstep(0.,6.,shoreAt(x)));
        drift *= weight;
        h = contact*(1.-uLiveMix) + h*weight;
        h.yz = inverse(mat2(1.) + weight*(jac-mat2(1.)))*h.yz;
      }
      float r = length(x);
      if (uP>.34 && r<9.) {
        ${rings.join('\n')}
      }
      if (r<.88 && (uMask>0. || uPit>.000001)) {
        float t = clamp((r-.32)/.56,0.,1.);
        float mask = uMask*(1.-smoothstep(.32,.88,r));
        float slope = uMask*6.*t*(1.-t)/.56;
        float pit = -uPit*exp(-.5*r*r/(.13*.13));
        float rim = .34*uPit*exp(-.5*(r-.22)*(r-.22)/(.048*.048));
        float dy = slope*h.x - pit*r/(.13*.13) - rim*(r-.22)/(.048*.048);
        drift *= 1.-mask;
        h = (1.-mask)*h + vec3(pit+rim, dy*x/max(.00001,r));
      }
      return h;
    }
  `;
}

const surfaceVertex = /* glsl */ `
  varying vec3 vWorld;
  varying vec2 vParam;
  uniform float uDelta;
  void main() {
    vec2 x = position.xz;
    vParam = x;
    vec2 drift;
    float distant = 1.-smoothstep(25.,76.,length(x));
    float h = water(x,drift).x*distant;
    x += drift*distant*smoothstep(-.4,1.2,position.y-x.y);
    float vShore = shoreAt(x);
    // Join the sloping exposed beach to the film, never raise the underside.
    float bed = -.135*vShore;
    h = mix(h,max(h,bed),smoothstep(-.2,.12,-vShore)*smoothstep(.04,.22,uDelta));
    vWorld = vec3(x.x,h,x.y);
    gl_Position = projectionMatrix * viewMatrix * vec4(vWorld,1.);
  }
`;

const surfaceFragment = /* glsl */ `
  #ifdef WATER_EXTENSION
  varying vec3 vRay;
  vec3 vWorld;
  vec2 vParam;
  #else
  varying vec3 vWorld;
  varying vec2 vParam;
  #endif
  uniform float uDelta, uReflect, uHint, uWindow;
  uniform vec4 uHero, uFloat[2];
  uniform sampler2D uFruit;
  const float eta = ${WATER_IOR};
  float fresnel(float c) {
    float f0 = (eta-1.)/(eta+1.);
    return f0*f0+(1.-f0*f0)*pow(1.-clamp(c,0.,1.),5.);
  }
  // Quintic value noise and its analytic gradient. Rotate the individual
  // bands so that their stationary points never line up across octaves.
  float hashWater(vec2 p) {
    vec3 a = fract(p.xyx * vec3(.1031,.1030,.0973));
    a += dot(a, a.yzx + 33.33);
    return fract((a.x + a.y)*a.z);
  }
  vec3 noiseD(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f*f*f*(f*(f*6.-15.)+10.);
    vec2 du = 30.*f*f*(f-1.)*(f-1.);
    float a = hashWater(i), b = hashWater(i+vec2(1.,0.));
    float c = hashWater(i+vec2(0.,1.)), d = hashWater(i+1.);
    float crossTerm = a-b-c+d;
    return vec3(a+dot(vec2(b-a,c-a),u)+crossTerm*u.x*u.y,
                du*(vec2(b-a,c-a)+crossTerm*u.yx));
  }
  vec2 windSlopes(vec2 x, float time, float px) {
    mat2 rot = mat2(.7986,.6018,-.6018,.7986);
    vec2 a = x - vec2(.29,.56)*time, b = x + vec2(.37,-.21)*time;
    vec2 warp = vec2(noiseD(a*.72).x,noiseD(b*.91+8.).x)-.5;
    vec2 p = rot*(a+.48*warp);
    vec2 q = (b-.28*warp)*rot;
    vec2 detail = .139*(noiseD(p*1.84).yz*rot)*(1.-smoothstep(.12,.41,px));
    detail += .105*(rot*noiseD(q*4.73).yz)*(1.-smoothstep(.06,.19,px));
    #if DETAIL == 2
      detail += .071*(noiseD(rot*p*11.9).yz*rot*rot)*(1.-smoothstep(.022,.086,px));
    #endif
    return detail;
  }
  // Warped triangular lattice. The gap between the largest two hexagonal
  // projections gives a branching light web without a Voronoi search.
  float web(vec2 x, float phase) {
    x += .24*sin(x.yx*1.69+phase) + .14*sin(vec2(x.x+x.y,x.y-x.x)*2.2-phase*.79);
    vec2 cell = vec2(1.,1.732051);
    vec2 a = mod(x,cell)-.5*cell, b = mod(x+.5*cell,cell)-.5*cell;
    vec2 d = abs(dot(a,a)<dot(b,b) ? a : b);
    float gap = .5-max(d.x,dot(d,vec2(.5,.866025)));
    float aa = max(fwidth(gap),.004);
    return (1.-smoothstep(.006,.032+aa,gap))*(1.-smoothstep(.07,.22,aa));
  }
  float thin(float sd) {
    float aa = max(.00025,fwidth(sd));
    return 1.-smoothstep(.35*aa,1.65*aa,abs(sd));
  }
  float bubble(vec3 hit, vec3 ray, vec3 center, float r) {
    vec3 to = center-hit;
    float q = length(to-ray*dot(ray,to))/r;
    float edge = pow(1.-sqrt(max(0.,1.-q*q)),2.);
    return (thin(q-1.)+.47*edge*(1.-smoothstep(.98,1.022,q)))*step(0.,dot(ray,to));
  }
  vec3 echoes(vec3 x, vec3 T) {
    float glass = bubble(x,T,vec3(-.264,-.21,-.242),.068)
      + bubble(x,T,vec3(.247,-.285,-.192),.092)
      + bubble(x,T,vec3(-.217,-.353,.159),.081)
      + bubble(x,T,vec3(.238,-.188,.181),.057);
    vec2 id = x.xz+T.xz*max(0.,(x.y+.32)/max(.01,-T.y));
    glass += .87*thin(length(id-vec2(.029,.023))-.367)
      +.68*thin(length(id+vec2(.066,.02))-.452);
    vec2 gem = abs(abs(id-vec2(.008,-.03))-vec2(.139,.268));
    float crystal = 1.-smoothstep(.009,.016,dot(gem,vec2(1.,.62)));
    return vec3(.71,.97,1.)*min(1.,glass) + vec3(1.,.63,.12)*crystal;
  }
  // Local reflected/refracted ray against the same sphere as the depth proxy.
  vec4 fruitRay(vec3 origin,vec3 dir,vec4 fruit,float blur) {
    vec3 d = fruit.xyz-origin;
    float t = dot(d,dir);
    vec3 q = (dir*t-d)/fruit.w;
    float rr = dot(q,q);
    float aa = max(fwidth(rr),.008)+blur;
    vec3 n = q - dir*sqrt(max(0.,1.-rr));
    vec2 uv = vec2(.492,.465) + vec2(.429,.4)*vec2(n.x,dot(n,vec3(0.,-dir.z,dir.y)));
    vec4 paint = pigment(texture2D(uFruit,uv,blur*7.));
    vec3 gold = mix(vec3(1.,.49,.014),paint.rgb,paint.a);
    return vec4(gold,(1.-smoothstep(1.-aa,1.+aa,rr))*smoothstep(-.02,.045,t));
  }
  vec3 fromBelow(vec3 I, vec3 N, float dist) {
    float cosI = clamp(dot(I,N),0.,1.);
    float k = 1.-eta*eta*(1.-cosI*cosI);
    float aa = max(.002,fwidth(k));
    vec3 R = reflect(I,-N);
    vec3 reflected = uBrand*(.86+.18*R.y)+vec3(.013,.085,.065)*(1.+N.z);
    vec3 T = refract(I,-N,eta);
    // Soften the Snell critical boundary so overhead ripples glow silkily instead of hard cutout rings.
    vec3 transmitted = skyLight(k>0. ? T : I, vWorld, false);
    vec3 softSky = mix(vec3(.22, .72, .82), transmitted, .72);
    float softPass = smoothstep(-.12-aa,.26+aa,k)*(1.-.80*fresnel(sqrt(max(0.,k))));
    vec3 c = mix(reflected,softSky,softPass);
    for (int i=0;i<2;i++) {
      vec4 fruit = fruitRay(vWorld,I,uFloat[i],.16);
      vec3 backlit = fruit.rgb*vec3(1.16,.84,.28)+vec3(.14,.085,.022);
      c = mix(c,backlit,fruit.a*.84);
    }
    vec3 fog = waterColumn(I,uBrand,uDelta,uP,uClock);
    return mix(fog,c,uWindow*exp(-.069*dist)*smoothstep(.04,.34,I.y));
  }
  vec3 fromAbove(vec3 I,vec3 N,vec3 waveState,float dist) {
    vec3 R = reflect(I,N);
    vec3 T = refract(I,N,1./eta);
    float vShore = shoreAt(vWorld.xz);
    float coast = (1.-smoothstep(1.3,4.6,vShore))*(1.-smoothstep(.12,.25,uP));
    float surge = sin(1.64*uLiveTime+.81*vWorld.x+1.4*waveState.x);
    float tide = vShore + 1.34*waveState.x + .27*surge*coast;
    float depth = max(0.,.31*vShore+waveState.x);
    // Intersect the refracted ray and local tangent plane of the slanted
    // sand bed. No screen-space translation enters this coordinate.
    float slope = -.52+.182*cos(1.3*vWorld.x);
    float s = depth / max(.065,-T.y+.31*(T.z-slope*T.x));
    vec3 B = vWorld+s*T;
    float phase = uClock*.62 + .74*uLiveTime;
    float c = web(B.xz*2.8,phase);
    #if CAUSTICS == 2
      c = .65*c+.35*web(mat2(.82,.573,-.573,.82)*B.xz*4.7,-phase*.72);
    #endif
    c = pow(clamp(c,0.,1.),2.4);
    vec3 trans = exp(-vec3(.42,.115,.075)*s);
    vec3 pool = mix(vec3(.006,.105,.325),vec3(.008,.266,.55),exp(-.31*depth));
    vec3 sandLight = vec3(.32,.69,.59)+vec3(1.,.82,.47)*c*.49;
    vec3 shallow = mix(vec3(.008,.45,.55),sandLight,trans*exp(-.4*s));
    vec3 color = mix(pool,shallow,coast);
    float rake = .46+.54*smoothstep(1.,8.,dist);
    // Use the apparent sun position calibrated by the sky dome.
    vec3 sun = normalize(vec3(uSun.xy*uSunScale,uSun.z));
    float face = dot(N.xz,normalize(sun.xz));
    float high = smoothstep(-.08,.39,waveState.x);
    float backlight = smoothstep(.12,.94,dot(I.xz,normalize(sun.xz)));
    float crestLight = high*smoothstep(-.24,.29,-face+.10*backlight);
    float volume = .76+.34*high+.92*face;
    color *= mix(.94+rake*(.64*face+.83*waveState.x),max(.44,volume),uLiveShade);
    color += mix(vec3(.014,.11,.13),vec3(.032,.36,.239),uLiveShade)
      *crestLight*(.55+.65*backlight);
    float F = fresnel(dot(-I,N));
    vec3 sky = mix(vec3(.105,.507,.89),vec3(.84,.962,1.),smoothstep(.21,.88,R.y));
    // Skylight grazes the windward facets while the lee stays sapphire.
    float facet = smoothstep(.035,.19,R.y)*(1.-smoothstep(.19,.49,R.y));
    sky += vec3(.29,.32,.31)*facet*uLiveShade;
    color = mix(color,sky,(.05+.43*F)*smoothstep(-.17,.10,R.y));
    // Normalized GGX lobe, broadened for the unresolved slope variance.
    vec3 H = normalize(sun-I);
    float nh = clamp(dot(N,H),0.,1.);
    float px = length(fwidth(vWorld.xz));
    float rough = .041+.077*smoothstep(.025,.32,px);
    float a2 = rough*rough;
    float lobe = a2 / (1.-nh*nh*(1.-a2));
    float corridor = smoothstep(.885,.998,dot(I.xz,normalize(sun.xz))/max(.001,length(I.xz)));
    float glint = corridor*(1.-smoothstep(.22,.76,px))*(1.34*lobe*lobe+.16*lobe);
    color += vec3(1.,.75,.31)*glint;
    float broken = 2.*noiseD(vWorld.xz*3.7+N.xz*1.8-phase*.26).x-1.;
    float caps = smoothstep(.26,.52,waveState.x)*smoothstep(.19,.43,length(N.xz))
      *smoothstep(.12,.76,broken)*(1.-smoothstep(.038,.17,px));
    color = mix(color,vec3(.78,1.,.99),caps*.68*uLiveShade);
    // Wind-facing crest, broken mint foam and the thin receding waterline.
    float run = tide+.09*sin(vWorld.x*5.7+sin(vWorld.z*9.)+phase);
    float crest = smoothstep(.032,.136,waveState.x+.19*waveState.z);
    float near = 1.-smoothstep(1.4,4.,tide);
    float lace = web(vWorld.xz*4.3+N.xz*.64,phase*.71);
    float roller = run - 1.6 + .48*surge - .36*sin(vWorld.x*1.26+phase) - .17*sin(vWorld.x*2.4-phase);
    float breaker = bell(roller/.26)*rake*(.59+.22*broken+.19*lace);
    float surf = near*crest*(.16+.78*lace+.29*max(broken,0.))*smoothstep(.16,.7,tide)+breaker;
    float foam = clamp(surf+bell(run/.145)*(.69+.38*lace)+.43*lace*bell(run/.5),0.,.94);
    vec3 offshore = color;
    color += vec3(.056,.22,.14)*near*crest;
    color = mix(color,vec3(.009,.47,.395),.53*rake*bell((roller+.52)/.46));
    color = mix(offshore,littoral(vWorld.xz,vShore,smoothstep(-.13,.32,tide),foam,glint,color),coast);
    if(uReflect>0.) {
      vec3 mirrorN = normalize(mix(vec3(0.,1.,0.),N,.29));
      vec4 img = fruitRay(vWorld,reflect(I,mirrorN),uHero,.185);
      color = mix(color,img.rgb,img.a*uReflect*(.42+.29*F));
      color *= 1.-.19*uReflect*bell(length(vWorld.xz-uHero.xz)/.207);
    }
    if(uHint>0.) color += uHint*.102*dot(color,vec3(.213,.715,.072))*echoes(vWorld,T);
    if(uP>.5 && uP<.59) {
      float pit = uPit/.135;
      float r = length(vWorld.xz);
      color = mix(color,vec3(.008,.183,.389),pit*.64*bell((r-.166)/.068));
      float lip = .232+.009*sin(41.*vWorld.x+5.*sin(14.*vWorld.z));
      color += vec3(.14,.26,.32)*pit*bell((r-lip)/.019);
    }
    // The finite mesh and the sky use identical angular haze at the horizon.
    float haze = smoothstep(28.,96.,dist);
    return mix(color,seaHaze(I),haze);
  }
  void main() {
    #ifdef WATER_EXTENSION
      // Some tiled rasterizers lose a clipped edge cell on very close
      // approaches. Only reconstruct samples with untouched (clear) depth.
      vec3 ray = normalize(vRay);
      if (ray.y>=-.035) discard;
      vWorld = cameraPosition-ray*(cameraPosition.y/ray.y);
      if (length(vWorld-cameraPosition)>72.) discard;
      vec2 shift = vec2(0.);
      for (int j=0;j<2;j++) {
        vParam = vWorld.xz-shift;
        float surface = water(vParam,shift).x;
        vWorld = cameraPosition + ray*((surface-cameraPosition.y)/ray.y);
      }
      vParam = vWorld.xz-shift;
    #endif
    vec3 sight = vWorld-cameraPosition;
    float dist = length(sight);
    vec3 I = sight/max(.0001,dist);
    vec2 drift;
    vec3 w = water(vParam,drift);
    vec2 x = vWorld.xz;
    float px = length(fwidth(x));
    vec2 slope = w.yz*(1.-smoothstep(.22,1.9,px));
    vec2 detail = windSlopes(x,uClock*.32 + (uLiveShade>0. ? uLiveTime : 0.),px);
    if (uLiveShade>0. && uLiveShade<1.) detail = mix(windSlopes(x,uClock*.32,px),detail,uLiveShade);
    slope += detail;
    vec3 N = normalize(vec3(-slope.x,1.,-slope.y));
    vec3 color = uDelta<0. ? fromBelow(I,N,dist) : fromAbove(I,N,w,dist);
    if (abs(uDelta)<.27) {
      color = mix(waterColumn(I,uBrand,uDelta,uP,uClock),color,smoothstep(.045,.27,abs(uDelta)));
    }
    gl_FragColor = vec4(max(color,vec3(0.)),1.);
    #include <colorspace_fragment>
  }
`;

export function createOceanSurface(
  scene: Scene,
  env: Environment,
  textures: DiveTextures,
  q: QualityProfile,
  floating: Vector4[],
): DiveLayer {
  const uniforms = {
    ...env,
    uFruit: { value: textures.get('botanical:whole') },
    uMask: { value: 0 },
    uPit: { value: 0 },
    uWindow: { value: 0 },
    uReflect: { value: 0 },
    uHint: { value: 0 },
    uHero: { value: new Vector4() },
    uFloat: { value: floating },
  };
  const surface = heightGLSL(q);
  const material = new ShaderMaterial({
    uniforms,
    side: DoubleSide,
    defines: { CAUSTICS: q.causticLayers, DETAIL: q.detailNormalLayers },
    vertexShader: surface + surfaceVertex,
    fragmentShader: surface + skyGLSL + shoreGLSL + surfaceFragment,
  });
  const mesh = new Mesh(oceanGeometry(q), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 20;
  const extension = new Mesh(
    new PlaneGeometry(2, 2),
    new ShaderMaterial({
      uniforms,
      depthFunc: EqualDepth,
      depthWrite: false,
      defines: { ...material.defines, WATER_EXTENSION: 1 },
      vertexShader: rayVertex,
      fragmentShader: material.fragmentShader,
    }),
  );
  extension.frustumCulled = false;
  extension.renderOrder = 21;
  scene.add(mesh, extension);
  return {
    name: 'OceanSurface',
    resize() {}, // Topology changes only on a quality tier change.
    update({ water, hero, underwater, p }) {
      mesh.visible = p < 0.86;
      // After contact the real fruit and its leaves render through the film.
      // The clear-depth repair pass is only needed at grazing angles.
      material.depthWrite = p < 0.5;
      extension.visible = material.depthWrite && water.deltaCamera > 0.045;
      uniforms.uMask.value = water.impactMask;
      uniforms.uPit.value = water.depressionDepth > 0.000001 ? water.depressionDepth : 0;
      uniforms.uReflect.value = water.reflectionWeight;
      uniforms.uHint.value = water.hintWeight;
      uniforms.uWindow.value = underwater.snellWindowWeight;
      uniforms.uHero.value.set(hero.position.x, hero.position.y, hero.position.z, hero.radius);
    },
    dispose() {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      material.dispose();
      extension.removeFromParent();
      extension.geometry.dispose();
      extension.material.dispose();
    },
  };
}
