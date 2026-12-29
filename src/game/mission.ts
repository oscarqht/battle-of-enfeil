import * as THREE from 'three';
import type { Craft } from '../actors/ships';
import type { Soldier } from '../actors/soldiers';
import type { Audio } from '../audio/engine';
import type { RadioLine } from '../audio/radio';
import { COOL, FIRE } from '../fx/blast';
import { SIDE, SPECIAL } from '../fx/bolts';
import { Shield } from '../fx/shield';
import { FOG, G } from '../render/globals';
import { INLAND, LANDING, RETALIATION, RIDGE_Z, SHIELD_GROUND, SHIELD_Z, SLED_START, WEAPON_Z } from '../world/layout';
import { ridgeLine } from '../world/terrain';
import { CABIN, type CameraRig } from './camera';
import { DISCHARGE, FLAK, type Director, type Volley } from './director';
import type { Hud } from './hud';
import type { Key } from './i18n';
import type { Input } from './input';
import type { Player } from './player';
import type { World } from './world';

export type Phase = 'title' | 'drop' | 'advance' | 'strike' | 'cannon' | 'haul' | 'breach' | 'under' | 'ending' | 'end';
export const CHECKPOINTS = ['drop', 'advance', 'strike', 'cannon', 'haul', 'haul2', 'under'] as const;
export type Checkpoint = (typeof CHECKPOINTS)[number];

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ss = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Smooth interpolation through (time, value) keys. */
function track(k: [number, number][], t: number) {
  if (t <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++)
    if (t < k[i][0]) {
      const a = k[Math.max(0, i - 2)],
        b = k[i - 1],
        c = k[i],
        d = k[Math.min(k.length - 1, i + 1)];
      const h = c[0] - b[0],
        u = (t - b[0]) / h;
      const m1 = i > 1 ? ((c[1] - a[1]) / (c[0] - a[0])) * h : c[1] - b[1],
        m2 = d !== c ? ((d[1] - b[1]) / (d[0] - b[0])) * h : 0;
      const u2 = u * u,
        u3 = u2 * u;
      return (2 * u3 - 3 * u2 + 1) * b[1] + (u3 - 2 * u2 + u) * m1 + (3 * u2 - 2 * u3) * c[1] + (u3 - u2) * m2;
    }
  return k[k.length - 1][1];
}

const LAND_T = 46.5;
const IMPACT = 9.7, DESCENT = 2.7;
const ALT: [number, number][] = [
  [0, 1500],
  [10, 1430],
  [20, 1000],
  [28, 520],
  [33, 330],
  [38, 168],
  [42, 58],
  [45, 8],
  [LAND_T, 0],
];
const RUN: [number, number][] = [
  [0, 1500],
  [10, 1320],
  [20, 900],
  [28, 560],
  [33, 360],
  [38, 186],
  [42, 78],
  [45, 21],
  [LAND_T, LANDING.z],
];
/** The final shot straight down at an intruder. */
const EXECUTE: Volley = { rate: 0, speed: 520, length: 5, radius: 0.18, wide: 1.6, deep: 1.6 };
const BARS = [-6.6, -5.08, -3.56, -2.04, -0.52, 1.0, 2.52];

export class Mission {
  phase: Phase = 'title';
  t = 0;
  checkpoint: Checkpoint = 'drop';
  retries = 0;
  clock = 0;
  readonly craft: { c: Craft | null } = { c: null };
  private crew: { s: Soldier; x: number; z: number; bar: number }[] = [];
  private done = new Set<string>();
  private bolt: { p: THREE.Vector3; d: THREE.Vector3; remaining: number; shield: boolean; open: boolean; origin: THREE.Vector3 } | null = null;
  private lastShot: { at: THREE.Vector3; time: number } | null = null;
  private counterHit = 0;
  private ionTime = 0;
  private breakTo = 0;
  private breakHold = 0;
  private armT = 0;
  private arcs: { p: THREE.Vector3; t: number }[] = [];
  private arcWait = 3;
  private overload = 0;
  private trackAcc = 0;
  private wash = 0;
  shots = 0;
  onEnd: () => void = () => {};
  private craftDoomed = false;
  private flash = 0;
  /** Strength of the entry fire licking round the nose. */
  private plasma = 0;
  /** Seconds until the next follow-up craft. */
  private wave = 0;
  private lastHint = '';
  constructor(
    private w: World,
    private player: Player,
    private cam: CameraRig,
    private dir: Director,
    private hud: Hud,
    private audio: Audio,
    private input: Input,
  ) {
    dir.onWreck = (p) => {
      if (this.phase === 'drop' || this.phase === 'ending' || this.phase === 'end') return;
      const x = player.pos.x - p.x,
        z = player.pos.z - p.z,
        d = Math.hypot(x, Math.max(0, p.y - player.pos.y - 3), z) || 1;
      const k = 1 - d / 14;
      if (k <= 0) return;
      player.push((x / d) * 9 * k, (z / d) * 9 * k);
      player.hurt(k * 115, 'craft', p);
    };
  }

  /** Run f once when the phase clock passes t. */
  private once(id: string, t: number, f: () => void) {
    if (this.t >= t && !this.done.has(id)) {
      this.done.add(id);
      f();
    }
  }
  /** Put a radio line on the air once the phase clock passes t; each line has its own key in the text table. */
  private say(t: number, who: Key, line: RadioLine) {
    this.once(line, t, () => this.hud.radio(who, line));
  }
  private go(p: Phase) {
    this.phase = p;
    this.player.slow = false;
    this.t = 0;
    this.done.clear();
    this.hud.prompt(null);
    this.hud.warning(null);
  }

  /** Return the battlefield to a known state, then enter the requested checkpoint. */
  start(cp: Checkpoint) {
    const w = this.w;
    this.checkpoint = cp;
    this.player.body.rag = null;
    w.soldiers.clear(0);
    const floor = (x: number, z: number) => Math.max(w.terrain.at(x, z), -0.32);
    for (const s of w.soldiers.all) s.pose.ground = floor;
    w.ships.clear();
    w.particles.reset();
    w.lights.clear();
    w.blasts.reset();
    w.bolts.clear();
    w.shield.reset();
    w.weapon.reset();
    w.portSmoke.reset();
    w.smoke.reset();
    w.breaker.reset();
    w.warhead.hide();
    this.audio.resetStrike();
    this.hud.flash(0);
    w.shake.reset();
    w.ground.clear(w.pipe.renderer);
    this.dir.reset();
    this.hud.clearRadio();
    this.hud.gunner(false);
    this.hud.marker(null, w.cam);
    this.bolt = this.lastShot = null;
    this.shots = this.counterHit = this.ionTime = 0;
    w.terrain.retaliation.w = 0;
    this.arcs = [];
    this.breakTo = this.breakHold = this.armT = this.overload = 0;
    this.craftDoomed = false;
    this.flash = 0;
    this.crew = [];
    this.craft.c = null;
    G.uFlash.value.set(0, 0, 0);
    G.uOrbit.value = 0;
    G.uRain.value = 1;
    G.uMist.value = 1;
    G.uFogDensity.value = FOG.haze;
    G.uFogBank.value = FOG.bank;
    G.uSkyGlow.value.setRGB(0.27, 0.262, 0.33);
    G.uWet.value = 1;
    const P = w.pipe.post;
    P.uStrike.value = P.uWhite.value = P.uFadeOut.value = P.uHurt.value = P.uGlitch.value = P.uCold.value = 0;
    P.uLens.value = 1;
    w.terrain.group.visible = w.field.group.visible = w.weapon.group.visible = true;
    w.sled.place(SLED_START.x, SLED_START.z, 0.25);
    w.soldiers.advancing = true;
    w.soldiers.front = -110;
    w.soldiers.target = 0;
    w.soldiers.spawnZ = [22, 40];
    w.sled.group.visible = true;
    this.player.invulnerable = false;
    this.hud.show(true);
    this.scars(cp);
    if (cp === 'drop') this.enterDrop();
    else if (cp === 'advance') this.enterAdvance(true);
    else if (cp === 'strike') this.enterStrike(true);
    else if (cp === 'cannon') this.enterCannon(true);
    else if (cp === 'haul') this.enterHaul(true, false);
    else if (cp === 'haul2') this.enterHaul(true, true);
    else this.enterUnder(true);
  }
  /** Old damage already on the field, heavier the later the checkpoint. */
  private scars(cp: Checkpoint) {
    const n = 10 + CHECKPOINTS.indexOf(cp) * 6;
    for (let i = 0; i < n; i++) {
      const x = rnd(-90, 90),
        z = rnd(-240, 10),
        a = rnd(-0.4, 0.4);
      for (let k = 0; k < 9; k++) this.w.ground.stamp(x + Math.cos(a) * k * 2.2, z + Math.sin(a) * k * 2.2, rnd(1.1, 1.7), 0, 0.85);
    }
  }

