import * as THREE from 'three';
import { G } from '../render/globals';
import { LIB } from '../render/glsl';
import { STONE } from '../world/layout';
import { FXLIB, QuadPool, fxMaterial } from './common';

type V3 = THREE.Vector3;
/** Side of the square texture that keeps the puffs, one to a texel. */
const SIDE = 128;
const NAMES = ['aP', 'aV', 'aS', 'aL'];
const f = (v: number) => v.toFixed(4);

/** The air around the weapon: shear waves of every size, from the width of the stone down to a stride. Each one only slides sideways, so together they stir smoke without ever squeezing it. */
const WAVES = 28;
const wave: THREE.Vector4[] = [],
  sway: THREE.Vector4[] = [];
{
  let s = 20261;
  const r = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  const dir = () => {
    const y = r() * 2 - 1,
      a = r() * Math.PI * 2,
      q = Math.sqrt(1 - y * y);
    return new THREE.Vector3(q * Math.cos(a), y, q * Math.sin(a));
  };
  let sum = 0;
  for (let i = 0; i < WAVES; i++) {
    const size = 20 * (1.3 / 20) ** (i / (WAVES - 1)),
      k = dir(),
      a = dir().cross(k).normalize(),
      v = size ** 0.36;
    sum += (v * v) / 2;
    wave.push(new THREE.Vector4(k.x, k.y, k.z, 0).multiplyScalar((Math.PI * 2) / size));
    sway.push(new THREE.Vector4(a.x * v, a.y * v, a.z * v, r() * 6.283));
  }
  const speed = 2.1 / Math.sqrt(sum);
  sway.forEach((a, i) => {
    a.x *= speed;
    a.y *= speed;
    a.z *= speed;
    wave[i].w = 0.4 * Math.hypot(a.x, a.y, a.z) * Math.hypot(wave[i].x, wave[i].y, wave[i].z); // an eddy lasts about as long as it takes to turn over
  });
}

const CELL = /* glsl */ `ivec2 cell(float i) { int k = int(i + .5); return ivec2(k % ${SIDE}, k / ${SIDE}); }`;

/** How fast the air as a whole goes by, metres a second: the wind that slants the rain, and the draught up a warm stone. */
const DRIFT = 'vec3(1.2, 1.7, .6)';
/** One step of the wind for every puff, written back to its own texel. */
const STEP = /* glsl */ `
${LIB}
attribute vec4 aP, aV, aS, aL; uniform sampler2D tWas; uniform float uStep; uniform vec4 uWave[${WAVES}], uSway[${WAVES}]; varying vec4 vP;
${CELL}
vec3 wind(vec3 p, float age) {
  vec3 q = p - ${DRIFT} * uTime, e = vec3(0.); for (int i = 0; i < ${WAVES}; i++) e += uSway[i].xyz * sin(dot(uWave[i].xyz, q) + uWave[i].w * uTime + uSway[i].w);
  // smooth as it leaves the bore, then the air takes it apart; it climbs fast while it is hot
  float open = smoothstep(.5, 8., age); vec3 v = vec3(mix(.6, 1.7, open), mix(1.6, 3.8, exp(-age * .4)), mix(.3, 1., open)) + e * mix(.1, 1., smoothstep(0., aL.z, age));
  // the stone turns it aside: it slides along the face instead of sinking in
  vec2 a = p.xz - AXIS; float u = clamp((p.y - ${f(STONE.y)}) / ${f(STONE.c)}, -.98, .98), l = max(length(a), .01), gap = l - ${f(STONE.a)} * pow(1. - u * u, ${f(STONE.taper)}); vec2 n = a / l;
  v.xz += n * (smoothstep(3.5, 0., gap) * 1.5 - min(dot(v.xz, n), 0.) * smoothstep(5., 1., gap)); return v;
}
void main() {
  gl_PointSize = 1.; float age = uTime - aP.w; ivec2 c = cell(aL.x); gl_Position = vec4((vec2(c) + .5) / ${f(SIDE)} * 2. - 1., 0., 1.); if (age < 0. || age > aV.w) { gl_Position.x = 9.; return; }
  vec4 was = texelFetch(tWas, c, 0); bool fresh = was.w != aP.w; vec3 p = fresh ? aP.xyz : was.xyz; float h = fresh ? age : uStep, k = max(aS.z, .001);
  p += aV.xyz * (exp(-k * (age - h)) - exp(-k * age)) / k + wind(p, age) * h; vP = vec4(p, aP.w);
}`;
const KEEP = /* glsl */ `varying vec4 vP; void main() { gl_FragColor = vP; }`;

