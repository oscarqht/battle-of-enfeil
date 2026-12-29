import * as THREE from 'three';
import type { Stream } from '../fx/bolts';
import type { Sfx } from '../fx/blast';
import { MAX_BEAMS } from '../render/globals';
import { buildBank } from './synth';

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
interface Loop {
  g: GainNode;
  set(v: number, k?: number): void;
}

export interface Mix {
  rain: number;
  shield: number;
  weapon: number;
  engine: number;
  drag: number;
  stress: number;
  breath: number;
  muffle: number;
  music: number;
  alarm: number;
}

/** Web Audio mix: spatial one-shots with sound-speed delay, layered loops and an intensity-driven score. */
export class Audio implements Sfx {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private world!: GainNode;
  private filter!: BiquadFilterNode;
  private ui!: GainNode;
  private bank: Record<string, AudioBuffer> = {};
  private loops: Record<string, Loop> = {};
  private beamN: { g: GainNode; pan: StereoPannerNode; f: BiquadFilterNode }[] = [];
  private chargeN!: { g: GainNode; o: OscillatorNode; o2: OscillatorNode };
  private ear = new THREE.Vector3();
  private right = new THREE.Vector3(1, 0, 0);
  private tap: MediaStreamAudioDestinationNode | null = null;
  volume = 0.9;
  private nextBeat = 0;
  private beat = 0;
  private live = 0;
  readonly mix: Mix = { rain: 0, shield: 0, weapon: 0, engine: 0, drag: 0, stress: 0, breath: 0, muffle: 0, music: 0, alarm: 0 };
  private breathT = 0;
  private heartT = 0;

