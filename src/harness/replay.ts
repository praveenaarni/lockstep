/**
 * Trace replay harness.
 *
 * Replays a solver trace through the real game engine, one action at a time,
 * and checks the result on its own terms: every action must be accepted, and
 * the final state must actually be stuck. "Stuck" is decided here by an
 * exhaustive depth-first search written independently of the solver, so a
 * solver that reports false alarms is caught.
 */
import { apply, availableActions, createInitialState, isWon, stateKey, type Action, type GameState, type RoomFile } from '../rules';

export class ReplayError extends Error {
  constructor(
    public readonly step: number,
    public readonly action: Action,
    public readonly reason: string,
  ) {
    super(`replay failed at step ${step + 1} (${JSON.stringify(action)}): ${reason}`);
  }
}

export interface ReplayResult {
  /** states[0] is the starting state; states[i] is the state after trace[i-1]. */
  states: GameState[];
  final: GameState;
  messages: string[];
}

/** Replay `trace` from `from` (default: the start). Throws ReplayError if the engine rejects any step. */
export function replay(room: RoomFile, trace: Action[], from?: GameState): ReplayResult {
  let state = from ?? createInitialState(room);
  const states = [state];
  const messages: string[] = [];
  trace.forEach((action, step) => {
    const result = apply(room, state, action);
    if (!result.ok) throw new ReplayError(step, action, result.text);
    state = result.state;
    states.push(state);
    messages.push(result.text);
  });
  return { states, final: state, messages };
}

/** Exhaustive depth-first search: can the goal still be reached from `state`? */
export function canReachGoal(room: RoomFile, state: GameState): boolean {
  const seen = new Set<string>([stateKey(state)]);
  const stack = [state];
  while (stack.length > 0) {
    const current = stack.pop()!;
    if (isWon(room, current)) return true;
    for (const action of availableActions(room, current)) {
      const result = apply(room, current, action);
      if (!result.ok) continue;
      const key = stateKey(result.state);
      if (!seen.has(key)) {
        seen.add(key);
        stack.push(result.state);
      }
    }
  }
  return false;
}

export function isStuck(room: RoomFile, state: GameState): boolean {
  return !isWon(room, state) && !canReachGoal(room, state);
}
