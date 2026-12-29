import { BAY, SHELL, WEAPON_Z } from '../world/layout';
import { MAX_BEAMS, MAX_POINTS } from './globals';

const f = (v: number) => v.toFixed(4);

/** Lighting, sky and noise functions shared by every material. */
export const LIB = /* glsl */ `
#define NB ${MAX_BEAMS}
#define NP ${MAX_POINTS}
precision highp sampler3D;
precision highp sampler2DArray;
uniform float uTime, uWet, uRain, uOrbit, uFogDensity, uFogHeight, uFogBank, uMist;
uniform vec3 uCam, uSunDir, uSunCol, uSkyTop, uSkyMid, uSkyGlow, uSkyGround, uFlash, uFlashDir;
uniform vec4 uBeamA[NB], uBeamB[NB], uBeamC[NB], uPort[NB], uPtP[NP], uPtC[NP];
uniform float uPtIn[NP]; uniform mat4 uBay; uniform vec3 uRoof;
uniform sampler3D uNoise;

float sat(float x) { return clamp(x, 0., 1.); }
vec3 sat3(vec3 x) { return clamp(x, 0., 1.); }
float sq(float x) { return x * x; }
float hash12(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 hash22(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }

/** Shield: the weapon's olive outline scaled up. Its axis on the ground plane, then centre height, half width and half height. */
const vec2 AXIS = vec2(0., ${f(WEAPON_Z)}); const vec3 SHELL = vec3(${f(SHELL.y)}, ${f(SHELL.a)}, ${f(SHELL.c)}); const float TAPER = ${f(SHELL.taper)};
/** Distance to its wall, negative inside; matches Shield.depth. */
float shellDist(vec3 p) {
  float u = clamp((p.y - SHELL.x) / SHELL.z, -.98, .98), q = 1. - u * u, r = SHELL.y * pow(q, TAPER), k = 2. * TAPER * u * r / (q * SHELL.z);
  return max((length(p.xz - AXIS) - r) / sqrt(1. + k * k), abs(p.y - SHELL.x) - SHELL.z);
}

/** Troop bay around the camera, a box in craft space where no weather, fire or outside light belongs. Distance to its walls, negative inside. */
const vec3 BAY = vec3(${f(BAY.x)}, ${f(BAY.y)}, ${f(BAY.z)}), BAY_HALF = vec3(${f(BAY.hx)}, ${f(BAY.hy)}, ${f(BAY.hz)});
float bayDist(vec3 p) { vec3 q = abs((uBay * vec4(p, 1.)).xyz - BAY) - BAY_HALF; return max(q.x, max(q.y, q.z)); }
/** How far a view ray runs before it leaves the bay it starts in, 0 when it starts in the open. */
float bayExit(vec3 o, vec3 d) {
  if (uRoof.x < .5) return 0.; vec3 q = (uBay * vec4(o, 1.)).xyz - BAY, v = mat3(uBay) * d, a = abs(q) - BAY_HALF; if (max(a.x, max(a.y, a.z)) > 0.) return 0.;
  vec3 t = (BAY_HALF - sign(v) * q) / max(abs(v), 1e-4); return min(t.x, min(t.y, t.z));
}

/** Overcast dawn gradient. rough widens the bright horizon band so it doubles as a blurred environment. */
vec3 skyBase(vec3 d, float rough) {
  float w = .19 + rough * .56;
  float h = d.y;
  float up = sat(h);
  vec3 c = mix(uSkyMid, uSkyTop, smoothstep(0., .75 + rough * .4, up));
  vec2 g = normalize(uSunDir.xz);
  float az = sat(dot(normalize(d.xz + 1e-5), g) * .5 + .5); // rounding can take it a hair below 0, which pow turns into a white speck
  float band = exp(-sq((h - .055) / (w + .05)));
  c += uSkyGlow * band * mix(.24 + rough * .12, 1., pow(az, mix(3.4, 1.4, rough)));
  float below = smoothstep(.02 + rough * .25, -.10 - rough * .45, h);
  c = mix(c, uSkyGround + uSkyGlow * .035, below);
  float fd = sat(dot(d, uFlashDir) * .5 + .5);
  c += uFlash * (.18 + .82 * pow(fd, mix(9., 2.5, rough)));
  if (uOrbit < .001) return c;
  // from orbit the only light around is the planet and its bright rim
  vec3 o = vec3(.30, .46, .92) * exp(-abs(h + .30) * mix(16., 3.4, rough)) * (.16 + 1.5 * pow(az, 3.)) + vec3(.10, .115, .15) * smoothstep(-.28, -.42, h) * (.35 + az);
  return mix(c, c * .07 + o, uOrbit);
}
/** Mean of an exponential layer of height H along a straight line between two heights. */
float thin(float a, float b, float H) { a = max(a, 0.) / H; b = max(b, 0.) / H; float d = b - a; return abs(d) < 1e-3 ? exp(-a) : (exp(-a) - exp(-b)) / d; }
/** Optical depth of t metres of air between two heights. The bank on the ground keeps clear of the lens, so the mud at the player's feet still reads as mud. */
float fogDepth(float a, float b, float t, float bank) { float e = t * thin(a, b, 7.); return uFogDensity * t * thin(a, b, uFogHeight) + uFogBank * bank * e * e / (e + 26.); }
/** Colour of the fog along a unit view direction: the dawn behind it with the violet taken out, a plain grey. */
vec3 fogCol(vec3 d) { return skyBase(normalize(vec3(d.x, max(d.y, 0.) * .95 + .045, d.z)), .22) * vec3(.90, .95, .74); }
vec3 skyIrr(vec3 n) {
  float az = dot(normalize(n.xz + 1e-5), normalize(uSunDir.xz)) * .5 + .5;
  float up = n.y * .5 + .5;
  vec3 c = mix(uSkyGround * 1.7, mix(uSkyMid, uSkyTop, .35) * 1.25, up) + uSkyGlow * (.10 + .34 * az * az * (1. - abs(n.y) * .55));
  c += uFlash * (.25 + .5 * sat(dot(n, uFlashDir) * .5 + .5));
  vec3 o = mix(vec3(.11, .14, .22), vec3(.006, .007, .012), smoothstep(-.7, .5, n.y)) * (.5 + 1.3 * az);
  return mix(c, c * .1 + o, uOrbit);
}
vec2 envAB(float nv, float r) {
  vec4 c0 = vec4(-1., -.0275, -.572, .022), c1 = vec4(1., .0425, 1.04, -.04), q = r * c0 + c1;
  float a = min(q.x * q.x, exp2(-9.28 * nv)) * q.x + q.y;
  return vec2(-1.04, 1.04) * a + q.zw;
}
float ggx(float nh, float a) { float a2 = a * a, d = nh * nh * (a2 - 1.) + 1.; return a2 / (3.14159 * d * d + 1e-7); }
float vis(float nl, float nv, float a) { float k = a * .5 + .0005; return .25 / ((nl * (1. - k) + k) * (nv * (1. - k) + k)); }

/** spec scales every highlight and mirror term; chalky or caked skins sit well below 1. */
struct Surf { vec3 alb; float rough; float metal; vec3 n; float ao; vec3 emi; float film; vec3 fn; float spec; };

vec3 lobe(Surf s, vec3 F0, vec3 V, vec3 L, float nv, vec3 rad, float widen) {
  float nl = sat(dot(s.n, L)); if (nl <= 0.) return vec3(0.);
  vec3 H = normalize(L + V); float nh = sat(dot(s.n, H)), vh = sat(dot(V, H));
  float a = max(s.rough * s.rough, .003), aw = min(a + widen, 1.);
  vec3 F = F0 + (1. - F0) * pow(1. - vh, 5.);
  vec3 c = (s.alb * (1. - s.metal) * (1. - F) * .3183 + F * s.spec * ggx(nh, aw) * sq(a / aw) * vis(nl, nv, a)) * nl * rad;
  if (s.film > .01) {
    float fh = sat(dot(s.fn, H)), fl = sat(dot(s.fn, L)); float fa = min(.012 + widen, 1.);
    c += s.film * (.02 + .98 * pow(1. - vh, 5.)) * ggx(fh, fa) * sq(.012 / fa) * .25 * fl * rad;
  }
  return c;
}
/** Bolt streams are line lights, explosions and fires are points. A shut hull keeps them out, and its own lamps in. */
vec3 localLight(Surf s, vec3 F0, vec3 P, vec3 V, float nv) {
  vec3 c = vec3(0.); vec3 R = reflect(-V, s.film > .3 ? s.fn : s.n); float within = uRoof.x > .5 && bayDist(P) < .06 ? 1. : 0., open = within > .5 ? uRoof.z : 1.;
  for (int i = 0; i < NB; i++) {
    if (uBeamB[i].w * open <= 0.) continue;
    vec3 a = uBeamA[i].xyz - P, ab = uBeamB[i].xyz - uBeamA[i].xyz; float l2 = dot(ab, ab);
    float t0 = sat(-dot(a, ab) / l2); vec3 cp = a + ab * t0; float d = length(cp);
    vec3 rad = uBeamC[i].rgb * uBeamB[i].w * open / (d * (1. + d * .012) + 1.2);
    c += lobe(s, F0, V, cp / max(d, .01), nv, rad * .55, .35) ;
    float ra = dot(R, ab), den = l2 - ra * ra; float t1 = sat((dot(R, a) * ra - dot(ab, a)) / max(den, 1e-3)); vec3 cr = a + ab * t1; float dr = length(cr);
    c += lobe(s, F0, V, cr / max(dr, .01), nv, uBeamC[i].rgb * uBeamB[i].w * open / (dr + 1.2), sat(uBeamA[i].w / (2. * dr)) * .5 + .02) * .8;
  }
  for (int i = 0; i < NP; i++) {
    if (uPtC[i].w <= 0.) continue;
    vec3 l = uPtP[i].xyz - P; float d2 = dot(l, l), d = sqrt(d2);
    c += lobe(s, F0, V, l / max(d, .01), nv, uPtC[i].rgb * uPtC[i].w * (uPtIn[i] == within ? 1. : uRoof.z) / (d2 + uPtP[i].w * uPtP[i].w), sat(uPtP[i].w / (d + .1)) * .4);
  }
  return c;
}
vec3 shade(Surf s, vec3 P, vec3 V, float shadow) {
  vec3 F0 = mix(vec3(.04), s.alb, s.metal); float nv = sat(dot(s.n, V)) + 1e-4;
  vec3 R = reflect(-V, s.n); vec2 ab = envAB(nv, s.rough);
  float so = sat(pow(nv + s.ao, exp2(-16. * s.rough - 1.)) - 1. + s.ao);
  vec3 c = s.alb * (1. - s.metal) * skyIrr(s.n) * s.ao + skyBase(R, s.rough) * (F0 * ab.x + ab.y) * so * s.spec;
  if (s.film > .01) {
    float fv = sat(dot(s.fn, V)); float F = (.02 + .98 * pow(1. - fv, 5.)) * s.film;
    c = c * (1. - F * .6) + skyBase(reflect(-V, s.fn), .06) * F * so;
  }
  c += lobe(s, F0, V, normalize(uSunDir - vec3(0., .16, 0.) * uOrbit), nv, mix(uSunCol * shadow, vec3(3.4, 2.9, 2.5), uOrbit), .12) + s.alb * (1. - s.metal * .6) * s.ao * uOrbit * vec3(.34, .42, .62) * sat(.42 - s.n.y * .32);
  c += localLight(s, F0, P, V, nv) * mix(.45, 1., s.ao);
  return c + s.emi;
}
`;

