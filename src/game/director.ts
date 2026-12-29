import * as THREE from 'three';
import { hullContact, type Craft } from '../actors/ships';
import type { Soldier } from '../actors/soldiers';
import type { Audio } from '../audio/engine';
import { MAIN, SIDE, SPECIAL, type Group } from '../fx/bolts';
import { INLAND, SHIELD_Z } from '../world/layout';
import type { Cause } from './i18n';
import type { World } from './world';

/** Middle of a hull above its keel. */
const DECK = new THREE.Vector3(0, 2.4, 0),
  V = new THREE.Vector3();
export type BeamState = 'idle' | 'charge' | 'sweep';
export interface Victim {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  height: number;
  exposure: number;
  hurt(amount: number, why: Cause, from: THREE.Vector3): void;
}
/** A port above the main gun with a job of its own: raking the troops, or following one craft down. */
interface Battery {
  port: number;
  /** Seconds into the burst, its length (0 between bursts) and the pause left before the next. */
  t: number;
  dur: number;
  wait: number;
  /** Ground it rakes from a to b, or how far off a craft the first shots go. */
  a: THREE.Vector3;
  b: THREE.Vector3;
  craft: Craft | null;
}
/** How a volley looks and lands: bolts per second, metres per second, bolt size, and how far the swarm has opened out by the time it arrives. */
export interface Volley {
  rate: number;
  speed: number;
  length: number;
  radius: number;
  /** Half width across the line of fire, in metres. */
  wide: number;
  /** Half depth along the ground; 0 for a round cone at something in the air. */
  deep: number;
  gain?: number;
}
const GUN: Volley = { rate: 132, speed: 580, length: 10, radius: 0.23, wide: 8.5, deep: 8 };
/** Per port, with the three lowest on one mark. */
const LOCKED: Volley = { rate: 64, speed: 580, length: 11, radius: 0.24, wide: 1.6, deep: 2 };
const SUPPRESS: Volley = { rate: 72, speed: 580, length: 8.5, radius: 0.21, wide: 13, deep: 26, gain: 0.9 };
const RANGING: Volley = { rate: 9, speed: 580, length: 7, radius: 0.14, wide: 2.2, deep: 2.2, gain: 0.6 };
/** Aimed fire that finishes off a grounded craft. */
const STRAFE: Volley = { rate: 76, speed: 580, length: 10, radius: 0.22, wide: 6, deep: 6 };
/** Long, very fast fire at craft still in the air. */
export const FLAK: Volley = { rate: 72, speed: 1300, length: 9, radius: 0.28, wide: 19, deep: 0 };
export const DISCHARGE: Volley = { rate: 0, speed: 420, length: 4, radius: 0.13, wide: 0.9, deep: 0.9 };
/** Ports from here up look for craft first; the ones between them and the main gun keep to the ground. */
const HIGH = 3;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** Distance from a point to a flight path of length L. */
function miss(a: THREE.Vector3, d: THREE.Vector3, L: number, x: number, y: number, z: number) {
  const px = x - a.x,
    py = y - a.y,
    pz = z - a.z,
    k = Math.min(L, Math.max(0, px * d.x + py * d.y + pz * d.z));
  return Math.hypot(px - d.x * k, py - d.y * k, pz - d.z * k);
}

