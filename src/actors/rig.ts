/** Procedural full-body animation: gait curves drive foot targets, limbs are solved with two-bone IK. */
export const B = {
  pelvis: 0,
  spine: 1,
  chest: 2,
  neck: 3,
  head: 4,
  clavR: 5,
  armR: 6,
  foreR: 7,
  handR: 8,
  clavL: 9,
  armL: 10,
  foreL: 11,
  handL: 12,
  thighR: 13,
  shinR: 14,
  footR: 15,
  toeR: 16,
  thighL: 17,
  shinL: 18,
  footL: 19,
  toeL: 20,
  gun: 21,
} as const;
export const BONES = 22;
export const ROW_TEXELS = BONES * 3;

type Q = Float64Array;
const q = () => new Float64Array(4);
const D = Math.PI / 180;
const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ss = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function euler(o: Q, x: number, y: number, z: number) {
  const a = Math.cos(x / 2),
    b = Math.sin(x / 2),
    c = Math.cos(y / 2),
    d = Math.sin(y / 2),
    e = Math.cos(z / 2),
    f = Math.sin(z / 2);
  // yaw * pitch * roll
  o[0] = c * b * e + d * a * f;
  o[1] = d * a * e - c * b * f;
  o[2] = c * a * f - d * b * e;
  o[3] = c * a * e + d * b * f;
}
function mul(o: Q, a: Q, b: Q) {
  const ax = a[0],
    ay = a[1],
    az = a[2],
    aw = a[3],
    bx = b[0],
    by = b[1],
    bz = b[2],
    bw = b[3];
  o[0] = aw * bx + ax * bw + ay * bz - az * by;
  o[1] = aw * by - ax * bz + ay * bw + az * bx;
  o[2] = aw * bz + ax * by - ay * bx + az * bw;
  o[3] = aw * bw - ax * bx - ay * by - az * bz;
}
/** Quaternion taking the bind frame (dir u, side ref v) to the target frame. */
function frame(o: Q, ux: number, uy: number, uz: number, vx: number, vy: number, vz: number, U: number[], V: number[]) {
  const n = (x: number, y: number, z: number) => {
    const l = Math.hypot(x, y, z) || 1;
    return [x / l, y / l, z / l];
  };
  const X = n(ux, uy, uz);
  let d = vx * X[0] + vy * X[1] + vz * X[2];
  const Y = n(vx - X[0] * d, vy - X[1] * d, vz - X[2] * d);
  const Z = [X[1] * Y[2] - X[2] * Y[1], X[2] * Y[0] - X[0] * Y[2], X[0] * Y[1] - X[1] * Y[0]];
  const A = n(U[0], U[1], U[2]);
  d = V[0] * A[0] + V[1] * A[1] + V[2] * A[2];
  const C = n(V[0] - A[0] * d, V[1] - A[1] * d, V[2] - A[2] * d);
  const E = [A[1] * C[2] - A[2] * C[1], A[2] * C[0] - A[0] * C[2], A[0] * C[1] - A[1] * C[0]];
  const m = (i: number, j: number) => X[i] * A[j] + Y[i] * C[j] + Z[i] * E[j];
  const m00 = m(0, 0),
    m11 = m(1, 1),
    m22 = m(2, 2),
    t = m00 + m11 + m22;
  if (t > 0) {
    const s = Math.sqrt(t + 1) * 2;
    o[3] = s / 4;
    o[0] = (m(2, 1) - m(1, 2)) / s;
    o[1] = (m(0, 2) - m(2, 0)) / s;
    o[2] = (m(1, 0) - m(0, 1)) / s;
  } else if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
    o[3] = (m(2, 1) - m(1, 2)) / s;
    o[0] = s / 4;
    o[1] = (m(0, 1) + m(1, 0)) / s;
    o[2] = (m(0, 2) + m(2, 0)) / s;
  } else if (m11 > m22) {
    const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
    o[3] = (m(0, 2) - m(2, 0)) / s;
    o[0] = (m(0, 1) + m(1, 0)) / s;
    o[1] = s / 4;
    o[2] = (m(1, 2) + m(2, 1)) / s;
  } else {
    const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
    o[3] = (m(1, 0) - m(0, 1)) / s;
    o[0] = (m(0, 2) + m(2, 0)) / s;
    o[1] = (m(1, 2) + m(2, 1)) / s;
    o[2] = s / 4;
  }
}

