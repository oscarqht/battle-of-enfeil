import * as THREE from 'three';
import { LIB } from '../render/glsl';
import { G, MAX_BEAMS } from '../render/globals';
import { FXLIB, QuadPool, fxMaterial } from './common';

/** What a bolt is for: MAIN hunts the player, SIDE the troops and craft around him, SPECIAL only marks a spot. */
export const MAIN = 0,
  SIDE = 1,
  SPECIAL = 2;
export type Group = typeof MAIN | typeof SIDE | typeof SPECIAL;

const COLOR = new THREE.Color(1, 0.265, 0.045);
/** Airborne bolts at which a stream reaches full light and sound. */
const FULL = 24;
const REACH = 5;
/** Strength of a stream as a light. Only the main gun turns the dawn orange; with every port firing at once the rest stay dim. */
const light = (port: number) => (port ? 34 : 105);

export interface Bolt {
  /** Muzzle, unit direction and distance to whatever stops it. */
  a: THREE.Vector3;
  d: THREE.Vector3;
  range: number;
  t0: number;
  speed: number;
  /** Port it left from. */
  port: number;
  land?: (hit: THREE.Vector3, b: Bolt) => void;
}
export interface Stream {
  /** Stretch of the flight path that currently holds bolts. */
  a: THREE.Vector3;
  b: THREE.Vector3;
  power: number;
}

/** Expands one flying segment into a screen-aligned capsule; stays readable when it flies straight at the lens. Short and hair-thin at the port, it fills out as it flies. */
const VERT = /* glsl */ `
attribute vec4 aA, aB, aC; varying vec3 vC, vW; varying float vZ, vK;
void main() {
  gl_Position = vec4(2., 2., 2., 1.); float age = uTime - aA.w, run = age * aC.x, s1 = min(run, aB.w), s0 = max(run - aC.y * mix(.28, 1., smoothstep(0., 170., run)), 0.); if (age < 0. || s0 >= aB.w) return;
  vec4 A = viewMatrix * vec4(aA.xyz + aB.xyz * s0, 1.), B = viewMatrix * vec4(aA.xyz + aB.xyz * s1, 1.); const float N = -.2; if (A.z > N && B.z > N) return;
  if (A.z > N) A = mix(B, A, (N - B.z) / (A.z - B.z)); else if (B.z > N) B = mix(A, B, (N - A.z) / (B.z - A.z));
  vec2 D = B.xy / -B.z - A.xy / -A.z; float l = length(D); vec2 u = l > 1e-5 ? D / l : vec2(0., 1.), n = vec2(-u.y, u.x);
  float tip = step(0., position.y), girth = aC.z * mix(.3, 1.15, smoothstep(0., 160., (s0 + s1) * .5)); vec4 v = mix(A, B, tip); float w = max(girth, -v.z * .0007), L = l * -v.z / w; v.xy += (n * position.x + u * position.y) * w * ${REACH}.;
  vC = vec3(position.x * ${REACH}., mix(-${REACH}., L + ${REACH}., tip), L); vK = aC.w * mix(1., girth / w, .6); vW = aA.xyz + aB.xyz * mix(s0, s1, tip); vZ = -v.z; gl_Position = projectionMatrix * v;
}`;
const GLOW = /* glsl */ `
vec3 boltGlow(vec3 c) { float y = c.y < 0. ? c.y : max(c.y - c.z, 0.), r = length(vec2(c.x, y)), tail = mix(.55, 1., sat(c.y / max(c.z, .01))); return (vec3(1., .84, .62) * smoothstep(1.1, .3, r) * 34. + vec3(${COLOR.r}, ${COLOR.g}, ${COLOR.b}) * (exp(-r * r * .55) * 15. + exp(-r * 1.1) * 3.4 * smoothstep(${REACH}., 3., r))) * tail; }`;
const FRAG = /* glsl */ `${FXLIB}
varying vec3 vC, vW; varying float vZ, vK;
${GLOW}
void main() { float sd = sceneDist(gl_FragCoord.xy); if (sd < vZ - .5 || indoors(vW)) discard; gl_FragColor = vec4(boltGlow(vC) * vK * mix(.35, 1., fogT(vW)) * smoothstep(-.5, .4, sd - vZ) * smoothstep(.3, 1.6, vZ), 0.); }`;
const MIRROR = /* glsl */ `${LIB}
varying vec3 vC, vW; varying float vZ, vK;
${GLOW}
void main() { if (vW.y < 0.) discard; gl_FragColor = vec4(boltGlow(vC) * vK * .6, 0.); }`;