/** Fire control for Okimora: telegraphed sweeps at the player from the lowest port, while the ports above it work over the troops and the craft coming in. */
export class Director {
  state: BeamState = 'idle';
  t = 0;
  cool = 6;
  chargeTime = 2.2;
  sweepTime = 2.0;
  private from = new THREE.Vector3();
  private to = new THREE.Vector3();
  /** Where the coming sweep expects its target to be. */
  private mark = new THREE.Vector3();
  readonly hit = new THREE.Vector3();
  readonly aim = new THREE.Vector3();
  active = false;
  harass = 0;
  coolRange: [number, number] = [4.2, 5.8];
  private batteries: Battery[];
  private hurtTick = 0;
  /** Fractions of a bolt owed to each port. */
  private owed: number[];
  /** Seconds until a stray hit can next find fuel or ammunition. */
  private cook = 2;
  private victim: Victim | null = null;
  sweeps = 0;
  lock: THREE.Vector3 | null = null;
  /** True once the first bolt of a locked volley has arrived. */
  struck = false;
  onSweepEnd: () => void = () => {};
  onWreck: (p: THREE.Vector3) => void = () => {};
  constructor(
    private w: World,
    private audio: Audio,
  ) {
    this.owed = w.weapon.ports.map(() => 0);
    this.batteries = w.weapon.ports
      .slice(1)
      .map((_, i) => ({ port: i + 1, t: 0, dur: 0, wait: 0.3 + i * 0.35, a: new THREE.Vector3(), b: new THREE.Vector3(), craft: null }));
  }
  reset(cool = 5) {
    this.state = 'idle';
    this.t = 0;
    this.cool = cool;
    for (const b of this.batteries) {
      b.dur = 0;
      b.craft = null;
      b.wait = rnd(0.2, 1.6);
    }
    this.lock = null;
    this.struck = false;
    this.owed.fill(0);
    this.cook = 2;
    this.w.weapon.charge = 0;
    this.active = false;
    this.harass = 0;
  }
  /** Seconds until the running or next sweep crosses its target; Infinity when idle fire is off. */
  get eta() {
    const cross = this.cross;
    return !this.active
      ? Infinity
      : this.state === 'idle'
        ? this.cool + this.chargeTime + cross
        : this.state === 'charge'
          ? this.chargeTime - this.t + cross
          : cross - this.t;
  }

  /** Seconds from the first bolt of a sweep until it reaches its target. */
  private get cross() {
    return this.sweepTime * 0.42 + 0.3;
  }
  /** Metres a bolt travels along the ground while it drops one, at the end of its flight to p. */
  private glide(p: THREE.Vector3) {
    const e = this.w.weapon.eye;
    return Math.min(7, Math.hypot(p.x - e.x, p.z - e.z) / Math.max(8, e.y - p.y));
  }
  /** Bolts come in at a shallow angle, so to strike someone at chest height they are aimed at the ground behind him. */
  private behind(p: THREE.Vector3) {
    const e = this.w.weapon.eye,
      l = Math.hypot(p.x - e.x, p.z - e.z) || 1,
      k = this.glide(p) / l;
    return V.set(p.x + (p.x - e.x) * k, 0, p.z + (p.z - e.z) * k);
  }
  private begin(at: THREE.Vector3) {
    const s = Math.random() < 0.5 ? 1 : -1,
      near = Math.max(0.4, this.glide(at) / 7), // the pattern tightens as the range closes
      target = this.mark.copy(this.behind(at));
    const g = (x: number, z: number) => new THREE.Vector3(x, this.w.terrain.at(x, z), z);
    this.from.copy(g(target.x + s * (24 + Math.random() * 8), target.z + (1.5 - Math.random() * 3) * near));
    this.to.copy(g(target.x - s * (30 + Math.random() * 10), target.z + (2.5 - Math.random() * 5) * near));
    this.state = 'charge';
    this.t = 0;
    this.audio.at('riser', this.w.weapon.eye, 5.5, 2.6 / this.chargeTime);
  }
  /** The gun leads a moving target until just before the fire arrives: neither running nor stopping in the open is a way out, only cover is. */
  private track(v: Victim, dt: number) {
    const k = 1 - Math.exp(-6 * dt),
      lead = Math.min(this.eta, this.cross),
      to = this.behind(v.pos),
      x = (to.x + v.vel.x * lead - this.mark.x) * k,
      z = (to.z + v.vel.z * lead - this.mark.z) * k;
    for (const p of [this.mark, this.from, this.to]) {
      p.x += x;
      p.z += z;
      p.y = this.w.terrain.at(p.x, p.z);
    }
  }
  /** Follow something flying along a unit ray at `speed` to the first solid, craft or patch of ground. */
  trace(
    o: THREE.Vector3,
    d: THREE.Vector3,
    far: number,
    speed = Infinity,
  ): { t: number; craft: Craft | null; solid: boolean; open: boolean } {
    let t = this.w.terrain.ray(o, d, far),
      craft: Craft | null = null,
      solid = false;
    const open = t < 0;
    if (open) t = far;
    const s = this.w.field.ray(o, d, t, 0.02);
    if (s >= 0) {
      t = s;
      solid = true;
    }
    const c = this.w.ships.hit(o, d, t, speed);
    if (c) {
      t = c.t;
      craft = c.craft;
      solid = false;
    }
    return { t, craft, solid, open: open && !solid && !craft };
  }