  // ------------------------------------------------------------ descent
  private enterDrop() {
    const w = this.w;
    this.go('drop');
    G.uOrbit.value = 1;
    w.terrain.group.visible = w.field.group.visible = w.weapon.group.visible = false;
    w.sled.group.visible = false;
    const c = w.ships.spawn()!;
    c.near = true;
    this.craft.c = c;
    this.player.spawn(0, 0, 0, 'cabin');
    this.hud.objective(null);
    this.hud.vitals(100, 1, 'none');
    this.plasma = 0;
    w.pipe.post.uLens.value = 0;
    let i = 1;
    for (const side of [-1, 1])
      BARS.forEach((bar, k) => {
        if (side > 0 && k > 1 && k < 5) return;
        const s = w.soldiers.all[i++];
        w.soldiers.place(s, 0, 0, 0);
        s.mode = 'hold';
        this.crew.push({ s, x: side * 1.15, z: bar + 0.27, bar });
      });
    this.crew.push({ s: this.player.body, x: 1.12, z: -3.56 + 0.27, bar: -3.56 });
    for (let k = 0; k < 17; k++) {
      const o = w.ships.spawn();
      if (!o) break;
      const row = Math.floor(k / 2) + 1,
        sd = k % 2 ? 1 : -1;
      o.from.set(sd * (30 + row * 16 + rnd(-4, 4)), rnd(-16, 18) - row * 3, -row * 30 + rnd(-6, 6) + 44);
      o.seed = k;
    }
    this.shipPath(0);
    this.audio.mix.engine = 0.6;
    // cabin practicals: two red strips and the window glow, carried by the craft
    const lamp = (x: number, y: number, z: number, col: THREE.Color, r: number, f: () => number) => {
      const p = V();
      w.lights.steady(p, col, r, () => {
        if (this.phase !== 'drop' || this.craft.c !== c) return -1;
        p.set(x, y, z).applyQuaternion(c.q).add(c.p);
        return f();
      });
    };
    const red = new THREE.Color(1, 0.17, 0.07),
      pale = new THREE.Color(0.62, 0.74, 1);
    lamp(0.2, 3.5, -4.6, red, 0.5, () => 9 * (1 + w.ships.inner.value));
    lamp(-0.2, 3.5, -0.4, red, 0.5, () => 7 * (1 + w.ships.inner.value));
    lamp(0, 3.1, -7.3, pale, 0.9, () => (this.t < 26 ? 9 : 16));
    // what the entry fire outside throws in through the view slit
    lamp(0, 3.3, -7.2, FIRE, 0.8, () => this.plasma * (20 + 9 * Math.sin(this.t * 31) * Math.sin(this.t * 17.3)));
    lamp(-1.2, 1.5, 3.7, pale, 0.4, () => 2);
  }
  private shipPath(t: number) {
    const c = this.craft.c!;
    const y = track(ALT, t) + this.w.terrain.at(LANDING.x, LANDING.z) - 0.05,
      z = track(RUN, t);
    const turb = ss(12, 17, t) * (1 - ss(25, 29, t)) * 1.0 + ss(28, 34, t) * 0.45 * (1 - ss(45, 46.4, t));
    const n = (f: number, s: number) => Math.sin(t * f + s) * 0.6 + Math.sin(t * f * 2.1 + s * 2.7) * 0.4;
    const dive = -0.1 * ss(9, 13, t) * (1 - ss(38, 43, t)),
      flare = 0.17 * ss(41, 44, t) * (1 - ss(45, 46.4, t));
    c.p.set(n(0.5, 1) * 1.2 * (1 - ss(43, 46, t)), y + n(2.3, 4) * 0.35 * turb, z);
    c.q.setFromEuler(
      new THREE.Euler(
        dive + flare + n(3.1, 2) * 0.018 * turb,
        n(0.6, 5) * 0.03 * (1 - ss(43, 46, t)),
        n(1.1, 3) * 0.045 * turb + n(4.7, 6) * 0.014 * turb,
        'YXZ',
      ),
    );
    c.thrust = t < 11 ? 0.55 : t < 40 ? 0.35 : 1.25;
    if (t >= LAND_T) c.thrust = Math.max(0, 0.4 - (t - LAND_T));
    for (const o of this.w.ships.list)
      if (o.active && o !== c && o.mode === 'script') {
        o.p.set(c.p.x + o.from.x * (1 + ss(20, 40, t) * 0.7), y + o.from.y + n(0.7, o.seed) * 1.5 + ss(30, 44, t) * 14, z + o.from.z);
        o.q.setFromEuler(new THREE.Euler(dive + n(0.8, o.seed) * 0.02, n(0.5, o.seed + 2) * 0.05, n(0.6, o.seed + 4) * 0.06, 'YXZ'));
        o.thrust = c.thrust;
      }
  }
  private cabin(dt: number, t: number) {
    const m = new THREE.Matrix4().compose(this.craft.c!.p, this.craft.c!.q, V(1, 1, 1));
    const e = new THREE.Euler().setFromQuaternion(this.craft.c!.q, 'YXZ');
    for (const k of this.crew) {
      const p = k.s.pose;
      const o = V(k.x, 1.045, k.z).applyMatrix4(m);
      p.x = o.x;
      p.y = o.y;
      p.z = o.z;
      p.ground = () => o.y;
      p.yaw = e.y;
      p.lean = -e.x * 0.5 + 0.03;
      p.breath += dt * 1.7;
      p.crouch = 0.1 + this.w.shake.rumble * 0.06 + Math.sin(t * 2.6 + k.z) * 0.02;
      const g = V(Math.sign(k.x) * 1.62, 2.32 + ((k.bar * 7) % 1) * 0.12, k.bar).applyMatrix4(m),
        up = V(0, 1, 0).transformDirection(m);
      const grip = {
        p: [g.x, g.y, g.z] as [number, number, number],
        hand: [Math.sign(k.x) * 0.55, 0.05, -0.85] as [number, number, number],
        bar: [up.x, up.y, up.z] as [number, number, number],
      };
      p.grip = 1;
      if (k.x > 0) {
        p.gripR = grip;
        p.gripL = null;
      } else {
        p.gripL = grip;
        p.gripR = null;
      }
      p.lookYaw = k.s === this.player.body ? 0 : Math.sin(t * 0.3 + k.z * 2) * 0.3;
      p.gun = true;
    }
    const b = this.crew[this.crew.length - 1];
    const o = V(b.x, 1.045, b.z).applyMatrix4(m);
    this.player.pos.copy(o);
    this.cam.target.copy(o);
  }

