import type { Page } from '@playwright/test';

/** What the game exposes with ?telemetry; the bot only reads it, all actions go through real key and mouse events. */
export interface Snap {
  state: string;
  phase: string;
  t: number;
  checkpoint: string;
  retries: number;
  pos: [number, number, number];
  yaw: number;
  pitch: number;
  stance: string;
  hp: number;
  stamina: number;
  crouched: boolean;
  exposure: number;
  why: string;
  speed: number;
  beam: { active: boolean; state: 'idle' | 'charge' | 'sweep'; cool: number; eta: number; lock: boolean; hit: [number, number, number] };
  cannon: {
    yaw: number;
    pitch: number;
    shots: number;
    charge: number;
    recoil: number;
    wrecked: boolean;
    target?: [number, number, number];
    x: number;
    z: number;
  };
  sled: { x: number; z: number; yaw: number };
  spots: [number, number, number][];
  alive: number;
  casualties: number;
  overload: number;
  ridge: number;
  shield: number;
  weapon: number;
  arcs: [number, number, number][];
  scale: number;
  size: [number, number];
  tris: number;
  calls: number;
}
/** Time budget counted in the game's own seconds, so a busy machine that runs the game slowly does not fail a test; real time caps it at six times as long. */
export function budget(seconds: number) {
  const from = Date.now();
  let played = 0,
    last: number | null = null;
  return (s: Snap) => {
    if (last !== null && s.t > last) played += s.t - last;
    last = s.t;
    const real = (Date.now() - from) / 1000;
    return real > seconds && (played > seconds || real > seconds * 6);
  };
}
export const snap = (p: Page) => p.evaluate(() => (window as unknown as { __sb: { snapshot(): Snap } }).__sb.snapshot());
/** Plan a walkable line around solids on a 0.7 m grid (reads the collision field, never moves anything). */
const route = (p: Page, a: [number, number], b: [number, number], clear = 0.5) =>
  p.evaluate(
    ([x0, z0, x1, z1, clear]) => {
      const w = (
        window as unknown as {
          __sb: { world: { field: { dist(x: number, y: number, z: number): number }; terrain: { at(x: number, z: number): number } } };
        }
      ).__sb.world;
      const S = 0.7,
        minX = Math.min(x0, x1) - 13,
        minZ = Math.min(z0, z1) - 9,
        nx = Math.ceil((Math.abs(x1 - x0) + 26) / S),
        nz = Math.ceil((Math.abs(z1 - z0) + 18) / S);
      const id = (i: number, j: number) => j * nx + i;
      const cost = new Float32Array(nx * nz).fill(-1);
      const at = (i: number, j: number) => {
        const k = id(i, j);
        if (cost[k] < 0) {
          const x = minX + i * S,
            z = minZ + j * S,
            y = w.terrain.at(x, z);
          const d = Math.min(w.field.dist(x, y + 0.8, z), w.field.dist(x, y + 1.4, z));
          cost[k] = d < clear ? 1e6 : 1 + Math.max(0, 1 - d) * 1.2;
        }
        return cost[k];
      };
      const cell = (x: number, z: number): [number, number] => [Math.round((x - minX) / S), Math.round((z - minZ) / S)];
      const [si, sj] = cell(x0, z0),
        [ti, tj] = cell(x1, z1);
      const g = new Float32Array(nx * nz).fill(1e9),
        from = new Int32Array(nx * nz).fill(-1);
      const open: [number, number][] = [[0, id(si, sj)]];
      g[id(si, sj)] = 0;
      let guard = 0;
      while (open.length && guard++ < 14000) {
        let bi = 0;
        for (let q = 1; q < open.length; q++) if (open[q][0] < open[bi][0]) bi = q;
        const [, k] = open.splice(bi, 1)[0];
        const i = k % nx,
          j = (k / nx) | 0;
        if (i === ti && j === tj) break;
        for (let dj = -1; dj <= 1; dj++)
          for (let di = -1; di <= 1; di++) {
            if (!di && !dj) continue;
            const a = i + di,
              b = j + dj;
            if (a < 0 || b < 0 || a >= nx || b >= nz) continue;
            const near = Math.hypot(a - ti, b - tj) < 1.6 || Math.hypot(a - si, b - sj) < 1.6;
            const c = near ? 1 : at(a, b);
            if (c > 1e5) continue;
            const mx = minX + (i + di / 2) * S,
              mz = minZ + (j + dj / 2) * S,
              my = w.terrain.at(mx, mz);
            if (Math.min(w.field.dist(mx, my + 0.8, mz), w.field.dist(mx, my + 1.1, mz)) < 0.2) continue;
            const n = g[k] + Math.hypot(di, dj) * c,
              q = id(a, b);
            if (n < g[q]) {
              g[q] = n;
              from[q] = k;
              open.push([n + Math.hypot(a - ti, b - tj), q]);
            }
          }
      }
      const path: [number, number][] = [[x1, z1]];
      let k = from[id(ti, tj)];
      let n = 0;
      while (k >= 0 && k !== id(si, sj) && n++ < 400) {
        path.push([minX + (k % nx) * S, minZ + ((k / nx) | 0) * S]);
        k = from[k];
      }
      path.reverse();
      return path.filter((_, i) => i % 3 === 2 || i === path.length - 1);
    },
    [a[0], a[1], b[0], b[1], clear] as const,
  );
