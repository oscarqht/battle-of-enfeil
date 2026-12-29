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

interface Waypoint {
  x: number;
  z: number;
  side: number;
}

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
  detour: Waypoint | null = null;
  probeIn = 0;
  bestDistance = Infinity;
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
    s.detour = null;
    s.probeIn = (s.id % 8) * 0.03;
    s.bestDistance = Infinity;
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
      this.pick(s);
      k++;
    }
    return k;
  }

  private pick(s: Soldier, recovering = false) {
    const failed = recovering ? s.spot : null;
    s.detour = null;
    s.bestDistance = Infinity;
    s.timer = 0;
    if (s.spot) {
      s.spot.taken = -1;
      s.spot = null;
    }
    let checks = 0;
    let best: CoverSpot | null = null,
      bv = 1e9;
    const x = s.pose.x,
      z = s.pose.z;
    if (this.advancing)
      for (const c of this.field.spots) {
        if (checks >= 4) break;
        if (c.taken >= 0 || c === failed) continue;
        const f = z - c.z;
        if (f < 5 || f > 42 || c.z < this.front) continue;
        const side = Math.abs(c.x - (x * 0.75 + s.lane * 0.25));
        if (side > f * 1.1 + 5) continue;
        const v = side * 1.6 + Math.abs(f - 17) + (c.path ? 13 : 0) + Math.random() * 9;
        if (v < bv) {
          // On a retry only consider nearby cover with a clear approach.
          if (recovering) {
            if (Math.hypot(c.x - x, f) > 16) continue;
            checks++;
            if (!this.clearPath(s, c.x - x, -f)) continue;
          }
          bv = v;
          best = c;
        }
      }
    if (best) {
      best.taken = s.id;
      s.spot = best;
      s.tx = best.x;
      s.tz = best.z;
    } else if (recovering) {
      const step = this.findStep(s, 0, -5, 0);
      if (step) {
        s.tx = step.x;
        s.tz = step.z;
      }
    } else {
      s.tx = s.lane + (Math.random() - 0.5) * 14;
      s.tz = this.advancing ? Math.max(this.front + Math.random() * 14, z - 12 - Math.random() * 16) : z;
    }
    s.mode = 'advance';
  }

  /** Keeps walkers out of landed craft. */
  hulls: (q: { x: number; z: number }) => boolean = () => false;

  /** Test the whole step, using the same body and terrain as the actual move. */
  private clearPath(s: Soldier, dx: number, dz: number) {
    const n = Math.ceil(Math.hypot(dx, dz) / 0.5);
    const q = { x: 0, z: 0 };
    for (let i = 1; i <= n; i++) {
      q.x = s.x + (dx * i) / n;
      q.z = s.z + (dz * i) / n;
      if (this.field.collide(q, s.pose.ground(q.x, q.z), 1.8, 0.36) || this.hulls(q)) return false;
    }
    return true;
  }

  /** Fan out from the goal direction. Keep turning on the chosen side until the way ahead opens. */
  private findStep(s: Soldier, dx: number, dz: number, side: number): Waypoint | null {
    if (s.z + dz >= this.front && this.clearPath(s, dx, dz)) return { x: s.x + dx, z: s.z + dz, side: 0 };
    const first = s.id % 2 ? 1 : -1;
    const sides = side ? [side] : [first, -first];
    for (let i = 1; i <= 6; i++) {
      const a = (i * Math.PI) / 8,
        cos = Math.cos(a),
        sin = Math.sin(a);
      for (const sign of sides) {
        const x = dx * cos - dz * sin * sign,
          z = dz * cos + dx * sin * sign;
        if (s.z + z >= this.front && this.clearPath(s, x, z)) return { x: s.x + x, z: s.z + z, side: sign };
      }
    }
    return null;
  }

  private navigate(s: Soldier, d: number, dt: number) {
    // Measure net progress, allowing time to move sideways along a wide hull.
    if (d < s.bestDistance - 0.5) {
      s.bestDistance = d;
      s.timer = 0;
    } else if (s.timer < -5 || (s.timer < -1.2 && s.pose.speed < 0.5)) {
      this.pick(s, true);
      return;
    }
    s.probeIn -= dt;
    const via = s.detour;
    if (s.probeIn > 0 || (via && Math.hypot(via.x - s.x, via.z - s.z) > 0.9 && s.pose.speed > 0.5)) return;
    s.probeIn = 0.3;
    const k = Math.min(1, 2.5 / d);
    const step = this.findStep(s, (s.tx - s.x) * k, (s.tz - s.z) * k, via?.side ?? 0);
    if (!step && s.timer < -1.2) this.pick(s, true);
    else s.detour = step?.side ? step : null;
  }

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
      const d = Math.hypot(s.tx - p.x, s.tz - p.z);
      const hot = threat.on && Math.hypot(threat.x - p.x, threat.z - p.z) < 26;
      if (hot) s.fear = Math.min(1, s.fear + dt * 3);
      else s.fear = Math.max(0, s.fear - dt * 0.7);
      let want = 0,
        crouch = 0,
        aim = 0,
        cower = 0;
      if (s.mode === 'advance') {
        if (d < 0.7) {
          s.detour = null;
          s.mode = 'cover';
          s.timer = 1.4 + Math.random() * 4.2;
        } else {
          this.navigate(s, d, dt);
          want = s.pace * (hot ? 1.18 : 1) * Math.min(1, d / 1.2 + 0.35);
          crouch = hot ? 0.45 : 0.1;
        }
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
      let vx = 0,
        vz = 0;
      if (want > 0) {
        const dx = (s.detour?.x ?? s.tx) - p.x,
          dz = (s.detour?.z ?? s.tz) - p.z,
          speed = want / Math.max(0.01, Math.hypot(dx, dz));
        vx = dx * speed;
        vz = dz * speed;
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
      const x = p.x,
        z = p.z;
      p.x += s.vx * dt;
      p.z += s.vz * dt;
      if (want > 0 || this.near(s, player, 120)) {
        this.field.collide(p, p.y, 1.8, 0.36);
        this.hulls(p);
      }
      // A wall can cancel a stride. A landing hull can also push a soldier farther than a stride.
      const sp = dt > 0 ? Math.min(Math.hypot(s.vx, s.vz), Math.hypot(p.x - x, p.z - z) / dt) : 0;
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