  private updateDrop(dt: number) {
    const w = this.w,
      t = this.t,
      c = this.craft.c!;
    if (t < LAND_T) this.shipPath(t);
    this.cabin(dt, t);
    G.uOrbit.value = 1 - ss(12, 24, t);
    const seen = t > 26.2;
    w.terrain.group.visible = w.field.group.visible = w.weapon.group.visible = seen;
    const y = c.p.y;
    G.uFogDensity.value = FOG.haze + 0.055 * ss(600, 520, y) * ss(330, 420, y);
    G.uRain.value = ss(26, 30, t);
    G.uWet.value = 0.1 + 0.9 * ss(38.6, 45, t); // everything aboard is dry until the hatch opens
    w.shake.rumble = 0.15 + ss(11, 15, t) * (1 - ss(24, 28, t)) * 1.5 + ss(28, 33, t) * 0.5;
    this.audio.mix.engine = 0.7 + 0.3 * ss(9, 12, t);
    this.audio.mix.rain = ss(28, 32, t) * 0.5;
    if (t < 9.2) {
      // exterior: the fleet against the limb, then the lead craft
      const k = t / 9.2,
        e = k * k * (3 - 2 * k);
      this.cam.cine = {
        p: c.p.clone().add(V(-54 + e * 27, 31 - e * 13, 76 - e * 35)),
        look: c.p.clone().add(V(10 - e * 7, -7 + e * 4, -34 + e * 20)),
        fov: 44 - e * 4,
        roll: 0.1 * (1 - e),
      };
    } else {
      this.once('cut', 9.2, () => {
        this.cam.cine = null;
        this.cam.collide = false;
        this.cam.yaw = 0;
        this.cam.pitch = 0.02;
        this.cam.want = CABIN;
        this.cam.cut();
      });
      const m = this.input.look();
      this.cam.turn(m.x * 0.0018, m.y * 0.0016);
      this.cam.yaw = clamp(this.cam.yaw, -1.5, 1.5);
      this.cam.pitch = clamp(this.cam.pitch, -0.5, 0.5);
    }
    // entry fire licking up round the nose, outside the hull: from in here it shows only through the view slit
    const pl = (this.plasma = ss(13, 16, t) * (1 - ss(23, 26, t)));
    if (pl > 0.05) {
      const m = new THREE.Matrix4().compose(c.p, c.q, V(1, 1, 1));
      for (let i = 0; i < 4; i++)
        if (Math.random() < pl * dt * 60) {
          const p = V(rnd(-4, 4), rnd(0.8, 3.4), rnd(-12.5, -9.6)).applyMatrix4(m);
          w.particles.puff(
            'fire',
            p,
            c.vel
              .clone()
              .multiplyScalar(0.84)
              .add(V(rnd(-3, 3), rnd(-1, 4), rnd(-2, 2))),
            rnd(0.35, 0.8),
            rnd(0.8, 1.5),
            rnd(2.2, 3.6),
            {
              drag: 0.05,
              heat: 1.05 * pl,
              alpha: 0.6,
            },
          );
          w.particles.spark(
            p,
            c.vel
              .clone()
              .multiplyScalar(0.5)
              .add(V(rnd(-5, 5), rnd(-2, 8), rnd(-4, 4))),
            rnd(0.2, 0.45),
            12,
            0.03,
            0,
          );
        }
    }
    w.ships.inner.value = Math.sin(t * 9) * 0.25 + (t > 34 ? 0.9 * (Math.sin(t * 6.6) > 0 ? 1 : 0) : 0);
    this.audio.mix.alarm = t > 40 && t < LAND_T ? 1 : 0;
    if (t > 26 && t < 34 && Math.random() < dt * 0.9) {
      this.flash = 1.2;
      G.uFlashDir.value.set(rnd(-1, 1), 0.5, -0.6).normalize();
      this.audio.body('thunder', 0.5, rnd(0.8, 1.2));
    }
    this.say(0.8, 'lead', 'r1');
    this.say(4.6, 'lead', 'r2');
    this.say(10.4, 'lead', 'r3');
    this.say(26.4, 'lead', 'r4');
    this.say(33.6, 'lead', 'r5');
    this.say(38.2, 'lead', 'r6');
    // the weapon finds the fleet
    if (t > 30 && t < LAND_T) this.airShots(t, dt);
    if (t > 38) c.ramp = Math.min(0.62, c.ramp + dt * 0.4);
    this.once('down', LAND_T, () => {
      this.audio.body('thud', 1);
      this.audio.body('clank', 0.6);
      w.shake.add(0.85);
      w.ships.onWash(c, 3);
      c.mode = 'ground';
      c.t = 0.36;
      c.unloaded = true;
    });
    if (t > LAND_T) {
      w.shake.rumble = 0;
    }
    this.once('go', LAND_T + 1.15, () => this.enterAdvance(false));
    if (t > 11 && t < 24) this.hud.prompt(null);
  }
  /** Fire raking the fleet on the way in, two or three ports at a time; five of the passes each bring a craft down. */
  private airShots(t: number, dt: number) {
    const w = this.w,
      me = this.craft.c!;
    // port, start, length, the aim point moving from one offset to another relative to the player's craft, and the side it takes a craft on
    const S: [number, number, number, [number, number], [number, number], number][] = [
      [3, 30.6, 1.5, [-90, -30], [-28, 4], 0],
      [5, 31.3, 1.6, [130, 30], [48, 10], 0],
      [4, 33.2, 1.5, [110, -6], [40, 2], 1],
      [3, 34.2, 1.6, [-140, 20], [-52, -6], 0],
      [5, 35.6, 1.7, [-70, 26], [-28, 12], 0],
      [4, 36.6, 1.6, [96, -16], [36, 8], 0],
      [3, 38, 1.5, [-120, 6], [-46, 0], -1],
      [5, 39.2, 1.7, [84, 28], [32, 14], 0],
      [4, 40.4, 1.6, [70, -14], [44, 4], 1],
      [3, 41.6, 1.8, [-64, -12], [-28, 8], 0],
      [5, 42.8, 1.6, [-110, 18], [-50, 2], -1],
      [4, 44.4, 1.6, [74, 10], [30, -2], 1],
    ];
    S.forEach(([port, t0, d, a, z, side], i) => {
      const u = (t - t0) / d;
      if (u < 0) return;
      const from = w.weapon.ports[port].at,
        aim = V(me.p.x + a[0] + (z[0] - a[0]) * u, me.p.y + a[1] + (z[1] - a[1]) * u, me.p.z);
      if (side && !this.done.has(`kill${i}`)) {
        const o = w.ships.list.find((s) => s.active && !s.burnt && s !== me && s.mode === 'script' && s.from.x * side > 20);
        if (o) {
          if (u > 0.3 && u < 1.2) aim.lerp(V(o.p.x, o.p.y + 2.4, o.p.z), ss(0.3, 0.55, u));
          if (t > t0 + d * 0.5 + from.distanceTo(o.p) / FLAK.speed)
            this.once(`kill${i}`, 0, () => {
              this.dir.wreck(o);
              w.shake.add(side > 0 ? 0.5 : 0.35);
            });
        }
      }
      // the whole fleet moves on while the bolts are under way
      if (u <= 1) this.dir.volley(SIDE, port, aim.addScaledVector(me.vel, from.distanceTo(aim) / FLAK.speed), FLAK, dt);
    });
  }

  // ------------------------------------------------------------ beach
  private enterAdvance(fresh: boolean) {
    const w = this.w;
    this.go('advance');
    this.checkpoint = 'advance';
    G.uOrbit.value = 0;
    w.shake.rumble = 0;
    this.audio.mix.alarm = 0;
    this.audio.mix.engine = 0.12;
    const ground = (x: number, z: number) => Math.max(w.terrain.at(x, z), -0.32, w.ships.floor(x, z));
    w.sled.group.visible = true;
    w.ships.inner.value = 0;
    if (fresh) {
      const c = w.ships.spawn()!;
      c.p.set(LANDING.x, w.terrain.at(LANDING.x, LANDING.z) - 0.05, LANDING.z);
      c.q.identity();
      c.mode = 'ground';
      c.t = 1;
      c.ramp = 1;
      c.unloaded = true;
      c.thrust = 0;
      c.near = true;
      this.craft.c = c;
      this.player.spawn(0.6, 3.2, 0);
      w.soldiers.spawnWave(13, () => [rnd(-8, 8), rnd(-9, 3)]);
    } else {
      for (const k of this.crew) {
        const p = k.s.pose;
        p.ground = ground;
        p.grip = 0;
        p.gripL = p.gripR = null;
        p.lean = 0;
        if (k.s !== this.player.body) {
          k.s.mode = 'advance';
          k.s.lane = k.x * 5;
          k.s.tx = k.x * 1.2;
          k.s.tz = 0;
          k.s.timer = 1;
          k.s.pace = 4.6;
        }
      }
      const pl = this.player;
      pl.stance = 'free';
      pl.pos.y = pl.body.pose.y;
      this.cam.collide = this.cam.solidArm = true;
      for (const o of w.ships.list)
        if (o.active && o !== this.craft.c && o.mode === 'script') {
          const x = (o.p.x > 0 ? 1 : -1) * rnd(100, 150),
            z = rnd(0, 20);
          if (Math.random() < 0.55 || !w.ships.clearAt(x, z)) o.mode = 'leave';
          else {
            o.mode = 'land';
            o.from.copy(o.p);
            o.t = 0;
            o.dur = rnd(4, 8);
            o.yaw = 0;
            o.to.set(x, w.terrain.at(x, z) - 0.05, z);
            o.onLand = (q) => this.unload(q, 5);
            o.armour = rnd(40, 170);
          }
        }
    }
    for (const s of w.soldiers.all) s.pose.ground = ground;
    for (const [x, z, d] of [
      [-25, 12, 3.4],
      [27, 9, 5.2],
      [-50, 6, 7.5],
      [53, 14, 9],
      [-78, 12, 12],
    ] as const) {
      const c = w.ships.land(x, z, d, rnd(-0.12, 0.12), (c) => this.unload(c, 6));
      if (c) c.armour = d < 6 ? Infinity : rnd(20, 60);
    }
    this.wave = 2;
    w.soldiers.target = 52;
    this.dir.active = true;
    this.dir.cool = fresh ? 4.2 : 4.4;
    this.dir.coolRange = [4.4, 6];
    this.dir.chargeTime = 2.3;
    this.dir.harass = 1;
    this.hud.objective('o_beach', 'o_beach2');
  }
  private unload(c: Craft, n: number) {
    const f = V(0, 0, -1).applyQuaternion(c.q);
    this.w.soldiers.spawnWave(n, () => [c.p.x + f.x * rnd(8, 12) + rnd(-1.6, 1.6), c.p.z + f.z * rnd(8, 12)]);
    this.audio.at('clank', c.p, 0.6);
  }

  /** Follow-up craft keep coming down on both sides of the way inland, ahead of the player so he sees it. Okimora gets most of them before they land. */
  private reinforce(dt: number, every: number) {
    const w = this.w,
      p = this.player.pos;
    this.wave -= dt;
    if (this.wave > 0) return;
    this.wave = every * rnd(0.6, 1.4);
    if (w.ships.list.filter((s) => s.active && s.mode === 'land').length > 5) return;
    const doomed = Math.random() < 0.65,
      ashore = RIDGE_Z + 24;
    for (let i = 0; i < 24; i++) {
      const z = doomed
          ? Math.max(INLAND, p.z - rnd(110, 190))
          : p.z > ashore + 10
            ? Math.min(20, Math.max(ashore, p.z - rnd(30, 140)))
            : rnd(ashore, 14),
        x = (Math.random() < 0.5 ? -1 : 1) * rnd(36, Math.random() < 0.8 ? Math.max(48, (p.z - z) * 0.72) : 130);
      if (!w.ships.clearAt(x, z) || (!doomed && !w.field.clear(x, z, 12))) continue;
      const c = w.ships.land(x, z, rnd(7.5, 10.5), rnd(-0.12, 0.12), (q) => this.unload(q, 5));
      if (!c) return;
      if (doomed) c.from.set(x * rnd(0.9, 1.5), rnd(210, 280), z + rnd(40, 120));
      else c.from.set(x + rnd(-60, 60), rnd(150, 230), z + rnd(140, 240));
      c.p.copy(c.from);
      c.armour = doomed ? rnd(14, 46) : Infinity;
      return;
    }
  }

