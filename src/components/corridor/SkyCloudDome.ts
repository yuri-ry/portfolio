import {
  Color,
  Matrix4,
  Mesh,
  PlaneGeometry,
  SRGBColorSpace,
  Scene,
  ShaderMaterial,
  Texture,
  Vector2,
  Vector3,
} from 'three';
import { DEG_TO_RAD, landscapeBlend, sampleCameraPose, smooth, SUN_DIRECTION } from './timeline';
import type { DiveLayer } from './types';

export type DiveTextures = ReadonlyMap<string, Texture>;

// All layers hold the same uniform objects. Only the first layer advances them.
export function createEnvironment(textures: DiveTextures) {
  const { x, y, z } = SUN_DIRECTION;
  return {
    uP: { value: 0 },
    uClock: { value: 0 },
    uLiveTime: { value: 0 },
    uLiveMix: { value: 0 },
    uLiveShade: { value: 0 },
    uBreeze: { value: 0 },
    uDelta: { value: 0 },
    uImmersion: { value: 0 },
    uActive: { value: 0 },
    uBrand: { value: new Color() },
    uSun: { value: new Vector3(x, y, z) },
    uInvProj: { value: new Matrix4() },
    uViewWorld: { value: new Matrix4() },
    uSkySize: { value: new Vector2() },
    uSunScale: { value: new Vector2() },
    uLand: { value: 1 },
    uLeft: { value: textures.get('summer:cloudsLeft') },
    uRight: { value: textures.get('summer:cloudsRight') },
    uIsland: { value: textures.get('summer:distantIsland') },
    uBeach: { value: textures.get('summer:shorelineSand') },
  };
}
export type Environment = ReturnType<typeof createEnvironment>;

// Texture data is uploaded premultiplied in its original transfer space. Recover
// straight pigment once, after mip filtering, then perform lighting in linear RGB.
export const pigmentGLSL = /* glsl */ `
  vec4 pigment(vec4 t) {
    return sRGBTransferEOTF(vec4(clamp(t.rgb / max(t.a, .0001), 0., 1.), t.a));
  }
`;

export const rayVertex = /* glsl */ `
  uniform mat4 uInvProj, uViewWorld;
  varying vec3 vRay;
  void main() {
    vRay = mat3(uViewWorld) * (uInvProj * vec4(position.xy, 1., 1.)).xyz;
    gl_Position = vec4(position.xy, 1., 1.);
  }
`;

// Both sides of the far mesh and the area clipped by the near plane must
// converge to the very same radiance along a given ray.
export const columnGLSL = /* glsl */ `
  vec3 waterColumn(vec3 d,vec3 base,float delta,float p,float clock) {
    // Project into the horizontal plane under the descending lens. No sky
    // hemisphere or horizon is visible at the end of the camera arc.
    float haze = (1.-smoothstep(.78,.9,p));
    vec2 q = d.xz / max(.46,-d.y);
    float light = smoothstep(-.76,.88,dot(q,vec2(.68,-.82)));
    vec3 c = base * mix(.77,1.13,light) + vec3(.012,.032,.063)*light;
    vec2 x = 7.2*q + cameraPosition.xz + vec2(.27,.43)*delta;
    x += .53*sin(x.yx*.93+clock)+.34*cos(x*1.53-clock*1.4);
    float curl = sin(x.x+.83*cos(x.y))+.87*cos(x.y-.62*sin(x.x));
    float thread = .68*exp(-32.*curl*curl)+.32*exp(-2.8*curl*curl);
    float crossing = 1.-smoothstep(.0,.68,abs(delta));
    c += vec3(.019,.042,.069)*thread*(.45+light+crossing);
    c += vec3(.033,.083,.128)*crossing*light;
    c = mix(base,c,haze);
    return c;
  }
`;