  start() {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const c = (this.ctx = new AudioContext({ latencyHint: 'interactive' }));
    void c.resume();
    this.master = c.createGain();
    this.master.gain.value = this.volume;
    const lim = c.createDynamicsCompressor();
    lim.threshold.value = -9;
    lim.knee.value = 8;
    lim.ratio.value = 12;
    lim.attack.value = 0.002;
    lim.release.value = 0.18;
    const pre = c.createGain(),
      low = c.createBiquadFilter(),
      air = c.createBiquadFilter();
    pre.gain.value = 0.54;
    low.type = 'lowshelf';
    low.frequency.value = 95;
    low.gain.value = -3.5;
    air.type = 'highshelf';
    air.frequency.value = 2200;
    air.gain.value = 6;
    this.master.connect(pre).connect(low).connect(air).connect(lim).connect(c.destination);
    this.tap = c.createMediaStreamDestination();
    lim.connect(this.tap);
    this.filter = c.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 19000;
    this.world = c.createGain();
    this.world.connect(this.filter).connect(this.master);
    this.ui = c.createGain();
    this.ui.gain.value = 0.8;
    this.ui.connect(this.master);
    for (const [k, v] of Object.entries(buildBank(c.sampleRate))) {
      const b = c.createBuffer(1, v.length, c.sampleRate);
      b.copyToChannel(v as Float32Array<ArrayBuffer>, 0);
      this.bank[k] = b;
    }
    const noise = (kind: 'white' | 'pink' | 'brown' | 'drops', s = 4) => {
      const b = c.createBuffer(2, s * c.sampleRate, c.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = b.getChannelData(ch);
        let a = 0,
          p0 = 0,
          p1 = 0,
          p2 = 0,
          dr = 0;
        for (let i = 0; i < d.length; i++) {
          const w = Math.random() * 2 - 1;
          if (kind === 'white') d[i] = w * 0.5;
          else if (kind === 'brown') {
            a = (a + 0.02 * w) / 1.02;
            d[i] = a * 3.2;
          } else if (kind === 'pink') {
            p0 = 0.99765 * p0 + w * 0.099;
            p1 = 0.963 * p1 + w * 0.2965;
            p2 = 0.57 * p2 + w * 1.0527;
            d[i] = (p0 + p1 + p2 + w * 0.1848) * 0.16;
          } else {
            if (Math.random() < 0.0013) dr = 0.3 + Math.random() * 0.7;
            dr *= 0.985;
            d[i] = w * dr * 0.9;
          }
        }
        const f = 2400;
        for (let i = 0; i < f; i++) {
          const u = i / f;
          d[i] = d[i] * u + d[d.length - f + i] * (1 - u);
        }
      }
      return b;
    };
    const N = { white: noise('white'), pink: noise('pink'), brown: noise('brown'), drops: noise('drops') };
    const src = (b: AudioBuffer, rate = 1) => {
      const s = c.createBufferSource();
      s.buffer = b;
      s.loop = true;
      s.loopEnd = b.duration - 0.05;
      s.playbackRate.value = rate;
      s.start(0, Math.random() * 3);
      return s;
    };
    const flt = (type: BiquadFilterType, f: number, q = 0.7) => {
      const n = c.createBiquadFilter();
      n.type = type;
      n.frequency.value = f;
      n.Q.value = q;
      return n;
    };
    const loop = (name: string, out: AudioNode, ...chain: [AudioNode, ...AudioNode[]][]) => {
      const g = c.createGain(),
        bed = c.createGain();
      g.gain.value = 0;
      bed.gain.value = 0.55;
      g.connect(bed).connect(out);
      /* beds sit under the hits */ for (const ch of chain) {
        for (let i = 0; i < ch.length - 1; i++) ch[i].connect(ch[i + 1]);
        ch[ch.length - 1].connect(g);
      }
      this.loops[name] = { g, set: (v, k = 0.12) => g.gain.setTargetAtTime(v, c.currentTime, k) };
    };
    const gain = (v: number) => {
      const g = c.createGain();
      g.gain.value = v;
      return g;
    };
    const osc = (type: OscillatorType, f: number) => {
      const o = c.createOscillator();
      o.type = type;
      o.frequency.value = f;
      o.start();
      return o;
    };
    const lfo = (f: number, depth: number, p: AudioParam) => {
      const o = osc('sine', f),
        g = gain(depth);
      o.connect(g).connect(p);
    };
    loop(
      'rain',
      this.world,
      [src(N.pink), flt('highpass', 500), flt('lowpass', 7600), gain(0.55)],
      [src(N.drops), flt('bandpass', 2500, 0.8), gain(0.7)],
      [src(N.drops, 0.6), flt('bandpass', 900, 1.4), gain(0.8)],
      [src(N.brown), flt('lowpass', 260), gain(0.35)],
    );
    const wf = flt('bandpass', 340, 1.1);
    lfo(0.13, 150, wf.frequency);
    loop('wind', this.world, [src(N.brown, 0.8), wf, gain(1.2)]);
    loop(
      'weapon',
      this.world,
      [osc('sawtooth', 27.5), flt('lowpass', 120), gain(0.5)],
      [osc('sawtooth', 41.4), flt('lowpass', 150), gain(0.35)],
      [src(N.brown, 0.4), flt('lowpass', 85), gain(1.1)],
    );
    const sg = gain(0.22);
    lfo(0.21, 0.1, sg.gain);
    loop(
      'shield',
      this.world,
      [osc('sine', 55), gain(0.5)],
      [osc('sine', 82.6), gain(0.34)],
      [osc('triangle', 220.8), sg],
      [src(N.white), flt('bandpass', 3300, 9), gain(0.13)],
    );
    const ef = flt('lowpass', 520);
    lfo(7.3, 120, ef.frequency);
    loop(
      'engine',
      this.world,
      [src(N.brown, 1.2), ef, gain(1.5)],
      [osc('sawtooth', 48), flt('lowpass', 210), gain(0.34)],
      [src(N.white), flt('bandpass', 1500, 0.5), gain(0.12)],
    );
    loop(
      'drag',
      this.world,
      [src(N.brown, 1.4), flt('bandpass', 420, 0.8), gain(1.8)],
      [src(N.drops, 0.5), flt('lowpass', 1200), gain(0.8)],
    );
    const al = osc('square', 620),
      ag = gain(0);
    lfo(1.6, 0.5, ag.gain);
    loop('alarm', this.world, [al, flt('bandpass', 900, 2), ag, gain(0.25)]);
    loop(
      'pad',
      this.master,
      [osc('sawtooth', 36.71), flt('lowpass', 170), gain(0.42)],
      [osc('sawtooth', 36.98), flt('lowpass', 190), gain(0.36)],
      [osc('sawtooth', 55.3), flt('lowpass', 230), gain(0.2)],
    );
    for (let i = 0; i < MAX_BEAMS; i++) {
      const g = gain(0),
        pan = c.createStereoPanner(),
        f = flt('lowpass', 9000);
      // two copies of the rapid-fire loop at unrelated rates never line up into a steady buzz
      const shots = (rate: number) => {
        const s = c.createBufferSource();
        s.buffer = this.bank.volley;
        s.loop = true;
        s.playbackRate.value = rate;
        s.start(0, Math.random());
        return s;
      };
      for (const ch of [
        [shots(1 + ((i * 0.13) % 0.4)), gain(0.95)],
        [shots(0.71 + ((i * 0.115) % 0.28)), gain(0.6)],
        [osc('sawtooth', 43 + i * 1.7), flt('lowpass', 150), gain(0.28)],
      ] as AudioNode[][]) {
        for (let k = 0; k < ch.length - 1; k++) ch[k].connect(ch[k + 1]);
        ch[ch.length - 1].connect(g);
      }
      g.connect(f).connect(pan).connect(this.world);
      this.beamN.push({ g, pan, f });
    }
    const cg = gain(0),
      o = osc('sine', 80),
      o2 = osc('triangle', 121);
    o.connect(cg);
    o2.connect(cg);
    cg.connect(this.world);
    this.chargeN = { g: cg, o, o2 };
    this.nextBeat = c.currentTime + 0.4;
  }
  get stream() {
    return this.tap?.stream ?? null;
  }
  setVolume(v: number) {
    this.volume = v;
    if (this.ctx) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  }
  suspend(on: boolean) {
    if (this.ctx) void (on ? this.ctx.suspend() : this.ctx.resume());
  }

