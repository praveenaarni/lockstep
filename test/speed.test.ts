/**
 * Solver speed: the proposal's budget is 10 seconds for the full six-puzzle
 * room on a laptop. The assertion is loose on purpose; the printed number is
 * what to watch from week to week.
 */
import { describe, expect, it } from 'vitest';
import { solve } from '../src/solver';
import { study } from './helpers';

describe('solver speed', () => {
  it('solves the full room in under 10 seconds', () => {
    const room = study();
    const verdict = solve(room);
    console.log(`study: ${verdict.statesExplored} states in ${verdict.elapsedMs.toFixed(1)} ms`);
    expect(verdict.status).toBe('ok');
    expect(verdict.elapsedMs).toBeLessThan(10_000);
  });
});