/** The weapon's fire: swarms of short, fast light bolts, one stream to a port. Flight runs on the GPU; impacts are timed here. */
export class Bolts {
  readonly streams: Stream[] = Array.from({ length: MAX_BEAMS }, () => ({ a: new THREE.Vector3(), b: new THREE.Vector3(), power: 0 }));
  private live: Bolt[] = [];
  private pool: QuadPool;
  private v = new THREE.Vector3();
  constructor(fx: THREE.Scene, main: THREE.Scene) {
    this.pool = new QuadPool(1280, ['aA', 'aB', 'aC'], fxMaterial({}, FXLIB + VERT, FRAG, true));
    this.pool.mesh.renderOrder = 25;
    fx.add(this.pool.mesh);
    const mirror = new THREE.Mesh(
      this.pool.geo,
      new THREE.ShaderMaterial({
        uniforms: { ...G },
        vertexShader: LIB + VERT,
        fragmentShader: MIRROR,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneFactor,
      }),
    );
    mirror.layers.set(1);
    mirror.frustumCulled = false;
    mirror.renderOrder = 1100;
    main.add(mirror);
  }
  get airborne() {
    return this.live.length;
  }
  fire(
    port: number,
    a: THREE.Vector3,
    d: THREE.Vector3,
    range: number,
    o: { speed: number; length: number; radius: number; gain?: number; delay?: number; land?: Bolt['land'] },
  ) {
    const t0 = G.uTime.value + (o.delay ?? 0);
    this.pool.add([a.x, a.y, a.z, t0], [d.x, d.y, d.z, range], [o.speed, o.length, o.radius, o.gain ?? 1]);
    this.live.push({ a: a.clone(), d: d.clone(), range, t0, speed: o.speed, port, land: o.land });
  }
  /** Drop everything in flight, for a restart. */
  clear() {
    this.live = [];
    this.pool.reset();
    for (const s of this.streams) s.power = 0;
  }

  update(dt: number) {
    const now = G.uTime.value,
      done: Bolt[] = [];
    this.live = this.live.filter((b) => {
      if ((now - b.t0) * b.speed < b.range) return true;
      done.push(b);
      return false;
    });
    for (const b of done) b.land?.(this.v.copy(b.a).addScaledVector(b.d, b.range), b);
    this.pool.flush();
    // each port's stream lights the world as one soft line spanning its airborne bolts
    this.streams.forEach((s, i) => {
      let n = 0,
        lo = 1e9,
        hi = 0;
      const A = new THREE.Vector3(),
        D = new THREE.Vector3();
      for (const b of this.live) {
        const f = (now - b.t0) * b.speed;
        if (b.port !== i || f < 0) continue;
        n++;
        A.add(b.a);
        D.add(b.d);
        lo = Math.min(lo, f);
        hi = Math.max(hi, Math.min(f, b.range));
      }
      const want = Math.min(1, n / FULL);
      if (n) {
        A.divideScalar(n);
        D.normalize();
        const k = s.power < 0.02 ? 1 : Math.min(1, dt * 14);
        s.a.lerp(this.v.copy(A).addScaledVector(D, Math.max(0, lo - 8)), k);
        s.b.lerp(this.v.copy(A).addScaledVector(D, Math.max(hi, lo + 4)), k);
      }
      s.power += (want - s.power) * Math.min(1, dt * (want > s.power ? 18 : 9));
      if (s.power < 0.004) s.power = 0;
      const p = s.power * (0.88 + 0.12 * Math.sin(now * 47 + i * 2));
      G.uBeamA.value[i].set(s.a.x, s.a.y, s.a.z, 1);
      G.uBeamB.value[i].set(s.b.x, s.b.y, s.b.z, p * light(i));
      G.uBeamC.value[i].set(COLOR.r, COLOR.g, COLOR.b, i ? 0.07 : 0.2);
    });
  }
  /** Light reaching a point from all streams, for exposure control. */
  flux(p: THREE.Vector3) {
    let f = 0;
    const ab = new THREE.Vector3(),
      q = this.v;
    for (const [i, s] of this.streams.entries()) {
      if (s.power < 0.02) continue;
      ab.copy(s.b).sub(s.a);
      const t = Math.min(1, Math.max(0, q.copy(p).sub(s.a).dot(ab) / (ab.lengthSq() || 1)));
      const d = q.copy(s.a).addScaledVector(ab, t).distanceTo(p);
      f += (s.power * light(i)) / (d * (1 + d * 0.012) + 1.2);
    }
    return f;
  }
}