  private updateAdvance(dt: number) {
    const w = this.w,
      p = this.player.pos;
    this.say(0.3, 'lead', 'a1');
    if (this.t > 0.6 && this.t < 5 && !this.input.held('ShiftLeft', 'ShiftRight')) this.hud.prompt('Shift', 'p_sprint');
    else this.hud.prompt(null);
    this.say(5.4, 'lead', 'a2');
    this.say(22, 'lead', 'a3');
    this.say(44, 'lead', 'a4');
    const c = this.craft.c;
    if (c && !this.craftDoomed && this.dir.state === 'charge' && this.dir.sweeps === 0 && p.distanceTo(c.p) > 15) this.craftDoomed = true;
    if (this.craftDoomed && c && !c.burnt && this.dir.state === 'sweep' && this.dir.sweeps === 0) {
      this.dir.strafe(c, dt);
      if (this.dir.t > 1.3) this.dir.wreck(c);
    }
    if (this.craftDoomed && c?.burnt) this.say(0, 'lead', 'a5');
    this.reinforce(dt, 2.3);
    const gz = ridgeLine(4) + 3.4,
      goal = V(4, w.terrain.at(4, gz) + 1.2, gz);
    this.hud.marker(goal, w.cam, Math.hypot(p.x - goal.x, p.z - goal.z));
    if (p.z < ridgeLine(p.x) + 8.5) this.enterStrike(false);
  }

  // ------------------------------------------------------------ orbital strike
  private enterStrike(fresh: boolean) {
    const w = this.w;
    this.go('strike');
    this.checkpoint = 'strike';
    if (fresh) {
      this.player.spawn(5, ridgeLine(5) + 5.5, 0);
      w.soldiers.spawnWave(34, () => [rnd(-46, 46), rnd(RIDGE_Z + 5, RIDGE_Z + 26)]);
    }
    w.soldiers.front = RIDGE_Z - 2;
    w.soldiers.target = 46;
    this.hud.objective(null);
    this.dir.active = false;
    this.dir.harass = 0.5;
    this.hud.marker(null, w.cam);
    this.hud.objective('o_trench', 'o_trench2');
  }
  /** Blinding for a few tenths of a second, then a glow dim enough to show the shield and the fire on it. */
  private glare(p: THREE.Vector3, c: THREE.Color, k: number, radius: number) {
    const t0 = G.uTime.value;
    this.w.lights.steady(p.clone(), c, radius, () => {
      const t = G.uTime.value - t0;
      return t > 4 ? -1 : k * (2.6e6 * Math.exp(-9 * t) + 1.2e4 * (1 - t / 4));
    });
  }
  private nuke(p: THREE.Vector3) {
    const w = this.w,
      out = V(p.x, 0, p.z - WEAPON_Z).normalize();
    this.flash = 8;
    G.uFlashDir.value.copy(p).sub(w.cam.position).normalize();
    this.glare(p, new THREE.Color(1, 0.85, 0.31), 1.65, 44);
    w.shield.hit(p, 6, 5, 1);
    this.audio.orbitalStrike();
    w.shake.add(0.76);
    w.particles.puff('glow', p, V(), 1.7, 30, 110, { heat: 27 });
    for (let i = 0; i < 112; i++) {
      const d = V(rnd(-1, 1), rnd(-1, 1), rnd(0.05, 0.82)).normalize();
      w.particles.spark(p, d.multiplyScalar(rnd(55, 132)), rnd(1.5, 4.2), 25, rnd(0.09, 0.24), 1);
    }
    // the fireball splashes off the wall instead of passing through it
    for (let i = 0; i < 34; i++) {
      const a = rnd(0, 6.28),
        r = rnd(3, 19),
        u = Math.cos(a),
        v = Math.sin(a);
      w.particles.puff(
        'fire',
        p.clone().add(V(out.z * u * r + out.x * 6, v * r, -out.x * u * r + out.z * 6)),
        V(out.z * u * rnd(8, 30) + out.x * rnd(6, 26), v * 16 + rnd(4, 18), -out.x * u * rnd(8, 30) + out.z * rnd(6, 26)),
        rnd(3.2, 6.5),
        rnd(9, 15),
        rnd(24, 44),
        { drag: 0.7, lift: 1.4, heat: rnd(1.3, 1.8), alpha: 0.92 },
      );
    }
    for (let i = 0; i < 12; i++)
      w.particles.puff(
        'smoke',
        p.clone().add(V(rnd(-22, 22), rnd(0, 34), rnd(-22, 22))),
        V(rnd(-5, 5), rnd(9, 20), rnd(-5, 5)),
        rnd(7, 11),
        rnd(12, 20),
        rnd(32, 54),
        { drag: 0.25, lift: 0.3, alpha: 0.6, delay: rnd(0.8, 3) },
      );
  }
  private shockRing(r0: number) {
    for (let i = 0; i < 64; i++) {
      const a = (i / 64) * 6.283;
      const x = Math.sin(a) * r0,
        z = WEAPON_Z + Math.cos(a) * r0;
      if (z < WEAPON_Z - 20 && i % 2) continue;
      this.w.particles.puff(
        'steam',
        V(x, this.w.terrain.at(x, z) + 2, z),
        V(Math.sin(a) * 105, 5, Math.cos(a) * 105),
        rnd(2.6, 3.8),
        5,
        rnd(16, 24),
        { drag: 0.55, alpha: 0.55 },
      );
    }
  }
  private updateStrike(dt: number) {
    const w = this.w, t = this.t, age = t - IMPACT;
    if (t < 5 || t > 19) this.reinforce(dt, 3.6);
    this.say(0.4, 'lead', 's1');
    if (t > 2.4 && t < 9 && !this.player.crouched) this.hud.prompt('C', 'p_down');
    else this.hud.prompt(null);
    this.hud.warning(age < 0 ? 'w_strike' : null, clamp(t / IMPACT));
    // Only help an idle, forward-facing camera. Looking away never avoids the flash.
    if (t > 5 && this.player.steered) this.done.add('looking');
    if (t > 5.4 && t < 13 && !this.done.has('looking') && Math.cos(this.cam.yaw) > 0.88) {
      this.cam.pitch += ((age < 0 ? 0.64 : 0.46) - this.cam.pitch) * Math.min(1, dt * 1.65);
    }
    if (age >= -DESCENT && age < 0) w.warhead.approach(-age / DESCENT, dt);
    this.once('impact', IMPACT, () => {
      w.warhead.hide();
      this.hud.objective('o_wave');
      this.nuke(w.warhead.target);
      this.shockRing(SHIELD_GROUND + 6);
    });
    if (age >= 0) {
      const f = 1 - ss(0.24, 1.32, age);
      w.pipe.post.uStrike.value = f;
      this.hud.flash(f);
      w.shield.u.uNuke.value = age < 8.3 ? clamp(age / 7.5) * 1.25 : 0;
      G.uRain.value = 0.08 + 0.92 * ss(13, 17, t);
      this.audio.mix.muffle = ss(0.08, 0.28, age) * (1 - ss(1.65, 3.7, age));
      this.audio.mix.music *= 1 - 0.96 * this.audio.mix.muffle;
    }
    this.once('wave', IMPACT + 1.6, () => {
      w.shake.add(0.95);
      this.audio.body('debris', 0.9, 0.62);
      const e = this.player.exposure;
      if (e > 0.01 || !this.player.crouched) {
        this.player.push(rnd(-1, 1), 8);
        this.player.hurt(e > 0.34 && !this.player.crouched ? 58 : 24, 'shock', V(0, 20, WEAPON_Z));
      }
      for (const s of w.soldiers.all)
        if (s.id && s.active && s.alive && s.pose.crouch < 0.4 && Math.random() < 0.6)
          w.soldiers.down(s, rnd(-2, 2), rnd(3, 6), rnd(7, 13));
    });
    this.say(13.2, 'lead', 's2');
    this.say(18.2, 'lead', 's3');
    this.say(21, 'lead', 's4');
    this.once('hud2', 12.5, () => this.hud.objective('o_watch', 'o_watch2'));
    if (t > 20.5) w.weapon.charge = Math.max(w.weapon.charge, ss(20.5, 23, t));
    this.once('rage', 22.6, () => {
      this.dir.active = true;
      this.dir.cool = 0;
      this.dir.chargeTime = 1.7;
      this.dir.harass = 3;
    });
    if (t > 27.5 && this.dir.state === 'idle') {
      w.soldiers.target = 24;
      this.enterCannon(false);
    }
  }

