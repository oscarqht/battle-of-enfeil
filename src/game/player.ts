import * as THREE from 'three';
import { turn, type Soldier } from '../actors/soldiers';
import { B } from '../actors/rig';
import type { Audio } from '../audio/engine';
import { Shield } from '../fx/shield';
import type { Cause } from './i18n';
import type { Input } from './input';
import { BENEATH, CROUCHED, GUNNER, HAULING, SHOULDER, type CameraRig } from './camera';
import type { Victim } from './director';
import type { World } from './world';

const damp = (a: number, b: number, k: number, dt: number) => a + (b - a) * (1 - Math.exp(-k * dt));
export type Stance = 'cabin' | 'free' | 'haul' | 'cannon' | 'arm' | 'dead' | 'locked';
const P1 = new THREE.Vector3(),
  P2 = new THREE.Vector3();

/** Player control: movement, stamina, exposure to the weapon, hauling and mounted fire. */
export class Player implements Victim {
  stance: Stance = 'locked';
  hp = 100;
  stamina = 1;
  exposure = 1;
  readonly pos = new THREE.Vector3();
  readonly vel = new THREE.Vector3();
  crouched = false;
  private dive = 0;
  private diveCool = 0;
  private winded = false;
  private hurtAt = -9;
  private time = 0;
  private shotT = 0;
  private pushV = new THREE.Vector3();
  why: Cause | '' = '';
  onDeath: () => void = () => {};
  speed = 0;
  heaving = false;
  steered = false;
  invulnerable = false;
  /** Set inside the field, where haste is punished. */ slow = false;
  private handR = new THREE.Vector3();
  private handL = new THREE.Vector3();
  aimHold = 0;
  lookKick = 0;
  stress = 0;
  private reach = 1;
  private reachT = 1;
  private reachA = new THREE.Vector3();
  private reachB = new THREE.Vector3();
  private reachOut = new THREE.Vector3();
  constructor(
    private w: World,
    private input: Input,
    private cam: CameraRig,
    private audio: Audio,
  ) {}
  get body(): Soldier {
    return this.w.soldiers.player;
  }
  get height() {
    return this.dive > 0.2 || this.body.pose.prone > 0.5 ? 0.55 : this.crouched ? 1.24 : 1.86;
  }
  get hauling() {
    return this.stance === 'haul';
  }
  /** Harness is in hand, as opposed to still walking round to it. */
  get towing() {
    return this.stance === 'haul' && this.reach >= 1;
  }

  spawn(x: number, z: number, yaw: number, stance: Stance = 'free') {
    this.w.soldiers.place(this.body, x, z, yaw);
    this.body.tag = 1;
    this.body.mode = 'hold';
    this.pos.set(x, this.body.pose.y, z);
    this.vel.set(0, 0, 0);
    this.pushV.set(0, 0, 0);
    this.hp = 100;
    this.stamina = 1;
    this.crouched = false;
    this.dive = this.diveCool = 0;
    this.winded = false;
    this.stance = stance;
    this.cam.yaw = yaw;
    this.cam.pitch = 0;
    this.cam.want = SHOULDER;
    this.cam.cine = null;
    this.cam.collide = this.cam.solidArm = true;
    this.cam.cut();
    this.exposure = 1;
    this.why = '';
    this.stress = 0;
    this.speed = 0;
    this.reach = 1;
  }
  push(x: number, z: number) {
    this.pushV.x += x;
    this.pushV.z += z;
  }