const wrap = (a: number) => {
  a %= Math.PI * 2;
  return a > Math.PI ? a - Math.PI * 2 : a < -Math.PI ? a + Math.PI * 2 : a;
};
const HAUL: [number, number][] = [
  [0, -160],
  [1.6, -174],
  [2.4, -186],
  [0.4, -198],
  [0.6, -212],
  [1.4, -224],
  [0.9, -238],
  [1.2, -250],
  [1.4, -257],
  [1.0, -268],
  [0.4, -290],
  [0.2, -308],
  [0, -345],
];

export class Bot {
  private keys = new Set<string>();
  private mx = 0;
  private my = 0;
  private down = false;
  log: string[] = [];
  private last = '';
  private commit: [number, number] | null = null;
  private path: [number, number][] = [];
  private goal: [number, number] | null = null;
  private stuck = 0;
  /** Stalls on the way to the present goal, and the step back taken when planning again does not help. */
  private jams = 0;
  private aside: [number, number, number] | null = null;
  private side = 1;
  private at = 0;
  private dt = 0.03;
  private fx = 0;
  private fy = 0;
  private p: Page;
  private w: number;
  private h: number;
  constructor(p: Page, w = 1280, h = 720) {
    this.p = p;
    this.w = w;
    this.h = h;
    this.mx = w / 2;
    this.my = h / 2;
  }

