import * as THREE from 'three';
import { G } from '../render/globals';
import { LIB } from '../render/glsl';
import { FXLIB, fxMaterial } from './common';
import type { Particles } from './particles';
import type { Smoke } from './smoke';

/** One of the weapon's emitters: the mouth of its bore, the way out, and what it is doing. */
export interface Port {
  at: THREE.Vector3;
  out: THREE.Vector3;
  /** 0 cold, 1 firing. */
  heat: number;
  /** Mean direction of its fire. */
  aim: THREE.Vector3;
  /** Muzzle flash: strength, the seed that gives each one its own shape, and seconds since it was lit. */
  flash: number;
  seed: number;
  age: number;
  /** How hot the bore still is; it takes a couple of seconds to stop glowing. */
  ember: number;
  /** Power of the bolts that have left since the sparks and smoke were last fed. */
  spent: number;
}

/** Metres of flare past the mouth, and its half width at the far end as a share of that. */
const FLARE = 34,
  OPENS = 0.05;
/** Radius of a full muzzle flash in metres, and its strength as a light on the stone and smoke around it. The main gun outshines the rest. */
const flashSize = (port: number) => (port ? 7 : 13),
  flashLight = (port: number) => (port ? 800 : 1700);

/** Quads by position.z: 0 the hot point in the bore, 1 the flare along the stream, 2 the muzzle flash, 3 its glow in the fog. */
const VERT = /* glsl */ `
attribute vec4 aP, aD, aF; varying vec3 vQ; varying float vZ, vI, vF, vW, vS;
void main() {
  bool blast = position.z > 1.5; vI = blast ? aF.x * aF.z : aP.w; vS = aD.w; vQ = position; gl_Position = vec4(2., 2., 2., 1.); if (vI < .003) return;
  // drawn a step towards the eye so the lip of the bore does not swallow it
  float d = length(uCam - aP.xyz); vec3 V = (uCam - aP.xyz) / d, p = aP.xyz + V * (blast ? 2. + aF.y * .7 : 1.4), w; vF = mix(exp(-fogDepth(uCam.y, p.y, d, 1.)), 1., uOrbit);
  vec3 R = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), U = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  if (position.z < .5) { vW = max(.42, d * .0013); w = p + (R * position.x + U * position.y) * vW * 9.; }
  else if (blast) { vW = aF.y * (position.z < 2.5 ? 1.7 : 5.); w = p + aD.xyz * aF.y * .25 + (R * position.x + U * position.y) * vW; }
  else { float u = position.y * .5 + .5; vec3 S = cross(aD.xyz, V); S /= max(length(S), .06); vW = max(.24, d * .0008) + u * ${FLARE}. * ${OPENS}; w = p + aD.xyz * u * ${FLARE}. + S * position.x * vW * 2.2; }
  vec4 v = viewMatrix * vec4(w, 1.); vZ = -v.z; gl_Position = projectionMatrix * v;
}`;
const FRAG = /* glsl */ `
varying vec3 vQ; varying float vZ, vI, vF, vW, vS;
/** White heart, ragged fireball and a few long uneven spikes. q in flash radii. */
vec3 burst(vec2 q, float s) {
  float r = length(q), n = texture(uNoise, vec3(q * .4 + s * 7.3, s * 5.1)).r, ball = smoothstep(.8, .05, r + (n - .5) * 1.1), ray = 0.;
  for (int i = 0; i < 7; i++) {
    vec2 h = hash22(vec2(float(i) * 3.7 + 1., s * 91.)); float a = (float(i) + h.x) * .8976; vec2 d = vec2(cos(a), sin(a)); float u = dot(q, d) / mix(.6, 1.65, h.y * h.y);
    if (u > 0. && u < 1.) ray += exp(-sq((q.x * d.y - q.y * d.x) / (.02 + .075 * (1. - u)))) * sq(1. - u);
  }
  return vec3(1., .84, .60) * (pow(ball, 3.) * 70. + ray * 16.) + vec3(1., .34, .06) * (ball * 10. + ray * 7.);
}
void main() {
  float near = 1.;
#ifndef MIRROR
  float gap = sceneDist(gl_FragCoord.xy) - vZ; if (gap < (vQ.z > 1.5 ? -8. : -.4)) discard; if (vQ.z > 1.5) near = smoothstep(-8., 3., gap);
#endif
  vec3 c; float r = length(vQ.xy);
  if (vQ.z < .5) { r *= 9.; if (r > 9.) discard; c = vec3(1., .86, .66) * smoothstep(1.35, .35, r) * 90. + vec3(1., .30, .06) * (exp(-r * 1.15) * 15. + exp(-r * .42) * .9 * smoothstep(9., 5., r)); }
  else if (vQ.z < 1.5) { float u = vQ.y * .5 + .5, x = vQ.x * 2.2, b = exp(-x * x * 1.6) * (1. - u) * (1. - u); c = mix(vec3(1., .74, .46), vec3(1., .28, .05), smoothstep(0., .35, u)) * b * 5. / (.25 + vW); }
  else if (r > 1.) discard;
  else if (vQ.z < 2.5) c = burst(vQ.xy * 1.7, vS) * smoothstep(1., .8, r);
  else c = vec3(1., .38, .09) * exp(-r * 4.5) * sq(1. - r) * (1.5 - vF) * .9;
  gl_FragColor = vec4(c * vI * near * (vQ.z > 2.5 ? 1. : mix(.4, 1., vF)), 0.);
}`;

