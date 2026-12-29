import type { Vector3 } from 'three';
import { B, type Rig } from './rig';

const PTS = [
  B.pelvis,
  B.chest,
  B.head,
  B.armR,
  B.armL,
  B.foreR,
  B.foreL,
  B.handR,
  B.handL,
  B.thighR,
  B.thighL,
  B.shinR,
  B.shinL,
  B.footR,
  B.footL,
];
const LINKS: [number, number, number][] = [
  [0, 1, 1],
  [1, 2, 1],
  [1, 3, 1],
  [1, 4, 1],
  [3, 4, 1],
  [3, 5, 1],
  [4, 6, 1],
  [5, 7, 1],
  [6, 8, 1],
  [0, 9, 1],
  [0, 10, 1],
  [9, 10, 1],
  [9, 11, 1],
  [10, 12, 1],
  [11, 13, 1],
  [12, 14, 1],
  [9, 3, 1],
  [10, 4, 1],
  [9, 4, 1],
  [10, 3, 1],
  [0, 3, 1],
  [0, 4, 1],
  [2, 3, 1],
  [2, 4, 1],
];
/** Minimum separations stop limbs folding through the body. */
const KEEP: [number, number, number][] = [
  [2, 0, 0.62],
  [3, 7, 0.22],
  [4, 8, 0.22],
  [9, 13, 0.34],
  [10, 14, 0.34],
  [11, 12, 0.16],
  [13, 14, 0.16],
  [7, 1, 0.24],
  [8, 1, 0.24],
  [13, 1, 0.55],
  [14, 1, 0.55],
];

/** Verlet body thrown by blasts; freezes once it settles. */
export class Ragdoll {
  private p = new Float64Array(PTS.length * 3);
  private o = new Float64Array(PTS.length * 3);
  private len: number[];
  private acc = 0;
  age = 0;
  asleep = false;
  constructor(
    private rig: Rig,
    vx: number,
    vy: number,
    vz: number,
    spin: number,
  ) {
    PTS.forEach((b, i) => {
      const q = rig.P[b];
      for (let k = 0; k < 3; k++) this.p[i * 3 + k] = q[k];
    });
    this.len = LINKS.map(([a, b]) => Math.hypot(...[0, 1, 2].map((k) => rig.J[PTS[a]][k] - rig.J[PTS[b]][k])));
    const h = 1 / 90,
      cx = this.p[0],
      cz = this.p[2],
      cy = this.p[1];
    for (let i = 0; i < PTS.length; i++) {
      const q = i * 3,
        up = this.p[q + 1] - cy;
      const j = 0.75 + Math.random() * 0.5;
      this.o[q] = this.p[q] - (vx * j + up * vx * spin * 0.35 - (this.p[q + 2] - cz) * spin) * h;
      this.o[q + 1] = this.p[q + 1] - vy * j * h;
      this.o[q + 2] = this.p[q + 2] - (vz * j + up * vz * spin * 0.35 + (this.p[q] - cx) * spin) * h;
    }
  }
  step(dt: number, ground: (x: number, z: number) => number, dist?: (x: number, y: number, z: number) => number) {
    if (this.asleep) return;
    this.age += dt;
    this.acc = Math.min(this.acc + dt, 0.05);
    const h = 1 / 90,
      p = this.p,
      o = this.o;
    let motion = 0;
    while (this.acc >= h) {
      this.acc -= h;
      for (let i = 0; i < p.length; i += 3)
        for (let k = 0; k < 3; k++) {
          const v = (p[i + k] - o[i + k]) * 0.9965;
          o[i + k] = p[i + k];
          p[i + k] += v - (k === 1 ? 9.8 * h * h : 0);
        }
      for (let it = 0; it < 7; it++) {
        LINKS.forEach(([a, b], n) => this.link(a * 3, b * 3, this.len[n], false));
        for (const [a, b, d] of KEEP) this.link(a * 3, b * 3, d, true);
        for (let i = 0; i < p.length; i += 3) {
          const r = i < 6 ? 0.17 : i === 6 ? 0.13 : 0.075;
          const g = Math.max(ground(p[i], p[i + 2]), -0.12) + r;
          if (p[i + 1] < g) {
            p[i + 1] = g;
            const f = 0.42;
            o[i] += (p[i] - o[i]) * f;
            o[i + 2] += (p[i + 2] - o[i + 2]) * f;
          }
          if (dist && it === 6 && i % 6 === 0) {
            const d = dist(p[i], p[i + 1], p[i + 2]);
            if (d < r) {
              const e = 0.15,
                gx = dist(p[i] + e, p[i + 1], p[i + 2]) - d,
                gy = dist(p[i], p[i + 1] + e, p[i + 2]) - d,
                gz = dist(p[i], p[i + 1], p[i + 2] + e) - d,
                l = Math.hypot(gx, gy, gz) || 1;
              p[i] += (gx / l) * (r - d);
              p[i + 1] += (gy / l) * (r - d);
              p[i + 2] += (gz / l) * (r - d);
            }
          }
        }
      }
      motion = 0;
      for (let i = 0; i < p.length; i++) motion += Math.abs(p[i] - o[i]);
    }
    if ((this.age > 2.2 && motion < 0.02) || this.age > 9) this.asleep = true;
  }
  private link(a: number, b: number, d: number, min: boolean) {
    const p = this.p;
    const x = p[b] - p[a],
      y = p[b + 1] - p[a + 1],
      z = p[b + 2] - p[a + 2];
    const l = Math.hypot(x, y, z) || 1e-5;
    if (min && l >= d) return;
    const k = ((l - d) / l) * 0.5;
    p[a] += x * k;
    p[a + 1] += y * k;
    p[a + 2] += z * k;
    p[b] -= x * k;
    p[b + 1] -= y * k;
    p[b + 2] -= z * k;
  }
  /** Interpolate chest to neck so a hot spot follows the plate as the body tumbles. */
  chest(out: Vector3) {
    const p = this.p;
    return out.set(p[3] * 0.58 + p[6] * 0.42, p[4] * 0.58 + p[7] * 0.42, p[5] * 0.58 + p[8] * 0.42);
  }
  get x() {
    return this.p[0];
  }
  get y() {
    return this.p[1];
  }
  get z() {
    return this.p[2];
  }

