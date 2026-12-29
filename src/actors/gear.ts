import * as THREE from 'three';
import type { Assets } from '../render/assets';
import { G } from '../render/globals';
import { BREAKER_METAL, PROPS } from '../render/materials';
import { drawable, surface } from '../render/surface';
import { BREAKER } from '../world/layout';
import type { Terrain } from '../world/terrain';
import type { Grip, Pose } from './rig';

/** The same mesh lies across the supply crate, comes up into both hands and falls when spent. */
export class ShieldBreaker {
  readonly group = new THREE.Group();
  readonly pickup = new THREE.Vector3();
  cells = 3;
  charge = 0;
  recoil = 0;
  private draw = 0;
  private heat = 0;
  private readonly mat = surface(BREAKER_METAL, { handheld: true, uniforms: { uCells: { value: 3 } } });
  private readonly offset = new THREE.Vector3();
  private readonly right: Grip = { p: [0, 0, 0], hand: [0, 0, 0], bar: [0, 0, 0] };
  private readonly left: Grip = { p: [0, 0, 0], hand: [0, 0, 0], bar: [0, 0, 0] };
  private dropTime = 0;
  private readonly dropStart = new THREE.Vector3();
  private readonly dropEnd = new THREE.Vector3();
  private readonly dropRotation = new THREE.Quaternion();
  private readonly resting = new THREE.Quaternion();

  constructor(assets: Assets, scene: THREE.Scene, private terrain: Terrain) {
    const g = assets.props.geo;
    this.group.add(drawable(new THREE.Mesh(g.breaker0, this.mat)));
    const lite = surface(BREAKER_METAL, { lite: true, uniforms: { uHeat: this.mat.uniforms.uHeat } });
    const mirror = new THREE.Mesh(g.breaker1, lite);
    mirror.layers.set(1);
    this.group.add(mirror);
    scene.add(this.group);
    const { x, z, scale } = BREAKER;
    this.pickup.set(x, terrain.at(x, z) + 1.22 * scale - 0.05 + 0.086, z);
    this.reset();
  }

  reset() {
    this.cells = 3;
    this.charge = this.heat = this.recoil = this.draw = this.dropTime = 0;
    this.group.visible = false;
    this.group.rotation.set(0, BREAKER.yaw - Math.PI / 2, 0);
    this.group.position.copy(this.pickup).add(this.offset.set(0, 0, 0.32).applyQuaternion(this.group.quaternion));
  }

  /** Pivot at the butt, then place both IK targets in the moving gun's frame. */
  shoulder(p: Pose, pitch: number, dt: number) {
    this.draw = Math.min(1, this.draw + dt * 2.25);
    const lower = (1 - this.draw) ** 2, kick = this.recoil ** 2;
    const step = Math.min(1, p.speed / 1.6) * Math.sin(p.phase * Math.PI * 2);
    const buzz = this.charge ** 2 * Math.sin(G.uTime.value * 86);
    const yaw = p.yaw + p.lookYaw;
    const g = this.group;
    g.rotation.set(pitch - lower * 0.52 + kick * 0.26 + buzz * 0.003, yaw + lower * 0.42, -0.055 + kick * 0.12 + step * 0.021, 'YXZ');
    const x = 0.195 + step * 0.014, z = -0.04 - lower * 0.09;
    g.position.set(
      p.x + Math.cos(yaw) * x + Math.sin(yaw) * z,
      p.y + 1.426 - p.crouch * 0.405 - lower * 0.255 - step * step * 0.019 + Math.sin(p.breath) * 0.006,
      p.z - Math.sin(yaw) * x + Math.cos(yaw) * z,
    );
    g.position.add(this.offset.set(0, -0.125, -0.251 + 0.104 * kick + buzz * 0.003).applyQuaternion(g.quaternion));
    const grip = (target: Grip, front: boolean) => {
      const v = this.offset;
      v.set(0, front ? -0.019 : 0, front ? -0.207 : 0).applyQuaternion(g.quaternion).add(g.position).toArray(target.p);
      v.set(front ? 0.66 : -0.18, front ? 0.42 : -0.2, -1).applyQuaternion(g.quaternion).toArray(target.hand);
      v.set(0, 1, front ? -0.23 : -0.26).applyQuaternion(g.quaternion).toArray(target.bar);
    };
    grip(this.right, false);
    grip(this.left, true);
    p.gripR = this.right;
    p.gripL = this.left;
    p.grip = 1;
  }

  discard() {
    const g = this.group;
    this.dropStart.copy(g.position);
    this.dropRotation.copy(g.quaternion);
    this.dropEnd.copy(g.position).add(this.offset.set(0.45, 0, -0.36).applyQuaternion(g.quaternion));
    this.dropEnd.y = this.terrain.at(this.dropEnd.x, this.dropEnd.z) + 0.085;
    this.resting.setFromEuler(new THREE.Euler(0, g.rotation.y + 0.55, -Math.PI / 2, 'YXZ'));
    this.dropTime = 0.56;
  }
  update(dt: number) {
    this.recoil = Math.max(0, this.recoil - dt * 2.15);
    this.heat = Math.max(this.recoil, this.heat - dt * 0.59);
    const pulse = 1 + 0.16 * Math.sin(G.uTime.value * (12 + this.charge * 14));
    this.mat.uniforms.uCells.value = this.cells;
    this.mat.uniforms.uHeat.value = pulse * this.charge ** 2 * 24 + this.heat * 6;
    if (this.dropTime <= 0) return;
    this.dropTime = Math.max(0, this.dropTime - dt);
    const t = 1 - this.dropTime / 0.56;
    this.group.position.lerpVectors(this.dropStart, this.dropEnd, t);
    this.group.position.y += 1.52 * t * (1 - t);
    this.group.quaternion.slerpQuaternions(this.dropRotation, this.resting, t);
  }
  muzzle(out: THREE.Vector3) {
    return out.set(0, 0.125, -0.91).applyQuaternion(this.group.quaternion).add(this.group.position);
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
