import type * as THREE from 'three';
import type { Botanical } from '@/lib/botanicals';

export type QualityTier = 'desktop-high' | 'mobile-lite';

export interface QualityProfile {
  readonly tier: QualityTier;
  readonly maxDpr: number;
  readonly oceanMainSegX: number;
  readonly oceanMainSegZ: number;
  readonly oceanImpactSeg: number;
  readonly oceanImpactSpan: number;
  readonly geometricWaveCount: number;
  readonly detailNormalLayers: number;
  readonly causticLayers: number;
  readonly botanicalCount: number;
  readonly heroSphereSegW: number;
  readonly heroSphereSegH: number;
  readonly crownSegRadial: number;
  readonly crownSegHeight: number;
  readonly splashDropletCount: number;
  readonly underwaterBubbleCount: number;
  readonly airDustCount: number;
  readonly godRayCount: number;
  readonly refractionRtScale: number;
}

export interface DiveViewport {
  readonly width: number;
  readonly height: number;
  readonly aspect: number;
  readonly dpr: number;
  readonly isPortrait: boolean;
}

export interface Vec3Tuple {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface CameraPose {
  readonly position: Vec3Tuple;
  /** Pitch in radians: positive looks up, negative looks down. */
  readonly pitch: number;
  /** Pitch in degrees for readable assertions and debugging. */
  readonly pitchDeg: number;
  /** Vertical FOV in degrees. */
  readonly fov: number;
  /** Normalized vertical principal point on screen (0=top, 1=bottom, 0.5=center). */
  readonly v0: number;
  readonly near: number;
  readonly far: number;
}

export interface HeroPose {
  readonly position: Vec3Tuple;
  readonly radius: number;
  readonly roll: number;
  readonly leafSway: number;
  /** Submersion ratio [0..1]: 0 above water, 1 fully beneath waterline. */
  readonly submersion: number;
  readonly opacity: number;
}

export interface WaterWaveSpec {
  readonly wavelength: number;
  readonly amplitude: number;
  readonly angleDeg: number;
  readonly dirX: number;
  readonly dirZ: number;
  readonly speed: number;
  readonly phase: number;
}

export interface RippleEvent {
  readonly id: number;
  readonly plantId: number;
  readonly centerX: number;
  readonly centerZ: number;
  readonly hitP: number;
  readonly amplitude: number;
  readonly radialSpeed: number;
  readonly wavelength: number;
  readonly sigma: number;
  readonly decay: number;
}

export interface WaterState {
  readonly impactMask: number;
  readonly depressionDepth: number;
  readonly reflectionWeight: number;
  readonly hintWeight: number;
  /** Signed distance from camera to shared water surface h(cameraX, cameraZ, p). */
  readonly deltaCamera: number;
  /** Continuous underwater medium blend [0..1] derived from deltaCamera. */
  readonly underwaterWeight: number;
  readonly waveClock: number;
}

export interface SplashState {
  /** Slow-motion remapped clock for splash & droplets [0..1]. */
  readonly clock: number;
  readonly crownHeightMask: number;
  readonly crownRadius: number;
  readonly crownOpen: number;
  readonly dropletWeight: number;
  readonly refractionStrength: number;
}

export interface UnderwaterState {
  /** Active from p >= 0.54 so underwater optics are ready before breach. */
  readonly activeWeight: number;
  readonly godRayWeight: number;
  readonly snellWindowWeight: number;
  readonly bubbleFieldWeight: number;
  /** Linear RGB [0..1] interpolated brand background target color. */
  readonly brandColorHex: string;
  readonly brandColorRgb: readonly [number, number, number];
  /** Final WebGL canvas fade-out over p ∈ [0.92, 0.99] onto matching #e5f0cf DOM. */
  readonly canvasOpacity: number;
}

export type DivePlantKind = Botanical | 'petal';

export interface BotanicalSeed {
  readonly id: number;
  readonly kind: DivePlantKind;
  readonly isHero: boolean;
  readonly isFrameBokeh: boolean;
  readonly desktopScreenX: number;
  readonly desktopScreenY: number;
  readonly mobileScreenX: number;
  readonly mobileScreenY: number;
  readonly initialDepth: number;
  readonly screenScale: number;
  readonly fallDelay: number;
  readonly fallWeight: number;
  readonly rippleEventId: number | null;
  readonly roll: number;
  readonly pitch: number;
  readonly yaw: number;
  readonly phase: number;
  readonly underwaterSilhouetteSlot: number | null;
}

export interface DiveTimelineSample {
  readonly p: number;
  readonly ambientWeight: number;
  readonly titleOpacity: number;
  readonly scrollHintOpacity: number;
  readonly camera: CameraPose;
  readonly hero: HeroPose;
  readonly water: WaterState;
  readonly splash: SplashState;
  readonly underwater: UnderwaterState;
  readonly lightDirection: Vec3Tuple;
  readonly galleryReveal: number;
  readonly galleryVisualComplete: boolean;
  readonly gallerySettled: boolean;
}

export interface DiveFrame extends DiveTimelineSample {
  readonly ambientTime: number;
  readonly pointerX: number;
  readonly pointerY: number;
  readonly quality: QualityProfile;
  readonly viewport: DiveViewport;
}

export interface DiveLayer {
  readonly name: string;
  resize(viewport: DiveViewport, quality: QualityProfile): void;
  update(frame: DiveFrame, camera: THREE.PerspectiveCamera): void;
  dispose(): void;
}

export interface RefractionLayer extends DiveLayer {
  renderWithPost(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    frame: DiveFrame,
  ): void;
}

export type DiveMode = 'scroll' | 'direct' | 'return' | 'reduced' | 'fallback';

export interface DiveBridgeSnapshot {
  readonly p: number;
  readonly reveal: number;
  readonly visualComplete: boolean;
  readonly settled: boolean;
  readonly pinOffsetPx: number;
  readonly mode: DiveMode;
  readonly layoutEpoch: number;
}

export interface DiveBridge {
  readonly current: DiveBridgeSnapshot;
  subscribe(listener: () => void): () => void;
  publish(next: DiveBridgeSnapshot): void;
}