const VERT = /* glsl */ `
${FXLIB}
attribute vec4 aP, aV, aS, aL; uniform sampler2D tNow; varying vec2 vQ; varying vec3 vN, vF, vH; varying vec4 vC; varying float vZ, vS;
${CELL}
void main() {
  gl_Position = vec4(2., 2., 2., 1.); float age = uTime - aP.w, u = age / aV.w; if (u <= 0. || u >= 1.) return; vec4 at = texelFetch(tNow, cell(aL.x), 0); if (at.w != aP.w) return;
  // a puff reaches back to the one let out before it, so a line of them hangs together as one thread, thinner wherever the air draws it out
  vec3 p = at.xyz, d = vec3(0.); if (aL.y >= 0.) { vec4 q = texelFetch(tNow, cell(aL.y), 0); if (abs(q.w - aP.w) < 1.) { d = q.xyz - p; p += d * .5; } }
  // strands run the length of a thread, so it reads as a folded veil; a puff on its own is just cloudy
  float seed = floor(aL.w) * .0713; vN = aL.y < 0. ? vec3(position.xy * .34 + seed, seed * 3. + uTime * .02) : vec3(position.y * .62 + seed, seed * 1.7, aP.w * .16 + uTime * .012);
  vec3 R = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), U = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]); vec2 e = vec2(dot(d, R), dot(d, U)); float l2 = dot(e, e); vec2 x = l2 > 1e-6 ? e / sqrt(l2) : vec2(1., 0.);
  float s = max(sqrt(aS.x * aS.x + aS.y * age), length(uCam - p) * .0008), L = sqrt(s * s + l2 * .3); vec2 q = x * position.x * L + vec2(-x.y, x.x) * position.y * s; vec3 w = p + (R * q.x + U * q.y) * 2.3;
  float thick = aS.w * pow(aS.x * aS.x / (s * L), .45) * smoothstep(0., fract(aL.w), age) * (1. - smoothstep(.35, 1., u)), f = fogT(p);
  vC = vec4(vec3(1.46, 1.49, 1.27) * volLight(p) * f, thick); vH = hazeAt(p) * (1. - f); vQ = position.xy; vS = s; vF = (w - ${DRIFT} * uTime) * vec3(.045, .024, .018); vec4 v = viewMatrix * vec4(w, 1.); vZ = -v.z; gl_Position = projectionMatrix * v;
}`;
const FRAG = /* glsl */ `
${FXLIB}
varying vec2 vQ; varying vec3 vN, vF, vH; varying vec4 vC; varying float vZ, vS;
void main() {
  float r = dot(vQ, vQ); if (r >= 1.) discard; float n = texture(uNoise, vN).r * .6 + texture(uNoise, vec3(vN.xy * 2.7 + .31, vN.z * 1.6)).a * .4, soft = sat((sceneDist(gl_FragCoord.xy) - vZ) / (vS * 1.5 + .3) + .3); if (soft <= 0.) discard;
  // folds that belong to the air and drift with it, so puffs lying over each other share the same rifts: thin smoke lets the dawn through, thick smoke stands in its own shade, and every fold is brighter on top
  float b = texture(uNoise, vF).r, up = texture(uNoise, vF + vec3(.038, .046, -.014)).r, fold = smoothstep(.34, .66, b), lit = mix(1.2, .74, fold) * clamp(1. + (b - up) * 2.6, .66, 1.4);
  float a = 1. - exp(-vC.a * sq(1. - r) * (.08 + 4.2 * sq(smoothstep(.38, .78, n))) * mix(.16, 1.5, fold) * soft); gl_FragColor = vec4((vC.rgb * lit + vH) * a, a);
}`;

