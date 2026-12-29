import * as THREE from 'three';
import { ShieldBreaker, Sled } from '../actors/gear';
import { Ships } from '../actors/ships';
import { Soldiers } from '../actors/soldiers';
import { Weapon } from '../actors/weapon';
import { Blasts, Shaker, type Sfx } from '../fx/blast';
import { Bolts } from '../fx/bolts';
import { bindFx } from '../fx/common';
import { Lights } from '../fx/lights';
import { Particles } from '../fx/particles';
import { PortSmoke } from '../fx/ports';
import { Rain } from '../fx/rain';
import { Shield } from '../fx/shield';
import { Smoke } from '../fx/smoke';
import { Warhead } from '../fx/warhead';
import type { Assets } from '../render/assets';
import { G } from '../render/globals';
import { Pipeline } from '../render/pipeline';
import { Field } from '../world/field';
import { GroundMap } from '../world/groundmap';
import { Terrain } from '../world/terrain';

/** Everything that exists on the battlefield, independent of mission logic. */
export class World {
  readonly scene = new THREE.Scene();
  readonly cam: THREE.PerspectiveCamera;
  readonly pipe: Pipeline;
  readonly terrain: Terrain;
  readonly field: Field;
  readonly ground: GroundMap;
  readonly soldiers: Soldiers;
  readonly weapon: Weapon;
  readonly ships: Ships;
  readonly breaker: ShieldBreaker;
  readonly sled: Sled;
  readonly bolts: Bolts;
  readonly lights = new Lights();
  readonly particles: Particles;
  readonly smoke: Smoke;
  readonly portSmoke: PortSmoke;
  readonly rain: Rain;
  readonly shield: Shield;
  readonly shake = new Shaker();
  readonly blasts: Blasts;
  readonly warhead: Warhead;
  readonly focus = new THREE.Vector3();
  constructor(canvas: HTMLCanvasElement, assets: Assets, sfx: Sfx) {
    this.pipe = new Pipeline(canvas);
    bindFx(this.pipe);
    this.cam = new THREE.PerspectiveCamera(56, 16 / 9, 0.15, 6000);
    this.cam.rotation.order = 'YXZ';
    const fx = this.pipe.fxScene,
      far = this.pipe.farScene;
    this.terrain = new Terrain();
    this.scene.add(this.terrain.group);
    this.field = new Field(assets, this.terrain);
    this.scene.add(this.field.group);
    this.ground = new GroundMap();
    this.soldiers = new Soldiers(assets, this.terrain, this.field);
    this.scene.add(this.soldiers.group);
    this.weapon = new Weapon(assets, this.scene, far);
    this.ships = new Ships(assets, this.scene, fx, (x, z) => this.terrain.at(x, z));
    this.soldiers.hulls = (q) => this.ships.collide(q, 0.36);
    this.breaker = new ShieldBreaker(assets, this.scene, this.terrain);
    this.sled = new Sled(assets, this.scene, this.terrain);
    this.bolts = new Bolts(fx, this.scene);
    this.particles = new Particles(fx);
    this.warhead = new Warhead(this.scene, fx, this.particles);
    this.smoke = new Smoke(far);
    this.portSmoke = new PortSmoke(this.weapon.ports, this.particles, this.smoke);
    this.rain = new Rain(fx);
    this.shield = new Shield(fx, far);
    this.blasts = new Blasts(this.particles, this.lights, this.ground, this.terrain, this.shake, sfx, () => this.cam.position);
    this.pipe.attachSky(this.scene);
  }
  resize(w: number, h: number, dpr: number) {
    this.pipe.resize(w, h, dpr);
    this.cam.aspect = w / h;
    this.cam.updateProjectionMatrix();
  }
  /** Per-frame visual upkeep after gameplay has moved things. */
  sync(dt: number) {
    const c = this.cam.position;
    G.uTime.value += dt;
    this.weapon.update(dt, c);
    if (this.weapon.alive) this.portSmoke.update(dt);
    this.smoke.update(this.pipe.renderer, dt);
    this.ships.update(dt, c);
    this.breaker.update(dt);
    this.bolts.update(dt);
    this.blasts.update(dt);
    this.lights.update(dt, c, (p) => this.ships.sheltered(p));
    const hatch = this.ships.sheltered(c) ? G.uRoof.value.z : 1;
    const lit = this.bolts.flux(c) * hatch + this.lights.flux(c) * 0.5 + G.uFlash.value.x * 5 * hatch,
      want = 1 / (1 + 0.05 * Math.max(0, lit - 1.5)),
      A = this.pipe.post.uAdapt;
    A.value += (want - A.value) * Math.min(1, dt * (want < A.value ? 16 : 3.2));
    this.shield.update(c);
    this.rain.update(c, dt);
    this.field.update(c);
    this.terrain.update(c);
    this.particles.flush();
    this.cam.updateMatrixWorld();
    this.soldiers.render(this.cam, this.pipe.reflections);
    this.ground.update(this.pipe.renderer, dt);
  }
  render() {
    this.pipe.render(this.scene, this.cam, this.focus);
  }
}
