/**
 * The point-and-click interface. All game logic goes through the shared rules
 * module: this file only decides what to draw and which Action to send. The
 * solver is used in play for hints, for the dead-end guard, and for the state
 * graph in the solver panel.
 */
import {
  apply,
  availableActions,
  createInitialState,
  describeAction,
  hasFlag,
  interactionId,
  inventory,
  isHotspotVisible,
  isWon,
  stateKey,
  validateRoom,
  type Action,
  type EnterInput,
  type GameState,
  type Hotspot,
  type RoomFile,
} from '../rules';
import { exploreGraph, formatVerdict, graphToSvg, nextStep, solve } from '../solver';
import { canReachGoal } from '../harness';
import { clearSave, readSave, writeSave, type KeyValueStore, type SaveStats } from '../save';
import { loadRoomEntries, readCustomRooms, writeCustomRooms, type RoomEntry } from './rooms';
import { Ambience, Ambient, Camera, Critters, Dust, Lightning, PageLight, Sfx, Torch, flickerOff, flyTo, makeDraggable, pulse, shake, slideIn, swingOpen } from './fx';
import { renderBody, renderDecor, renderMap, renderSketch, shadowFor, wallpaperFor, type Palette } from './art';
import { Pendulum, Spring, clamp, ticker, type Body } from './physics';

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing element #${id}`);
  return el as T;
};

const el = {
  roomSelect: $<HTMLSelectElement>('room-select'),
  help: $<HTMLButtonElement>('btn-help'),
  hint: $<HTMLButtonElement>('btn-hint'),
  progress: $('progress'),
  objective: $('objective'),
  guard: $<HTMLInputElement>('guard-toggle'),
  load: $<HTMLButtonElement>('btn-load'),
  roomFile: $<HTMLInputElement>('room-file'),
  save: $<HTMLButtonElement>('btn-save'),
  restart: $<HTMLButtonElement>('btn-restart'),
  solve: $<HTMLButtonElement>('btn-solve'),
  sound: $<HTMLButtonElement>('btn-sound'),
  saveStatus: $('save-status'),
  banner: $('banner'),
  viewPrev: $<HTMLButtonElement>('view-prev'),
  viewNext: $<HTMLButtonElement>('view-next'),
  viewName: $('view-name'),
  scene: $('scene'),
  room3d: $('room3d'),
  sceneBg: $('scene-bg'),
  objects: $('scene-objects'),
  decor: $('scene-decor'),
  critters: $<HTMLCanvasElement>('scene-critters'),
  flash: $('scene-flash'),
  dark: $('scene-dark'),
  dust: $<HTMLCanvasElement>('scene-dust'),
  viewTabs: $('view-tabs'),
  inventory: $('inventory'),
  inventoryHint: $('inventory-hint'),
  log: $<HTMLOListElement>('log'),
  logPanel: $('log-panel'),
  logTitle: $('log-title'),
  ambient: $<HTMLCanvasElement>('ambient'),
  pageLight: $('page-light'),
  title: $('title'),
  enter: $<HTMLButtonElement>('btn-enter'),
  watchSwing: $('watch-swing'),
  frontispiece: $('frontispiece'),
  actionCount: $('action-count'),
  popover: $('popover'),
  modal: $('modal'),
};

const GUARD_KEY = 'lockstep:guard';
const GUIDE_KEY = 'lockstep:guide-seen';

const storage: KeyValueStore = (() => {
  try {
    const probe = '__lockstep_probe__';
    window.localStorage.setItem(probe, '1');
    window.localStorage.removeItem(probe);
    return window.localStorage;
  } catch {
    const memory = new Map<string, string>();
    return { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => void memory.set(k, v), removeItem: (k) => void memory.delete(k) };
  }
})();

const sfx = new Sfx(storage);
const dust = new Dust(el.dust);
const critters = new Critters(el.critters);
const ambient = new Ambient(el.ambient);
ambient.target = () => el.scene.getBoundingClientRect();
const pageLight = new PageLight(el.pageLight);
const ambience = new Ambience();
const ENTERED_KEY = 'lockstep:entered';
/** Where the floor begins, as a percentage of the scene height; matches .floor-plane in the stylesheet. */
const FLOOR_TOP = 74;
const lightning = new Lightning(el.flash, () => sfx.thunder());
/** Where the brightest light in the current wall is, in scene percent, for the moths. */
let roomLight: { x: number; y: number } | null = null;
let wasDark: boolean | null = null;
let animateNext = false;

// ---------------------------------------------------------------------------
// Moving parts. Springs and pendulums live here across renders, keyed by
// hotspot and part, and are re-pointed at the fresh DOM node each render.

type PartKind = 'leaf' | 'lid' | 'lever' | 'grille' | 'tray' | 'pendulum' | 'hang' | 'bulb';
interface Part {
  node: HTMLElement | SVGElement | null;
  spring?: Spring;
  pend?: Pendulum;
}
const parts = new Map<string, Part>();

function partTransform(kind: PartKind, surface: string | undefined, x: number): string {
  switch (kind) {
    case 'leaf':
      return `perspective(700px) rotateY(${(-x * (surface === 'door' ? 98 : 82)).toFixed(2)}deg)`;
    case 'lid':
      return `perspective(500px) rotateX(${(x * 105).toFixed(2)}deg)`;
    case 'lever':
      return `rotate(${((1 - x) * 38).toFixed(2)}deg)`;
    case 'grille':
      return `perspective(500px) rotateX(${(-x * 78).toFixed(2)}deg)`;
    case 'tray':
      return `translateY(${(x * 58).toFixed(2)}%)`;
    case 'pendulum':
    case 'hang':
    case 'bulb':
      return `rotate(${((x * 180) / Math.PI).toFixed(3)}deg)`;
  }
}

