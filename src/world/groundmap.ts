import * as THREE from 'three';
import { G } from '../render/globals';

const W = 1024,
  H = 1408,
  CAP = 256;

/** World-space paint layer: R molten heat, G scorch, B churned track. */
export class GroundMap {
  private rt = new THREE.WebGLRenderTarget(W, H, {
    type: THREE.HalfFloatType,
    depthBuffer: false,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  });
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1);
  private stamps = new THREE.Scene();
  private fade = new THREE.Scene();
  private mesh: THREE.Mesh;
  private geo: THREE.InstancedBufferGeometry;
  private a = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4);
  private b = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4);
  private n = 0;
  private fadeU = { value: 1 };
  private acc = 0;
  private dirty = true;
  private heatUntil = 0;

  constructor() {
    G.uGround.value = this.rt.texture;
    const q = new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]);
    this.geo = new THREE.InstancedBufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(q, 3));
    this.geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.geo.setAttribute('aA', this.a);
    this.geo.setAttribute('aB', this.b);
    const m = new THREE.ShaderMaterial({
      uniforms: { uGroundRect: G.uGroundRect },
      depthTest: false,
      depthWrite: false,
      transparent: true,
      blending: THREE.CustomBlending,
      blendEquation: THREE.MaxEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      vertexShader: `attribute vec4 aA, aB; uniform vec4 uGroundRect; varying vec2 vQ; varying vec4 vB; varying float vS; void main() { vQ = position.xy; vB = aB; vS = aA.w; vec2 w = aA.xy + position.xy * aA.z * 1.25; gl_Position = vec4((w - uGroundRect.xy) / uGroundRect.zw * 2. - 1., 0., 1.); }`,
      fragmentShader: `varying vec2 vQ; varying vec4 vB; varying float vS; float h(vec2 p) { return fract(sin(dot(p, vec2(12.98, 78.2))) * 43758.5); }
        void main() { float a = atan(vQ.y, vQ.x); float r = length(vQ) * 1.25; float n = sin(a * 5. + vS) * .10 + sin(a * 11. + vS * 2.3) * .06; float f = 1. - smoothstep(.35, 1., r + n); float core = 1. - smoothstep(.0, .62, r + n * .6); gl_FragColor = vec4(vB.r * core, vB.g * f, vB.b * smoothstep(1., .5, r), 0.); }`,
    });
    this.mesh = new THREE.Mesh(this.geo, m);
    this.mesh.frustumCulled = false;
    this.stamps.add(this.mesh);
    const f = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        uniforms: { uK: this.fadeU },
        depthTest: false,
        depthWrite: false,
        transparent: true,
        blending: THREE.CustomBlending,
        blendSrc: THREE.ZeroFactor,
        blendDst: THREE.SrcColorFactor,
        vertexShader: `void main() { gl_Position = vec4(position.xy, 0., 1.); }`,
        fragmentShader: `uniform float uK; void main() { gl_FragColor = vec4(uK, 1., 1., 1.); }`,
      }),
    );
    f.frustumCulled = false;
    this.fade.add(f);
  }

  stamp(x: number, z: number, r: number, heat: number, scorch: number, track = 0) {
    if (this.n >= CAP) return;
    const i = this.n++ * 4;
    this.a.array.set([x, z, r, (x * 3.1 + z * 1.7) % 6.28], i);
    this.b.array.set([heat, scorch, track, 0], i);
    if (heat > 0) this.heatUntil = 26;
  }

  clear(r: THREE.WebGLRenderer) {
    const t = r.getRenderTarget();
    r.setRenderTarget(this.rt);
    r.setClearColor(0, 0);
    r.clear(true, false, false);
    r.setRenderTarget(t);
    this.n = 0;
    this.dirty = false;
  }

  update(r: THREE.WebGLRenderer, dt: number) {
    if (this.dirty) this.clear(r);
    const t = r.getRenderTarget();
    this.acc += dt;
    this.heatUntil -= dt;
    if (this.acc > 0.05 && this.heatUntil > 0) {
      this.fadeU.value = Math.exp(-this.acc / 5.2);
      this.acc = 0;
      r.setRenderTarget(this.rt);
      r.render(this.fade, this.cam);
    }
    if (this.n) {
      this.a.needsUpdate = this.b.needsUpdate = true;
      this.geo.instanceCount = this.n;
      r.setRenderTarget(this.rt);
      r.render(this.stamps, this.cam);
      this.n = 0;
    }
    r.setRenderTarget(t);
  }
}