  // ------------------------------------------------------------ shield breaker
  private enterCannon(fresh: boolean) {
    const w = this.w;
    this.go('cannon');
    this.checkpoint = 'cannon';
    if (fresh) {
      this.player.spawn(1, ridgeLine(1) + 5, 0.4);
      w.soldiers.spawnWave(22, () => [rnd(-44, 44), rnd(RIDGE_Z + 4, RIDGE_Z + 24)]);
    }
    this.dir.active = false;
    this.dir.chargeTime = 2.3;
    this.dir.harass = 0.9;
    w.soldiers.target = 22;
    w.soldiers.front = RIDGE_Z + 3;
    w.breaker.group.visible = true;
    const beacon = w.breaker.pickup.clone().add(V(0.36, 0.5, 0.52));
    w.lights.steady(beacon, COOL, 0.42, () => {
      if (this.phase !== 'cannon' || this.lastShot) return -1;
      if (this.player.stance !== 'breaker') return 3.5 + 0.7 * Math.sin(this.t * 3);
      w.breaker.muzzle(beacon);
      return 14 * w.breaker.charge ** 2;
    });
    this.hud.objective('o_cannon', 'o_cannon2');
  }
  private updateCannon(dt: number) {
    const w = this.w,
      c = w.breaker,
      pl = this.player;
    this.reinforce(dt, 4);
    if (pl.stance === 'free' && !this.lastShot) {
      this.say(0.6, 'lead', 'c1');
      const near = Math.hypot(pl.pos.x - c.pickup.x, pl.pos.z - c.pickup.z) < 2.35;
      this.hud.marker(c.pickup.clone().add(V(0, 0.55, 0)), w.cam, pl.pos.distanceTo(c.pickup));
      this.hud.prompt(near ? 'E' : null, near ? 'p_pickup' : null);
      if (near && this.input.pressed('KeyE')) {
        pl.collectBreaker();
        this.audio.body('latch', 0.9);
        this.hud.prompt(null);
        this.hud.marker(null, w.cam);
        this.hud.objective('o_break', 'o_break2');
        this.hud.clearRadio();
        this.say(0, 'lead', 'c2');
      }
    }
    if (pl.stance === 'breaker' && !this.bolt && c.recoil < 0.25) {
      if (this.input.fire) {
        if (c.charge === 0) this.audio.body('riser', 0.55, 1.9);
        c.charge = Math.min(1, c.charge + dt / 1.35);
        if (c.charge >= 1) this.fireBreaker();
        else if (c.charge > 0.1) {
          // Emit at a fixed rate so frame rate does not change the brightness or density.
          this.ionTime += dt;
          while (this.ionTime >= 1 / 60) {
            this.ionTime -= 1 / 60;
            const m = c.muzzle(V()), delay = -this.ionTime;
            w.particles.puff('ion', m, V(), 0.085, 0.1 + 0.23 * c.charge, 0.28, { heat: 4.5 * c.charge ** 2, delay });
            const a = (this.t + delay) * 23, r = 0.29 - c.charge * 0.09;
            const v = V(Math.sin(a) * r, Math.cos(a) * r, 0.46).applyQuaternion(c.group.quaternion);
            w.particles.puff('ion', m.add(v), v.multiplyScalar(-6.2), 0.18, 0.031, 0.049, { heat: 2 + c.charge * 8, delay });
          }
        }
      } else c.charge = Math.max(0, c.charge - dt * 1.6);
    }
    this.fly(dt);
    c.cells = 3 - this.shots - Number(!!this.bolt);
    this.hud.gunner(pl.stance === 'breaker', c.charge, c.cells);
    const u = w.shield.u;
    this.breakHold -= dt;
    if (this.breakHold > 0) u.uBreak.value += (this.breakTo - u.uBreak.value) * Math.min(1, dt * 9);
    else u.uBreak.value = Math.max(0, u.uBreak.value - dt * 0.42);
    if (!this.lastShot) return;
    const { at, time } = this.lastShot;
    this.say(time + 1.2, 'lead', 'c6');
    this.once('lock', time + 3.2, () => {
      this.dir.lock = at.clone();
      this.dir.state = 'charge';
      this.dir.t = 0;
      this.dir.chargeTime = 3.4;
      this.audio.at('riser', w.weapon.eye, 6, 0.78);
      this.hud.radio('lead', 'c7', 2.4);
    });
    if (this.counterHit) {
      if (this.t > this.counterHit + 3.5) this.enterHaul(false, false);
      return;
    }
    const progress = !this.dir.lock ? 0 : this.dir.state === 'charge' ? clamp(this.dir.t / this.dir.chargeTime) : 1;
    w.terrain.retaliation.set(at.x, at.y, at.z, 0.55 + 0.45 * progress);
    if (!this.dir.lock) return;
    this.hud.warning('w_locked', progress);
    if (!this.dir.struck) return;
    this.counterHit = this.t;
    w.terrain.retaliation.w = 0;
    this.hud.objective('o_clear');
    c.group.visible = false;
    w.blasts.fuel(at.clone().add(V(0, 0.8, 0)), 1.7);
    const d = pl.pos.distanceTo(at);
    if (d < RETALIATION.lethal) pl.hurt(130, 'cannon', at);
    else if (d < RETALIATION.reach) {
      const k = V(pl.pos.x - at.x, 0, pl.pos.z - at.z).normalize();
      pl.push(k.x * 6, k.z * 6);
      pl.hurt(18, 'blast', at);
    }
    this.hud.warning(null);
  }
  private fireBreaker() {
    const w = this.w, c = w.breaker;
    c.charge = 0;
    c.recoil = 1;
    // Converge on the reticle from the moving muzzle, testing cover along the actual path.
    const m = c.muzzle(V()), d = this.cam.forward(V());
    const aim = Shield.cast(w.cam.position, d) ?? 520;
    d.multiplyScalar(aim).add(w.cam.position).sub(m).normalize();
    const wall = Shield.cast(m, d);
    const hit = this.dir.trace(m, d, wall ?? 520, 430);
    this.bolt = { p: m.clone(), d, remaining: hit.t, shield: wall !== null && hit.open, open: hit.open, origin: this.player.pos.clone() };
    this.audio.at('cannon', m, 1.55, 0.9);
    w.shake.add(0.54);
    this.cam.kick = 1;
    w.lights.flash(m, COOL, 155, 0.26, 0.7);
    w.particles.puff('ion', m, V(), 0.19, 0.45, 1.18, { heat: 13 });
    w.particles.sparkBurst(m, d, 32, 36, 0.35, 10, 0.012);
    for (let i = 0; i < 6; i++)
      w.particles.puff(
        'steam',
        m.clone().addScaledVector(d, -i * 0.09),
        V(rnd(-1, 1), rnd(0, 1), rnd(-1, 1)).addScaledVector(d, 3),
        rnd(0.4, 1.1), 0.09, rnd(0.42, 0.87), { alpha: 0.36, drag: 2 },
      );
  }
  private fly(dt: number) {
    const b = this.bolt;
    if (!b) return;
    const w = this.w;
    const step = Math.min(430 * dt, b.remaining);
    // A tracer must die at the contact rather than carry on through the field or cover.
    const life = Math.min(0.084, b.remaining / 430);
    if (life > 0) w.particles.spark(b.p, b.d.clone().multiplyScalar(430), life, 70, 0.17, 0);
    w.particles.puff('ion', b.p, V(), 0.14, 0.6, 1.9, { heat: 13 });
    w.lights.flash(b.p, COOL, 120, 0.08, 1.5);
    b.p.addScaledVector(b.d, step);
    b.remaining -= step;
    if (b.remaining > 0) return;
    this.bolt = null;
    if (!b.shield) {
      if (!b.open) w.blasts.fuel(b.p, 0.7, false);
      this.hud.radio('lead', 'c3', 2);
      return;
    }
    this.shots++;
    this.breakAt(b.p);
    if (this.shots === 3 && this.player.stance === 'breaker') {
      // A moving shooter may be metres away by impact. Never track them after launch.
      this.lastShot = { at: b.origin, time: this.t };
      this.player.restoreRifle();
      this.audio.body('clank', 0.72, 0.84);
      this.hud.objective('o_leave', 'o_leave2');
    }
  }
  get retaliation() {
    return this.lastShot?.at;
  }
  get retaliated() {
    return this.counterHit > 0;
  }
  private breakAt(p: THREE.Vector3) {
    const w = this.w,
      u = w.shield.u,
      n = this.shots;
    u.uBreakAt.value.copy(p);
    w.shield.hit(p, 1.6 + n * 0.5, 3.4, 0);
    this.breakTo = [0.42, 0.72, 1.05][Math.min(2, n - 1)];
    this.breakHold = n >= 3 ? 2.0 : 6.5;
    this.audio.at('shield', p, 5, 1);
    this.audio.at('boom', p, 2.4, 0.8);
    w.lights.flash(p, COOL, 8000, 1.0, 5);
    w.shake.add(0.22);
    for (let i = 0; i < 90; i++)
      w.particles.spark(p, V(rnd(-1, 1), rnd(-0.4, 1), rnd(0, 1)).normalize().multiplyScalar(rnd(14, 60)), rnd(0.6, 1.9), 22, 0.16, 0.6);
    w.particles.puff('glow', p, V(), 0.4, 8, 24, { heat: 16 });
    if (n === 1) this.hud.radio('lead', 'c4', 2);
    if (n === 2) this.hud.radio('lead', 'c5', 2.2);
  }