function bindPart(id: string, kind: PartKind, surface: string | undefined, node: HTMLElement | SVGElement, target?: number): void {
  const key = `${id}:${kind}`;
  let part = parts.get(key);
  if (!part) {
    part = { node };
    if (kind === 'pendulum') part.pend = new Pendulum(22, 0.35);
    else if (kind === 'hang') part.pend = new Pendulum(40, 1.6);
    else if (kind === 'bulb') part.pend = new Pendulum(12, 0.5);
    else {
      const s = new Spring(0, kind === 'tray' ? 120 : 90, kind === 'leaf' ? 9 : 11);
      s.snap(animateNext ? 1 - (target ?? 0) : (target ?? 0));
      part.spring = s;
    }
    const p = part;
    const body: Body = {
      step: (dt) => (p.spring ?? p.pend)!.step(dt),
      apply: () => {
        if (!p.node) return;
        const x = p.spring ? p.spring.x : p.pend!.theta;
        (p.node as HTMLElement).style.transform = partTransform(kind, surface, x);
      },
      settled: () => (p.spring ?? p.pend)!.settled(),
    };
    parts.set(key, part);
    ticker.add(body);
  }
  part.node = node;
  if (part.spring && target !== undefined) {
    part.spring.target = target;
    ticker.wake();
  }
  const x = part.spring ? part.spring.x : part.pend!.theta;
  (node as HTMLElement).style.transform = partTransform(kind, surface, x);
}

/** Turning to a new wall jostles whatever hangs from the ceiling there. */
function jostleDecor(strength = 0.5): void {
  for (const [key, part] of parts) {
    if (key.endsWith(':bulb') && part.pend) {
      part.pend.kick((Math.random() > 0.5 ? 1 : -1) * strength * (0.6 + Math.random()));
      ticker.wake();
    }
  }
}

/** A click on a clock or a hanging frame sets it swinging. */
function nudge(hotspotId: string, strength = 1): void {
  for (const kind of ['pendulum', 'hang'] as const) {
    const part = parts.get(`${hotspotId}:${kind}`);
    if (part?.pend) {
      part.pend.kick((Math.random() > 0.5 ? 1 : -1) * (kind === 'pendulum' ? 2.2 : 0.9) * strength);
      ticker.wake();
    }
  }
}

/** Light each object by its distance from the torch beam while the room is dark. */
function lightByTorch(x: number, y: number): void {
  for (const node of el.objects.querySelectorAll<HTMLElement>('.hotspot')) {
    const cx = Number(node.dataset.cx);
    const cy = Number(node.dataset.cy);
    const d = Math.hypot((cx - x) * 1.33, cy - y);
    node.style.setProperty('--lit', clamp(1 - d / 34, 0, 1).toFixed(3));
  }
}

interface LogEntry {
  text: string;
  kind: 'ok' | 'reject' | 'info' | 'hint';
  /** Wall-clock time of the entry, for the margin stamp. */
  at: Date;
  /** Running action number, or 0 for notes that are not actions. */
  n: number;
  /** What sort of thing happened, for the glyph in the margin. */
  glyph: string;
  /** Set once the ink-in animation has played, so re-renders do not replay it. */
  inked?: boolean;
}

const GLYPHS: Record<Action['type'], string> = { inspect: '👁', take: '✋', use: '🔧', enter: '🔢', interact: '⚙' };

class Game {
  room: RoomFile;
  state: GameState;
  view: string;
  selectedItem: string | null = null;
  stats: SaveStats = { actions: 0, hints: 0, visited: [], seen: [] };
  /** Walls the log has already nudged the player toward. */
  private nudged = new Set<string>();
  logEntries: LogEntry[] = [];
  /** Shortest possible win from the start; shown as "par" on the win screen. */
  par: number | null;

  constructor(room: RoomFile) {
    this.room = room;
    this.state = createInitialState(room);
    this.view = room.start.view;
    this.stats.visited = [room.start.view];
    const verdict = solve(room);
    this.par = verdict.status === 'ok' ? verdict.shortestWin.length : null;
  }

  /** Remember that the player has looked at this wall. */
  visit(view: string): void {
    this.stats.visited ??= [];
    if (!this.stats.visited.includes(view)) this.stats.visited.push(view);
  }

  /** Remember that the player has examined or used this object. */
  notice(hotspot: string): void {
    this.stats.seen ??= [];
    if (!this.stats.seen.includes(hotspot)) this.stats.seen.push(hotspot);
  }

  /** Walls the player has never turned to. */
  unvisited(): string[] {
    return this.room.views.map((v) => v.id).filter((id) => !(this.stats.visited ?? []).includes(id));
  }

  /** A gentle pointer when the player keeps working one wall. Logged at most once per wall. */
  maybeNudge(): void {
    if (this.stats.actions === 0 || this.stats.actions % 5 !== 0) return;
    const next = this.unvisited().find((id) => !this.nudged.has(id));
    if (!next) return;
    this.nudged.add(next);
    const name = this.room.views.find((v) => v.id === next)?.name ?? next;
    this.log(`You haven\u2019t looked at the ${name} yet. Use the arrows or the tabs under the room to turn around.`, 'info', '🧭');
  }

  /** Resume from the browser save if there is one. Returns true if a save was loaded. */
  resume(): boolean {
    try {
      const save = readSave(storage, this.room.id);
      if (!save) return false;
      this.state = save.state;
      this.view = this.room.views.some((v) => v.id === save.view) ? save.view : this.room.start.view;
      if (save.stats) this.stats = { visited: [], seen: [], ...save.stats };
      this.visit(this.view);
      return true;
    } catch (e) {
      console.warn('ignoring unreadable save', e);
      clearSave(storage, this.room.id);
      return false;
    }
  }

  save(): void {
    writeSave(storage, {
      version: 1,
      roomId: this.room.id,
      state: this.state,
      view: this.view,
      savedAt: new Date().toISOString(),
      stats: { ...this.stats },
    });
  }

  /** True when no sequence of actions can win from the current state. */
  isDeadEnd(): boolean {
    return !isWon(this.room, this.state) && !canReachGoal(this.room, this.state);
  }

  /** Would this action turn a winnable position into a dead end? */
  wouldDeadEnd(action: Action): boolean {
    const result = apply(this.room, this.state, action);
    if (!result.ok || result.won) return false;
    return canReachGoal(this.room, this.state) && !canReachGoal(this.room, result.state);
  }

  perform(action: Action): boolean {
    const result = apply(this.room, this.state, action);
    this.notice(action.hotspot);
    if (result.ok) {
      this.state = result.state;
      this.stats.actions++;
      this.log(result.text, 'ok', result.won ? '🚪' : GLYPHS[action.type], this.stats.actions);
      if (!result.won) this.maybeNudge();
      this.save();
      setSaveStatus('Saved');
      if (result.won) showWin(this);
    } else {
      this.log(result.text, 'reject', '✖');
      this.save();
    }
    return result.ok;
  }

