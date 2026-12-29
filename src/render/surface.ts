import * as THREE from 'three';
import { B } from '../actors/rig';
import { G, type Uniforms } from './globals';
import { LAYERS, LIB, SHADOW } from './glsl';

export interface MatDef {
  /** Texture layer and metres per tile. */
  layer: number;
  tile: number;
  /** Target colour, and how much of the scan's own colour survives (0..1). */
  color: [number, number, number];
  keep: number;
  rough: number;
  metal: number;
  /** Bare-edge wear strength and emissive colour. */
  wear?: number;
  emi?: [number, number, number];
  /** Normal strength and how much rain film the material carries. */
  bump?: number;
  film?: number;
  /** 0..1: how far the scan's mottling is ironed out, for plain smooth skins. */
  calm?: number;
  /** Strength of highlights and sky reflection, 1 by default. */
  spec?: number;
}

export interface SurfaceOptions {
  skinned?: boolean;
  handheld?: boolean;
  lite?: boolean;
  big?: boolean;
  uniforms?: Uniforms;
  side?: THREE.Side;
}

const VERT_COMMON = /* glsl */ `
attribute vec4 aData;
#ifdef SKINNED
attribute vec4 skinIndex, skinWeight; attribute vec2 aRow;
uniform highp sampler2D uBones;
mat4 bone(float b) { int r = int(aRow.x + .5), x = int(b + .5) * 3; vec4 a = texelFetch(uBones, ivec2(x, r), 0), c = texelFetch(uBones, ivec2(x + 1, r), 0), d = texelFetch(uBones, ivec2(x + 2, r), 0);
  return mat4(a.x, c.x, d.x, 0., a.y, c.y, d.y, 0., a.z, c.z, d.z, 0., a.w, c.w, d.w, 1.); }
#endif
mat4 xform() {
#ifdef SKINNED
  mat4 m = bone(skinIndex.x); if (skinWeight.y > .004) m = m * skinWeight.x + bone(skinIndex.y) * skinWeight.y; return m;
#elif defined(USE_INSTANCING)
  return modelMatrix * instanceMatrix;
#else
  return modelMatrix;
#endif
}
`;

