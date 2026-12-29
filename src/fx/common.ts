import * as THREE from 'three';
import { G, type Uniforms } from '../render/globals';
import { LIB } from '../render/glsl';
import type { Pipeline } from '../render/pipeline';

export const FX: Uniforms = {
  tDepth: { value: null },
  uRes: { value: new THREE.Vector2(1, 1) },
  uNF: { value: new THREE.Vector2(0.15, 6000) },
};

export function bindFx(p: Pipeline) {
  FX.tDepth = p.depth;
  FX.uRes = p.fxRes;
}

/** Vertex/fragment helpers for effects drawn after the opaque resolve (manual soft depth test, own fog). */
export const FXLIB = /* glsl */ `
${LIB}
uniform sampler2D tDepth; uniform vec2 uRes, uNF;
float sceneDist(vec2 px) { float z = texture2D(tDepth, px / uRes).r; return uNF.x * uNF.y / (uNF.y - z * (uNF.y - uNF.x)); }
float fogT(vec3 P) { return mix(exp(-fogDepth(uCam.y, P.y, length(P - uCam), 1.)), 1., uOrbit); }
/** Fire, smoke and sparks fly past a landing craft, never through its troop bay. */
bool indoors(vec3 P) { return uRoof.y > .5 && bayDist(P) < 0.; }
vec3 hazeAt(vec3 P) { return fogCol(normalize(P - uCam)); }
vec3 volLight(vec3 P) {
  vec3 L = skyIrr(vec3(0., 1., 0.)) * .8 + skyIrr(normalize(vec3(uSunDir.x, .2, uSunDir.z))) * .5;
  for (int i = 0; i < NB; i++) { if (uBeamB[i].w <= 0.) continue; vec3 a = uBeamA[i].xyz - P, ab = uBeamB[i].xyz - uBeamA[i].xyz; vec3 q = a + ab * sat(-dot(a, ab) / dot(ab, ab)); float d = length(q); L += uBeamC[i].rgb * uBeamB[i].w * .085 / (d * (1. + d * .012) + 3.5); }
  for (int i = 0; i < NB; i++) { if (uPort[i].w <= 0.) continue; vec3 q = uPort[i].xyz - P; L += vec3(1., .42, .12) * uPort[i].w * .09 / (dot(q, q) + 26.); }
  for (int i = 0; i < NP; i++) { if (uPtC[i].w <= 0.) continue; vec3 q = uPtP[i].xyz - P; L += uPtC[i].rgb * uPtC[i].w * .16 / (dot(q, q) + uPtP[i].w * uPtP[i].w + 2.); }
  return L;
}
`;

export function fxMaterial(uniforms: Uniforms, vertexShader: string, fragmentShader: string, additive: boolean) {
  return new THREE.ShaderMaterial({
    uniforms: { ...G, ...FX, ...uniforms },
    vertexShader,
    fragmentShader,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: additive ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor,
  });
}

/** Ring buffer of instanced quads whose motion is evaluated entirely on the GPU. */
export class QuadPool {
  readonly mesh: THREE.Mesh;
  readonly geo = new THREE.InstancedBufferGeometry();
  private at: THREE.InstancedBufferAttribute[];
  private head = 0;
  private lo = Infinity;
  private hi = -1;
  private wrapped = false;
  private top = 0;
  constructor(
    readonly cap: number,
    names: string[],
    mat: THREE.Material,
  ) {
    this.geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    this.geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.at = names.map((n) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
      a.setUsage(THREE.DynamicDrawUsage);
      this.geo.setAttribute(n, a);
      return a;
    });
    (this.at[0].array as Float32Array).fill(-1e6);
    this.geo.instanceCount = 0;
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
  }
  /** Slot the next quad will take. */
  get next() {
    return this.head;
  }
  add(...rows: number[][]) {
    const i = this.head;
    for (let k = 0; k < rows.length; k++) this.at[k].array.set(rows[k], i * 4);
    this.lo = Math.min(this.lo, i);
    this.hi = Math.max(this.hi, i);
    this.top = Math.max(this.top, i + 1);
    this.head = (i + 1) % this.cap;
    if (this.head === 0) {
      this.wrapped = true;
    }
    return i;
  }
  flush() {
    if (this.hi < 0) return;
    for (const a of this.at) {
      a.clearUpdateRanges();
      a.addUpdateRange(this.lo * 4, (this.hi - this.lo + 1) * 4);
      a.needsUpdate = true;
    }
    this.geo.instanceCount = this.wrapped ? this.cap : this.top;
    this.lo = Infinity;
    this.hi = -1;
  }
  reset() {
    (this.at[0].array as Float32Array).fill(-1e6);
    for (const a of this.at) {
      a.clearUpdateRanges();
      a.needsUpdate = true;
    }
    this.head = 0;
    this.top = 0;
    this.wrapped = false;
    this.geo.instanceCount = 0;
    this.lo = Infinity;
    this.hi = -1;
  }
}