  async hold(want: string[]) {
    for (const k of [...this.keys])
      if (!want.includes(k)) {
        await this.p.keyboard.up(k);
        this.keys.delete(k);
      }
    for (const k of want)
      if (!this.keys.has(k)) {
        await this.p.keyboard.down(k);
        this.keys.add(k);
      }
  }
  async tap(k: string) {
    await this.p.keyboard.press(k, { delay: 45 });
  }
  async mouse(on: boolean) {
    if (on === this.down) return;
    this.down = on;
    if (on) await this.p.mouse.down();
    else await this.p.mouse.up();
  }
  /** Steer the view by an error in radians, eased like a wrist: rate-limited and frame-rate independent. */
  async turn(dy: number, dp: number, k = 0.0021, kp = 0.0019, speed = 6, max = 2.6) {
    const e = 1 - Math.exp(-speed * this.dt),
      m = max * this.dt,
      c = (v: number) => Math.max(-m, Math.min(m, v * e));
    this.fx += -c(dy) / k;
    this.fy += -c(dp) / kp;
    const sx = Math.round(this.fx),
      sy = Math.round(this.fy);
    if (!sx && !sy) return;
    this.fx -= sx;
    this.fy -= sy;
    let x = this.mx + sx,
      y = this.my + sy;
    if (!this.locked && (x < 4 || y < 4 || x > this.w - 4 || y > this.h - 4)) {
      x = Math.max(4, Math.min(this.w - 4, x));
      y = Math.max(4, Math.min(this.h - 4, y));
    }
    this.mx = x;
    this.my = y;
    await this.p.mouse.move(x, y);
  }
  locked = false;
  /** Look at a world point. */
  private async gaze(s: Snap, x: number, y: number, z: number, speed = 4) {
    const dx = x - s.pos[0],
      dz = z - s.pos[2],
      d = Math.hypot(dx, dz) || 1;
    await this.turn(
      wrap(Math.atan2(-dx, -dz) - s.yaw),
      Math.max(-0.25, Math.min(0.34, Math.atan2(y - s.pos[1] - 1.6, d))) - s.pitch,
      0.0021,
      0.0019,
      speed,
      1.9,
    );
  }
  reset() {
    this.commit = null;
    this.goal = this.aside = null;
    this.path = [];
    this.stuck = this.jams = 0;
  }

  /** Walk towards a point with WASD relative to the camera; returns the distance left. */
  async go(s: Snap, x: number, z: number, o: { sprint?: boolean; look?: [number, number]; stop?: number; pitch?: number } = {}) {
    const dx = x - s.pos[0],
      dz = z - s.pos[2],
      d = Math.hypot(dx, dz);
    if (d < (o.stop ?? 0.45)) {
      await this.hold([]);
      return d;
    }
    const [lx, lz] = o.look ?? [s.pos[0] + (dx / d) * 14 - s.pos[0] * 0.25, s.pos[2] + (dz / d) * 14 - 12];
    const face = Math.atan2(-(lx - s.pos[0]), -(lz - s.pos[2]));
    await this.turn(wrap(face - s.yaw), (o.pitch ?? 0.035) - s.pitch, 0.0021, 0.0019, 5);
    const rel = wrap(Math.atan2(-dx, -dz) - s.yaw);
    const f = Math.cos(rel),
      r = -Math.sin(rel);
    const k: string[] = [];
    if (f > 0.38) k.push('KeyW');
    if (f < -0.38) k.push('KeyS');
    if (r > 0.38) k.push('KeyD');
    if (r < -0.38) k.push('KeyA');
    if (o.sprint && s.stamina > 0.06) k.push('ShiftLeft');
    await this.hold(k);
    return d;
  }
  /** Follow a planned route to a point; replans when the goal moves or progress stalls. */
  private async travel(
    s: Snap,
    x: number,
    z: number,
    o: { sprint?: boolean; stop?: number; look?: [number, number]; clear?: number } = {},
  ) {
    const left = Math.hypot(x - s.pos[0], z - s.pos[2]);
    if (left < (o.stop ?? 0.5)) {
      this.goal = null;
      await this.hold([]);
      return left;
    }
    if (this.aside) {
      await this.go(s, this.aside[0], this.aside[1], { stop: 0.2 });
      if ((this.aside[2] -= this.dt) < 0) this.aside = this.goal = null;
      return left;
    }
    this.stuck = s.speed < 0.35 ? this.stuck + this.dt : 0;
    const fresh = !this.goal || Math.hypot(this.goal[0] - x, this.goal[1] - z) > 0.8;
    if (fresh) this.jams = 0;
    else if (this.stuck > 1.2 && ++this.jams > 1 && s.beam.state === 'idle') {
      const dx = ((x - s.pos[0]) / left) * 1.6,
        dz = ((z - s.pos[2]) / left) * 1.6;
      this.side = -this.side;
      this.aside = [s.pos[0] - dx + dz * this.side, s.pos[2] - dz - dx * this.side, 0.9];
      this.stuck = 0;
      return left;
    }
    if (fresh || this.stuck > 1.2) {
      this.goal = [x, z];
      this.stuck = 0;
      this.path = await route(this.p, [s.pos[0], s.pos[2]], [x, z], o.clear);
    }
    while (this.path.length > 1 && Math.hypot(this.path[0][0] - s.pos[0], this.path[0][1] - s.pos[2]) < 0.9) this.path.shift();
    const [tx, tz] = this.path[0] ?? [x, z];
    await this.go(s, tx, tz, { sprint: o.sprint, stop: this.path.length > 1 ? 0.2 : (o.stop ?? 0.5), look: o.look });
    return left;
  }
  /** Eyes on the laser while it runs, on the weapon while it charges. */
  private async watch(s: Snap) {
    if (s.beam.state === 'sweep') await this.gaze(s, s.beam.hit[0], s.beam.hit[1] + 3, s.beam.hit[2], 3);
    else await this.gaze(s, 0, 62, s.weapon, 2.4);
  }
  private async crouch(s: Snap, on: boolean) {
    if (s.crouched !== on) await this.tap('KeyC');
  }