  hint(): void {
    if (isWon(this.room, this.state)) {
      this.log('You already escaped.', 'hint');
      return;
    }
    const step = nextStep(this.room, this.state);
    if (!step) {
      this.log('No hint can help: the room can no longer be won from here. Restart, or run the solver to see why.', 'hint');
      return;
    }
    this.stats.hints++;
    this.save();
    this.log(`Hint: ${describeAction(this.room, step)}.`, 'hint');
  }

  log(text: string, kind: LogEntry['kind'], glyph = kind === 'hint' ? '💡' : kind === 'reject' ? '✖' : '✎', n = 0): void {
    this.logEntries.unshift({ text, kind, at: new Date(), n, glyph });
    if (this.logEntries.length > 60) this.logEntries.length = 60;
  }
}

let game: Game;
let entries: RoomEntry[] = [];
const torch = new Torch(el.scene, el.dark);
let torchPos = { x: 50, y: 50 };

function setSaveStatus(text: string): void {
  el.saveStatus.textContent = text;
  if (text) {
    window.clearTimeout((setSaveStatus as unknown as { t?: number }).t);
    (setSaveStatus as unknown as { t?: number }).t = window.setTimeout(() => (el.saveStatus.textContent = ''), 2500);
  }
}

function guardEnabled(): boolean {
  return storage.getItem(GUARD_KEY) === '1';
}

// ---------------------------------------------------------------------------
// Rendering

