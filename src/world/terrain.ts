import * as THREE from 'three';
import { G } from '../render/globals';
import { LIB, RIPPLES, SHADOW } from '../render/glsl';
import { BREAKER, LANDING, PATH_COVER, RETALIATION, RIDGE_Z, SHIELD_GROUND, WEAPON_Z } from './layout';

const N = 1024;
const RECT = { x: -320, z: -470, s: 640 };
const CELL = RECT.s / (N - 1);

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const hash = (x: number, y: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
function vnoise(x: number, y: number) {
  const ix = Math.floor(x),
    iy = Math.floor(y);
  let u = x - ix,
    v = y - iy;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const a = hash(ix, iy),
    b = hash(ix + 1, iy),
    c = hash(ix, iy + 1),
    d = hash(ix + 1, iy + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x: number, y: number, o = 4) {
  let s = 0,
    a = 0.5,
    t = 0;
  for (let i = 0; i < o; i++) {
    s += a * vnoise(x, y);
    t += a;
    a *= 0.5;
    x = x * 2.03 + 11.3;
    y = y * 2.03 + 7.7;
  }
  return s / t;
}

/** Crest of the front-line berm, and where the pass cuts through it. */
export const ridgeLine = (x: number) => RIDGE_Z + (fbm(x * 0.045, 4.2, 2) - 0.5) * 6;
export const RIDGE_GAP = -7;

export class Terrain {
  readonly group = new THREE.Group();
  readonly h = new Float32Array(N * N);
  readonly mat: THREE.ShaderMaterial;
  /** Locked point in world space and targeting intensity. Zero hides both rings. */
  readonly retaliation = new THREE.Vector4(0, 0, 0, 0);
  private tiles: { lods: THREE.Mesh[]; cx: number; cz: number }[] = [];

  constructor() {
    this.build();
    const half = new Uint16Array(N * N);
    for (let i = 0; i < half.length; i++) half[i] = THREE.DataUtils.toHalfFloat(this.h[i]);
    const t = new THREE.DataTexture(half, N, N, THREE.RedFormat, THREE.HalfFloatType);
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    G.uHeight.value = t;
    G.uHeightRect.value.set(RECT.x, RECT.z, RECT.s, RECT.s);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { ...G, uRetaliation: { value: this.retaliation } },
      vertexShader: VERT,
      fragmentShader: FRAG,
    });
    const geos = [64, 32, 16, 8].map((n) => tileGeometry(n));
    const T = 16,
      size = RECT.s / T;
    for (let j = 0; j < T; j++)
      for (let i = 0; i < T; i++) {
        const cx = RECT.x + (i + 0.5) * size,
          cz = RECT.z + (j + 0.5) * size;
        const lods = geos.map((g) => {
          const m = new THREE.Mesh(g, this.mat);
          m.position.set(cx, 0, cz);
          m.scale.set(size, 1, size);
          m.visible = false;
          this.group.add(m);
          return m;
        });
        this.tiles.push({ lods, cx, cz });
      }
    const far = new THREE.Mesh(farGeometry(), this.mat);
    far.frustumCulled = false;
    this.group.add(far);
  }

  private build() {
    const craters: [number, number, number, number][] = [];
    let s = 4242;
    const r = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
    for (let i = 0; i < 230; i++) {
      const x = (r() - 0.5) * 300,
        z = 40 - r() * 330,
        rad = 1.6 + r() * r() * 7.5;
      if (Math.abs(x) < 9 + rad && rad > 3.2) continue;
      if (Math.hypot(x - BREAKER.x, z - BREAKER.z) < 12 + rad) continue;
      craters.push([x, z, rad, 0.2 + rad * 0.085]);
    }
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const x = RECT.x + i * CELL,
          z = RECT.z + j * CELL;
        const broad = (fbm(x * 0.011 + 3, z * 0.011, 3) - 0.5) * 2.3,
          mid = (fbm(x * 0.06, z * 0.06 + 9, 3) - 0.5) * 0.85,
          fine = (fbm(x * 0.34, z * 0.34, 2) - 0.5) * 0.24,
          clods = (fbm(x * 0.72 + 31, z * 0.72, 2) - 0.5) * 0.2;
        // the water table is y = 0: high enough above it that only the deepest hollows hold a puddle
        let y = 0.5 + broad * 0.42 + mid * 0.62 + fine + clods;
        y += smooth(110, 300, Math.abs(x)) * (1.5 + fbm(x * 0.02, z * 0.02) * 9);
        y += smooth(48, 165, z) * (1 + fbm(x * 0.018 + 5, z * 0.024) * 8);
        // landing strip a little lower than the shelf inland
        y -= smooth(-6, 26, z) * 0.14;
        y += smooth(-20, -110, z) * 0.12;
        // front line: gentle slope towards the weapon, steep back wall and a trench behind it
        const rz = z - ridgeLine(x),
          gap = 1 - 0.78 * Math.exp(-(((x - RIDGE_GAP) / 3.4) ** 4));
        const berm = (rz < 0 ? Math.exp(-((rz / 5.6) ** 2)) : 1 - smooth(0.5, 2.8, rz)) * (2.5 + (fbm(x * 0.09, 1.7, 2) - 0.5) * 0.9) * gap;
        const cut = Math.exp(-(((rz - 4.2) / 2.0) ** 2)) * smooth(0, 1.6, rz);
        y = y * (1 - cut * 0.7) + berm - cut * 0.12;
        y += Math.exp(-(((x - BREAKER.x) / 6.5) ** 2 + ((z - BREAKER.z) / 6) ** 2)) * 1.55;
        for (const c of craters) {
          const dx = x - c[0],
            dz = z - c[1];
          if (Math.abs(dx) > c[2] * 1.8 || Math.abs(dz) > c[2] * 1.8) continue;
          const d = Math.hypot(dx, dz) / c[2];
          if (d < 1.8) y += d < 1 ? -c[3] * (1 - d * d) + c[3] * 0.32 * d * d : c[3] * 0.32 * (1 - smooth(1, 1.8, d));
        }
        // scoured basin beneath the weapon: vitrified, faintly terraced
        const wd = Math.hypot(x, z - WEAPON_Z),
          inb = 1 - smooth(SHIELD_GROUND - 9, SHIELD_GROUND + 3, wd);
        if (inb > 0) {
          const ring = Math.sin(wd * 0.52) * 0.1 + (fbm(x * 0.1, z * 0.1, 3) - 0.5) * 0.5 - (1 - smooth(4, 26, wd)) * 0.4 + 0.5;
          y = y * (1 - inb) + ring * inb;
        }
        y += Math.exp(-(((wd - SHIELD_GROUND - 2) / 4) ** 2)) * 0.34;
        this.h[j * N + i] = y;
      }
    // level pads so cover sits on, not in, the ground; clear the ramp and the haul route
    for (const p of PATH_COVER) this.pad(p.x, p.z, 4.5, 0.75);
    this.pad(LANDING.x, LANDING.z + 2, 20, 0.85, 0.3);
  }

  private pad(x: number, z: number, rad: number, k: number, level = this.at(x, z)) {
    const i0 = Math.max(0, Math.floor((x - rad - RECT.x) / CELL)),
      i1 = Math.min(N - 1, Math.ceil((x + rad - RECT.x) / CELL)),
      j0 = Math.max(0, Math.floor((z - rad - RECT.z) / CELL)),
      j1 = Math.min(N - 1, Math.ceil((z + rad - RECT.z) / CELL));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const d = Math.hypot(RECT.x + i * CELL - x, RECT.z + j * CELL - z) / rad;
        if (d < 1) {
          const w = k * (1 - smooth(0.45, 1, d));
          const q = j * N + i;
          this.h[q] = this.h[q] * (1 - w) + level * w;
        }
      }
  }

  /** Bilinear height, identical to what the vertex shader samples. */
  at(x: number, z: number) {
    const fx = Math.min(N - 1.001, Math.max(0, (x - RECT.x) / CELL)),
      fz = Math.min(N - 1.001, Math.max(0, (z - RECT.z) / CELL));
    const i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      q = j * N + i,
      h = this.h;
    return (h[q] * (1 - u) + h[q + 1] * u) * (1 - v) + (h[q + N] * (1 - u) + h[q + N + 1] * u) * v;
  }

  normal(x: number, z: number, out: THREE.Vector3, e = 0.8) {
    return out.set(this.at(x - e, z) - this.at(x + e, z), 2 * e, this.at(x, z - e) - this.at(x, z + e)).normalize();
  }

  /** Distance along a ray to the ground, or -1. */
  ray(o: THREE.Vector3, d: THREE.Vector3, max: number) {
    let t = 0;
    for (let i = 0; i < 160 && t < max; i++) {
      const y = o.y + d.y * t - this.at(o.x + d.x * t, o.z + d.z * t);
      if (y < 0.02) return t;
      t += Math.max(0.25, y * 0.75);
    }
    return -1;
  }

  update(cam: THREE.Vector3) {
    for (const t of this.tiles) {
      const d = Math.max(
        0,
        Math.hypot(Math.max(0, Math.abs(cam.x - t.cx) - 20), Math.max(0, Math.abs(cam.z - t.cz) - 20), Math.max(0, cam.y - 6)),
      );
      const l = d < 34 ? 0 : d < 85 ? 1 : d < 190 ? 2 : 3;
      for (let i = 0; i < 4; i++) t.lods[i].visible = i === l;
    }
  }
}