  async step(s: Snap) {
    if (`${s.phase}/${s.stance}` !== this.last) {
      this.last = `${s.phase}/${s.stance}`;
      this.log.push(`${s.phase}/${s.stance} z=${s.pos[2].toFixed(1)} hp=${s.hp.toFixed(0)}`);
    }
    if (s.state !== 'play') {
      await this.hold([]);
      await this.mouse(false);
      return;
    }
    switch (s.phase) {
      case 'drop':
        if (s.t > 9.5)
          await this.turn(
            (s.t > 24 && s.t < 40 ? -0.1 : Math.sin(s.t * 0.42) * 0.42 - 0.12) - s.yaw,
            (s.t > 26 ? -0.02 : 0.03) - s.pitch,
            0.0018,
            0.0016,
            1.6,
            0.6,
          );
        return;
      case 'advance':
        return this.advance(s, s.ridge + 9.5);
      case 'strike': {
        const c = s.spots
          .filter((q) => q[0] > 1 && Math.abs(q[1] - s.ridge - 3) < 5)
          .sort((a, b) => Math.hypot(a[0] - s.pos[0], a[1] - s.pos[2]) - Math.hypot(b[0] - s.pos[0], b[1] - s.pos[2]))[0];
        if (c && Math.hypot(c[0] - s.pos[0], c[1] - s.pos[2]) > 0.8) {
          await this.crouch(s, false);
          await this.travel(s, c[0], c[1], { sprint: true, stop: 0.6 });
          return;
        }
        await this.hold([]);
        if (s.t > 2.6) await this.crouch(s, true);
        await this.turn(
          wrap(Math.atan2(s.pos[0], s.pos[2] - s.weapon) - s.yaw),
          (s.t < 6 ? 0.24 : s.t < 11.7 ? 0.75 : s.t < 17 ? 0.46 : 0.2) - s.pitch,
          0.0021,
          0.0019,
          2.2,
          0.8,
        );
        return;
      }
      case 'cannon':
        return this.cannon(s);
      case 'haul':
      case 'breach':
        return this.haul(s);
      case 'under':
        return this.under(s);
      default:
        await this.hold([]);
    }
  }