  // ------------------------------------------------------------ haul
  private enterHaul(fresh: boolean, mid: boolean) {
    const w = this.w;
    this.go('haul');
    this.checkpoint = mid ? 'haul2' : 'haul';
    if (fresh) {
      if (mid) {
        w.sled.place(0.4, -201, 0);
        this.player.spawn(0.6, -199, 0);
      } else this.player.spawn(2, -141, 0.5);
      w.soldiers.spawnWave(8, () => [rnd(-50, 50), rnd(RIDGE_Z + 4, RIDGE_Z + 20)]);
    }
    for (const s of w.soldiers.all) if (s.id && s.active && s.alive && s.z < RIDGE_Z - 2) w.soldiers.down(s, rnd(-3, 3), 4, rnd(3, 7));
    w.soldiers.target = 8;
    w.soldiers.front = RIDGE_Z + 4;
    w.soldiers.spawnZ = [RIDGE_Z + 12, RIDGE_Z + 30];
    this.dir.reset(fresh ? 7 : 8.5);
    this.dir.active = true;
    this.dir.chargeTime = 2.7;
    this.dir.sweepTime = 2.0;
    this.dir.coolRange = [7.4, 9.2];
    this.dir.harass = 0.75;
    if (mid) this.hud.objective('o_haulOn', 'o_haulOn2');
    else this.hud.objective('o_haul', 'o_haul2');
  }
  private updateHaul(dt: number) {
    const w = this.w,
      pl = this.player,
      s = w.sled;
    if (this.checkpoint === 'haul') {
      this.say(0.8, 'command', 'h1');
      this.say(5.6, 'command', 'h2');
      this.say(10.4, 'command', 'h3');
    }
    this.handle(dt);
    this.reinforce(dt, 5);
    if (pl.hauling) {
      this.hud.objective('o_haul', 'o_dist', Math.max(0, s.p.z - SHIELD_Z).toFixed(0));
      this.hud.marker(V(0, 6, SHIELD_Z), w.cam, Math.max(0, pl.pos.z - SHIELD_Z));
      this.hint(this.dir.state === 'charge' ? 'drop' : '');
    } else {
      this.hud.marker(s.p.clone().add(V(0, 1.9, 0)), w.cam, pl.pos.distanceTo(s.p));
      this.hint('');
    }
    if (this.checkpoint === 'haul' && s.p.z < -200) {
      this.checkpoint = 'haul2';
      this.hud.radio('command', 'h4', 2.4);
    }
    if (pl.insideShield(-1.2)) {
      this.go('breach');
      this.hud.objective('o_breach', 'o_breach2');
    }
  }
  private hint(k: string) {
    if (this.lastHint === k) return;
    this.lastHint = k;
    if (k === 'drop') this.hud.radio('command', 'h5', 1.6);
  }
  /** Pick up, drop and tow the sled; paints the furrow it leaves. */
  private handle(dt: number) {
    const w = this.w,
      pl = this.player,
      s = w.sled;
    const hitch = s.hitch(V());
    const d = Math.min(pl.pos.distanceTo(V(hitch.x, pl.pos.y, hitch.z)), pl.pos.distanceTo(V(s.p.x, pl.pos.y, s.p.z)) - 0.9);
    if (pl.stance === 'haul') {
      this.hud.prompt('E', 'p_drop');
      if (this.t < 3.5 || this.dir.state !== 'idle') {
        /* keep the reminder visible */
      } else this.hud.prompt(null);
      if (this.input.pressed('KeyE')) {
        pl.drop();
        return;
      }
      if (pl.towing) {
        s.haul(pl.pos.x, pl.pos.z, dt);
        const q = { x: s.p.x, z: s.p.z };
        if (w.field.collide(q, s.p.y, 1.1, 0.62)) {
          s.p.x = q.x;
          s.p.z = q.z;
          pl.tether(q.x, q.z, 2.8);
        }
      } else s.speed = 0;
      this.trackAcc += s.speed * dt;
      if (this.trackAcc > 0.24) {
        this.trackAcc = 0;
        const c = Math.cos(s.yaw),
          n = -Math.sin(s.yaw);
        for (const o of [-0.5, 0.5]) w.ground.stamp(s.p.x + c * o, s.p.z + n * o, 0.42, 0, 0, 0.9);
        if (Math.random() < 0.7)
          w.particles.puff(
            'mud',
            V(s.p.x + rnd(-0.6, 0.6), s.p.y + 0.1, s.p.z + 1.1),
            V(rnd(-0.6, 0.6), rnd(0.6, 1.6), rnd(0.2, 1)),
            rnd(0.4, 0.8),
            0.1,
            rnd(0.25, 0.5),
            { drag: 1.5, lift: -6, alpha: 0.7 },
          );
      }
      this.audio.mix.drag = clamp(s.speed / 1.6);
    } else {
      this.audio.mix.drag = 0;
      if (pl.stance === 'free' && d < 2.0) {
        this.hud.prompt('E', 'p_grab');
        if (this.input.pressed('KeyE')) {
          pl.grab();
          this.hud.prompt(null);
        }
      } else this.hud.prompt(null);
    }
  }

  // ------------------------------------------------------------ through the shield
  private updateBreach(dt: number) {
    const w = this.w,
      pl = this.player;
    pl.slow = true;
    this.handle(dt);
    this.say(0.2, 'command', 'b1');
    const depth = Shield.depth(V(pl.pos.x, pl.pos.y + 1, pl.pos.z));
    const zone = Shield.LAYERS.some((l) => Math.abs(depth - l) < 0.9);
    const post = w.pipe.post;
    post.uGlitch.value = zone ? 0.9 : Math.max(0, post.uGlitch.value - dt * 2.5);
    if (zone) {
      if (Math.random() < dt * 9) {
        const n = V(pl.pos.x, pl.pos.y + rnd(0.3, 2), pl.pos.z);
        w.shield.hit(n, 0.26, 0.8, 0);
        w.particles.sparkBurst(n, V(0, 0.4, 1), 5, 5, 1.2, 8, 0.008);
      }
      w.shake.rumble = 0.6;
      if (pl.speed > 1.95 && (pl.towing || !pl.hauling)) {
        pl.push(0, 7.5);
        pl.hurt(16, 'rebound', V(pl.pos.x, 0, pl.pos.z - 2));
        w.shield.hit(pl.pos.clone().add(V(0, 1, 0)), 1.2, 1.6, 0);
        this.audio.body('shield', 0.8, 1.4);
        this.hud.radio('command', 'b2', 1.4);
      }
    } else w.shake.rumble = 0.12;
    for (const l of Shield.LAYERS)
      if (depth > l)
        this.once(`l${l}`, 0, () => {
          this.audio.body('shield', 0.5, 1.7 - l * 0.08);
        });
    const in01 = clamp(depth / 9);
    post.uCold.value = in01 * 0.7;
    this.audio.mix.muffle = in01 * 0.45;
    this.audio.mix.shield = 0.4 + in01 * 0.6;
    if (depth > 1) this.dir.active = false;
    else this.dir.active = true;
    if (depth < -4) {
      this.go('haul');
      this.hud.objective('o_haul');
      this.dir.active = true;
      return;
    }
    if (Shield.inside(V(w.sled.p.x, w.sled.p.y + 0.6, w.sled.p.z), 7.5) && depth > 8) this.enterUnder(false);
  }

