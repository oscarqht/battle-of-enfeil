import * as THREE from 'three';
import type { Stream } from '../fx/bolts';
import type { Sfx } from '../fx/blast';
import { MAX_BEAMS } from '../render/globals';
import { radioCues, type RadioLine } from './radio';
import { beds, type Effect, type Samples } from './samples';
import { buildScore } from './synth';

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));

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
  private orbitalTail: AudioScheduledSourceNode[] = [];
  private transmission: AudioBufferSourceNode | null = null;
  private instruments!: ReturnType<typeof buildScore>;
  private pad!: AudioParam;
  private loops: Record<string, AudioParam> = {};
  private beamN: { g: GainNode; pan: StereoPannerNode; f: BiquadFilterNode }[] = [];
  private chargeN!: { gain: AudioParam; rate: AudioParam };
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

  constructor(private readonly bank: Samples) {}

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
    const gain = (v: number) => {
      const g = c.createGain();
      g.gain.value = v;
      return g;
    };
    // The files already contain the crossfade. Loop the full buffer, including the join.
    const loop = (name: Effect, rate = 1) => {
      const s = c.createBufferSource();
      const b = this.bank[name];
      if (b) {
        s.buffer = b;
        s.loop = true;
        s.playbackRate.value = rate;
        s.start(0, Math.random() * b.duration);
      }
      return s;
    };
    const ambience = gain(0.55);
    ambience.connect(this.world);
    for (const name of beds) {
      const g = gain(0);
      loop(name).connect(g).connect(ambience);
      this.loops[name] = g.gain;
    }
    for (let i = 0; i < MAX_BEAMS; i++) {
      const g = gain(0),
        pan = c.createStereoPanner(),
        f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.Q.value = 0.7;
      f.frequency.value = 9000;
      // Offset each port so overlapping volleys never lock into a single buzz.
      loop('volley', 1 + ((i * 0.13) % 0.4)).connect(gain(0.95)).connect(g);
      loop('volley', 0.71 + ((i * 0.115) % 0.28)).connect(gain(0.6)).connect(g);
      g.connect(f).connect(pan).connect(this.world);
      this.beamN.push({ g, pan, f });
    }
    const charge = loop('charge'),
      cg = gain(0);
    charge.connect(cg).connect(this.world);
    this.chargeN = { gain: cg.gain, rate: charge.playbackRate };

    this.instruments = buildScore(c);
    const pad = gain(0);
    pad.connect(gain(0.55)).connect(this.master);
    this.pad = pad.gain;
    for (const [hz, cutoff, level] of [
      [36.71, 170, 0.42],
      [36.98, 190, 0.36],
      [55.3, 230, 0.2],
    ]) {
      const o = c.createOscillator(),
        f = c.createBiquadFilter();
      o.type = 'sawtooth';
      o.frequency.value = hz;
      f.frequency.value = cutoff;
      f.Q.value = 0.7;
      o.connect(f).connect(gain(level)).connect(pad);
      o.start();
    }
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

  private shot(name: Effect, out: AudioNode, gain: number, rate: number, delay = 0, pan = 0, lp = 20000) {
    const c = this.ctx;
    const b = this.bank[name];
    if (!c || !b || (this.live > 46 && name !== 'nuke') || gain < 0.004) return;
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
    return s;
  }
  /** World sound: falls off, dulls and arrives late with distance. */
  at(name: Effect, p: THREE.Vector3, gain = 1, rate = 0.92 + Math.random() * 0.16) {
    const dx = p.x - this.ear.x,
      dy = p.y - this.ear.y,
      dz = p.z - this.ear.z,
      d = Math.hypot(dx, dy, dz);
    const pan = d > 0.5 ? ((dx * this.right.x + dz * this.right.z) / d) * Math.min(1, d / 6) : 0;
    this.shot(name, this.world, gain / (1 + (d / 22) ** 1.25), rate, Math.min(1.3, d / 343), pan, 18000 / (1 + d / 60));
  }
  body(name: Effect, gain = 1, rate = 1) {
    if (this.ctx) this.shot(name, this.world, gain, rate);
  }

  resetStrike() {
    for (const s of this.orbitalTail) s.stop();
    this.orbitalTail.length = 0;
  }
  /** One transient with a falling pressure wave. Both feed the usual world filter, volume and limiter. */
  orbitalStrike() {
    const c = this.ctx;
    if (!c) return;
    const now = c.currentTime;
    const snap = this.shot('nuke', this.world, 1.52, 0.87);
    if (snap) this.orbitalTail.push(snap);
    const pressure = c.createOscillator(), envelope = c.createGain();
    pressure.frequency.setValueAtTime(86, now);
    pressure.frequency.exponentialRampToValueAtTime(47, now + 0.14);
    pressure.frequency.exponentialRampToValueAtTime(32, now + 1.6);
    pressure.frequency.exponentialRampToValueAtTime(26, now + 3.3);
    const a = envelope.gain;
    a.setValueAtTime(0, now);
    a.linearRampToValueAtTime(0.94, now + 0.026);
    a.exponentialRampToValueAtTime(0.39, now + 0.85);
    a.exponentialRampToValueAtTime(0.21, now + 1.68);
    a.exponentialRampToValueAtTime(0.0001, now + 3.4);
    pressure.connect(envelope).connect(this.world);
    pressure.onended = () => envelope.disconnect();
    pressure.start(now);
    pressure.stop(now + 3.42);
    this.orbitalTail.push(pressure);
  }

  /** Play a complete English call at native pitch. Clearing the channel also cancels the closing click. */
  radio(line: RadioLine | null) {
    const c = this.ctx;
    if (!c) return 0;
    this.transmission?.stop();
    this.transmission = null;
    const now = c.currentTime,
      level = this.world.gain;
    level.cancelScheduledValues(now);
    if (!line || !this.bank.radio) {
      level.setTargetAtTime(1, now, 0.08);
      return 0;
    }
    const [offset, duration] = radioCues[line];
    const keyUp = 0.09,
      start = now + keyUp,
      voice = c.createBufferSource(),
      gain = c.createGain();
    voice.buffer = this.bank.radio;
    gain.gain.value = 1.6;
    voice.connect(gain).connect(this.master);
    this.transmission = voice;
    voice.onended = () => {
      gain.disconnect();
      if (this.transmission !== voice) return;
      this.transmission = null;
      this.shot('squelch', this.master, 0.21, 1);
    };
    // Keep the receiver clear of the world's distance filtering and lower gunfire under the words.
    level.setTargetAtTime(0.35, now, 0.035);
    level.setTargetAtTime(1, start + duration, 0.14);
    this.shot('squelch', this.master, 0.33, 1);
    voice.start(start, offset, duration);
    return keyUp + duration + (this.bank.squelch?.duration ?? 0);
  }

  update(dt: number, cam: THREE.PerspectiveCamera, fire: Stream[], charge: number, eye: THREE.Vector3) {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    const m = this.mix,
      now = c.currentTime;
    this.ear.copy(cam.position);
    this.right.set(1, 0, 0).applyQuaternion(cam.quaternion);
    const L = this.loops;
    L.rain.setTargetAtTime(m.rain * 0.34, now, 0.12);
    L.wind.setTargetAtTime(m.rain * 0.2 + m.engine * 0.12, now, 0.12);
    L.weapon.setTargetAtTime(m.weapon * 0.55, now, 0.12);
    L.shieldHum.setTargetAtTime(m.shield * 0.3, now, 0.12);
    L.engine.setTargetAtTime(m.engine * 0.62, now, 0.12);
    L.drag.setTargetAtTime(m.drag * 0.55, now, 0.06);
    L.alarm.setTargetAtTime(m.alarm * 0.38, now, 0.12);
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
    ch.gain.setTargetAtTime(charge > 0.01 ? (0.05 + charge * 0.42) / (1 + (cd / 300) ** 2) : 0, now, 0.05);
    ch.rate.setTargetAtTime(0.8 + 1.6 * charge * charge, now, 0.04);
    this.breathT -= dt;
    if (m.breath > 0.02 && this.breathT < 0) {
      const s = clamp(m.stress),
        per = 1.9 - s * 1.1;
      this.breathT = per;
      const level = (0.09 + s * 0.15) * m.breath;
      const rate = Math.min(1.5, 1.8 / per);
      this.shot('inhale', this.master, level, rate);
      this.shot('exhale', this.master, 0.8 * level, rate, per * 0.48);
    }
    this.heartT -= dt;
    if (m.stress > 0.55 && this.heartT < 0) {
      this.heartT = 0.95 - m.stress * 0.4;
      this.shot('heartbeat', this.master, 0.38 * m.stress, 1);
    }
    this.score(now);
  }

  /** Low pulse, drums and a semitone ostinato that thicken with intensity. */
  private score(now: number) {
    const k = clamp(this.mix.music),
      c = this.ctx!;
    this.pad.setTargetAtTime(k * 0.24, now, 1.2);
    if (k < 0.02) {
      this.nextBeat = now + 0.2;
      return;
    }
    const step = 60 / (76 + k * 40) / 2;
    while (this.nextBeat < now + 0.12) {
      const t = this.nextBeat,
        b = this.beat++;
      const at = (n: keyof typeof this.instruments, g: number, r: number) => {
        const s = c.createBufferSource();
        s.buffer = this.instruments[n];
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
