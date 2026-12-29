import * as THREE from 'three';
import { G } from '../render/globals';
import { SHELL, shellRadius, WEAPON_Z } from '../world/layout';
import { FXLIB, fxMaterial } from './common';

const HITS = 8;
const VERT = /* glsl */ `${FXLIB}
uniform float uInset; varying vec3 vN, vW; varying float vZ;
void main() {
  // a unit sphere drawn out into the weapon's outline
  float q = max(1. - position.y * position.y, 1e-5), a = SHELL.y - uInset, c = SHELL.z - uInset; vec3 side = vec3(position.x, 0., position.z);
  vN = normalize(side * pow(q, .5 - TAPER) + vec3(0., 2. * TAPER * position.y * a / c, 0.)); vW = vec3(AXIS.x, SHELL.x + position.y * c, AXIS.y) + side * pow(q, TAPER - .5) * a;
  vec4 v = viewMatrix * vec4(vW, 1.); vZ = -v.z; gl_Position = projectionMatrix * v;
}`;
const FRAG = /* glsl */ `${FXLIB}
uniform float uInset, uPower, uBreak, uNuke, uContain; uniform vec4 uHit[${HITS}]; uniform vec4 uHitB[${HITS}]; uniform vec3 uBreakAt; varying vec3 vN, vW; varying float vZ;
void main() {
  if (uPower <= 0. || vW.y < -.6) discard; float sd = sceneDist(gl_FragCoord.xy); if (sd < vZ) discard;
  vec3 N = normalize(vN), P = vW - vec3(AXIS.x, SHELL.x, AXIS.y), D = P / 62.; // D carries the patterns, at a fixed size in metres
  vec3 V = normalize(uCam - vW); float nv = abs(dot(N, V)), t = uTime, dw = length(uCam - vW), near = smoothstep(26., 2., dw), mid = smoothstep(95., 25., dw), fr = pow(1. - nv, 2. + mid), rim = mix(.040, .085, mid); // from afar only the outline shows, so the stone inside still reads first
  vec3 q = D * 2.6 + vec3(0., t * .012, uInset); float f = texture(uNoise, q + texture(uNoise, q * .7 + t * .01).rgb * .22).r; float fil = pow(1. - abs(f * 2. - 1.), 7.); float fine = pow(1. - abs(texture(uNoise, D * 13. + t * .03).a * 2. - 1.), 9.);
  float I = mix(.001, .002, mid) + fr * rim + fil * (mix(.003, .006, mid) + fr * rim * .8) + fine * near * .10; float edge = smoothstep(3.2, 0., sd - vZ); I += edge * (.28 + .5 * fil) + smoothstep(3.5, 0., vW.y) * .10;
  // rain flashing to vapour where it meets the field
  vec2 g = vec2(atan(P.x, -P.z) * 28., P.y * .64); vec2 id = floor(g); float ph = fract(t * (1.2 + hash12(id)) + hash12(id + 7.)); I += smoothstep(.26, .0, length(fract(g) - .5)) * step(.80, hash12(id + floor(t * 1.4 + hash12(id)))) * (1. - ph) * .22 * uRain * smoothstep(-.1, .25, N.y);
  vec3 c = mix(vec3(.30, .50, 1.), vec3(.62, .80, 1.), fil) * I;
  for (int i = 0; i < ${HITS}; i++) {
    float a = uTime - uHit[i].w; if (a < 0. || a > uHitB[i].y) continue; float ang = length(vW - uHit[i].xyz); float s = uHitB[i].x, k = a / uHitB[i].y;
    float wv = exp(-sq((ang - a * 34. * sqrt(s)) / (1.6 + a * 5.))) + .5 * exp(-sq((ang - a * 19. * sqrt(s)) / (1. + a * 3.))); float cr = exp(-ang / (2.2 * s) - a * 3.4); float web = pow(1. - abs(texture(uNoise, D * 8. + uHitB[i].z).g * 2. - 1.), 5.) * exp(-ang / (5.5 * s)) * (1. - k);
    c += mix(vec3(.38, .60, 1.), vec3(1., .72, .44), uHitB[i].w) * (wv * (1. - k) * (1. - k) * (.55 + fil) + web * 1.8 + cr * 5.) * min(s, 2.4);
  }
  if (uBreak > .001) { float ang = length(vW - uBreakAt); float w = texture(uNoise, D * 5.5 + .3).g; float line = smoothstep(.10, .0, abs(w - .52)) + smoothstep(.05, 0., abs(texture(uNoise, D * 13.).g - .5)) * .6; float reach = smoothstep(uBreak * 30., uBreak * 12., ang); c += vec3(.75, .88, 1.) * line * reach * uBreak * 3.2; c *= 1. - smoothstep(uBreak * 6.5, uBreak * 4., ang) * step(uInset, 1.) * .85; }
  float alpha = 0.;
  if (uNuke > .001) {
    // plasma pouring down the stone's outline from the tip
    float fall = .5 - .5 * P.y / SHELL.z; vec3 F = D * vec3(1., .6, 1.); float front = smoothstep(uNuke * 1.7 - .05, uNuke * 1.7 - .55, fall); float n = texture(uNoise, F * 2.2 + vec3(0., t * .10, 0.) + texture(uNoise, F * 1.1 + t * .03).rgb * .4).r * .6 + texture(uNoise, F * 7. + vec3(0., t * .3, 0.)).a * .4; float T = front * smoothstep(.18, .75, n + .35 - uNuke * .5) * exp(-max(uNuke - .55, 0.) * 4.5);
    c += (vec3(1., .26, .05) * T * 6. + vec3(1., .74, .42) * pow(T, 3.) * 34.) * step(uInset, 1.); alpha = sat(T * 1.1) * step(uInset, 1.);
  }
  if (uContain > .001) { float n = texture(uNoise, D * 2. + vec3(t * .12, -t * .25, 0.)).r * .6 + texture(uNoise, D * 6. - vec3(0., t * .5, 0.)).a * .4; float T = smoothstep(.75 - uContain * .8, 1.05 - uContain * .55, n + uContain * .35); c += (vec3(1., .30, .06) * T * 8. + vec3(1., .82, .55) * pow(T, 3.) * 60. * uContain) * step(uInset, 1.) + vec3(.6, .75, 1.) * fr * uContain * 2.; alpha = max(alpha, sat(T * uContain * 1.3)); }
  float fg = fogT(vW); gl_FragColor = vec4(c * uPower * mix(.35, 1., fg) * smoothstep(.2, 2.5, vZ) * mix(.34, 1., smoothstep(2., 12., vZ)), alpha * fg);
}`;

