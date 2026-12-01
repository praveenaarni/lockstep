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
  constructor(scene: HTMLElement, private layers: Array<{ el: HTMLElement; depth: number }>, private box?: HTMLElement) {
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
    // The whole room turns a few degrees toward the pointer, like leaning to look.
    if (this.box) this.box.style.transform = `rotateY(${(this.sx.x * 7).toFixed(3)}deg) rotateX(${(-this.sy.x * 4).toFixed(3)}deg)`;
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
  /** Striking a match: a crack of noise, then a short sizzle. */
  match(): void {
    if (!this.enabled) return;
    try {
      const Ctor = (window as Window & { AudioContext?: typeof AudioContext }).AudioContext;
      if (!Ctor) return;
      this.ctx ??= new Ctor();
      const ctx = this.ctx;
      if (ctx.state === 'suspended') void ctx.resume();
      const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.6), ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (i < 1200 ? 1 : 0.25);
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2600, ctx.currentTime);
      bp.Q.setValueAtTime(0.8, ctx.currentTime);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + 0.01);
      g.gain.exponentialRampToValueAtTime(0.03, ctx.currentTime + 0.1);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.6);
      src.connect(bp).connect(g).connect(ctx.destination);
      src.start();
    } catch {
      /* no audio here */
    }
  }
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
 * The page behind the game. Study: a night sky of stars, embers and fog, moths
 * and butterflies fluttering around the room's glow, fireflies, and the odd
 * bat. Workshop: wisps, flies, and sparks spat from a grinder off-screen. One
 * full-page canvas, cheap per frame, stopped when the tab is hidden.
 */
interface Wing {
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  seed: number;
  size: number;
  hue: [string, string];
  tx: number;
  ty: number;
  retarget: number;
}
const WING_HUES: Array<[string, string]> = [
  ['#e0a458', '#7a4a16'],
  ['#f1e2b8', '#8a7146'],
  ['#c98a9a', '#6a3646'],
  ['#9a86c7', '#4a3a72'],
  ['#d9c27a', '#6f5a1e'],
];

export class Ambient {
  private raf = 0;
  private last = 0;
  private motes: Array<{ x: number; y: number; vx: number; vy: number; r: number; a: number; seed: number }> = [];
  private fog: Array<{ x: number; y: number; r: number; vx: number; a: number }> = [];
  private stars: Array<{ x: number; y: number; r: number; p: number }> = [];
  private wings: Wing[] = [];
  private flies: Array<{ x: number; y: number; vx: number; vy: number; seed: number }> = [];
  private fireflies: Array<{ x: number; y: number; vx: number; vy: number; p: number; seed: number }> = [];
  private sparks: Array<{ x: number; y: number; vx: number; vy: number; life: number }> = [];
  private nextSpark = 0;
  private bat: { x: number; y: number; vx: number; phase: number; active: boolean; next: number } = { x: 0, y: 0, vx: 0, phase: 0, active: false, next: 0 };
  private ghost: { x: number; y: number; vx: number; phase: number; active: boolean; next: number; alpha: number } = { x: 0, y: 0, vx: 0, phase: 0, active: false, next: 0, alpha: 0 };
  private eyes: Array<{ x: number; y: number; next: number; open: number; seed: number }> = [];
  private tint = { r: 224, g: 164, b: 88 };
  private mode: 'embers' | 'wisps' = 'embers';
  /** The rectangle the creatures gather around: the game scene. */
  target: (() => DOMRect | null) | null = null;
  constructor(private canvas: HTMLCanvasElement) {}

  setTheme(accent: string, mode: 'embers' | 'wisps'): void {
    const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(accent);
    if (m) this.tint = { r: parseInt(m[1]!, 16), g: parseInt(m[2]!, 16), b: parseInt(m[3]!, 16) };
    if (mode !== this.mode) {
      this.mode = mode;
      this.motes = [];
      this.wings = [];
      this.flies = [];
      this.fireflies = [];
      this.sparks = [];
    }
  }

