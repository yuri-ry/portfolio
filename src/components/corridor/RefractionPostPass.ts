import {
  BufferGeometry,
  Float32BufferAttribute,
  LinearFilter,
  Mesh,
  OrthographicCamera,
  PerspectiveCamera,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  UnsignedByteType,
  Vector2,
  WebGLRenderTarget,
  WebGLRenderer,
} from 'three';
import type { RefractionLayer } from './types';

const fragment = /* glsl */ `
  uniform sampler2D uScene;
  uniform float uDelta,uPhase,uStrength,uMobile;
  uniform vec2 uResolution;
  varying vec2 vUv;
  void main() {
    // v grows downwards in the storyboard, while framebuffer UV grows up.
    float u = vUv.x;
    float a = 7.*u+uPhase, b = 15.*u-1.6*uPhase;
    float sd = uDelta/.16 + 2.*vUv.y-1. + .075*sin(a) + .035*sin(b);
    float mask = (1.-smoothstep(.015,.13,abs(sd)))*uStrength;
    vec3 color = texture2D(uScene,vUv).rgb;
    if (mask>0.) {
      float slope = .525*(cos(a)+cos(b));
      vec2 dir = normalize(vec2(slope*uResolution.y/uResolution.x,2.));
      float fold = .5+.5*sin(56.*sd+1.36*sin(21.*u+uPhase));
      vec2 edge = min(vUv,1.-vUv)*uResolution;
      float safe = smoothstep(0.,14.,min(edge.x,edge.y));
      vec2 px = dir*mask*safe/uResolution;
      float shift = mix(3.5+5.*fold,2.5+3.*fold,uMobile);
      vec2 mid = vUv + px*shift;
      vec2 prism = px*mix(.35+.5*fold,.20+.35*fold,uMobile);
      color = vec3(texture2D(uScene,mid+prism).r,texture2D(uScene,mid).g,texture2D(uScene,mid-prism).b);
      float lip = exp(-pow(abs(sd)*101.,2.));
      float film = exp(-pow(abs(sd+.033+.008*sin(29.*u+uPhase))*122.,2.));
      float highlight = min(1.,lip+.46*film+.18*fold);
      color = mix(color,vec3(1.,.895,.63),mix(.125,.105,uMobile)*mask*highlight);
    }
    // Compress only the bright shoulder, leaving the sea and fruit midtones intact.
    float peak = max(color.r,max(color.g,color.b));
    if (peak>.78) {
      float excess = peak-.78;
      color *= 1.-uStrength*excess*excess/(peak*(.22+excess));
    }
    gl_FragColor = vec4(color,1.);
    #include <colorspace_fragment>
  }
`;

export function createRefractionPostPass(): RefractionLayer & {
  warmup(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera): void;
} {
  const rt = new WebGLRenderTarget(1, 1, {
    type: UnsignedByteType,
    format: RGBAFormat,
    depthBuffer: true,
    samples: 0,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    generateMipmaps: false,
  });
  const uniforms = {
    uScene: { value: rt.texture },
    uDelta: { value: 0 },
    uPhase: { value: 0 },
    uStrength: { value: 0 },
    uMobile: { value: 0 },
    uResolution: { value: new Vector2() },
  };
  const scene2D = new Scene(),
    lens = new OrthographicCamera();
  const triangle = new BufferGeometry();
  triangle.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const material = new ShaderMaterial({
    uniforms,
    depthWrite: false,
    depthTest: false,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv=position.xy*.5+.5;
        gl_Position=vec4(position.xy,0.,1.);
      }
    `,
    fragmentShader: fragment,
  });
  const mesh = new Mesh(triangle, material);
  mesh.frustumCulled = false;
  scene2D.add(mesh);
  return {
    name: 'RefractionPostPass',
    resize({ width, height, dpr }, q) {
      const w = Math.floor(width * dpr),
        h = Math.floor(height * dpr);
      uniforms.uResolution.value.set(w, h);
      uniforms.uMobile.value = Number(q.tier === 'mobile-lite');
      rt.setSize(
        Math.max(1, Math.round(w * q.refractionRtScale)),
        Math.max(1, Math.round(h * q.refractionRtScale)),
      );
    },
    update({ water, splash }) {
      uniforms.uDelta.value = water.deltaCamera;
      uniforms.uPhase.value = splash.clock * 6.28;
      uniforms.uStrength.value = splash.refractionStrength;
    },
    warmup(renderer, scene, camera) {
      renderer.initRenderTarget(rt);
      const target = renderer.getRenderTarget();
      // Compile both the linear RT variant and the normal display variant.
      renderer.setRenderTarget(rt);
      // Start all links before the first frame. No polling timers can outlive
      // a quality switch, a lost context or React's effect cleanup.
      try {
        renderer.compile(scene, camera);
      } finally {
        renderer.setRenderTarget(target);
      }
      renderer.compile(scene, camera);
      renderer.compile(scene2D, lens);
    },
    renderWithPost(renderer, scene, camera, { p }) {
      if (p <= 0.52 || p >= 0.66) {
        renderer.render(scene, camera);
        return;
      }
      const target = renderer.getRenderTarget();
      renderer.setRenderTarget(rt);
      try {
        renderer.render(scene, camera);
      } finally {
        renderer.setRenderTarget(target);
      }
      renderer.render(scene2D, lens);
    },
    dispose() {
      scene2D.clear();
      rt.dispose();
      triangle.dispose();
      material.dispose();
    },
  };
}