/** The ports as points of light. While one fires, a muzzle flash bursts round it and a short flare opens out from the point along its stream. */
export class PortGlow {
  private p: THREE.InstancedBufferAttribute;
  private d: THREE.InstancedBufferAttribute;
  private f: THREE.InstancedBufferAttribute;
  constructor(
    fx: THREE.Scene,
    main: THREE.Scene,
    private ports: Port[],
  ) {
    const g = new THREE.InstancedBufferGeometry(),
      quad = [-1, -1, 1, -1, 1, 1, -1, 1];
    const v = [0, 1, 2, 3].flatMap((kind) => [0, 1, 2, 3].flatMap((i) => [quad[i * 2], quad[i * 2 + 1], kind]));
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(v), 3));
    g.setIndex([0, 4, 8, 12].flatMap((o) => [0, 1, 2, 0, 2, 3].map((i) => o + i)));
    const at = () => new THREE.InstancedBufferAttribute(new Float32Array(ports.length * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aP', (this.p = at() as THREE.InstancedBufferAttribute));
    g.setAttribute('aD', (this.d = at() as THREE.InstancedBufferAttribute));
    g.setAttribute('aF', (this.f = at() as THREE.InstancedBufferAttribute));
    g.instanceCount = ports.length;
    const m = new THREE.Mesh(g, fxMaterial({}, FXLIB + VERT, FXLIB + FRAG, true));
    m.renderOrder = 26;
    fx.add(m);
    // and once more for the puddles
    const mirror = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        uniforms: { ...G },
        defines: { MIRROR: '' },
        vertexShader: LIB + VERT,
        fragmentShader: LIB + FRAG,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneFactor,
      }),
    );
    mirror.layers.set(1);
    mirror.renderOrder = 1101;
    main.add(mirror);
    m.frustumCulled = mirror.frustumCulled = false;
  }
  update(lit: boolean, t: number) {
    this.ports.forEach((q, i) => {
      const k = lit ? 0.02 + Math.max(q.heat * (0.86 + 0.14 * Math.sin(t * 53 + i * 2.1)), q.ember * q.ember * 0.12) : 0,
        f = lit && q.flash > 0.01 ? q.flash : 0,
        size = flashSize(i) * (0.55 + 0.45 * f);
      this.p.setXYZW(i, q.at.x, q.at.y, q.at.z, k);
      this.d.setXYZW(i, q.aim.x, q.aim.y, q.aim.z, q.seed);
      this.f.setXYZW(i, f, size, i ? 1 : 1.7, 0);
      const s = flashSize(i) * 0.4;
      G.uPort.value[i].set(
        q.at.x + q.out.x * s,
        q.at.y + q.out.y * s,
        q.at.z + q.out.z * s,
        lit ? Math.max(f, q.ember * q.ember * 0.05) * flashLight(i) : 0,
      );
    });
    this.p.needsUpdate = this.d.needsUpdate = this.f.needsUpdate = true;
  }
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
/** Threads of smoke wound out of each bore, puffs a second in every one of them, and fingers of smoke a second blown out by the fire. */
const THREADS = 8,
  PACE = 14,
  BLOW = 11;