export const skyGLSL = /* glsl */ `
  ${pigmentGLSL}
  ${columnGLSL}
  uniform sampler2D uLeft, uRight, uIsland;
  uniform vec2 uSkySize, uSunScale;
  uniform vec3 uSun, uBrand;
  uniform float uLand, uBreeze, uImmersion, uActive;
  const vec3 horizonSea = vec3(.036, .305, .645);
  float bell(float d) { return exp(-d*d); }
  vec3 seaHaze(vec3 d) {
    float mist = smoothstep(-.115,.004,d.y);
    return mix(horizonSea, vec3(.47,.795,.96),.16*mist+.69*pow(mist,6.));
  }
  vec3 skyLight(vec3 d, vec3 eye, bool showIsland) {
    // Angular coordinates in the opening lens. Planar banks at -42 / -52
    // retain translation parallax even as the physical camera pitches down.
    vec2 slope = d.xy / max(.025, -d.z);
    vec2 angular = slope / uSkySize;
    float h = max(0., d.y);
    vec3 color = mix(vec3(.687,.896,1.), vec3(.138,.552,.939), smoothstep(0.,.215,h));
    color = mix(color, vec3(.011,.198,.745), smoothstep(.14,.46,h));
    vec2 parallax = (eye.xy - vec2(0.,3.6)) / uSkySize;
    vec2 l = angular * ((42.+eye.z)/58.) + parallax/58.;
    vec2 r = angular * ((52.+eye.z)/68.) + parallax/68.;
    float wind = .008*sin(uBreeze*.21);
    // Artwork has a three-pixel bleed and transparent gutters. Map the
    // effective painted regions independently of their PNG canvases.
    vec2 leftUV = .5 + (l-vec2(mix(-.49,-.343,uLand)+wind,.318))
      * vec2(.667/mix(.91,.548,uLand),.605/.603);
    vec2 rightUV = .5 + (r-vec2(mix(.456,.346,uLand)+wind*.67,.291))
      * vec2(.568/mix(.86,.53,uLand),.432/.532);
    vec4 a = pigment(texture2D(uLeft, leftUV));
    vec4 b = pigment(texture2D(uRight, rightUV));
    float clearCenter = (1.-smoothstep(.14,.26,abs(angular.x))) * smoothstep(.035,.14,angular.y);
    float cloud = smoothstep(-.009,.02,angular.y) * (1.-.82*clearCenter);
    color = mix(color, a.rgb, a.a * cloud);
    color = mix(color, b.rgb, b.a * cloud);
    if (showIsland) {
      float tower = mix(-.410,-.45,uLand);
      vec2 islandUV = vec2(.392,.399) +
        vec2((angular.x-tower)*.703/mix(.436,.327,uLand),angular.y*.207/mix(.06,.089,uLand));
      vec4 rock = pigment(texture2D(uIsland,islandUV));
      color = mix(color, mix(rock.rgb,vec3(.37,.71,.93),.115),rock.a);
    }
    // The light vector is shared with the BSDFs. Calibrate the apparent
    // angular radius/position to the two safe frames of the opening shot.
    vec2 sun = uSun.xy / (-uSun.z) * uSunScale;
    vec2 offset = (slope-sun)/uSkySize.y;
    float radius = length(offset);
    float theta = atan(offset.y,offset.x+.000001);
    float fan = .45 + .24*sin(23.*theta+sin(9.*theta)) + .18*sin(51.*theta) + .13*sin(91.*theta);
    float shafts = pow(max(fan,0.),3.) * bell(radius/.41) * smoothstep(.06,.32,-offset.y+.09);
    vec3 gold = vec3(1.,.782,.395);
    color += gold * (.29*shafts + .12*bell(radius/.32));
    color = mix(color,vec3(1.,.89,.66),.74*bell(radius/.105));
    color += vec3(.23,.198,.125)*bell(offset.y/.0035)*bell(offset.x/.16);
    color = mix(color,vec3(1.,.97,.82),1.-smoothstep(.017,.031,radius));
    float aa = max(.0055, fwidth(d.y));
    vec3 mistSea = seaHaze(d);
    return mix(mistSea, color, smoothstep(-aa,aa,d.y));
  }
`;