/** One gripping hand: where the fist closes, which way the knuckles point, and the axis of the bar held. */
export interface Grip {
  p: [number, number, number];
  hand: [number, number, number];
  bar: [number, number, number];
}

export interface Pose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  phase: number;
  speed: number;
  /** Travel direction relative to facing, radians (0 forward). */
  travel: number;
  crouch: number;
  prone: number;
  lean: number;
  twist: number;
  lookYaw: number;
  lookPitch: number;
  /** Arm layers, blended in order: carry (default), aim, haul straps, cower, custom grips. */
  aim: number;
  haul: number;
  cower: number;
  grip: number;
  gripR: Grip | null;
  gripL: Grip | null;
  gun: boolean;
  flinch: number;
  breath: number;
  seed: number;
  ground: (x: number, z: number) => number;
}

export function makePose(ground: (x: number, z: number) => number): Pose {
  return {
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    phase: Math.random(),
    speed: 0,
    travel: 0,
    crouch: 0,
    prone: 0,
    lean: 0,
    twist: 0,
    lookYaw: 0,
    lookPitch: 0,
    aim: 0,
    haul: 0,
    cower: 0,
    grip: 0,
    gripR: null,
    gripL: null,
    gun: true,
    flinch: 0,
    breath: Math.random() * 6,
    seed: Math.random(),
    ground,
  };
}

export const cadence = (v: number) => 0.74 + 0.15 * v;

export class Rig {
  readonly J: number[][];
  private readonly parent: number[];
  private off: number[][];
  readonly P = Array.from({ length: BONES }, () => new Float64Array(3));
  readonly R = Array.from({ length: BONES }, q);
  private L = Array.from({ length: BONES }, q);
  private Y = q();
  private t = q();
  private gunQ = q();
  private gunP = new Float64Array(3);
  private len: { thigh: number; shin: number; up: number; fore: number };

  constructor(extras: { joints: number[][]; parents: number[] }) {
    this.J = extras.joints;
    this.parent = extras.parents;
    this.off = this.J.map((j, i) => {
      const p = this.parent[i];
      return p < 0 ? j : [j[0] - this.J[p][0], j[1] - this.J[p][1], j[2] - this.J[p][2]];
    });
    const d = (a: number, b: number) => Math.hypot(...this.J[a].map((v, k) => v - this.J[b][k]));
    this.len = { thigh: d(B.thighR, B.shinR), shin: d(B.shinR, B.footR), up: d(B.armR, B.foreR), fore: d(B.foreR, B.handR) };
  }

  private rot(o: Float64Array, a: Q, x: number, y: number, z: number) {
    const ix = a[3] * x + a[1] * z - a[2] * y,
      iy = a[3] * y + a[2] * x - a[0] * z,
      iz = a[3] * z + a[0] * y - a[1] * x,
      iw = -a[0] * x - a[1] * y - a[2] * z;
    o[0] = ix * a[3] - iw * a[0] - iy * a[2] + iz * a[1];
    o[1] = iy * a[3] - iw * a[1] - iz * a[0] + ix * a[2];
    o[2] = iz * a[3] - iw * a[2] - ix * a[1] + iy * a[0];
  }
  private child(b: number) {
    const p = this.parent[b],
      o = this.off[b];
    this.rot(this.P[b], this.R[p], o[0], o[1], o[2]);
    this.P[b][0] += this.P[p][0];
    this.P[b][1] += this.P[p][1];
    this.P[b][2] += this.P[p][2];
  }
  private fk(b: number) {
    this.child(b);
    mul(this.R[b], this.R[this.parent[b]], this.L[b]);
  }