function render(): void {
  const { room, state } = game;
  const views = room.views;
  const viewIndex = views.findIndex((v) => v.id === game.view);
  el.viewName.textContent = views[viewIndex]?.name ?? game.view;
  document.title = `${room.title} · Lockstep`;
  el.guard.checked = guardEnabled();

  // Dead-end banner
  const dead = game.isDeadEnd();
  el.banner.hidden = !dead;
  if (dead) {
    el.banner.replaceChildren();
    const strong = document.createElement('strong');
    strong.textContent = 'Dead end.';
    const text = document.createElement('span');
    text.textContent = ' No sequence of actions can open the door from here. This room has a softlock, and you just found it.';
    const why = document.createElement('button');
    why.type = 'button';
    why.textContent = 'Show me why';
    why.addEventListener('click', showSolver);
    const again = document.createElement('button');
    again.type = 'button';
    again.className = 'accent';
    again.textContent = 'Restart';
    again.addEventListener('click', restart);
    el.banner.append(strong, text, why, again);
  }

  // Walls
  el.viewTabs.replaceChildren(
    ...views.map((v) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = v.name;
      b.className = v.id === game.view ? 'active' : '';
      b.addEventListener('click', () => switchView(v.id, views.indexOf(v) >= viewIndex ? 1 : -1));
      return b;
    }),
  );

  // Scene: palette, lighting, then the objects on this wall
  const pal = room.presentation?.palette ?? {};
  const palette: Palette = { wall: pal.wall ?? '#4a3523', floor: pal.floor ?? '#2a1d12', trim: pal.trim ?? '#6b4e31', accent: pal.accent ?? '#e0a458' };
  el.scene.style.setProperty('--wall', palette.wall);
  el.scene.style.setProperty('--floor', palette.floor);
  el.scene.style.setProperty('--trim', palette.trim);
  el.scene.style.setProperty('--room-accent', palette.accent);
  el.scene.dataset.wallpaper = room.presentation?.wallpaper ?? 'panels';
  el.scene.style.setProperty('--wallpaper', wallpaperFor(room.presentation?.wallpaper, palette) || 'none');
  const darkFlag = room.presentation?.darkUnlessFlag;
  const dark = darkFlag !== undefined && !hasFlag(state, darkFlag);
  if (wasDark === true && !dark) flickerOff(el.dark);
  wasDark = dark;
  el.scene.classList.toggle('dark', dark);
  torch.setEnabled(dark);
  el.scene.classList.toggle('won', isWon(room, state));
  if (dark || document.hidden) dust.stop();
  else dust.start();
  // Scenery for this wall
  const decorList = views[viewIndex]?.decor ?? [];
  roomLight = null;
  el.decor.replaceChildren(
    ...decorList.map((d, i) => {
      const wrap = document.createElement('div');
      wrap.className = 'decor-slot';
      wrap.style.cssText = `position:absolute;left:${d.box.x}%;top:${d.box.y}%;width:${d.box.w}%;height:${d.box.h}%;pointer-events:none;`;
      wrap.innerHTML = renderDecor(d, palette);
      const inner = wrap.firstElementChild as HTMLElement | null;
      if (inner) inner.style.cssText += 'position:absolute;inset:0;';
      const part = wrap.querySelector<HTMLElement>('[data-part="bulb"]');
      if (part) bindPart(`decor:${game.view}:${i}`, 'bulb', undefined, part);
      if ((d.kind === 'candelabra' || d.kind === 'bulb') && !roomLight) roomLight = { x: d.box.x + d.box.w / 2, y: d.box.y + d.box.h * (d.kind === 'bulb' ? 0.8 : 0.3) };
      if (d.kind === 'fireplace' && !roomLight) roomLight = { x: d.box.x + d.box.w / 2, y: d.box.y + d.box.h * 0.6 };
      return wrap;
    }),
  );
  const windowDecor = decorList.find((d) => d.kind === 'window');
  lightning.setEnabled(windowDecor !== undefined);
  el.scene.classList.toggle('has-window', windowDecor !== undefined);
  if (windowDecor) {
    el.scene.style.setProperty('--win-x', `${windowDecor.box.x + windowDecor.box.w / 2}%`);
    el.scene.style.setProperty('--win-y', `${windowDecor.box.y + windowDecor.box.h / 2}%`);
  }
  const kind = room.presentation?.critters ?? 'none';
  critters.light = () => (el.scene.classList.contains('dark') ? torchPos : (roomLight ?? { x: 50, y: 12 }));
  critters.setKind(document.hidden ? 'none' : kind);

  const hotspots = room.hotspots.filter((h) => h.view === game.view && isHotspotVisible(state, h));
  el.objects.replaceChildren(
    ...hotspots.map((h) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `hotspot surface-${h.surface ?? 'none'}`;
      b.style.left = `${h.box.x}%`;
      b.style.top = `${h.box.y}%`;
      b.style.width = `${h.box.w}%`;
      b.style.height = `${h.box.h}%`;
      b.dataset.id = h.id;
      b.dataset.cx = String(h.box.x + h.box.w / 2);
      b.dataset.cy = String(h.box.y + h.box.h / 2);
      b.setAttribute('aria-label', h.name);
      const open = h.stateFlag ? hasFlag(state, h.stateFlag) : false;
      const sh = shadowFor(h.box.x + h.box.w / 2, h.box.y + h.box.h / 2);
      b.style.setProperty('--sx', `${sh.dx.toFixed(1)}px`);
      b.style.setProperty('--sy', `${sh.dy.toFixed(1)}px`);
      // The floor plane starts at 74% and leans toward the viewer; anything drawn
      // below that line must come forward further than the plane does there.
      const bottom = h.box.y + h.box.h;
      if (bottom > FLOOR_TOP) b.style.setProperty('--lift', `${Math.min(240, (bottom - FLOOR_TOP) * 12 + 20)}px`);
      if (open) b.classList.add('open');
      b.innerHTML = `<span class="hotspot-body">${renderBody(h, open, palette)}</span><span class="hotspot-name">${escapeHtml(h.name)}</span>`;
      const body = b.querySelector<HTMLElement>('.hotspot-body')!;
      for (const node of b.querySelectorAll<HTMLElement>('[data-part]')) {
        const kind = node.dataset.part as PartKind;
        bindPart(h.id, kind, h.surface, node, kind === 'pendulum' ? undefined : open ? 1 : 0);
      }
      if (h.surface === 'frame') bindPart(h.id, 'hang', h.surface, body);
      b.addEventListener('click', (ev) => {
        ev.stopPropagation();
        onHotspotClick(h, b);
      });
      return b;
    }),
  );
  animateNext = false;
  if (dark) lightByTorch(torchPos.x, torchPos.y);
  if (hotspots.length === 0) {
    const p = document.createElement('p');
    p.className = 'scene-empty';
    p.textContent = 'Nothing to see on this wall.';
    el.objects.append(p);
  }
  el.scene.classList.toggle('holding', game.selectedItem !== null);

  // Inventory
  const items = inventory(state);
  el.inventoryHint.textContent = game.selectedItem ? `using ${itemName(game.selectedItem)}: click something in the room` : items.length ? 'click an item, then something in the room' : '';
  el.inventory.replaceChildren(
    ...items.map((id) => {
      const item = room.items.find((i) => i.id === id)!;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `item${game.selectedItem === id ? ' selected' : ''}`;
      b.dataset.item = id;
      b.title = item.description ?? item.name;
      b.innerHTML = `<span class="item-icon">${item.icon ?? '▪'}</span><span class="item-name">${escapeHtml(item.name)}</span>`;
      b.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (b.dataset.dragging) return;
        sfx.click();
        game.selectedItem = game.selectedItem === id ? null : id;
        closePopover();
        render();
      });
      makeDraggable(b, item.icon ?? '▪', (hotspotId) => {
        game.selectedItem = null;
        const anchor = document.querySelector<HTMLElement>(`.hotspot[data-id="${hotspotId}"]`);
        attempt({ type: 'use', hotspot: hotspotId, item: id }, anchor ?? undefined);
      });
      return b;
    }),
  );
  if (items.length === 0) {
    const p = document.createElement('p');
    p.className = 'empty';
    p.textContent = 'Your pockets are empty.';
    el.inventory.append(p);
  }

  // Log
  const n = game.stats.actions;
  el.actionCount.textContent = `${n} action${n === 1 ? '' : 's'}${game.stats.hints ? `, ${game.stats.hints} hint${game.stats.hints === 1 ? '' : 's'}` : ''}`;
  const style = room.presentation?.logStyle ?? 'journal';
  el.logPanel.classList.toggle('journal', style === 'journal');
  el.logPanel.classList.toggle('clipboard', style === 'clipboard');
  el.logTitle.textContent = style === 'clipboard' ? 'Work order' : 'Case notes';
  el.objective.textContent = room.objective ? `Objective: ${room.objective}` : '';
  el.objective.hidden = !room.objective;

  // Progress under the wall tabs: which walls you have seen, and how much you have examined.
  const visited = game.stats.visited ?? [];
  const seenCount = room.hotspots.filter((h) => (game.stats.seen ?? []).includes(h.id)).length;
  el.progress.replaceChildren();
  const dots = document.createElement('span');
  dots.className = 'dots';
  for (const v of views) {
    const d = document.createElement('i');
    d.className = visited.includes(v.id) ? 'seen' : '';
    d.title = `${v.name}${visited.includes(v.id) ? '' : ' (not yet visited)'}`;
    dots.append(d);
  }
  const text = document.createElement('span');
  const left = game.unvisited().length;
  text.textContent = left > 0 ? `${views.length - left} of ${views.length} walls seen, ${seenCount} of ${room.hotspots.length} things examined. Turn around to find the rest.` : `All ${views.length} walls seen, ${seenCount} of ${room.hotspots.length} things examined.`;
  el.progress.append(dots, text);
  const two = (v: number) => String(v).padStart(2, '0');
  el.log.replaceChildren(
    ...game.logEntries.map((entry, i) => {
      const li = document.createElement('li');
      li.className = entry.kind;
      if (i === 0 && !entry.inked) {
        li.classList.add('fresh');
        entry.inked = true;
      }
      li.dataset.stamp = `${two(entry.at.getHours())}:${two(entry.at.getMinutes())}`;
      li.dataset.glyph = entry.glyph;
      if (entry.n) li.dataset.n = `#${entry.n}`;
      li.textContent = entry.text;
      return li;
    }),
  );
  document.body.style.setProperty('--room-accent', palette.accent);
  document.body.dataset.theme = room.presentation?.critters === 'flies' ? 'workshop' : 'study';
  ambient.setTheme(palette.accent, room.presentation?.critters === 'flies' ? 'wisps' : 'embers');
  pageLight.tint = room.presentation?.critters === 'flies' ? { r: 200, g: 220, b: 255 } : { r: 255, g: 190, b: 110 };
  const theme: 'study' | 'workshop' = room.presentation?.critters === 'flies' ? 'workshop' : 'study';
  ambience.setTheme(theme);
  el.frontispiece.innerHTML =
    `<div class="map">${renderMap(views, visited, game.view)}</div>` +
    `<div class="sketch">${renderSketch(theme)}</div>`;
  if (document.hidden) ambient.stop();
  else ambient.start();
}