export const SHADOW = /* glsl */ `
precision highp sampler2DShadow;
uniform sampler2DShadow uShadowTex; uniform mat4 uShadowMat; uniform float uShadowOn;
float shadowAt(vec3 P, vec3 N, vec2 px) {
  if (uShadowOn < .5) return 1.;
  vec4 q = uShadowMat * vec4(P + N * .035, 1.); vec3 s = q.xyz / q.w;
  if (any(lessThan(s.xy, vec2(.002))) || any(greaterThan(s.xy, vec2(.998))) || s.z > 1.) return 1.;
  float a = ign(px) * 6.2831; mat2 m = mat2(cos(a), sin(a), -sin(a), cos(a)); float r = 0.; const float w = 2.2 / 2048.;
  r += texture(uShadowTex, vec3(s.xy + m * vec2(.35, .1) * w, s.z - .0006)); r += texture(uShadowTex, vec3(s.xy + m * vec2(-.5, .55) * w, s.z - .0006));
  r += texture(uShadowTex, vec3(s.xy + m * vec2(.2, -.85) * w, s.z - .0006)); r += texture(uShadowTex, vec3(s.xy + m * vec2(-.95, -.2) * w, s.z - .0006));
  vec2 e = abs(s.xy * 2. - 1.); return mix(r * .25, 1., smoothstep(.82, .98, max(e.x, e.y)));
}
`;

