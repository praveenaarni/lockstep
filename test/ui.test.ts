// @vitest-environment happy-dom
/**
 * Drives the real point-and-click interface in a DOM and checks it against the
 * engine: the shortest win can be clicked through, every visible hotspot's
 * menu offers exactly what availableActions allows, the dead-end banner and
 * guard fire on real softlocks, hints come from the solver, and room files go
 * through the validator.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { availableActions, createInitialState, describeAction, inventory, isHotspotVisible, stateKey, type Action, type GameState, type RoomFile } from '../src/rules';
import { replay } from '../src/harness';
import { exploreGraph, nextStep, solve } from '../src/solver';

const ROOT = join(import.meta.dirname, '..');

beforeAll(async () => {
  const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
  document.body.innerHTML = html.slice(html.indexOf('<body>') + 6, html.indexOf('<script type="module"'));
  await import('../src/web/main');
});

const hook = () => window.lockstep;
const $ = <T extends HTMLElement>(sel: string): T => {
  const e = document.querySelector<T>(sel);
  if (!e) throw new Error(`missing ${sel}`);
  return e;
};
const buttons = (root: ParentNode): HTMLButtonElement[] => [...root.querySelectorAll<HTMLButtonElement>('button')];
const byText = (root: ParentNode, text: string): HTMLButtonElement => {
  const b = buttons(root).find((x) => x.textContent?.trim() === text);
  if (!b) throw new Error(`no button "${text}" among: ${buttons(root).map((x) => x.textContent?.trim()).join(' | ')}`);
  return b;
};
const modal = () => $('#modal');
const popover = () => $('#popover');
const banner = () => $('#banner');
const itemName = (room: RoomFile, id: string) => room.items.find((i) => i.id === id)?.name ?? id;

function showWall(room: RoomFile, hotspotId: string): void {
  const h = room.hotspots.find((x) => x.id === hotspotId)!;
  const view = room.views.find((v) => v.id === h.view)!;
  byText($('#view-tabs'), view.name).click();
}

function openMenu(room: RoomFile, hotspotId: string): string[] {
  showWall(room, hotspotId);
  $(`.hotspot[data-id="${hotspotId}"]`).click();
  expect(popover().hidden).toBe(false);
  return buttons(popover()).map((b) => b.textContent!.trim());
}

function clickAction(room: RoomFile, action: Action): void {
  switch (action.type) {
    case 'inspect':
      openMenu(room, action.hotspot);
      byText(popover(), 'Look').click();
      return;
    case 'take':
      openMenu(room, action.hotspot);
      byText(popover(), `Take ${itemName(room, action.item).toLowerCase()}`).click();
      return;
    case 'interact': {
      openMenu(room, action.hotspot);
      const h = room.hotspots.find((x) => x.id === action.hotspot)!;
      const x = h.interactions.find((i) => i.kind === 'interact' && i.id === action.interaction);
      if (!x || x.kind !== 'interact') throw new Error('no such interaction');
      byText(popover(), x.label).click();
      return;
    }
    case 'use':
      showWall(room, action.hotspot);
      $(`.item[data-item="${action.item}"]`).click();
      $(`.hotspot[data-id="${action.hotspot}"]`).click();
      return;
    case 'enter': {
      const labels = openMenu(room, action.hotspot);
      const label = labels.includes('Enter a code') ? 'Enter a code' : 'Arrange';
      byText(popover(), label).click();
      expect(modal().hidden).toBe(false);
      if (label === 'Enter a code') {
        for (const d of action.answer) byText(modal(), d).click();
        byText(modal(), '✓').click();
      } else {
        for (const part of action.answer.split(',')) byText(modal(), part).click();
        byText(modal(), 'Set them').click();
      }
      return;
    }
  }
}

describe('the interface against the engine', () => {
  it('boots on the study with an empty inventory', () => {
    hook().startRoom('study');
    expect(hook().getRoom().id).toBe('study');
    expect(document.title).toContain('The Locked Study');
    expect($('#inventory').textContent).toContain('Your pockets are empty');
  });

  it('clicks through the shortest win and reaches the win screen with par shown', () => {
    hook().startRoom('study');
    const room = hook().getRoom();
    const verdict = solve(room);
    if (verdict.status !== 'ok') throw new Error('study must be solvable');
    const { states } = replay(room, verdict.shortestWin);
    verdict.shortestWin.forEach((action, i) => {
      clickAction(room, action);
      expect(stateKey(hook().getState()), `after ${describeAction(room, action)}`).toBe(stateKey(states[i + 1]!));
    });
    expect(modal().hidden).toBe(false);
    expect(modal().textContent).toContain('You escaped!');
    expect(modal().textContent).toContain(String(verdict.shortestWin.length));
    expect(modal().textContent).toContain('par');
  });

  it('every visible hotspot menu offers exactly what the engine allows, in every reachable state', () => {
    hook().startRoom('study');
    const room = hook().getRoom();
    const graph = exploreGraph(room);
    let checked = 0;
    for (const state of graph.states) {
      hook().setState(state);
      const allowed = availableActions(room, state);
      // Inventory shows exactly the items the engine says the player holds.
      const shown = [...document.querySelectorAll<HTMLElement>('.item')].map((e) => e.dataset.item).sort();
      expect(shown).toEqual([...inventory(state)].sort());
      for (const h of room.hotspots) {
        if (!isHotspotVisible(state, h)) {
          showWall(room, h.id);
          expect(document.querySelector(`.hotspot[data-id="${h.id}"]`)).toBeNull();
          continue;
        }
        if (allowed.length === 0) break; // won: nothing to offer
        const labels = openMenu(room, h.id).sort();
        const expected = new Set<string>(['Look']);
        for (const a of allowed) {
          if (a.hotspot !== h.id) continue;
          if (a.type === 'take') expected.add(`Take ${itemName(room, a.item).toLowerCase()}`);
        }
        const enter = h.interactions.find((x) => x.kind === 'enter');
        if (enter && enter.kind === 'enter') expected.add(enter.input.kind === 'digits' ? 'Enter a code' : 'Arrange');
        for (const x of h.interactions) if (x.kind === 'interact') expected.add(x.label);
        expect(labels, `${h.id} in state ${stateKey(state)}`).toEqual([...expected].sort());
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(300);
  });

  it('shows the dead-end banner exactly when the solver says the state is lost', () => {
    hook().startRoom('study-broken');
    const room = hook().getRoom();
    expect(banner().hidden).toBe(true);
    const verdict = solve(room);
    if (verdict.status !== 'softlock') throw new Error('broken study must softlock');
    hook().setState(verdict.stuckState);
    expect(banner().hidden).toBe(false);
    expect(banner().textContent).toContain('Dead end');
    hook().setState(createInitialState(room));
    expect(banner().hidden).toBe(true);
  });

  it('with the guard on, the fatal click is intercepted and the state is unchanged until confirmed', () => {
    hook().startRoom('study-broken');
    const room = hook().getRoom();
    const verdict = solve(room);
    if (verdict.status !== 'softlock') throw new Error('broken study must softlock');
    const safe = verdict.trace.slice(0, -1);
    const fatal = verdict.trace.at(-1)!;
    const { final: beforeFatal } = replay(room, safe);
    hook().setState(beforeFatal);
    const guard = $<HTMLInputElement>('#guard-toggle');
    if (!guard.checked) guard.click();
    expect(guard.checked).toBe(true);

    clickAction(room, fatal);
    expect(modal().hidden).toBe(false);
    expect(modal().textContent).toContain('This would trap you');
    expect(stateKey(hook().getState())).toBe(stateKey(beforeFatal));

    byText(modal(), 'Do it anyway').click();
    expect(stateKey(hook().getState())).toBe(stateKey(verdict.stuckState));
    expect(banner().hidden).toBe(false);
    guard.click();
    expect(guard.checked).toBe(false);
  });

  it('hints are the solver’s next move, and admit when none exists', () => {
    hook().startRoom('study');
    const room = hook().getRoom();
    $('#btn-hint').click();
    const first = $('#log li');
    expect(first.classList.contains('hint')).toBe(true);
    expect(first.textContent).toBe(`Hint: ${describeAction(room, nextStep(room, createInitialState(room))!)}.`);
    expect($('#action-count').textContent).toContain('1 hint');

    hook().startRoom('study-broken');
    const broken = hook().getRoom();
    // A room with a softlock somewhere is still winnable from the start: the hint must say so.
    $('#btn-hint').click();
    expect($('#log li').textContent).toMatch(/^Hint: /);
    const v = solve(broken);
    if (v.status !== 'softlock') throw new Error();
    hook().setState(v.stuckState);
    $('#btn-hint').click();
    expect($('#log li').textContent).toMatch(/No hint can help/);
  });

  it('rejects an invalid room file with the validator’s messages and loads a valid one', () => {
    hook().addRoomText('bad.json', '{"version": 1, "id": "bad"}');
    expect(modal().hidden).toBe(false);
    expect(modal().textContent).toContain('bad.json is not a valid room');
    expect(modal().textContent).toContain('views: expected a non-empty array');
    byText(modal(), 'Close').click();

    const workshop = readFileSync(join(ROOT, 'rooms', 'workshop.json'), 'utf8').replace('"id": "workshop"', '"id": "workshop-copy"');
    hook().addRoomText('workshop-copy.json', workshop);
    expect(hook().getRoom().id).toBe('workshop-copy');
    const options = [...document.querySelectorAll<HTMLOptionElement>('#room-select option')].map((o) => o.value);
    expect(options).toContain('workshop-copy');
    expect($('#log').textContent).toContain('Loaded The Shuttered Workshop from workshop-copy.json');
  });

  it('the workshop can also be clicked through to the end', () => {
    hook().startRoom('workshop');
    const room = hook().getRoom();
    const verdict = solve(room);
    if (verdict.status !== 'ok') throw new Error('workshop must be solvable');
    for (const action of verdict.shortestWin) clickAction(room, action);
    expect(modal().textContent).toContain('You escaped!');
  });
});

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