  /** Finish off a craft on the ground; the port taken for it leaves whatever it was doing. */
  strafe(c: Craft, dt: number) {
    const b = this.batteries[1];
    b.dur = 0;
    b.craft = null;
    b.wait = 0.6;
    this.volley(SIDE, b.port, V.set(c.p.x, 0, c.p.z - 2), STRAFE, dt);
  }
  /** Fire a volley's worth of bolts for this frame from one port at a moving aim point. */
  volley(group: Group, port: number, aim: THREE.Vector3, k: Volley, dt: number, rate = k.rate) {
    this.owed[port] += dt * rate;
    while (this.owed[port] >= 1) {
      this.owed[port]--;
      this.shoot(group, port, aim, k, Math.random() * dt);
    }
  }
  /** One bolt. Everything from a port leaves the same point; the swarm opens out on the way, thickest along the middle. */
  shoot(group: Group, port: number, aim: THREE.Vector3, k: Volley, delay = 0) {
    const { weapon, terrain, bolts } = this.w;
    const a = weapon.ports[port].at.clone(),
      x = aim.x - a.x,
      z = aim.z - a.z,
      l = Math.hypot(x, z) || 1,
      turn = Math.random() * Math.PI * 2,
      out = Math.random() ** 0.65,
      side = Math.cos(turn) * out * k.wide,
      along = Math.sin(turn) * out * k.deep;
    const p = new THREE.Vector3(aim.x - (z / l) * side + (x / l) * along, aim.y, aim.z + (x / l) * side + (z / l) * along);
    if (k.deep) p.y = terrain.at(p.x, p.z);
    else p.y += Math.sin(turn) * out * k.wide;
    const d = p.sub(a),
      L = d.length();
    d.divideScalar(L);
    // a port sits a little off the sight line; a bolt that would thread past cover onto a sheltered player is not fired
    const v = this.victim;
    const locked = !!this.lock && group === MAIN;
    if (v && !locked && v.exposure <= 0.01 && group !== SPECIAL && miss(a, d, L, v.pos.x, v.pos.y + v.height * 0.55, v.pos.z) < 1.3) return;
    const r = this.trace(a, d, k.deep ? L + 60 : 1500, k.speed);
    // A grazing ray can leave the height field. Locked bolts still detonate at the marked range.
    if (locked && r.open) {
      r.t = L;
      r.open = false;
    }
    const generation = r.craft?.generation;
    weapon.fired(port, d, Math.min(1, (k.radius * (k.gain ?? 1)) / GUN.radius));
    bolts.fire(port, a, d, r.t, {
      speed: k.speed,
      length: k.length * (0.8 + Math.random() * 0.4),
      radius: k.radius,
      gain: k.gain,
      delay,
      land: r.open ? undefined : (h) => {
        if (r.craft && (!r.craft.active || r.craft.generation !== generation)) return;
        this.land(h, a, d, group, r.craft, r.solid);
      },
    });
  }

