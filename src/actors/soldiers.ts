import * as THREE from 'three';
import type { Assets } from '../render/assets';
import { SOLDIER } from '../render/materials';
import { depthMaterial, drawable, surface } from '../render/surface';
import type { Field, CoverSpot } from '../world/field';
import type { Terrain } from '../world/terrain';
import { Ragdoll } from './ragdoll';
import { BONES, ROW_TEXELS, Rig, cadence, makePose, type Pose } from './rig';

export const MAX_SOLDIERS = 150;
export type Mode = 'free' | 'advance' | 'cover' | 'fire' | 'cower' | 'hold' | 'down';

export class Soldier {
  readonly pose: Pose;
  mode: Mode = 'free';
  alive = true;
  active = false;
  visible = true;
  ghost = false;
  tag = 0;
  vx = 0;
  vz = 0;
  heading = 0;
  timer = 0;
  pace = 4.4;
  spot: CoverSpot | null = null;
  tx = 0;
  tz = 0;
  lane = 0;
  rag: Ragdoll | null = null;
  downAt = 0;
  fear = 0;
  fire = 0;
  dive = 0;
  frozen = false;
  tick = 0;
  constructor(
    readonly id: number,
    ground: (x: number, z: number) => number,
  ) {
    this.pose = makePose(ground);
  }
  get x() {
    return this.pose.x;
  }
  get z() {
    return this.pose.z;
  }
}

const damp = (a: number, b: number, k: number, dt: number) => a + (b - a) * (1 - Math.exp(-k * dt));
export const turn = (a: number, b: number) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};

export interface CrowdHooks {
  onDown(s: Soldier, x: number, y: number, z: number): void;
  muzzle(s: Soldier): void;
  step(s: Soldier, speed: number): void;
}

/** Every soldier, player included, is one row of bone matrices drawn from the same three meshes. */
export class Soldiers {
  readonly group = new THREE.Group();
  readonly all: Soldier[] = [];
  readonly rig: Rig;
  private data = new Float32Array(MAX_SOLDIERS * ROW_TEXELS * 4);
  private tex: THREE.DataTexture;
  private lods: { geo: THREE.InstancedBufferGeometry; row: THREE.InstancedBufferAttribute; n: number }[] = [];
  private frame = 0;
  private sphere = new THREE.Sphere(new THREE.Vector3(), 1.4);
  private frustum = new THREE.Frustum();
  private pv = new THREE.Matrix4();
  target = 0;
  front = -148;
  spawnZ: [number, number] = [22, 40];
  advancing = true;
  panic = 0;
  hooks: CrowdHooks = { onDown() {}, muzzle() {}, step() {} };
  casualties = 0;

