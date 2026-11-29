/**
 * The point-and-click interface. All game logic goes through the shared rules
 * module: this file only decides what to draw and which Action to send.
 */
import {
  apply,
  availableActions,
  createInitialState,
  hasFlag,
  interactionId,
  inventory,
  isHotspotVisible,
  isWon,
  type Action,
  type EnterInput,
  type GameState,
  type Hotspot,
  type RoomFile,
} from '../rules';
import { formatVerdict, solve } from '../solver';
import { clearSave, readSave, writeSave, type KeyValueStore } from '../save';
import { loadRoomEntries, type RoomEntry } from './rooms';

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing element #${id}`);
  return el as T;
};

const el = {
  roomSelect: $<HTMLSelectElement>('room-select'),
  save: $<HTMLButtonElement>('btn-save'),
  restart: $<HTMLButtonElement>('btn-restart'),
  solve: $<HTMLButtonElement>('btn-solve'),
  saveStatus: $('save-status'),
  viewPrev: $<HTMLButtonElement>('view-prev'),
  viewNext: $<HTMLButtonElement>('view-next'),
  viewName: $('view-name'),
  scene: $('scene'),
  viewTabs: $('view-tabs'),
  inventory: $('inventory'),
  inventoryHint: $('inventory-hint'),
  log: $<HTMLOListElement>('log'),
  actionCount: $('action-count'),
  popover: $('popover'),
  modal: $('modal'),
};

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

interface LogEntry {
  text: string;
  kind: 'ok' | 'reject' | 'info';
}

class Game {
  room: RoomFile;
  state: GameState;
  view: string;
  selectedItem: string | null = null;
  actions = 0;
  logEntries: LogEntry[] = [];

  constructor(room: RoomFile) {
    this.room = room;
    this.state = createInitialState(room);
    this.view = room.start.view;
  }

  /** Resume from the browser save if there is one. Returns true if a save was loaded. */
  resume(): boolean {
    try {
      const save = readSave(storage, this.room.id);
      if (!save) return false;
      this.state = save.state;
      this.view = this.room.views.some((v) => v.id === save.view) ? save.view : this.room.start.view;
      return true;
    } catch (e) {
      console.warn('ignoring unreadable save', e);
      clearSave(storage, this.room.id);
      return false;
    }
  }

  save(): void {
    writeSave(storage, { version: 1, roomId: this.room.id, state: this.state, view: this.view, savedAt: new Date().toISOString() });
  }

  perform(action: Action): boolean {
    const result = apply(this.room, this.state, action);
    if (result.ok) {
      this.state = result.state;
      this.actions++;
      this.log(result.text, 'ok');
      this.save();
      setSaveStatus('Saved');
      if (result.won) showWin(this);
    } else {
      this.log(result.text, 'reject');
    }
    return result.ok;
  }

  log(text: string, kind: LogEntry['kind']): void {
    this.logEntries.unshift({ text, kind });
    if (this.logEntries.length > 60) this.logEntries.length = 60;
  }
}

let game: Game;
let entries: RoomEntry[] = [];

function setSaveStatus(text: string): void {
  el.saveStatus.textContent = text;
  if (text) {
    window.clearTimeout((setSaveStatus as unknown as { t?: number }).t);
    (setSaveStatus as unknown as { t?: number }).t = window.setTimeout(() => (el.saveStatus.textContent = ''), 2500);
  }
}

// ---------------------------------------------------------------------------
// Rendering