  private shot(name: string, out: AudioNode, gain: number, rate: number, delay: number, pan: number, lp: number) {
    const c = this.ctx;
    const b = this.bank[name];
    if (!c || !b || this.live > 46 || gain < 0.004) return;
    const s = c.createBufferSource();
    s.buffer = b;
    s.playbackRate.value = rate;
    const g = c.createGain();
    g.gain.value = gain;
    const p = c.createStereoPanner();
    p.pan.value = clamp(pan, -0.9, 0.9);
    let head: AudioNode = s;
    if (lp < 15000) {
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = lp;
      s.connect(f);
      head = f;
    }
    head.connect(g).connect(p).connect(out);
    this.live++;
    s.onended = () => {
      this.live--;
      p.disconnect();
    };
    s.start(c.currentTime + delay);
  }
  /** World sound: falls off, dulls and arrives late with distance. */
  at(name: string, p: THREE.Vector3, gain = 1, rate = 0.92 + Math.random() * 0.16) {
    const dx = p.x - this.ear.x,
      dy = p.y - this.ear.y,
      dz = p.z - this.ear.z,
      d = Math.hypot(dx, dy, dz);
    const pan = d > 0.5 ? ((dx * this.right.x + dz * this.right.z) / d) * Math.min(1, d / 6) : 0;
    this.shot(name, this.world, gain / (1 + (d / 22) ** 1.25), rate, Math.min(1.3, d / 343), pan, 18000 / (1 + d / 60));
  }
  play(name: string, gain = 1, rate = 1) {
    if (this.ctx) this.shot(name, this.ui, gain, rate, 0, 0, 20000);
  }
  body(name: string, gain = 1, rate = 1) {
    if (this.ctx) this.shot(name, this.world, gain, rate, 0, 0, 20000);
  }

