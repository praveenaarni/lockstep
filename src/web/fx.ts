/**
 * Presentation effects: motion, lighting, parallax, dust, sound, drag and drop.
 * Nothing here touches game state. Every effect degrades to a no-op where the
 * browser (or the test DOM) lacks the API.
 */
import type { KeyValueStore } from '../save';
import { Spring, clamp, ticker, type Body } from './physics';

const canAnimate = (el: Element): el is HTMLElement & { animate: Element['animate'] } => typeof (el as HTMLElement).animate === 'function';
const reduceMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export function shake(el: Element): void {
  if (!canAnimate(el) || reduceMotion()) return;
  el.animate(
    [{ transform: 'translateX(0)' }, { transform: 'translateX(-6px) rotate(-1deg)' }, { transform: 'translateX(6px) rotate(1deg)' }, { transform: 'translateX(-4px)' }, { transform: 'translateX(4px)' }, { transform: 'translateX(0)' }],
    { duration: 360, easing: 'ease-out' },
  );
}

export function pulse(el: Element): void {
  if (!canAnimate(el) || reduceMotion()) return;
  el.animate([{ transform: 'scale(1)', filter: 'brightness(1)' }, { transform: 'scale(1.06)', filter: 'brightness(1.35)' }, { transform: 'scale(1)', filter: 'brightness(1)' }], {
    duration: 420,
    easing: 'cubic-bezier(.2,.9,.3,1.2)',
  });
}

/** A door or shutter swinging open: perspective rotation around its hinge. */
export function swingOpen(el: Element): void {
  if (!canAnimate(el) || reduceMotion()) return;
  (el as HTMLElement).style.transformOrigin = 'left center';
  el.animate([{ transform: 'perspective(600px) rotateY(0deg)' }, { transform: 'perspective(600px) rotateY(-70deg)', filter: 'brightness(1.6)' }], {
    duration: 900,
    easing: 'cubic-bezier(.4,0,.2,1)',
    fill: 'forwards',
  });
}

/** Lights coming on: the dark overlay stutters, then fades. */
export function flickerOff(overlay: Element): void {
  if (!canAnimate(overlay) || reduceMotion()) return;
  overlay.animate([{ opacity: 1 }, { opacity: 0.2, offset: 0.15 }, { opacity: 0.9, offset: 0.25 }, { opacity: 0.1, offset: 0.4 }, { opacity: 0.7, offset: 0.5 }, { opacity: 0 }], {
    duration: 900,
    easing: 'steps(12)',
  });
}

