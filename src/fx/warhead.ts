import * as THREE from 'three';
import { SHELL, WEAPON_Z } from '../world/layout';
import { FXLIB, fxMaterial } from './common';
import type { Particles } from './particles';

const BODY_SCALE = 0.2;
const TAIL = 15.6;

/** The nose descends straight onto the crown of the shield. Local +Y points up the trail. */
export class Warhead {
  readonly target = new THREE.Vector3(0, SHELL.y + SHELL.c, WEAPON_Z);
  readonly body: THREE.Mesh;
  private readonly wake: THREE.Mesh;
  private smoke = 0;

  constructor(scene: THREE.Scene, fx: THREE.Scene, private particles: Particles) {
    const profile = [[0, 0], [0.8, 1], [2.2, 5.5], [2.2, 12], [2.55, 13], [2.55, 15], [1.7, TAIL], [0, TAIL]];
    const geo = new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), 16);
    const colors: number[] = [];
    for (let i = 0; i < geo.attributes.position.count; i++) {
      const y = geo.attributes.position.getY(i);
      colors.push(...(y < 3 || y > 15 ? [24, 7, 0.6] : y === 12 ? [1.8, 0.45, 0.05] : [0.11, 0.09, 0.08]));
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    this.body = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true }));
    this.body.scale.setScalar(BODY_SCALE);
    scene.add(this.body);
    const plume = fxMaterial({}, `${FXLIB}
      varying vec2 q; varying vec3 w; varying float z;
      void main() {
        q = vec2(position.x, .5 + position.y * .5);
        vec3 axis = modelMatrix[1].xyz, base = modelMatrix[3].xyz;
        vec3 side = normalize(cross(axis, uCam - base));
        w = base + axis * (148. * q.y);
        // Keep the soft trail visible between pixel centres at low render scales.
        float pixel = -2. * (viewMatrix * vec4(w, 1.)).z / (projectionMatrix[1][1] * uRes.y);
        w += side * q.x * max(1.1 + .8 * q.y, pixel);
        vec4 v = viewMatrix * vec4(w, 1.); z = -v.z; gl_Position = projectionMatrix * v;
      }`, `${FXLIB}
      varying vec2 q; varying vec3 w; varying float z;
      void main() {
        if (sceneDist(gl_FragCoord.xy) < z) discard;
        float n = texture(uNoise, vec3(q.x * .18, q.y * 1.8 - uTime * 1.2, uTime * .43)).r;
        float r = abs(q.x + (n - .5) * (.08 + .45 * q.y));
        float a = (1. - smoothstep(.08, .85, r)) * (.34 + .42 * n) * (1. - q.y);
        vec3 hot = vec3(1., .62, .23) * 7. * exp(-r * 4. - q.y * 21.);
        gl_FragColor = vec4(hot + vec3(.86, .82, .76) * a, a) * fogT(w);
      }`, false);
    this.wake = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), plume);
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
    const p = this.body.position.copy(this.target);
    p.y += 316 * remaining;
    this.wake.position.copy(p);
    this.wake.position.y += TAIL * BODY_SCALE;
    this.smoke -= dt;
    if (this.smoke <= 0) {
      this.smoke += 0.035;
      this.particles.puff('smoke', this.wake.position, new THREE.Vector3(0, 1, 0), 1.5, 0.45, 1.45, { alpha: 0.32 });
      this.particles.puff('glow', p, new THREE.Vector3(), 0.06, 1.45, 2, { heat: 3 });
    }
  }
}
