import * as THREE from 'three';
import { B } from '../actors/rig';
import type { Soldier } from '../actors/soldiers';
import { Audio } from '../audio/engine';
import { footsteps } from '../audio/samples';
import { Shield } from '../fx/shield';
import type { Assets } from '../render/assets';
import { G } from '../render/globals';
import { RIDGE_Z, SHIELD_Z, WEAPON_Z } from '../world/layout';
import { CameraRig } from './camera';
import { Director } from './director';
import type { Hud } from './hud';
import { Input } from './input';
import { Mission, type Checkpoint } from './mission';
import { Player } from './player';
import { World } from './world';

/** On a high-density screen, auto quality sharpens the picture up to about this many pixels. */
const SHARP = 2.6e6;

export class Game {
  readonly world: World;
  readonly input: Input;
  readonly audio: Audio;
  readonly cam: CameraRig;
  readonly player: Player;
  readonly director: Director;
  readonly mission: Mission;
  state: 'title' | 'play' | 'pause' | 'dead' | 'end' = 'title';
  private last = performance.now();
  private deadT = 0;
  private pending: { t: number; p: THREE.Vector3 }[] = [];
  readonly frames: number[] = [];
  private acc = 0;
  private cnt = 0;
  private stepI = 0;
  private good = 0;
  /** Rendered pixels per CSS pixel before the automatic scale. */
  private ratio = 1;
  private titleT = 0;
  fps = 60;
  constructor(
    private canvas: HTMLCanvasElement,
    assets: Assets,
    private hud: Hud,
  ) {
    this.audio = new Audio(assets.sounds);
    this.world = new World(canvas, assets, this.audio);
    this.input = new Input(canvas);
    this.cam = new CameraRig(this.world);
    this.player = new Player(this.world, this.input, this.cam, this.audio);
    this.director = new Director(this.world, this.audio);
    this.mission = new Mission(this.world, this.player, this.cam, this.director, hud, this.audio, this.input);
    const w = this.world;
    const sledMove = w.field.mover(assets.props.volumes.sled, 1.7, 1.4);
    this.moveSled = () => sledMove(w.sled.group.visible && !w.sled.attached ? w.sled.group.matrixWorld : null);
    w.soldiers.hooks = {
      onDown: (_s, x, y, z) => {
        this.audio.at('hurt', new THREE.Vector3(x, y, z), 0.7);
      },
      muzzle: (s) => this.muzzle(s),
      step: (s, v) => this.step(s, v),
    };
    w.ships.onWash = (c, k) => {
      const y = Math.max(w.terrain.at(c.p.x, c.p.z), 0);
      const n = k > 2 ? 22 : Math.random() < k * 0.8 ? 1 : 0;
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.28,
          r = 2 + Math.random() * 4;
        w.particles.puff(
          'steam',
          new THREE.Vector3(c.p.x + Math.cos(a) * r, y + 0.3, c.p.z + Math.sin(a) * r),
          new THREE.Vector3(Math.cos(a) * 13, 1.2, Math.sin(a) * 13),
          1.2 + Math.random() * 1.6,
          0.8,
          3 + Math.random() * 3,
          { drag: 1.5, alpha: 0.36 },
        );
      }
      if (k > 2) this.audio.at('thud', c.p, 1.2);
    };
    w.ships.onCrash = (c) => this.director.crash(c);
    this.player.onDeath = () => {
      hud.clearRadio();
      this.state = 'dead';
      this.deadT = 0;
    };
    this.mission.onEnd = () => {
      this.state = 'end';
      this.input.enabled = false;
      this.input.release();
      const m = Math.floor(this.mission.clock / 60),
        s = Math.floor(this.mission.clock % 60);
      this.hud.ended(
        [
          ['s_time', `${m}:${String(s).padStart(2, '0')}`],
          ['s_retries', String(this.mission.retries)],
          ['s_lost', String(w.soldiers.casualties)],
        ],
        () => this.begin(),
      );
    };
    hud.onRadio = (line) => this.audio.radio(line);
    hud.onSettings = () => this.applySettings();
    this.input.onUnlock = () => {
      if (this.state === 'play') this.pause();
    };
    this.input.onKey = (c) => {
      if (c === 'Escape' && this.state === 'play' && !this.input.locked) this.pause();
      else if (c === 'KeyR' && this.state === 'dead' && this.deadT > 1.2) this.retry();
    };
    addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'play') this.pause();
    });
    this.applySettings();
    w.pipe.warm(w.scene, w.cam);
    this.showTitle();
  }
  private moveSled: () => void = () => {};

  private showTitle() {
    const w = this.world;
    this.state = 'title';
    this.hud.show(false);
    w.soldiers.clear(0);
    w.sled.place(-2.5, -147, 0.25);
    w.soldiers.front = -105;
    w.soldiers.target = 40;
    for (let i = 0; i < 26; i++) {
      const k = (Math.random() - 0.5) * 7;
      w.ground.stamp(-20 + i * 2.1, -78 + k * 0.4 + i * 0.5, 1.5, i > 10 ? 0.8 : 0.4, 0.9);
    }
    this.director.harass = 2.4;
    this.director.active = false;
    w.shield.reset();
    w.weapon.reset();
    this.mission.phase = 'title';
    w.soldiers.spawnWave(34, () => [(Math.random() - 0.5) * 90, -44 - Math.random() * 50]);
    this.hud.title(() => this.begin());
  }
  begin(cp: Checkpoint = 'drop') {
    this.audio.start();
    this.audio.setVolume(this.hud.settings.volume);
    this.world.soldiers.casualties = 0;
    this.mission.retries = 0;
    this.mission.clock = 0;
    this.play(cp);
  }
  private play(cp: Checkpoint) {
    this.hud.close();
    this.input.clear();
    this.input.enabled = true;
    this.input.capture();
    this.canvas.focus();
    this.audio.mix.muffle = 0;
    this.audio.suspend(false);
    this.pending = [];
    this.mission.start(cp);
    this.moveSled();
    this.state = 'play';
    this.last = performance.now();
  }
  retry() {
    this.mission.retries++;
    this.play(this.mission.checkpoint);
  }
  pause() {
    if (this.state !== 'play') return;
    this.state = 'pause';
    this.input.enabled = false;
    this.input.release();
    this.input.clear();
    this.audio.suspend(true);
    this.hud.pause(
      () => {
        this.hud.close();
        this.input.enabled = true;
        this.input.capture();
        this.audio.suspend(false);
        this.state = 'play';
        this.last = performance.now();
      },
      () => this.retry(),
      () => this.begin(),
    );
  }

  private applySettings() {
    const s = this.hud.settings,
      p = this.world.pipe;
    this.input.sensitivity = s.sens;
    this.audio.setVolume(s.volume);
    p.post.uGamma.value = s.bright;
    const q = s.quality;
    p.reflections = q !== 'low';
    p.samples = q === 'low' ? 0 : 4;
    p.scale = q === 'high' ? 1 : q === 'medium' ? 0.82 : q === 'low' ? 0.66 : 1;
    this.world.rain.quality(q === 'low' ? 0.45 : q === 'medium' ? 0.75 : 1);
    G.uShadowOn.value = q === 'low' ? 0 : 1;
    p.width = 0;
    this.resize();
  }
  resize() {
    const q = this.hud.settings.quality,
      fit = Math.max(1, Math.sqrt(SHARP / (innerWidth * innerHeight)));
    this.ratio = Math.min(devicePixelRatio, q === 'high' ? 1.5 : q === 'auto' ? Math.min(1.5, fit) : 1);
    this.world.resize(innerWidth, innerHeight, this.ratio);
  }
  /** Auto quality trades resolution for frame time in coarse steps. */
  private adapt(ms: number) {
    this.acc += ms;
    this.cnt++;
    if (this.cnt < 50) return;
    const a = this.acc / this.cnt;
    this.acc = this.cnt = 0;
    this.fps = 1000 / a;
    if (this.hud.settings.quality !== 'auto' || document.hidden) return;
    const p = this.world.pipe,
      floor = 0.6 / Math.max(1, this.ratio);
    if (a > 19.5 && p.scale > floor) {
      p.scale = Math.max(floor, p.scale - 0.1);
      this.good = -14;
      this.resize();
    } else if (a < 17.2 && p.scale < 1) {
      if (++this.good > 8) {
        p.scale = Math.min(1, p.scale + 0.1);
        this.good = 0;
        this.resize();
      }
    } else this.good = Math.min(this.good, 0);
  }

  private step(s: Soldier, v: number) {
    const c = this.world.cam.position,
      p = s.pose,
      d = Math.hypot(p.x - c.x, p.z - c.z);
    const w = this.world;
    // boots churn the mud into paths
    if (d < 60) w.ground.stamp(p.x + (Math.random() - 0.5) * 0.3, p.z + (Math.random() - 0.5) * 0.3, 0.42, 0, 0, 0.34);
    if (d > 17) return;
    const y = Math.max(w.terrain.at(p.x, p.z), 0),
      wet = w.terrain.at(p.x, p.z) < 0;
    const step = footsteps[this.stepI++ % footsteps.length];
    this.audio.at(step, new THREE.Vector3(p.x, p.y, p.z), s.id === 0 ? 0.42 : 0.24, wet ? 1.25 : 0.95);
    const n = wet ? 3 : v > 3 ? 1 : 0;
    for (let i = 0; i < n; i++)
      w.particles.puff(
        wet ? 'steam' : 'mud',
        new THREE.Vector3(p.x + (Math.random() - 0.5) * 0.3, y + 0.05, p.z + (Math.random() - 0.5) * 0.3),
        new THREE.Vector3((Math.random() - 0.5) * 1.6, 1.3 + Math.random() * 1.4, (Math.random() - 0.5) * 1.6),
        0.35 + Math.random() * 0.25,
        0.05,
        0.16 + Math.random() * 0.2,
        { drag: 1, lift: -8, alpha: 0.5 },
      );
  }
  private muzzle(s: Soldier) {
    const w = this.world,
      c = w.cam.position;
    const far = Math.hypot(s.x - c.x, s.z - c.z);
    if (far > 130) return;
    w.soldiers.solve(s);
    const m = new THREE.Vector3();
    w.soldiers.rig.point(B.gun, 0, 0.046, -0.62, m);
    const to = new THREE.Vector3();
    if (s.id === 0) {
      this.cam.forward(to);
      to.multiplyScalar(260).add(c);
    } else to.set((Math.random() - 0.5) * 56, 36 + Math.random() * 74, WEAPON_Z + 48);
    const d = to.sub(m).normalize();
    d.x += (Math.random() - 0.5) * 0.012;
    d.y += (Math.random() - 0.5) * 0.012;
    d.normalize();
    const h = Shield.cast(m, d);
    let L = h ?? 300;
    const g = w.terrain.ray(m, d, L);
    if (g >= 0) L = g;
    const f = w.field.ray(m, d, L);
    if (f >= 0) L = f;
    const v = 230;
    w.particles.spark(m, d.clone().multiplyScalar(v * 1.4), Math.min(1.4, L / v), 9, 0.018, 0);
    w.particles.puff('glow', m, new THREE.Vector3(), 0.05, 0.1, 0.34, { heat: 12 });
    if (far < 25) w.lights.flash(m, new THREE.Color(1, 0.75, 0.45), 14, 0.06, 0.2);
    this.audio.at('gun', m, s.id === 0 ? 0.5 : 0.34);
    if (h !== null && L === h && this.pending.length < 30 && Math.random() < 0.5)
      this.pending.push({ t: L / v, p: m.clone().addScaledVector(d, h) });
    else if (s.id === 0 && L < 60) this.pending.push({ t: L / v, p: m.clone().addScaledVector(d, L) });
  }

  frame(now: number) {
    const raw = now - this.last;
    this.last = now;
    const dt = Math.min(0.05, Math.max(0.0005, raw / 1000));
    if (raw < 400) {
      this.frames.push(raw);
      if (this.frames.length > 60000) this.frames.shift();
      if (this.state === 'play') this.adapt(raw);
    }
    const w = this.world,
      i = this.input;
    const run = this.state === 'play' || this.state === 'dead' || this.state === 'end';
    const slow = this.state === 'dead' ? 0.35 : 1;
    const g = this.state === 'pause' ? 0 : dt * slow;
    if (run) {
      const s = this.player.stance;
      if (this.state === 'play' && s !== 'cabin' && s !== 'arm' && !this.cam.cine) {
        const m = i.look();
        this.player.steered = Math.abs(m.x) + Math.abs(m.y) > 3;
        this.cam.turn(m.x * 0.0021, m.y * 0.0019);
      } else if (s === 'arm') i.look();
      this.player.look(w.weapon.eye);
      this.player.update(g);
      this.moveSled();
      const live = this.player.stance === 'dead' ? null : this.player;
      if (this.mission.phase !== 'drop' && this.mission.phase !== 'ending' && this.mission.phase !== 'end') this.director.update(g, live);
      this.mission.update(g);
      w.soldiers.update(g, this.player.pos, this.director.threat);
      w.sled.update(g, this.player.towing ? (w.soldiers.solve(this.player.body), this.player.hands()) : null);
      w.focus.copy(this.player.pos);
      this.cam.target.copy(this.player.pos);
      this.cam.update(g, this.player.speed);
      if (this.mission.phase !== 'ending' && this.mission.phase !== 'end') this.player.body.visible = !this.cam.cramped;
      this.readout();
      if (this.state === 'dead') {
        this.deadT += dt;
        const p = w.pipe.post;
        p.uHurt.value = Math.min(1, p.uHurt.value + dt * 1.6);
        p.uFadeOut.value = Math.min(0.55, Math.max(0, this.deadT - 1) * 0.5);
        if (this.deadT > 1.6 && !this.hud.menuOpen) {
          this.hud.show(false);
          this.input.enabled = false;
          this.input.release();
          this.hud.failed(
            this.player.why || 'blast',
            () => this.retry(),
            () => this.begin(),
          );
        }
      } else if (this.state === 'play') {
        const p = w.pipe.post;
        p.uHurt.value += ((this.player.hp < 60 ? (60 - this.player.hp) / 70 : 0) - p.uHurt.value) * Math.min(1, dt * 4);
      }
    } else if (this.state === 'title') {
      this.titleT += dt;
      const t = this.titleT;
      const y = w.terrain.at(-10, -52);
      this.cam.cine = {
        p: new THREE.Vector3(-9 + Math.sin(t * 0.05) * 2.5, y + 2.0 + Math.sin(t * 0.09) * 0.2, -50),
        look: new THREE.Vector3(-54, 90, WEAPON_Z),
        fov: 48,
      };
      this.player.pos.set(-9, y, -64);
      this.director.update(dt, null);
      w.soldiers.update(dt, this.player.pos, this.director.threat);
      w.focus.set(-8, y, -62);
      this.cam.update(dt, 0);
    }
    for (const q of this.pending) {
      q.t -= g;
      if (q.t <= 0) {
        if (Shield.inside(q.p, 1.5) || !Shield.inside(q.p, -1.5)) w.blasts.hit(q.p, new THREE.Vector3(0, 1, 0), 0.25);
        else {
          w.shield.hit(q.p, 0.28, 0.8, 0);
          if (q.p.distanceTo(w.cam.position) < 150) w.particles.sparkBurst(q.p, new THREE.Vector3(0, 0.2, 1), 4, 9, 1, 8, 0.03);
        }
      }
    }
    this.pending = this.pending.filter((q) => q.t > 0);
    this.hud.update(g);
    w.sync(g);
    this.audio.update(g, w.cam, w.bolts.streams, w.weapon.alive ? w.weapon.charge : 0, w.weapon.eye);
    w.render();
    i.endFrame();
  }

  private readout() {
    const p = this.mission.phase,
      pl = this.player;
    if (this.state !== 'play') return;
    const field = p === 'advance' || p === 'strike' || p === 'haul';
    this.hud.vitals(pl.hp, pl.stamina, field ? (pl.sheltered ? 'safe' : 'open') : 'none');
    if (p === 'advance' || p === 'haul' || (p === 'strike' && this.mission.t > 22)) {
      const d = this.director;
      this.hud.warning(
        d.state === 'charge' ? 'w_charge' : d.state === 'sweep' ? 'w_fire' : null,
        d.state === 'charge' ? d.t / d.chargeTime : 1,
      );
    }
  }

  /** Read-only snapshot used by the automated playthrough. */
  snapshot() {
    const m = this.mission,
      pl = this.player,
      d = this.director,
      w = this.world;
    return {
      state: this.state,
      phase: m.phase,
      t: m.t,
      checkpoint: m.checkpoint,
      retries: m.retries,
      pos: [pl.pos.x, pl.pos.y, pl.pos.z],
      yaw: this.cam.yaw,
      pitch: this.cam.pitch,
      stance: pl.stance,
      hp: pl.hp,
      stamina: pl.stamina,
      crouched: pl.crouched,
      exposure: pl.exposure,
      why: pl.why,
      speed: pl.speed,
      beam: { active: d.active, state: d.state, cool: d.cool, eta: d.eta, lock: !!d.lock, hit: [d.hit.x, d.hit.y, d.hit.z] },
      cannon: {
        yaw: this.cam.yaw,
        pitch: this.cam.pitch,
        shots: m.shots,
        charge: w.breaker.charge,
        recoil: w.breaker.recoil,
        wrecked: m.retaliated,
        target: m.retaliation?.toArray(),
        x: w.breaker.pickup.x,
        z: w.breaker.pickup.z,
      },
      sled: { x: w.sled.p.x, z: w.sled.p.z, yaw: w.sled.yaw },
      spots: w.field.spots.filter((s) => Math.abs(s.x) < 14).map((s) => [s.x, s.z, s.low ? 1 : 0]),
      alive: w.soldiers.all.filter((s) => s.active && s.alive).length,
      casualties: w.soldiers.casualties,
      overload: m.overloadLevel,
      ridge: RIDGE_Z,
      shield: SHIELD_Z,
      weapon: WEAPON_Z,
      arcs: (m as unknown as { arcs: { p: THREE.Vector3; t: number }[] }).arcs.map((a) => [a.p.x, a.p.z, a.t]),
      scale: w.pipe.scale,
      size: [w.pipe.width, w.pipe.height],
      tris: w.pipe.renderer.info.render.triangles,
      calls: w.pipe.renderer.info.render.calls,
    };
  }
}