  start(): void {
    if (this.raf) return;
    const ctx = this.canvas.getContext?.('2d');
    if (!ctx) return;
    this.resize();
    const frame = (t: number) => {
      const dt = Math.min(0.05, (t - this.last) / 1000 || 0.016);
      this.last = t;
      const { width: w, height: h } = this.canvas;
      ctx.clearRect(0, 0, w, h);
      const study = this.mode === 'embers';
      const rect = this.target?.() ?? null;
      const cx = rect ? rect.left + rect.width / 2 : w / 2;
      const cy = rect ? rect.top + rect.height / 2 : h / 2;

      if (study) this.drawStars(ctx, t, w, h);
      this.drawFog(ctx, dt, w, h);
      this.drawMotes(ctx, t, dt, w, h);
      if (study) {
        this.stepWings(ctx, t, dt, w, h, rect, cx, cy);
        this.stepFireflies(ctx, t, dt, w, h);
        this.stepBat(ctx, t, dt, w, h);
        this.stepGhost(ctx, t, dt, w, h);
        this.stepEyes(ctx, t, dt, w, h);
      } else {
        this.stepFlies(ctx, t, dt, w, h, cx, cy);
        this.stepSparks(ctx, t, dt, w, h);
      }
    };
    if (reduceMotion() || typeof requestAnimationFrame !== 'function') {
      // Respect "reduce motion": settle the scene for a moment off-screen, then
      // draw it once and leave it still. Butterflies rest where they are.
      for (let i = 0; i < 90; i++) frame(i * 33);
      return;
    }
    const tick = (t: number) => {
      frame(t);
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  private drawStars(ctx: CanvasRenderingContext2D, t: number, w: number, h: number): void {
    if (this.stars.length === 0 || this.stars.length < 60) {
      this.stars = [];
      for (let i = 0; i < 90; i++) this.stars.push({ x: Math.random() * w, y: Math.random() * h * 0.45, r: 0.4 + Math.random() * 1.1, p: Math.random() * 6 });
    }
    for (const s of this.stars) {
      const tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t / 900 + s.p));
      ctx.fillStyle = `rgba(255, 244, 220, ${(0.5 * tw).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawFog(ctx: CanvasRenderingContext2D, dt: number, w: number, h: number): void {
    if (this.fog.length === 0) for (let i = 0; i < 5; i++) this.fog.push({ x: Math.random() * w, y: h * (0.3 + Math.random() * 0.7), r: 180 + Math.random() * 260, vx: (Math.random() - 0.5) * 6, a: 0.05 + Math.random() * 0.05 });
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
  }

  private drawMotes(ctx: CanvasRenderingContext2D, t: number, dt: number, w: number, h: number): void {
    while (this.motes.length < (this.mode === 'embers' ? 36 : 22)) this.motes.push(this.spawn(w, h, true));
    const { r, g, b } = this.tint;
    for (const m of this.motes) {
      const sway = Math.sin(t / 1400 + m.seed) * (this.mode === 'embers' ? 9 : 4);
      m.x += (m.vx + sway) * dt;
      m.y += m.vy * dt;
      m.a = Math.max(0.05, Math.min(0.5, m.a + (Math.random() - 0.5) * dt * 0.6));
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
  }

  /** A point just outside the scene's edge, where a butterfly would hover in the room's glow. */
  private perimeterPoint(rect: DOMRect | null, w: number, h: number): [number, number] {
    if (!rect) return [Math.random() * w, Math.random() * h];
    const pad = 40 + Math.random() * 90;
    const side = Math.floor(Math.random() * 4);
    const u = Math.random();
    if (side === 0) return [rect.left - pad, rect.top + u * rect.height];
    if (side === 1) return [rect.right + pad, rect.top + u * rect.height];
    if (side === 2) return [rect.left + u * rect.width, rect.top - pad];
    return [rect.left + u * rect.width, rect.bottom + pad];
  }

  private stepWings(ctx: CanvasRenderingContext2D, t: number, dt: number, w: number, h: number, rect: DOMRect | null, cx: number, cy: number): void {
    while (this.wings.length < 6) {
      const [tx, ty] = this.perimeterPoint(rect, w, h);
      this.wings.push({ x: Math.random() * w, y: Math.random() * h, vx: 0, vy: 0, phase: Math.random() * 6, seed: Math.random() * 10, size: 7 + Math.random() * 6, hue: WING_HUES[Math.floor(Math.random() * WING_HUES.length)]!, tx, ty, retarget: t + 3000 + Math.random() * 5000 });
    }
    for (const b of this.wings) {
      if (t > b.retarget) {
        [b.tx, b.ty] = this.perimeterPoint(rect, w, h);
        b.retarget = t + 3000 + Math.random() * 6000;
      }
      // Seek the waypoint, wander a little, and bob with the wing beat.
      const dx = b.tx - b.x;
      const dy = b.ty - b.y;
      const d = Math.hypot(dx, dy) || 1;
      const n1 = Math.sin(t / 700 + b.seed) + Math.sin(t / 290 + b.seed * 1.9) * 0.5;
      const n2 = Math.cos(t / 610 + b.seed * 2.1) + Math.sin(t / 230 + b.seed) * 0.5;
      b.vx += ((dx / d) * 120 * Math.min(1, d / 150) + n1 * 60) * dt;
      b.vy += ((dy / d) * 120 * Math.min(1, d / 150) + n2 * 60 - 25 * Math.sin(b.phase)) * dt;
      const sp = Math.hypot(b.vx, b.vy);
      const max = 70;
      if (sp > max) {
        b.vx = (b.vx / sp) * max;
        b.vy = (b.vy / sp) * max;
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.phase += dt * 14;
      // Stay off the room itself: if a butterfly drifts over the scene, nudge it out.
      if (rect && b.x > rect.left && b.x < rect.right && b.y > rect.top && b.y < rect.bottom) {
        b.vx += (b.x < cx ? -1 : 1) * 160 * dt;
        b.vy += (b.y < cy ? -1 : 1) * 160 * dt;
      }
      this.drawButterfly(ctx, b);
    }
  }

  private drawButterfly(ctx: CanvasRenderingContext2D, b: Wing): void {
    const flap = 0.25 + 0.75 * Math.abs(Math.sin(b.phase));
    const heading = Math.atan2(b.vy, b.vx);
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(heading + Math.PI / 2);
    const s = b.size;
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.scale(side * flap, 1);
      const grad = ctx.createLinearGradient(0, -s, s * 1.4, s);
      grad.addColorStop(0, b.hue[0]);
      grad.addColorStop(1, b.hue[1]);
      ctx.fillStyle = grad;
      ctx.globalAlpha = 0.9;
      // Forewing
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(s * 0.9, -s * 1.3, s * 1.7, -s * 0.8, s * 1.3, -s * 0.05);
      ctx.bezierCurveTo(s * 1.1, s * 0.2, s * 0.5, s * 0.15, 0, 0);
      ctx.fill();
      // Hindwing
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(s * 0.9, s * 0.2, s * 1.1, s * 0.9, s * 0.5, s * 1.1);
      ctx.bezierCurveTo(s * 0.2, s * 1.0, 0, s * 0.5, 0, 0);
      ctx.fill();
      // Wing spot
      ctx.fillStyle = 'rgba(20, 12, 6, 0.55)';
      ctx.beginPath();
      ctx.arc(s * 0.95, -s * 0.5, s * 0.14, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#2a1c10';
    ctx.beginPath();
    ctx.ellipse(0, s * 0.1, s * 0.13, s * 0.7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(42, 28, 16, 0.8)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.5);
    ctx.lineTo(-s * 0.35, -s * 1.0);
    ctx.moveTo(0, -s * 0.5);
    ctx.lineTo(s * 0.35, -s * 1.0);
    ctx.stroke();
    ctx.restore();
  }

  private stepFireflies(ctx: CanvasRenderingContext2D, t: number, dt: number, w: number, h: number): void {
    while (this.fireflies.length < 14) this.fireflies.push({ x: Math.random() * w, y: h * (0.3 + Math.random() * 0.7), vx: 0, vy: 0, p: Math.random() * 6, seed: Math.random() * 10 });
    for (const f of this.fireflies) {
      f.vx += (Math.sin(t / 900 + f.seed) * 18 - f.vx) * dt;
      f.vy += (Math.cos(t / 1100 + f.seed * 1.3) * 12 - f.vy) * dt;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      if (f.x < 0) f.x = w;
      if (f.x > w) f.x = 0;
      if (f.y < h * 0.2) f.y = h;
      if (f.y > h) f.y = h * 0.2;
      // Blink: a slow pulse with a sharp peak.
      const glow = Math.pow(0.5 + 0.5 * Math.sin(t / 650 + f.p), 6);
      if (glow < 0.03) continue;
      ctx.beginPath();
      ctx.arc(f.x, f.y, 1.6 + glow * 1.6, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(214, 255, 140, ${(0.25 + 0.7 * glow).toFixed(3)})`;
      ctx.shadowColor = 'rgba(190, 255, 120, 0.9)';
      ctx.shadowBlur = 10 * glow;
      ctx.fill();
      ctx.shadowBlur = 0;
    }
  }