function render(): void {
  const { room, state } = game;
  const views = room.views;
  const viewIndex = views.findIndex((v) => v.id === game.view);
  el.viewName.textContent = views[viewIndex]?.name ?? game.view;
  document.title = `${room.title} · Lockstep`;

  // Walls
  el.viewTabs.replaceChildren(
    ...views.map((v) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = v.name;
      b.className = v.id === game.view ? 'active' : '';
      b.addEventListener('click', () => switchView(v.id));
      return b;
    }),
  );

  // Scene
  const dark = room.presentation?.darkUnlessFlag !== undefined && !hasFlag(state, room.presentation.darkUnlessFlag);
  el.scene.classList.toggle('dark', dark);
  el.scene.classList.toggle('won', isWon(room, state));
  const hotspots = room.hotspots.filter((h) => h.view === game.view && isHotspotVisible(state, h));
  el.scene.replaceChildren(
    ...hotspots.map((h) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'hotspot';
      b.style.left = `${h.box.x}%`;
      b.style.top = `${h.box.y}%`;
      b.style.width = `${h.box.w}%`;
      b.style.height = `${h.box.h}%`;
      b.dataset.id = h.id;
      b.setAttribute('aria-label', h.name);
      b.innerHTML = `<span class="hotspot-icon">${h.icon ?? '◻'}</span><span class="hotspot-name">${escapeHtml(h.name)}</span>`;
      b.addEventListener('click', (ev) => {
        ev.stopPropagation();
        onHotspotClick(h, b);
      });
      return b;
    }),
  );
  if (hotspots.length === 0) {
    const p = document.createElement('p');
    p.className = 'scene-empty';
    p.textContent = 'Nothing to see on this wall.';
    el.scene.append(p);
  }

  // Inventory
  const items = inventory(state);
  el.inventoryHint.textContent = game.selectedItem ? `using ${itemName(game.selectedItem)}: click something in the room` : items.length ? 'click an item, then something in the room' : '';
  el.inventory.replaceChildren(
    ...items.map((id) => {
      const item = room.items.find((i) => i.id === id)!;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `item${game.selectedItem === id ? ' selected' : ''}`;
      b.title = item.description ?? item.name;
      b.innerHTML = `<span class="item-icon">${item.icon ?? '▪'}</span><span class="item-name">${escapeHtml(item.name)}</span>`;
      b.addEventListener('click', (ev) => {
        ev.stopPropagation();
        game.selectedItem = game.selectedItem === id ? null : id;
        closePopover();
        render();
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
  el.actionCount.textContent = `${game.actions} action${game.actions === 1 ? '' : 's'}`;
  el.log.replaceChildren(
    ...game.logEntries.map((entry) => {
      const li = document.createElement('li');
      li.className = entry.kind;
      li.textContent = entry.text;
      return li;
    }),
  );
}

function itemName(id: string): string {
  return game.room.items.find((i) => i.id === id)?.name ?? id;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

function switchView(id: string): void {
  game.view = id;
  closePopover();
  game.save();
  render();
}

function stepView(delta: number): void {
  const views = game.room.views;
  const i = views.findIndex((v) => v.id === game.view);
  switchView(views[(i + delta + views.length) % views.length]!.id);
}

// ---------------------------------------------------------------------------
// Interaction

function onHotspotClick(hotspot: Hotspot, anchor: HTMLElement): void {
  if (game.selectedItem) {
    const item = game.selectedItem;
    game.selectedItem = null;
    game.perform({ type: 'use', hotspot: hotspot.id, item });
    render();
    return;
  }
  openActionMenu(hotspot, anchor);
}

function openActionMenu(hotspot: Hotspot, anchor: HTMLElement): void {
  const { room, state } = game;
  const available = availableActions(room, state);
  const buttons: Array<{ label: string; run: () => void }> = [];

  buttons.push({ label: 'Look', run: () => game.perform({ type: 'inspect', hotspot: hotspot.id }) });

  for (const a of available) {
    if (a.type === 'take' && a.hotspot === hotspot.id) {
      buttons.push({ label: `Take ${itemName(a.item).toLowerCase()}`, run: () => game.perform(a) });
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
    buttons.push({ label: x.label, run: () => game.perform({ type: 'interact', hotspot: hotspot.id, interaction: id }) });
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
        render();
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
      display.textContent = value.length ? value.join(' › ') : 'Pick the books in order';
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
    ok.textContent = 'Set the books';
    ok.className = 'accent';
    ok.addEventListener('click', submit);
    row.append(reset, ok);
  }
  card.append(row);

  function submit(): void {
    if (value.length === 0) return;
    const answer = value.join(input.kind === 'digits' ? '' : ',');
    closeModal();
    game.perform({ type: 'enter', hotspot: hotspot.id, answer });
    render();
  }

  openModal(card);
}

function showWin(g: Game): void {
  const card = document.createElement('div');
  card.className = 'card win';
  card.innerHTML = `<h3>You escaped!</h3><p>${escapeHtml(g.room.title)} in ${g.actions} action${g.actions === 1 ? '' : 's'}.</p>`;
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
    }, 20);
  };
  fromStart.addEventListener('click', () => run());
  fromHere.addEventListener('click', () => run(state));
  openModal(card);
  run();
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
}

function restart(): void {
  clearSave(storage, game.room.id);
  startRoom(game.room);
}

function boot(): void {
  const loaded = loadRoomEntries();
  entries = loaded.entries;
  for (const problem of loaded.problems) console.error('room file rejected:', problem);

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