  constructor(
    assets: Assets,
    terrain: Terrain,
    private field: Field,
  ) {
    this.rig = new Rig(assets.soldier.extras as { joints: number[][]; parents: number[] });
    const ground = (x: number, z: number) => Math.max(terrain.at(x, z), -0.32);
    for (let i = 0; i < MAX_SOLDIERS; i++) this.all.push(new Soldier(i, ground));
    this.tex = new THREE.DataTexture(this.data, ROW_TEXELS, MAX_SOLDIERS, THREE.RGBAFormat, THREE.FloatType);
    this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter;
    this.tex.needsUpdate = true;
    const u = { uBones: { value: this.tex } };
    const mat = surface(SOLDIER, { skinned: true, uniforms: u }),
      lite = surface(SOLDIER, { skinned: true, lite: true, uniforms: u }),
      depth = depthMaterial(true, u);
    for (let l = 0; l < 4; l++) {
      const src = assets.soldier.geo[`lod${Math.min(l, 2)}`];
      const g = new THREE.InstancedBufferGeometry();
      for (const k of ['position', 'normal', 'aData', 'skinIndex', 'skinWeight']) g.setAttribute(k, src.getAttribute(k));
      g.setIndex(src.index);
      const row = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SOLDIERS * 2), 2);
      row.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('aRow', row);
      g.instanceCount = 0;
      const m = new THREE.Mesh(g, l === 3 ? lite : mat);
      m.frustumCulled = false;
      if (l === 3) m.layers.set(1);
      else drawable(m, true, depth);
      this.group.add(m);
      this.lods.push({ geo: g, row, n: 0 });
    }
  }

  get player() {
    return this.all[0];
  }

  /** Bring soldier i into play at a position. */
  place(s: Soldier, x: number, z: number, yaw = 0) {
    const p = s.pose;
    p.x = x;
    p.z = z;
    p.y = p.ground(x, z);
    p.yaw = s.heading = yaw;
    p.speed = p.travel = p.crouch = p.prone = p.lean = p.twist = p.aim = p.haul = p.cower = p.grip = p.flinch = 0;
    p.lookYaw = p.lookPitch = 0;
    p.gripL = p.gripR = null;
    p.gun = true;
    s.vx = s.vz = 0;
    s.alive = s.active = s.visible = true;
    s.ghost = s.frozen = false;
    s.rag = null;
    s.spot = null;
    s.mode = 'free';
    s.fear = s.fire = s.dive = 0;
    s.timer = 0;
  }
  clear(keep = 1) {
    for (let i = keep; i < this.all.length; i++) {
      const s = this.all[i];
      if (s.spot) s.spot.taken = -1;
      s.active = false;
      s.rag = null;
      s.spot = null;
    }
  }

  spawnWave(n: number, area: () => [number, number], mode: Mode = 'advance') {
    let k = 0;
    for (let i = 1; i < this.all.length && k < n; i++) {
      const s = this.all[i];
      if (s.active) continue;
      const [x, z] = area();
      this.place(s, x, z, (Math.random() - 0.5) * 0.4);
      s.mode = mode;
      s.lane = x;
      s.pace = 3.7 + Math.random() * 1.5;
      s.timer = Math.random() * 2;
      this.pick(s);
      k++;
    }
    return k;
  }

  private pick(s: Soldier) {
    if (s.spot) {
      s.spot.taken = -1;
      s.spot = null;
    }
    let best: CoverSpot | null = null,
      bv = 1e9;
    const x = s.pose.x,
      z = s.pose.z;
    if (this.advancing)
      for (const c of this.field.spots) {
        if (c.taken >= 0) continue;
        const f = z - c.z;
        if (f < 5 || f > 42 || c.z < this.front) continue;
        const side = Math.abs(c.x - (x * 0.75 + s.lane * 0.25));
        if (side > f * 1.1 + 5) continue;
        const v = side * 1.6 + Math.abs(f - 17) + (c.path ? 13 : 0) + Math.random() * 9;
        if (v < bv) {
          bv = v;
          best = c;
        }
      }
    if (best) {
      best.taken = s.id;
      s.spot = best;
      s.tx = best.x;
      s.tz = best.z;
    } else {
      s.tx = s.lane + (Math.random() - 0.5) * 14;
      s.tz = this.advancing ? Math.max(this.front + Math.random() * 14, z - 12 - Math.random() * 16) : z;
    }
    s.mode = 'advance';
  }

  /** Keeps walkers out of landed craft. */
  hulls: (q: { x: number; z: number }) => boolean = () => false;
  /** Throw a soldier; impulse in m/s. */
  down(s: Soldier, ix: number, iy: number, iz: number) {
    if (!s.active || s.rag) return;
    if (s.alive && s.id > 0) this.casualties++;
    s.alive = false;
    s.mode = 'down';
    if (s.spot) {
      s.spot.taken = -1;
      s.spot = null;
    }
    s.pose.gun = false;
    this.rig.solve(s.pose, this.data, s.id * ROW_TEXELS * 4);
    s.rag = new Ragdoll(this.rig, ix, iy, iz, 0.4 + Math.random() * 1.2);
    s.downAt = performance.now();
    this.hooks.onDown(s, s.pose.x, s.pose.y + 1, s.pose.z);
  }

  update(dt: number, player: THREE.Vector3, threat: { x: number; z: number; on: boolean }) {
    const ground = this.all[0].pose.ground;
    let alive = 0;
    const front = this.front;
    for (let i = 1; i < this.all.length; i++) {
      const s = this.all[i];
      if (!s.active) continue;
      const p = s.pose;
      if (s.rag) {
        s.rag.step(dt, ground, this.near(s, player, 45) ? (x, y, z) => this.field.dist(x, y, z) : undefined);
        p.x = s.rag.x;
        p.z = s.rag.z;
        if (s.rag.asleep && Math.hypot(p.x - player.x, p.z - player.z) > 55 && p.z > player.z + 12) s.active = false;
        continue;
      }
      if (s.mode === 'hold' || s.mode === 'free') {
        p.breath += dt * 1.6;
        continue;
      }
      alive++;
      s.timer -= dt;
      const dx = s.tx - p.x,
        dz = s.tz - p.z,
        d = Math.hypot(dx, dz);
      const hot = threat.on && Math.hypot(threat.x - p.x, threat.z - p.z) < 26;
      if (hot) s.fear = Math.min(1, s.fear + dt * 3);
      else s.fear = Math.max(0, s.fear - dt * 0.7);
      let want = 0,
        crouch = 0,
        aim = 0,
        cower = 0;
      if (s.mode === 'advance') {
        if (d < 0.7) {
          s.mode = 'cover';
          s.timer = 1.4 + Math.random() * 4.2;
        } else {
          want = s.pace * (hot ? 1.18 : 1) * Math.min(1, d / 1.2 + 0.35);
          crouch = hot ? 0.45 : 0.1;
        }
        if (s.timer < -9) this.pick(s);
      } else if (s.mode === 'cover') {
        crouch = 1;
        cower = s.fear > 0.35 ? 1 : 0;
        if (s.timer < 0) {
          if (p.z < front + 9 || Math.random() < 0.45) {
            s.mode = 'fire';
            s.timer = 1.6 + Math.random() * 2.6;
          } else this.pick(s);
        }
      } else if (s.mode === 'fire') {
        crouch = 0.62;
        aim = 1;
        s.fire -= dt;
        if (s.fire < 0 && s.timer < 1.9) {
          s.fire = 0.11 + (Math.random() < 0.12 ? 0.7 : 0);
          p.flinch = 0.5;
          this.hooks.muzzle(s);
        }
        if (hot || s.timer < 0) {
          s.mode = 'cover';
          s.timer = 1.2 + Math.random() * 3;
        }
      } else if (s.mode === 'cower') {
        crouch = 1;
        cower = 1;
        if (s.timer < 0) this.pick(s);
      }
      // steer: seek, separation, solids
      let vx = d > 0.01 ? (dx / d) * want : 0,
        vz = d > 0.01 ? (dz / d) * want : 0;
      if (want > 0) {
        for (let j = i & 3; j < this.all.length; j += 2) {
          const o = this.all[j];
          if (o === s || !o.active || o.rag) continue;
          const ex = p.x - o.pose.x,
            ez = p.z - o.pose.z,
            e2 = ex * ex + ez * ez;
          if (e2 < 2.4 && e2 > 1e-4) {
            const k = ((1.55 - Math.sqrt(e2)) * 2.4) / Math.sqrt(e2);
            if (k > 0) {
              vx += ex * k;
              vz += ez * k;
            }
          }
        }
        const wade = ground(p.x, p.z) < -0.05 ? 0.82 : 1;
        vx *= wade;
        vz *= wade;
      }
      s.vx = damp(s.vx, vx, 5, dt);
      s.vz = damp(s.vz, vz, 5, dt);
      const sp = Math.hypot(s.vx, s.vz);
      p.x += s.vx * dt;
      p.z += s.vz * dt;
      if (this.near(s, player, 120)) {
        const q = { x: p.x, z: p.z };
        const rock = this.field.collide(q, p.y, 1.8, 0.36);
        if (this.hulls(q) || rock) {
          const nx = q.x - p.x,
            nz = q.z - p.z;
          p.x = q.x;
          p.z = q.z;
          if (s.mode === 'advance' && d < 2.4) {
            s.mode = 'cover';
            s.timer = 1 + Math.random() * 3;
          } else if (want > 0) {
            const l = Math.hypot(nx, nz) || 1;
            const side = nx * dz - nz * dx > 0 ? 1 : -1;
            p.x += (nz / l) * side * dt * 2.6;
            p.z -= (nx / l) * side * dt * 2.6;
          }
        }
      }
      const face = want > 0.4 ? Math.atan2(-s.vx, -s.vz) : aim ? Math.atan2(-(0 - p.x), -(-345 - p.z)) : p.yaw;
      s.heading = face;
      p.yaw += turn(p.yaw, face) * Math.min(1, dt * 7);
      this.locomote(s, sp, dt);
      p.crouch = damp(p.crouch, crouch, 7, dt);
      p.aim = damp(p.aim, aim, 8, dt);
      p.cower = damp(p.cower, cower, 9, dt);
      p.flinch = damp(p.flinch, 0, 14, dt);
      p.lookPitch = damp(p.lookPitch, aim ? 0.13 : 0, 6, dt);
    }
    if (alive < this.target && this.frame % 9 === 0) {
      const w = 70;
      this.spawnWave(Math.min(3, this.target - alive), () => [
        player.x * 0.4 + (Math.random() - 0.5) * 2 * w,
        Math.min(this.spawnZ[1], Math.max(this.spawnZ[0], player.z + 34 + Math.random() * 14)),
      ]);
    }
  }
  private near(s: Soldier, p: THREE.Vector3, r: number) {
    return Math.abs(s.pose.x - p.x) < r && Math.abs(s.pose.z - p.z) < r;
  }

  /** Advance gait phase from ground speed and follow the terrain. */
  locomote(s: Soldier, speed: number, dt: number) {
    const p = s.pose;
    p.speed = damp(p.speed, speed, 9, dt);
    const was = p.phase;
    p.phase += cadence(p.speed) * dt * (p.speed > 0.08 ? 1 : 0);
    if (p.speed > 0.6 && Math.floor(p.phase * 2) !== Math.floor(was * 2)) this.hooks.step(s, p.speed);
    if (p.phase > 1e4) p.phase -= 1e4;
    p.breath += dt * (1.5 + p.speed * 0.35);
    p.y = damp(p.y, p.ground(p.x, p.z), 16, dt);
  }

  /** Solve visible poses, choose detail by distance and upload one texture. */
  render(cam: THREE.PerspectiveCamera, reflect: boolean, dist = 1) {
    this.frame++;
    for (const l of this.lods) l.n = 0;
    this.pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.pv);
    const c = cam.position;
    for (const s of this.all) {
      if (!s.active || !s.visible) continue;
      const p = s.pose,
        y = s.rag ? s.rag.y : p.y + 1;
      this.sphere.center.set(p.x, y, p.z);
      const d = this.sphere.center.distanceTo(c);
      this.sphere.radius = 1.4;
      const vis = this.frustum.intersectsSphere(this.sphere),
        shadow = d < 32;
      if (!vis && !shadow && s.id > 0) continue;
      if (s.id > 0 && d < 1.15) continue;
      const far = d > 60 && s.id > 0;
      const o = s.id * ROW_TEXELS * 4;
      if (s.rag) {
        if (!s.frozen) {
          s.rag.write(this.data, o);
          s.frozen = s.rag.asleep;
        }
      } else if (!far || (this.frame + s.id) % (d > 130 ? 3 : 2) === 0) this.rig.solve(p, this.data, o);
      const l = this.lods[d < 5.5 * dist || s.id === 0 ? 0 : d < 24 * dist ? 1 : 2];
      l.row.array.set([s.id, s.tag], l.n * 2);
      l.n++;
      if (reflect && d < 95) {
        const r = this.lods[3];
        r.row.array.set([s.id, s.tag], r.n * 2);
        r.n++;
      }
    }
    for (const l of this.lods) {
      l.geo.instanceCount = l.n;
      l.row.needsUpdate = true;
    }
    this.tex.needsUpdate = true;
  }
  solve(s: Soldier) {
    this.rig.solve(s.pose, this.data, s.id * ROW_TEXELS * 4);
    return this.rig;
  }
  static readonly bones = BONES;
}