/** Energy field in the weapon's own olive outline. Three nested shells give it visible thickness. */
export class Shield {
  readonly u = {
    uPower: { value: 1 },
    uBreak: { value: 0 },
    uNuke: { value: 0 },
    uContain: { value: 0 },
    uBreakAt: { value: new THREE.Vector3(0, SHELL.y, WEAPON_Z + SHELL.a) },
    uHit: { value: Array.from({ length: HITS }, () => new THREE.Vector4(0, 0, 0, -99)) },
    uHitB: { value: Array.from({ length: HITS }, () => new THREE.Vector4()) },
  };
  static readonly LAYERS = [0, 3.4, 6.8];
  private n = 0;
  private m = 0;
  private group = new THREE.Group();
  constructor(
    private near: THREE.Scene,
    private far: THREE.Scene,
  ) {
    const g = new THREE.SphereGeometry(1, 128, 80);
    for (const inset of Shield.LAYERS) {
      const m = new THREE.Mesh(g, fxMaterial({ ...this.u, uInset: { value: inset } }, VERT, FRAG, false));
      m.frustumCulled = false;
      m.renderOrder = 15;
      this.group.add(m);
    }
    far.add(this.group);
  }
  /** Close to the wall its fine pattern must stay sharp; from farther off it belongs to the haze. */
  update(cam: THREE.Vector3) {
    const home = Math.abs(Shield.depth(cam)) < 45 ? this.near : this.far;
    if (this.group.parent !== home) home.add(this.group);
  }
  /** Register an impact in world space; tint 0 cool, 1 hot. */
  hit(p: THREE.Vector3, size = 1, life = 2.4, tint = 0) {
    const small = size < 0.6;
    const i = small ? 5 + (this.m++ % 3) : this.n++ % 5;
    this.u.uHit.value[i].set(p.x, p.y, p.z, G.uTime.value);
    this.u.uHitB.value[i].set(size, life, Math.random() * 9, tint);
  }
  /** Point on the outer wall: bearing round the axis from the landing side towards +X, and height. */
  static at(bearing: number, y: number) {
    const r = shellRadius(y);
    return new THREE.Vector3(Math.sin(bearing) * r, y, WEAPON_Z + Math.cos(bearing) * r);
  }
  /** Distance along a unit ray to its first crossing of the outer wall, or null. */
  static cast(o: THREE.Vector3, d: THREE.Vector3): number | null {
    // the solid is convex, so this has one minimum along the ray and is negative only inside
    const f = (t: number) => {
      const y = (o.y + d.y * t - SHELL.y) / SHELL.c;
      return (Math.hypot(o.x + d.x * t, o.z + d.z * t - WEAPON_Z) / SHELL.a) ** (1 / SHELL.taper) + y * y - 1;
    };
    const far = Math.hypot(o.x, o.y - SHELL.y, o.z - WEAPON_Z) + SHELL.c;
    let a = 0,
      b = far;
    for (let i = 0; i < 44; i++) {
      const p = a + (b - a) / 3,
        q = b - (b - a) / 3;
      if (f(p) < f(q)) b = q;
      else a = p;
    }
    const mid = (a + b) / 2,
      within = f(0) < 0;
    if (!within && f(mid) > 0) return null;
    [a, b] = within ? [mid, far] : [0, mid];
    for (let i = 0; i < 30; i++) {
      const m = (a + b) / 2;
      if (f(m) < 0 === within) a = m;
      else b = m;
    }
    return (a + b) / 2;
  }
  /** Metres below the outer wall, negative outside; matches shellDist in the shaders. */
  static depth(p: THREE.Vector3) {
    const u = THREE.MathUtils.clamp((p.y - SHELL.y) / SHELL.c, -0.98, 0.98),
      q = 1 - u * u,
      r = SHELL.a * q ** SHELL.taper,
      k = (2 * SHELL.taper * u * r) / (q * SHELL.c);
    return Math.min((r - Math.hypot(p.x, p.z - WEAPON_Z)) / Math.sqrt(1 + k * k), SHELL.c - Math.abs(p.y - SHELL.y));
  }
  static inside(p: THREE.Vector3, inset = 0) {
    return Shield.depth(p) > inset;
  }
  reset() {
    this.u.uPower.value = 1;
    this.u.uBreak.value = this.u.uNuke.value = this.u.uContain.value = 0;
    for (const h of this.u.uHit.value) h.w = -99;
  }
}