  hurt(n: number, why: Cause, from: THREE.Vector3) {
    if (this.stance === 'dead' || this.invulnerable || this.stance === 'locked' || this.stance === 'cabin') return;
    this.hp -= n;
    this.hurtAt = this.time;
    this.w.shake.add(Math.min(0.6, n / 70));
    this.audio.body('hurt', Math.min(1, 0.4 + n / 60));
    this.stress = 1;
    if (this.hp <= 0) {
      this.hp = 0;
      this.why = why;
      const d = P1.set(this.pos.x - from.x, 0, this.pos.z - from.z);
      const l = d.length() || 1;
      this.stance = 'dead';
      this.w.soldiers.down(this.body, (d.x / l) * 7, 5.5, (d.z / l) * 7 + 2);
      this.onDeath();
    }
  }
  /** Fraction of the body the emitter can see (0 fully covered). */
  look(eye: THREE.Vector3) {
    const h = this.height;
    let open = 0;
    for (const f of [0.93, 0.62, 0.3]) {
      P1.set(this.pos.x, this.pos.y + h * f, this.pos.z);
      P2.copy(eye).sub(P1);
      const l = P2.length();
      P2.divideScalar(l);
      if (this.w.field.ray(P1, P2, Math.min(l - 6, 70), 0.05) >= 0 || this.w.ships.blocks(P1, P2, 30)) continue;
      let hill = false;
      for (let t = 1.2; t < 46; t += 1.1) {
        const y = P1.y + P2.y * t;
        if (y > 9) break;
        if (this.w.terrain.at(P1.x + P2.x * t, P1.z + P2.z * t) > y) {
          hill = true;
          break;
        }
      }
      if (!hill) open++;
    }
    this.exposure = open / 3;
    return this.exposure;
  }