function itemName(id: string): string {
  return game.room.items.find((i) => i.id === id)?.name ?? id;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

function switchView(id: string, direction: 1 | -1 = 1): void {
  if (id === game.view) return;
  game.view = id;
  game.visit(id);
  closePopover();
  game.save();
  render();
  slideIn(el.objects, direction);
  slideIn(el.decor, direction);
  jostleDecor(0.5);
  const watch = parts.get('watch:hang');
  if (watch?.pend) {
    watch.pend.kick(direction * 1.1);
    ticker.wake();
  }
}

function stepView(delta: number): void {
  const views = game.room.views;
  const i = views.findIndex((v) => v.id === game.view);
  switchView(views[(i + delta + views.length) % views.length]!.id, delta > 0 ? 1 : -1);
}

// ---------------------------------------------------------------------------
// Interaction

/** Run an action, asking first if the guard is on and the move would be fatal. */
function attempt(action: Action, anchor?: HTMLElement): void {
  if (guardEnabled() && game.wouldDeadEnd(action)) {
    sfx.trap();
    confirmDeadEnd(action, anchor);
    return;
  }
  const from = anchor?.getBoundingClientRect();
  const wasWon = isWon(game.room, game.state);
  const ok = game.perform(action);
  animateNext = ok;
  feedback(action, ok, anchor, from);
  nudge(action.hotspot, ok ? 1 : 0.6);
  render();
  if (!wasWon && isWon(game.room, game.state)) {
    const door = document.querySelector<HTMLElement>(`.hotspot[data-id="${action.hotspot}"]`);
    if (door && !door.querySelector('[data-part="leaf"]')) swingOpen(door);
    sfx.win();
  }
}

/** Motion and sound for the outcome of an action. Purely cosmetic. */
function feedback(action: Action, ok: boolean, anchor: HTMLElement | undefined, from: DOMRect | undefined): void {
  if (!ok) {
    if (anchor) shake(anchor);
    sfx.reject();
    return;
  }
  switch (action.type) {
    case 'take':
      if (from) flyTo(from, game.room.items.find((i) => i.id === action.item)?.icon ?? '▪', el.inventory);
      sfx.take();
      break;
    case 'enter':
      if (anchor) pulse(anchor);
      sfx.unlock();
      break;
    case 'use':
    case 'interact':
      if (anchor) pulse(anchor);
      sfx.success();
      break;
    case 'inspect':
      sfx.click();
      break;
  }
}

function confirmDeadEnd(action: Action, anchor?: HTMLElement): void {
  const card = document.createElement('div');
  card.className = 'card';
  const h = document.createElement('h3');
  h.textContent = 'This would trap you';
  const p = document.createElement('p');
  p.textContent = `If you ${describeAction(game.room, action).toLowerCase()}, no sequence of actions can win the room afterwards. The solver checked every one.`;
  const row = document.createElement('div');
  row.className = 'row';
  const back = document.createElement('button');
  back.type = 'button';
  back.className = 'accent';
  back.textContent = 'Don’t do it';
  back.addEventListener('click', closeModal);
  const go = document.createElement('button');
  go.type = 'button';
  go.textContent = 'Do it anyway';
  go.addEventListener('click', () => {
    closeModal();
    const from = anchor?.getBoundingClientRect();
    const ok = game.perform(action);
    animateNext = ok;
    feedback(action, ok, anchor, from);
    render();
  });
  row.append(back, go);
  card.append(h, p, row);
  openModal(card);
}

function onHotspotClick(hotspot: Hotspot, anchor: HTMLElement): void {
  if (game.selectedItem) {
    const item = game.selectedItem;
    game.selectedItem = null;
    attempt({ type: 'use', hotspot: hotspot.id, item }, anchor);
    return;
  }
  sfx.click();
  openActionMenu(hotspot, anchor);
}

function openActionMenu(hotspot: Hotspot, anchor: HTMLElement): void {
  const { room, state } = game;
  const available = availableActions(room, state);
  const buttons: Array<{ label: string; run: () => void }> = [];

  buttons.push({ label: 'Look', run: () => attempt({ type: 'inspect', hotspot: hotspot.id }, anchor) });

  for (const a of available) {
    if (a.type === 'take' && a.hotspot === hotspot.id) {
      buttons.push({ label: `Take ${itemName(a.item).toLowerCase()}`, run: () => attempt(a, anchor) });
    }
  }

  const enter = hotspot.interactions.find((x) => x.kind === 'enter');
  if (enter && enter.kind === 'enter') {
    buttons.push({
      label: enter.input.kind === 'digits' ? 'Enter a code' : 'Arrange',
      run: () => openEnterModal(hotspot, enter.input),
    });
  }

  const seen = new Set<string>();
  hotspot.interactions.forEach((x, index) => {
    if (x.kind !== 'interact') return;
    const id = interactionId(x, index);
    if (seen.has(id)) return;
    seen.add(id);
    buttons.push({ label: x.label, run: () => attempt({ type: 'interact', hotspot: hotspot.id, interaction: id }, anchor) });
  });

  el.popover.replaceChildren(
    ...buttons.map(({ label, run }) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.addEventListener('click', (ev) => {
        ev.stopPropagation();
        closePopover();
        run();
      });
      return b;
    }),
  );
  const title = document.createElement('div');
  title.className = 'popover-title';
  title.textContent = hotspot.name;
  el.popover.prepend(title);
  el.popover.hidden = false;

  const sceneRect = el.scene.getBoundingClientRect();
  const rect = anchor.getBoundingClientRect();
  const popRect = el.popover.getBoundingClientRect();
  let left = rect.left + rect.width / 2 - popRect.width / 2;
  left = Math.max(sceneRect.left + 4, Math.min(left, sceneRect.right - popRect.width - 4));
  let top = rect.bottom + 6;
  if (top + popRect.height > sceneRect.bottom) top = rect.top - popRect.height - 6;
  el.popover.style.left = `${left + window.scrollX}px`;
  el.popover.style.top = `${top + window.scrollY}px`;
}

