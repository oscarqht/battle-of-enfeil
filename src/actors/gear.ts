import * as THREE from 'three';
import type { Assets } from '../render/assets';
import { G } from '../render/globals';
import { PROPS } from '../render/materials';
import { drawable, surface } from '../render/surface';
import { CANNON } from '../world/layout';
import type { Terrain } from '../world/terrain';
import type { Grip } from './rig';

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

/** Crew-served shield breaker. Yaw and pitch are relative to the mount. */
export class Cannon {
  readonly group = new THREE.Group();
  readonly pivot = new THREE.Group();
  yaw = 0;
  pitch = 0.1;
  charge = 0;
  heat = 0;
  recoil = 0;
  wrecked = false;
  private gun: THREE.Mesh;
  private base: THREE.Mesh;
  private mat: THREE.ShaderMaterial;
  private burnt: THREE.ShaderMaterial;
  constructor(assets: Assets, scene: THREE.Scene, terrain: Terrain) {
    this.mat = surface(PROPS);
    this.burnt = surface(PROPS);
    this.burnt.uniforms.uBurn.value = 0.95;
    const g = assets.props.geo;
    this.base = drawable(new THREE.Mesh(g.cannonBase0, this.mat));
    this.gun = drawable(new THREE.Mesh(g.cannonGun0, this.mat));
    this.pivot.position.y = 1.45;
    this.pivot.add(this.gun);
    this.group.add(this.base, this.pivot);
    this.group.position.set(CANNON.x, terrain.at(CANNON.x, CANNON.z), CANNON.z);
    this.group.rotation.y = CANNON.yaw;
    scene.add(this.group);
    const lite = surface(PROPS, { lite: true });
    for (const [n, par] of [
      ['cannonBase1', this.group],
      ['cannonGun1', this.pivot],
    ] as const) {
      const m = new THREE.Mesh(g[n], lite);
      m.layers.set(1);
      par.add(m);
    }
  }
  reset() {
    this.yaw = 0;
    this.pitch = 0.1;
    this.charge = this.heat = this.recoil = 0;
    this.wreck(false);
  }
  wreck(on: boolean) {
    this.wrecked = on;
    this.gun.material = this.base.material = on ? this.burnt : this.mat;
    if (on) {
      this.pitch = -0.28;
      this.yaw = 0.35;
    }
  }
  aim(dy: number, dp: number) {
    this.yaw = clamp(this.yaw + dy, -0.55, 0.55);
    this.pitch = clamp(this.pitch + dp, -0.08, 0.62);
  }
  update(dt: number) {
    this.recoil = Math.max(0, this.recoil - dt * 1.9);
    this.heat = Math.max(0, this.heat - dt * 0.12);
    this.pivot.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    this.gun.position.z = this.recoil * this.recoil * 0.55 + this.charge * Math.sin(G.uTime.value * 70) * 0.004;
    this.mat.uniforms.uHeat.value = this.charge * 9 + this.heat * 4;
    this.group.updateMatrixWorld();
  }
  muzzle(out: THREE.Vector3) {
    return out.set(0, 0, -4.0).applyMatrix4(this.pivot.matrixWorld);
  }
  dir(out: THREE.Vector3) {
    return out.set(0, 0, -1).transformDirection(this.pivot.matrixWorld);
  }
  /** Operator stance and hand grips. */
  seat(out: THREE.Vector3) {
    return out.set(0, 0, 1.52).applyMatrix4(this.group.matrixWorld);
  }
  grips(): [Grip, Grip] {
    const f = (x: number): Grip => {
      const p = new THREE.Vector3(x, -0.075, 1.025).applyMatrix4(this.pivot.matrixWorld),
        h = new THREE.Vector3(-Math.sign(x) * 0.18, -0.12, -1).transformDirection(this.pivot.matrixWorld),
        b = new THREE.Vector3(0, 1, -0.25).transformDirection(this.pivot.matrixWorld);
      return { p: [p.x, p.y, p.z], hand: [h.x, h.y, h.z], bar: [b.x, b.y, b.z] };
    };
    return [f(0.27), f(-0.27)];
  }
}

