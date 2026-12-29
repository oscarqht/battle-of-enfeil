import * as THREE from 'three';
import { G, MAX_POINTS } from '../render/globals';

interface Light {
  p: THREE.Vector3;
  c: THREE.Color;
  i: number;
  t: number;
  life: number;
  r: number;
  /** Hangs inside the bay around the camera; share of it that reaches the camera. */
  within: boolean;
  seen: number;
  hold?: () => number;
}

/** Short-lived point lights; the strongest few near the camera reach the shaders. */
export class Lights {
  private live: Light[] = [];
  flash(p: THREE.Vector3, c: THREE.Color, intensity: number, life: number, radius = 1) {
    this.live.push({ p: p.clone(), c, i: intensity, t: 0, life, r: radius, within: false, seen: 1 });
    if (this.live.length > 40)
      this.live.splice(
        Math.max(
          0,
          this.live.findIndex((l) => l.life < 0.4),
        ),
        1,
      ); // brief impact flashes give way before a fireball does
  }
  /** Persistent light whose strength is polled each frame; return a negative value to remove it. */
  steady(p: THREE.Vector3, c: THREE.Color, radius: number, f: () => number) {
    this.live.push({ p, c, i: 0, t: 0, life: Infinity, r: radius, within: false, seen: 1, hold: f });
  }
  /** `within` tells which lights hang inside the bay around the camera; the others reach it only through the hatch. */
  update(dt: number, cam: THREE.Vector3, within: (p: THREE.Vector3) => boolean) {
    for (const l of this.live) {
      l.t += dt;
      if (l.hold) l.i = l.hold();
    }
    this.live = this.live.filter((l) => l.t < l.life && l.i >= 0);
    const k = (l: Light) => {
      if (l.hold) return l.i;
      const u = 1 - l.t / l.life;
      return l.i * u * u * Math.min(1, 0.22 + l.t / 0.06);
    }; // a short attack keeps flashes from strobing
    const here = within(cam),
      hatch = G.uRoof.value.z;
    for (const l of this.live) l.seen = (l.within = within(l.p)) === here ? 1 : hatch;
    const s = this.live.map((l) => ({ l, v: k(l), w: (k(l) * l.seen) / (l.p.distanceToSquared(cam) + 60) })).sort((a, b) => b.w - a.w);
    for (let i = 0; i < MAX_POINTS; i++) {
      const e = s[i];
      if (e && e.v > 0.01) {
        G.uPtIn.value[i] = e.l.within ? 1 : 0;
        G.uPtP.value[i].set(e.l.p.x, e.l.p.y, e.l.p.z, e.l.r);
        G.uPtC.value[i].set(e.l.c.r, e.l.c.g, e.l.c.b, e.v);
      } else G.uPtC.value[i].w = 0;
    }
  }
  flux(p: THREE.Vector3) {
    let f = 0;
    for (const l of this.live) {
      const u = l.hold ? 1 : (1 - l.t / l.life) * Math.sqrt(Math.min(1, 0.22 + l.t / 0.06));
      f += (l.i * u * u * l.seen) / (l.p.distanceToSquared(p) + l.r * l.r + 4);
    }
    return f;
  }
  reset() {
    this.live = this.live.filter((l) => l.hold);
  }
  clear() {
    this.live = [];
  }
}
