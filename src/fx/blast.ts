import * as THREE from 'three';
import type { Effect } from '../audio/samples';
import type { Terrain } from '../world/terrain';
import type { GroundMap } from '../world/groundmap';
import type { Lights } from './lights';
import type { Particles } from './particles';

export const FIRE = new THREE.Color(1, 0.42, 0.13);
export const COOL = new THREE.Color(0.55, 0.75, 1);
export interface Sfx {
  at(name: Effect, p: THREE.Vector3, gain?: number, rate?: number): void;
}
const r = (a: number, b: number) => a + Math.random() * (b - a);
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/** Trauma-based camera shake. */
export class Shaker {
  private trauma = 0;
  private t = 0;
  rumble = 0;
  readonly offset = V();
  readonly rot = V();
  add(k: number, cap = 1) {
    if (this.trauma < cap) this.trauma = Math.min(cap, this.trauma + k);
  }
  update(dt: number) {
    this.t += dt;
    this.trauma = Math.max(0, this.trauma - dt * 0.85);
    const k = this.trauma * this.trauma + this.rumble * 0.1,
      n = (f: number, s: number) => Math.sin(this.t * f + s) * 0.6 + Math.sin(this.t * f * 2.3 + s * 3.1) * 0.4;
    this.offset.set(n(31, 1), n(37, 4), n(29, 8)).multiplyScalar(k * 0.26);
    this.rot.set(n(33, 2), n(27, 5), n(23, 9)).multiplyScalar(k * 0.042);
  }
  reset() {
    this.trauma = this.rumble = 0;
  }
}

interface HotSpot {
  p: THREE.Vector3;
  owner: object;
  follow: (p: THREE.Vector3) => boolean;
  hull: boolean;
  age: number;
  life: number;
  next: number;
  smoke: number;
}

/** Composite explosions: light, fireball, smoke, soil, sparks, scorch and shake from one call. */
export class Blasts {
  constructor(
    private fx: Particles,
    private lights: Lights,
    private ground: GroundMap,
    private terrain: Terrain,
    private shake: Shaker,
    private sfx: Sfx,
    private cam: () => THREE.Vector3,
  ) {}

  private fires: HotSpot[] = [];

  reset() {
    this.fires.length = 0;
  }

  /** A hot scar stays on the struck plate. Detached spray, flames and smoke move independently. */
  ignite(
    p: THREE.Vector3,
    d: THREE.Vector3,
    normal: THREE.Vector3,
    hull: boolean,
    owner: object,
    follow: HotSpot['follow'],
  ) {
    const ground = this.terrain.at(p.x, p.z);
    const spray = d.clone().reflect(normal).addScaledVector(normal, 0.38).normalize();
    this.fx.sparkBurst(p, spray, hull ? 28 : 16, hull ? 28 : 10, 0.84, 12, hull ? 0.021 : 0.0055, ground);
    this.fx.puff('glow', p, V(), hull ? 0.25 : 0.13, hull ? 1.2 : 0.22, hull ? 3.4 : 0.62, { heat: 15 });
    if (!hull) {
      this.lights.flash(p, FIRE, 31, 0.21, 0.38);
      this.sfx.at('sizzle', p, 0.44);
    }

    // Several hundred bolts can arrive in a salvo. Feed existing fires instead of stacking emitters.
    let count = 0;
    for (const f of this.fires) {
      if (f.owner !== owner || !f.follow(f.p)) continue;
      if (f.p.distanceToSquared(p) < (hull ? 8 : 1)) {
        f.age = 0;
        return;
      }
      count++;
    }
    if (count >= (hull ? 4 : 1)) return;
    if (hull) {
      // One metal crack per new puncture, even when a burst lands on the same plate.
      this.lights.flash(p, FIRE, 195, 0.27, 1.35);
      this.sfx.at('clank', p, 0.85, 0.64);
      this.sfx.at('sizzle', p, 0.63, 0.77);
    }
    if (this.fires.length >= 32) this.fires.shift();
    this.fires.push({ p: p.clone(), hull, owner, follow, age: 0, life: hull ? r(9, 15) : r(0.72, 1.18), next: 0, smoke: 0 });
  }