/** An item arcing from where it was picked up into the inventory panel. */
export function flyTo(from: DOMRect, icon: string, target: Element): void {
  if (reduceMotion() || typeof document === 'undefined') return;
  const ghost = document.createElement('div');
  ghost.className = 'fly-ghost';
  ghost.textContent = icon;
  document.body.append(ghost);
  if (typeof ghost.animate !== 'function') {
    ghost.remove();
    return;
  }
  const to = target.getBoundingClientRect();
  const sx = from.left + from.width / 2 + window.scrollX;
  const sy = from.top + from.height / 2 + window.scrollY;
  const tx = to.left + Math.min(to.width / 2, 60) + window.scrollX;
  const ty = to.top + 30 + window.scrollY;
  ghost.style.left = `${sx}px`;
  ghost.style.top = `${sy}px`;
  const dx = tx - sx;
  const dy = ty - sy;
  // Lob: up first, then down into the panel.
  ghost
    .animate(
      [
        { transform: 'translate(-50%,-50%) scale(1.4)', opacity: 1 },
        { transform: `translate(calc(-50% + ${dx * 0.45}px), calc(-50% + ${dy * 0.45 - 90}px)) scale(1.1)`, opacity: 1, offset: 0.5 },
        { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0.6)`, opacity: 0.2 },
      ],
      { duration: 620, easing: 'cubic-bezier(.3,.7,.4,1)' },
    )
    .finished.then(() => ghost.remove(), () => ghost.remove());
}

/** The objects layer sliding in when the player turns to another wall. */
export function slideIn(layer: Element, direction: 1 | -1): void {
  if (!canAnimate(layer) || reduceMotion()) return;
  layer.animate([{ transform: `translateX(${direction * 48}px)`, opacity: 0.2 }, { transform: 'translateX(0)', opacity: 1 }], { duration: 320, easing: 'cubic-bezier(.2,.8,.2,1)' });
}

/** The camera: layers follow the pointer at different speeds, with inertia, which reads as depth. */
export class Camera implements Body {
  private sx = new Spring(0, 60, 11);
  private sy = new Spring(0, 60, 11);
  constructor(scene: HTMLElement, private layers: Array<{ el: HTMLElement; depth: number }>) {
    if (reduceMotion()) return;
    scene.addEventListener('pointermove', (ev) => {
      const r = scene.getBoundingClientRect();
      if (!r.width) return;
      this.sx.target = (ev.clientX - r.left) / r.width - 0.5;
      this.sy.target = (ev.clientY - r.top) / r.height - 0.5;
      ticker.wake();
    });
    scene.addEventListener('pointerleave', () => {
      this.sx.target = 0;
      this.sy.target = 0;
      ticker.wake();
    });
    ticker.add(this);
  }
  step(dt: number): void {
    this.sx.step(dt);
    this.sy.step(dt);
  }
  apply(): void {
    for (const { el, depth } of this.layers) el.style.transform = `translate(${(this.sx.x * 12 * depth).toFixed(2)}px, ${(this.sy.x * 7 * depth).toFixed(2)}px)`;
  }
  settled(): boolean {
    return this.sx.settled() && this.sy.settled();
  }
}

/** In the dark, a torch beam follows the pointer: a little behind it, and never perfectly steady. */
export class Torch implements Body {
  private sx = new Spring(50, 110, 15);
  private sy = new Spring(50, 110, 15);
  private t = 0;
  private enabled = false;
  /** Called with the beam position (scene percent) whenever it moves, so objects can be lit by distance. */
  onMove: ((x: number, y: number) => void) | null = null;
  constructor(scene: HTMLElement, private overlay: HTMLElement) {
    scene.addEventListener('pointermove', (ev) => {
      const r = scene.getBoundingClientRect();
      if (!r.width) return;
      this.sx.target = ((ev.clientX - r.left) / r.width) * 100;
      this.sy.target = ((ev.clientY - r.top) / r.height) * 100;
      if (this.enabled) ticker.wake();
    });
    ticker.add(this);
    this.apply();
  }
  setEnabled(on: boolean): void {
    if (on === this.enabled) return;
    this.enabled = on;
    if (on) ticker.wake();
  }
  step(dt: number): void {
    this.sx.step(dt);
    this.sy.step(dt);
    this.t += dt;
  }
  apply(): void {
    if (!this.enabled) return;
    // Beam radius wavers: two incommensurate sines and a slow drift read as a hand-held light.
    const r = 150 + 5 * Math.sin(this.t * 9.3) + 3 * Math.sin(this.t * 23.1) + 2 * Math.sin(this.t * 1.7);
    this.overlay.style.background = `radial-gradient(circle ${r.toFixed(1)}px at ${this.sx.x.toFixed(2)}% ${this.sy.x.toFixed(2)}%, rgba(0,0,0,0) 0, rgba(5,3,1,0.3) 50%, rgba(5,3,1,0.95) 100%)`;
    this.onMove?.(this.sx.x, this.sy.x);
  }
  settled(): boolean {
    return !this.enabled; // While lit, the flicker never settles.
  }
}

/** Dust motes drifting in a slow, swirling draught. Only runs while the room is lit and visible. */
export class Dust {
  private raf = 0;
  private particles: Array<{ x: number; y: number; vx: number; vy: number; r: number; a: number }> = [];
  private last = 0;
  private pointer = { x: -1e9, y: -1e9, vx: 0, vy: 0, at: 0 };
  constructor(private canvas: HTMLCanvasElement) {
    const scene = canvas.parentElement;
    scene?.addEventListener('pointermove', (ev) => {
      const r = canvas.getBoundingClientRect();
      const x = ev.clientX - r.left;
      const y = ev.clientY - r.top;
      const now = performance.now();
      const dt = Math.max(8, now - this.pointer.at) / 1000;
      this.pointer = { x, y, vx: clamp((x - this.pointer.x) / dt, -2500, 2500), vy: clamp((y - this.pointer.y) / dt, -2500, 2500), at: now };
    });
    scene?.addEventListener('pointerleave', () => (this.pointer.x = -1e9));
  }

  start(): void {
    if (this.raf || typeof requestAnimationFrame !== 'function' || reduceMotion()) return;
    const ctx = this.canvas.getContext?.('2d');
    if (!ctx) return;
    this.resize();
    if (this.particles.length === 0) {
      for (let i = 0; i < 70; i++) this.particles.push(this.spawn(true));
    }
    const tick = (t: number) => {
      const dt = Math.min(0.05, (t - this.last) / 1000 || 0.016);
      this.last = t;
      const { width: w, height: h } = this.canvas;
      ctx.clearRect(0, 0, w, h);
      for (const p of this.particles) {
        // A gentle wind field that varies with height and time, plus a hint of gravity.
        const wind = Math.sin(t / 2600 + p.y / 90) * 9;
        p.vx += (wind - p.vx) * dt * 0.6;
        p.vy += (3 - p.vy) * dt * 0.4;
        // A moving hand stirs the air: particles near the pointer are pushed along with it.
        const px = p.x - this.pointer.x;
        const py = p.y - this.pointer.y;
        const d2 = px * px + py * py;
        if (d2 < 80 * 80 && t - this.pointer.at < 120) {
          const f = (1 - Math.sqrt(d2) / 80) * dt * 0.9;
          p.vx += (this.pointer.vx * 0.5 + px * 6) * f;
          p.vy += (this.pointer.vy * 0.5 + py * 6) * f;
        }
        p.vx *= 1 - dt * 0.8;
        p.vy *= 1 - dt * 0.3;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.y > h + 4 || p.x < -4 || p.x > w + 4) Object.assign(p, this.spawn(false));
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 236, 200, ${p.a})`;
        ctx.fill();
      }
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  stop(): void {
    if (this.raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.canvas.getContext?.('2d')?.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  resize(): void {
    const r = this.canvas.getBoundingClientRect();
    this.canvas.width = Math.max(1, Math.round(r.width));
    this.canvas.height = Math.max(1, Math.round(r.height));
  }

  private spawn(anywhere: boolean) {
    const { width: w, height: h } = this.canvas;
    return { x: Math.random() * w, y: anywhere ? Math.random() * h : -2, vx: 0, vy: 2 + Math.random() * 3, r: 0.6 + Math.random() * 1.3, a: 0.12 + Math.random() * 0.3 };
  }
}

/** Tiny synthesized sound effects. No audio files; everything is an oscillator. */
export class Sfx {
  private ctx: AudioContext | null = null;
  enabled: boolean;
  constructor(private store: KeyValueStore, private key = 'lockstep:sound') {
    this.enabled = store.getItem(key) !== '0';
  }
  toggle(): boolean {
    this.enabled = !this.enabled;
    this.store.setItem(this.key, this.enabled ? '1' : '0');
    return this.enabled;
  }
  private tone(freq: number, ms: number, type: OscillatorType, when = 0, gain = 0.05, slideTo?: number): void {
    if (!this.enabled) return;
    try {
      const Ctor = (window as Window & { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx ??= new Ctor();
      const ctx = this.ctx;
      if (ctx.state === 'suspended') void ctx.resume();
      const t0 = ctx.currentTime + when;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + ms / 1000);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(gain, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + ms / 1000);
      osc.connect(g).connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + ms / 1000 + 0.02);
    } catch {
      /* no audio here */
    }
  }
  click(): void { this.tone(1400, 35, 'square', 0, 0.025); }
  take(): void { this.tone(520, 70, 'triangle'); this.tone(780, 90, 'triangle', 0.07); }
  reject(): void { this.tone(220, 160, 'sawtooth', 0, 0.04, 160); }
  success(): void { this.tone(660, 80, 'sine'); this.tone(880, 120, 'sine', 0.08); }
  unlock(): void { this.tone(330, 60, 'square', 0, 0.03); this.tone(494, 60, 'square', 0.06, 0.03); this.tone(659, 160, 'triangle', 0.12); }
  hint(): void { this.tone(523, 120, 'sine', 0, 0.03); }
  win(): void { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 220, 'triangle', i * 0.12, 0.05)); }
  trap(): void { this.tone(140, 400, 'sawtooth', 0, 0.05, 60); }
  /** A rumble: filtered noise with a slow decay. */
  thunder(): void {
    if (!this.enabled) return;
    try {
      const Ctor = (window as Window & { AudioContext?: typeof AudioContext }).AudioContext;
      if (!Ctor) return;
      this.ctx ??= new Ctor();
      const ctx = this.ctx;
      if (ctx.state === 'suspended') void ctx.resume();
      const seconds = 2.4;
      const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let last = 0;
      for (let i = 0; i < data.length; i++) {
        // Brown-ish noise: integrate white noise and leak it back.
        last = (last + (Math.random() * 2 - 1) * 0.04) * 0.985;
        data[i] = last * 6;
      }
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(220, ctx.currentTime);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + 0.08);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + seconds);
      src.connect(filter).connect(g).connect(ctx.destination);
      src.start();
    } catch {
      /* no audio here */
    }
  }
}