// Wet sand and the water film share a mesh. Use shoreline-relative world
// coordinates so that the grains stay put while the lace advances and recedes.
export const shoreGLSL = /* glsl */ `
  uniform sampler2D uBeach;
  vec3 littoral(vec2 xz, float shore, float wet, float foam, float glint, vec3 water) {
    float along = (xz.x - 2.2) / 24.;
    vec2 uv = .5 + vec2(.508*along, .45*(.705*along+shore/7.2));
    vec4 patchColor = pigment(texture2D(uBeach,uv));
    float speck = fract(sin(dot(floor(xz*190.),vec2(12.19,78.17)))*4387.12);
    vec3 sand = mix(vec3(.91,.682,.43),vec3(.67,.507,.388),wet);
    float gleam = bell((xz.x-6.3+.42*xz.y+.11*sin(xz.y*28.))/1.1);
    sand += .041*(speck-.5) + vec3(1.,.69,.32)*(glint*.56+gleam*(.13+.25*speck));
    sand = mix(sand,patchColor.rgb,.86*patchColor.a);
    vec3 result = mix(sand,water,wet);
    result = mix(result,patchColor.rgb,patchColor.a*wet*.56*(1.-smoothstep(.2,1.6,shore)));
    return mix(result,vec3(.98,.989,.94),foam);
  }
`;

export function createSkyCloudDome(scene: Scene, env: Environment): DiveLayer {
  const geometry = new PlaneGeometry(2, 2);
  const material = new ShaderMaterial({
    uniforms: env,
    depthTest: false,
    depthWrite: false,
    vertexShader: rayVertex,
    fragmentShader: /* glsl */ `
      ${skyGLSL}
      uniform float uP,uClock,uDelta;
      varying vec3 vRay;
      void main() {
        vec3 ray = normalize(vRay);
        vec3 color = skyLight(ray,cameraPosition,true);
        // The geometric surface disappears inside the near plane. The
        // descending ray already sees the water column behind it.
        float below = max(uImmersion, smoothstep(.0,.51,uActive)*(1.-smoothstep(-.45,.02,ray.y)));
        vec3 medium = waterColumn(ray,uBrand,uDelta,uP,uClock);
        gl_FragColor = vec4(mix(color,medium,below),1.);
        #include <colorspace_fragment>
      }
    `,
  });
  const dome = new Mesh(geometry, material);
  dome.frustumCulled = false;
  dome.renderOrder = -100;
  scene.add(dome);
  return {
    name: 'SkyCloudDome',
    resize({ aspect }) {
      const land = landscapeBlend(aspect);
      const lens = sampleCameraPose(0, aspect);
      const height = 2 * Math.tan((lens.fov * DEG_TO_RAD) / 2);
      env.uSkySize.value.set(aspect * height, height);
      env.uLand.value = land;
      const { x, y, z } = SUN_DIRECTION;
      env.uSunScale.value.set(
        ((0.36 + 0.055 * land) * aspect * height * -z) / x,
        ((lens.v0 - 0.045 + 0.024 * land) * height * -z) / y,
      );
    },
    update(f, camera) {
      env.uP.value = f.p;
      env.uClock.value = f.water.waveClock;
      // Keep rich rolling swells and optical shading alive across the entire mid-dive (0% -> 48%),
      // easing smoothly to the exact calm contact surface right at hero impact (p = 0.50).
      env.uLiveTime.value = f.ambientTime;
      env.uLiveMix.value =
        1 - 0.34 * smooth(0.26, 0.38, f.p) - 0.66 * smooth(0.43, 0.495, f.p);
      env.uLiveShade.value = 1 - smooth(0.47, 0.54, f.p);
      env.uBreeze.value = Math.sin(f.ambientTime * 0.31) * 3 * f.ambientWeight;
      env.uDelta.value = f.water.deltaCamera;
      env.uImmersion.value = f.water.underwaterWeight;
      env.uActive.value = f.underwater.activeWeight;
      env.uBrand.value.setRGB(...f.underwater.brandColorRgb, SRGBColorSpace);
      env.uInvProj.value.copy(camera.projectionMatrixInverse);
      env.uViewWorld.value.copy(camera.matrixWorld);
      // Once fully immersed UnderwaterField draws the opaque backdrop.
      dome.visible = f.water.underwaterWeight < 1;
    },
    dispose() {
      dome.removeFromParent();
      material.dispose();
      geometry.dispose();
    },
  };
}