function closePopover(): void {
  el.popover.hidden = true;
}

function openModal(content: HTMLElement): void {
  el.modal.replaceChildren(content);
  el.modal.hidden = false;
  const first = content.querySelector<HTMLElement>('button, input');
  first?.focus();
}

function closeModal(): void {
  el.modal.hidden = true;
  el.modal.replaceChildren();
}

function openEnterModal(hotspot: Hotspot, input: EnterInput): void {
  const card = document.createElement('div');
  card.className = 'card';
  card.dataset.enter = hotspot.id;
  const h = document.createElement('h3');
  h.textContent = hotspot.name;
  card.append(h);

  const display = document.createElement('div');
  display.className = input.kind === 'order' ? 'display order' : 'display';
  card.append(display);

  let value: string[] = [];
  const refresh = () => {
    if (input.kind === 'digits') {
      display.textContent = value.join('').padEnd(input.length, '·');
    } else {
      display.textContent = value.length ? value.join(' › ') : 'Pick them in order';
    }
  };
  refresh();

  const pad = document.createElement('div');
  pad.className = input.kind === 'digits' ? 'keypad' : 'options';
  if (input.kind === 'digits') {
    for (const d of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', '✓']) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = d;
      if (d === '✓') b.className = 'accent';
      b.addEventListener('click', () => {
        sfx.click();
        if (d === '⌫') value.pop();
        else if (d === '✓') submit();
        else if (value.length < input.length) value.push(d);
        refresh();
      });
      pad.append(b);
    }
  } else {
    for (const option of input.options) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = option;
      b.className = `swatch swatch-${option.toLowerCase()}`;
      b.addEventListener('click', () => {
        if (value.includes(option)) value = value.filter((v) => v !== option);
        else value.push(option);
        refresh();
      });
      pad.append(b);
    }
  }
  card.append(pad);

  const row = document.createElement('div');
  row.className = 'row';
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.textContent = 'Cancel';
  cancel.addEventListener('click', closeModal);
  row.append(cancel);
  if (input.kind === 'order') {
    const reset = document.createElement('button');
    reset.type = 'button';
    reset.textContent = 'Reset';
    reset.addEventListener('click', () => {
      value = [];
      refresh();
    });
    const ok = document.createElement('button');
    ok.type = 'button';
    ok.textContent = 'Set them';
    ok.className = 'accent';
    ok.addEventListener('click', submit);
    row.append(reset, ok);
  }
  card.append(row);

  function submit(): void {
    if (value.length === 0) return;
    const answer = value.join(input.kind === 'digits' ? '' : ',');
    closeModal();
    const anchor = document.querySelector<HTMLElement>(`.hotspot[data-id="${hotspot.id}"]`) ?? undefined;
    attempt({ type: 'enter', hotspot: hotspot.id, answer }, anchor);
  }

  openModal(card);
}

function showWin(g: Game): void {
  const card = document.createElement('div');
  card.className = 'card win';
  const h = document.createElement('h3');
  h.textContent = 'You escaped!';
  const p = document.createElement('p');
  p.textContent = g.room.title;
  const stats = document.createElement('div');
  stats.className = 'stat-row';
  const stat = (value: string, label: string) => {
    const d = document.createElement('div');
    d.className = 'stat';
    const b = document.createElement('b');
    b.textContent = value;
    const s = document.createElement('span');
    s.textContent = label;
    d.append(b, s);
    return d;
  };
  stats.append(stat(String(g.stats.actions), 'actions'));
  if (g.par !== null) stats.append(stat(String(g.par), 'par (shortest possible)'));
  stats.append(stat(String(g.stats.hints), 'hints'));
  const row = document.createElement('div');
  row.className = 'row';
  const again = document.createElement('button');
  again.type = 'button';
  again.className = 'accent';
  again.textContent = 'Play again';
  again.addEventListener('click', () => {
    closeModal();
    restart();
  });
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = 'Look around';
  close.addEventListener('click', closeModal);
  row.append(again, close);
  card.append(h, p, stats, row);
  openModal(card);
}

function showGuide(): void {
  const room = game.room;
  const card = document.createElement('div');
  card.className = 'card guide';
  const h = document.createElement('h3');
  h.textContent = `How to play ${room.title}`;
  card.append(h);
  if (room.intro) {
    const intro = document.createElement('p');
    intro.className = 'intro';
    intro.textContent = room.intro;
    card.append(intro);
  }
  const steps: Array<[string, string]> = [
    ['Turn around.', `This room has ${room.views.length} walls: ${room.views.map((v) => v.name).join(', ')}. Use the ‹ › arrows, the tabs under the room, or the arrow keys. Clues and objects are spread across all of them, so look at every wall before you decide anything.`],
    ['Click anything that looks like a thing.', 'Each object gives you a small menu: Look, Take when something can be picked up, and special actions such as Enter a code or Flip the breaker. Looking is free and often reveals a clue.'],
    ['Use what you carry.', 'Items go into your pockets on the right. Click one to pick it up, then click the object to use it on, or drag it straight onto the object. If it does not belong there the object shakes and the notes say why.'],
    ['Read the room.', 'Every code and order is written somewhere in the room: notes, scratches, paintings. Nothing is random, and you can always reach the clue before you need it.'],
    ['Stuck? Ask for a hint.', 'Hint gives the solver’s next move on a shortest path. Hints are counted on the win screen beside par, the fewest moves possible.'],
    ['You cannot get permanently stuck here.', 'A solver has checked every reachable state of this room. Run solver shows the proof and a map of all of them. The deliberately broken copy of the study shows what a dead end looks like, and Warn before dead ends makes the game stop you first.'],
    ['Your progress is saved after every move.', 'Close the tab and come back later. Restart wipes the save for this room.'],
  ];
  const list = document.createElement('ol');
  list.className = 'steps';
  for (const [title, body] of steps) {
    const li = document.createElement('li');
    const b = document.createElement('b');
    b.textContent = title;
    const span = document.createElement('span');
    span.textContent = ` ${body}`;
    li.append(b, span);
    list.append(li);
  }
  card.append(list);
  if (room.objective) {
    const goal = document.createElement('p');
    goal.className = 'goal';
    goal.textContent = `Your objective: ${room.objective}`;
    card.append(goal);
  }
  const row = document.createElement('div');
  row.className = 'row';
  const go = document.createElement('button');
  go.type = 'button';
  go.className = 'accent';
  go.textContent = 'Start looking around';
  go.addEventListener('click', closeModal);
  row.append(go);
  card.append(row);
  openModal(card);
}

