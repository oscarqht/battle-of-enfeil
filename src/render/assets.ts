import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { loadSamples, type Samples } from '../audio/samples';
import { G } from './globals';

const LAYER = 1024;
const LAYERS = 8;

export interface Volume {
  dims: [number, number, number];
  origin: [number, number, number];
  cell: number;
  scale: number;
  data: Int8Array;
}
export interface Model {
  geo: Record<string, THREE.BufferGeometry>;
  extras: Record<string, any>;
  volumes: Record<string, Volume>;
}
export interface Assets {
  soldier: Model;
  ship: Model;
  weapon: Model;
  props: Model;
  sounds: Samples;
}

async function pixels(url: string): Promise<Uint8ClampedArray> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const bmp = await createImageBitmap(await res.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const cv = new OffscreenCanvas(bmp.width, bmp.height);
  const cx = cv.getContext('2d', { willReadFrequently: true })!;
  cx.drawImage(bmp, 0, 0);
  bmp.close();
  return cx.getImageData(0, 0, cv.width, cv.height).data;
}

function arrayTex(data: Uint8Array, srgb: boolean) {
  const t = new THREE.DataArrayTexture(data, LAYER, LAYER, LAYERS);
  t.format = THREE.RGBAFormat;
  t.type = THREE.UnsignedByteType;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

async function loadLayers(base: string) {
  const [al, nr, or] = await Promise.all(['albedo', 'normal', 'orm'].map((n) => pixels(`${base}textures/${n}.webp`)));
  const n = LAYER * LAYER * LAYERS;
  const a = new Uint8Array(n * 4);
  const b = new Uint8Array(n * 4);
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    a[j] = al[j];
    a[j + 1] = al[j + 1];
    a[j + 2] = al[j + 2];
    a[j + 3] = nr[j + 2];
    b[j] = nr[j];
    b[j + 1] = nr[j + 1];
    b[j + 2] = or[j + 1];
    b[j + 3] = or[j];
  }
  G.uAlb.value = arrayTex(a, true);
  G.uNrm.value = arrayTex(b, false);
}

/** Tileable 64^3 noise: R billow fbm, G worley, B value noise, A second billow. */
function makeNoise() {
  const N = 64;
  const d = new Uint8Array(N * N * N * 4);
  let seed = 1337;
  const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const lattice = (p: number) => Float32Array.from({ length: p * p * p }, rnd);
  const lat = [4, 8, 16, 32].map(lattice);
  const lat2 = [4, 8, 16, 32].map(lattice);
  const periods = [4, 8, 16, 32];
  const val = (g: Float32Array, p: number, x: number, y: number, z: number) => {
    const fx = (x * p) / N,
      fy = (y * p) / N,
      fz = (z * p) / N;
    const ix = fx | 0,
      iy = fy | 0,
      iz = fz | 0;
    let u = fx - ix,
      v = fy - iy,
      w = fz - iz;
    u = u * u * (3 - 2 * u);
    v = v * v * (3 - 2 * v);
    w = w * w * (3 - 2 * w);
    const at = (a: number, b: number, c: number) => g[((ix + a) % p) + ((iy + b) % p) * p + ((iz + c) % p) * p * p];
    const l = (a: number, b: number, t: number) => a + (b - a) * t;
    return l(
      l(l(at(0, 0, 0), at(1, 0, 0), u), l(at(0, 1, 0), at(1, 1, 0), u), v),
      l(l(at(0, 0, 1), at(1, 0, 1), u), l(at(0, 1, 1), at(1, 1, 1), u), v),
      w,
    );
  };
  const C = 6;
  const pts = Float32Array.from({ length: C * C * C * 3 }, rnd);
  const worley = (x: number, y: number, z: number) => {
    const px = (x / N) * C,
      py = (y / N) * C,
      pz = (z / N) * C;
    let m = 9;
    for (let k = -1; k <= 1; k++)
      for (let j = -1; j <= 1; j++)
        for (let i = -1; i <= 1; i++) {
          const cx = Math.floor(px) + i,
            cy = Math.floor(py) + j,
            cz = Math.floor(pz) + k;
          const q = (((cx + C) % C) + ((cy + C) % C) * C + ((cz + C) % C) * C * C) * 3;
          const dx = cx + pts[q] - px,
            dy = cy + pts[q + 1] - py,
            dz = cz + pts[q + 2] - pz;
          m = Math.min(m, dx * dx + dy * dy + dz * dz);
        }
    return Math.sqrt(m);
  };
  for (let z = 0, i = 0; z < N; z++)
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++, i += 4) {
        let a = 0,
          b = 0,
          amp = 0.5;
        for (let o = 0; o < 4; o++) {
          a += amp * val(lat[o], periods[o], x, y, z);
          b += amp * val(lat2[o], periods[o], x, y, z);
          amp *= 0.55;
        }
        d[i] = Math.min(255, Math.max(0, ((a / 0.98) * 1.5 - 0.25) * 255));
        d[i + 1] = Math.min(255, (1 - Math.min(1, worley(x, y, z))) * 255);
        d[i + 2] = val(lat[2], 16, x, y, z) * 255;
        d[i + 3] = Math.min(255, Math.max(0, ((b / 0.98) * 1.5 - 0.25) * 255));
      }
  const t = new THREE.Data3DTexture(d, N, N, N);
  t.format = THREE.RGBAFormat;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  G.uNoise.value = t;
}

function decodeVolumes(raw: Record<string, any> | undefined): Record<string, Volume> {
  const out: Record<string, Volume> = {};
  for (const [k, v] of Object.entries(raw ?? {})) {
    const s = atob(v.data);
    const data = new Int8Array(s.length);
    for (let i = 0; i < s.length; i++) data[i] = (s.charCodeAt(i) << 24) >> 24;
    out[k] = { dims: v.dims, origin: v.origin, cell: v.cell, scale: v.scale, data };
  }
  return out;
}

async function loadModel(url: string): Promise<Model> {
  const g = await new GLTFLoader().loadAsync(url);
  const geo: Record<string, THREE.BufferGeometry> = {};
  g.scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const b = m.geometry;
    b.setAttribute('aData', b.getAttribute('color'));
    b.deleteAttribute('color');
    b.computeBoundingSphere();
    b.computeBoundingBox();
    geo[m.name] = b;
  });
  const extras = g.scene.userData;
  return { geo, extras, volumes: decodeVolumes(extras.volumes) };
}

export async function loadAssets(progress: (f: number) => void): Promise<Assets> {
  const base = `${import.meta.env.BASE_URL}assets/`;
  let done = 0;
  const step = <T>(p: Promise<T>) =>
    p.then((v) => {
      progress(++done / 7);
      return v;
    });
  const [, , soldier, ship, weapon, props, sounds] = await Promise.all([
    step(loadLayers(base)),
    step(
      new Promise<void>((r) =>
        setTimeout(() => {
          makeNoise();
          r();
        }),
      ),
    ),
    step(loadModel(`${base}models/soldier.glb`)),
    step(loadModel(`${base}models/dropship.glb`)),
    step(loadModel(`${base}models/weapon.glb`)),
    step(loadModel(`${base}models/props.glb`)),
    step(loadSamples(base)),
  ]);
  return { soldier, ship, weapon, props, sounds };
}