  /** Bound from cover to cover between sweeps. */
  private async advance(s: Snap, goal: number) {
    const [x, , z] = s.pos;
    const near = s.spots.map((c) => ({ c, d: Math.hypot(c[0] - x, c[1] - z) })).sort((a, b) => a.d - b.d)[0];
    const covered = s.exposure < 0.01;
    const danger = s.beam.state !== 'idle' || s.beam.cool < 0.9;
    if (this.commit) {
      const d = Math.hypot(this.commit[0] - x, this.commit[1] - z);
      if (d < 0.7) {
        this.commit = null;
        await this.hold([]);
        await this.crouch(s, true);
        return;
      }
      await this.crouch(s, false);
      await this.travel(s, this.commit[0], this.commit[1], { sprint: d > 2.5, stop: 0.6 });
      return;
    }
    if (danger) {
      if (covered && s.crouched) {
        await this.hold([]);
        await this.watch(s);
        return;
      }
      if (near && near.d > 0.7) {
        await this.travel(s, near.c[0], near.c[1], { sprint: near.d > 3, stop: 0.6 });
        return;
      }
      await this.hold([]);
      await this.crouch(s, true);
      await this.watch(s);
      return;
    }
    const ahead = s.spots
      .filter((c) => c[1] < z - 6 && c[1] > z - 27 && Math.abs(c[0] - x) < 11 && c[1] > goal - 2)
      .sort((a, b) => a[1] - b[1]);
    const reach = (c: [number, number, number]) => Math.hypot(c[0] - x, c[1] - z) / 3.9;
    const pick = ahead.find((c) => reach(c) < s.beam.eta - 0.7);
    if (pick) {
      this.commit = [pick[0], pick[1]];
      return;
    }
    if (z - goal < 26 && (z - goal) / 4.2 < s.beam.eta - 0.7) {
      this.commit = [4, goal - 3];
      return;
    }
    if (!covered && near && near.d > 0.7) await this.travel(s, near.c[0], near.c[1], { sprint: true, stop: 0.6 });
    else {
      await this.hold([]);
      await this.crouch(s, true);
    }
  }

  private async cannon(s: Snap) {
    if (s.stance === 'breaker') {
      const yaw = wrap(Math.atan2(s.pos[0], s.pos[2] - s.weapon) - s.yaw);
      const pitch = 0.36 - s.pitch;
      await this.turn(yaw, pitch);
      const on = Math.abs(yaw) < 0.05 && Math.abs(pitch) < 0.05;
      await this.hold(on ? [s.cannon.shots === 1 ? 'KeyD' : 'KeyA'] : []);
      await this.mouse(on);
      return;
    }
    await this.mouse(false);
    if (s.cannon.target) {
      if (!s.beam.lock && !s.cannon.wrecked) return this.hold([]);
      const [x, , z] = s.cannon.target;
      const d = await this.go(s, x - 9, z + 11, { sprint: true, look: [x - 12, z + 30] });
      if (d < 1) {
        await this.crouch(s, true);
        await this.gaze(s, x, 2.5, z);
      }
      return;
    }
    const { x, z } = s.cannon;
    if (s.crouched) await this.crouch(s, false);
    if (Math.hypot(x - s.pos[0], z - s.pos[2]) < 2.25) {
      await this.hold([]);
      await this.tap('KeyE');
    } else if (s.pos[2] < s.ridge - 4) await this.travel(s, x, z + 1.45, { sprint: true, stop: 0.55 });
    else await this.travel(s, -7, s.ridge - 7, { sprint: true, stop: 1.4, clear: 0.6 });
  }