function showSolver(): void {
  const { room, state } = game;
  const card = document.createElement('div');
  card.className = 'card solver';
  const h = document.createElement('h3');
  h.textContent = `Solver: ${room.title}`;
  card.append(h);

  const pre = document.createElement('pre');
  pre.textContent = 'Exploring every reachable state…';
  card.append(pre);

  const graphBox = document.createElement('div');
  graphBox.className = 'graph';
  card.append(graphBox);

  const row = document.createElement('div');
  row.className = 'row';
  const fromStart = document.createElement('button');
  fromStart.type = 'button';
  fromStart.textContent = 'From the start';
  fromStart.className = 'accent';
  const fromHere = document.createElement('button');
  fromHere.type = 'button';
  fromHere.textContent = 'From where I am now';
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = 'Close';
  close.addEventListener('click', closeModal);
  row.append(fromStart, fromHere, close);
  card.append(row);

  const run = (from?: GameState) => {
    pre.textContent = 'Exploring every reachable state…';
    pre.className = '';
    window.setTimeout(() => {
      const verdict = solve(room, from);
      pre.textContent = formatVerdict(room, verdict);
      pre.className = verdict.status;
      try {
        const graph = exploreGraph(room, from);
        const here = graph.keys.indexOf(stateKey(state));
        graphBox.innerHTML = graphToSvg(room, graph, { current: here >= 0 ? here : undefined });
      } catch {
        graphBox.replaceChildren();
      }
    }, 20);
  };
  fromStart.addEventListener('click', () => run());
  fromHere.addEventListener('click', () => run(state));
  openModal(card);
  run();
}

// ---------------------------------------------------------------------------
// Loading rooms from a file

function showRoomErrors(name: string, errors: string[]): void {
  const card = document.createElement('div');
  card.className = 'card solver';
  const h = document.createElement('h3');
  h.textContent = `${name} is not a valid room`;
  const list = document.createElement('ul');
  list.className = 'errors';
  for (const e of errors) {
    const li = document.createElement('li');
    li.textContent = e;
    list.append(li);
  }
  const row = document.createElement('div');
  row.className = 'row';
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'accent';
  close.textContent = 'Close';
  close.addEventListener('click', closeModal);
  row.append(close);
  card.append(h, list, row);
  openModal(card);
}

function addCustomRoom(name: string, text: string): void {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (e) {
    showRoomErrors(name, [`not valid JSON: ${(e as Error).message}`]);
    return;
  }
  const result = validateRoom(data);
  if (!result.ok) {
    showRoomErrors(name, result.errors);
    return;
  }
  const room = data as RoomFile;
  const others = readCustomRooms(storage).filter((r) => r.id !== room.id);
  writeCustomRooms(storage, [...others, room]);
  entries = entries.filter((e) => !(e.group === 'Loaded from file' && e.room.id === room.id));
  entries.push({ room, path: `custom:${room.id}`, group: 'Loaded from file' });
  rebuildRoomPicker();
  el.roomSelect.value = room.id;
  clearSave(storage, room.id);
  startRoom(room);
  if (result.warnings.length) game.log(`Validator warnings: ${result.warnings.join(' · ')}`, 'info');
  game.log(`Loaded ${room.title} from ${name}. ${room.hotspots.length} hotspots, ${room.items.length} items.`, 'info');
  render();
}

function rebuildRoomPicker(): void {
  el.roomSelect.replaceChildren();
  const groups = new Map<string, HTMLOptGroupElement>();
  for (const entry of entries) {
    let group = groups.get(entry.group);
    if (!group) {
      group = document.createElement('optgroup');
      group.label = entry.group;
      groups.set(entry.group, group);
      el.roomSelect.append(group);
    }
    const opt = document.createElement('option');
    opt.value = entry.room.id;
    opt.textContent = entry.room.title;
    group.append(opt);
  }
}

// ---------------------------------------------------------------------------
// Room switching and boot

function startRoom(room: RoomFile): void {
  game = new Game(room);
  const resumed = game.resume();
  if (resumed) {
    game.log(`Resumed your saved game in ${room.title}.`, 'info');
  } else if (room.intro) {
    game.log(room.intro, 'info');
  }
  closePopover();
  closeModal();
  render();
  if (!resumed && el.title.hidden) playEntry();
}

let entryTimer = 0;
/** A new game opens in the dark: a match strikes, the light comes up, and the camera looks around before handing over. */
function playEntry(): void {
  window.clearTimeout(entryTimer);
  el.scene.classList.remove('entering');
  void el.scene.offsetWidth;
  el.scene.classList.add('entering');
  window.setTimeout(() => sfx.match(), 850);
  entryTimer = window.setTimeout(() => el.scene.classList.remove('entering'), 4900);
}

/** The pocket watch in the top bar keeps real time and swings when you turn. */
function startWatch(): void {
  const hh = document.getElementById('hand-h');
  const mm = document.getElementById('hand-m');
  const ss = document.getElementById('hand-s');
  if (!hh || !mm || !ss) return;
  const set = () => {
    const d = new Date();
    const s = d.getSeconds();
    const m = d.getMinutes() + s / 60;
    const h = (d.getHours() % 12) + m / 60;
    hh.setAttribute('transform', `rotate(${(h * 30).toFixed(1)} 20 26)`);
    mm.setAttribute('transform', `rotate(${(m * 6).toFixed(1)} 20 26)`);
    ss.setAttribute('transform', `rotate(${s * 6} 20 26)`);
  };
  set();
  window.setInterval(set, 1000);
  bindPart('watch', 'hang', undefined, el.watchSwing);
}

