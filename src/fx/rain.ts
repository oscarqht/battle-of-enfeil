import * as THREE from 'three';
import { FXLIB, fxMaterial } from './common';

const RAIN_VERT = /* glsl */ `
${FXLIB}
attribute vec4 aR; uniform vec3 uCamVel; uniform vec3 uBox; varying vec2 vQ; varying vec3 vL; varying float vZ, vAl;
void main() {
  vec3 fall = vec3(1.7, -9.6 - aR.w * 2.4, 1.1); vec3 p = mod(aR.xyz * uBox + fall * uTime - uCam, uBox) - uBox * .5 + uCam; float wall = shellDist(p); float d = length(p - uCam);
  vec3 rel = (fall - uCamVel) * .021; if (uRoof.x > .5) wall = min(wall, bayDist(p) - length(rel) * .5); /* no part of a streak under a roof */ vec3 dir = normalize(rel); vec3 S = normalize(cross(dir, normalize(uCam - p))); float w = max(.0021, d * .00052); vec3 q = p + dir * position.y * length(rel) * .5 + S * position.x * w;
  vQ = position.xy; vL = volLight(p); vAl = smoothstep(.5, 2.2, d) * (1. - smoothstep(uBox.x * .34, uBox.x * .5, d)) * step(0., wall) * min(1., .0021 / w * 1.7) * step(aR.w, uRain); vec4 v = viewMatrix * vec4(q, 1.); vZ = -v.z; if (vAl <= 0. || uOrbit > .5) { gl_Position = vec4(2., 2., 2., 1.); return; } gl_Position = projectionMatrix * v;
}`;
const RAIN_FRAG = /* glsl */ `
${FXLIB}
varying vec2 vQ; varying vec3 vL; varying float vZ, vAl;
void main() { if (sceneDist(gl_FragCoord.xy) < vZ) discard; float a = (1. - vQ.x * vQ.x) * smoothstep(1., .3, abs(vQ.y)) * vAl * .36; vec3 c = min(vL * 1.55 + uSkyGlow * .10, vec3(9.)); gl_FragColor = vec4(c * a, a * .35); }`;

const SPLASH_VERT = /* glsl */ `
${FXLIB}
attribute vec4 aR; uniform sampler2D uHeight; uniform vec4 uHeightRect; varying vec2 vQ; varying float vZ, vK, vS, vA; varying vec3 vL;
void main() {
  float R = 15.; float T = .22 + aR.w * .12; float n = floor(uTime / T + aR.z * 9.); vK = fract(uTime / T + aR.z * 9.); vec2 h = hash22(aR.xy * 91. + n * 1.37); vec2 q = mod(h * R * 2. + aR.xy * R * 2. - uCam.xz, R * 2.) - R + uCam.xz;
  vec2 u = (q - uHeightRect.xy) / uHeightRect.zw * (1023. / 1024.) + .5 / 1024.; float g = textureLod(uHeight, u, 0.).r, y = max(g, 0.); float pool = smoothstep(.05, -.02, g); vA = mix(.3, 1., pool); vec3 p = vec3(q.x, y, q.y); float d = length(p - uCam);
  vec3 hull = abs((uBay * vec4(p, 1.)).xyz - vec3(0., 0., 1.95)); bool dry = uRoof.x > .5 && max(hull.x, hull.z) < 9.8;
  if (dry || shellDist(p) < 0. || d > R || aR.w > uRain || uOrbit > .5) { gl_Position = vec4(2., 2., 2., 1.); return; }
  vec3 Rg = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]); float s = (.028 + .045 * h.x) * mix(.5, 1., pool); vec3 w = p + Rg * position.x * s * (.5 + vK) + vec3(0., (position.y * .5 + .5) * s * 1.5, 0.); vQ = position.xy; vS = h.y; vL = volLight(p); vec4 v = viewMatrix * vec4(w, 1.); vZ = -v.z; gl_Position = projectionMatrix * v;
}`;
const SPLASH_FRAG = /* glsl */ `
${FXLIB}
varying vec2 vQ; varying float vZ, vK, vS, vA; varying vec3 vL;
void main() { if (sceneDist(gl_FragCoord.xy) < vZ - .06) discard; float y = vQ.y * .5 + .5; float x = vQ.x; float crown = 0.; for (int i = 0; i < 5; i++) { float a = (float(i) - 2.) * .42 + (vS - .5) * .3; float hh = (1. - abs(a) * .5) * 4. * vK * (1. - vK); vec2 d = vec2((x - a * (y + .25)) * 3.2, (y - hh * .85) * 3.4); crown += exp(-dot(d, d) * 7.) + exp(-sq((x - a * (y + .25)) * 9.)) * step(y, hh * .85) * .35; }
  float a = min(crown, 1.) * (1. - vK) * .5 * vA; gl_FragColor = vec4(min(vL * 1.35, vec3(8.)) * a, a * .5); }`;

function cloud(n: number, seed: number) {
  let s = seed;
  const r = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const a = new Float32Array(n * 4);
  for (let i = 0; i < a.length; i++) a[i] = r();
  g.setAttribute('aR', new THREE.InstancedBufferAttribute(a, 4));
  g.instanceCount = n;
  return g;
}

export class Rain {
  private vel = { value: new THREE.Vector3() };
  private last = new THREE.Vector3();
  private drops: THREE.InstancedBufferGeometry;
  private splash: THREE.InstancedBufferGeometry;
  private first = true;
  constructor(
    scene: THREE.Scene,
    private readonly maxDrops = 11000,
    private readonly maxSplash = 1500,
  ) {
    this.drops = cloud(maxDrops, 77);
    this.splash = cloud(maxSplash, 99);
    const a = new THREE.Mesh(
      this.drops,
      fxMaterial({ uCamVel: this.vel, uBox: { value: new THREE.Vector3(30, 20, 30) } }, RAIN_VERT, RAIN_FRAG, false),
    );
    a.renderOrder = 40;
    const b = new THREE.Mesh(this.splash, fxMaterial({}, SPLASH_VERT, SPLASH_FRAG, false));
    b.renderOrder = 10;
    a.frustumCulled = b.frustumCulled = false;
    scene.add(a, b);
  }
  quality(k: number) {
    this.drops.instanceCount = Math.round(this.maxDrops * k);
    this.splash.instanceCount = Math.round(this.maxSplash * k);
  }
  update(cam: THREE.Vector3, dt: number) {
    if (this.first) {
      this.last.copy(cam);
      this.first = false;
    }
    if (dt > 0) {
      const v = cam.clone().sub(this.last).divideScalar(dt);
      if (v.length() > 40) v.setLength(0);
      this.vel.value.lerp(v, 0.3);
    }
    this.last.copy(cam);
  }
}
