import { describe, expect, it } from 'vitest';
import { validateRoom } from '../src/rules';
import { loadSuiteRooms } from '../src/cli/load';
import { study } from './helpers';

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

describe('room validator', () => {
  it('accepts every room in the repository with no errors', () => {
    for (const { file, room } of loadSuiteRooms()) {
      const result = validateRoom(room);
      expect(result.errors, file).toEqual([]);
    }
  });

  it('rejects things that are not rooms', () => {
    expect(validateRoom(null).errors[0]).toMatch(/expected a JSON object/);
    expect(validateRoom([]).errors[0]).toMatch(/expected a JSON object/);
    expect(validateRoom({}).ok).toBe(false);
  });

  it('names the exact path of a bad reference', () => {
    const r = clone(study());
    r.hotspots[2]!.interactions[0]!.effects!.giveItems = ['no_such_item'];
    const result = validateRoom(r);
    expect(result.ok).toBe(false);
    expect(result.errors).toContain('hotspots[2] (keypad_box).interactions[0].effects.giveItems: unknown item "no_such_item"');
  });

  it('requires flags to be declared', () => {
    const r = clone(study());
    r.hotspots[0]!.interactions[0]!.effects = { setFlags: ['mystery'] };
    const result = validateRoom(r);
    expect(result.errors.some((e) => e.includes('unknown flag "mystery"'))).toBe(true);
  });

  it('checks keypad answers against their length', () => {
    const r = clone(study());
    const keypad = r.hotspots.find((h) => h.id === 'keypad_box')!;
    const enter = keypad.interactions.find((x) => x.kind === 'enter')!;
    if (enter.kind === 'enter') enter.answer = '471';
    const result = validateRoom(r);
    expect(result.errors.some((e) => e.includes('expected 4 digits, got "471"'))).toBe(true);
  });

  it('checks ordering answers against the options', () => {
    const r = clone(study());
    const shelf = r.hotspots.find((h) => h.id === 'bookshelf')!;
    const enter = shelf.interactions.find((x) => x.kind === 'enter')!;
    if (enter.kind === 'enter') enter.answer = 'blue,purple,red,red';
    const errors = validateRoom(r).errors.join('\n');
    expect(errors).toMatch(/"purple" is not one of the options/);
    expect(errors).toMatch(/"red" appears twice/);
  });

  it('rejects duplicate ids, unknown views, unknown kinds, and out-of-range boxes', () => {
    const r = clone(study());
    r.hotspots[1]!.id = r.hotspots[0]!.id;
    r.hotspots[2]!.view = 'attic';
    (r.hotspots[3]!.interactions[0] as { kind: string }).kind = 'kick';
    r.hotspots[4]!.box.x = 120;
    const errors = validateRoom(r).errors.join('\n');
    expect(errors).toMatch(/duplicate hotspot id "sticky_note"/);
    expect(errors).toMatch(/unknown view "attic"/);
    expect(errors).toMatch(/expected one of inspect, take, use, enter, interact, got "kick"/);
    expect(errors).toMatch(/box.x: expected a number from 0 to 100, got 120/);
  });

  it('requires interact and use interactions to change something', () => {
    const r = clone(study());
    const door = r.hotspots.find((h) => h.id === 'exit_door')!;
    delete door.interactions[0]!.effects;
    const errors = validateRoom(r).errors.join('\n');
    expect(errors).toMatch(/"interact" needs at least one effect/);
  });

  it('warns about a goal flag nothing sets', () => {
    const r = clone(study());
    const door = r.hotspots.find((h) => h.id === 'exit_door')!;
    door.interactions[0]!.effects = { removeItems: ['brass_token'] };
    const result = validateRoom(r);
    expect(result.ok).toBe(true);
    expect(result.warnings.some((w) => w.includes('"escaped"') && w.includes('never be won'))).toBe(true);
  });
});
