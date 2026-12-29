import * as THREE from 'three';
import { FOG, G, type Uniforms } from './globals';
import { LIB } from './glsl';

/** Blur of something at the far end of the field in full fog, as a share of the picture's height. */
const SOFT = 0.0042;

const FS_VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 1., 1.); }`;

const SKY = /* glsl */ `
${LIB}
varying vec2 vUv; uniform mat4 uInvVP; uniform vec3 uPlanetUp;
float fb(vec2 p) { return texture(uNoise, vec3(p, .37)).r * .6 + texture(uNoise, vec3(p * 2.7 + .4, .11)).a * .28 + texture(uNoise, vec3(p * 7.1, .73)).r * .12; }
void main() {
  vec4 f = uInvVP * vec4(vUv * 2. - 1., 1., 1.); vec3 d = normalize(f.xyz / f.w - uCam);
  vec3 c = skyBase(d, 0.);
  if (uOrbit < .999) {
    // low overcast: two sheared decks, lit from the horizon glow and from the gunfire beneath
    float y = max(d.y, .02); vec2 p = d.xz / (y + .16); float t = uTime * .004;
    float w = fb(p * .045 + t); float n = fb(p * .11 + vec2(w * .22, -t * 1.6)); float m = fb(p * .37 + vec2(-t * 2.2, w * .3));
    float cover = smoothstep(.30, .74, n * .72 + m * .30); float az = sat(dot(normalize(d.xz + 1e-5), normalize(uSunDir.xz)) * .5 + .5);
    vec3 dark = c * .56, lit = c * 1.28 + uSkyGlow * .10 * pow(az, 3.) * exp(-y * 5.);
    vec3 k = mix(lit, dark, cover); k *= .86 + .32 * smoothstep(.35, .7, m);
    c = mix(c, k, smoothstep(-.01, .16, d.y) * .85);
    for (int i = 0; i < NB; i++) { if (uBeamB[i].w <= 0.) continue; vec3 l = normalize(uBeamA[i].xyz + vec3(0., 60., 0.) - uCam); c += uBeamC[i].rgb * uBeamB[i].w * .00055 * pow(sat(dot(l, d)), 18.) * (.4 + cover); }
    c += uFlash * cover * .35 * pow(sat(dot(d, uFlashDir)), 3.);
  }
  if (uOrbit > .001) {
    // planet limb seen from the drop: stars, thin atmosphere, storm tops with a dawn terminator
    float alt = mix(.02, .055, uOrbit); float mu = dot(d, uPlanetUp); float limb = -sqrt(1. - 1. / sq(1. + alt)); float h = mu - limb;
    vec3 s = vec3(0.); vec2 g = vec2(atan(d.z, d.x) * 90., d.y * 110.); vec2 id = floor(g); float sr = hash12(id); vec2 so = fract(g) - .5 - (hash22(id) - .5) * .7;
    if (h > 0.) s = vec3(.9, .95, 1.1) * smoothstep(.10, .0, length(so)) * step(.965, sr) * (.2 + 1.8 * fract(sr * 91.)) * smoothstep(0., .08, h);
    float az = pow(sat(dot(normalize(d - uPlanetUp * mu), normalize(uSunDir - uPlanetUp * dot(uSunDir, uPlanetUp))) * .5 + .5), 3.);
    vec3 air = vec3(.24, .40, .85) * exp(-max(h, 0.) * 46.) * (.10 + 1.5 * az) + vec3(1.2, .62, .30) * exp(-max(h, 0.) * 120.) * az * 1.5;
    s += air;
    if (h <= 0.) {
      float b = dot(-uPlanetUp * (1. + alt), d); float q = b - sqrt(max(b * b - (sq(1. + alt) - 1.), 0.)); vec3 hit = uPlanetUp * (1. + alt) + d * q; vec3 n = normalize(hit);
      float cl = texture(uNoise, n * 2.1 + .1).r * .55 + texture(uNoise, n * 6.3).a * .3 + texture(uNoise, n * 17.).r * .15; cl = smoothstep(.38, .72, cl);
      float day = smoothstep(-.12, .30, dot(n, normalize(uSunDir + vec3(0., .12, 0.)))); vec3 land = vec3(.016, .018, .022), top = vec3(.42, .44, .50);
      s = mix(land, top, cl) * (.035 + day * .40) + vec3(.9, .42, .2) * cl * smoothstep(.0, .25, day) * smoothstep(.55, .15, day) * .22; s = mix(s, air * .8, exp(h * 26.));
    }
    c = mix(c, s, smoothstep(0., .35, uOrbit));
  }
  gl_FragColor = vec4(c, 1.);
}`;

const RECON = /* glsl */ `
uniform sampler2D tDepth; uniform mat4 uInvVP; uniform vec2 uTexel;
vec3 worldAt(vec2 uv, float z) { vec4 p = uInvVP * vec4(uv * 2. - 1., z * 2. - 1., 1.); return p.xyz / p.w; }
/** Closed-form scattering of bolt streams and explosion lights into rain-filled air along a view ray. Streams leave only a broad, faint haze: the bolts carry their own glow. The first t0 metres lie inside a bay, where only its own lamps show. */
vec3 airlight(vec3 eye, vec3 d, float far, float t0) {
  vec3 c = vec3(0.), o = eye + d * t0; float T = far - t0;
  if (T > 0.) for (int i = 0; i < NB; i++) {
    if (uBeamB[i].w <= 0.) continue;
    vec3 ab = uBeamB[i].xyz - uBeamA[i].xyz; float L = length(ab); vec3 u = ab / L, w = o - uBeamA[i].xyz;
    float b = dot(d, u), D = dot(d, w), E = dot(u, w), A = max(1. - b * b, 1e-4), B = D - b * E, C = dot(w, w) - E * E + 30.;
    float q = sqrt(max(A * C - B * B, 1e-4)); float I = (atan((A * T + B) / q) - atan(B / q)) / q;
    float ts = clamp(-B / A, 0., T), s = E + b * ts; vec3 hp = o + d * ts; float m = smoothstep(-6., 2., s) * smoothstep(L + 7., L - 1., s);
    float n = texture(uNoise, hp * vec3(.035, .012, .035) + vec3(0., uTime * .35, 0.)).r; c += uBeamC[i].rgb * uBeamB[i].w * uBeamC[i].w * I * m * (.45 + n * 1.1) * exp(-ts * uFogDensity);
  }
  for (int i = 0; i < NP; i++) {
    if (uPtC[i].w <= 0.) continue;
    o = eye; T = far; if (uPtIn[i] < .5) { o += d * t0; T -= t0; } if (T <= 0.) continue;
    vec3 w = o - uPtP[i].xyz; float B = dot(d, w), C = dot(w, w) + uPtP[i].w * uPtP[i].w, q = sqrt(max(C - B * B, 1e-3)); c += uPtC[i].rgb * uPtC[i].w * (atan((T + B) / q) - atan(B / q)) / q * .5 * exp(-max(-B, 0.) * uFogDensity);
  }
  return c * (1. - uOrbit * .8);
}
`;

const MIST = /* glsl */ `
${LIB}
${RECON}
varying vec2 vUv; uniform float uFrame;
void main() {
  float z = texture2D(tDepth, vUv).r; vec3 P = worldAt(vUv, z), o = uCam; vec3 dv = P - o; float T = min(length(dv), 230.); vec3 d = normalize(dv);
  float tr = 1.; vec3 acc = vec3(0.); float j = ign(gl_FragCoord.xy + mod(uFrame, 8.) * 5.588);
  vec3 haze = fogCol(d);
  const int N = 13; float prev = .4;
  if (uMist > .001 && (o.y < 26. || d.y < 0.)) for (int i = 0; i < N; i++) {
    float f = (float(i) + j) / float(N); float t = .4 + (T - .4) * f * f; float dt = max(t - prev, 0.); prev = t; vec3 p = o + d * t; if (p.y > 34. || (uRoof.x > .5 && bayDist(p) < 0.)) continue;
    float inside = smoothstep(2., -4., shellDist(p));
    float n = texture(uNoise, p * vec3(.021, .06, .021) + vec3(uTime * .011, -uTime * .006, uTime * .02)).r; float n2 = texture(uNoise, p * vec3(.09, .16, .09) - vec3(0., uTime * .03, uTime * .05)).a;
    // wisps creeping over the mud, thin at the player's feet; behind them broad banks, tall enough to pass in front of the weapon
    float s = exp(-max(p.y - .2, 0.) / mix(2.2, .8, inside)) * smoothstep(.38, .80, n * .72 + n2 * .36) * .044 * smoothstep(3., 32., t) * uMist;
    float bank = texture(uNoise, p * vec3(.0062, .016, .0062) + vec3(uTime * .0045, 0., uTime * .007)).r; s += exp(-max(p.y, 0.) / 12.) * smoothstep(.40, .70, bank) * .012 * smoothstep(20., 80., t) * (1. - inside) * uMist; s += .0026 * exp(-max(p.y, 0.) / 5.) * uRain * smoothstep(.25, .8, n) * smoothstep(4., 30., t);
    if (s < 1e-5) continue; float a = 1. - exp(-s * dt); vec3 L = haze;
    for (int k = 0; k < NB; k++) { if (uBeamB[k].w <= 0.) continue; vec3 ab = uBeamB[k].xyz - uBeamA[k].xyz, w = uBeamA[k].xyz - p; vec3 q = w + ab * sat(-dot(w, ab) / dot(ab, ab)); L += uBeamC[k].rgb * uBeamB[k].w * .030 / (length(q) + 2.5); }
    for (int k = 0; k < NP; k++) { if (uPtC[k].w <= 0.) continue; vec3 q = uPtP[k].xyz - p; L += uPtC[k].rgb * uPtC[k].w * .06 / (dot(q, q) + uPtP[k].w * uPtP[k].w + 1.); }
    acc += tr * a * L; tr *= 1. - a;
  }
  gl_FragColor = vec4(acc, tr);
}`;

const AO = /* glsl */ `
varying vec2 vUv; uniform sampler2D tDepth; uniform mat4 uInvP; uniform vec2 uTexel; uniform float uProjY, uFrame;
vec3 vp(vec2 uv) { float z = texture2D(tDepth, uv).r; vec4 p = uInvP * vec4(uv * 2. - 1., z * 2. - 1., 1.); return p.xyz / p.w; }
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
void main() {
  vec3 P = vp(vUv); if (-P.z > 90.) { gl_FragColor = vec4(1.); return; }
  vec3 a = vp(vUv + vec2(uTexel.x, 0.)) - P, b = P - vp(vUv - vec2(uTexel.x, 0.)), c = vp(vUv + vec2(0., uTexel.y)) - P, e = P - vp(vUv - vec2(0., uTexel.y));
  vec3 dx = abs(a.z) < abs(b.z) ? a : b, dy = abs(c.z) < abs(e.z) ? c : e; vec3 N = normalize(cross(dx, dy));
  float R = .75, pr = clamp(R * uProjY / -P.z * .5, .004, .14), o = 0., r0 = ign(gl_FragCoord.xy) * 6.2831; float asp = uTexel.x / uTexel.y;
  for (int i = 0; i < 10; i++) { float f = (float(i) + .5) / 10.; float an = r0 + float(i) * 2.399963; vec2 u = vUv + vec2(cos(an) * asp, sin(an)) * pr * f; vec3 v = vp(u) - P; float d2 = dot(v, v); o += max(dot(v, N) - .018 * -P.z * .06 - .012, 0.) / (d2 + .03) * step(d2, R * R * 2.2) * f; }
  gl_FragColor = vec4(vec3(pow(clamp(1. - o * .30, 0., 1.), 1.3)), 1.);
}`;

const COMPOSITE = /* glsl */ `
${LIB}
${RECON}
varying vec2 vUv; uniform sampler2D tColor, tMist, tAO; uniform vec2 uHalf; uniform float uAO;
void main() {
  vec3 c = texture2D(tColor, vUv).rgb; float z = texture2D(tDepth, vUv).r; vec3 P = worldAt(vUv, z), dv = P - uCam; float T = length(dv); vec3 d = dv / T; bool sky = z >= .99999;
  vec4 mist = vec4(0.); float ao = 0., ws = 0.; float zl = 1. / (1.0001 - z);
  for (int i = 0; i < 4; i++) { vec2 u = vUv + (vec2(float(i & 1), float(i >> 1)) * 2. - 1.) * uHalf * .75; float w = 1. / (.02 + abs(1. / (1.0001 - texture2D(tDepth, u).r) - zl) / zl); mist += texture2D(tMist, u) * w; ao += texture2D(tAO, u).r * w; ws += w; }
  mist /= ws; ao /= ws;
  if (!sky) { float l = dot(c, vec3(.3, .6, .1)); c *= mix(1., ao, uAO * (1. - smoothstep(.5, 2.5, l))); }
  float t0 = bayExit(uCam, d); // under the roof of a bay the air is clear, so weather starts where the ray leaves it
  if (uOrbit < .97 && (sky || T > t0)) {
    float t = sky ? 9000. : T - t0, y = uCam.y + d.y * t0, band = texture(uNoise, vec3(P.xz * .0035 + uTime * .002, uTime * .004)).r;
    float tr = exp(-fogDepth(y, y + d.y * t, t, .5 + band)); vec3 haze = fogCol(d) * (.88 + .24 * band);
    if (sky) tr = mix(tr, 1., smoothstep(.1, .8, d.y) * .5);
    c = mix(haze, c, mix(tr, 1., uOrbit)); c = c * mist.a + mist.rgb;
  }
  c += airlight(uCam, d, min(T, 1200.), t0) * .0042;
  gl_FragColor = vec4(min(c, vec3(400.)), 1.);
}`;

/** Droplets in the air scatter light a little on its way, so what stands far off in the fog loses its edge. A neighbour only spills over as far as its own distance blurs it, which keeps soldiers and cover close by out of the haze behind them. */
const SOFTEN = /* glsl */ `
varying vec2 vUv; uniform sampler2D tColor, tDepth; uniform vec2 uTexel, uNF; uniform float uSoft;
float blur(vec2 uv) { float z = texture2D(tDepth, uv).r; return uSoft * smoothstep(35., 300., uNF.x * uNF.y / (uNF.y - z * (uNF.y - uNF.x))); }
void main() {
  vec3 c = texture2D(tColor, vUv).rgb; float r = blur(vUv), w = 1.;
  if (r > .35) for (int i = 0; i < 14; i++) { float a = float(i) * 2.39996, q = sqrt((float(i) + .6) / 14.) * r; vec2 u = vUv + vec2(cos(a), sin(a)) * q * uTexel; float k = clamp(blur(u) - q + .9, 0., 1.); c += texture2D(tColor, u).rgb * k; w += k; }
  gl_FragColor = vec4(c / w, 1.);
}`;

/** Stacked sparks can overflow the half-float buffer; unchecked, a single infinite texel turns to NaN in the bloom chain and blacks out half the frame. */
const FINITE = /* glsl */ `float fin(float v) { uint b = floatBitsToUint(v) & 0x7fffffffu; return b > 0x7f800000u ? 0. : b == 0x7f800000u ? 6e4 : v; } vec3 finite(vec3 c) { return vec3(fin(c.r), fin(c.g), fin(c.b)); }`;
const DOWN = /* glsl */ `varying vec2 vUv; uniform sampler2D tColor; uniform vec2 uTexel; uniform float uFirst; ${FINITE}
vec3 s(float x, float y) { vec3 c = texture2D(tColor, vUv + vec2(x, y) * uTexel).rgb; if (uFirst < .5) return c; c = finite(c); return c / (1. + dot(c, vec3(.2, .7, .1)) * .12); }
void main() { vec3 a = s(-2., 2.), b = s(0., 2.), c = s(2., 2.), d = s(-2., 0.), e = s(0., 0.), f = s(2., 0.), g = s(-2., -2.), h = s(0., -2.), i = s(2., -2.), j = s(-1., 1.), k = s(1., 1.), l = s(-1., -1.), m = s(1., -1.);
  gl_FragColor = vec4(e * .125 + (a + c + g + i) * .03125 + (b + d + f + h) * .0625 + (j + k + l + m) * .125, 1.); }`;
const UP = /* glsl */ `varying vec2 vUv; uniform sampler2D tColor; uniform vec2 uTexel; uniform float uGain;
void main() { vec4 o = uTexel.xyxy * vec4(1., 1., -1., 0.); vec3 c = texture2D(tColor, vUv).rgb * 4.; c += (texture2D(tColor, vUv - o.xw).rgb + texture2D(tColor, vUv + o.xw).rgb + texture2D(tColor, vUv - o.wy).rgb + texture2D(tColor, vUv + o.wy).rgb) * 2.;
  c += texture2D(tColor, vUv - o.xy).rgb + texture2D(tColor, vUv - o.zy).rgb + texture2D(tColor, vUv + o.zy).rgb + texture2D(tColor, vUv + o.xy).rgb; gl_FragColor = vec4(c / 16. * uGain, 1.); }`;

const FINAL = /* glsl */ `
varying vec2 vUv; uniform sampler2D tColor, tBloom; uniform vec2 uRes; uniform float uTime, uExposure, uAdapt, uHurt, uFadeOut, uWhite, uStrike, uLens, uGlitch, uCold, uGamma; ${FINITE}
float h(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 tone(vec3 v) { v = mat3(.59719, .076, .0284, .35458, .90834, .13383, .04823, .01566, .83777) * v; vec3 a = v * (v + .0245786) - .000090537, b = v * (.983729 * v + .4329510) + .238081; return clamp(mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602) * (a / b), 0., 1.); }
/** Raindrops caught on the camera housing. */
vec2 lens(vec2 uv, float t) { vec2 o = vec2(0.); for (int k = 0; k < 2; k++) { float sc = 7. + float(k) * 6.; vec2 p = uv * vec2(uRes.x / uRes.y, 1.) * sc; vec2 id = floor(p); float n = h(id + float(k) * 31.); float ph = fract(t * (.05 + n * .06) + n * 7.); vec2 c = .5 + (vec2(h(id + 3.), h(id + 9.)) - .5) * .5; c.y -= ph * ph * .22; vec2 q = fract(p) - c; float r = (.05 + .10 * n) * step(.72, n) * smoothstep(0., .04, ph) * smoothstep(1., .55, ph); float d = length(q * vec2(1., .82)); if (r > 0.) o += -q * smoothstep(r, r * .3, d) * .55; } return o; }
void main() {
  vec2 uv = vUv; vec2 cc = uv - .5; if (uLens > .01) uv += lens(uv, uTime) * uLens * smoothstep(.10, .42, length(cc)) * .30;
  if (uGlitch > .001) { float l = floor(uv.y * 46.); float n = h(vec2(l, floor(uTime * 24.))); uv.x += (n - .5) * step(.72, n) * uGlitch * .06; }
  float ca = dot(cc, cc) * (.0035 + uGlitch * .012 + uHurt * .006); vec2 dir = cc * ca * 2.; vec2 px = 1. / uRes;
  vec3 m = texture2D(tColor, uv).rgb; vec3 c = vec3(texture2D(tColor, uv + dir).r, m.g, texture2D(tColor, uv - dir).b);
  // edge-aware softening of residual specular aliasing
  vec3 n = texture2D(tColor, uv + vec2(0., px.y)).rgb, s = texture2D(tColor, uv - vec2(0., px.y)).rgb, e = texture2D(tColor, uv + vec2(px.x, 0.)).rgb, w = texture2D(tColor, uv - vec2(px.x, 0.)).rgb;
  vec3 lo = min(min(n, s), min(e, w)), hi = max(max(n, s), max(e, w)); c = clamp(c, lo * .92, hi * 1.10 + .002); vec3 avg = (n + s + e + w) * .25; float ct = dot(hi - lo, vec3(.33)) / (dot(hi, vec3(.33)) + .02); c = mix(c, avg, .22 * smoothstep(.35, .9, ct)); c += (c - avg) * .20 * (1. - smoothstep(.2, .7, ct));
  c = finite(c) + texture2D(tBloom, uv).rgb * .055; c *= uExposure * uAdapt;
  c *= 1. - smoothstep(.22, .92, dot(cc, cc) * 2.3) * .55;
  // blend the film curve with a hue-preserving one so laser light stays orange instead of bleaching
  float mx = max(c.r, max(c.g, c.b)) + 1e-5; vec3 hp = c / mx * tone(vec3(mx)).g; hp = mix(hp, vec3(tone(vec3(mx)).g), smoothstep(5., 60., mx) * .75); c = mix(tone(c), hp, .68);
  c = mix(c, c * c * (3. - 2. * c), .38); float l = dot(c, vec3(.2126, .7152, .0722)); c = mix(vec3(l), c, 1.08); c = mix(c * mix(vec3(.990, .952, 1.062), vec3(1.), smoothstep(.06, .62, l)), c, smoothstep(.02, .10, c.r - c.b));
  c = mix(c, vec3(l) * vec3(.80, .95, 1.18), uCold * .45); c = mix(c, vec3(l * 1.15, l * .30, l * .24), uHurt * .55 * smoothstep(.08, .5, dot(cc, cc) * 2.) + uHurt * .15);
  c = pow(max(c, 0.), vec3(1. / (2.2 * uGamma))); float g = h(gl_FragCoord.xy + fract(uTime) * 311.) + h(gl_FragCoord.xy * 1.3 + fract(uTime * 1.7) * 97.) - 1.; c += g * .021 * (1. - l * .6);
  // A retinal flash, independent of the lens, eye adaptation, facing and occlusion.
  c = mix(c, vec3(1., .985, .96), uWhite);
  c = mix(c, vec3(1., .978 - dot(cc, cc) * .082, .21 + .32 * exp(-dot(cc, cc) * 6.)), uStrike);
  c *= 1. - uFadeOut; gl_FragColor = vec4(c, 1.);
}`;

class Pass {
  readonly mat: THREE.ShaderMaterial;
  constructor(
    frag: string,
    readonly u: Uniforms,
    defines: Record<string, string> = {},
  ) {
    this.mat = new THREE.ShaderMaterial({
      vertexShader: FS_VERT,
      fragmentShader: frag,
      uniforms: u,
      depthTest: false,
      depthWrite: false,
      defines,
    });
  }
}

export interface FrameHooks {
  reflection(cam: THREE.PerspectiveCamera): void;
}

export class Pipeline {
  readonly renderer: THREE.WebGLRenderer;
  readonly shadowCam = new THREE.OrthographicCamera(-34, 34, 34, -34, 1, 220);
  readonly fxScene = new THREE.Scene();
  /** Effects out at the weapon: drawn before the distance softens the picture, so they sit in the same air as the stone. */
  readonly farScene = new THREE.Scene();
  readonly post = {
    uExposure: { value: 0.8 },
    uAdapt: { value: 1 },
    uHurt: { value: 0 },
    uFadeOut: { value: 0 },
    uWhite: { value: 0 },
    uStrike: { value: 0 },
    uLens: { value: 1 },
    uGlitch: { value: 0 },
    uCold: { value: 0 },
    uGamma: { value: 1 },
  };
  readonly depth = { value: null as THREE.Texture | null };
  readonly fxRes = { value: new THREE.Vector2() };
  scale = 1;
  samples = 4;
  reflections = true;
  width = 1;
  height = 1;
  private scene!: THREE.WebGLRenderTarget;
  private hdr!: THREE.WebGLRenderTarget;
  private fogged!: THREE.WebGLRenderTarget;
  private half!: THREE.WebGLRenderTarget;
  private ao!: THREE.WebGLRenderTarget;
  private mips: THREE.WebGLRenderTarget[] = [];
  private shadow: THREE.WebGLRenderTarget;
  private refl: THREE.WebGLRenderTarget;
  private tri = new THREE.Mesh(
    new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)),
  );
  private fsScene = new THREE.Scene();
  private fsCam = new THREE.Camera();
  private skyMesh: THREE.Mesh;
  private sky: Pass;
  private pMist: Pass;
  private pAO: Pass;
  private pComp: Pass;
  private pSoft: Pass;
  private pDown: Pass;
  private pUp: Pass;
  private pFinal: Pass;
  private invVP = { value: new THREE.Matrix4() };
  private invP = { value: new THREE.Matrix4() };
  private skyVP = { value: new THREE.Matrix4() };
  private reflCam = new THREE.PerspectiveCamera();
  private frame = 0;

  constructor(readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
    });
    const r = this.renderer;
    r.autoClear = false;
    r.toneMapping = THREE.NoToneMapping;
    r.shadowMap.enabled = false;
    r.setPixelRatio(1);
    r.info.autoReset = false;
    r.getContext().getExtension('EXT_color_buffer_float');
    r.getContext().getExtension('OES_texture_float_linear');
    const sd = new THREE.DepthTexture(2048, 2048, THREE.UnsignedIntType);
    sd.compareFunction = THREE.LessEqualCompare;
    sd.minFilter = sd.magFilter = THREE.LinearFilter;
    this.shadow = new THREE.WebGLRenderTarget(2048, 2048, { depthTexture: sd, format: THREE.RedFormat, type: THREE.UnsignedByteType });
    G.uShadowTex.value = sd;
    r.setRenderTarget(this.shadow);
    r.clear(true, true, false);
    r.setRenderTarget(null); // allocated even when shadows start switched off
    this.refl = new THREE.WebGLRenderTarget(1024, 512, {
      type: THREE.HalfFloatType,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
    });
    G.uRefl.value = this.refl.texture;
    this.tri.frustumCulled = false;
    this.fsScene.add(this.tri);
    this.sky = new Pass(SKY, { ...G, uInvVP: this.skyVP, uPlanetUp: { value: new THREE.Vector3(0, 1, 0) } });
    this.sky.mat.depthTest = true;
    this.sky.mat.depthFunc = THREE.LessEqualDepth;
    this.skyMesh = new THREE.Mesh(this.tri.geometry, this.sky.mat);
    this.skyMesh.frustumCulled = false;
    this.skyMesh.renderOrder = 1000;
    this.skyMesh.layers.enable(1);
    const t = () => ({ value: null as THREE.Texture | null });
    const tx = () => ({ value: new THREE.Vector2() });
    this.pMist = new Pass(MIST, { ...G, tDepth: this.depth, uInvVP: this.invVP, uTexel: tx(), uFrame: { value: 0 } });
    this.pAO = new Pass(AO, { tDepth: this.depth, uInvP: this.invP, uTexel: tx(), uProjY: { value: 1 }, uFrame: { value: 0 } });
    this.pComp = new Pass(COMPOSITE, {
      ...G,
      tColor: t(),
      tDepth: this.depth,
      tMist: t(),
      tAO: t(),
      uInvVP: this.invVP,
      uTexel: tx(),
      uHalf: tx(),
      uAO: { value: 0.85 },
    });
    this.pSoft = new Pass(SOFTEN, { tColor: t(), tDepth: this.depth, uTexel: tx(), uNF: tx(), uSoft: { value: 0 } });
    this.pDown = new Pass(DOWN, { tColor: t(), uTexel: tx(), uFirst: { value: 0 } });
    this.pUp = new Pass(UP, { tColor: t(), uTexel: tx(), uGain: { value: 1 } });
    this.pUp.mat.blending = THREE.CustomBlending;
    this.pUp.mat.blendSrc = THREE.OneFactor;
    this.pUp.mat.blendDst = THREE.OneFactor;
    this.pUp.mat.transparent = true;
    this.pFinal = new Pass(FINAL, { tColor: t(), tBloom: t(), uRes: tx(), uTime: G.uTime, ...this.post });
  }

  attachSky(scene: THREE.Scene) {
    scene.add(this.skyMesh);
  }

  resize(cssW: number, cssH: number, pixelRatio: number) {
    const w = Math.max(320, Math.round(cssW * pixelRatio * this.scale)),
      h = Math.max(180, Math.round(cssH * pixelRatio * this.scale));
    if (w === this.width && h === this.height && this.scene) return;
    this.width = w;
    this.height = h;
    this.renderer.setSize(w, h, false);
    for (const t of [this.scene, this.fogged, this.hdr, this.half, this.ao, ...this.mips]) t?.dispose();
    const hf = { type: THREE.HalfFloatType, depthBuffer: false } as const;
    const d = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    d.minFilter = d.magFilter = THREE.NearestFilter;
    this.scene = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: this.samples, depthTexture: d });
    this.depth.value = d;
    this.fogged = new THREE.WebGLRenderTarget(w, h, hf);
    this.hdr = new THREE.WebGLRenderTarget(w, h, hf);
    const hw = Math.ceil(w / 2),
      hh = Math.ceil(h / 2);
    this.half = new THREE.WebGLRenderTarget(hw, hh, hf);
    this.ao = new THREE.WebGLRenderTarget(hw, hh, { depthBuffer: false, format: THREE.RedFormat });
    this.mips = [];
    let mw = w,
      mh = h;
    for (let i = 0; i < 6; i++) {
      mw = Math.max(2, mw >> 1);
      mh = Math.max(2, mh >> 1);
      this.mips.push(new THREE.WebGLRenderTarget(mw, mh, hf));
    }
    this.fxRes.value.set(w, h);
  }

  private fs(p: Pass, target: THREE.WebGLRenderTarget | null) {
    this.tri.material = p.mat;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.fsScene, this.fsCam);
  }

  private swapDepth(scene: THREE.Scene, on: boolean) {
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const d = m.userData.depthMat as THREE.Material | undefined;
      if (on) {
        m.userData.main = m.material;
        m.userData.vis = m.visible;
        if (d) m.material = d;
        else if (m.children.length === 0) m.visible = false;
      } else {
        m.material = m.userData.main;
        m.visible = m.userData.vis;
      }
    });
  }

  /** Draw everything once, hidden and empty objects included, so no GPU pipeline is built mid-mission. */
  warm(scene: THREE.Scene, cam: THREE.PerspectiveCamera) {
    const undo: (() => void)[] = [];
    for (const root of [scene, this.farScene, this.fxScene])
      root.traverse((o) => {
        const m = o as THREE.InstancedMesh,
          g = m.geometry as THREE.InstancedBufferGeometry | undefined,
          { visible, frustumCulled } = o;
        o.visible = true;
        o.frustumCulled = false;
        undo.push(() => {
          o.visible = visible;
          o.frustumCulled = frustumCulled;
        });
        if (m.isInstancedMesh && m.count === 0) {
          m.count = 1;
          undo.push(() => {
            m.count = 0;
          });
        }
        if (g?.isInstancedBufferGeometry && g.instanceCount === 0) {
          g.instanceCount = 1;
          undo.push(() => {
            g.instanceCount = 0;
          });
        }
      });
    this.render(scene, cam, new THREE.Vector3());
    for (const f of undo) f();
  }

  render(scene: THREE.Scene, cam: THREE.PerspectiveCamera, focus: THREE.Vector3) {
    const r = this.renderer;
    this.frame++;
    r.info.reset();
    cam.updateMatrixWorld();
    G.uCam.value.setFromMatrixPosition(cam.matrixWorld);
    scene.updateMatrixWorld();
    // shadows follow the player
    if (G.uShadowOn.value > 0.5) {
      const s = this.shadowCam,
        L = G.uSunDir.value;
      const snap = (68 / 2048) * 4;
      const fx = Math.round(focus.x / snap) * snap,
        fy = Math.round(focus.y / snap) * snap,
        fz = Math.round(focus.z / snap) * snap;
      s.position.set(fx + L.x * 90, fy + L.y * 90, fz + L.z * 90);
      s.up.set(0, 1, 0);
      s.lookAt(fx, fy, fz);
      s.updateMatrixWorld();
      s.updateProjectionMatrix();
      G.uShadowMat.value
        .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
        .multiply(s.projectionMatrix)
        .multiply(s.matrixWorldInverse);
      this.swapDepth(scene, true);
      r.setRenderTarget(this.shadow);
      r.clear(true, true, false);
      r.render(scene, s);
      this.swapDepth(scene, false);
    }
    // planar reflection for the puddles
    const camY = cam.position.y;
    if (this.reflections && G.uOrbit.value < 0.5 && camY < 60) {
      const v = this.reflCam;
      v.copy(cam, false);
      cam.matrixWorld.decompose(v.position, v.quaternion, v.scale);
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(v.quaternion),
        up = new THREE.Vector3(0, 1, 0).applyQuaternion(v.quaternion);
      v.position.y *= -1;
      v.up.set(up.x, -up.y, up.z).negate();
      v.up.set(-up.x, up.y, -up.z);
      v.lookAt(v.position.x + fwd.x, v.position.y - fwd.y, v.position.z + fwd.z);
      v.layers.set(1);
      v.updateMatrixWorld();
      v.projectionMatrix.copy(cam.projectionMatrix);
      v.projectionMatrixInverse.copy(cam.projectionMatrixInverse);
      G.uReflMat.value
        .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
        .multiply(v.projectionMatrix)
        .multiply(v.matrixWorldInverse);
      const keep = G.uCam.value.clone();
      G.uCam.value.setFromMatrixPosition(v.matrixWorld);
      this.skyVP.value.multiplyMatrices(v.matrixWorld, v.projectionMatrixInverse);
      const tex = G.uRefl.value;
      G.uRefl.value = null;
      r.setRenderTarget(this.refl);
      r.clear(true, true, false);
      r.render(scene, v);
      G.uRefl.value = tex;
      G.uCam.value.copy(keep);
    }
    this.skyVP.value.multiplyMatrices(cam.matrixWorld, cam.projectionMatrixInverse);
    this.invVP.value.copy(this.skyVP.value);
    this.invP.value.copy(cam.projectionMatrixInverse);
    r.setRenderTarget(this.scene);
    r.clear(true, true, false);
    r.render(scene, cam);
    // mist and occlusion at half resolution
    const hx = 1 / this.half.width,
      hy = 1 / this.half.height;
    (this.pMist.u.uTexel.value as THREE.Vector2).set(hx, hy);
    this.pMist.u.uFrame.value = this.frame;
    this.fs(this.pMist, this.half);
    (this.pAO.u.uTexel.value as THREE.Vector2).set(hx, hy);
    this.pAO.u.uProjY.value = cam.projectionMatrix.elements[5];
    this.fs(this.pAO, this.ao);
    const c = this.pComp.u;
    c.tColor.value = this.scene.texture;
    c.tMist.value = this.half.texture;
    c.tAO.value = this.ao.texture;
    (c.uHalf.value as THREE.Vector2).set(hx, hy);
    this.fs(this.pComp, this.fogged);
    // effects read depth, so they draw after the resolve
    r.setRenderTarget(this.fogged);
    r.render(this.farScene, cam);
    const s = this.pSoft.u;
    s.tColor.value = this.fogged.texture;
    (s.uTexel.value as THREE.Vector2).set(1 / this.width, 1 / this.height);
    (s.uNF.value as THREE.Vector2).set(cam.near, cam.far);
    s.uSoft.value = (SOFT * this.height * (1 - G.uOrbit.value) * G.uFogDensity.value) / FOG.haze;
    this.fs(this.pSoft, this.hdr);
    r.setRenderTarget(this.hdr);
    r.render(this.fxScene, cam);
    let src = this.hdr;
    for (let i = 0; i < this.mips.length; i++) {
      this.pDown.u.tColor.value = src.texture;
      (this.pDown.u.uTexel.value as THREE.Vector2).set(1 / src.width, 1 / src.height);
      this.pDown.u.uFirst.value = i === 0 ? 1 : 0;
      this.fs(this.pDown, this.mips[i]);
      src = this.mips[i];
    }
    for (let i = this.mips.length - 1; i > 0; i--) {
      const s = this.mips[i];
      this.pUp.u.tColor.value = s.texture;
      (this.pUp.u.uTexel.value as THREE.Vector2).set(1 / s.width, 1 / s.height);
      this.fs(this.pUp, this.mips[i - 1]);
    }
    this.pFinal.u.tColor.value = this.hdr.texture;
    this.pFinal.u.tBloom.value = this.mips[0].texture;
    (this.pFinal.u.uRes.value as THREE.Vector2).set(this.width, this.height);
    this.fs(this.pFinal, null);
  }
}