/** Drag an inventory item onto a hotspot. Click still works; a drag is a move of more than a few pixels. */
export function makeDraggable(item: HTMLElement, icon: string, onDrop: (hotspotId: string) => void): void {
  if (typeof PointerEvent === 'undefined') return;
  item.addEventListener('pointerdown', (down) => {
    if (down.button !== 0) return;
    const startX = down.clientX;
    const startY = down.clientY;
    let ghost: HTMLElement | null = null;
    let over: HTMLElement | null = null;
    const gx = new Spring(startX, 420, 26);
    const gy = new Spring(startY, 420, 26);
    let raf = 0;
    const follow = () => {
      raf = 0;
      if (!ghost) return;
      gx.step(1 / 60);
      gy.step(1 / 60);
      // The held item lags the hand and tilts against its own motion.
      const tilt = clamp(gx.v * 0.02, -28, 28);
      ghost.style.transform = `translate(-50%, -50%) translate(${gx.x.toFixed(1)}px, ${gy.x.toFixed(1)}px) rotate(${tilt.toFixed(1)}deg) scale(1.15)`;
      if (!gx.settled() || !gy.settled()) raf = requestAnimationFrame(follow);
    };
    const move = (ev: PointerEvent) => {
      if (!ghost) {
        if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < 6) return;
        ghost = document.createElement('div');
        ghost.className = 'drag-ghost';
        ghost.textContent = icon;
        document.body.append(ghost);
        item.dataset.dragging = '1';
        document.body.classList.add('dragging');
      }
      gx.target = ev.clientX;
      gy.target = ev.clientY;
      if (!raf && typeof requestAnimationFrame === 'function') raf = requestAnimationFrame(follow);
      const target = (document.elementFromPoint?.(ev.clientX, ev.clientY) as HTMLElement | null)?.closest<HTMLElement>('.hotspot') ?? null;
      if (target !== over) {
        over?.classList.remove('drop-target');
        target?.classList.add('drop-target');
        over = target;
      }
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      document.body.classList.remove('dragging');
      over?.classList.remove('drop-target');
      if (raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf);
      if (ghost) {
        ghost.remove();
        const id = over?.dataset.id;
        // Let the click event (which fires after pointerup) see that this was a drag.
        setTimeout(() => delete item.dataset.dragging, 0);
        if (id) onDrop(id);
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  });
}

// ---------------------------------------------------------------------------
// Living things and weather.

export type CritterKind = 'none' | 'moths' | 'flies';

interface Critter {
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  seed: number;
  size: number;
}

/**
 * Moths and flies on their own canvas. Each one steers toward the brightest
 * light it knows about (the torch in the dark, otherwise a candle, bulb or the
 * ceiling light) with wander noise, a speed limit, and a tendency to orbit once
 * it is close. A spider lowers itself from the ceiling now and then.
 */
export class Critters {
  private raf = 0;
  private kind: CritterKind = 'none';
  private list: Critter[] = [];
  private last = 0;
  private spider = { active: false, x: 0, y: 0, target: 0, v: 0, until: 0, next: 0 };
  /** Light position in scene percent; null means "no light, drift". */
  light: (() => { x: number; y: number } | null) | null = null;
  constructor(private canvas: HTMLCanvasElement) {}

  setKind(kind: CritterKind): void {
    if (kind === this.kind) return;
    this.kind = kind;
    this.list = [];
    if (kind === 'none') this.stop();
    else this.start();
  }

  start(): void {
    if (this.raf || this.kind === 'none' || typeof requestAnimationFrame !== 'function' || reduceMotion()) return;
    const ctx = this.canvas.getContext?.('2d');
    if (!ctx) return;
    this.resize();
    const n = this.kind === 'moths' ? 3 : 5;
    while (this.list.length < n) this.list.push(this.spawn());
    if (this.kind === 'moths') this.spider.next = performance.now() + 12000 + Math.random() * 20000;
    const tick = (t: number) => {
      const dt = Math.min(0.05, (t - this.last) / 1000 || 0.016);
      this.last = t;
      const { width: w, height: h } = this.canvas;
      ctx.clearRect(0, 0, w, h);
      const lp = this.light?.() ?? null;
      const L = lp ? { x: (lp.x / 100) * w, y: (lp.y / 100) * h } : null;
      const moth = this.kind === 'moths';
      const maxV = moth ? 95 : 190;
      for (const c of this.list) {
        // Wander: smooth noise from summed sines on a per-critter seed.
        const n1 = Math.sin(t / 530 + c.seed) + Math.sin(t / 211 + c.seed * 1.7) * 0.6;
        const n2 = Math.cos(t / 470 + c.seed * 2.3) + Math.sin(t / 173 + c.seed) * 0.6;
        let ax = n1 * (moth ? 140 : 420);
        let ay = n2 * (moth ? 140 : 420);
        if (L) {
          const dx = L.x - c.x;
          const dy = L.y - c.y;
          const d = Math.hypot(dx, dy) || 1;
          const near = moth ? 70 : 45;
          // Seek the light; once close, push sideways so it circles instead of sitting on it.
          const pull = moth ? 260 : 520;
          ax += (dx / d) * pull * Math.min(1, d / 120);
          ay += (dy / d) * pull * Math.min(1, d / 120);
          if (d < near) {
            const s = (1 - d / near) * (moth ? 520 : 1400);
            ax += (-dy / d) * s;
            ay += (dx / d) * s;
          }
        }
        if (!moth) {
          // Flies jerk: occasional sharp random impulses.
          if (Math.random() < dt * 6) {
            c.vx += (Math.random() - 0.5) * 420;
            c.vy += (Math.random() - 0.5) * 420;
          }
        }
        c.vx += ax * dt;
        c.vy += ay * dt;
        const sp = Math.hypot(c.vx, c.vy);
        if (sp > maxV) {
          c.vx = (c.vx / sp) * maxV;
          c.vy = (c.vy / sp) * maxV;
        }
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        if (c.x < 0) { c.x = 0; c.vx = Math.abs(c.vx); }
        if (c.x > w) { c.x = w; c.vx = -Math.abs(c.vx); }
        if (c.y < 0) { c.y = 0; c.vy = Math.abs(c.vy); }
        if (c.y > h * 0.9) { c.y = h * 0.9; c.vy = -Math.abs(c.vy); }
        c.phase += dt * (moth ? 26 : 90);
        this.draw(ctx, c, moth, Math.atan2(c.vy, c.vx));
      }
      if (moth) this.stepSpider(ctx, t, dt, w, h);
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  private draw(ctx: CanvasRenderingContext2D, c: Critter, moth: boolean, heading: number): void {
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(heading);
    const flap = Math.sin(c.phase);
    if (moth) {
      ctx.fillStyle = 'rgba(232, 220, 190, 0.85)';
      const w = c.size * (0.55 + 0.45 * Math.abs(flap));
      ctx.beginPath();
      ctx.ellipse(-c.size * 0.1, -w * 0.6, c.size * 0.9, w * 0.55, -0.3, 0, Math.PI * 2);
      ctx.ellipse(-c.size * 0.1, w * 0.6, c.size * 0.9, w * 0.55, 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(90, 70, 50, 0.9)';
      ctx.fillRect(-c.size * 0.9, -1, c.size * 1.4, 2);
    } else {
      ctx.fillStyle = 'rgba(20, 20, 24, 0.9)';
      ctx.beginPath();
      ctx.ellipse(0, 0, c.size * 0.5, c.size * 0.3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(200, 210, 230, ${0.25 + 0.3 * Math.abs(flap)})`;
      ctx.beginPath();
      ctx.ellipse(-c.size * 0.1, -c.size * 0.35, c.size * 0.45, c.size * 0.18, -0.5, 0, Math.PI * 2);
      ctx.ellipse(-c.size * 0.1, c.size * 0.35, c.size * 0.45, c.size * 0.18, 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /** A spider lowers itself on a thread, hangs for a while, then climbs back up. */
  private stepSpider(ctx: CanvasRenderingContext2D, t: number, dt: number, w: number, h: number): void {
    const s = this.spider;
    if (!s.active) {
      if (t > s.next) {
        s.active = true;
        s.x = w * (0.1 + Math.random() * 0.8);
        s.y = -6;
        s.v = 0;
        s.target = h * (0.25 + Math.random() * 0.35);
        s.until = t + 4000 + Math.random() * 5000;
      } else return;
    }
    const goingUp = t > s.until;
    const target = goingUp ? -12 : s.target;
    // Spring toward the target height with heavy damping: a thread, not a bungee.
    const a = (target - s.y) * 9 - s.v * 4.5;
    s.v += a * dt;
    s.y += s.v * dt;
    if (goingUp && s.y < -8) {
      s.active = false;
      s.next = t + 25000 + Math.random() * 30000;
      return;
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(s.x, 0);
    ctx.lineTo(s.x, s.y);
    ctx.stroke();
    ctx.fillStyle = '#15110e';
    ctx.beginPath();
    ctx.ellipse(s.x, s.y, 3.2, 4.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#15110e';
    ctx.lineWidth = 1;
    for (let i = 0; i < 4; i++) {
      const k = (i - 1.5) * 0.5 + Math.sin(t / 150 + i) * 0.08;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x + Math.cos(k) * 8, s.y + Math.sin(k) * 6 + 2);
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x - Math.cos(k) * 8, s.y + Math.sin(k) * 6 + 2);
      ctx.stroke();
    }
  }

  stop(): void {
    if (this.raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.canvas.getContext?.('2d')?.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  resize(): void {
    const r = this.canvas.getBoundingClientRect();
    this.canvas.width = Math.max(1, Math.round(r.width));
    this.canvas.height = Math.max(1, Math.round(r.height));
  }

  private spawn(): Critter {
    const { width: w, height: h } = this.canvas;
    return { x: Math.random() * w, y: Math.random() * h * 0.6, vx: 0, vy: 0, phase: Math.random() * 6, seed: Math.random() * 100, size: this.kind === 'moths' ? 5 + Math.random() * 3 : 3 + Math.random() * 1.5 };
  }
}

/** Lightning outside the window: a flash every so often, thunder a moment later. */
export class Lightning {
  private timer = 0;
  private enabled = false;
  constructor(private flashEl: HTMLElement, private thunder: () => void) {}
  setEnabled(on: boolean): void {
    if (on === this.enabled) return;
    this.enabled = on;
    window.clearTimeout(this.timer);
    if (on) this.schedule();
  }
  private schedule(): void {
    this.timer = window.setTimeout(() => this.strike(), 9000 + Math.random() * 22000);
  }
  strike(): void {
    if (!this.enabled) return;
    if (!reduceMotion()) {
      this.flashEl.classList.remove('flash');
      void this.flashEl.offsetWidth;
      this.flashEl.classList.add('flash');
      // The flash spills out of the window onto the rest of the page.
      document.body.classList.remove('flash');
      void document.body.offsetWidth;
      document.body.classList.add('flash');
      window.setTimeout(() => document.body.classList.remove('flash'), 600);
    }
    window.setTimeout(() => this.thunder(), 500 + Math.random() * 1200);
    this.schedule();
  }
}


/**
 * The page behind the game: slow embers or wisps drifting up through fog,
 * tinted with the room's accent. Full-page canvas, very few particles, stops
 * when the tab is hidden.
 */
export class Ambient {
  private raf = 0;
  private last = 0;
  private motes: Array<{ x: number; y: number; vx: number; vy: number; r: number; a: number; seed: number }> = [];
  private fog: Array<{ x: number; y: number; r: number; vx: number; a: number }> = [];
  private tint = { r: 224, g: 164, b: 88 };
  private mode: 'embers' | 'wisps' = 'embers';
  constructor(private canvas: HTMLCanvasElement) {}

  setTheme(accent: string, mode: 'embers' | 'wisps'): void {
    const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(accent);
    if (m) this.tint = { r: parseInt(m[1]!, 16), g: parseInt(m[2]!, 16), b: parseInt(m[3]!, 16) };
    if (mode !== this.mode) {
      this.mode = mode;
      this.motes = [];
    }
  }

  start(): void {
    if (this.raf || typeof requestAnimationFrame !== 'function' || reduceMotion()) return;
    const ctx = this.canvas.getContext?.('2d');
    if (!ctx) return;
    this.resize();
    const tick = (t: number) => {
      const dt = Math.min(0.05, (t - this.last) / 1000 || 0.016);
      this.last = t;
      const { width: w, height: h } = this.canvas;
      ctx.clearRect(0, 0, w, h);
      if (this.fog.length === 0) for (let i = 0; i < 5; i++) this.fog.push({ x: Math.random() * w, y: h * (0.3 + Math.random() * 0.7), r: 180 + Math.random() * 260, vx: (Math.random() - 0.5) * 6, a: 0.05 + Math.random() * 0.05 });
      while (this.motes.length < (this.mode === 'embers' ? 36 : 22)) this.motes.push(this.spawn(w, h, true));
      const { r, g, b } = this.tint;
      for (const f of this.fog) {
        f.x += f.vx * dt;
        if (f.x < -f.r) f.x = w + f.r;
        if (f.x > w + f.r) f.x = -f.r;
        const grad = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r);
        grad.addColorStop(0, `rgba(${r},${g},${b},${f.a})`);
        grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
        ctx.fillStyle = grad;
        ctx.fillRect(f.x - f.r, f.y - f.r, f.r * 2, f.r * 2);
      }
      for (const m of this.motes) {
        const sway = Math.sin(t / 1400 + m.seed) * (this.mode === 'embers' ? 9 : 4);
        m.x += (m.vx + sway) * dt;
        m.y += m.vy * dt;
        m.a += (Math.random() - 0.5) * dt * 0.6;
        m.a = Math.max(0.05, Math.min(0.5, m.a));
        if (m.y < -10 || m.x < -10 || m.x > w + 10) Object.assign(m, this.spawn(w, h, false));
        if (this.mode === 'embers') {
          ctx.beginPath();
          ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${r},${g},${b},${m.a})`;
          ctx.shadowColor = `rgba(${r},${g},${b},0.8)`;
          ctx.shadowBlur = 8;
          ctx.fill();
          ctx.shadowBlur = 0;
        } else {
          ctx.beginPath();
          ctx.ellipse(m.x, m.y, m.r * 4, m.r * 1.2, 0.2, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(200,205,210,${m.a * 0.35})`;
          ctx.fill();
        }
      }
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  stop(): void {
    if (this.raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.canvas.getContext?.('2d')?.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  resize(): void {
    this.canvas.width = Math.max(1, window.innerWidth);
    this.canvas.height = Math.max(1, window.innerHeight);
  }

  private spawn(w: number, h: number, anywhere: boolean) {
    const embers = this.mode === 'embers';
    return {
      x: Math.random() * w,
      y: anywhere ? Math.random() * h : h + 10,
      vx: (Math.random() - 0.5) * (embers ? 10 : 18),
      vy: -(embers ? 12 + Math.random() * 22 : 6 + Math.random() * 10),
      r: embers ? 0.8 + Math.random() * 1.8 : 3 + Math.random() * 4,
      a: 0.1 + Math.random() * 0.3,
      seed: Math.random() * 10,
    };
  }
}