  /** A bolt arrives: mark the ground, then judge everyone along the last stretch of its path. */
  private land(h: THREE.Vector3, a: THREE.Vector3, d: THREE.Vector3, group: Group, craft: Craft | null, solid: boolean) {
    const { soldiers, blasts } = this.w;
    if (
      craft &&
      !craft.burnt &&
      craft.mode !== 'script' &&
      group !== SPECIAL &&
      ++craft.hits > (craft.mode === 'ground' ? 15 : craft.armour)
    )
      this.wreck(craft);
    if (craft) {
      const { local, normal } = hullContact(craft, h);
      const generation = craft.generation;
      const contact = local.clone().applyQuaternion(craft.q).add(craft.p);
      blasts.ignite(contact, d, normal, true, craft, (p) => {
        if (!craft.active || craft.hide || craft.generation !== generation) return false;
        p.copy(local).applyQuaternion(craft.q).add(craft.p);
        return true;
      });
    } else blasts.bolt(h, d, solid ? 'solid' : 'ground', group === MAIN ? 1 : 0.8);
    if (group === SPECIAL) return;
    if (this.lock && group === MAIN) {
      this.struck = true;
      // The locked salvo has a single damage event centred on the last firing position.
      return;
    }
    this.ignite(h, group);
    const L = h.distanceTo(a);
    for (const s of soldiers.all) {
      if (s.id === 0 || !s.active || !s.alive || s.mode === 'hold') continue;
      const p = s.pose,
        y = p.y + 1 - p.crouch * 0.4;
      if (Math.abs(p.x - h.x) > 16 || Math.abs(p.z - h.z) > 16) continue;
      if (miss(a, d, L, p.x, y, p.z) > 0.85 && (solid || craft || h.distanceTo(V.set(p.x, y, p.z)) > 2)) continue;
      const o = new THREE.Vector3(p.x - h.x, 0, p.z - h.z);
      const l = o.length() || 1,
        q = 3 + Math.random() * 5;
      soldiers.down(s, (o.x / l) * q + d.x * 5, 3 + Math.random() * 4, (o.z / l) * q + d.z * 5);
      this.armourHit(s, d);
    }
    const v = this.victim;
    if (!v || group !== MAIN || v.exposure <= 0.01 || this.hurtTick > 0) return;
    // the exposure readout has the last word on what cover is worth
    const y = v.pos.y + v.height * 0.55,
      e = h.distanceTo(V.set(v.pos.x, y, v.pos.z)),
      m = miss(a, d, L, v.pos.x, y, v.pos.z);
    if (m < 0.95 || e < 1.2) {
      v.hurt(v.exposure > 0.4 ? 64 : 26, 'direct', h);
      this.armourHit(soldiers.player, d);
    } else if (e < 3.6) v.hurt((1 - e / 3.6) * 24 * (0.4 + v.exposure * 0.6), 'burn', h);
    else return;
    this.hurtTick = 0.07;
  }
  private armourHit(s: Soldier, d: THREE.Vector3) {
    const rag = s.rag, pose = s.pose;
    const normal = d.clone().negate();
    const plate = (p: THREE.Vector3) => {
      if (!s.active || s.rag !== rag) return false;
      if (rag) rag.chest(p);
      else p.set(pose.x, pose.y + 1.24 - pose.crouch * 0.4, pose.z);
      p.addScaledVector(normal, 0.17);
      return true;
    };
    const at = new THREE.Vector3();
    if (plate(at)) this.w.blasts.ignite(at, d, normal, false, s, plate);
  }
  /** Now and then a hit sets off stores left on the field, well clear of the player. */
  private ignite(h: THREE.Vector3, group: Group) {
    const v = this.victim,
      c = v ? v.pos : this.w.cam.position, // behind a menu there is only the camera to keep clear of
      clear = !v ? 75 : group === MAIN ? 17 : 26;
    if (this.cook > 0 || Math.hypot(h.x - c.x, h.z - c.z) < clear) return;
    this.cook = 0.7 + Math.random() * 1.6;
    const s = 1.1 + Math.random() * 1.1;
    this.w.blasts.fuel(new THREE.Vector3(h.x, h.y + 0.6, h.z), s, true, 0.4);
    this.scatter(h, 2 + s * 2.2, 8);
  }
  /** Throw everyone near a blast away from it. */
  private scatter(p: THREE.Vector3, reach: number, push: number) {
    for (const s of this.w.soldiers.all)
      if (s.id && s.active && s.alive && s.mode !== 'hold') {
        const d = Math.hypot(s.x - p.x, s.z - p.z) || 1;
        if (d < reach) this.w.soldiers.down(s, ((s.x - p.x) / d) * push, push * 0.64, ((s.z - p.z) / d) * push);
      }
  }
  wreck(c: Craft) {
    const p = c.p.clone().add(DECK);
    this.w.blasts.fuel(p, 2.7, true, 1, this.glow(p));
    this.onWreck(p);
    const h = c.p.y - this.w.terrain.at(c.p.x, c.p.z);
    if (h > 4) {
      // it comes down beside the way inland, never across it or on top of the player
      const t = Math.max(0.5, (Math.sqrt(36 + 14 * h) - 6) / 7),
        me = this.victim ? this.victim.pos.x : 0,
        x = c.p.x < me ? Math.min(-34, me - 28, c.p.x + rnd(-14, 8)) : Math.max(34, me + 28, c.p.x + rnd(-8, 14));
      c.mode = 'fall';
      c.v.set(Math.max(-30, Math.min(30, (x - c.p.x) / t)), -6, Math.max(-34, (INLAND - c.p.z) / t, Math.min(-10, c.vel.z * 0.8)));
      c.burnt = true;
    } else {
      c.burnt = true;
      c.thrust = 0;
      this.scatter(p, 13, 11);
    }
  }