  /** Once in a while a bat crosses the top of the page. */
  private stepBat(ctx: CanvasRenderingContext2D, t: number, dt: number, w: number, h: number): void {
    const b = this.bat;
    if (!b.active) {
      if (b.next === 0) b.next = t + 8000 + Math.random() * 15000;
      if (t < b.next) return;
      b.active = true;
      const fromLeft = Math.random() > 0.5;
      b.x = fromLeft ? -40 : w + 40;
      b.vx = (fromLeft ? 1 : -1) * (160 + Math.random() * 120);
      b.y = h * (0.05 + Math.random() * 0.2);
      b.phase = 0;
    }
    b.x += b.vx * dt;
    b.phase += dt * 16;
    b.y += Math.sin(b.phase * 0.5) * 18 * dt;
    if (b.x < -60 || b.x > w + 60) {
      b.active = false;
      b.next = t + 20000 + Math.random() * 30000;
      return;
    }
    const flap = Math.sin(b.phase) * 0.6;
    ctx.save();
    ctx.translate(b.x, b.y);
    if (b.vx < 0) ctx.scale(-1, 1);
    ctx.fillStyle = 'rgba(8, 6, 10, 0.85)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(-10, -8 - flap * 10, -22, -2 - flap * 14);
    ctx.quadraticCurveTo(-14, 2, -8, 4);
    ctx.quadraticCurveTo(-4, 2, 0, 5);
    ctx.quadraticCurveTo(4, 2, 8, 4);
    ctx.quadraticCurveTo(14, 2, 22, -2 - flap * 14);
    ctx.quadraticCurveTo(10, -8 - flap * 10, 0, 0);
    ctx.fill();
    ctx.restore();
  }