  /** Radio chatter: band-limited buzz shaped into as many syllables as the subtitle has. */
  radio(syllables: number) {
    const c = this.ctx;
    if (!c) return;
    this.play('squelch', 0.5);
    const n = Math.min(26, syllables),
      t0 = c.currentTime + 0.12,
      bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1500;
    bp.Q.value = 1.1;
    const sh = c.createWaveShaper();
    const cv = new Float32Array(257);
    for (let i = 0; i < 257; i++) cv[i] = Math.tanh((i / 128 - 1) * 5);
    sh.curve = cv;
    const g = c.createGain();
    g.gain.value = 0;
    const o = c.createOscillator();
    o.type = 'sawtooth';
    const f1 = c.createBiquadFilter(),
      f2 = c.createBiquadFilter();
    f1.type = f2.type = 'bandpass';
    f1.Q.value = 7;
    f2.Q.value = 9;
    o.connect(f1).connect(g);
    o.connect(f2).connect(g);
    const out = c.createGain();
    out.gain.value = 0.15;
    g.connect(sh).connect(bp).connect(out).connect(this.ui);
    const base = 98 + Math.random() * 26;
    let t = t0;
    for (let i = 0; i < n; i++) {
      const d = 0.11 + Math.random() * 0.07;
      o.frequency.setTargetAtTime(base * (0.88 + Math.random() * 0.34), t, 0.02);
      f1.frequency.setTargetAtTime([320, 520, 730, 440][(Math.random() * 4) | 0], t, 0.02);
      f2.frequency.setTargetAtTime([900, 1250, 1750, 2200][(Math.random() * 4) | 0], t, 0.02);
      g.gain.setTargetAtTime(0.9, t, 0.012);
      g.gain.setTargetAtTime(0.03, t + d * 0.72, 0.016);
      t += d;
    }
    o.start(t0);
    o.stop(t + 0.1);
    o.onended = () => {
      out.disconnect();
    };
    const e = this.bank.squelch;
    if (e) {
      const s = c.createBufferSource();
      s.buffer = e;
      const eg = c.createGain();
      eg.gain.value = 0.35;
      s.connect(eg).connect(this.ui);
      s.start(t + 0.05);
    }
  }

