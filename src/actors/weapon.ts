import * as THREE from 'three';
import { PortGlow, type Port } from '../fx/ports';
import type { Assets } from '../render/assets';
import { WEAPON } from '../render/materials';
import { surface } from '../render/surface';
import { EYE_Y, STONE_OFFSET, STONE_SCALE, WEAPON_Z } from '../world/layout';

interface Shard {
  mesh: THREE.Mesh;
  /** Resting centre inside the intact body, and rough radius. */
  home: THREE.Vector3;
  r: number;
  p: THREE.Vector3;
  v: THREE.Vector3;
  w: THREE.Vector3;
  fall: number;
  landed: boolean;
}

/** Okimora: one colossal upright stone, long and olive-shaped, afloat on its lower point. It fires from a few small ports set one above another in the side that faces the landing. */
export class Weapon {
  readonly eye = new THREE.Vector3(0, EYE_Y, WEAPON_Z);
  readonly group = new THREE.Group();
  charge = 0;
  alive = true;
  collapse = -1;
  sag = 0;
  private body = new THREE.Group();
  private near: THREE.Mesh;
  private far: THREE.Mesh;
  private shards: Shard[];
  /** Lowest first; the lowest is the main gun. */
  readonly ports: Port[];
  private bores: { mesh: THREE.Mesh; home: THREE.Vector3; out: THREE.Vector3; heat: THREE.IUniform }[];
  private glow: PortGlow;
  private mat: THREE.ShaderMaterial;
  private lite: THREE.ShaderMaterial;
  private t = 0;
  onImpact: (p: THREE.Vector3, r: number) => void = () => {};
  constructor(assets: Assets, scene: THREE.Scene, fx: THREE.Scene) {
    const { geo: g, extras: x } = assets.weapon;
    this.mat = surface(WEAPON, { big: true });
    this.lite = surface(WEAPON, { lite: true });
    const mk = (geo: THREE.BufferGeometry, m: THREE.Material, layer = 0) => {
      const o = new THREE.Mesh(geo, m);
      o.frustumCulled = false;
      o.layers.set(layer);
      return o;
    };
    this.body.scale.setScalar(STONE_SCALE);
    this.near = mk(g.stone0, this.mat);
    this.far = mk(g.stone1, this.mat);
    this.body.add(this.near, this.far, mk(g.stone2, this.lite, 1));
    this.bores = (x.ports as number[][]).map(([a, b, c, u, v, w]) => {
      const m = surface(WEAPON),
        mesh = mk(g.port, m),
        home = new THREE.Vector3(a, b, c),
        out = new THREE.Vector3(u, v, w);
      mesh.position.copy(home);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), out);
      this.body.add(mesh);
      return { mesh, home, out, heat: m.uniforms.uHeat };
    });
    this.ports = this.bores.map((b) => ({
      at: b.home.clone(),
      out: b.out.clone(),
      heat: 0,
      aim: b.out.clone(),
      flash: 0,
      seed: 0,
      age: 0,
      ember: 0,
      spent: 0,
    }));
    this.glow = new PortGlow(fx, scene, this.ports);
    this.shards = (x.shards as [number, number, number, number][]).map(([a, b, c, r], i) => {
      const mesh = mk(g[`shard${i}`], this.mat);
      mesh.scale.setScalar(STONE_SCALE);
      this.group.add(mesh);
      return {
        mesh,
        home: new THREE.Vector3(a, b, c),
        r: r * STONE_SCALE,
        p: new THREE.Vector3(),
        v: new THREE.Vector3(),
        w: new THREE.Vector3(),
        fall: 0,
        landed: false,
      };
    });
    this.group.add(this.body);
    scene.add(this.group);
    this.reset();
    this.update(0, this.eye);
  }
  reset() {
    this.charge = 0;
    for (const p of this.ports) p.heat = p.flash = p.ember = p.spent = 0;
    this.collapse = -1;
    this.sag = 0;
    this.alive = true;
    this.group.visible = this.body.visible = true;
    for (const s of this.shards) s.mesh.visible = false;
  }

  /** A bolt has left port i along unit vector d: the port flares, and its flare leans the way the stream goes. power is 1 for a full-size bolt. */
  fired(i: number, d: THREE.Vector3, power = 1) {
    const p = this.ports[i];
    const cold = p.ember < 0.3;
    p.heat = 1;
    p.aim.lerp(d, 0.35).normalize();
    p.spent += power;
    if (p.age < 0.035 && p.flash > 0.01) return; // bolts leave faster than the eye can follow, so a few share each flash
    p.flash = power * (cold ? 1.4 : 0.7 + Math.random() * 0.3); // the bolt that clears a cold bore makes the biggest one
    p.seed = Math.random();
    p.age = 0;
  }

  /** Split along the fracture; the lower pieces are blown out, the upper ones follow them down. All of it lands inside the shield. */
  breakUp() {
    this.alive = false;
    this.collapse = 0;
    this.body.visible = false;
    this.body.updateMatrix();
    for (const s of this.shards) {
      s.mesh.visible = true;
      s.landed = false;
      s.mesh.quaternion.copy(this.body.quaternion);
      s.p.copy(s.home).applyMatrix4(this.body.matrix);
      const x = s.p.x,
        z = s.p.z - WEAPON_Z,
        l = Math.hypot(x, z) || 1,
        low = Math.max(0, 1 - s.home.y / 120);
      s.fall = 0.35 + (s.home.y / 180) * 1.5 + Math.random() * 0.25;
      s.v.set((x / l) * (2 + low * 6), low * 7, (z / l) * (2 + low * 6));
      s.w.set((z / l) * (0.12 + low * 0.3), (Math.random() - 0.5) * 0.12, (-x / l) * (0.12 + low * 0.3));
    }
  }

  update(dt: number, cam: THREE.Vector3) {
    this.t += dt;
    this.mat.uniforms.uHeat.value = this.lite.uniforms.uHeat.value = this.alive ? 0 : Math.max(-0.97, 7 - this.collapse * 1.5);
    if (this.alive) {
      this.sag = Math.sin(this.t * 0.33) * 0.6;
      this.body.position.set(0, STONE_OFFSET + this.sag, WEAPON_Z);
      this.body.rotation.set(Math.sin(this.t * 0.21) * 0.006, Math.sin(this.t * 0.06) * 0.07, Math.sin(this.t * 0.17 + 1) * 0.006); // sways, but keeps its ports towards the landing
      this.body.updateMatrix();
      const near = Math.hypot(cam.x, cam.z - WEAPON_Z) < 200 * STONE_SCALE;
      this.near.visible = near;
      this.far.visible = !near;
    } else {
      this.collapse += dt;
      const q = new THREE.Quaternion();
      for (const s of this.shards) {
        if (!s.landed && this.collapse > s.fall) {
          s.v.y -= 9.8 * dt;
          s.p.addScaledVector(s.v, dt);
          const w = s.w.length();
          if (w > 0) s.mesh.quaternion.premultiply(q.setFromAxisAngle(s.w.clone().divideScalar(w), w * dt));
          if (s.p.y < s.r * 0.62) {
            s.p.y = s.r * 0.62;
            s.landed = true;
            this.onImpact(s.p, s.r);
          }
        }
        s.mesh.position.copy(s.p);
      }
    }
    this.ports.forEach((p, i) => {
      const b = this.bores[i];
      p.at.copy(b.home).applyMatrix4(this.body.matrix);
      p.out.copy(b.out).applyQuaternion(this.body.quaternion);
      // the main gun gathers light before it fires; every port cools within a few tenths of a second
      p.heat = Math.max(i ? 0 : this.charge ** 2 * 0.8, p.heat - dt * 5);
      p.ember = Math.max(p.heat, p.ember - dt * 0.45);
      b.heat.value = Math.max(p.heat, p.ember ** 2 * 0.6) * 14 - 0.6;
      p.flash *= Math.exp(-dt * 15);
      p.age += dt;
    });
    this.glow.update(this.alive && this.group.visible, this.t);
    // Cover uses the centreline at the main port's height. Projectiles use the moving bore itself.
    this.eye.set(0, this.ports[0].at.y, WEAPON_Z);
  }
}