  write(out: Float32Array, off: number) {
    const { rig, p } = this;
    const g = (i: number) => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
    const sub = (a: number[], b: number[]) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const set = (b: number, i: number) => rig.P[b].set(g(i));
    const J = rig.J;
    const jd = (a: number, b: number) => [J[a][0] - J[b][0], J[a][1] - J[b][1], J[a][2] - J[b][2]];
    const up = sub(g(1), g(0)),
      hip = sub(g(9), g(10)),
      sho = sub(g(3), g(4));
    set(B.pelvis, 0);
    rig.orient(B.pelvis, up, hip, [0, 1, 0], [1, 0, 0]);
    rig.orient(B.spine, up, [hip[0] + sho[0], hip[1] + sho[1], hip[2] + sho[2]], [0, 1, 0], [1, 0, 0]);
    rig.orient(B.chest, up, sho, [0, 1, 0], [1, 0, 0]);
    set(B.chest, 1);
    rig.place(B.spine, B.pelvis);
    rig.place(B.neck, B.chest);
    const hd = sub(g(2), g(1));
    rig.orient(B.neck, hd, sho, [0, 1, 0], [1, 0, 0]);
    rig.orient(B.head, hd, sho, [0, 1, 0], [1, 0, 0]);
    rig.place(B.head, B.neck);
    const fw = [up[1] * sho[2] - up[2] * sho[1], up[2] * sho[0] - up[0] * sho[2], up[0] * sho[1] - up[1] * sho[0]];
    const lim = (u: number, l: number, e: number, a: number, b: number, c: number) => {
      set(u, a);
      set(l, b);
      set(e, c);
      const d1 = sub(g(b), g(a)),
        d2 = sub(g(c), g(b));
      rig.orient(u, d1, fw, jd(l, u), [0, 0, -1]);
      rig.orient(l, d2, fw, jd(e, l), [0, 0, -1]);
      rig.copyRot(e, l);
    };
    rig.copyRot(B.clavR, B.chest);
    rig.place(B.clavR, B.chest);
    rig.copyRot(B.clavL, B.chest);
    rig.place(B.clavL, B.chest);
    lim(B.armR, B.foreR, B.handR, 3, 5, 7);
    lim(B.armL, B.foreL, B.handL, 4, 6, 8);
    lim(B.thighR, B.shinR, B.footR, 9, 11, 13);
    lim(B.thighL, B.shinL, B.footL, 10, 12, 14);
    rig.copyRot(B.toeR, B.footR);
    rig.place(B.toeR, B.footR);
    rig.copyRot(B.toeL, B.footL);
    rig.place(B.toeL, B.footL);
    rig.write(out, off, 0);
  }
}
