import * as THREE from 'three';
import { SHELL } from '../world/layout';
import { FXLIB, fxMaterial } from './common';
import type { Particles } from './particles';
import { Shield } from './shield';

/** A single re-entry body and its continuous, wind-sheared plasma wake. Local +Y points upstream. */
export class Warhead {
  readonly target = Shield.at(0.09, SHELL.y * 0.78);
  private readonly path = new THREE.Vector3(-288, 316, 68);
  readonly body: THREE.Mesh;
  private readonly wake: THREE.Mesh;
  private smoke = 0;

  constructor(scene: THREE.Scene, fx: THREE.Scene, private particles: Particles) {
    const profile = [[0, 0], [0.8, 1], [2.2, 5.5], [2.2, 12], [2.55, 13], [2.55, 15], [1.7, 15.6], [0, 15.6]];
    const geo = new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), 16);
    const colors: number[] = [];
    for (let i = 0; i < geo.attributes.position.count; i++) {
      const y = geo.attributes.position.getY(i);
      colors.push(...(y < 3 || y > 15 ? [24, 7, 0.6] : y === 12 ? [1.8, 0.45, 0.05] : [0.11, 0.09, 0.08]));
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    this.body = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true }));
    this.body.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), this.path.clone().normalize());
    scene.add(this.body);
    const plume = fxMaterial({}, `${FXLIB}
      varying vec2 q; varying vec3 w; varying float z;
      void main() {
        q = vec2(position.x, .5 + position.y * .5);
        vec3 axis = modelMatrix[1].xyz, base = modelMatrix[3].xyz;
        vec3 side = normalize(cross(axis, uCam - base));
        w = base + axis * (14. + 148. * q.y) + side * q.x * (13. + q.y * 12.);
        vec4 v = viewMatrix * vec4(w, 1.); z = -v.z; gl_Position = projectionMatrix * v;
      }`, `${FXLIB}
      varying vec2 q; varying vec3 w; varying float z;
      void main() {
        if (sceneDist(gl_FragCoord.xy) < z) discard;
        float n = texture(uNoise, vec3(q.x * .18, q.y * 1.8 - uTime * 1.2, uTime * .43)).r;
        float r = abs(q.x + (n - .5) * (.08 + .45 * q.y));
        float f = 1. - q.y;
        vec3 c = vec3(1., .72, .32) * 45. * exp(-r * 21.) * f * f + vec3(1., .24, .022) * 6. * exp(-r * 5.) * n;
        gl_FragColor = vec4(c * f * smoothstep(1., .55, r) * fogT(w), 0.);
      }`, true);
    this.wake = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), plume);
    this.wake.quaternion.copy(this.body.quaternion);
    this.wake.frustumCulled = false;
    this.wake.renderOrder = 25;
    fx.add(this.wake);
    this.hide();
  }

  hide() {
    this.body.visible = this.wake.visible = false;
    this.smoke = 0;
  }
  approach(remaining: number, dt: number) {
    this.body.visible = this.wake.visible = true;
    const p = this.body.position.copy(this.target).addScaledVector(this.path, remaining);
    this.wake.position.copy(p);
    this.smoke -= dt;
    if (this.smoke <= 0) {
      this.smoke += 0.035;
      this.particles.puff('smoke', p.clone().addScaledVector(this.path, 0.07), new THREE.Vector3(2, 4, 0), 3.1, 3, 13, { alpha: 0.54 });
      this.particles.puff('glow', p, new THREE.Vector3(), 0.12, 7, 11, { heat: 6 });
    }
  }
}