  /** Craft go up one after another, so only those close by light the whole field. */
  private glow(p: THREE.Vector3) {
    return Math.min(1, Math.max(0.08, 1.2 - p.distanceTo(this.w.cam.position) / 75));
  }
  /** A craft shot out of the air hits the ground. */
  crash(c: Craft) {
    const p = c.p.clone().add(new THREE.Vector3(0, 1.5, 0));
    this.w.blasts.fuel(p, 2.4, true, 1, this.glow(p));
    this.scatter(p, 13, 11);
    this.onWreck(p);
  }

  update(dt: number, v: Victim | null) {
    const { weapon, terrain } = this.w;
    const e = weapon.eye;
    this.t += dt;
    this.hurtTick -= dt;
    this.cook -= dt;
    this.victim = v;
    if (this.lock) {
      // the three lowest ports converge on the last firing position
      this.hit.copy(this.lock);
      const c = Math.min(1, this.t / this.chargeTime);
      if (this.state === 'charge') {
        weapon.charge = c;
        // ranging shots walk in towards the mark
        const a = this.t * 2.1,
          r = 13 - c * 7.5;
        this.volley(SPECIAL, 0, V.set(this.lock.x + Math.cos(a) * r, 0, this.lock.z - Math.abs(Math.sin(a)) * r), RANGING, dt, 4 + c * 9);
        if (c >= 1) {
          this.state = 'sweep';
          this.t = 0;
          this.struck = false;
          this.audio.at('cannon', e, 7, 0.55);
        }
      } else if (this.state === 'sweep') {
        if (this.t < 1.3) for (let i = 0; i < HIGH; i++) this.volley(MAIN, i, this.lock, LOCKED, dt);
        if (this.t > 1.9) {
          this.state = 'idle';
          this.lock = null;
          this.cool = 6;
          this.onSweepEnd();
        }
      }
    } else if (!this.active) {
      this.state = 'idle';
      weapon.charge = Math.max(0, weapon.charge - dt);
    } else if (this.state === 'idle') {
      weapon.charge = Math.max(0, weapon.charge - dt * 0.9);
      this.cool -= dt;
      if (this.cool <= 0 && v) this.begin(v.pos);
    } else if (this.state === 'charge') {
      const c = Math.min(1, this.t / this.chargeTime);
      weapon.charge = c;
      if (v) this.track(v, dt);
      this.aim.lerpVectors(this.from, this.to, 0.04 * c);
      this.hit.copy(this.aim);
      // ranging shots show where the sweep will start
      if (c > 0.3) this.volley(SPECIAL, 0, this.aim, RANGING, dt, 5 + c * 8);
      if (c >= 1) {
        this.state = 'sweep';
        this.t = 0;
        this.audio.at('cannon', e, 7, 0.55);
      }
    } else {
      const u = Math.min(1, this.t / this.sweepTime),
        k = u * u * (3 - 2 * u) * 0.35 + u * 0.65;
      if (v && this.eta > 0.45) this.track(v, dt);
      this.aim.lerpVectors(this.from, this.to, k);
      this.aim.y = terrain.at(this.aim.x, this.aim.z);
      const d = V.copy(this.aim).sub(e).normalize();
      this.hit.copy(e).addScaledVector(d, this.trace(e, d.clone(), 700).t);
      weapon.charge = 1 - u * 0.7;
      this.volley(MAIN, 0, this.aim, { ...GUN, deep: GUN.deep * Math.max(0.4, this.glide(this.aim) / 7) }, dt);
      if (u >= 1) {
        this.state = 'idle';
        this.sweeps++;
        this.cool = this.coolRange[0] + Math.random() * (this.coolRange[1] - this.coolRange[0]);
        this.onSweepEnd();
      }
    }
    for (const b of this.batteries) if (!this.lock || b.port >= HIGH) this.serve(b, dt, v);
  }

