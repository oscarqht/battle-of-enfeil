import * as THREE from 'three';
import type { Assets } from '../render/assets';
import { G } from '../render/globals';
import { SHIP } from '../render/materials';
import { drawable, surface } from '../render/surface';
import { FXLIB, fxMaterial } from '../fx/common';
import { BAY } from '../world/layout';

export interface Craft {
  /** Distinguish a recycled hull slot from the craft hit by an earlier volley. */
  generation: number;
  p: THREE.Vector3;
  q: THREE.Quaternion;
  v: THREE.Vector3;
  ramp: number;
  thrust: number;
  burnt: boolean;
  active: boolean;
  hide: boolean;
  mode: 'script' | 'land' | 'ground' | 'leave' | 'fall';
  t: number;
  dur: number;
  from: THREE.Vector3;
  to: THREE.Vector3;
  yaw: number;
  seed: number;
  unloaded: boolean;
  onLand?: (c: Craft) => void;
  near: boolean;
  /** Bolts taken so far, and how many bring it down while it is still in the air. */
  hits: number;
  armour: number;
  /** Measured speed over the ground, for the guns to lead. */
  vel: THREE.Vector3;
  was: THREE.Vector3;
}
const CAP = 34;
const JETS = [
  [-7, 0.62, -4.9],
  [7, 0.62, -4.9],
  [-7, 0.62, 8.8],
  [7, 0.62, 8.8],
];
/** Outer hull in craft space as [min, max] along x, y and z: a flat square slab, 20 m on a side. */
const SLAB = [
  [-9.9, 9.9],
  [0.62, 4.3],
  [-7.95, 11.85],
] as const;
/** Pin a predicted hit to the closest face of the moving hull. Offsets remain in craft space. */
export function hullContact(c: Craft, hit: THREE.Vector3) {
  const local = hit.clone().sub(c.p).applyQuaternion(c.q.clone().invert());
  let best = Infinity, axis = 0, sign = 1;
  for (let i = 0; i < 3; i++) {
    const [lo, hi] = SLAB[i], x = local.getComponent(i);
    local.setComponent(i, THREE.MathUtils.clamp(x, lo, hi));
    const dist = Math.min(Math.abs(x - lo), Math.abs(x - hi));
    if (dist < best) {
      best = dist;
      axis = i;
      sign = x > (lo + hi) / 2 ? 1 : -1;
    }
  }
  local.setComponent(axis, SLAB[axis][sign > 0 ? 1 : 0] + sign * 0.16);
  const normal = new THREE.Vector3().setComponent(axis, sign).applyQuaternion(c.q);
  return { local, normal };
}

/** Clearance between the centres of two parked craft. */
export const BERTH = 22;
const ONE = new THREE.Vector3(1, 1, 1);
/** The ramp is modelled a little narrower than the mouth it closes; stretched this much it shuts tight. */
const SEAL = new THREE.Vector3(1.045, 1, 1);
/** Craft-space z where the bay narrows into its mouth. */
const MOUTH = -7.2;
const ease = (t: number) => 1 - (1 - t) ** 3;
/** Solid parts in craft space as [x0, x1, z0, z1]: both flanks and everything aft of the bulkhead. */
const HULL = [
  [1.72, 9.95, -7.9, 11.9],
  [-9.95, -1.72, -7.9, 11.9],
  [-9.95, 9.95, 4.05, 11.9],
];

