/** The drum and swell belong to the adaptive score. All gameplay effects use recorded samples. */
export function buildScore(c: BaseAudioContext) {
  const sr = c.sampleRate;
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
  const make = (s: number, f: (t: number) => number, p: number) => {
    const buffer = c.createBuffer(1, Math.ceil(s * sr), sr);
    const b = buffer.getChannelData(0);
    for (let i = 0; i < b.length; i++) b[i] = f(i / sr);
    norm(b, p);
    return buffer;
  };
  const sat = (x: number, k: number) => Math.tanh(x * k);
  const swell = (() => {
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
  const drum = (() => {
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
  return { swell, drum };
}