  update(dt: number, cam: THREE.PerspectiveCamera, fire: Stream[], charge: number, eye: THREE.Vector3) {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    const m = this.mix,
      now = c.currentTime;
    this.ear.copy(cam.position);
    this.right.set(1, 0, 0).applyQuaternion(cam.quaternion);
    const L = this.loops;
    L.rain.set(m.rain * 0.42);
    L.wind.set(m.rain * 0.2 + m.engine * 0.12);
    L.weapon.set(m.weapon * 0.55);
    L.shield.set(m.shield * 0.22);
    L.engine.set(m.engine * 0.62);
    L.drag.set(m.drag * 0.55, 0.06);
    L.alarm.set(m.alarm * 0.16);
    this.filter.frequency.setTargetAtTime(19000 * Math.pow(0.018, clamp(m.muffle)), now, 0.08);
    const q = new THREE.Vector3(),
      ab = new THREE.Vector3();
    fire.forEach((b, i) => {
      const n = this.beamN[i];
      if (b.power < 0.06) {
        n.g.gain.setTargetAtTime(0, now, 0.05);
        return;
      }
      ab.copy(b.b).sub(b.a);
      const t = clamp(q.copy(this.ear).sub(b.a).dot(ab) / ab.lengthSq());
      q.copy(b.a).addScaledVector(ab, t);
      const d = q.distanceTo(this.ear);
      q.sub(this.ear);
      n.pan.pan.setTargetAtTime(clamp(q.dot(this.right) / Math.max(d, 4), -0.85, 0.85), now, 0.05);
      n.g.gain.setTargetAtTime((b.power * 1.15) / (1 + (d / 26) ** 1.15), now, 0.03);
      n.f.frequency.setTargetAtTime(12000 / (1 + d / 45), now, 0.05);
    });
    const ch = this.chargeN,
      cd = eye.distanceTo(this.ear);
    ch.g.gain.setTargetAtTime(charge > 0.01 ? (0.05 + charge * 0.3) / (1 + (cd / 300) ** 2) : 0, now, 0.05);
    ch.o.frequency.setTargetAtTime(74 + 330 * charge * charge, now, 0.04);
    ch.o2.frequency.setTargetAtTime(111 + 510 * charge * charge, now, 0.04);
    this.breathT -= dt;
    if (m.breath > 0.02 && this.breathT < 0) {
      const s = clamp(m.stress),
        per = 1.9 - s * 1.1;
      this.breathT = per;
      this.breathe(per * 0.42, 0.055 + 0.1 * s * m.breath, 1150);
      this.breathe(per * 0.45, 0.05 + 0.08 * s * m.breath, 760, per * 0.48);
    }
    this.heartT -= dt;
    if (m.stress > 0.55 && this.heartT < 0) {
      this.heartT = 0.95 - m.stress * 0.4;
      this.shot('drum', this.master, 0.34 * m.stress, 0.72, 0, 0, 300);
      this.shot('drum', this.master, 0.22 * m.stress, 0.8, 0.16, 0, 300);
    }
    this.score(now);
  }
  private breathe(len: number, g: number, f: number, delay = 0) {
    const c = this.ctx!;
    const s = c.createBufferSource();
    const b = c.createBuffer(1, Math.ceil(len * c.sampleRate), c.sampleRate),
      d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) {
      const u = i / d.length;
      d[i] = (Math.random() * 2 - 1) * Math.sin(Math.PI * Math.pow(u, 0.7)) ** 1.6;
    }
    s.buffer = b;
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = f;
    bp.Q.value = 1.3;
    const n = c.createGain();
    n.gain.value = g;
    s.connect(bp).connect(n).connect(this.master);
    s.start(c.currentTime + delay);
    s.onended = () => n.disconnect();
  }

  /** Low pulse, drums and a semitone ostinato that thicken with intensity. */
  private score(now: number) {
    const k = clamp(this.mix.music),
      c = this.ctx!;
    this.loops.pad.set(k * 0.24, 1.2);
    if (k < 0.02) {
      this.nextBeat = now + 0.2;
      return;
    }
    const step = 60 / (76 + k * 40) / 2;
    while (this.nextBeat < now + 0.12) {
      const t = this.nextBeat,
        b = this.beat++;
      const at = (n: string, g: number, r: number) => {
        const s = c.createBufferSource();
        s.buffer = this.bank[n];
        s.playbackRate.value = r;
        const a = c.createGain();
        a.gain.value = g;
        s.connect(a).connect(this.master);
        s.start(t);
        s.onended = () => a.disconnect();
      };
      if (b % 8 === 0) at('drum', 0.36 * k, 0.8);
      if (k > 0.45 && (b % 8 === 3 || b % 8 === 6)) at('drum', 0.26 * k, 1.05);
      if (k > 0.75 && b % 2 === 1) at('drum', 0.12 * k, 1.5);
      if (b % 32 === 0 && k > 0.3) at('swell', 0.24 * k, [1, 0.9439, 1.0595, 0.8909][(b / 32) % 4]);
      if (k > 0.35) {
        const o = c.createOscillator(),
          f = c.createBiquadFilter(),
          g = c.createGain();
        o.type = 'sawtooth';
        o.frequency.value = 73.42 * [1, 1, 1.0595, 1, 1, 1.1892, 1.0595, 1][b % 8];
        f.type = 'lowpass';
        f.frequency.setValueAtTime(260 + 900 * k, t);
        f.frequency.exponentialRampToValueAtTime(120, t + step * 0.8);
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.052 * k, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.001, t + step * 0.9);
        o.connect(f).connect(g).connect(this.master);
        o.start(t);
        o.stop(t + step);
        o.onended = () => g.disconnect();
      }
      this.nextBeat += step;
    }
  }
}
