import * as THREE from 'three';
import type { Assets, Volume } from '../render/assets';
import { PROPS, SHIP } from '../render/materials';
import { drawable, surface } from '../render/surface';
import { dressing, EYE_Y, PATH_COVER, WEAPON_Z, type CoverKind, type Placement } from './layout';
import { RIDGE_GAP, ridgeLine, type Terrain } from './terrain';

interface Solid {
  vol: Volume;
  inv: THREE.Matrix4;
  x: number;
  y: number;
  z: number;
  r: number;
  k: number;
  place: Placement;
  top: number;
}
export interface CoverSpot {
  x: number;
  z: number;
  solid: Solid | null;
  low: boolean;
  path: boolean;
  taken: number;
}

const WRECK = (k: CoverKind) => k.startsWith('wreck');
const V = new THREE.Vector3();

/** All solid scenery: instanced rendering plus signed-distance collision, line of sight and cover spots. */
export class Field {
  readonly group = new THREE.Group();
  readonly solids: Solid[] = [];
  readonly spots: CoverSpot[] = [];
  private grid = new Map<number, Solid[]>();
  private sets: { near: THREE.InstancedMesh; far: THREE.InstancedMesh; m: THREE.Matrix4[]; c: THREE.Vector3[] }[] = [];
  private last = new THREE.Vector3(1e9, 0, 0);
  private movers: Solid[] = [];