const VERT = /* glsl */ `
${VERT_COMMON}
varying vec3 vP, vO, vON; varying mat3 vR; varying vec4 vD; flat varying float vM, vTag;
void main() {
  mat4 m = xform(); vec4 w = m * vec4(position, 1.); vP = w.xyz; vO = position; vON = normal;
  vR = mat3(normalize(m[0].xyz), normalize(m[1].xyz), normalize(m[2].xyz)); vD = aData; vM = floor(aData.w * 255. / 16. + .5);
#ifdef SKINNED
  // The rifle shares the suit's rubber and glass IDs but keeps its own finish.
  vTag = skinIndex.x == float(${B.gun}) ? 0. : aRow.y;
#else
  vTag = 0.;
#endif
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FRAG = /* glsl */ `
${LIB}
${SHADOW}
${LAYERS}
uniform vec4 uMA[MAT_COUNT], uMB[MAT_COUNT], uMC[MAT_COUNT], uMD[MAT_COUNT]; uniform float uBurn, uHeat, uFade;
#ifdef HANDHELD
uniform float uCells;
#endif
varying vec3 vP, vO, vON; varying mat3 vR; varying vec4 vD; flat varying float vM, vTag;
void main() {
  int m = int(vM + .5), slot = m;
#ifdef SKINNED
  // The player uses the second palette in both the main view and water reflections.
  if (vTag > .5) slot += MAT_COUNT / 2;
#endif
  vec4 A = uMA[slot], B = uMB[slot], C = uMC[slot], D = uMD[slot];
  vec3 V = normalize(uCam - vP); vec3 on = normalize(vON);
#ifdef LITE
  if (vP.y < -.04) discard;
  vec3 N = normalize(vR * on); if (dot(N, V) < 0.) N = -N;
  Surf s = Surf(A.rgb * (1. - uBurn * .7), clamp(B.z, .1, 1.), B.w, N, vD.x, C.rgb * (1. + uHeat), 0., N, D.w);
  // only drawn into the reflection, which has no fog pass of its own
  float t = length(uCam - vP); gl_FragColor = vec4(mix(fogCol(-V), shade(s, vP, V, 1.), mix(exp(-fogDepth(uCam.y, vP.y, t, 1.)), 1., uOrbit)), 1.);
#else
  vec3 alb, dn; float h, r, tao; tri(vO, on, B.x, B.y, alb, h, dn, r, tao);
#ifdef BIG
  vec3 a2, d2; float h2, r2, t2; tri(vO + 3.7, on, B.x, B.y * .173, a2, h2, d2, r2, t2); alb = alb * (a2 / vec3(.29)) ; dn = dn * .75 + d2 * 1.1; r = mix(r, r2, .5); tao *= t2; h = mix(h, h2, .4);
#endif
  alb = mix(alb, vec3(.29), D.z); r = mix(r, .5, D.z); float lum = dot(alb, vec3(.3, .55, .15)); vec3 col = mix(A.rgb * (.45 + lum * 1.9), alb * A.rgb * 3., A.a);
  float n3 = texture(uNoise, vO * .9 * max(B.y, .15) + .3).a, n4 = texture(uNoise, vO * 4.1 * max(B.y, .2)).r;
  float wear = smoothstep(.34, .80, vD.y * 1.25 + (n4 - .5) * .75) * C.w;
  float grime = sat(vD.z * 1.3 + (n3 - .45) * .7) * (1. - wear);
  col = mix(col, vec3(.30, .295, .285) * (.7 + .6 * lum), wear * .8); col *= 1. - grime * .55;
  float rough = clamp(B.z * (.62 + r * .8) - wear * .16 + grime * .18, .05, 1.); float metal = mix(B.w, 1., wear * .7);
  float up = sat((vR * on).y);
  vec3 emi = C.rgb * (1. + uHeat);
  if (uBurn > 0.) {
    float b = sat(uBurn * 1.35 - n3 * .55 + vD.z * .3); col = mix(col, vec3(.018, .016, .015) * (.6 + lum), b * .88); rough = mix(rough, .82, b); metal *= 1. - b * .7;
    float hot = smoothstep(.62, .95, n4 * .8 + vD.z * .45 + .12 * sin(uTime * 2.3 + n3 * 20.)) * uBurn; emi = emi * (1. - uBurn) + vec3(1., .23, .035) * hot * 2.4 * uFade;
  }
  vec3 N = normalize(vR * normalize(on + dn * D.x)); vec3 G0 = normalize(vR * on);
  if (dot(G0, V) < -.02 && !gl_FrontFacing) { N = -N; G0 = -G0; }
  float film = uWet * D.y * (.35 + .65 * up) * (1. - .6 * uBurn);
  vec3 q = vO * 21.; vec3 dr = texture(uNoise, vec3(q.x, q.y + uTime * .22, q.z) * .11).rgb - .5; vec3 fn = normalize(G0 + dn * .22 + vR * dr * .16);
  col *= 1. - film * .28; rough = mix(rough, rough * .62, film);
  float ao = vD.x * mix(1., tao, .7);
#ifdef HANDHELD
  // Three slanted windows on either cheek show the same remaining cells as the HUD.
  // Mask in local space to keep the glowing edges crisp across the decimated metal.
  if (m == 6) emi = vec3(0.);
  if (abs(vO.x) > .086 && abs(vO.z + .021) < .041) {
    vec2 led = mat2(.914, .407, -.407, .914) * (vO.yz - vec2(.119, -.021));
    float index = clamp(floor(led.y / .020 + .5), -1., 1.);
    float sd = max(abs(led.y - index * .020) - .005, abs(led.x) - .015);
    float mask = 1. - smoothstep(-.0015, .0015, sd);
    col *= 1. - .85 * mask;
    emi = vec3(.12, 1.4, 2.1) * mask * step(index + 1.5, uCells) * (1. + uHeat * .14);
  }
  if (m == 7) {
    float wave = fract(-vO.z * 1.6 - uTime * 2.5);
    emi *= 1. + pow(wave, 6.) * sat(uHeat * .2) * 2.5;
  }
#endif
  Surf s = Surf(col, rough, metal, N, ao, emi, film, fn, D.w); vec3 c = shade(s, vP, V, shadowAt(vP, G0, gl_FragCoord.xy));
#if defined(SKINNED) || defined(HANDHELD)
  // Broad skylight on the suit and gun keeps relief legible against the backlit fog.
  // The sealed passenger bay still gets its light from the cabin practicals.
  float open = uRoof.x > .5 && bayDist(vP) < .06 ? uRoof.z : 1.;
  float key = sat(dot(N, vec3(.54, .75, .22)) * .67 + .46);
  float rim = pow(1. - sat(dot(G0, V)), 3.) * sat(.48 + G0.y * .6 - G0.x * .46);
  vec3 bounce = col * (.50 + 1.04 * key) * (1. - .33 * metal);
  vec3 edge = vec3(.50, .65, .86) * (rim * .32 + wear * key * .15);
  c += (bounce + edge) * ao * open * (1. - uOrbit);
#ifdef SKINNED
  if (m == 4 && vO.y > 1.6) {
    // A narrow horizon in the curved visor, with the same occlusion as the plates.
    vec3 reflected = reflect(-V, G0);
    float horizon = exp(-sq((reflected.y - .08) * 5.));
    vec3 tint = vTag > .5 ? vec3(.105, .14, .18) : vec3(.43, .235, .089);
    c += tint * (.08 + horizon * .75) * (.56 + .44 * reflected.x) * ao * open;
  }
#endif
#endif
#ifdef BIG
  // the weapon's own stone, lit by the flashes at its ports
  for (int i = 0; i < NB; i++) { if (uPort[i].w <= 0.) continue; vec3 l = uPort[i].xyz - vP; float d2 = dot(l, l); c += col * vec3(1., .42, .12) * uPort[i].w * (.15 + .85 * sat(dot(N, l) / sqrt(d2))) * ao / (d2 + 6.); }
#endif
  gl_FragColor = vec4(c, 1.);
#endif
}`;

const DEPTH_VERT = /* glsl */ `${VERT_COMMON}
void main() { gl_Position = projectionMatrix * viewMatrix * xform() * vec4(position, 1.); }`;

export function matUniforms(defs: (MatDef | null)[]): Uniforms {
  const pad = Array.from({ length: Math.max(9, defs.length) }, (_, i) => defs[i] ?? defs.find((d) => d)!);
  const v = (f: (d: MatDef) => [number, number, number, number]) => ({ value: pad.map((d) => new THREE.Vector4(...f(d))) });
  return {
    uMA: v((d) => [...d.color, d.keep]),
    uMB: v((d) => [d.layer, 1 / d.tile, d.rough, d.metal]),
    uMC: v((d) => [...(d.emi ?? [0, 0, 0]), d.wear ?? 0] as [number, number, number, number]),
    uMD: v((d) => [d.bump ?? 1, d.film ?? 1, d.calm ?? 0, d.spec ?? 1]),
  };
}

export function surface(defs: (MatDef | null)[], o: SurfaceOptions = {}) {
  const uniforms: Uniforms = {
    ...G,
    ...matUniforms(defs),
    uBurn: { value: 0 },
    uHeat: { value: 0 },
    uFade: { value: 1 },
    ...o.uniforms,
  };
  const defines: Record<string, string> = { MAT_COUNT: String(uniforms.uMA.value.length) };
  if (o.skinned) defines.SKINNED = '';
  if (o.handheld) defines.HANDHELD = '';
  if (o.lite) defines.LITE = '';
  if (o.big) defines.BIG = '';
  return new THREE.ShaderMaterial({ uniforms, defines, vertexShader: VERT, fragmentShader: FRAG, side: o.side ?? THREE.FrontSide });
}

export function depthMaterial(skinned: boolean, uniforms: Uniforms = {}) {
  return new THREE.ShaderMaterial({
    uniforms,
    defines: skinned ? { SKINNED: '' } : {},
    vertexShader: DEPTH_VERT,
    fragmentShader: 'void main() { gl_FragColor = vec4(1.); }',
    side: THREE.DoubleSide,
  });
}

const PLAIN_DEPTH = depthMaterial(false);

/** Render layers: 0 main view, 1 water reflection only. Shadow casters are tagged through userData. */
export function drawable<T extends THREE.Object3D>(o: T, cast = true, depth: THREE.Material = PLAIN_DEPTH): T {
  if (cast) o.userData.depthMat = depth;
  return o;
}