function tileGeometry(n: number) {
  const g = new THREE.BufferGeometry();
  const p: number[] = [],
    idx: number[] = [];
  const w = n + 3;
  for (let j = -1; j <= n + 1; j++)
    for (let i = -1; i <= n + 1; i++) {
      const skirt = i < 0 || j < 0 || i > n || j > n;
      p.push(Math.min(n, Math.max(0, i)) / n - 0.5, skirt ? -1.2 : 0, Math.min(n, Math.max(0, j)) / n - 0.5);
    }
  for (let j = 0; j < w - 1; j++)
    for (let i = 0; i < w - 1; i++) {
      const a = j * w + i;
      idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1);
    }
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setIndex(idx);
  g.boundingBox = new THREE.Box3(new THREE.Vector3(-0.5, -3, -0.5), new THREE.Vector3(0.5, 14, 0.5));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.1, 0), 0.9);
  return g;
}

/** Ring from the edge of the detailed square out to the haze. */
function farGeometry() {
  const p: number[] = [],
    idx: number[] = [];
  const c = { x: RECT.x + RECT.s / 2, z: RECT.z + RECT.s / 2 },
    S = 128,
    R = [0, 0.03, 0.1, 0.25, 0.5, 1];
  for (const f of R)
    for (let i = 0; i <= S; i++) {
      const a = (i / S) * Math.PI * 2;
      const k = 319 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
      const r = k + (2600 - k) * f;
      p.push(c.x + Math.cos(a) * r, 0, c.z + Math.sin(a) * r);
    }
  for (let j = 0; j < R.length - 1; j++)
    for (let i = 0; i < S; i++) {
      const a = j * (S + 1) + i,
        b = a + S + 1;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setIndex(idx);
  return g;
}

const VERT = /* glsl */ `
uniform sampler2D uHeight; uniform vec4 uHeightRect; varying vec3 vP;
void main() { vec4 w = modelMatrix * vec4(position.x, 0., position.z, 1.); vec2 u = clamp((w.xz - uHeightRect.xy) / uHeightRect.zw, 0., 1.) * (1023. / 1024.) + .5 / 1024.; w.y = textureLod(uHeight, u, 0.).r + position.y; vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

const FRAG = /* glsl */ `
${LIB}
${SHADOW}
${RIPPLES}
uniform vec4 uRetaliation;
uniform sampler2DArray uAlb, uNrm; uniform sampler2D uHeight, uGround, uRefl; uniform vec4 uHeightRect, uGroundRect; uniform mat4 uReflMat; varying vec3 vP;
float H(vec2 u) { return textureLod(uHeight, u, 0.).r; }
void lay(vec2 p, float l, inout vec4 A, inout vec4 B, float w) { if (w < .01) return; A += texture(uAlb, vec3(p, l)) * w; B += texture(uNrm, vec3(p, l)) * w; }
/** Trodden clods and slumped ridges, finer than the height map can hold. */
float clods(vec2 p) { return texture(uNoise, vec3(p * .16, .45)).r * .24 + abs(texture(uNoise, vec3(p * .43, .8)).a - .5) * .16; }
void main() {
  vec3 V = normalize(uCam - vP); float dist = length(uCam - vP); vec2 q = vP.xz;
  vec2 hu = (q - uHeightRect.xy) / uHeightRect.zw * (1023. / 1024.) + .5 / 1024.; float e = 1. / 1024.; vec3 N0 = vec3(0., 1., 0.);
  if (all(greaterThan(hu, vec2(.003))) && all(lessThan(hu, vec2(.997)))) N0 = normalize(vec3(H(hu - vec2(e, 0.)) - H(hu + vec2(e, 0.)), 2. * uHeightRect.z * e, H(hu - vec2(0., e)) - H(hu + vec2(0., e))));
  float big = texture(uNoise, vec3(q * .013, .2)).r, med = texture(uNoise, vec3(q * .071, .6)).a, sm = texture(uNoise, vec3(q * .31, .9)).r;
  // two rotated scales per layer break up the tiling
  mat2 R1 = mat2(.8, .6, -.6, .8), R2 = mat2(.28, -.96, .96, .28); float mx = smoothstep(.38, .62, med);
  float wr = smoothstep(.54, .74, big * .6 + med * .45), slope = smoothstep(.90, .72, N0.y);
  vec4 gm = vec4(0.); vec2 gu = (q - uGroundRect.xy) / uGroundRect.zw; if (all(greaterThan(gu, vec2(0.))) && all(lessThan(gu, vec2(1.)))) gm = texture2D(uGround, gu);
  float inb = smoothstep(3., -3., shellDist(vec3(q.x, 0., q.y))); float burn = sat(gm.g + inb * .55);
  vec4 A = vec4(0.), B = vec4(0.); float w0 = (1. - wr) * (1. - slope), w1 = wr * (1. - slope), w4 = slope;
  lay(q * .52, 0., A, B, w0 * (1. - mx)); lay(R1 * q * .37, 0., A, B, w0 * mx); lay(R1 * q * .46, 1., A, B, w1 * (1. - mx)); lay(R2 * q * .33, 1., A, B, w1 * mx); lay(q * .24, 4., A, B, w4);
  vec4 M = texture(uAlb, vec3(q * .031, 2.)); vec4 Mn = texture(uNrm, vec3(q * .031, 2.));
  float farK = smoothstep(18., 95., dist); vec2 nt = (B.xy * 2. - 1.) * mix(1.35, .5, farK) + (Mn.xy * 2. - 1.) * .5;
  vec3 alb = A.rgb * mix(.8, 1.25, M.r * 1.1) * vec3(3.0, 2.78, 2.62); alb *= mix(.78, 1.12, sm); float hgt = A.a, tex = B.z, ao = B.w;
  float track = gm.b; hgt = mix(hgt, .28, track * .8); vec2 gd = vec2(texture2D(uGround, gu + vec2(1. / 1024., 0.)).b - texture2D(uGround, gu - vec2(1. / 1024., 0.)).b, texture2D(uGround, gu + vec2(0., 1. / 1408.)).b - texture2D(uGround, gu - vec2(0., 1. / 1408.)).b) * step(dist, 60.);
  float lump = .16; vec2 ln = vec2(0.); float lk = smoothstep(70., 30., dist);
  if (lk > .01) { const float E = .09; lump = clods(q); ln = vec2(clods(q - vec2(E, 0.)) - clods(q + vec2(E, 0.)), clods(q - vec2(0., E)) - clods(q + vec2(0., E))) / (2. * E) * lk; }
  // half-dry mud: crests have started to crust, hollows and fresh ruts are still slick, only the lowest spots hold water
  float wd = -(vP.y + (hgt - .52) * .15 + (lump - .16) * .7 + (sm - .5) * .06) + track * .05; float water = smoothstep(-.004, .016, wd) * (1. - inb * .85);
  float damp = sat(.42 + (big - .5) * 1.1 + (med - .5) * 1.9 + (sm - .5) * .8 - (vP.y - .5) * .6 + (.5 - hgt) * 1.1 - (lump - .16) * 3. + track * .45) * uWet; float slick = smoothstep(.82, 1., damp) * (1. - burn * .6);
  float rough = mix(mix(.95, .66, smoothstep(.15, .75, damp)), .34, slick) + (tex - .6) * .22;
  alb *= mix(vec3(1.75, 1.70, 1.60), vec3(.40, .40, .43), smoothstep(.10, .72, damp)); ao *= mix(1., smoothstep(-.02, .2, lump), .55 * lk);
  if (burn > .01) { vec4 c = texture(uAlb, vec3(q * .8, 3.)); alb = mix(alb, c.rgb * vec3(.10, .094, .094), burn * .85); rough = mix(rough, .8, burn * .7); }
  vec3 N = normalize(N0 + vec3(nt.x, 0., -nt.y) * mix(1., .7, slick) + vec3(ln.x, 0., ln.y) * .85 + vec3(gd.x, 0., gd.y) * -.8);
  vec2 rip = dist < 34. && water > .01 ? ripples(q, uTime) * smoothstep(34., 12., dist) : vec2(0.); float gust = texture(uNoise, vec3(q * .22 + uTime * .06, uTime * .07)).r - .5;
  vec3 Nw = normalize(vec3(rip.x * .16 + gust * .035, 1., rip.y * .16 + (med - .5) * .03)); float deep = sat(wd * 5.);
  // puddles are cloudy with silt, not clear water
  vec3 wcol = mix(alb * .8, vec3(.030, .027, .023), .3 + deep * .5);
  alb = mix(alb, wcol, water); N = normalize(mix(N, Nw, water)); rough = mix(rough, .09 + .08 * smoothstep(20., 90., dist), water); ao = mix(ao, 1., water);
  float heat = gm.r; vec3 emi = vec3(0.);
  if (heat > .004) { float cr = heat * (1.35 - hgt * .9) + (med - .5) * .12 * heat; emi = vec3(1., .17, .018) * pow(sat(cr), 1.6) * 5. + vec3(1., .52, .16) * pow(sat(cr - .34), 2.) * 26.; rough = mix(rough, .4, heat); alb *= 1. - heat * .6; }
  Surf s = Surf(alb, clamp(rough, .05, 1.), 0., N, ao, emi, 0., N, mix(mix(.35, 1., slick), 1., water));
  float sh = shadowAt(vP, N0, gl_FragCoord.xy);
  // the mirror image belongs to puddles; slick mud only takes a faint smear of it
  vec3 F0 = vec3(mix(.032, .022, water)); float nv = sat(dot(N, V)) + 1e-4; vec2 ab = envAB(nv, s.rough); vec3 Rf = reflect(-V, N); Rf.y = abs(Rf.y); vec3 env = skyBase(Rf, s.rough) * mix(mix(.2, .65, slick), 1., water); float mir = smoothstep(.5, .1, abs(vP.y)) * max(water, slick * .25) * (1. - uOrbit);
  if (mir > .01) { vec4 r = uReflMat * vec4(q.x, 0., q.y, 1.); vec2 uv = r.xy / r.w; uv += vec2(N.x, N.z) * mix(.10, .035, water) * vec2(1., .8); if (r.w > 0.) { vec3 t = textureLod(uRefl, clamp(uv, .002, .998), clamp(s.rough * 8.5, 0., 5.5)).rgb; env = mix(env, min(t, vec3(30.)), mir * smoothstep(0., .03, uv.y)); } }
  float so = mix(ao, 1., .35); vec3 c = s.alb * skyIrr(N) * ao + env * (F0 * ab.x + ab.y) * so + lobe(s, F0, V, uSunDir, nv, uSunCol * sh, .10) + localLight(s, F0, vP, V, nv) * mix(.6, 1., ao);
  // Okimora paints the ground itself. The projection follows slopes and is occluded by cover.
  if (uRetaliation.w > 0.) {
    vec3 delta = vP - uRetaliation.xyz;
    float d = length(delta), aa = max(.02, fwidth(d) * .6);
    float zone = d - ${RETALIATION.lethal.toFixed(1)}, edge = abs(d - ${RETALIATION.reach.toFixed(1)});
    float inner = 1. - smoothstep(.04, .04 + aa, abs(zone));
    float dash = smoothstep(-.49, -.27, cos(48. * atan(delta.z, delta.x)));
    float outer = (1. - smoothstep(.05, .05 + aa, edge)) * dash;
    float scan = exp(-abs(zone) * 3.) + .14 * (1. - smoothstep(-1., .02, zone));
    float pulse = uRetaliation.w * (.86 + .14 * sin(uTime * 10.));
    emi += (vec3(1., .067, .008) * (inner * 4. + scan) + vec3(1., .30, .034) * outer * 2.) * pulse;
  }
  gl_FragColor = vec4(c * mix(.72, 1., sh) + emi, 1.);
}`;