  private hitch(s: Snap): [number, number] {
    return [s.sled.x - Math.sin(s.sled.yaw) * 1.32, s.sled.z - Math.cos(s.sled.yaw) * 1.32];
  }
  private async haul(s: Snap) {
    const [x, , z] = s.pos;
    const threat = s.phase === 'haul' && s.beam.active && (s.beam.state !== 'idle' || s.beam.cool < 0.35);
    if (s.stance === 'haul') {
      if (threat) {
        await this.hold([]);
        await this.tap('KeyE');
        this.reset();
        return;
      }
      const wp = HAUL.find((h) => h[1] < z - 1.2) ?? [0, -345];
      await this.go(s, wp[0], wp[1], { sprint: s.phase === 'haul' && z > s.shield + 9 && s.stamina > 0.45, stop: 0.3 });
      return;
    }
    if (threat) {
      const opts = s.spots.map((c) => ({ x: c[0], z: c[1], d: Math.hypot(c[0] - x, c[1] - z) })).filter((c) => c.d < 13);
      const behind = { x: s.sled.x + Math.sin(s.sled.yaw) * 1.75, z: s.sled.z + Math.cos(s.sled.yaw) * 1.75, d: 0 };
      behind.d = Math.hypot(behind.x - x, behind.z - z);
      /* the bomb is too low to hide behind once the weapon looks down on it */ const best = [
        ...opts,
        { ...behind, d: behind.d + (z - s.weapon < 100 ? 10 : 3) },
      ].sort((a, b) => a.d - b.d)[0];
      const d = Math.hypot(best.x - x, best.z - z);
      // out of sight already and held up by the wreck itself: this is close enough
      const hidden = s.exposure < 0.01 && (s.crouched || this.stuck > 0.4);
      if (d > 0.65 && !hidden) {
        if (s.crouched && d > 2) await this.crouch(s, false);
        await this.travel(s, best.x, best.z, { sprint: true, stop: 0.55 });
      } else {
        await this.hold([]);
        await this.crouch(s, true);
        await this.watch(s);
      }
      return;
    }
    if (s.crouched) await this.crouch(s, false);
    const [hx, hz] = this.hitch(s);
    const reach = Math.min(Math.hypot(hx - x, hz - z), Math.hypot(s.sled.x - x, s.sled.z - z) - 0.9);
    if (reach < 1.8) {
      await this.hold([]);
      await this.tap('KeyE');
      return;
    }
    await this.travel(s, hx, hz, { sprint: Math.hypot(hx - x, hz - z) > 5, stop: 0.75, clear: 0.42 });
  }
  private async under(s: Snap) {
    const [x, , z] = s.pos;
    const arc = s.arcs.find((a) => a[2] < 1.6 && Math.hypot(a[0] - x, a[1] - z) < 3.7);
    const dist = Math.hypot(s.sled.x, s.sled.z - s.weapon);
    if (arc) {
      if (s.stance === 'haul') {
        await this.hold([]);
        await this.tap('KeyE');
        return;
      }
      if (s.stance === 'free') {
        const ax = x - arc[0],
          az = z - arc[1],
          l = Math.hypot(ax, az) || 1;
        await this.go(s, x + (ax / l) * 5, z + (az / l) * 5, { sprint: true, stop: 0.2 });
      }
      return;
    }
    if (dist < 4.2) {
      if (s.stance === 'haul') return;
      const sx = s.sled.x + 0.95,
        sz = s.sled.z + 0.4;
      if (s.stance !== 'arm' && Math.hypot(s.pos[0] - s.sled.x, s.pos[2] - s.sled.z) > 2.7) {
        await this.go(s, sx, sz, { stop: 0.6, look: [0, s.weapon - 10] });
        return;
      }
      await this.hold(['KeyE']);
      return;
    }
    if (s.stance === 'haul') {
      const wp = HAUL.find((h) => h[1] < z - 1.2) ?? [0, s.weapon];
      await this.go(s, wp[0], wp[1], {
        sprint: s.stamina > 0.4 && s.t > 3,
        stop: 0.2,
        pitch: s.t < 6.4 ? 0.42 : s.t % 17 < 4 ? 0.36 : 0.14,
      });
      return;
    }
    await this.haul(s);
  }

  /** Drive until a predicate holds or the budget runs out. */
  async run(until: (s: Snap) => boolean, seconds: number, onTick?: (s: Snap) => Promise<void> | void) {
    const spent = budget(seconds);
    let s = await snap(this.p);
    this.locked = await this.p.evaluate(() => !!document.pointerLockElement);
    this.at = performance.now();
    while (!spent(s)) {
      const now = performance.now();
      this.dt = Math.min(0.1, Math.max(0.004, (now - this.at) / 1000));
      this.at = now;
      s = await snap(this.p);
      if (until(s)) break;
      await onTick?.(s);
      await this.step(s);
      await this.p.waitForTimeout(7);
    }
    await this.hold([]);
    await this.mouse(false);
    return s;
  }
}