  update(dt: number) {
    this.time += dt;
    const i = this.input,
      p = this.body.pose,
      w = this.w;
    this.diveCool -= dt;
    this.stress = damp(this.stress, this.hp < 45 ? 0.8 : 0.15 + (1 - this.stamina) * 0.5, 0.6, dt);
    if (this.time - this.hurtAt > 4 && this.hp > 0) this.hp = Math.min(100, this.hp + dt * 13);
    if (this.stance === 'dead') {
      this.body.rag?.step(dt, p.ground, (x, y, z) => w.field.dist(x, y, z));
      const r = this.body.rag;
      if (r) {
        this.pos.set(r.x, Math.max(r.y - 0.6, p.ground(r.x, r.z)), r.z);
        p.x = r.x;
        p.z = r.z;
      }
      this.speed = 0;
      return;
    }
    if (this.stance === 'locked' || this.stance === 'cabin') {
      this.speed = damp(this.speed, 0, 8, dt);
      return;
    }
    if (this.stance === 'cannon') {
      this.gunner(dt);
      return;
    }
    if (this.stance === 'arm') {
      this.arming(dt);
      return;
    }
    const mx = (i.held('KeyD', 'ArrowRight') ? 1 : 0) - (i.held('KeyA', 'ArrowLeft') ? 1 : 0),
      mz = (i.held('KeyW', 'ArrowUp') ? 1 : 0) - (i.held('KeyS', 'ArrowDown') ? 1 : 0);
    const haul = this.hauling;
    const mag = Math.hypot(mx, mz) || 1;
    const s = Math.sin(this.cam.yaw),
      c = Math.cos(this.cam.yaw);
    const wx = (c * mx - s * mz) / mag,
      wz = (-s * mx - c * mz) / mag;
    let moving = mx !== 0 || mz !== 0;
    if (i.pressed('KeyC') && !haul) this.crouched = !this.crouched;
    if (this.stamina <= 0.01) this.winded = true;
    if (this.stamina > 0.3) this.winded = false;
    const sprint = i.held('ShiftLeft', 'ShiftRight') && moving && !this.winded && (haul || !this.crouched || mz > 0);
    this.heaving = haul && sprint;
    if (sprint && !haul) this.crouched = false;
    this.stamina = Math.min(1, Math.max(0, this.stamina + dt * (sprint ? (haul ? -0.13 : -0.115) : 0.17)));
    const firing = i.fire && !haul && !sprint && this.dive <= 0;
    this.aimHold = firing ? 0.7 : Math.max(0, this.aimHold - dt);
    const aiming = this.aimHold > 0 && !haul;
    let top = haul ? (this.slow ? (sprint ? 2.4 : 1.55) : sprint ? 2.95 : 1.95) : sprint ? 6.0 : this.crouched ? 2.1 : aiming ? 2.3 : 4.3;
    const water = w.terrain.at(this.pos.x, this.pos.z) < -0.08;
    if (water) top *= 0.86;
    if (haul) {
      const slope = w.terrain.at(this.pos.x + wx, this.pos.z + wz) - this.pos.y;
      top *= Math.min(1.1, Math.max(0.6, 1 - slope * 0.55));
    }
    if (i.pressed('Space') && !haul && this.dive <= 0 && this.diveCool <= 0) {
      this.dive = 0.62;
      this.diveCool = 1.5;
      const dx = moving ? wx : -s,
        dz = moving ? wz : -c;
      this.vel.set(dx * 7.4, 0, dz * 7.4);
      p.yaw = Math.atan2(-dx, -dz);
      this.crouched = true;
      this.audio.body('step1', 0.9, 0.7);
    }
    if (this.dive > 0) {
      this.dive -= dt;
      const k = Math.exp(-2.1 * dt);
      this.vel.x *= k;
      this.vel.z *= k;
      if (this.dive <= 0) {
        w.blasts.soil(this.pos, 0.16);
        this.audio.body('step0', 1, 0.6);
      }
    } else {
      const a = haul ? 3.2 : 9;
      this.vel.x = damp(this.vel.x, moving ? wx * top : 0, a, dt);
      this.vel.z = damp(this.vel.z, moving ? wz * top : 0, a, dt);
    }
    const ox = this.pos.x,
      oz = this.pos.z;
    if (haul && this.reach < 1) {
      this.reach = Math.min(1, this.reach + dt / this.reachT);
      const k = this.reach * this.reach * (3 - 2 * this.reach),
        b = Math.sin(k * Math.PI);
      this.pos.x = this.reachA.x + (this.reachB.x - this.reachA.x) * k + this.reachOut.x * b;
      this.pos.z = this.reachA.z + (this.reachB.z - this.reachA.z) * k + this.reachOut.z * b;
      this.vel.set((this.pos.x - ox) / dt, 0, (this.pos.z - oz) / dt);
      moving = true;
      if (this.reach >= 1) {
        this.vel.set(0, 0, 0);
        this.audio.body('latch', 0.8);
      }
    } else {
      this.pos.x += (this.vel.x + this.pushV.x) * dt;
      this.pos.z += (this.vel.z + this.pushV.z) * dt;
      this.pushV.multiplyScalar(Math.exp(-3.2 * dt));
      const q = { x: this.pos.x, z: this.pos.z };
      w.field.collide(q, this.pos.y, 1.75, 0.36);
      w.ships.collide(q, 0.36);
      this.pos.x = Math.min(95, Math.max(-95, q.x));
      this.pos.z = Math.min(26, q.z);
    }
    this.speed = damp(this.speed, Math.hypot(this.pos.x - ox, this.pos.z - oz) / Math.max(dt, 1e-3), 14, dt);
    p.x = this.pos.x;
    p.z = this.pos.z;
    this.w.soldiers.locomote(this.body, haul ? this.speed : this.speed, dt);
    this.pos.y = p.y;
    const face = aiming ? this.cam.yaw : moving && this.speed > 0.4 ? Math.atan2(-this.vel.x, -this.vel.z) : p.yaw;
    if (this.dive <= 0) p.yaw += turn(p.yaw, face) * Math.min(1, dt * (haul ? 3 : 10));
    const dy = turn(p.yaw, this.cam.yaw);
    p.lookYaw = damp(p.lookYaw, Math.max(-1.1, Math.min(1.1, dy)), 9, dt);
    p.lookPitch = damp(p.lookPitch, this.cam.pitch * 0.8, 9, dt);
    p.travel = 0;
    if (aiming && this.speed > 0.5) p.travel = turn(p.yaw, Math.atan2(-this.vel.x, -this.vel.z));
    p.crouch = damp(p.crouch, this.crouched && !haul ? 1 : 0, 9, dt);
    p.prone = damp(p.prone, this.dive > 0.12 ? 1 : 0, this.dive > 0.12 ? 11 : 6, dt);
    p.aim = damp(p.aim, aiming ? 1 : 0, 12, dt);
    p.haul = damp(p.haul, this.towing ? 1 : 0, 7, dt);
    p.gun = !haul;
    p.cower = damp(p.cower, !haul && this.crouched && this.exposure < 0.1 && w.weapon.charge > 0.9 ? 1 : 0, 7, dt);
    p.flinch = damp(p.flinch, 0, 14, dt);
    p.lean = damp(p.lean, haul ? (this.heaving ? -0.16 : 0) * -1 : 0, 5, dt);
    this.cam.want = haul ? (this.insideShield(8) ? BENEATH : HAULING) : this.crouched ? CROUCHED : SHOULDER;
    this.cam.target.copy(this.pos);
    this.shotT -= dt;
    if (firing && p.aim > 0.8 && this.shotT <= 0) {
      this.shotT = 0.105;
      p.flinch = 0.6;
      this.cam.kick = 0.35;
      this.w.soldiers.hooks.muzzle(this.body);
    }
  }
  private gunner(dt: number) {
    const c = this.w.cannon,
      p = this.body.pose,
      m = this.input.look();
    c.aim(-m.x * 0.0011, -m.y * 0.0011);
    const s = c.seat(P1);
    this.pos.set(s.x, this.w.terrain.at(s.x, s.z), s.z);
    p.x = s.x;
    p.z = s.z;
    p.y = damp(p.y, this.pos.y, 10, dt);
    p.yaw = c.group.rotation.y + c.yaw * 0.6;
    p.speed = damp(p.speed, 0, 9, dt);
    p.breath += dt * 2;
    p.crouch = damp(p.crouch, 0.24, 6, dt);
    p.aim = damp(p.aim, 0, 9, dt);
    p.lookYaw = c.yaw * 0.4;
    p.lookPitch = c.pitch;
    p.gun = false;
    p.grip = damp(p.grip, 1, 9, dt);
    [p.gripR, p.gripL] = c.grips();
    p.lean = damp(p.lean, 0.14 - c.recoil * 0.12, 8, dt);
    this.cam.want = GUNNER;
    this.cam.target.copy(this.pos);
    this.cam.yaw = c.group.rotation.y + c.yaw;
    this.cam.pitch = c.pitch * 0.94 - 0.015;
    this.cam.solidArm = false;
    this.speed = 0;
    this.exposure = 0.2;
  }
  mount() {
    this.stance = 'cannon';
    this.crouched = false;
    this.vel.set(0, 0, 0);
    this.w.cannon.reset();
  }
  dismount(back = true) {
    const p = this.body.pose;
    this.stance = 'free';
    p.grip = 0;
    p.gripL = p.gripR = null;
    p.gun = true;
    p.lean = 0;
    this.cam.solidArm = true;
    if (back) {
      const d = new THREE.Vector3(0.6, 0, 1).applyQuaternion(this.w.cannon.group.quaternion);
      this.vel.set(d.x * 4, 0, d.z * 4);
    }
  }
  grab() {
    const s = this.w.sled,
      h = s.hitch(P1);
    this.stance = 'haul';
    s.attached = true;
    const f = P2.set(-Math.sin(s.yaw), 0, -Math.cos(s.yaw));
    this.reachA.copy(this.pos);
    this.reachB.set(h.x + f.x * 1.0, 0, h.z + f.z * 1.0);
    const rx = -f.z,
      rz = f.x,
      dx = this.pos.x - s.p.x,
      dz = this.pos.z - s.p.z,
      side = dx * rx + dz * rz,
      ahead = dx * f.x + dz * f.z;
    const out = ahead < 1.3 ? Math.max(0, 1.3 - Math.abs(side) * 0.5) * (side < 0 ? -1 : 1) : 0;
    this.reachOut.set(rx * out, 0, rz * out);
    this.reach = 0;
    this.reachT = Math.max(0.22, (Math.hypot(this.reachB.x - this.pos.x, this.reachB.z - this.pos.z) + Math.abs(out)) / 4.4);
    this.vel.set(0, 0, 0);
    this.crouched = false;
  }
  /** A snagged load holds the hauler back at the end of the strap. */
  tether(x: number, z: number, L: number) {
    const dx = this.pos.x - x,
      dz = this.pos.z - z,
      d = Math.hypot(dx, dz);
    if (d <= L) return;
    const p = this.body.pose;
    this.pos.x = x + (dx / d) * L;
    this.pos.z = z + (dz / d) * L;
    p.x = this.pos.x;
    p.z = this.pos.z;
    this.vel.multiplyScalar(0.5);
  }
  drop() {
    this.stance = 'free';
    this.w.sled.attached = false;
    this.body.pose.gun = true;
    this.audio.body('latch', 0.6, 0.8);
  }
  /** Strap ends sit in the fists. */
  hands(): [THREE.Vector3, THREE.Vector3] {
    const r = this.w.soldiers.rig,
      J = r.J;
    const S = Math.sin(0.6109),
      C = Math.cos(0.6109);
    r.point(B.handR, J[B.handR][0] + S * 0.09, J[B.handR][1] - C * 0.09, J[B.handR][2], this.handR);
    r.point(B.handL, J[B.handL][0] - S * 0.09, J[B.handL][1] - C * 0.09, J[B.handL][2], this.handL);
    return [this.handR, this.handL];
  }
  private arming(dt: number) {
    const s = this.w.sled,
      p = this.body.pose;
    const a = P1.set(0.72, 0, 0.42).applyMatrix4(s.group.matrixWorld);
    this.pos.set(damp(this.pos.x, a.x, 5, dt), 0, damp(this.pos.z, a.z, 5, dt));
    this.pos.y = this.w.terrain.at(this.pos.x, this.pos.z);
    p.x = this.pos.x;
    p.z = this.pos.z;
    p.y = damp(p.y, this.pos.y, 8, dt);
    p.yaw += turn(p.yaw, s.yaw + Math.PI / 2) * Math.min(1, dt * 6);
    p.speed = damp(p.speed, 0, 8, dt);
    p.breath += dt * 2.4;
    p.crouch = damp(p.crouch, 0.75, 6, dt);
    p.haul = damp(p.haul, 0, 8, dt);
    p.gun = false;
    p.lookPitch = -0.35;
    p.lookYaw = 0;
    p.grip = damp(p.grip, 1, 5, dt);
    const h = new THREE.Vector3(0.05, 1.4, 0.36).applyMatrix4(s.group.matrixWorld),
      k = new THREE.Vector3(0.2, 1.2, 0.18).applyMatrix4(s.group.matrixWorld);
    const f = new THREE.Vector3(-1, -0.25, 0).transformDirection(s.group.matrixWorld),
      b = new THREE.Vector3(0, 0, 1).transformDirection(s.group.matrixWorld);
    p.gripR = { p: [h.x, h.y, h.z], hand: [f.x, f.y, f.z], bar: [b.x, b.y, b.z] };
    p.gripL = { p: [k.x, k.y, k.z], hand: [f.x, f.y - 0.3, f.z], bar: [b.x, b.y, b.z] };
    this.speed = 0;
  }
  get sheltered() {
    return this.exposure < 0.01;
  }
  insideShield(inset = 0) {
    return Shield.inside(P1.set(this.pos.x, this.pos.y + 1, this.pos.z), inset);
  }
}