export interface Puff {
  /** Seconds since it left. */
  ago?: number;
  life: number;
  /** Radius in metres, and square metres a second it spreads by. */
  size: number;
  spread: number;
  /** How quickly its own push dies away. */
  drag: number;
  /** Optical depth through the middle when new. */
  thick: number;
  /** Puff let out before it in the same thread. */
  after?: number;
  /** Seconds before the air has fully taken hold of it, and to fade in (under 1). */
  calm?: number;
  ease?: number;
  /** Which pattern of strands it shows; the same all along a thread. */
  strand?: number;
}

/** Smoke that the air really carries: every puff is moved through one shared field of eddies on the GPU, so what leaves the same place at different moments is drawn out into curling threads and veils. */
export class Smoke {
  private pool: QuadPool;
  private dots = new THREE.InstancedBufferGeometry();
  private scene = new THREE.Scene();
  private cam = new THREE.Camera();
  private was: THREE.WebGLRenderTarget;
  private now: THREE.WebGLRenderTarget;
  private tWas = { value: null as THREE.Texture | null };
  private tNow = { value: null as THREE.Texture | null };
  private uStep = { value: 0 };
  /** When the last puff will be gone. */
  private until = 0;
  private ready = false;
  readonly mesh: THREE.Mesh;
  constructor(scene: THREE.Scene) {
    const rt = () =>
      new THREE.WebGLRenderTarget(SIDE, SIDE, {
        type: THREE.FloatType,
        minFilter: THREE.NearestFilter,
        magFilter: THREE.NearestFilter,
        depthBuffer: false,
      });
    this.was = rt();
    this.now = rt();
    this.pool = new QuadPool(SIDE * SIDE, NAMES, fxMaterial({ tNow: this.tNow }, VERT, FRAG, false));
    this.mesh = this.pool.mesh;
    this.mesh.renderOrder = 14; // under the shield, which stands between it and the field and burns opaque in the orbital strike
    scene.add(this.mesh);
    this.dots.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3), 3));
    for (const n of NAMES) this.dots.setAttribute(n, this.pool.geo.getAttribute(n));
    const m = new THREE.Points(
      this.dots,
      new THREE.ShaderMaterial({
        uniforms: { ...G, tWas: this.tWas, uStep: this.uStep, uWave: { value: wave }, uSway: { value: sway } },
        vertexShader: STEP,
        fragmentShader: KEEP,
        depthTest: false,
        depthWrite: false,
        blending: THREE.NoBlending,
      }),
    );
    m.frustumCulled = false;
    this.scene.add(m);
  }

  /** Let out one puff; returns its place, for the next one in the thread to follow. */
  puff(p: V3, v: V3, o: Puff) {
    const born = G.uTime.value - (o.ago ?? 0);
    this.until = Math.max(this.until, born + o.life);
    return this.pool.add(
      [p.x, p.y, p.z, born],
      [v.x, v.y, v.z, o.life],
      [o.size, o.spread, o.drag, o.thick],
      [this.pool.next, o.after ?? -1, o.calm ?? 1.6, Math.floor(o.strand ?? Math.random() * 64) + (o.ease ?? 0.12)],
    );
  }
  reset() {
    this.pool.reset();
    this.until = 0;
  }
  /** Carry everything on by dt seconds. */
  update(r: THREE.WebGLRenderer, dt: number) {
    this.pool.flush();
    this.mesh.visible = G.uTime.value < this.until;
    if (this.ready && (dt <= 0 || !this.mesh.visible)) return;
    this.ready = true; // the first call always draws, so the GPU program is not built mid-mission
    [this.was, this.now] = [this.now, this.was];
    this.tWas.value = this.was.texture;
    this.tNow.value = this.now.texture;
    this.uStep.value = dt;
    this.dots.instanceCount = Math.max(1, this.pool.geo.instanceCount);
    const t = r.getRenderTarget();
    r.setRenderTarget(this.now);
    r.render(this.scene, this.cam);
    r.setRenderTarget(t);
  }
}