  /** Solve upper/lower segments so the end joint reaches t; the middle joint bends towards pole. */
  private ik(up: number, lo: number, end: number, tx: number, ty: number, tz: number, px: number, py: number, pz: number, arm: boolean) {
    const a = this.P[up],
      l1 = arm ? this.len.up : this.len.thigh,
      l2 = arm ? this.len.fore : this.len.shin;
    let dx = tx - a[0],
      dy = ty - a[1],
      dz = tz - a[2];
    let d = Math.hypot(dx, dy, dz) || 1e-4;
    const m = (l1 + l2) * 0.997;
    if (d > m) {
      const k = m / d;
      dx *= k;
      dy *= k;
      dz *= k;
      d = m;
    }
    if (d < 0.12) {
      const k = 0.12 / d;
      dx *= k;
      dy *= k;
      dz *= k;
      d = 0.12;
    }
    const ux = dx / d,
      uy = dy / d,
      uz = dz / d;
    const k = px * ux + py * uy + pz * uz;
    let ox = px - ux * k,
      oy = py - uy * k,
      oz = pz - uz * k;
    const ol = Math.hypot(ox, oy, oz) || 1;
    ox /= ol;
    oy /= ol;
    oz /= ol;
    const c = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1),
      s = Math.sqrt(1 - c * c);
    const ex = ux * l1 * c + ox * l1 * s,
      ey = uy * l1 * c + oy * l1 * s,
      ez = uz * l1 * c + oz * l1 * s;
    const w = arm ? -1 : 1;
    const U = this.off[lo],
      V = [0, 0, -1];
    frame(this.R[up], ex, ey, ez, ox * w, oy * w, oz * w, U, V);
    const Pl = this.P[lo];
    Pl[0] = a[0] + ex;
    Pl[1] = a[1] + ey;
    Pl[2] = a[2] + ez;
    frame(this.R[lo], dx - ex, dy - ey, dz - ez, ox * w, oy * w, oz * w, this.off[end], V);
    const E = this.P[end];
    E[0] = a[0] + dx;
    E[1] = a[1] + dy;
    E[2] = a[2] + dz;
  }

  private foot(p: Pose, side: number, ph: number, out: { s: number; l: number; y: number; pitch: number }) {
    const v = p.speed,
      mv = ss(0.08, 0.9, v),
      f = cadence(v),
      run = ss(1.9, 4.2, v),
      duty = mix(0.64, 0.34, run) + p.haul * 0.1 * (1 - run),
      tr = (v * duty) / f,
      c = mix(-0.02, -0.12, run) - p.haul * 0.26;
    let s: number, y: number, a: number;
    ph -= Math.floor(ph);
    if (ph < duty) {
      const u = ph / duty;
      s = c + tr * (0.5 - u);
      const late = ss(0.58, 1, u);
      y = 0.105 + late * mix(0.075, 0.12, run);
      a = -late * mix(26, 38, run) + (1 - ss(0, 0.16, u)) * mix(12, 3, run);
    } else {
      const u = (ph - duty) / (1 - duty),
        e = u * u * (3 - 2 * u);
      s =
        c +
        tr * (-0.5 + mix(u, e, 0.55)) +
        Math.sin(u * Math.PI) * mix(0, -0.1, run) * (1 - u) +
        Math.sin((Math.max(0, u - 0.55) / 0.45) * Math.PI) * run * 0.1;
      const lift = mix(0.085, 0.43, run) * Math.min(1, 0.35 + tr);
      y =
        0.105 + mix(0.075, 0.12, run) * (1 - ss(0, 0.25, u)) + lift * Math.pow(Math.sin(Math.PI * Math.pow(u, mix(0.8, 0.72, run))), 1.25);
      a = mix(-mix(26, 38, run) - run * 34 * Math.sin(Math.min(1, u * 2) * Math.PI), mix(12, 4, run), ss(0.25, 0.95, u));
    }
    const st = side > 0 ? -0.13 - p.crouch * 0.14 - p.aim * 0.06 : 0.13 + p.crouch * 0.12 + p.aim * 0.05;
    out.s = mix(st, s, mv);
    out.y = mix(0.105, y, mv);
    out.pitch = mix(0, a, mv) * D;
    out.l = side * mix(mix(0.145, 0.19, p.crouch), mix(0.105, 0.075, run), mv);
  }
  private fR = { s: 0, l: 0, y: 0, pitch: 0 };
  private fL = { s: 0, l: 0, y: 0, pitch: 0 };

  /** Write 22 row-major 3x4 skin matrices at `o`. */
  solve(p: Pose, out: Float32Array, o: number) {
    const { P, R, L } = this;
    const v = p.speed,
      mv = ss(0.08, 0.9, v),
      run = ss(1.9, 4.2, v),
      tau = Math.PI * 2;
    const duty = mix(0.64, 0.34, run);
    const sy = Math.sin(p.yaw),
      cy = Math.cos(p.yaw);
    const pr = p.prone,
      up = 1 - pr;
    const br = Math.sin(p.breath) * 0.5 + 0.5;
    const st = Math.sin(tau * p.phase),
      c2 = Math.cos(tau * 2 * (p.phase - duty / 2));
    const haul = p.haul,
      cr = Math.max(p.crouch, p.cower * 0.9);
    this.foot(p, 1, p.phase, this.fR);
    this.foot(p, -1, p.phase + 0.5, this.fL);
    // world foot targets (travel direction may differ from facing)
    const ty = p.yaw + p.travel,
      ts = Math.sin(ty),
      tc = Math.cos(ty);
    const g0 = p.y;
    let drop = 0;
    const T: number[][] = [];
    for (const f of [this.fR, this.fL]) {
      const s = mix(f.s, -0.98 + (f.l > 0 ? 0.05 : 0), pr),
        l = f.l * mix(1, 1.35, pr);
      const wx = p.x - ts * s + cy * l,
        wz = p.z - tc * s - sy * l;
      const dy = clamp(p.ground(wx, wz) - g0, -0.45, 0.45);
      drop = Math.min(drop, dy);
      T.push([wx, g0 + dy + mix(f.y, 0.1, pr), wz, mix(f.pitch, -62 * D, pr)]);
    }
    const slope = clamp((p.ground(p.x - ts * 0.5, p.z - tc * 0.5) - p.ground(p.x + ts * 0.5, p.z + tc * 0.5)) * 0.35, -0.16, 0.16);
    const lean =
      (mix(2.5, mix(7, 15, run), mv) + cr * mix(17, 22, mv) + haul * mix(26, 37, mv)) * D * Math.cos(p.travel) + p.lean + slope * mv;
    const bob = mix(0, mix(0.018, 0.04, run) + haul * 0.02, mv);
    const h = mix(
      0.985 - mv * mix(0.025, 0.06, run) - cr * mix(0.45, 0.27, mv) - haul * 0.1 - p.aim * 0.03 + bob * -c2 + drop * 0.85,
      0.27,
      pr,
    );
    const side = mix(0.012, 0.022, run) * mv * st;
    const back = lean * 0.12 * up + haul * 0.05;
    P[0][0] = p.x + cy * side + sy * (back - 0.0);
    P[0][1] = g0 + h;
    P[0][2] = p.z - sy * side + cy * (back - 0.0);
    euler(this.Y, 0, p.yaw, 0);
    euler(
      L[0],
      -(lean * 0.42 * up + pr * 84 * D),
      mv * mix(5, 9, run) * st * D * -1 + p.twist * 0.2,
      mv * mix(3.5, 4.5, run) * -st * D + p.flinch * 0.1,
    );
    mul(R[0], this.Y, L[0]);
    const k = 1 - 0.25 * pr;
    euler(L[1], -(lean * 0.34 * up) * k, mv * mix(4, 9, run) * st * D + p.twist * 0.3, mv * 3 * st * D);
    this.fk(B.spine);
    euler(
      L[2],
      -(lean * 0.3 * up) + br * 0.014 - pr * 10 * D * -1 + p.flinch * 0.16,
      mv * mix(5, 10, run) * st * D + p.twist * 0.5,
      mv * 2 * st * D,
    );
    this.fk(B.chest);
    const cnt = lean * 0.72 * up + pr * 62 * D;
    euler(L[3], cnt * 0.5 + p.lookPitch * 0.35 - p.cower * 0.35, p.lookYaw * 0.4 - mv * 3 * st * D, 0);
    this.fk(B.neck);
    euler(
      L[4],
      cnt * 0.4 + p.lookPitch * 0.5 - p.cower * 0.3 + Math.sin(p.breath * 0.37 + p.seed * 9) * 0.03,
      p.lookYaw * 0.55 + Math.sin(p.breath * 0.23 + p.seed * 5) * 0.06 * (1 - mv),
      0,
    );
    this.fk(B.head);
    // legs
    const kx = -sy,
      kz = -cy;
    for (let i = 0; i < 2; i++) {
      const s = i ? -1 : 1,
        th = i ? B.thighL : B.thighR,
        sh = i ? B.shinL : B.shinR,
        ft = i ? B.footL : B.footR,
        to = i ? B.toeL : B.toeR,
        t = T[i];
      this.child(th);
      const spread = 0.1 + cr * 0.28;
      this.ik(th, sh, ft, t[0], t[1], t[2], kx + cy * s * spread, 0.05 - pr * 1.0, kz - sy * s * spread, false);
      const fy = p.yaw - s * 0.1 + (1 - mv) * -s * 0.12;
      euler(R[ft], t[3], fy, 0);
      this.child(to);
      euler(L[to], clamp(-t[3], 0, 0.7) * 0.8 * up, 0, 0);
      mul(R[to], R[ft], L[to]);
    }
    // shoulders swing with the stride; arms by layer
    euler(L[5], 0, st * mv * 0.06, 0.04 * p.aim);
    this.fk(B.clavR);
    this.child(B.armR);
    euler(L[9], 0, st * mv * 0.06, -0.04 * p.aim);
    this.fk(B.clavL);
    this.child(B.armL);
    const C = R[B.chest],
      cp = P[B.chest];
    const tmp = this.t as unknown as Float64Array;
    const cw = (x: number, y: number, z: number) => {
      this.rot(tmp, C, x, y, z);
      return [tmp[0] + cp[0], tmp[1] + cp[1], tmp[2] + cp[2]];
    };
    const cd = (x: number, y: number, z: number) => {
      this.rot(tmp, C, x, y, z);
      return [tmp[0], tmp[1], tmp[2]];
    };
    const am = p.aim,
      sw = st * mv;
    const ay = p.lookYaw,
      ap = p.lookPitch;
    const by = p.yaw + ay;
    const aimD = [-Math.sin(by) * Math.cos(ap), Math.sin(ap), -Math.cos(by) * Math.cos(ap)];
    const carry = cd(mix(-0.74, -0.6, cr) + sw * 0.05, mix(0.3, -0.16, cr) + sw * 0.04, -0.6);
    const gd = [mix(carry[0], aimD[0], am), mix(carry[1], aimD[1], am), mix(carry[2], aimD[2], am)];
    const gu = cd(0.18 * (1 - am), 1, 0.12 * (1 - am));
    const gp0 = cw(0.15 + sw * 0.012, -0.19 + sw * 0.012 - run * mv * 0.01, -0.285),
      gp1 = cw(0.118, 0.095, -0.3);
    const gp = [mix(gp0[0], gp1[0], am), mix(gp0[1], gp1[1], am), mix(gp0[2], gp1[2], am)];
    frame(this.gunQ, gd[0], gd[1], gd[2], gu[0], gu[1], gu[2], [0, 0, -1], [0, 1, 0]);
    this.gunP.set(gp);
    const gw = (x: number, y: number, z: number) => {
      this.rot(tmp, this.gunQ, x, y, z);
      return [tmp[0] + gp[0], tmp[1] + gp[1], tmp[2] + gp[2]];
    };
    const gv = (x: number, y: number, z: number) => {
      this.rot(tmp, this.gunQ, x, y, z);
      return [tmp[0], tmp[1], tmp[2]];
    };
    let rp = gw(0, -0.045, 0.014),
      rh = gv(-0.12, -0.3, -1),
      rb = gv(0, 1, 0.12),
      lp = gw(0, -0.03, -0.245),
      lh = gv(0.42, 0.25, -0.87),
      lb = gv(0, 1, 0.1);
    const lay = (w: number, a: number[], b: number[], c: number[], e: number[], f: number[], g: number[]) => {
      if (w < 0.002) return;
      const m = (x: number[], y: number[]) => [mix(x[0], y[0], w), mix(x[1], y[1], w), mix(x[2], y[2], w)];
      rp = m(rp, a);
      rh = m(rh, b);
      rb = m(rb, c);
      lp = m(lp, e);
      lh = m(lh, f);
      lb = m(lb, g);
    };
    if (!p.gun && haul < 0.99) {
      const a = sw * 0.34 * (0.4 + run * 0.6);
      lay(
        1,
        cw(0.235, -0.24 + Math.max(0, a) * 0.35, -0.13 - run * 0.1 + a),
        cd(-0.1, -0.35 - run * -0.3, -1),
        cd(-0.2, 1, -0.3),
        cw(-0.235, -0.24 + Math.max(0, -a) * 0.35, -0.13 - run * 0.1 - a),
        cd(0.1, -0.35 - run * -0.3, -1),
        cd(0.2, 1, -0.3),
      );
    }
    lay(
      haul,
      cw(0.128, 0.05 + sw * 0.012, -0.262),
      cd(-0.35, 0.8, -0.35),
      cd(-0.25, 0.55, 0.8),
      cw(-0.128, 0.05 - sw * 0.012, -0.262),
      cd(0.35, 0.8, -0.35),
      cd(0.25, 0.55, 0.8),
    );
    lay(
      p.cower,
      cw(0.135, 0.4, -0.175),
      cd(-0.55, 0.75, 0.35),
      cd(-0.7, -0.3, -0.6),
      cw(-0.135, 0.385, -0.185),
      cd(0.55, 0.75, 0.35),
      cd(0.7, -0.3, -0.6),
    );
    if (p.gripR) lay(p.grip, p.gripR.p, p.gripR.hand, p.gripR.bar, lp, lh, lb);
    if (p.gripL) lay(p.grip, rp, rh, rb, p.gripL.p, p.gripL.hand, p.gripL.bar);
    const S = Math.sin(35 * D),
      K = Math.cos(35 * D);
    const dn = cd(0.55, -0.9, 0.35),
      dl = cd(-0.55, -0.9, 0.35);
    this.arm(B.armR, B.foreR, B.handR, rp, rh, rb, dn, [S, -K, 0]);
    this.arm(B.armL, B.foreL, B.handL, lp, lh, lb, dl, [-S, -K, 0]);
    // weapon follows the right hand's layer; hidden when stowed
    R[B.gun].set(this.gunQ);
    P[B.gun].set(this.gunP);
    this.write(out, o, p.gun ? 1 : 0);
  }

  private arm(u: number, f: number, h: number, p: number[], hd: number[], bar: number[], pole: number[], bind: number[]) {
    const l = Math.hypot(hd[0], hd[1], hd[2]) || 1;
    const k = 0.092 / l;
    this.ik(u, f, h, p[0] - hd[0] * k, p[1] - hd[1] * k, p[2] - hd[2] * k, pole[0], pole[1], pole[2], true);
    frame(this.R[h], hd[0], hd[1], hd[2], bar[0], bar[1], bar[2], bind, [0, 0, -1]);
  }

  write(out: Float32Array, o: number, gun: number) {
    for (let b = 0; b < BONES; b++) {
      const r = this.R[b],
        t = this.P[b],
        j = this.J[b],
        x = r[0],
        y = r[1],
        z = r[2],
        w = r[3],
        g = b === B.gun ? gun : 1;
      const a00 = (1 - 2 * (y * y + z * z)) * g,
        a01 = 2 * (x * y - w * z) * g,
        a02 = 2 * (x * z + w * y) * g,
        a10 = 2 * (x * y + w * z) * g,
        a11 = (1 - 2 * (x * x + z * z)) * g,
        a12 = 2 * (y * z - w * x) * g,
        a20 = 2 * (x * z - w * y) * g,
        a21 = 2 * (y * z + w * x) * g,
        a22 = (1 - 2 * (x * x + y * y)) * g;
      const i = o + b * 12;
      out[i] = a00;
      out[i + 1] = a01;
      out[i + 2] = a02;
      out[i + 3] = t[0] - (a00 * j[0] + a01 * j[1] + a02 * j[2]);
      out[i + 4] = a10;
      out[i + 5] = a11;
      out[i + 6] = a12;
      out[i + 7] = t[1] - (a10 * j[0] + a11 * j[1] + a12 * j[2]);
      out[i + 8] = a20;
      out[i + 9] = a21;
      out[i + 10] = a22;
      out[i + 11] = t[2] - (a20 * j[0] + a21 * j[1] + a22 * j[2]);
    }
  }
  orient(b: number, dir: number[], ref: number[], bindDir: number[], bindRef: number[]) {
    frame(this.R[b], dir[0], dir[1], dir[2], ref[0], ref[1], ref[2], bindDir, bindRef);
  }
  copyRot(b: number, from: number) {
    this.R[b].set(this.R[from]);
  }
  /** Position a joint rigidly from another bone. */
  place(b: number, from: number) {
    const o = { x: 0, y: 0, z: 0 };
    this.point(from, this.J[b][0], this.J[b][1], this.J[b][2], o);
    this.P[b][0] = o.x;
    this.P[b][1] = o.y;
    this.P[b][2] = o.z;
  }
  /** World position of a point given in bind space on a bone, after the last solve. */
  point(b: number, x: number, y: number, z: number, out: { x: number; y: number; z: number }) {
    const j = this.J[b],
      t = new Float64Array(3);
    this.rot(t, this.R[b], x - j[0], y - j[1], z - j[2]);
    out.x = t[0] + this.P[b][0];
    out.y = t[1] + this.P[b][1];
    out.z = t[2] + this.P[b][2];
    return out;
  }
}
