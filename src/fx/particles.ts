import * as THREE from 'three';
import { G } from '../render/globals';
import { FXLIB, QuadPool, fxMaterial } from './common';

export const PUFF = { smoke: 0, fire: 1, steam: 2, mud: 3, glow: 4, flame: 5, ion: 6 } as const;
export type PuffKind = keyof typeof PUFF;
type V3 = THREE.Vector3;

const PUFF_VERT = /* glsl */ `
${FXLIB}
attribute vec4 aP, aV, aS, aC; varying vec2 vQ; varying vec3 vL, vW, vR, vU; varying vec4 vC; varying float vA, vZ, vF, vT;
void main() {
  float t = uTime - aP.w, life = aV.w; vA = t / life; if (vA < 0. || vA > 1.) { gl_Position = vec4(2., 2., 2., 1.); return; }
  float k = max(aS.z, .001); vec3 p = aP.xyz + aV.xyz * (1. - exp(-k * t)) / k + vec3(.55, 0., .3) * t * step(aC.x, 2.5) * .8; p.y += .5 * aS.w * t * t / (1. + t * k * .7);
  float s = mix(aS.x, aS.y, 1. - exp(-3.2 * vA)); float a = aC.y * 6.28 + t * (aC.y - .5) * .5; vec2 q = mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy;
  // Keep the base of a flame pinned to its source, even as the tongue lengthens.
  if (aC.x > 4.5 && aC.x < 5.5) { a = 0.; q = vec2(position.x * .74, position.y + .59); }
  vec3 R = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), U = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]); vec3 w = p + (R * q.x + U * q.y) * s;
  vQ = position.xy; vR = R * cos(a) + U * sin(a); vU = U * cos(a) - R * sin(a); vL = volLight(p); vW = w; vC = aC; vF = s; vT = t; vec4 v = viewMatrix * vec4(w, 1.); vZ = -v.z; gl_Position = projectionMatrix * v;
}`;

const PUFF_FRAG = /* glsl */ `
${FXLIB}
varying vec2 vQ; varying vec3 vL, vW, vR, vU; varying vec4 vC; varying float vA, vZ, vF, vT;
void main() {
  float r = length(vQ); if (r > 1. || vZ < .12 || indoors(vW)) discard; float sd = sceneDist(gl_FragCoord.xy); float soft = sat((sd - vZ) / (vF * .45 + .05)) * smoothstep(.15, 1.1, vZ); if (soft <= 0.) discard;
  float kind = vC.x, seed = vC.y; vec3 np = vec3(vQ * .23 + seed * 7.3, seed * 3.1 + vT * .055 / (1. + vF * .05)); float n = texture(uNoise, np).r * .62 + texture(uNoise, np * 2.9 + .2).a * .38;
  if (kind > 5.5) {
    float a = vC.z * soft * fogT(vW) * sq(1. - vA);
    float shell = exp(-abs(r + (n - .5) * .23 - .39) * 25.) * .45;
    vec3 light = vec3(.07, .43, 1.) * (shell + sq(1. - r)) + vec3(.6, .91, 1.) * exp(-r * 12.);
    gl_FragColor = vec4(light * a, 0.); return;
  }
  if (kind > 4.5) {
    // Two speeds of upward-moving noise peel orange wisps off the incandescent core.
    vec3 flow = vec3(vQ * vec2(.31, .22) + seed * 9., seed + vT * .48);
    flow.y -= vT * .51;
    float eddy = texture(uNoise, flow).r, fine = texture(uNoise, flow * 3.7 + vec3(0., -vT, 0.)).a;
    float h = vQ.y * .5 + .5;
    float x = abs(vQ.x + (eddy - .5) * (.53 + h) + (fine - .5) * .24);
    float base = 1. - h - x * 1.2 + (eddy * .72 + fine * .28 - .52) * .92;
    float burn = sat(base * 1.55) * (1. - vA * .62);
    float fade = (1. - smoothstep(.76, 1., r)) * (1. - smoothstep(.38, 1., vA));
    float a = smoothstep(.013, .24, base) * vC.w * fade * soft;
    vec3 c = vec3(1., .118, .012) * (1.1 + burn * 4.) + vec3(1., .52, .078) * pow(burn, 3.) * 18.;
    gl_FragColor = vec4(c * a * vC.z * fogT(vW), a * .69); return;
  }
  if (kind > 3.5) { float g = pow(1. - r, 2.2) * (1. - vA) * (1. - vA); gl_FragColor = vec4(mix(vec3(1., .38, .10), vec3(1., .86, .62), g) * g * vC.z * soft * fogT(vW), 0.); return; }
  // Fold the large, long-lived clouds as they billow and cool.
  if (kind < 1.5 && vF > 1.) {
    vec3 flow = np * 2.3 + vec3(n * .23, -vT * .032, .61);
    n = n * .62 + texture(uNoise, flow).g * .26 + texture(uNoise, flow * 3.2).r * .12;
  }
  float body = 1. - r * r; float er = mix(.02, .62, smoothstep(.25, 1., vA)); float d = smoothstep(er, er + .42, body * .95 + (n - .5) * 1.25); if (d < .003) discard;
  float fadeIn = smoothstep(0., kind > .5 && kind < 1.5 ? .02 : .07, vA), a = d * vC.w * fadeIn * (1. - smoothstep(.55, 1., vA)) * soft;
  float n2 = texture(uNoise, np + vec3(.018, .012, 0.)).r * .62 + texture(uNoise, (np + vec3(.018, .012, 0.)) * 2.9 + .2).a * .38; vec3 N = normalize(vR * (vQ.x * .8 + (n - n2) * 9.) + vU * (vQ.y * .8 + (n - n2) * 6.) + normalize(uCam - vW) * .6);
  vec3 alb = kind < .5 ? vec3(.085, .082, .085) : kind < 1.5 ? vec3(.05, .046, .044) : kind < 2.5 ? vec3(.30, .305, .32) : vec3(.050, .043, .036);
  float rim = .55 + .6 * sat(dot(N, normalize(vec3(uSunDir.x, .55, uSunDir.z)))); vec3 c = alb * vL * rim * (kind < 2.5 ? 3.1 : 2.3);
  if (kind > .5 && kind < 1.5) { float T = vC.z * sat(1.25 - vA * 2.6) * sat(d * .98 - r * .34 + (n - .44) * 1.96); c += vec3(1., .24, .035) * T * T * 9. + vec3(1., .62, .24) * pow(T, 5.) * 20.; }
  float f = fogT(vW); c = mix(hazeAt(vW), c, f); gl_FragColor = vec4(c * a, a);
}`;

