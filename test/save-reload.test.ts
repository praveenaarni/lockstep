/**
 * Save and reload: scripted action sequences are stopped at random points,
 * saved, and reloaded. The reloaded state must equal the original exactly and
 * the solver must give the same verdict on both.
 */
import { describe, expect, it } from 'vitest';
import { loadSuiteRooms } from '../src/cli/load';
import { apply, availableActions, createInitialState, isWon, stateKey, type GameState } from '../src/rules';
import { clearSave, decodeSave, encodeSave, memoryStore, readSave, writeSave } from '../src/save';
import { solve } from '../src/solver';
import { rng } from './helpers';

const rooms = loadSuiteRooms();

function randomWalk(room: (typeof rooms)[number]['room'], random: () => number, maxSteps: number): GameState {
  let state = createInitialState(room);
  const steps = Math.floor(random() * maxSteps);
  for (let i = 0; i < steps; i++) {
    const options = availableActions(room, state);
    if (options.length === 0) break;
    const action = options[Math.floor(random() * options.length)]!;
    const r = apply(room, state, action);
    if (!r.ok) throw new Error('availableActions offered a rejected action');
    state = r.state;
  }
  return state;
}

describe('save and reload', () => {
  it('round-trips random mid-game states exactly, with the same solver verdict', () => {
    const random = rng(20261128);
    let checked = 0;
    for (const { room } of rooms) {
      for (let i = 0; i < 12; i++) {
        const state = randomWalk(room, random, 14);
        const store = memoryStore();
        const view = room.views[Math.floor(random() * room.views.length)]!.id;
        writeSave(store, { version: 1, roomId: room.id, state, view, savedAt: '2026-11-28T00:00:00.000Z' });
        const loaded = readSave(store, room.id);
        expect(loaded).not.toBeNull();
        expect(loaded!.view).toBe(view);
        expect(loaded!.state).toEqual({ ...state, flags: [...state.flags].sort() });
        expect(stateKey(loaded!.state)).toBe(stateKey(state));

        const before = solve(room, state);
        const after = solve(room, loaded!.state);
        expect(after.status).toBe(before.status);
        if (before.status === 'softlock' && after.status === 'softlock') expect(after.trace).toEqual(before.trace);
        if (before.status === 'ok' && after.status === 'ok') expect(after.shortestWin).toEqual(before.shortestWin);
        checked++;
      }
    }
    expect(checked).toBe(rooms.length * 12);
  });

  it('a reloaded game continues exactly like the original', () => {
    const room = rooms.find((r) => r.id === 'study')!.room;
    const random = rng(7);
    for (let trial = 0; trial < 20; trial++) {
      const original = randomWalk(room, random, 12);
      const reloaded = decodeSave(encodeSave({ version: 1, roomId: room.id, state: original, view: 'desk', savedAt: 'x' })).state;
      let a = original;
      let b = reloaded;
      for (let i = 0; i < 6; i++) {
        const options = availableActions(room, a);
        expect(availableActions(room, b)).toEqual(options);
        if (options.length === 0) break;
        const action = options[Math.floor(random() * options.length)]!;
        const ra = apply(room, a, action);
        const rb = apply(room, b, action);
        expect(rb).toEqual(ra);
        a = ra.state;
        b = rb.state;
      }
      expect(isWon(room, a)).toBe(isWon(room, b));
    }
  });

  it('is independent of key order in the saved JSON', () => {
    const room = rooms.find((r) => r.id === 'study')!.room;
    const state = createInitialState(room);
    const text = encodeSave({ version: 1, roomId: room.id, state, view: 'desk', savedAt: 'x' });
    const shuffled = JSON.parse(text);
    shuffled.state.items = Object.fromEntries(Object.entries(shuffled.state.items).reverse());
    shuffled.state.flags = [...shuffled.state.flags].reverse();
    expect(stateKey(decodeSave(JSON.stringify(shuffled)).state)).toBe(stateKey(state));
  });

  it('rejects corrupt saves and saves for the wrong room', () => {
    expect(() => decodeSave('not json')).toThrow(/not valid JSON/);
    expect(() => decodeSave('{"version":2}')).toThrow(/unsupported save version/);
    expect(() => decodeSave('{"version":1,"roomId":"x","view":"v","savedAt":"t","state":{"flags":[],"items":{"k":"lost"}}}')).toThrow(/bad status/);
    const store = memoryStore();
    writeSave(store, { version: 1, roomId: 'other', state: { flags: [], items: {} }, view: 'v', savedAt: 't' });
    store.setItem('lockstep:save:study', store.getItem('lockstep:save:other')!);
    expect(() => readSave(store, 'study')).toThrow(/belongs to room "other"/);
    clearSave(store, 'study');
    expect(readSave(store, 'study')).toBeNull();
  });

  it('carries presentation stats through a save and rejects malformed ones', () => {
    const room = rooms.find((r) => r.id === 'study')!.room;
    const state = createInitialState(room);
    const text = encodeSave({ version: 1, roomId: room.id, state, view: 'desk', savedAt: 'x', stats: { actions: 7, hints: 2 } });
    expect(decodeSave(text).stats).toEqual({ actions: 7, hints: 2 });
    expect(decodeSave(encodeSave({ version: 1, roomId: room.id, state, view: 'desk', savedAt: 'x' })).stats).toBeUndefined();
    const bad = JSON.parse(text);
    bad.stats = { actions: 'seven' };
    expect(() => decodeSave(JSON.stringify(bad))).toThrow(/stats/);
  });
});
