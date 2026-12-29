/** Keyboard and mouse state with edge detection. Falls back to unlocked mouse look when pointer lock is refused. */
export class Input {
  private down = new Set<string>();
  private hit = new Set<string>();
  dx = 0;
  dy = 0;
  fire = false;
  private fired = false;
  private released = false;
  locked = false;
  soft = false;
  enabled = false;
  sensitivity = 1;
  private lx = -1;
  private ly = -1;
  private at = 0;
  onUnlock: () => void = () => {};
  onKey: (code: string) => void = () => {};
  constructor(private el: HTMLElement) {
    addEventListener('keydown', (e) => {
      this.onKey(e.code);
      if (!this.enabled) return;
      if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (!e.repeat) this.hit.add(e.code);
      this.down.add(e.code);
    });
    addEventListener('keyup', (e) => this.down.delete(e.code));
    addEventListener('blur', () => {
      this.down.clear();
      this.fire = false;
    });
    addEventListener('mousemove', (e) => {
      if (!this.enabled) return;
      let x = 0,
        y = 0;
      if (this.locked) {
        x = e.movementX;
        y = e.movementY;
      } else if (this.soft) {
        if (this.lx >= 0) {
          x = e.clientX - this.lx;
          y = e.clientY - this.ly;
        }
        this.lx = e.clientX;
        this.ly = e.clientY;
      }
      if (Math.abs(x) < 500 && Math.abs(y) < 500) {
        this.dx += x;
        this.dy += y;
      }
    });
    addEventListener('mousedown', (e) => {
      if (!this.enabled || e.button !== 0) return;
      if (!this.locked) this.capture();
      this.fire = true;
      this.fired = true;
    });
    addEventListener('mouseup', (e) => {
      if (e.button === 0) {
        if (this.fire) this.released = true;
        this.fire = false;
      }
    });
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === this.el;
      if (this.locked) this.soft = false;
      if (was && !this.locked && this.enabled) this.onUnlock();
    });
    addEventListener('contextmenu', (e) => {
      if (this.enabled) e.preventDefault();
    });
  }
  capture() {
    this.lx = this.ly = -1;
    try {
      const p = this.el.requestPointerLock() as unknown as Promise<void> | undefined;
      p?.catch(() => {
        this.soft = true;
      });
    } catch {
      this.soft = true;
    }
  }
  release() {
    if (document.pointerLockElement) document.exitPointerLock();
  }
  held(...c: string[]) {
    return c.some((k) => this.down.has(k));
  }
  pressed(...c: string[]) {
    return c.some((k) => this.hit.has(k));
  }
  get clicked() {
    return this.fired;
  }
  get let() {
    return this.released;
  }
  /** Read and clear mouse motion. Without pointer lock, resting the cursor on a screen edge keeps turning. */
  look() {
    const now = performance.now(),
      k = Math.min(3, (now - this.at) / 16.7); // the edge turns at one speed whatever the refresh rate
    this.at = now;
    if (this.soft && this.enabled && !this.locked && this.lx >= 0) {
      const m = 28,
        e = (v: number, n: number) => (v < m ? (v - m) / m : v > n - m ? (v - n + m) / m : 0);
      this.dx += e(this.lx, innerWidth) * 12 * k;
      this.dy += e(this.ly, innerHeight) * 7 * k;
    }
    const r = { x: this.dx * this.sensitivity, y: this.dy * this.sensitivity };
    this.dx = this.dy = 0;
    return r;
  }
  endFrame() {
    this.hit.clear();
    this.fired = this.released = false;
  }
  clear() {
    this.down.clear();
    this.hit.clear();
    this.fire = this.fired = this.released = false;
    this.dx = this.dy = 0;
  }
}