function showTitle(): void {
  el.title.hidden = false;
  const go = () => {
    if (el.title.classList.contains('opening')) return;
    el.title.classList.add('opening');
    sessionStorage.setItem(ENTERED_KEY, '1');
    ambience.start();
    sfx.unlock();
    window.setTimeout(() => el.title.classList.add('leaving'), 1100);
    window.setTimeout(() => {
      el.title.hidden = true;
      el.title.classList.remove('opening', 'leaving');
      if (game && game.stats.actions === 0) playEntry();
    }, 2300);
  };
  el.enter.addEventListener('click', go);
  document.getElementById('title-door')?.addEventListener('click', go);
}

function restart(): void {
  clearSave(storage, game.room.id);
  startRoom(game.room);
}

/** Styles cannot reach inside <use> copies, so the manor is inlined wherever it appears. */
function inlineManor(): void {
  const symbol = document.getElementById('manor');
  if (!symbol) return;
  for (const use of document.querySelectorAll('use[href="#manor"]')) {
    const svg = use.closest('svg');
    if (!svg) continue;
    svg.setAttribute('viewBox', symbol.getAttribute('viewBox') ?? '0 0 1600 300');
    svg.innerHTML = symbol.innerHTML;
  }
}

function boot(): void {
  inlineManor();
  const loaded = loadRoomEntries(storage);
  entries = loaded.entries;
  for (const problem of loaded.problems) console.error('room file rejected:', problem);
  rebuildRoomPicker();

  const requested = new URLSearchParams(location.search).get('room');
  const initial = entries.find((e) => e.room.id === requested) ?? entries.find((e) => e.room.id === 'study') ?? entries[0];
  if (!initial) {
    el.scene.textContent = 'No valid rooms found in rooms/.';
    return;
  }
  el.roomSelect.value = initial.room.id;
  startRoom(initial.room);

  el.roomSelect.addEventListener('change', () => {
    const entry = entries.find((e) => e.room.id === el.roomSelect.value);
    if (!entry) return;
    const url = new URL(location.href);
    url.searchParams.set('room', entry.room.id);
    history.replaceState(null, '', url);
    startRoom(entry.room);
  });
  el.hint.addEventListener('click', () => {
    game.hint();
    sfx.hint();
    render();
  });
  el.help.addEventListener('click', showGuide);
  startWatch();
  let entered = false;
  try {
    entered = sessionStorage.getItem(ENTERED_KEY) === '1';
  } catch {
    entered = true;
  }
  if (!entered) showTitle();
  else if (storage.getItem(GUIDE_KEY) !== '1') {
    storage.setItem(GUIDE_KEY, '1');
    showGuide();
  }
  // Browsers only allow sound after a gesture: the first click or key anywhere starts the ambience.
  const unlock = () => {
    if (sfx.enabled) ambience.start();
    document.removeEventListener('pointerdown', unlock);
    document.removeEventListener('keydown', unlock);
  };
  document.addEventListener('pointerdown', unlock);
  document.addEventListener('keydown', unlock);
  el.sound.textContent = sfx.enabled ? '🔊' : '🔇';
  ambience.setMuted(!sfx.enabled);
  el.sound.addEventListener('click', () => {
    const on = sfx.toggle();
    el.sound.textContent = on ? '🔊' : '🔇';
    ambience.setMuted(!on);
    if (on) ambience.start();
    sfx.click();
  });
  new Camera(
    el.scene,
    [
      { el: el.sceneBg, depth: 0.35 },
      { el: el.decor, depth: 0.6 },
      { el: el.objects, depth: 1 },
    ],
    el.room3d,
  );
  torch.onMove = (x, y) => {
    torchPos = { x, y };
    if (el.scene.classList.contains('dark')) lightByTorch(x, y);
  };
  window.addEventListener('resize', () => {
    dust.resize();
    critters.resize();
    ambient.resize();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      dust.stop();
      critters.setKind('none');
      ambient.stop();
    } else render();
  });
  el.guard.addEventListener('change', () => {
    storage.setItem(GUARD_KEY, el.guard.checked ? '1' : '0');
    game.log(el.guard.checked ? 'Dead-end warnings on: the solver checks every move before it happens.' : 'Dead-end warnings off.', 'info');
    render();
  });
  el.load.addEventListener('click', () => el.roomFile.click());
  el.roomFile.addEventListener('change', () => {
    const file = el.roomFile.files?.[0];
    if (!file) return;
    file.text().then((text) => addCustomRoom(file.name, text));
    el.roomFile.value = '';
  });
  el.save.addEventListener('click', () => {
    game.save();
    setSaveStatus(`Saved at ${new Date().toLocaleTimeString()}`);
  });
  el.restart.addEventListener('click', restart);
  el.solve.addEventListener('click', showSolver);
  el.viewPrev.addEventListener('click', () => stepView(-1));
  el.viewNext.addEventListener('click', () => stepView(1));
  document.addEventListener('click', closePopover);
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') {
      closePopover();
      closeModal();
      game.selectedItem = null;
      render();
    } else if (!el.modal.hidden) {
      return;
    } else if (ev.key === 'ArrowLeft') stepView(-1);
    else if (ev.key === 'ArrowRight') stepView(1);
  });
  el.modal.addEventListener('click', (ev) => {
    if (ev.target === el.modal) closeModal();
  });
}

boot();

/**
 * Test hook. The DOM test in test/ui.test.ts drives the real interface and
 * uses this to read and set the game state between clicks. Not part of the
 * game.
 */
declare global {
  interface Window {
    lockstep: {
      getRoom(): RoomFile;
      getState(): GameState;
      setState(state: GameState): void;
      startRoom(id: string): void;
      addRoomText(name: string, text: string): void;
    };
  }
}
window.lockstep = {
  getRoom: () => game.room,
  getState: () => game.state,
  setState: (state) => {
    game.state = state;
    game.selectedItem = null;
    closePopover();
    closeModal();
    render();
  },
  startRoom: (id) => {
    const entry = entries.find((e) => e.room.id === id);
    if (!entry) throw new Error(`no room ${id}`);
    clearSave(storage, id);
    el.roomSelect.value = id;
    startRoom(entry.room);
  },
  addRoomText: addCustomRoom,
};