/** The Stone Burner on its haul sled, dragged behind the player by two straps. */
export class Sled {
  readonly group = new THREE.Group();
  readonly p = new THREE.Vector3();
  yaw = 0;
  readonly v = new THREE.Vector3();
  armed = 0;
  attached = false;
  private mat: THREE.ShaderMaterial;
  private straps: THREE.Mesh;
  private sp: THREE.BufferAttribute;
  private n = new THREE.Vector3(0, 1, 0);
  speed = 0;
  constructor(
    assets: Assets,
    scene: THREE.Scene,
    private terrain: Terrain,
  ) {
    this.mat = surface(PROPS);
    this.group.add(drawable(new THREE.Mesh(assets.props.geo.sled0, this.mat)));
    const r = new THREE.Mesh(assets.props.geo.sled1, surface(PROPS, { lite: true }));
    r.layers.set(1);
    this.group.add(r);
    scene.add(this.group);
    const g = new THREE.BufferGeometry();
    const N = 2 * 9 * 6;
    this.sp = new THREE.BufferAttribute(new Float32Array(N * 3), 3);
    g.setAttribute('position', this.sp);
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(N * 3).fill(0.577), 3));
    const d = new THREE.BufferAttribute(new Uint8Array(N * 4), 4, true);
    for (let i = 0; i < N; i++) d.setXYZW(i, 0.9, 0.1, 0.1, 48 / 255);
    g.setAttribute('aData', d);
    const ix: number[] = [];
    for (let s = 0; s < 2; s++)
      for (let i = 0; i < 8; i++)
        for (let k = 0; k < 6; k++) {
          const a = (s * 9 + i) * 6,
            b = a + 6,
            c = (k + 1) % 6;
          ix.push(a + k, b + k, a + c, a + c, b + k, b + c);
        }
    g.setIndex(ix);
    this.straps = drawable(new THREE.Mesh(g, surface(PROPS, { side: THREE.DoubleSide })));
    this.straps.frustumCulled = false;
    scene.add(this.straps);
  }
  place(x: number, z: number, yaw = 0) {
    this.p.set(x, this.terrain.at(x, z), z);
    this.yaw = yaw;
    this.v.set(0, 0, 0);
    this.attached = false;
    this.armed = 0;
    this.n.set(0, 1, 0);
    this.sync(1);
  }
  hitch(out: THREE.Vector3) {
    return out.set(0, 0.36, -1.32).applyMatrix4(this.group.matrixWorld);
  }
  /** Follow the hauler at rope length; ground friction keeps it heavy. */
  haul(px: number, pz: number, dt: number) {
    const L = 2.45;
    const dx = px - this.p.x,
      dz = pz - this.p.z,
      d = Math.hypot(dx, dz) || 1;
    const ox = this.p.x,
      oz = this.p.z;
    if (d > L) {
      const k = (d - L) / d;
      this.p.x += dx * k;
      this.p.z += dz * k;
    }
    const want = Math.atan2(-dx, -dz);
    let t = (want - this.yaw) % (Math.PI * 2);
    if (t > Math.PI) t -= Math.PI * 2;
    if (t < -Math.PI) t += Math.PI * 2;
    this.speed = Math.hypot(this.p.x - ox, this.p.z - oz) / Math.max(dt, 1e-3);
    this.yaw += t * Math.min(1, this.speed * dt * 1.1);
  }
  private sync(k: number) {
    const y = Math.max(this.terrain.at(this.p.x, this.p.z), -0.16);
    this.p.y += (y - this.p.y) * k;
    const n = this.terrain.normal(this.p.x, this.p.z, new THREE.Vector3(), 1.1);
    this.n.lerp(n, k).normalize();
    const q = new THREE.Quaternion()
      .setFromUnitVectors(new THREE.Vector3(0, 1, 0), this.n)
      .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw));
    this.group.position.copy(this.p);
    this.group.quaternion.copy(q);
    this.group.updateMatrixWorld();
  }
  update(dt: number, hands: [THREE.Vector3, THREE.Vector3] | null) {
    this.sync(Math.min(1, dt * 14));
    const t = G.uTime.value;
    this.mat.uniforms.uHeat.value = this.armed > 0 ? this.armed * (4 + 3 * Math.sin(t * (6 + this.armed * 20))) : Math.sin(t * 1.6) * 0.25;
    this.straps.visible = !!hands;
    if (!hands) return;
    const a = new THREE.Vector3(),
      q = new THREE.Vector3();
    for (let s = 0; s < 2; s++) {
      a.set(s ? -0.3 : 0.3, 0.36, -1.4).applyMatrix4(this.group.matrixWorld);
      const h = hands[s];
      for (let i = 0; i < 9; i++) {
        const u = i / 8;
        q.lerpVectors(a, h, u);
        q.y -= Math.sin(u * Math.PI) * 0.05;
        const w = 0.021,
          side = { x: Math.cos(this.yaw), z: -Math.sin(this.yaw) };
        for (let k = 0; k < 6; k++) {
          const an = (k / 6) * 6.283,
            c = Math.cos(an) * w,
            e = Math.sin(an) * w * 0.45;
          this.sp.setXYZ((s * 9 + i) * 6 + k, q.x + side.x * c, q.y + e, q.z + side.z * c);
        }
      }
    }
    this.sp.needsUpdate = true;
  }
}
