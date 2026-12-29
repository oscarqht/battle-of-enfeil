import * as THREE from 'three';
import type { World } from './world';

const damp = (a: number, b: number, k: number, dt: number) => a + (b - a) * (1 - Math.exp(-k * dt));
export interface Rigging {
  side: number;
  up: number;
  back: number;
  fov: number;
}
export const SHOULDER: Rigging = { side: 0.62, up: 1.66, back: 2.35, fov: 58 };
/** Far enough back that cover fills about a third of the frame and the weapon shows over it. */
export const CROUCHED: Rigging = { side: 0.8, up: 1.45, back: 3, fov: 59 };
export const HAULING: Rigging = { side: 1.55, up: 2.25, back: 5.6, fov: 58 };
/** Low and wide beneath the weapon, so its underside fills the sky. */
export const BENEATH: Rigging = { side: 1.5, up: 1.62, back: 5.4, fov: 64 };
export const AIMING: Rigging = { side: 0.72, up: 1.61, back: 1.48, fov: 48 };
export const AIMING_LOW: Rigging = { ...AIMING, up: 1.23 };
export const CABIN: Rigging = { side: 0.5, up: 1.7, back: 1.75, fov: 66 };

/** Spring-arm follow camera with terrain and cover collision, plus explicit cinematic shots. */
export class CameraRig {
  yaw = 0;
  pitch = 0;
  readonly target = new THREE.Vector3();
  private r: Rigging = { ...SHOULDER };
  want: Rigging = SHOULDER;
  private arm = 1;
  private pos = new THREE.Vector3();
  private snap = true;
  cine: { p: THREE.Vector3; look: THREE.Vector3; fov: number; roll?: number } | null = null;
  pitchMin = -1.15;
  pitchMax = 0.75;
  private bob = 0;
  kick = 0;
  collide = true;
  solidArm = true;
  /** Shoulder the camera is heading for, 1 right or -1 left, and where it is on the way there. */
  private shoulder = 1;
  private lean = 1;
  private crowded = 0;
  private clear = 0;
  private settle = 0;
  private readonly o = new THREE.Vector3();
  private readonly d = new THREE.Vector3();
  private len = 1;
  constructor(private w: World) {}
  cut() {
    this.snap = true;
    this.shoulder = 1;
    this.crowded = this.clear = this.settle = 0;
  }
  /** True when cover has squeezed the camera into the player's helmet. */
  get cramped() {
    return !this.cine && this.arm < 0.62;
  }
  /** Apply mouse motion in radians. */
  turn(dx: number, dy: number) {
    this.yaw -= dx;
    this.pitch = Math.min(this.pitchMax, Math.max(this.pitchMin, this.pitch - dy));
  }
  forward(out: THREE.Vector3) {
    return out.set(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch));
  }

  /** Aim the spring arm over one shoulder; returns how far the camera can back off before it meets something solid. */
  private reach(side: number) {
    const { target: t, r, o, d } = this;
    const sy = Math.sin(this.yaw),
      cy = Math.cos(this.yaw),
      cp = Math.cos(this.pitch),
      sp = Math.sin(this.pitch);
    o.set(t.x + cy * side * 0.35, t.y + r.up, t.z - sy * side * 0.35);
    d.set(cy * side * 0.65 + sy * cp * r.back, -sp * r.back, -sy * side * 0.65 + cy * cp * r.back);
    const len = (this.len = d.length());
    d.divideScalar(len);
    let a = len;
    if (!this.collide) return a;
    if (this.solidArm) {
      let q = 0.25;
      while (q < len) {
        const g = this.w.field.dist(o.x + d.x * q, o.y + d.y * q, o.z + d.z * q);
        if (g < 0.1) {
          a = Math.min(a, Math.max(0.55, q - 0.12));
          break;
        }
        q += Math.max(0.09, g * 0.8);
      }
    }
    for (let i = 1; i <= 8; i++) {
      const q = (len * i) / 8;
      if (o.y + d.y * q < Math.max(this.w.terrain.at(o.x + d.x * q, o.z + d.z * q), 0) + 0.22) {
        a = Math.min(a, Math.max(0.35, (len * (i - 1)) / 8));
        break;
      }
    }
    for (let i = 1; i <= 10; i++) {
      const q = (len * i) / 10;
      if (this.w.ships.solid(o.x + d.x * q, o.y + d.y * q, o.z + d.z * q)) {
        a = Math.min(a, Math.max(0.35, (len * (i - 1)) / 10));
        break;
      }
    }
    return a;
  }
  /** How open the view is over a shoulder, up to 2.5: the length of the arm, then the gap between the lens and the nearest cover. */
  private room(side: number) {
    const a = this.reach(side),
      { o, d } = this;
    return a / this.len + Math.min(1.5, Math.max(0, this.w.field.dist(o.x + d.x * a, o.y + d.y * a, o.z + d.z * a)) * 0.94);
  }
  /** Leave a shoulder that cover keeps crowding, and go back to the right one after it has been clear for a while. */
  private pickShoulder(dt: number) {
    const s = this.r.side * this.shoulder,
      here = this.room(s),
      there = this.room(-s);
    this.crowded = there > here + 0.3 ? this.crowded + dt : 0;
    this.clear = this.shoulder < 0 && there > 2.42 ? this.clear + dt : 0;
    this.settle -= dt;
    if (this.snap ? this.crowded > 0 : this.settle <= 0 && (this.crowded > 0.28 || this.clear > 2.2)) {
      this.shoulder = -this.shoulder;
      this.crowded = this.clear = 0;
      this.settle = 1.5;
    }
  }

  update(dt: number, moving: number) {
    const c = this.w.cam,
      s = this.w.shake;
    s.update(dt);
    this.kick = Math.max(0, this.kick - dt * 4);
    if (this.cine) {
      c.position.copy(this.cine.p);
      c.up.set(0, 1, 0);
      c.lookAt(this.cine.look);
      if (this.cine.roll) c.rotateZ(this.cine.roll);
      c.fov = this.cine.fov;
    } else {
      const k = this.snap ? 1e3 : 5.5;
      for (const n of ['side', 'up', 'back', 'fov'] as const) this.r[n] = damp(this.r[n], this.want[n], k, dt);
      // the long arm behind a hauler would swing metres sideways, so it stays put
      if (this.collide && this.solidArm && this.want.back < 4) this.pickShoulder(dt);
      else this.shoulder = 1;
      this.lean = this.snap ? this.shoulder : damp(this.lean, this.shoulder, 7, dt);
      const a = this.reach(this.r.side * this.lean),
        { o, d } = this;
      this.arm = this.snap ? a : a < this.arm ? damp(this.arm, a, 22, dt) : damp(this.arm, a, 3.5, dt);
      this.pos.copy(o).addScaledVector(d, this.arm);
      const floor = this.collide ? Math.max(this.w.terrain.at(this.pos.x, this.pos.z), 0) + 0.2 : -1e9;
      this.pos.y = Math.max(this.pos.y, floor);
      c.position.copy(this.pos);
      this.bob += dt * (2 + moving * 1.9);
      const m = Math.min(1, moving / 5);
      c.rotation.set(
        this.pitch + Math.sin(this.bob * 2) * 0.0035 * m + this.kick * 0.02 + Math.max(0, this.kick - 0.35) ** 2 * 0.17,
        this.yaw + Math.sin(this.bob) * 0.0035 * m,
        Math.sin(this.bob) * 0.003 * m,
        'YXZ',
      );
      c.position.y += Math.sin(this.bob * 2) * 0.016 * m;
      c.fov = this.r.fov + Math.max(0, moving - 4.6) * 2.4;
    }
    c.position.add(s.offset);
    if (!this.cine) this.w.ships.confine(c.position, this.target);
    c.rotateX(s.rot.x);
    c.rotateY(s.rot.y);
    c.rotateZ(s.rot.z);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    this.snap = false;
  }
}
