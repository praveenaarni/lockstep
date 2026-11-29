/**
 * Trace replay: every softlock trace the solver prints is replayed through the
 * real engine and must end in a state the harness independently finds stuck.
 * Every winning path it prints must actually win.
 */
import { describe, expect, it } from 'vitest';
import { loadSuiteRooms } from '../src/cli/load';
import { canReachGoal, isStuck, replay, ReplayError } from '../src/harness';
import { createInitialState, isWon } from '../src/rules';
import { solve } from '../src/solver';

const rooms = loadSuiteRooms();

describe('trace replay', () => {
  for (const { id, room } of rooms) {
    const verdict = solve(room);
    if (verdict.status === 'softlock') {
      it(`${id}: the reported trace replays and really is stuck`, () => {
        const { final, states } = replay(room, verdict.trace);
        expect(states).toHaveLength(verdict.trace.length + 1);
        expect(isStuck(room, final)).toBe(true);
        // Every state before the last one must still have been winnable, or the trace is not shortest.
        for (const s of states.slice(0, -1)) expect(canReachGoal(room, s)).toBe(true);
      });
    } else if (verdict.status === 'ok') {
      it(`${id}: the shortest win replays to a won state`, () => {
        const { final } = replay(room, verdict.shortestWin);
        expect(isWon(room, final)).toBe(true);
      });
    } else {
      it(`${id}: unsolvable means stuck from the start`, () => {
        expect(isStuck(room, createInitialState(room))).toBe(true);
      });
    }
  }

  it('reports the step at which a bogus trace fails', () => {
    const room = rooms.find((r) => r.id === 'study')!.room;
    expect(() => replay(room, [{ type: 'take', hotspot: 'clock', item: 'fuse' }])).toThrowError(ReplayError);
    try {
      replay(room, [{ type: 'inspect', hotspot: 'sticky_note' }, { type: 'use', hotspot: 'fuse_box', item: 'fuse' }]);
    } catch (e) {
      expect(e).toBeInstanceOf(ReplayError);
      expect((e as ReplayError).step).toBe(1);
      expect((e as ReplayError).reason).toBe("You don't have that.");
    }
  });
});