  // ------------------------------------------------------------ beneath the weapon
  private enterUnder(fresh: boolean) {
    const w = this.w;
    this.go('under');
    this.checkpoint = 'under';
    if (fresh) {
      w.sled.place(0, SHIELD_Z - 13, 0);
      this.player.spawn(0.5, SHIELD_Z - 11, 0);
      w.soldiers.spawnWave(5, () => [rnd(-40, 40), rnd(RIDGE_Z + 4, RIDGE_Z + 18)]);
    }
    w.soldiers.target = 5;
    this.dir.reset();
    this.dir.active = false;
    this.dir.harass = 0.5;
    w.shake.rumble = 0.1;
    w.pipe.post.uGlitch.value = 0;
    w.pipe.post.uCold.value = 0.7;
    this.audio.mix.muffle = 0.42;
    this.audio.mix.shield = 1;
    this.overload = 0;
    this.arcWait = 4.5;
    this.hud.objective('o_under');
  }
  private updateUnder(dt: number) {
    const w = this.w,
      pl = this.player,
      s = w.sled;
    this.handle(dt);
    this.reveal(dt);
    const centre = V(0, w.terrain.at(0, WEAPON_Z), WEAPON_Z);
    const d = Math.hypot(s.p.x, s.p.z - WEAPON_Z);
    this.say(0.8, 'command', 'u1');
    this.say(4.6, 'command', 'u2');
    const LIMIT = 50;
    if (this.t > 4.6) this.overload += dt / LIMIT;
    w.weapon.charge = clamp(this.overload * 1.05);
    if (this.overload > 0.02) this.hud.warning('w_core', this.overload);
    this.say(4.6 + LIMIT / 2, 'command', 'u3');
    if (this.overload >= 1) {
      this.hud.warning(null);
      for (let i = 0; i < 36; i++) this.dir.shoot(SPECIAL, 0, pl.pos, EXECUTE, i * 0.014);
      w.blasts.fuel(pl.pos, 2);
      pl.hurt(200, 'overload', centre);
      this.overload = 0.99;
      return;
    }
    // discharges earth themselves around the hauler
    this.arcWait -= dt;
    if (this.t > 6 && this.arcWait < 0 && d > 6) {
      this.arcWait = rnd(2.9, 4.3) - this.overload * 1.1;
      const lead = pl.hauling ? 1.9 : 1.2;
      const a = V(pl.pos.x + pl.vel.x * lead + rnd(-1.2, 1.2), 0, pl.pos.z + pl.vel.z * lead + rnd(-1.4, 1.4));
      a.y = w.terrain.at(a.x, a.z);
      this.arcs.push({ p: a, t: 0 });
      this.audio.at('riser', a, 0.8, 1.9);
    }
    this.arcs = this.arcs.filter((a) => this.arc(a, dt));
    if (Math.random() < dt * 5)
      w.particles.spark(
        V(pl.pos.x + rnd(-14, 14), w.terrain.at(pl.pos.x, pl.pos.z) + rnd(0, 1), pl.pos.z + rnd(-20, 6)),
        V(rnd(-0.3, 0.3), rnd(0.8, 2.4), rnd(-0.3, 0.3)),
        rnd(2, 4),
        2.2,
        0.01,
        -0.1,
      );
    if (d > 4.2) {
      this.hud.marker(centre.clone().add(V(0, 1.6, 0)), w.cam, d);
      this.armT = 0;
      if (pl.hauling) this.hud.objective('o_under', 'o_left', d.toFixed(0));
      return;
    }
    this.hud.marker(null, w.cam);
    this.hud.objective('o_arm', 'o_arm2');
    if (pl.hauling) pl.drop();
    const close = pl.pos.distanceTo(V(s.p.x, pl.pos.y, s.p.z)) < 3.2;
    if (!close) {
      this.hud.prompt(null);
      this.hud.marker(s.p.clone().add(V(0, 1.7, 0)), w.cam, pl.pos.distanceTo(s.p));
      return;
    }
    if (this.input.held('KeyE') && pl.stance !== 'haul') {
      if (this.armT === 0) this.audio.body('latch', 0.9, 0.9);
      pl.stance = 'arm';
      const was = Math.floor(this.armT * 4);
      this.armT += dt / 2.8;
      if (Math.floor(this.armT * 4) !== was) this.audio.body('tickUp', 0.5, 0.8 + this.armT * 0.6);
    } else {
      this.armT = Math.max(0, this.armT - dt * 0.9);
      if (pl.stance === 'arm') {
        pl.stance = 'free';
        pl.body.pose.grip = 0;
        pl.body.pose.gripL = pl.body.pose.gripR = null;
      }
    }
    s.armed = this.armT;
    this.hud.prompt('E', 'p_arm', this.armT);
    if (this.armT >= 1) this.enterEnding();
  }
  /** Lift the view to the hull overhead once; any mouse movement hands control straight back. */
  private reveal(dt: number) {
    if (this.checkpoint !== 'under' || this.t > 6.4 || this.done.has('looked')) return;
    if (this.player.steered) {
      this.done.add('looked');
      return;
    }
    const up = this.t < 4 ? 0.5 : 0.12;
    this.cam.pitch += (up - this.cam.pitch) * Math.min(1, dt * 1.5);
    this.cam.yaw += (0 - this.cam.yaw) * Math.min(1, dt * 1.2);
  }
  private arc(a: { p: THREE.Vector3; t: number }, dt: number) {
    const w = this.w;
    const was = a.t;
    a.t += dt;
    const warn = 1.55;
    if (a.t < warn) {
      if (Math.random() < dt * 40) {
        const k = a.t / warn,
          an = rnd(0, 6.28),
          r = 2.1;
        w.particles.spark(
          V(a.p.x + Math.cos(an) * r, a.p.y + 0.1, a.p.z + Math.sin(an) * r),
          V(-Math.cos(an) * 1.2, rnd(1, 4) * (0.4 + k), -Math.sin(an) * 1.2),
          0.5,
          6 + k * 8,
          0.014,
          -0.2,
        );
      }
      if (was === 0) {
        w.lights.steady(a.p.clone().add(V(0, 0.5, 0)), FIRE, 0.8, () => (a.t < warn ? 6 + (a.t / warn) * 46 : -1));
      }
      w.ground.stamp(a.p.x, a.p.z, 1.7, clamp((a.t / warn) * 0.55), 0);
      // a few single bolts mark the spot, then the burst leaves early enough to land on time
      if (Math.floor(was * 3.2) !== Math.floor(a.t * 3.2))
        this.dir.shoot(SPECIAL, 0, a.p, { ...DISCHARGE, radius: 0.07, gain: 0.5, wide: 1.6, deep: 1.6 });
      const lead = warn - 0.12;
      if (was < lead && a.t >= lead) for (let i = 0; i < 18; i++) this.dir.shoot(SPECIAL, 0, a.p, DISCHARGE, i * 0.018);
      return true;
    }
    if (was < warn) {
      this.audio.at('boom', a.p, 1.1, 1.25);
      w.blasts.fuel(a.p.clone().add(V(0, 0.4, 0)), 0.75, false);
      const m = Math.hypot(this.player.pos.x - a.p.x, this.player.pos.z - a.p.z);
      if (m < 3.1) this.player.hurt(m < 1.9 ? 62 : 34, 'discharge', a.p);
    }
    return a.t < warn + 0.35;
  }