  update(dt: number) {
    if (dt <= 0) return;
    for (let i = this.fires.length - 1; i >= 0; i--) {
      const f = this.fires[i];
      f.age += dt;
      if (f.age >= f.life || !f.follow(f.p)) {
        this.fires.splice(i, 1);
        continue;
      }
      const { p, hull } = f;
      const far = p.distanceToSquared(this.cam()) > 110 * 110;
      const heat = Math.min(1, (1 - f.age / f.life) * 2.7);
      const size = (hull ? 1.75 : 0.235) * (0.4 + heat * 0.6);
      f.next -= dt;
      f.smoke -= dt;
      if (f.next <= 0) {
        f.next += far ? 0.14 : 0.064;
        const s = size * r(0.78, 1.28);
        const at = p.clone().add(V(r(-0.25, 0.25) * s, 0.04, r(-0.23, 0.23) * s));
        const up = V(r(0.1, 0.82), r(0.64, 1.85), r(-0.14, 0.51)).multiplyScalar(s);
        this.fx.puff('flame', at, up, hull ? r(0.4, 0.84) : r(0.17, 0.35), s * 0.58, 1.38 * s, { heat, lift: 1.5, alpha: 0.9 });
        this.fx.puff('glow', at, up, 0.29, 0.8 * s, 1.65 * s, { heat: heat * 2.4 });
        if (!far) {
          // Slow fragments rise in the convection column before falling back down.
          for (let j = 0; j < (hull ? 3 : 1); j++) {
            const wind = V(r(-0.74, 1.85), r(1.4, 4.3), r(-0.84, 1.05)).multiplyScalar(Math.sqrt(s));
            this.fx.spark(at, wind, r(0.65, 2.2), r(4, 11) * heat, hull ? 0.019 : 0.005, r(0.08, 0.38));
          }
        }
      }
      if (f.smoke <= 0) {
        f.smoke += far ? 0.39 : 0.22;
        const at = p.clone().add(V(0, 0.57 * size, 0));
        const drift = V(r(0.5, 1.8), r(1.8, 3.6), r(0.2, 0.78)).multiplyScalar(Math.sqrt(size));
        this.fx.puff('smoke', at, drift, hull ? r(3.2, 6.8) : r(1.1, 2.1), 0.52 * size, 2.65 * size, {
          drag: 0.32, lift: 0.6, alpha: 0.28 + 0.29 * heat,
        });
        if (hull && !far) this.lights.flash(at, FIRE, 24 * size * size, 0.52, size * 0.85);
      }
    }
  }

  private feel(p: THREE.Vector3, k: number) {
    const d = p.distanceTo(this.cam());
    // Stacked impacts top out at 81% shake after squaring. Direct damage and scripted jolts keep their range.
    this.shake.add(k / (1 + (d / 16) ** 1.6), 0.9);
    return d;
  }

