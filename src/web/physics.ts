/**
 * Small rigid-ish body simulation for the interface: damped springs, pendulums,
 * and one shared animation loop. Everything is integrated with a fixed-step
 * semi-implicit Euler, which is stable for the stiffnesses used here.
 * Presentation only; nothing here knows about game rules.
 */

export interface Body {
  /** Advance by dt seconds. */
  step(dt: number): void;
  /** Push the current values into the DOM. */
  apply(): void;
  /** True when nothing would change if stepped again. */
  settled(): boolean;
}

/** A damped harmonic oscillator pulled toward `target`. */
export class Spring {
  x: number;
  v = 0;
  target: number;
  /** Stiffness (1/s²) and damping (1/s). c = 2·√k is critical; less overshoots. */
  constructor(x = 0, public k = 160, public c = 16) {
    this.x = x;
    this.target = x;
  }
  step(dt: number): void {
    const a = -this.k * (this.x - this.target) - this.c * this.v;
    this.v += a * dt;
    this.x += this.v * dt;
  }
  settled(): boolean {
    return Math.abs(this.x - this.target) < 0.0008 && Math.abs(this.v) < 0.002;
  }
  snap(value: number): void {
    this.x = value;
    this.target = value;
    this.v = 0;
  }
}

/** A pendulum or a frame hanging on a nail: angle in radians from rest. */
export class Pendulum {
  theta = 0;
  omega = 0;
  /** gravity/length sets the period; damping is per second. */
  constructor(public gOverL = 24, public damping = 0.9) {}
  step(dt: number): void {
    const alpha = -this.gOverL * Math.sin(this.theta) - this.damping * this.omega;
    this.omega += alpha * dt;
    this.theta += this.omega * dt;
  }
  kick(impulse: number): void {
    this.omega += impulse;
  }
  settled(): boolean {
    return Math.abs(this.theta) < 0.0015 && Math.abs(this.omega) < 0.004;
  }
}

/** One requestAnimationFrame loop for every moving thing; sleeps when all are settled. */
export class Ticker {
  private bodies = new Set<Body>();
  private raf = 0;
  private last = 0;
  private acc = 0;
  private readonly fixed = 1 / 120;

  add(body: Body): void {
    this.bodies.add(body);
    this.wake();
  }
  remove(body: Body): void {
    this.bodies.delete(body);
  }
  /** Something changed (a new target, an impulse): make sure the loop is running. */
  wake(): void {
    if (this.raf || typeof requestAnimationFrame !== 'function') return;
    this.last = 0;
    this.raf = requestAnimationFrame(this.tick);
  }
  stop(): void {
    if (this.raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(this.raf);
    this.raf = 0;
  }
  private tick = (t: number): void => {
    this.raf = 0;
    const dt = this.last ? Math.min(0.1, (t - this.last) / 1000) : this.fixed;
    this.last = t;
    this.acc += dt;
    let active = false;
    while (this.acc >= this.fixed) {
      for (const b of this.bodies) b.step(this.fixed);
      this.acc -= this.fixed;
    }
    for (const b of this.bodies) {
      b.apply();
      if (!b.settled()) active = true;
    }
    if (active) this.raf = requestAnimationFrame(this.tick);
  };
}

export const ticker = new Ticker();

export const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