const SPARK_VERT = /* glsl */ `
${FXLIB}
attribute vec4 aP, aV, aC; varying vec2 vQ; varying float vZ, vH; varying vec3 vW;
vec3 at(float t) { float k = .55; vec3 p = aP.xyz + aV.xyz * (1. - exp(-k * t)) / k; p.y -= 4.9 * aC.z * t * t; float g = aC.w + .02; if (p.y < g) p.y = g + min((g - p.y) * .28, .45) * (1. - sat(t / aV.w)); return p; }
void main() {
  float t = uTime - aP.w, u = t / aV.w; if (u < 0. || u > 1.) { gl_Position = vec4(2., 2., 2., 1.); return; }
  vec3 a = at(t), b = at(max(t - .028, 0.)); vec3 dir = a - b; float l = length(dir); dir = l > 1e-4 ? dir / l : vec3(0., 1., 0.); vec3 V = normalize(uCam - a), S = normalize(cross(dir, V)); float w = max(aC.y * (1. - u * .6), length(uCam - a) * .0007);
  vec3 p = mix(b, a, position.y * .5 + .5) + S * position.x * w + dir * position.y * w; vQ = position.xy; vH = aC.x * pow(1. - u, 1.4) * min(1., aC.y / w * 1.4); vW = p; vec4 v = viewMatrix * vec4(p, 1.); vZ = -v.z; gl_Position = projectionMatrix * v;
}`;
const SPARK_FRAG = /* glsl */ `
${FXLIB}
varying vec2 vQ; varying float vZ, vH; varying vec3 vW;
void main() { if (vZ < .1 || indoors(vW) || sceneDist(gl_FragCoord.xy) < vZ - .05) discard; float g = pow(1. - abs(vQ.x), 1.6) * smoothstep(1., .55, abs(vQ.y)); vec3 c = mix(vec3(1., .20, .03), vec3(1., .74, .42), sat(vH * .16)) * vH * g; gl_FragColor = vec4(c * fogT(vW), 0.); }`;

const rand = (a: number, b: number) => a + Math.random() * (b - a);

export class Particles {
  readonly puffs = new QuadPool(2600, ['aP', 'aV', 'aS', 'aC'], fxMaterial({}, PUFF_VERT, PUFF_FRAG, false));
  readonly sparks = new QuadPool(7600, ['aP', 'aV', 'aC'], fxMaterial({}, SPARK_VERT, SPARK_FRAG, true));
  constructor(scene: THREE.Scene) {
    this.puffs.mesh.renderOrder = 20;
    this.sparks.mesh.renderOrder = 30;
    scene.add(this.puffs.mesh, this.sparks.mesh);
  }

  puff(
    kind: PuffKind,
    p: V3,
    v: V3,
    life: number,
    s0: number,
    s1: number,
    o: { drag?: number; lift?: number; heat?: number; alpha?: number; delay?: number } = {},
  ) {
    this.puffs.add(
      [p.x, p.y, p.z, G.uTime.value + (o.delay ?? 0)],
      [v.x, v.y, v.z, life],
      [s0, s1, o.drag ?? 1, o.lift ?? 0],
      [PUFF[kind], Math.random(), o.heat ?? 1, o.alpha ?? 0.8],
    );
  }
  spark(p: V3, v: V3, life: number, heat = 6, width = 0.012, gravity = 1, ground = -99) {
    this.sparks.add([p.x, p.y, p.z, G.uTime.value], [v.x, v.y, v.z, life], [heat, width, gravity, ground]);
  }

  sparkBurst(p: V3, dir: V3, n: number, speed: number, spread: number, heat = 7, width = 0.012, ground = -99) {
    const v = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      v.set(rand(-1, 1), rand(-1, 1), rand(-1, 1))
        .normalize()
        .multiplyScalar(spread)
        .add(dir)
        .normalize()
        .multiplyScalar(speed * rand(0.25, 1));
      this.spark(p, v, rand(0.35, 1.5), heat * rand(0.5, 1.3), width * rand(0.6, 1.5), 1, ground);
    }
  }
  flush() {
    this.puffs.flush();
    this.sparks.flush();
  }
  reset() {
    this.puffs.reset();
    this.sparks.reset();
  }
}