  constructor(
    assets: Assets,
    private terrain: Terrain,
  ) {
    const prop = surface(PROPS),
      wreck = surface(SHIP);
    wreck.uniforms.uBurn.value = 0.72;
    const liteP = surface(PROPS, { lite: true }),
      liteW = surface(SHIP, { lite: true });
    liteW.uniforms.uBurn.value = 0.7;
    const by = new Map<CoverKind, Placement[]>();
    const all = [...PATH_COVER, ...dressing()];
    for (const p of all) by.set(p.kind, [...(by.get(p.kind) ?? []), p]);
    for (const [kind, list] of by) {
      const src = WRECK(kind) ? assets.ship : assets.props,
        geo = [src.geo[`${kind}0`], src.geo[`${kind}1`]];
      const vol = src.volumes[kind];
      const mat = WRECK(kind) ? wreck : prop;
      const box = geo[0].boundingBox!;
      const mk = (g: THREE.BufferGeometry, m: THREE.Material) => {
        const i = new THREE.InstancedMesh(g, m, list.length);
        i.frustumCulled = false;
        i.count = 0;
        this.group.add(i);
        return i;
      };
      const near = drawable(mk(geo[0], mat)),
        far = drawable(mk(geo[1], mat));
      const refl = mk(geo[1], WRECK(kind) ? liteW : liteP);
      refl.layers.set(1);
      const ms: THREE.Matrix4[] = [],
        cs: THREE.Vector3[] = [];
      list.forEach((p, i) => {
        const s = p.scale ?? 1,
          y = terrain.at(p.x, p.z) - (p.sink ?? (kind.startsWith('rock') ? 0.12 : 0.05));
        const n = terrain.normal(p.x, p.z, new THREE.Vector3(), 1.6);
        const tilt = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n).slerp(new THREE.Quaternion(), 0.45);
        const m = new THREE.Matrix4().compose(
          new THREE.Vector3(p.x, y, p.z),
          tilt.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.yaw)),
          new THREE.Vector3(s, s, s),
        );
        ms.push(m);
        cs.push(new THREE.Vector3(p.x, y, p.z));
        refl.setMatrixAt(i, m);
        const c = box.getCenter(new THREE.Vector3()).applyMatrix4(m),
          r = box.getSize(new THREE.Vector3()).length() * 0.5 * s;
        const sd: Solid = { vol, inv: m.clone().invert(), x: c.x, y: c.y, z: c.z, r, k: s, place: p, top: y + box.max.y * s };
        this.solids.push(sd);
        for (let gx = Math.floor((c.x - r - 1) / 8); gx <= Math.floor((c.x + r + 1) / 8); gx++)
          for (let gz = Math.floor((c.z - r - 1) / 8); gz <= Math.floor((c.z + r + 1) / 8); gz++) {
            const key = gx * 4096 + gz;
            const a = this.grid.get(key);
            if (a) a.push(sd);
            else this.grid.set(key, [sd]);
          }
      });
      refl.count = list.length;
      refl.instanceMatrix.needsUpdate = true;
      this.sets.push({ near, far, m: ms, c: cs });
    }
    this.findSpots();
  }

  private vol(s: Solid, x: number, y: number, z: number) {
    const e = s.inv.elements,
      v = s.vol;
    const lx = (e[0] * x + e[4] * y + e[8] * z + e[12] - v.origin[0]) / v.cell,
      ly = (e[1] * x + e[5] * y + e[9] * z + e[13] - v.origin[1]) / v.cell,
      lz = (e[2] * x + e[6] * y + e[10] * z + e[14] - v.origin[2]) / v.cell;
    const [nx, ny, nz] = v.dims;
    const cx = Math.min(nx - 1.001, Math.max(0, lx)),
      cy = Math.min(ny - 1.001, Math.max(0, ly)),
      cz = Math.min(nz - 1.001, Math.max(0, lz));
    const ox = lx - cx,
      oy = ly - cy,
      oz = lz - cz;
    const out = Math.sqrt(ox * ox + oy * oy + oz * oz) * v.cell;
    const i = cx | 0,
      j = cy | 0,
      k = cz | 0,
      a = cx - i,
      b = cy - j,
      c = cz - k;
    const at = (p: number, q: number, r: number) => v.data[((i + p) * ny + (j + q)) * nz + (k + r)];
    const l = (p: number, q: number) => at(p, q, 0) * (1 - c) + at(p, q, 1) * c;
    const d = ((l(0, 0) * (1 - b) + l(0, 1) * b) * (1 - a) + (l(1, 0) * (1 - b) + l(1, 1) * b) * a) * v.scale;
    return (d + out) * s.k;
  }

  /** Register a moving solid; call the returned function whenever its transform changes. */
  mover(vol: Volume, radius: number, height: number) {
    const s: Solid = {
      vol,
      inv: new THREE.Matrix4(),
      x: 0,
      y: -999,
      z: 0,
      r: radius,
      k: 1,
      place: { kind: 'crate', x: 0, z: 0, yaw: 0 },
      top: height,
    };
    this.movers.push(s);
    this.solids.push(s);
    return (m: THREE.Matrix4 | null) => {
      if (!m) {
        s.y = -999;
        return;
      }
      s.inv.copy(m).invert();
      const e = m.elements;
      s.x = e[12];
      s.y = e[13] + height * 0.5;
      s.z = e[14];
    };
  }

  /** Signed distance to the nearest solid (capped at 6 m). */
  dist(x: number, y: number, z: number) {
    let d = 6;
    const g = this.grid.get(Math.floor(x / 8) * 4096 + Math.floor(z / 8));
    if (g)
      for (const s of g) {
        if (Math.hypot(x - s.x, y - s.y, z - s.z) - s.r > d) continue;
        d = Math.min(d, this.vol(s, x, y, z));
      }
    for (const s of this.movers) if (Math.hypot(x - s.x, y - s.y, z - s.z) - s.r < d) d = Math.min(d, this.vol(s, x, y, z));
    return d;
  }

  /** Is there no scenery standing within r metres of (x, z)? */
  clear(x: number, z: number, r: number) {
    return this.solids.every((s) => s.y < -900 || Math.hypot(s.x - x, s.z - z) > s.r + r);
  }

  /** Push a standing body out of solids; returns true when it touched something. */
  collide(p: { x: number; z: number }, y: number, height: number, rad: number) {
    let hit = false;
    for (let it = 0; it < 3; it++) {
      let best = 1e9,
        by = 0;
      for (const f of [0.45, 0.72, 0.96]) {
        const d = this.dist(p.x, y + height * f, p.z);
        if (d < best) {
          best = d;
          by = y + height * f;
        }
      }
      if (best >= rad) break;
      const e = 0.12;
      const gx = this.dist(p.x + e, by, p.z) - this.dist(p.x - e, by, p.z),
        gz = this.dist(p.x, by, p.z + e) - this.dist(p.x, by, p.z - e);
      const l = Math.hypot(gx, gz);
      if (l < 1e-4) break;
      p.x += (gx / l) * (rad - best);
      p.z += (gz / l) * (rad - best);
      hit = true;
    }
    return hit;
  }

  /** Distance along a unit ray to the first solid, or -1. */
  ray(o: THREE.Vector3, d: THREE.Vector3, max: number, pad = 0.04) {
    let best = -1;
    for (const s of this.solids) {
      const x = s.x - o.x,
        y = s.y - o.y,
        z = s.z - o.z;
      const b = x * d.x + y * d.y + z * d.z;
      const c = x * x + y * y + z * z - b * b,
        r2 = s.r * s.r;
      if (c > r2) continue;
      const h = Math.sqrt(r2 - c);
      let t = Math.max(0, b - h);
      const end = Math.min(b + h, best < 0 ? max : best);
      if (t > end) continue;
      for (let i = 0; i < 72 && t < end; i++) {
        const q = this.vol(s, o.x + d.x * t, o.y + d.y * t, o.z + d.z * t);
        if (q < pad) {
          best = t;
          break;
        }
        t += Math.max(0.1, q * 0.8);
      }
    }
    return best;
  }
  blocked(a: THREE.Vector3, b: THREE.Vector3, margin = 0.25) {
    const d = V.copy(b).sub(a);
    const l = d.length();
    d.divideScalar(l);
    return this.ray(a, d.clone(), l - margin) >= 0;
  }

  private findSpots() {
    const eye = new THREE.Vector3(0, EYE_Y, WEAPON_Z);
    const probe = new THREE.Vector3();
    for (const s of this.solids) {
      // the shadowed side faces away from the weapon
      const dx = s.x - eye.x,
        dz = s.z - eye.z,
        l = Math.hypot(dx, dz),
        ux = dx / l,
        uz = dz / l;
      const n = Math.max(1, Math.round(s.r * 0.9));
      const path = PATH_COVER.includes(s.place);
      for (let i = 0; i < n; i++) {
        const o = (i - (n - 1) / 2) * 1.25;
        let x = s.x + ux * (s.r + 0.6) - uz * o,
          z = s.z + uz * (s.r + 0.6) + ux * o;
        let ok = false;
        for (let k = 0; k < 40; k++) {
          const y = this.terrain.at(x, z);
          if (this.dist(x, y + 0.7, z) < 0.62) {
            ok = true;
            break;
          }
          x -= ux * 0.2;
          z -= uz * 0.2;
        }
        if (!ok) continue;
        x += ux * 0.12;
        z += uz * 0.12;
        const y = this.terrain.at(x, z);
        const low = this.blocked(eye, probe.set(x, y + 1.2, z)),
          high = this.blocked(eye, probe.set(x, y + 1.78, z));
        if (low) this.spots.push({ x, z, solid: s, low: !high, path, taken: -1 });
      }
    }
    // the trench behind the front-line berm
    for (let x = -62; x <= 62; x += 2.1)
      if (Math.abs(x - RIDGE_GAP) > 4.6 && this.dist(x, this.terrain.at(x, ridgeLine(x) + 3.3) + 0.8, ridgeLine(x) + 3.3) > 0.6)
        this.spots.push({ x, z: ridgeLine(x) + 3.3, solid: null, low: false, path: false, taken: -1 });
  }

  update(cam: THREE.Vector3) {
    if (this.last.distanceToSquared(cam) < 4) return;
    this.last.copy(cam);
    for (const s of this.sets) {
      let a = 0,
        b = 0;
      for (let i = 0; i < s.m.length; i++) {
        const d = s.c[i].distanceTo(cam);
        if (d < 42) s.near.setMatrixAt(a++, s.m[i]);
        else if (d < 420) s.far.setMatrixAt(b++, s.m[i]);
      }
      s.near.count = a;
      s.far.count = b;
      s.near.instanceMatrix.needsUpdate = s.far.instanceMatrix.needsUpdate = true;
      s.near.visible = a > 0;
      s.far.visible = b > 0;
    }
  }
}