  /** Fuel-air burst for craft and heavy wreckage; kick scales how hard it shakes the camera, glow how far it lights the field. */
  fuel(p: THREE.Vector3, s = 1, soot = true, kick = 1, glow = 1) {
    const g = this.terrain.at(p.x, p.z),
      near = Math.min(1, p.distanceTo(this.cam()) / (20 * s)); // a burst in the player's face must not white out the screen
    this.lights.flash(p.clone().add(V(0, 1.5 * s, 0)), FIRE, 2600 * s * s * glow * (0.12 + 0.88 * near * near), 1.3, 2.4 * s);
    this.fx.puff('glow', p, V(), 0.28, (1.6 + 3.4 * near) * s, (3.4 + 7.6 * near) * s, { heat: 1.2 + 24.8 * near ** 3 });
    for (let i = 0; i < 13; i++) {
      const d = V(r(-1, 1), r(0.05, 1), r(-1, 1)).normalize();
      this.fx.puff(
        'fire',
        p.clone().addScaledVector(d, r(0, 1.3) * s),
        d.multiplyScalar(r(3, 12) * s),
        r(1.1, 2.6),
        r(1.2, 2.2) * s,
        r(3.6, 6.4) * s,
        { drag: 2.4, lift: 2.2, heat: r(1.0, 1.5), alpha: 0.9 },
      );
    }
    if (soot)
      for (let i = 0; i < 9; i++)
        this.fx.puff(
          'smoke',
          p.clone().add(V(r(-2, 2) * s, r(1, 4) * s, r(-2, 2) * s)),
          V(r(-1, 1), r(2, 6), r(-1, 1)).multiplyScalar(s),
          r(5, 9),
          r(2, 3) * s,
          r(7, 13) * s,
          { drag: 0.7, lift: 0.5, alpha: 0.62, delay: r(0.15, 0.9) },
        );
    this.fx.sparkBurst(p, V(0, 0.8, 0), Math.round(70 * s), 27 * Math.sqrt(s), 1.3, 9, 0.022, g);
    if (p.y - g < 5 * s) {
      this.soil(p, s * 0.8);
      this.ground.stamp(p.x, p.z, 4.6 * s, 0.35, 0.95);
    }
    const d = this.feel(p, 1.5 * s * kick);
    this.sfx.at(d < 60 ? 'boom' : 'boomFar', p, Math.min(1.4, 0.8 * s));
    this.sfx.at('debris', p, 0.5 * s);
  }
  /** Mud and water thrown up by a hit. */
  soil(p: THREE.Vector3, s = 1) {
    const y = Math.max(this.terrain.at(p.x, p.z), 0);
    for (let i = 0; i < 7; i++) {
      const a = r(0, 6.28),
        v = r(0.5, 3);
      this.fx.puff(
        'mud',
        V(p.x + Math.cos(a) * 0.4 * s, y + 0.2, p.z + Math.sin(a) * 0.4 * s),
        V(Math.cos(a) * v, r(6, 13), Math.sin(a) * v).multiplyScalar(Math.sqrt(s)),
        r(0.9, 1.9),
        r(0.4, 0.8) * s,
        r(1.6, 3.2) * s,
        { drag: 1.3, lift: -11, alpha: 0.86 },
      );
    }
    for (let i = 0; i < 3; i++)
      this.fx.puff(
        'steam',
        V(p.x + r(-1, 1) * s, y + 0.4, p.z + r(-1, 1) * s),
        V(r(-2, 2), r(0.6, 2), r(-2, 2)),
        r(1.6, 3.4),
        r(0.8, 1.4) * s,
        r(3, 5.5) * s,
        { drag: 1.6, alpha: 0.34 },
      );
  }
  /** Small hot hit, grenade-scale. */
  hit(p: THREE.Vector3, dir: THREE.Vector3, s = 1) {
    this.lights.flash(p, FIRE, 260 * s, 0.35, 0.8);
    this.fx.puff('glow', p, V(), 0.16, 0.8 * s, 2.0 * s, { heat: 10 });
    this.fx.sparkBurst(p, dir, Math.round(26 * s), 17, 0.75, 9, 0.014, this.terrain.at(p.x, p.z));
    for (let i = 0; i < 2; i++)
      this.fx.puff('smoke', p, V(r(-1, 1), r(1, 3), r(-1, 1)), r(1.4, 2.6), 0.3 * s, r(1.4, 2.4) * s, { alpha: 0.42, lift: 0.6 });
    this.feel(p, 0.28 * s);
    this.sfx.at('sizzle', p, 0.55 * s);
  }
  /** One bolt arriving: a hot pit and a spurt of mud, or sparks off stone and steel. */
  bolt(p: THREE.Vector3, d: THREE.Vector3, on: 'ground' | 'solid', s = 1) {
    const far = p.distanceTo(this.cam()),
      y = Math.max(this.terrain.at(p.x, p.z), 0);
    if (Math.random() < 0.45) this.lights.flash(p, FIRE, 170 * s, 0.17, 0.7);
    this.fx.puff('glow', p, V(), 0.11, 0.8 * s, 1.9 * s, { heat: 9 });
    if (on === 'ground') {
      this.ground.stamp(p.x, p.z, r(0.55, 1) * s, 0.9, 0.85);
      this.fx.puff(
        'mud',
        V(p.x, y + 0.1, p.z),
        V(d.x * 2.5 + r(-1.8, 1.8), r(5, 12), d.z * 2.5 + r(-1.8, 1.8)),
        r(0.8, 1.4),
        0.3 * s,
        r(1.2, 2.3) * s,
        {
          drag: 1.2,
          lift: -11.5,
          alpha: 0.86,
        },
      );
      if (Math.random() < 0.3)
        this.fx.puff('fire', V(p.x, y + 0.2, p.z), V(r(-1.5, 1.5), r(3, 7), r(-1.5, 1.5)), r(0.35, 0.8), 0.4 * s, r(1.3, 2.3) * s, {
          drag: 1.8,
          heat: 1.3,
          alpha: 0.75,
        });
      if (Math.random() < 0.28)
        this.fx.puff('steam', V(p.x, y + 0.3, p.z), V(r(-1, 1), r(1, 2.6), r(-1, 1)), r(1.8, 3.4), 0.7 * s, r(2.6, 4.6) * s, {
          drag: 1.1,
          lift: 0.4,
          alpha: 0.34,
        });
    } else if (Math.random() < 0.4) {
      this.fx.puff('smoke', p, V(r(-0.3, 1), r(1, 3), r(-0.5, 1)), r(1, 2), 0.25 * s, r(1.1, 2) * s, { alpha: 0.4, lift: 0.6 });
      this.fx.puff('flame', p, V(-d.x, 0.45, -d.z), r(0.26, 0.7), 0.19 * s, 0.67 * s);
    }
    this.fx.sparkBurst(
      p,
      on === 'ground' ? V(d.x, Math.abs(d.y) + 0.45, d.z) : V(-d.x, 0.42 - d.y, -d.z),
      Math.round((on === 'ground' ? 4 : 8) * (far < 90 ? 1 : 0.5) + Math.random()),
      19,
      0.85,
      9,
      0.015,
      y,
    );
    this.feel(p, 0.05 * s);
    if (far < 75 && Math.random() < 0.4) this.sfx.at('zap', p, 0.55 * s);
  }
}