  // ------------------------------------------------------------ detonation
  private enterEnding() {
    const w = this.w;
    this.go('ending');
    this.player.stance = 'arm';
    this.player.invulnerable = true;
    this.hud.show(false);
    this.hud.clearRadio();
    this.dir.reset();
    this.audio.mix.drag = 0;
    this.arcs = [];
    w.shake.rumble = 0.3;
    this.audio.body('riser', 0.9, 0.72);
    w.weapon.onImpact = (p, r) => {
      w.blasts.fuel(V(p.x, w.terrain.at(p.x, p.z) + 2, p.z), 1.8 + r * 0.12);
      w.shake.add(0.35);
      this.audio.at('boomFar', p, 5);
      for (let i = 0; i < 10; i++) {
        const a = rnd(0, 6.28);
        w.particles.puff('steam', V(p.x, 2, p.z), V(Math.cos(a) * 24, 3, Math.sin(a) * 24), rnd(4, 7), 7, rnd(18, 28), {
          drag: 0.9,
          alpha: 0.5,
        });
      }
    };
  }
  private updateEnding(dt: number) {
    const w = this.w,
      t = this.t,
      P = w.pipe.post,
      s = w.sled,
      u = w.shield.u;
    const base = s.p.clone();
    if (t < 3.6) {
      const k = ss(0, 3.6, t),
        a = 2.3 + k * 0.9;
      w.weapon.charge = 1;
      s.armed = 1 + k;
      this.cam.cine = {
        p: base.clone().add(V(Math.sin(a) * (3.4 - k), 0.75 + k * 0.15, Math.cos(a) * (3.4 - k))),
        look: base.clone().add(V(0.2, 1.3 + k * k * 9, 0)),
        fov: 52 + k * 8,
      };
      w.shake.rumble = 0.3 + k * 1.6;
      P.uWhite.value = ss(3.05, 3.55, t);
      if (Math.random() < dt * 36)
        w.particles.spark(
          base.clone().add(V(rnd(-0.6, 0.6), 0.8, rnd(-0.8, 0.8))),
          V(rnd(-2, 2), rnd(3, 9), rnd(-2, 2)),
          rnd(0.5, 1.2),
          14,
          0.014,
          0.1,
        );
      return;
    }
    this.once('blow', 3.6, () => {
      P.uCold.value = 0;
      P.uGlitch.value = 0;
      this.audio.mix.muffle = 0;
      this.audio.mix.shield = 0;
      w.shake.reset();
      this.player.body.visible = false;
      s.group.visible = false;
      this.audio.at('nuke', V(0, 20, WEAPON_Z), 9, 1);
      w.weapon.breakUp();
      w.soldiers.clear(1);
      w.soldiers.advancing = false;
      w.soldiers.target = 0;
      [
        [-41.6, -124.2, 0.3],
        [-39.4, -125.6, 0],
        [-35.2, -124.8, -0.2],
        [-32.5, -126, 0.1],
        [-46, -125, 0],
      ].forEach(([x, z, y], i) => {
        const q = w.soldiers.all[1 + i];
        w.soldiers.place(q, x, z, -0.18 + y * 0.4);
        q.mode = 'hold';
        q.pose.crouch = i % 2 ? 0.7 : 0.1;
      });
    });
    const e = V(-44, w.terrain.at(-44, -116) + 2.7, -116),
      k = t - 3.6;
    P.uWhite.value = Math.max(0, 1 - ss(0.1, 1.5, k));
    this.cam.cine = {
      p: e.clone().add(V(k * 0.22, k * 0.06, -k * 0.2)),
      // the whole shield at first, then down with the falling stone
      look: V(-6, 122 - ss(5.6, 13, k) * 76, WEAPON_Z),
      fov: 67 - ss(4.6, 13, k) * 22,
    };
    // the field that kept the warhead out now keeps the blast in
    u.uContain.value =
      k < 5.6 ? ss(0, 1.3, k) * (0.72 + 0.28 * Math.sin(k * 9) * ss(3, 5.6, k) + ss(2, 5.6, k) * 0.35) : Math.max(0, 1.2 - (k - 5.6) * 2.2);
    if (k < 5.6 && Math.random() < dt * 8) {
      w.shield.hit(Shield.at(rnd(-1.2, 1.2), rnd(10, 205)), rnd(1.2, 2.6), 2, 1);
    }
    w.shake.rumble = ss(0, 1, k) * 0.5 * (1 - ss(8, 12, k));
    if (k < 5.6) this.flash = Math.max(this.flash, 0.9 * ss(0, 1, k));
    G.uFlashDir.value.set(0.1, 0.15, -1).normalize();
    this.once('burst', 9.2, () => {
      this.flash = 6;
      u.uPower.value = 0;
      this.audio.at('nuke', V(0, 30, WEAPON_Z + 60), 11, 0.8);
      this.audio.at('boom', w.cam.position, 0.9, 0.55);
      const p = V(0, 34, WEAPON_Z);
      this.glare(p, new THREE.Color(1, 0.6, 0.3), 1.15, 40);
      for (let i = 0; i < 46; i++) {
        const a = rnd(0, 6.28),
          r = rnd(0, 40);
        w.particles.puff(
          'fire',
          V(Math.cos(a) * r, rnd(2, 60), WEAPON_Z + Math.sin(a) * r),
          V(Math.cos(a) * rnd(8, 40), rnd(10, 46), Math.sin(a) * rnd(8, 40)),
          rnd(4, 8),
          rnd(14, 22),
          rnd(34, 60),
          { drag: 0.55, lift: 1.5, heat: rnd(1.2, 1.7), alpha: 0.92 },
        );
      }
      for (let i = 0; i < 26; i++)
        w.particles.puff(
          'smoke',
          V(rnd(-40, 40), rnd(10, 80), WEAPON_Z + rnd(-40, 40)),
          V(rnd(-6, 6), rnd(10, 24), rnd(-6, 6)),
          rnd(11, 18),
          rnd(20, 30),
          rnd(52, 88),
          { drag: 0.25, lift: 0.4, alpha: 0.62, delay: rnd(1, 4) },
        );
      for (let i = 0; i < 240; i++)
        w.particles.spark(
          V(0, 30, WEAPON_Z),
          V(rnd(-1, 1), rnd(0, 1.2), rnd(-1, 1)).normalize().multiplyScalar(rnd(40, 130)),
          rnd(2, 5),
          26,
          0.3,
          1,
        );
      this.shockRing(SHIELD_GROUND);
    });
    this.once('wave', 10.7, () => {
      w.shake.add(1);
      this.audio.body('boom', 1, 0.5);
      for (let i = 1; i <= 5; i++) {
        const q = w.soldiers.all[i];
        q.pose.crouch = 0.8;
        q.pose.lean = -0.15;
      }
    });
    if (k > 5.6) {
      G.uRain.value = Math.max(0.05, 1 - (k - 5.6) * 0.6);
      const dawn = ss(8, 17, k),
        left = 1 - 0.6 * ss(5.6, 12, k); // the blast blows most of the fog off the field
      G.uFogDensity.value = FOG.haze * left;
      G.uFogBank.value = FOG.bank * left;
      G.uMist.value = left;
      G.uSkyGlow.value.setRGB(0.27 + dawn * 0.36, 0.262 + dawn * 0.2, 0.33 + dawn * 0.06);
      w.pipe.post.uLens.value = 1 - dawn;
    }
    if (t > 13)
      for (let i = 1; i <= 5; i++) {
        const q = w.soldiers.all[i];
        q.pose.crouch += (0.05 - q.pose.crouch) * dt;
        q.pose.lean *= 1 - dt;
      }
    this.audio.mix.music = 0.5 * (1 - ss(8, 16, k));
    P.uFadeOut.value = ss(17.2, 19.6, k) * 0.72;
    this.once('end', 3.6 + 19.4, () => {
      this.phase = 'end';
      this.onEnd();
    });
  }

  // ------------------------------------------------------------ frame
  update(dt: number) {
    if (this.phase === 'title') return;
    this.t += dt;
    if (this.phase !== 'end' && this.phase !== 'ending') this.clock += dt;
    const w = this.w,
      pl = this.player;
    this.wash -= dt;
    const m = this.audio.mix;
    if (this.phase !== 'drop') {
      const inside = pl.insideShield(3);
      m.rain += ((inside && this.phase !== 'ending' ? 0.1 : 1) * G.uRain.value - m.rain) * Math.min(1, dt * 2);
      m.weapon = clamp(1.25 - pl.pos.distanceTo(w.weapon.eye) / 340, 0.05, 1) * (w.weapon.alive ? 1 : 0);
      m.engine = Math.max(0, m.engine - dt * 0.05);
      if (this.phase !== 'ending' && this.phase !== 'end')
        m.music =
          { advance: 0.62, strike: 0.4, cannon: 0.72, haul: 0.8, breach: 0.42, under: 0.55 + this.overload * 0.45 }[this.phase as 'haul'] ??
          0.5;
      m.breath = this.phase === 'under' || this.phase === 'breach' ? 1 : 0.55;
      if (this.phase !== 'breach' && this.phase !== 'under') m.shield = clamp(1 - Math.abs(pl.pos.z - SHIELD_Z) / 34) * 0.7;
    } else m.music = 0.22 + 0.34 * ss(28, 40, this.t);
    m.stress = pl.stress;
    if (pl.stance === 'dead') {
      m.muffle = Math.min(0.85, m.muffle + dt * 0.8);
    }
    const X = w.pipe.post.uExposure,
      xt =
        this.phase === 'drop'
          ? this.t < 9.2
            ? 1.15
            : this.t < LAND_T
              ? 1.45 - 0.45 * ss(12, 15, this.t)
              : 0.9
          : this.phase === 'breach'
            ? 0.74
            : this.phase === 'under'
              ? 0.92
              : this.phase === 'ending'
                ? 0.85
                : 0.8;
    X.value += (xt - X.value) * Math.min(1, dt * 1.8);
    // the membrane is dazzling from a metre away, so ease it back while the player is in it
    if (this.phase !== 'ending' && this.phase !== 'end') {
      const S = w.shield.u.uPower;
      S.value += ((this.phase === 'breach' ? 0.42 : 1) - S.value) * Math.min(1, dt * 2.4);
    }
    // drops gather on the lens in the open and run off it under a roof
    if (this.phase !== 'ending' && this.phase !== 'end') {
      const L = w.pipe.post.uLens,
        dry = this.phase === 'drop' || w.ships.sheltered(w.cam.position);
      L.value += ((dry ? 0 : 1) - L.value) * Math.min(1, dt * (dry ? 8 : 0.8));
    }
    const F = this.flash;
    if (F > 0.001) {
      G.uFlash.value.set(F, F * 0.86, F * 0.7).multiplyScalar(0.5);
      this.flash = Math.max(0, F - dt * (F * 2.6 + 0.15));
    } else G.uFlash.value.set(0, 0, 0);
    if (pl.stance === 'dead') {
      w.warhead.hide();
      w.pipe.post.uStrike.value = 0;
      this.hud.flash(0);
      return;
    }
    switch (this.phase) {
      case 'drop':
        this.updateDrop(dt);
        break;
      case 'advance':
        this.updateAdvance(dt);
        break;
      case 'strike':
        this.updateStrike(dt);
        break;
      case 'cannon':
        this.updateCannon(dt);
        break;
      case 'haul':
        this.updateHaul(dt);
        break;
      case 'breach':
        this.updateBreach(dt);
        break;
      case 'under':
        this.updateUnder(dt);
        break;
      case 'ending':
        this.updateEnding(dt);
        break;
    }
  }
  get overloadLevel() {
    return this.overload;
  }
}
