import * as THREE from 'three';

/** One stream of bolts for each of the weapon's ports. */
export const MAX_BEAMS = 6;
export const MAX_POINTS = 8;

/** Grey dawn fog, as density per metre at ground level: a haze as tall as the weapon, and a bank a few metres deep lying on the mud. */
export const FOG = { haze: 0.0028, bank: 0.015 };

const v4 = (n: number) => Array.from({ length: n }, () => new THREE.Vector4());

/** Uniforms shared by reference across every material, so one write updates the whole frame. */
export const G = {
  uTime: { value: 0 },
  uCam: { value: new THREE.Vector3() },
  uSunDir: { value: new THREE.Vector3(0.34, 0.2, -0.92).normalize() },
  uSunCol: { value: new THREE.Color(0.2, 0.2, 0.235) },
  uSkyTop: { value: new THREE.Color(0.024, 0.0245, 0.033) },
  uSkyMid: { value: new THREE.Color(0.075, 0.073, 0.098) },
  uSkyGlow: { value: new THREE.Color(0.27, 0.262, 0.33) },
  uSkyGround: { value: new THREE.Color(0.016, 0.0155, 0.018) },
  /** xyz tint of a sky-wide flash (orbital strike, lightning), w unused. */
  uFlash: { value: new THREE.Vector3() },
  uFlashDir: { value: new THREE.Vector3(0, 0.4, -1).normalize() },
  /** 0 on the ground, 1 in orbit. */
  uOrbit: { value: 0 },
  /** Streams of bolts as line lights: start xyz and radius, end xyz and strength, colour and glow left in the air. */
  uBeamA: { value: v4(MAX_BEAMS) },
  uBeamB: { value: v4(MAX_BEAMS) },
  uBeamC: { value: v4(MAX_BEAMS) },
  /** Muzzle flashes at the weapon's ports: centre xyz and strength. */
  uPort: { value: v4(MAX_BEAMS) },
  uPtP: { value: v4(MAX_POINTS) },
  uPtC: { value: v4(MAX_POINTS) },
  /** 1 for a point light that hangs inside the troop bay around the camera. */
  uPtIn: { value: new Float32Array(MAX_POINTS) },
  /** World to craft space for the craft nearest the camera. */
  uBay: { value: new THREE.Matrix4() },
  /** That craft's bay: x 1 while there is one to shelter, y 1 while fire is kept out of it, z how much light passes its hatch. */
  uRoof: { value: new THREE.Vector3(0, 0, 1) },
  uWet: { value: 1 },
  uRain: { value: 1 },
  uShadowTex: { value: null as THREE.Texture | null },
  uShadowMat: { value: new THREE.Matrix4() },
  uShadowOn: { value: 1 },
  uAlb: { value: null as THREE.Texture | null },
  uNrm: { value: null as THREE.Texture | null },
  uNoise: { value: null as THREE.Texture | null },
  uHeight: { value: null as THREE.Texture | null },
  /** Terrain rectangle: min x, min z, size x, size z. */
  uHeightRect: { value: new THREE.Vector4(-320, -470, 640, 640) },
  uGround: { value: null as THREE.Texture | null },
  uGroundRect: { value: new THREE.Vector4(-160, -390, 320, 440) },
  uRefl: { value: null as THREE.Texture | null },
  uReflMat: { value: new THREE.Matrix4() },
  uFogDensity: { value: FOG.haze },
  uFogHeight: { value: 75 },
  uFogBank: { value: FOG.bank },
  uMist: { value: 1 },
};

export type Uniforms = Record<string, THREE.IUniform>;
