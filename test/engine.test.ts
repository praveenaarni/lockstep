import { describe, expect, it } from 'vitest';
import { apply, availableActions, createInitialState, inventory, isWon, stateKey, type Action, type GameState } from '../src/rules';
import { study } from './helpers';

const room = study();

function run(state: GameState, ...actions: Action[]): GameState {
  for (const a of actions) {
    const r = apply(room, state, a);
    if (!r.ok) throw new Error(`rejected ${JSON.stringify(a)}: ${r.text}`);
    state = r.state;
  }
  return state;
}

const take = (hotspot: string, item: string): Action => ({ type: 'take', hotspot, item });
const use = (hotspot: string, item: string): Action => ({ type: 'use', hotspot, item });
const inspect = (hotspot: string): Action => ({ type: 'inspect', hotspot });
const enter = (hotspot: string, answer: string): Action => ({ type: 'enter', hotspot, answer });
const interact = (hotspot: string, interaction: string): Action => ({ type: 'interact', hotspot, interaction });

describe('engine: the full room', () => {
  it('can be played through to the end along the intended path', () => {
    let s = createInitialState(room);
    s = run(s, inspect('sticky_note'), inspect('rug'), enter('keypad_box', '4719'));
    expect(inventory(s)).toContain('brass_token');

    s = run(s, take('top_shelf', 'cipher_card'), use('desk_scratches', 'cipher_card'), take('clock', 'fuse'));
    s = run(s, use('fuse_box', 'fuse'), interact('fuse_box', 'breaker'));
    expect(s.flags).toContain('lights_on');
    expect(s.items.fuse).toBe('gone');

    s = run(s, inspect('painting'), enter('bookshelf', 'blue,yellow,red,green'));
    s = run(s, take('hidden_drawer', 'silver_token'), take('hidden_drawer', 'cabinet_key'));
    s = run(s, use('cabinet_a', 'cabinet_key'), take('cabinet_a', 'gold_token'));
    expect(s.items.cabinet_key).toBe('inventory');

    s = run(s, interact('exit_door', 'insert_tokens'));
    expect(isWon(room, s)).toBe(true);
    expect(availableActions(room, s)).toEqual([]);
  });

  it('rejects a wrong keypad code without changing state', () => {
    const s = createInitialState(room);
    const r = apply(room, s, enter('keypad_box', '0000'));
    expect(r.ok).toBe(false);
    expect(r.text).toBe('The keypad buzzes. Wrong code.');
    expect(stateKey(r.state)).toBe(stateKey(s));
  });

  it('accepts a correct guess even before the clues were read (fair play is the solver’s rule, not the game’s)', () => {
    const r = apply(room, createInitialState(room), enter('keypad_box', '4719'));
    expect(r.ok).toBe(true);
    expect(inventory(r.state)).toContain('brass_token');
  });

  it('rejects an item used on the wrong thing', () => {
    let s = createInitialState(room);
    s = run(s, take('top_shelf', 'cipher_card'), use('desk_scratches', 'cipher_card'), take('clock', 'fuse'));
    const r = apply(room, s, use('keypad_box', 'fuse'));
    expect(r.ok).toBe(false);
    expect(r.text).toBe("You can't use the fuse there.");
    expect(r.state.items.fuse).toBe('inventory');
  });

  it('rejects using an item the player does not have', () => {
    const r = apply(room, createInitialState(room), use('fuse_box', 'fuse'));
    expect(r.ok).toBe(false);
    expect(r.text).toBe("You don't have that.");
  });

  it('rejects the final door until all three tokens are held', () => {
    let s = createInitialState(room);
    s = run(s, inspect('sticky_note'), inspect('rug'), enter('keypad_box', '4719'));
    const r = apply(room, s, interact('exit_door', 'insert_tokens'));
    expect(r.ok).toBe(false);
    expect(r.text).toMatch(/don't have three tokens yet/);
    expect(r.state.flags).not.toContain('escaped');
  });

  it('rejects an interaction whose requirement fails, with its own message', () => {
    const r = apply(room, createInitialState(room), interact('fuse_box', 'breaker'));
    expect(r.ok).toBe(false);
    expect(r.text).toMatch(/fuse slots is empty/);
  });

  it('does not list hidden hotspots or ungated takes', () => {
    const s = createInitialState(room);
    const actions = availableActions(room, s);
    expect(actions.some((a) => a.hotspot === 'hidden_drawer')).toBe(false);
    expect(actions.some((a) => a.type === 'take' && a.item === 'fuse')).toBe(false);
    const r = apply(room, s, take('hidden_drawer', 'silver_token'));
    expect(r.ok).toBe(false);
  });

  it('only offers a code once every clue has been seen', () => {
    let s = createInitialState(room);
    expect(availableActions(room, s).some((a) => a.type === 'enter' && a.hotspot === 'keypad_box')).toBe(false);
    s = run(s, inspect('sticky_note'));
    expect(availableActions(room, s).some((a) => a.type === 'enter' && a.hotspot === 'keypad_box')).toBe(false);
    s = run(s, inspect('rug'));
    expect(availableActions(room, s)).toContainEqual(enter('keypad_box', '4719'));
  });

  it('inspecting shows the first description whose condition holds', () => {
    const dark = apply(room, createInitialState(room), inspect('painting'));
    expect(dark.ok && dark.text).toMatch(/gloom/);
    expect(dark.state.flags).not.toContain('knows_book_order');
    let s = createInitialState(room);
    s = run(s, take('top_shelf', 'cipher_card'), use('desk_scratches', 'cipher_card'), take('clock', 'fuse'), use('fuse_box', 'fuse'), interact('fuse_box', 'breaker'));
    const lit = apply(room, s, inspect('painting'));
    expect(lit.ok && lit.text).toMatch(/blue, yellow, red, green/);
    expect(lit.state.flags).toContain('knows_book_order');
  });

  it('never consumes an item on something that is already done', () => {
    let s = createInitialState(room);
    s = run(s, take('top_shelf', 'cipher_card'), use('desk_scratches', 'cipher_card'), take('clock', 'fuse'), use('fuse_box', 'fuse'));
    // A second fuse would be refused rather than eaten; simulate by giving the player one back.
    const again = apply(room, { ...s, items: { ...s.items, fuse: 'inventory' } }, use('fuse_box', 'fuse'));
    expect(again.ok).toBe(false);
    expect(again.state.items.fuse).toBe('inventory');
  });

  it('every action availableActions lists is accepted by apply, from every reachable state', () => {
    const seen = new Set<string>();
    const stack = [createInitialState(room)];
    while (stack.length) {
      const s = stack.pop()!;
      for (const a of availableActions(room, s)) {
        const r = apply(room, s, a);
        expect(r.ok, JSON.stringify(a)).toBe(true);
        if (r.ok && !seen.has(stateKey(r.state))) {
          seen.add(stateKey(r.state));
          stack.push(r.state);
        }
      }
    }
    expect(seen.size).toBeGreaterThan(50);
  });

  it('state keys ignore collection order', () => {
    const a = run(createInitialState(room), inspect('sticky_note'), inspect('rug'));
    const b = run(createInitialState(room), inspect('rug'), inspect('sticky_note'));
    expect(stateKey(a)).toBe(stateKey(b));
  });
});