  /** Every so often a ghost drifts across the lower page, fading in and out, trailing a tattered hem. */
  private stepGhost(ctx: CanvasRenderingContext2D, t: number, dt: number, w: number, h: number): void {
    const g = this.ghost;
    if (!g.active) {
      if (g.next === 0) g.next = t + 15000 + Math.random() * 20000;
      if (t < g.next) return;
      g.active = true;
      const fromLeft = Math.random() > 0.5;
      g.x = fromLeft ? -80 : w + 80;
      g.vx = (fromLeft ? 1 : -1) * (28 + Math.random() * 22);
      g.y = h * (0.45 + Math.random() * 0.3);
      g.phase = Math.random() * 6;
      g.alpha = 0;
    }
    g.x += g.vx * dt;
    g.phase += dt * 1.6;
    g.y += Math.sin(g.phase) * 10 * dt;
    const edge = Math.min(g.x + 80, w + 80 - g.x) / 160;
    g.alpha = Math.max(0, Math.min(0.5, edge * 0.5));
    if (g.x < -100 || g.x > w + 100) {
      g.active = false;
      g.next = t + 30000 + Math.random() * 45000;
      return;
    }
    const s = 38;
    ctx.save();
    ctx.translate(g.x, g.y);
    if (g.vx < 0) ctx.scale(-1, 1);
    ctx.globalAlpha = g.alpha;
    const grad = ctx.createLinearGradient(0, -s, 0, s * 1.4);
    grad.addColorStop(0, 'rgba(235, 240, 255, 0.95)');
    grad.addColorStop(1, 'rgba(235, 240, 255, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-s * 0.6, s * 1.3);
    ctx.quadraticCurveTo(-s * 0.7, -s * 0.2, 0, -s);
    ctx.quadraticCurveTo(s * 0.7, -s * 0.2, s * 0.6, s * 1.3);
    for (let i = 0; i < 4; i++) {
      const x = s * 0.6 - (i + 1) * s * 0.3;
      ctx.quadraticCurveTo(x + s * 0.15, s * (1.0 + 0.25 * Math.sin(g.phase * 3 + i)), x, s * 1.3);
    }
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(20, 16, 30, 0.8)';
    ctx.beginPath();
    ctx.ellipse(-s * 0.2, -s * 0.35, s * 0.09, s * 0.14, 0, 0, Math.PI * 2);
    ctx.ellipse(s * 0.15, -s * 0.35, s * 0.09, s * 0.14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0, -s * 0.05, s * 0.08, s * 0.14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /** Pairs of eyes in the dark lower corners that open, watch, and blink shut. */
  private stepEyes(ctx: CanvasRenderingContext2D, t: number, dt: number, w: number, h: number): void {
    if (this.eyes.length === 0) {
      this.eyes = [
        { x: w * 0.06, y: h * 0.82, next: t + 4000, open: 0, seed: 1 },
        { x: w * 0.93, y: h * 0.78, next: t + 9000, open: 0, seed: 2 },
        { x: w * 0.5, y: h * 0.9, next: t + 15000, open: 0, seed: 3 },
      ];
    }
    for (const e of this.eyes) {
      // open slowly, hold, blink closed, wait.
      const target = t > e.next && t < e.next + 5000 ? 1 : 0;
      e.open += (target - e.open) * dt * 3;
      if (t > e.next + 5000) {
        e.next = t + 12000 + Math.random() * 20000;
        e.x = Math.random() > 0.5 ? w * (0.03 + Math.random() * 0.12) : w * (0.85 + Math.random() * 0.12);
        e.y = h * (0.7 + Math.random() * 0.22);
      }
      if (e.open < 0.05) continue;
      const blink = Math.abs(Math.sin(t / 1300 + e.seed)) > 0.06 ? 1 : 0.1;
      const ry = 3.2 * e.open * blink;
      for (const dx of [-7, 7]) {
        ctx.beginPath();
        ctx.ellipse(e.x + dx, e.y, 4.5, ry, 0, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 230, 120, ${(0.85 * e.open).toFixed(3)})`;
        ctx.shadowColor = 'rgba(255, 220, 90, 0.9)';
        ctx.shadowBlur = 10;
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.beginPath();
        ctx.arc(e.x + dx, e.y, Math.min(1.6, ry), 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(20, 10, 0, 0.9)';
        ctx.fill();
      }
    }
  }

  private stepFlies(ctx: CanvasRenderingContext2D, t: number, dt: number, w: number, h: number, cx: number, cy: number): void {
    while (this.flies.length < 4) this.flies.push({ x: Math.random() * w, y: Math.random() * h, vx: 0, vy: 0, seed: Math.random() * 10 });
    for (const f of this.flies) {
      const n1 = Math.sin(t / 300 + f.seed) + Math.sin(t / 130 + f.seed * 1.7);
      const n2 = Math.cos(t / 260 + f.seed * 2.3) + Math.sin(t / 110 + f.seed);
      f.vx += (n1 * 300 + (cx - f.x) * 0.4) * dt;
      f.vy += (n2 * 300 + (cy - f.y) * 0.4) * dt;
      if (Math.random() < dt * 5) {
        f.vx += (Math.random() - 0.5) * 500;
        f.vy += (Math.random() - 0.5) * 500;
      }
      const sp = Math.hypot(f.vx, f.vy);
      if (sp > 220) {
        f.vx = (f.vx / sp) * 220;
        f.vy = (f.vy / sp) * 220;
      }
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      ctx.fillStyle = 'rgba(15, 15, 18, 0.9)';
      ctx.beginPath();
      ctx.ellipse(f.x, f.y, 2.4, 1.5, Math.atan2(f.vy, f.vx), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /** A grinder off the bottom-left corner throws a shower of sparks now and then. */
  private stepSparks(ctx: CanvasRenderingContext2D, t: number, dt: number, w: number, h: number): void {
    if (t > this.nextSpark) {
      this.nextSpark = t + 7000 + Math.random() * 14000;
      const ox = Math.random() > 0.5 ? 0 : w;
      for (let i = 0; i < 70; i++) {
        const a = (ox === 0 ? -0.9 : Math.PI + 0.9) + (Math.random() - 0.5) * 0.9;
        const v = 260 + Math.random() * 420;
        this.sparks.push({ x: ox, y: h - 20, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.6 + Math.random() * 0.9 });
      }
    }
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i]!;
      s.vy += 900 * dt;
      s.vx *= 1 - dt * 0.6;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.life -= dt;
      if (s.life <= 0 || s.y > h + 10) {
        this.sparks.splice(i, 1);
        continue;
      }
      const k = Math.min(1, s.life);
      ctx.strokeStyle = `rgba(255, ${Math.round(150 + 100 * k)}, ${Math.round(60 * k)}, ${(0.4 + 0.6 * k).toFixed(3)})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x - s.vx * 0.03, s.y - s.vy * 0.03);
      ctx.stroke();
    }
  }

  stop(): void {
    if (this.raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.canvas.getContext?.('2d')?.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  resize(): void {
    this.canvas.width = Math.max(1, window.innerWidth);
    this.canvas.height = Math.max(1, window.innerHeight);
    this.stars = [];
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


/** A lantern the player carries: a soft pool of light that follows the pointer across the page, a little behind it. */
export class PageLight implements Body {
  private sx = new Spring(0, 90, 14);
  private sy = new Spring(0, 90, 14);
  private t = 0;
  private seen = false;
  tint = { r: 255, g: 190, b: 110 };
  constructor(private el: HTMLElement) {
    if (reduceMotion()) return;
    window.addEventListener('pointermove', (ev) => {
      this.sx.target = ev.clientX;
      this.sy.target = ev.clientY;
      if (!this.seen) {
        this.seen = true;
        this.sx.snap(ev.clientX);
        this.sy.snap(ev.clientY);
      }
      ticker.wake();
    });
    ticker.add(this);
  }
  step(dt: number): void {
    this.sx.step(dt);
    this.sy.step(dt);
    this.t += dt;
  }
  apply(): void {
    if (!this.seen) return;
    const { r, g, b } = this.tint;
    const rad = 260 + 8 * Math.sin(this.t * 7.1) + 5 * Math.sin(this.t * 17.3);
    this.el.style.background = `radial-gradient(circle ${rad.toFixed(0)}px at ${this.sx.x.toFixed(1)}px ${this.sy.x.toFixed(1)}px, rgba(${r},${g},${b},0.22), rgba(${r},${g},${b},0.07) 45%, rgba(${r},${g},${b},0) 100%)`;
  }
  settled(): boolean {
    return !this.seen; // The lantern never quite holds still.
  }
}


/**
 * Continuous background sound, all synthesized: rain, wind, a crackling fire
 * and a ticking watch for the study; a mains hum, a dripping pipe and a low
 * rumble for the workshop. Starts on the first user gesture (browsers require
 * it) and follows the mute button.
 */
export class Ambience {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private live: Array<AudioScheduledSourceNode | OscillatorNode> = [];
  private timers: number[] = [];
  private theme: 'study' | 'workshop' | null = null;
  private wanted: 'study' | 'workshop' = 'study';
  private muted = false;
  private readonly level = 0.09;

  /** Call from a user gesture. Safe to call repeatedly. */
  start(): void {
    try {
      if (!this.ctx) {
        const Ctor = (window as Window & { AudioContext?: typeof AudioContext }).AudioContext;
        if (!Ctor) return;
        this.ctx = new Ctor();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : this.level;
        this.master.connect(this.ctx.destination);
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      this.build(this.wanted);
    } catch {
      /* no audio here */
    }
  }
  setTheme(theme: 'study' | 'workshop'): void {
    this.wanted = theme;
    if (this.ctx) this.build(theme);
  }
  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(muted ? 0 : this.level, this.ctx.currentTime, 0.2);
  }

  private noise(kind: 'white' | 'brown', seconds = 3): AudioBufferSourceNode {
    const ctx = this.ctx!;
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      if (kind === 'white') data[i] = white;
      else {
        last = (last + 0.02 * white) / 1.02;
        data[i] = last * 3.5;
      }
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    return src;
  }
  private lfo(target: AudioParam, hz: number, depth: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.frequency.value = hz;
    const g = ctx.createGain();
    g.gain.value = depth;
    osc.connect(g).connect(target);
    osc.start();
    this.live.push(osc);
  }
  private every(minMs: number, maxMs: number, fn: () => void): void {
    const tick = () => {
      fn();
      this.timers.push(window.setTimeout(tick, minMs + Math.random() * (maxMs - minMs)));
    };
    this.timers.push(window.setTimeout(tick, minMs));
  }

  private teardown(): void {
    for (const n of this.live) {
      try {
        n.stop();
      } catch {
        /* already stopped */
      }
    }
    this.live = [];
    for (const t of this.timers) window.clearTimeout(t);
    this.timers = [];
  }

  private build(theme: 'study' | 'workshop'): void {
    if (!this.ctx || !this.master) return;
    if (theme === this.theme && this.live.length) return;
    this.teardown();
    this.theme = theme;
    const ctx = this.ctx;
    const out = this.master;
    if (theme === 'study') {
      // Rain: hissing band-passed noise that swells and eases.
      const rain = this.noise('white');
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1400;
      bp.Q.value = 0.5;
      const rg = ctx.createGain();
      rg.gain.value = 0.42;
      this.lfo(rg.gain, 0.07, 0.14);
      rain.connect(bp).connect(rg).connect(out);
      rain.start();
      this.live.push(rain);
      // Wind: low brown noise, slow swells.
      const wind = this.noise('brown', 4);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 260;
      const wg = ctx.createGain();
      wg.gain.value = 0.3;
      this.lfo(wg.gain, 0.045, 0.18);
      wind.connect(lp).connect(wg).connect(out);
      wind.start();
      this.live.push(wind);
      // Fire: a warm roar and random pops.
      const fire = this.noise('brown', 2);
      const flp = ctx.createBiquadFilter();
      flp.type = 'lowpass';
      flp.frequency.value = 650;
      const fg = ctx.createGain();
      fg.gain.value = 0.16;
      this.lfo(fg.gain, 0.6, 0.05);
      fire.connect(flp).connect(fg).connect(out);
      fire.start();
      this.live.push(fire);
      const pops = this.noise('white', 1);
      const pbp = ctx.createBiquadFilter();
      pbp.type = 'bandpass';
      pbp.frequency.value = 2600;
      pbp.Q.value = 1.2;
      const pg = ctx.createGain();
      pg.gain.value = 0.0001;
      pops.connect(pbp).connect(pg).connect(out);
      pops.start();
      this.live.push(pops);
      this.every(90, 420, () => {
        const t = ctx.currentTime;
        pg.gain.cancelScheduledValues(t);
        pg.gain.setValueAtTime(0.25 + Math.random() * 0.35, t);
        pg.gain.exponentialRampToValueAtTime(0.0001, t + 0.02 + Math.random() * 0.04);
      });
      // The watch ticking, very quietly.
      this.every(1000, 1000, () => {
        const t = ctx.currentTime;
        const osc = ctx.createOscillator();
        osc.type = 'square';
        osc.frequency.value = 2200;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.05, t + 0.002);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.012);
        osc.connect(g).connect(out);
        osc.start(t);
        osc.stop(t + 0.02);
      });
    } else {
      // Mains hum from the bulb and the fan motor.
      for (const [hz, gain] of [[60, 0.08], [120, 0.05], [180, 0.02]] as Array<[number, number]>) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = hz;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 420;
        const g = ctx.createGain();
        g.gain.value = gain;
        this.lfo(g.gain, 0.3, gain * 0.25);
        osc.connect(lp).connect(g).connect(out);
        osc.start();
        this.live.push(osc);
      }
      // A rumble from somewhere below.
      const rumble = this.noise('brown', 4);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 160;
      const rg = ctx.createGain();
      rg.gain.value = 0.22;
      this.lfo(rg.gain, 0.03, 0.1);
      rumble.connect(lp).connect(rg).connect(out);
      rumble.start();
      this.live.push(rumble);
      // A dripping pipe.
      this.every(2500, 8000, () => {
        const t = ctx.currentTime;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(1500, t);
        osc.frequency.exponentialRampToValueAtTime(520, t + 0.14);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.25, t + 0.005);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
        osc.connect(g).connect(out);
        osc.start(t);
        osc.stop(t + 0.4);
      });
    }
  }
}