  /** Run one battery: finish its burst, or find it the next thing to shoot at. */
  private serve(b: Battery, dt: number, v: Victim | null) {
    if (!b.dur) {
      b.wait -= dt * this.harass;
      if (this.harass <= 0 || b.wait > 0) return;
      const c = b.port >= HIGH ? this.quarry() : null,
        beat = c || (b.port >= HIGH && Math.random() < 0.55) ? null : this.beat(b.port, v);
      b.t = 0;
      if (c) {
        b.craft = c;
        b.dur = rnd(1.3, 2.4);
        b.a.set(rnd(-1, 1), rnd(-0.5, 1), rnd(-1, 1)).setLength(26);
      } else if (beat) {
        [b.a, b.b] = beat;
        b.dur = rnd(0.9, 2);
      } else b.wait = rnd(0.3, 0.9);
      return;
    }
    b.t += dt;
    const u = b.t / b.dur,
      c = b.craft;
    if (u >= 1 || (c && (!c.active || c.burnt || c.mode !== 'land'))) {
      b.dur = 0;
      b.craft = null;
      b.wait = rnd(0.35, 1.5);
    } else if (c) {
      // the first shots go wide, then the stream walks onto the craft and leads it down
      const off = Math.max(0, 1 - b.t / 0.55),
        lead = c.p.distanceTo(this.w.weapon.ports[b.port].at) / FLAK.speed;
      this.volley(
        SIDE,
        b.port,
        V.copy(c.p)
          .addScaledVector(c.vel, lead)
          .addScaledVector(b.a, off * off)
          .add(DECK),
        FLAK,
        dt,
      );
    } else this.volley(SIDE, b.port, V.lerpVectors(b.a, b.b, u), SUPPRESS, dt);
  }
  /** The craft in the air that fewest ports are on, those about to set down first. None is taken until it is low enough in the sky for the player to see it hit. */
  private quarry() {
    let best: Craft | null = null,
      bv = Infinity;
    const eye = this.w.cam.position;
    for (const c of this.w.ships.list) {
      const h = c.p.y - c.to.y;
      if (!c.active || c.burnt || c.mode !== 'land' || h < 9 || h > Math.max(50, Math.hypot(c.p.x - eye.x, c.p.z - eye.z) * 0.62)) continue;
      const q = this.batteries.filter((b) => b.craft === c).length * 130 + h + Math.random() * 50;
      if (q < bv) [best, bv] = [c, q];
    }
    return best;
  }
  /** A stretch of ground to rake, mostly where there are men on it, and clear of the player so his own fight stays readable. */
  private beat(port: number, v: Victim | null): [THREE.Vector3, THREE.Vector3] | null {
    const me = v ? v.pos : new THREE.Vector3(0, 0, -20),
      all = this.w.soldiers.all,
      z = (q: number) => Math.min(26, Math.max(SHIELD_Z + 34, q));
    for (let i = 0; i < 16; i++) {
      const s = all[1 + Math.floor(Math.random() * (all.length - 1))],
        men = i < 10 && port < HIGH && Math.random() < 0.65;
      if (men && (!s.active || !s.alive || s.mode === 'hold')) continue;
      const dir = Math.random() < 0.5 ? -1 : 1,
        x = men ? s.x - dir * rnd(5, 14) : me.x + dir * rnd(38, 100),
        a = new THREE.Vector3(x, 0, z(men ? s.z + rnd(-5, 5) : me.z + rnd(-60, 30))),
        b = new THREE.Vector3(men ? s.x + dir * rnd(8, 24) : x + rnd(-24, 24), 0, z(a.z + rnd(-9, 9)));
      const far = Math.abs(a.z - me.z) > 60,
        split = (a.x - me.x) * (b.x - me.x) < 0;
      if (far || (!split && Math.min(Math.abs(a.x - me.x), Math.abs(b.x - me.x)) > 25)) return [a, b];
    }
    return null;
  }
  get threat() {
    const on = this.state !== 'idle';
    const p = this.state === 'sweep' ? this.hit : this.from;
    return { x: p.x, z: p.z, on };
  }
}