/** All landing craft: instanced hulls with hinged ramps and thruster plumes. */
export class Ships {
  readonly list: Craft[] = [];
  private sets: { mesh: THREE.InstancedMesh; ramp: THREE.InstancedMesh; lod: number; burnt: boolean }[] = [];
  private jets: THREE.InstancedBufferGeometry;
  private ja: THREE.InstancedBufferAttribute;
  private jb: THREE.InstancedBufferAttribute;
  readonly inner: { value: number };
  private refl: THREE.InstancedMesh;
  onWash: (c: Craft, k: number) => void = () => {};
  onCrash: (c: Craft) => void = () => {};
  constructor(
    assets: Assets,
    scene: THREE.Scene,
    fx: THREE.Scene,
    private ground: (x: number, z: number) => number,
  ) {
    const g = assets.ship.geo;
    const clean = surface(SHIP),
      burnt = surface(SHIP);
    burnt.uniforms.uBurn.value = 0.86;
    this.inner = clean.uniforms.uHeat as { value: number };
    const im = (geo: THREE.BufferGeometry, m: THREE.Material, n = CAP) => {
      const o = new THREE.InstancedMesh(geo, m, n);
      o.frustumCulled = false;
      o.count = 0;
      o.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      scene.add(o);
      return o;
    };
    for (const b of [false, true])
      for (const lod of [0, 1, 2])
        this.sets.push({
          mesh: drawable(im(g[`ship${lod}`], b ? burnt : clean)),
          ramp: drawable(im(g.ramp, b ? burnt : clean)),
          lod,
          burnt: b,
        });
    this.refl = im(g.ship2, surface(SHIP, { lite: true }));
    this.refl.layers.set(1);
    for (let i = 0; i < CAP; i++)
      this.list.push({
        generation: 0,
        p: new THREE.Vector3(),
        q: new THREE.Quaternion(),
        v: new THREE.Vector3(),
        ramp: 0,
        thrust: 0,
        burnt: false,
        active: false,
        hide: false,
        mode: 'script',
        t: 0,
        dur: 1,
        from: new THREE.Vector3(),
        to: new THREE.Vector3(),
        yaw: 0,
        seed: i * 0.77,
        unloaded: false,
        near: false,
        hits: 0,
        armour: 15,
        vel: new THREE.Vector3(),
        was: new THREE.Vector3(Infinity, 0, 0),
      });
    this.jets = new THREE.InstancedBufferGeometry();
    this.jets.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3));
    this.jets.setIndex([0, 1, 2, 0, 2, 3]);
    this.ja = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 16), 4);
    this.jb = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 16), 4);
    this.jets.setAttribute('aA', this.ja);
    this.jets.setAttribute('aB', this.jb);
    this.jets.instanceCount = 0;
    const m = new THREE.Mesh(
      this.jets,
      fxMaterial(
        {},
        `${FXLIB} attribute vec4 aA, aB; varying vec2 vQ; varying float vZ, vI, vL; varying vec3 vW; void main() { float len = aA.w; vec3 dir = aB.xyz; vec3 p = aA.xyz + dir * position.y * len; vec3 S = normalize(cross(dir, normalize(uCam - p))); vW = p + S * position.x * (.86 + position.y * .8); vQ = position.xy; vI = aB.w; vL = len; vec4 v = viewMatrix * vec4(vW, 1.); vZ = -v.z; gl_Position = projectionMatrix * v; }`,
        `${FXLIB} varying vec2 vQ; varying float vZ, vI, vL; varying vec3 vW; void main() { if (sceneDist(gl_FragCoord.xy) < vZ - .4) discard; float x = abs(vQ.x), n = texture(uNoise, vec3(vQ.x * .3, vQ.y * .8 - uTime * 7., vI * 3.)).r; float core = smoothstep(.55 - vQ.y * .4, .05, x) * (1. - vQ.y), sh = pow(1. - x, 2.) * pow(1. - vQ.y, 1.6) * (.4 + n); gl_FragColor = vec4((vec3(.72, .84, 1.) * core * 11. + vec3(1., .46, .16) * sh * 5.) * vI * fogT(vW), 0.); }`,
        true,
      ),
    );
    m.frustumCulled = false;
    m.renderOrder = 24;
    fx.add(m);
  }
  spawn(): Craft | null {
    let c = this.list.find((s) => !s.active);
    if (!c) {
      // the hull left farthest behind makes room; those further inland are in plain sight
      const far = (s: Craft) => s.p.distanceTo(this.eye);
      const old = this.landed.filter((s) => !s.near && s.p.z > this.eye.z && far(s) > 90).sort((a, b) => far(b) - far(a));
      if (!old.length) return null;
      c = old[0];
      this.landed.splice(this.landed.indexOf(c), 1);
    }
    c.active = true;
    c.generation++;
    c.burnt = c.hide = c.unloaded = c.near = false;
    c.hits = 0;
    c.armour = 15;
    c.vel.set(0, 0, 0);
    c.was.x = Infinity;
    c.ramp = 0;
    c.thrust = 1;
    c.t = 0;
    c.v.set(0, 0, 0);
    c.onLand = undefined;
    c.mode = 'script';
    return c;
  }
  /** Fly in from the cloud deck and set down at (x, z). */
  land(x: number, z: number, dur = 9, yaw = 0, onLand?: (c: Craft) => void) {
    const c = this.spawn();
    if (!c) return null;
    c.to.set(x, Math.max(this.ground(x, z), -0.2) - 0.05, z);
    c.from.set(x + (Math.random() - 0.5) * 130, 210 + Math.random() * 120, z + 230 + Math.random() * 150);
    c.dur = dur;
    c.yaw = yaw;
    c.mode = 'land';
    c.onLand = onLand;
    c.p.copy(c.from);
    return c;
  }
  clear() {
    for (const c of this.list) c.active = false;
    this.landed.length = 0;
  }

  private landed: Craft[] = [];
  private eye = new THREE.Vector3();
  private inv = new THREE.Quaternion();
  private lo = new THREE.Vector3();
  private ld = new THREE.Vector3();
  /** Heading of a grounded craft as [sin, cos]. */
  private heading(c: Craft): [number, number] {
    const { x, y, z, w } = c.q,
      s = 2 * (x * z + w * y),
      k = 1 - 2 * (x * x + y * y),
      l = Math.hypot(s, k) || 1;
    return [s / l, k / l];
  }
  /** Height of the bay floor or lowered ramp under a point, or -Infinity. */
  floor(x: number, z: number) {
    let y = -Infinity;
    for (const c of this.landed) {
      const dx = x - c.p.x,
        dz = z - c.p.z;
      if (dx * dx + dz * dz > 100) continue;
      const { x: a, z: b } = c.q;
      if (1 - 2 * (a * a + b * b) < 0.96) continue;
      const [s, k] = this.heading(c),
        lx = Math.abs(dx * k - dz * s),
        lz = dx * s + dz * k;
      if (lx > 1.9 || lz > 4.1) continue;
      if (lz > -7.62) y = Math.max(y, c.p.y + 1.045);
      else if (lz > -9.75 && c.ramp > 0.5) y = Math.max(y, c.p.y + 1.02 + (lz + 7.62) * 0.43);
    }
    return y;
  }
  /** Push a walker out of hull walls; the bay stays open at the ramp. */
  collide(p: { x: number; z: number }, rad: number) {
    let hit = false;
    for (const c of this.landed) {
      const dx = p.x - c.p.x,
        dz = p.z - c.p.z;
      if (dx * dx + dz * dz > 260) continue;
      const [s, k] = this.heading(c);
      let lx = dx * k - dz * s,
        lz = dx * s + dz * k,
        moved = false;
      for (const [x0, x1, z0, z1] of HULL) {
        const ex = lx - Math.min(x1, Math.max(x0, lx)),
          ez = lz - Math.min(z1, Math.max(z0, lz)),
          d = Math.hypot(ex, ez);
        if (d >= rad) continue;
        moved = true;
        if (d > 1e-4) {
          lx += (ex / d) * (rad - d);
          lz += (ez / d) * (rad - d);
        } else {
          const f = [lx - x0, x1 - lx, lz - z0, z1 - lz],
            m = Math.min(...f);
          if (m === f[0]) lx = x0 - rad;
          else if (m === f[1]) lx = x1 + rad;
          else if (m === f[2]) lz = z0 - rad;
          else lz = z1 + rad;
        }
      }
      if (moved) {
        hit = true;
        p.x = c.p.x + lx * k + lz * s;
        p.z = c.p.z - lx * s + lz * k;
      }
    }
    return hit;
  }
  /** Is a point inside hull metal (not the open bay)? */
  solid(x: number, y: number, z: number) {
    for (const c of this.landed) {
      const dx = x - c.p.x,
        dz = z - c.p.z,
        ly = y - c.p.y;
      if (dx * dx + dz * dz > 260 || ly > 4.45 || ly < 0.6) continue;
      const [s, k] = this.heading(c),
        lx = Math.abs(dx * k - dz * s),
        lz = dx * s + dz * k;
      if (lx < 9.95 && lz > -7.95 && lz < 11.9 && !(lx < 1.85 && lz < 4 && ly > 1 && ly < 3.7)) return true;
    }
    return false;
  }
  /** Is a point inside the bay that the shaders currently shelter? */
  sheltered(p: THREE.Vector3) {
    if (G.uRoof.value.x < 0.5) return false;
    const q = this.lo.copy(p).applyMatrix4(G.uBay.value);
    return Math.abs(q.x - BAY.x) < BAY.hx && Math.abs(q.y - BAY.y) < BAY.hy && Math.abs(q.z - BAY.z) < BAY.hz;
  }
  /** Tell the shaders which bay to keep dry: the one of the craft nearest the camera. */
  private roof(cam: THREE.Vector3) {
    let best: Craft | null = null,
      d = 70;
    for (const c of this.list) {
      if (!c.active || c.hide) continue;
      const q = c.p.distanceTo(cam);
      if (q < d) [best, d] = [c, q];
    }
    const r = G.uRoof.value;
    if (!best) {
      r.set(0, 0, 1);
      return;
    }
    G.uBay.value.compose(best.p, best.q, ONE).invert();
    // a gutted wreck burns inside, and light comes in once the hatch drops
    r.set(1, best.burnt ? 0 : 1, best.burnt ? 1 : 0.06 + 0.94 * Math.min(1, best.ramp * 1.2) ** 1.5);
  }
  /** Keep a lens that follows someone standing in a bay clear of its walls, so it never looks out through them. */
  confine(lens: THREE.Vector3, who: THREE.Vector3) {
    for (const c of this.list) {
      if (!c.active || c.hide || who.distanceToSquared(c.p) > 150) continue;
      this.inv.copy(c.q).invert();
      const w = this.ld.copy(who).sub(c.p).applyQuaternion(this.inv);
      if (Math.abs(w.x) > 1.95 || w.y < 0 || w.y > 3 || w.z < -10.6 || w.z > 4.1) continue;
      const l = this.lo.copy(lens).sub(c.p).applyQuaternion(this.inv);
      if (l.z < MOUTH - 0.9) return;
      const wide = 1.4 + Math.max(0, MOUTH - l.z) * 1.1; // the limit opens up again on the way out
      l.x = Math.min(wide, Math.max(-wide, l.x));
      l.y = Math.min(3.15, Math.max(1.3, l.y));
      l.z = Math.min(3.7, l.z);
      lens.copy(l).applyQuaternion(c.q).add(c.p);
      return;
    }
  }
  /** Where a unit ray enters and leaves a craft's slab, in craft space `lo` + t `ld`; null when it misses. */
  private pierce(c: Craft, o: THREE.Vector3, d: THREE.Vector3, max: number): { a: number; b: number; inside: boolean } | null {
    this.inv.copy(c.q).invert();
    const p = this.lo.copy(o).sub(c.p).applyQuaternion(this.inv),
      q = this.ld.copy(d).applyQuaternion(this.inv);
    let a = 0,
      b = max,
      inside = true;
    for (let i = 0; i < 3; i++) {
      const v = p.getComponent(i),
        w = q.getComponent(i),
        [l, h] = SLAB[i],
        out = v < l || v > h;
      if (out) inside = false;
      if (Math.abs(w) < 1e-6) {
        if (out) return null;
        continue;
      }
      const t0 = (l - v) / w,
        t1 = (h - v) / w;
      a = Math.max(a, Math.min(t0, t1));
      b = Math.min(b, Math.max(t0, t1));
    }
    return b > a ? { a, b, inside } : null;
  }
  /** Does a grounded hull stand between a point and the sky along a unit ray? */
  blocks(o: THREE.Vector3, d: THREE.Vector3, max: number) {
    for (const c of this.landed) {
      if ((o.x - c.p.x) ** 2 + (o.z - c.p.z) ** 2 > (max + 16) ** 2) continue;
      const h = this.pierce(c, o, d, max);
      if (!h) continue;
      const p = this.lo,
        q = this.ld;
      // out through the open bay mouth
      if (h.inside && Math.abs(p.z + q.z * h.b - SLAB[2][0]) < 0.05 && Math.abs(p.x + q.x * h.b) < 1.72 && p.y + q.y * h.b < 3.05) continue;
      return true;
    }
    return false;
  }
  private rel = new THREE.Vector3();
  /** First craft that something flying along a unit ray at `speed` runs into, allowing for how far each craft moves meanwhile. */
  hit(o: THREE.Vector3, d: THREE.Vector3, max: number, speed = Infinity): { craft: Craft; t: number } | null {
    let best: { craft: Craft; t: number } | null = null;
    for (const c of this.list) {
      if (!c.active || c.hide) continue;
      const h = this.pierce(c, o, this.rel.copy(d).addScaledVector(c.vel, -1 / speed), best ? best.t : max);
      if (h) best = { craft: c, t: h.a };
    }
    return best;
  }
  /** Is there room to set down at (x, z), counting craft still on their way in? */
  clearAt(x: number, z: number) {
    return !this.list.some((c) => {
      if (!c.active || c.mode === 'leave' || c.mode === 'script') return false;
      const p = c.mode === 'land' ? c.to : c.p;
      return Math.max(Math.abs(p.x - x), Math.abs(p.z - z)) < BERTH;
    });
  }

  update(dt: number, cam: THREE.Vector3) {
    const m = new THREE.Matrix4(),
      rm = new THREE.Matrix4(),
      hinge = new THREE.Matrix4(),
      e = new THREE.Euler();
    this.eye.copy(cam);
    const n = this.sets.map(() => 0);
    let jn = 0,
      rn = 0;
    this.landed = this.list.filter((c) => c.active && !c.hide && c.mode === 'ground');
    for (const c of this.list) {
      if (!c.active) continue;
      c.t += dt;
      if (c.mode === 'land') {
        const u = Math.min(1, c.t / c.dur),
          k = ease(u),
          y = 1 - (1 - u) ** 2.35;
        const px = c.p.x,
          pz = c.p.z;
        c.p.set(c.from.x + (c.to.x - c.from.x) * k, c.from.y + (c.to.y - c.from.y) * y, c.from.z + (c.to.z - c.from.z) * k);
        const vx = (c.p.x - px) / Math.max(dt, 1e-3),
          vz = (c.p.z - pz) / Math.max(dt, 1e-3),
          fl = Math.sin(Math.min(1, u * 1.02) * Math.PI) ** 2 * 0.24;
        e.set(
          fl + Math.sin(c.t * 1.9 + c.seed) * 0.02,
          c.yaw + Math.atan2(-vx, -vz) * (1 - u) ** 2 * 0.5,
          -vx * 0.004 * (1 - u) + Math.sin(c.t * 1.3 + c.seed) * 0.03 * (1 - u),
          'YXZ',
        );
        c.q.setFromEuler(e);
        c.thrust = 0.8 + 0.5 * u;
        const alt = c.p.y - c.to.y;
        if (alt < 16 && Math.random() < dt * 60) this.onWash(c, 1 - alt / 16);
        if (u >= 1) {
          c.mode = 'ground';
          c.t = 0;
          c.hits = 0;
          c.thrust = 0.15;
          this.onWash(c, 2.5);
        }
      } else if (c.mode === 'ground') {
        c.thrust = Math.max(0, c.thrust - dt * 0.3);
        if (c.t > 0.35) c.ramp = Math.min(1, c.ramp + dt * 1.5);
        if (c.t > 0.95 && !c.unloaded) {
          c.unloaded = true;
          c.onLand?.(c);
        }
      } else if (c.mode === 'leave') {
        c.thrust = 1.3;
        c.ramp = Math.max(0, c.ramp - dt);
        c.v.y += dt * 9;
        c.v.z += dt * 5;
        c.p.addScaledVector(c.v, dt);
        if (c.p.y > 240) c.active = false;
      } else if (c.mode === 'fall') {
        c.thrust = Math.random() < 0.3 ? 0.8 : 0.1;
        c.v.y -= 7 * dt;
        c.p.addScaledVector(c.v, dt);
        c.q.premultiply(new THREE.Quaternion().setFromEuler(e.set(dt * 0.5, dt * 0.35, dt * (0.6 + Math.sin(c.seed) * 0.6))));
        // the steeper the slab lies, the higher its centre comes to rest
        const g = this.ground(c.p.x, c.p.z) + 5.5 * Math.sqrt(Math.max(0, 1 - (1 - 2 * (c.q.x ** 2 + c.q.z ** 2)) ** 2));
        if (c.p.y < g + 0.6) {
          c.p.y = g - 0.6;
          c.mode = 'ground';
          c.unloaded = true;
          c.burnt = true;
          c.thrust = 0;
          this.onCrash(c);
        }
      }
      if (dt > 0) {
        if (c.was.x === Infinity || c.mode === 'ground') c.vel.set(0, 0, 0);
        else c.vel.copy(c.p).sub(c.was).divideScalar(dt);
        c.was.copy(c.p);
      }
      if (c.hide) continue;
      const d = c.p.distanceTo(cam);
      if (d > 1600) continue;
      const lod = c.near || d < 40 ? 0 : d < 140 ? 1 : 2;
      const s = this.sets.findIndex((q) => q.lod === lod && q.burnt === c.burnt);
      m.compose(c.p, c.q, ONE);
      this.sets[s].mesh.setMatrixAt(n[s], m);
      hinge
        .makeRotationX(-c.ramp * 1.98)
        .scale(SEAL)
        .setPosition(0, 1.02, -7.62);
      rm.multiplyMatrices(m, hinge);
      this.sets[s].ramp.setMatrixAt(n[s], rm);
      n[s]++;
      if (d < 260 && c.p.y < 60) this.refl.setMatrixAt(rn++, m);
      if (c.thrust > 0.05 && d < 1400)
        for (const j of JETS) {
          const p = new THREE.Vector3(j[0], j[1], j[2]).applyMatrix4(m),
            dir = new THREE.Vector3(0, -1, 0.12).applyQuaternion(c.q).normalize();
          this.ja.setXYZW(jn, p.x, p.y, p.z, 3.6 * c.thrust * (0.9 + Math.random() * 0.2));
          this.jb.setXYZW(jn, dir.x, dir.y, dir.z, c.thrust);
          jn++;
        }
    }
    this.roof(cam);
    this.sets.forEach((s, i) => {
      s.mesh.count = s.ramp.count = n[i];
      s.mesh.visible = s.ramp.visible = n[i] > 0;
      s.mesh.instanceMatrix.needsUpdate = s.ramp.instanceMatrix.needsUpdate = true;
    });
    this.refl.count = rn;
    this.refl.visible = rn > 0;
    this.refl.instanceMatrix.needsUpdate = true;
    this.jets.instanceCount = jn;
    this.ja.needsUpdate = this.jb.needsUpdate = true;
  }
}