/** Two-array material library sampled by layer. */
export const LAYERS = /* glsl */ `
uniform sampler2DArray uAlb, uNrm;
/** Triplanar fetch: albedo, height, tangent-less normal offset, roughness, occlusion. */
void tri(vec3 p, vec3 n, float layer, float inv, out vec3 alb, out float hgt, out vec3 nrm, out float rough, out float ao) {
  vec3 w = pow(abs(n), vec3(5.)); w /= (w.x + w.y + w.z); p *= inv; vec4 A = vec4(0.), B = vec4(0.); vec3 N = vec3(0.);
  if (w.x > .02) { vec2 u = p.zy; vec4 a = texture(uAlb, vec3(u, layer)), b = texture(uNrm, vec3(u, layer)); A += a * w.x; B += b * w.x; vec2 t = b.xy * 2. - 1.; N += vec3(0., t.y, t.x) * w.x; }
  if (w.y > .02) { vec2 u = p.xz; vec4 a = texture(uAlb, vec3(u, layer)), b = texture(uNrm, vec3(u, layer)); A += a * w.y; B += b * w.y; vec2 t = b.xy * 2. - 1.; N += vec3(t.x, 0., -t.y) * w.y; }
  if (w.z > .02) { vec2 u = p.xy; vec4 a = texture(uAlb, vec3(u, layer)), b = texture(uNrm, vec3(u, layer)); A += a * w.z; B += b * w.z; vec2 t = b.xy * 2. - 1.; N += vec3(t.x, t.y, 0.) * w.z; }
  alb = A.rgb; hgt = A.a; nrm = N; rough = B.z; ao = B.w;
}
`;

/** Ring ripples from raindrops on standing water; returns a surface slope. */
export const RIPPLES = /* glsl */ `
vec2 ripples(vec2 p, float t) {
  vec2 s = vec2(0.);
  for (int k = 0; k < 3; k++) {
    vec2 q = p * (2.3 + float(k) * 1.1) + float(k) * 17.3, c = floor(q), f = fract(q); vec2 h = hash22(c + float(k) * 7.);
    float ph = fract(t * (1.15 + h.x * .5) + h.y); vec2 o = f - (.25 + .5 * hash22(c + floor(t * (1.15 + h.x * .5) + h.y) * 3.1 + float(k))); float d = length(o);
    float r = ph * .42, w = sin((d - r) * 46.) * smoothstep(.10, .0, abs(d - r)) * (1. - ph) * step(d, .5); s += o / (d + .01) * w;
  }
  return s * uRain;
}
`;