/** What the fire leaves at the ports: sparks and fingers of smoke with every burst, threads that coil out of the hot bore and climb the stone, and a few curls that hang about the mouth for some seconds after the last bolt. */
export class PortSmoke {
  private s: { idle: number; soot: number; blow: number; spark: number; owed: number[]; last: number[]; turn: number }[];
  private v = new THREE.Vector3();
  private p = new THREE.Vector3();
  private side = new THREE.Vector3();
  private up = new THREE.Vector3();
  private t = 0;
  constructor(
    private ports: Port[],
    private fx: Particles,
    private smoke: Smoke,
  ) {
    this.s = ports.map(() => ({
      idle: 9,
      soot: 0,
      blow: 0,
      spark: 0,
      owed: Array(THREADS).fill(0),
      last: Array(THREADS).fill(-1),
      turn: rnd(0, 6.28),
    }));
  }
  reset() {
    for (const s of this.s) {
      s.idle = 9;
      s.soot = s.blow = s.spark = 0;
      s.last.fill(-1);
    }
  }
  update(dt: number) {
    this.t += dt;
    this.ports.forEach((p, i) => {
      const s = this.s[i],
        big = i ? 1 : 1.4,
        n = p.spent;
      p.spent = 0;
      this.side.set(p.out.z, 0, -p.out.x).normalize();
      this.up.crossVectors(p.out, this.side);
      if (this.up.y < 0) this.up.negate();
      if (n) {
        if (s.idle > 0.45) this.blast(p, big * Math.min(1, n));
        s.idle = 0;
        s.soot = Math.min(1, s.soot + n * 0.022);
        s.spark += n * (i ? 0.9 : 1.5);
        s.blow += dt * BLOW;
      } else {
        const was = s.idle;
        s.idle += dt;
        if (was < 0.15 && s.idle >= 0.15 && s.soot > 0.2) this.hang(p, big * Math.sqrt(s.soot)); // a real burst has ended, not a gap between ranging shots
        s.soot *= Math.exp(-dt / 3.4);
        if (s.soot < 0.03) s.soot = 0;
        s.spark += s.soot * Math.max(0, 1 - s.idle / 1.5) * dt * 26; // the last embers drip from the lip
      }
      for (; s.spark >= 1; s.spark--) this.spark(p, s.idle ? 0.12 : 1, big);
      for (; s.blow >= 1; s.blow--) this.finger(p, big);
      if (s.soot) for (let j = 0; j < THREADS; j++) this.thread(p, s, i, j, dt, big);
    });
  }
  private spark(p: Port, push: number, big: number) {
    const v = this.v.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize();
    v.multiplyScalar(push < 0.2 ? 4 : 10 + 56 * Math.random() ** 1.5).addScaledVector(p.aim, push * rnd(20, 90));
    this.fx.spark(p.at, v, rnd(0.5, 1.7), rnd(16, 38), rnd(0.12, 0.26) * big, 1.7);
  }
  /** The first bolt of a burst clears the bore: a wide shower, and smoke thrown out sideways in a few ragged arcs. */
  private blast(p: Port, k: number) {
    for (let i = 0; i < 46 * k; i++) this.spark(p, rnd(0.3, 1), 1 + k * 0.3);
    for (let j = 0, a0 = rnd(0, 6.28); j < 4; j++, a0 += rnd(1.2, 2)) {
      const n = 13,
        wide = rnd(0.9, 2),
        push = rnd(9, 20),
        ahead = rnd(4, 15),
        wave = rnd(0, 6.28),
        strand = rnd(0, 64);
      for (let i = 0, last = -1; i < n; i++) {
        const u = i / (n - 1),
          a = a0 + u * wide,
          r = push * (1 + 0.3 * Math.sin(u * 5 + wave));
        this.v
          .copy(this.side)
          .multiplyScalar(Math.cos(a) * r)
          .addScaledVector(this.up, Math.sin(a) * r)
          .addScaledVector(p.out, ahead * (1 + 0.4 * Math.sin(u * 4 + wave * 2)));
        last = this.smoke.puff(p.at, this.v, {
          life: 4.4,
          size: 0.6,
          spread: 0.5,
          drag: 2.2,
          thick: 0.5 * k * Math.sin(Math.PI * (0.06 + 0.88 * u)),
          after: last,
          calm: 0.7,
          strand,
        });
      }
    }
  }
  /** A finger of smoke shot out along the line of fire: the tip outruns the root, so it stretches as it goes. */
  private finger(p: Port, big: number) {
    const v = this.v.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(0.16).add(p.aim).normalize(),
      far = rnd(10, 32),
      life = rnd(3.4, 6.4),
      thick = rnd(0.06, 0.19) * big;
    for (let i = 0, last = -1, strand = rnd(0, 64); i < 6; i++)
      last = this.smoke.puff(p.at, this.p.copy(v).multiplyScalar(far * (0.2 + 0.16 * i)), {
        life: life - i * 0.12,
        size: 0.7 * big,
        spread: 1.2,
        drag: 1.9,
        thick,
        after: last,
        calm: 0.8,
        strand,
      });
  }
  /** Carry on one of the threads that wind up from a hot bore. Each starts from its own spot on the lip, which creeps round, and lets out more and less smoke by turns. */
  private thread(p: Port, s: PortSmoke['s'][number], i: number, j: number, dt: number, big: number) {
    for (s.owed[j] += dt * PACE; s.owed[j] >= 1; s.owed[j]--) {
      const ago = (s.owed[j] - 1) / PACE,
        t = this.t - ago + s.turn * 9,
        a = (j / THREADS) * Math.PI * 2 + s.turn + t * 0.35,
        c = Math.cos(a),
        q = Math.sin(a),
        flow = 0.5 + 0.5 * Math.sin(t * 1.9 + j * 2.4 + 1.6 * Math.sin(t * 0.83 + j));
      this.p
        .copy(p.at)
        .addScaledVector(this.side, c * 0.5 * big)
        .addScaledVector(this.up, q * 0.5 * big);
      this.v
        .copy(p.out)
        .multiplyScalar(2.4 + 0.5 * Math.sin(t * 1.3 + j))
        .addScaledVector(this.side, c * 0.5)
        .addScaledVector(this.up, q * 0.5);
      s.last[j] = this.smoke.puff(this.p, this.v, {
        ago,
        life: 14 + 2 * Math.sin(j * 1.7 + t * 0.2),
        size: 0.22 * big,
        spread: 0.06,
        drag: 0.45,
        thick: (0.01 + 0.065 * flow * flow) * s.soot ** 0.35,
        after: s.last[j],
        calm: 0.9,
        strand: j * 7 + i,
      });
      // and between the threads the thin haze that is left of the older ones
      if (j < 3 && Math.random() < 0.2)
        this.smoke.puff(this.p, this.v, {
          ago,
          life: 13,
          size: big,
          spread: 1.1,
          drag: 0.45,
          thick: 0.13 * Math.sqrt(s.soot),
          calm: 1.2,
          ease: 0.8,
        });
    }
  }
  /** What stays round the mouth when a burst ends: a few loose curls that hardly move and thin out slowly. */
  private hang(p: Port, big: number) {
    const w = new THREE.Vector3();
    for (let k = 0; k < 7; k++) {
      const a = rnd(0, 6.28),
        r = rnd(1.4, 4) * big,
        turn = rnd(2.4, 4.6) * (Math.random() < 0.5 ? -1 : 1),
        out = rnd(1, 4),
        x = rnd(-1.6, 1.6) * big,
        y = rnd(0, 3) * big,
        life = rnd(6, 10);
      w.copy(p.out)
        .multiplyScalar(rnd(0.2, 0.8))
        .addScaledVector(this.side, x * 0.3);
      for (let i = 0, last = -1, strand = rnd(0, 64); i < 14; i++) {
        const u = i / 13,
          q = a + turn * u;
        this.p
          .copy(p.at)
          .addScaledVector(p.out, out + u * 1.5)
          .addScaledVector(this.side, x + Math.cos(q) * r)
          .addScaledVector(this.up, y + Math.sin(q) * r * 0.8);
        last = this.smoke.puff(this.p, w, {
          life,
          size: 0.6,
          spread: 0.26,
          drag: 0.4,
          thick: 0.14 * Math.sin(Math.PI * (0.1 + 0.8 * u)),
          after: last,
          calm: 0.4,
          ease: 0.9,
          strand,
        });
      }
    }
  }
}
