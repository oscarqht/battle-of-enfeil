/** Offline one-shot synthesis. Every effect is generated at load; no recorded audio ships with the game. */
export type Bank = Record<string, Float32Array>;

export function buildBank(sr: number): Bank {
  const buf = (s: number) => new Float32Array(Math.ceil(s * sr));
  const rnd = () => Math.random() * 2 - 1;
  const exp = Math.exp,
    TAU = Math.PI * 2;
  /** Two-pole state-variable filter over a generator. */
  const svf = (q: number) => {
    let lo = 0,
      ba = 0;
    return (x: number, f: number, m: 0 | 1 | 2) => {
      const k = 2 * Math.sin((Math.PI * Math.min(f, sr / 6.5)) / sr);
      lo += k * ba;
      const hi = x - lo - q * ba;
      ba += k * hi;
      return m === 0 ? lo : m === 1 ? ba : hi;
    };
  };
  const norm = (b: Float32Array, p = 0.9) => {
    let m = 0;
    for (const x of b) m = Math.max(m, Math.abs(x));
    if (m > 0) for (let i = 0; i < b.length; i++) b[i] *= p / m;
    const f = Math.min(b.length, (0.01 * sr) | 0);
    for (let i = 0; i < f; i++) b[b.length - 1 - i] *= i / f;
    return b;
  };
  const make = (s: number, f: (t: number, i: number) => number, p?: number) => {
    const b = buf(s);
    for (let i = 0; i < b.length; i++) b[i] = f(i / sr, i);
    return norm(b, p);
  };
  const sat = (x: number, k: number) => Math.tanh(x * k);
  const bank: Bank = {};
  const boom = (len: number, bite: number, sub: number, tail: number) => {
    const a = svf(0.9),
      b = svf(1.2),
      c = svf(0.7);
    let ph = 0,
      cr = 0;
    return make(
      len,
      (t) => {
        const n = rnd();
        ph += (TAU * (sub * (0.35 + 0.65 * exp(-t * 5)) + 18)) / sr;
        if (Math.random() < 0.0016 * exp(-t * 0.9)) cr = 1;
        cr *= 0.996;
        const lp = a(n, 5200 * exp(-t * 3.2) + 130, 0) * exp(-t * tail),
          lo = b(n, 190 * exp(-t * 1.1) + 42, 0) * exp(-t * tail * 0.45) * 2.4,
          hi = c(n, 2600, 2) * exp(-t * 26) * bite,
          crack = rnd() * cr * 0.2 * exp(-t * 1.1);
        return sat(Math.sin(ph) * exp(-t * 2.2) * 1.2 + lp * 1.2 + lo + hi + crack, 1.5) * Math.min(1, t * 900);
      },
      0.95,
    );
  };
  bank.boom = boom(3.4, 0.9, 74, 2.5);
  bank.boomFar = (() => {
    const a = svf(0.8);
    let ph = 0;
    return make(
      4.2,
      (t) => {
        const n = rnd();
        ph += (TAU * (30 + 22 * exp(-t * 3))) / sr;
        const roll = 0.6 + 0.4 * Math.sin(t * 11 + Math.sin(t * 5) * 2);
        return sat((a(n, 420 * exp(-t * 1.3) + 60, 0) * 2.2 * roll + Math.sin(ph) * 0.7) * exp(-t * 1.05) * Math.min(1, t * 24), 1.4);
      },
      0.85,
    );
  })();
  bank.nuke = (() => {
    const a = svf(0.6),
      b = svf(0.9);
    let ph = 0;
    return make(
      9,
      (t) => {
        const n = rnd();
        ph += (TAU * (22 + 26 * exp(-t * 0.8))) / sr;
        const env = Math.min(1, t * 60) * exp(-t * 0.42),
          sw = 0.55 + 0.45 * Math.sin(t * 7.3 + Math.sin(t * 3.1) * 3);
        return sat(a(n, 1500 * exp(-t * 0.9) + 90, 0) * env * 2.4 * sw + Math.sin(ph) * env * 1.4 + b(n, 60, 0) * env * 3.4, 1.7);
      },
      1,
    );
  })();
  bank.debris = (() => {
    const hits = Array.from({ length: 34 }, () => ({
      t: 0.25 + Math.random() ** 1.4 * 2.2,
      f: 260 + Math.random() * 2400,
      a: 0.2 + Math.random() * 0.8,
    }));
    const b = buf(2.8);
    for (const h of hits) {
      const f = svf(0.12),
        i0 = (h.t * sr) | 0;
      for (let i = 0; i < sr * 0.13 && i0 + i < b.length; i++) b[i0 + i] += f(rnd(), h.f, 1) * exp((-i / sr) * 46) * h.a;
    }
    return norm(b, 0.6);
  })();
  bank.sizzle = (() => {
    const a = svf(0.5),
      b = svf(0.3);
    return make(
      0.9,
      (t) => {
        const n = rnd();
        return (a(n, 5200, 2) * 0.6 * (0.6 + 0.4 * Math.sin(t * 260)) + b(n, 900 + 1500 * exp(-t * 9), 1)) * exp(-t * 6.5);
      },
      0.7,
    );
  })();
  /** A bolt striking: a dry crack, a falling chirp and a breath of steam. */
  bank.zap = (() => {
    const a = svf(0.6),
      b = svf(0.4);
    let ph = 0;
    return make(
      0.34,
      (t) => {
        const n = rnd();
        ph += (TAU * (160 + 1500 * exp(-t * 48))) / sr;
        return sat(
          n * exp(-t * 170) +
            Math.sin(ph) * exp(-t * 32) * 0.9 +
            a(n, 1500 * exp(-t * 20) + 240, 0) * exp(-t * 21) * 1.3 +
            b(n, 5200, 2) * exp(-t * 15) * 0.16,
          1.5,
        );
      },
      0.75,
    );
  })();
  /** Seamless loop of rapid fire: thirty-six separate discharges in a second and a half, no two alike. */
  bank.volley = (() => {
    const L = 1.5,
      N = 36,
      b = buf(L),
      hp = svf(0.7);
    for (let k = 0; k < N; k++) {
      const i0 = Math.floor(((k + (Math.random() - 0.5) * 0.36) / N) * b.length),
        top = 1500 + Math.random() * 1300,
        g = 0.6 + Math.random() * 0.4;
      let ph = 0;
      for (let i = 0; i < sr * 0.075; i++) {
        const t = i / sr;
        ph += (TAU * (190 + top * exp(-t * 62))) / sr;
        const x = Math.sin(ph) * exp(-t * 44) + hp(rnd(), 3000, 2) * exp(-t * 120) * 0.7 + Math.sin(TAU * 88 * t) * exp(-t * 40) * 0.6;
        b[(i0 + i + b.length) % b.length] += sat(x, 1.5) * g * Math.min(1, t * 2500);
      }
    }
    let m = 0;
    for (const x of b) m = Math.max(m, Math.abs(x));
    for (let i = 0; i < b.length; i++) b[i] *= 0.9 / m;
    return b;
  })();
  for (let k = 0; k < 4; k++)
    bank[`step${k}`] = (() => {
      const a = svf(0.7),
        b = svf(0.35);
      const sq = 340 + k * 70;
      return make(
        0.3,
        (t) => {
          const n = rnd();
          const thud = a(n, 150 + 260 * exp(-t * 60), 0) * exp(-t * 30) * 2.6;
          const suck = b(n, sq + 900 * Math.max(0, t - 0.05) * 5, 1) * exp(-Math.pow((t - 0.1) * 17, 2)) * 0.85,
            spl = rnd() * exp(-Math.pow((t - 0.035) * 44, 2)) * 0.16;
          return thud + suck + spl;
        },
        0.55,
      );
    })();
  bank.gun = (() => {
    const a = svf(0.8);
    let ph = 0;
    return make(
      0.42,
      (t) => {
        const n = rnd();
        ph += (TAU * (70 + 480 * exp(-t * 70))) / sr;
        return sat(n * exp(-t * 95) * 1.2 + a(n, 2400 * exp(-t * 14) + 260, 0) * exp(-t * 15) + Math.sin(ph) * exp(-t * 26) * 0.9, 1.7);
      },
      0.75,
    );
  })();
  bank.cannon = (() => {
    const a = svf(0.7),
      b = svf(0.2);
    let ph = 0;
    return make(
      3.2,
      (t) => {
        const n = rnd();
        ph += (TAU * (46 + 620 * exp(-t * 24))) / sr;
        const crackle = Math.random() < 0.01 * exp(-t * 2) ? rnd() * 0.9 : 0;
        return (
          sat(
            Math.sin(ph) * exp(-t * 3.4) * 1.3 +
              n * exp(-t * 60) +
              a(n, 3600 * exp(-t * 5) + 90, 0) * exp(-t * 2.2) * 1.6 +
              b(n, 1500 + 900 * Math.sin(t * 31), 1) * exp(-t * 3.6) * 0.22 +
              crackle,
            1.6,
          ) * Math.min(1, t * 1500)
        );
      },
      1,
    );
  })();
  bank.shield = (() => {
    const a = svf(0.05),
      b = svf(0.6);
    let p1 = 0,
      p2 = 0;
    return make(
      3.6,
      (t) => {
        const w = 1 + 0.01 * Math.sin(t * 34);
        p1 += (TAU * 92 * w * (1 + 0.6 * exp(-t * 9))) / sr;
        p2 += (TAU * 347 * w) / sr;
        const n = rnd();
        return (
          (Math.sin(p1 + Math.sin(p2) * 1.8 * exp(-t * 1.6)) * exp(-t * 1.5) +
            a(n, 700 + 2100 * exp(-t * 3), 1) * exp(-t * 2.4) * 0.35 +
            b(n, 180, 0) * exp(-t * 5) * 1.4) *
          Math.min(1, t * 400)
        );
      },
      0.85,
    );
  })();
  bank.latch = (() => {
    const a = svf(0.09),
      b = svf(0.12);
    return make(
      0.5,
      (t) => {
        const n = rnd();
        const g = (d: number, k: number) => (t > d ? exp(-(t - d) * k) : 0);
        return a(n, 1350, 1) * (g(0, 60) + g(0.09, 50) * 0.8) + b(n, 420, 1) * (g(0, 30) + g(0.09, 26)) * 1.2;
      },
      0.7,
    );
  })();
  bank.clank = (() => {
    const f = [196, 311, 523, 881, 1290];
    return make(
      1.5,
      (t) =>
        f.reduce((s, x, i) => s + Math.sin(TAU * x * t + i) * exp(-t * (3 + i * 2.2)) * (0.8 / (i + 1)), 0) + rnd() * exp(-t * 90) * 0.9,
      0.7,
    );
  })();
  bank.tick = make(0.09, (t) => Math.sin(TAU * 1850 * t) * exp(-t * 70), 0.4);
  bank.tickUp = make(0.16, (t) => (Math.sin(TAU * 1250 * t) + Math.sin(TAU * 1875 * t) * 0.6) * exp(-t * 26), 0.4);
  bank.thunder = (() => {
    const a = svf(0.7);
    return make(
      5.5,
      (t) => {
        const n = rnd();
        const env = Math.min(1, t * 6) * exp(-t * 0.62) * (0.5 + 0.5 * Math.abs(Math.sin(t * 4.1 + Math.sin(t * 9.7))));
        return a(n, 240 * exp(-t * 0.5) + 60, 0) * env * 2.6;
      },
      0.8,
    );
  })();
  bank.thud = (() => {
    const a = svf(0.8);
    let ph = 0;
    return make(
      1.5,
      (t) => {
        const n = rnd();
        ph += (TAU * (34 + 52 * exp(-t * 18))) / sr;
        return sat(Math.sin(ph) * exp(-t * 5.5) * 1.6 + a(n, 900 * exp(-t * 9) + 70, 0) * exp(-t * 5) * 1.5, 1.6);
      },
      1,
    );
  })();
  bank.hurt = (() => {
    const a = svf(0.4);
    return make(
      0.5,
      (t) => {
        const n = rnd();
        return sat(a(n, 620 * exp(-t * 8) + 130, 1) * exp(-t * 9) * 2 + Math.sin(TAU * 62 * t) * exp(-t * 12), 1.5);
      },
      0.9,
    );
  })();
  bank.squelch = make(0.16, (t) => rnd() * (t < 0.02 ? t / 0.02 : 1) * exp(-t * 9) * (Math.sin(t * 900) > 0 ? 1 : 0.4), 0.22);
  bank.riser = (() => {
    const a = svf(0.15);
    let ph = 0;
    return make(
      2.6,
      (t) => {
        const u = t / 2.6;
        ph += (TAU * (60 + 460 * u * u)) / sr;
        const n = rnd();
        return (
          (Math.sin(ph) * 0.6 + Math.sin(ph * 2.01) * 0.25 + a(n, 400 + 3600 * u * u, 1) * 0.35) *
          u *
          u *
          (0.8 + 0.2 * Math.sin(t * (18 + 60 * u)))
        );
      },
      0.8,
    );
  })();
  bank.swell = (() => {
    const a = svf(0.5);
    let p1 = 0,
      p2 = 0,
      p3 = 0;
    return make(
      4.4,
      (t) => {
        const env = Math.min(1, t * 7) * exp(-t * 0.75);
        p1 += 36.7 / sr;
        p2 += 36.95 / sr;
        p3 += 55.1 / sr;
        const saw = (p: number) => 2 * (p - Math.floor(p + 0.5));
        return sat(a(saw(p1) + saw(p2) + saw(p3) * 0.7, 180 + 900 * exp(-t * 1.4), 0) * env * 1.5, 1.6);
      },
      0.85,
    );
  })();
  bank.drum = (() => {
    const a = svf(0.7);
    let ph = 0;
    return make(
      0.9,
      (t) => {
        ph += (TAU * (44 + 70 * exp(-t * 22))) / sr;
        return Math.sin(ph) * exp(-t * 5.2) + a(rnd(), 700, 0) * exp(-t * 38) * 0.8;
      },
      0.8,
    );
  })();
  return bank;
}
