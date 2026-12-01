/**
 * The softlock suite: every room in rooms/tests must get the verdict recorded
 * in rooms/tests/expected.json. Agents may not edit those files.
 */
import { describe, expect, it } from 'vitest';
import { loadExpected, loadSuiteRooms } from '../src/cli/load';
import { nextStep, solve } from '../src/solver';
import { createInitialState } from '../src/rules';

const expected = loadExpected();
const rooms = loadSuiteRooms();

describe('softlock suite', () => {
  it('has the agreed number of rooms', () => {
    expect(rooms.filter((r) => r.group === 'good')).toHaveLength(5);
    expect(rooms.filter((r) => r.group === 'broken')).toHaveLength(10);
    for (const r of rooms) expect(expected[r.id], `no expectation for ${r.id}`).toBeDefined();
    for (const id of Object.keys(expected)) expect(rooms.some((r) => r.id === id), `expectation for unknown room ${id}`).toBe(true);
  });

  for (const { id, room, group } of rooms) {
    it(`${group}: ${id} → ${expected[id]?.verdict}`, () => {
      const want = expected[id]!;
      const verdict = solve(room);
      expect(verdict.status).toBe(want.verdict);
      if (verdict.status === 'softlock' && want.traceLength !== undefined) {
        expect(verdict.trace).toHaveLength(want.traceLength);
      }
    });
  }

  it('flags all 10 broken rooms and passes all 5 good ones', () => {
    const results = rooms.filter((r) => r.group !== 'main').map((r) => ({ r, v: solve(r.room) }));
    const flagged = results.filter(({ v }) => v.status !== 'ok');
    expect(flagged.map(({ r }) => r.group)).toEqual(new Array(10).fill('broken'));
    expect(results.filter(({ v }) => v.status === 'ok').map(({ r }) => r.group)).toEqual(new Array(5).fill('good'));
  });

  it('the broken study room softlocks by using the key on the right cabinet', () => {
    const broken = rooms.find((r) => r.id === 'study-broken')!.room;
    const verdict = solve(broken);
    expect(verdict.status).toBe('softlock');
    if (verdict.status === 'softlock') {
      expect(verdict.trace.at(-1)).toEqual({ type: 'use', hotspot: 'cabinet_b', item: 'cabinet_key' });
      expect(verdict.stuckState.items.cabinet_key).toBe('gone');
      expect(verdict.stuckState.items.gold_token).toBe('world');
    }
  });

  it('the broken study room differs from the real one only in how the key is used', () => {
    const good = JSON.parse(JSON.stringify(rooms.find((r) => r.id === 'study')!.room));
    const broken = JSON.parse(JSON.stringify(rooms.find((r) => r.id === 'study-broken')!.room));
    for (const r of [good, broken]) {
      delete r.id;
      delete r.title;
      delete r.intro;
      delete r.objective;
      for (const h of r.hotspots) for (const x of h.interactions) if (x.kind === 'use' && x.item === 'cabinet_key') {
        delete x.consume;
        delete x.text;
      }
    }
    expect(broken).toEqual(good);
  });

  it('nextStep gives a move from any winnable state, even in a room that has dead ends elsewhere', () => {
    const broken = rooms.find((r) => r.id === 'study-broken')!.room;
    const first = nextStep(broken, createInitialState(broken));
    expect(first).not.toBeNull();
    const verdict = solve(broken);
    if (verdict.status === 'softlock') expect(nextStep(broken, verdict.stuckState)).toBeNull();
  });
});
