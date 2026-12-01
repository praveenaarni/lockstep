/**
 * Softlock solver.
 *
 * Explores every game state reachable from the start (or from a given state)
 * using the shared rules module, then checks that the goal is reachable from
 * every one of them. A reachable state from which the goal cannot be reached is
 * a softlock; the solver reports the shortest action sequence that gets there.
 *
 * States are compared by `stateKey`, which ignores everything that cannot
 * change the outcome (the wall being looked at, message history, the order
 * items were collected). That keeps the search small.
 */
import type { Action, GameState, RoomFile } from '../rules';
import { exploreGraph, pathTo, type StateGraph } from './graph';

export type Verdict =
  | {
      status: 'ok';
      statesExplored: number;
      elapsedMs: number;
      /** A shortest sequence of actions that wins the room. */
      shortestWin: Action[];
    }
  | {
      status: 'softlock';
      statesExplored: number;
      elapsedMs: number;
      /** The shortest sequence of actions from the start state to a state that can no longer win. */
      trace: Action[];
      stuckState: GameState;
      /** Number of reachable states that cannot win (including the one reported). */
      stuckStates: number;
    }
  | {
      status: 'unsolvable';
      statesExplored: number;
      elapsedMs: number;
    }
  | {
      status: 'aborted';
      statesExplored: number;
      elapsedMs: number;
      reason: string;
    };

export interface SolveOptions {
  /** Give up after this many states. The default is far above anything a hand-made room produces. */
  maxStates?: number;
}

export function solve(room: RoomFile, from?: GameState, options: SolveOptions = {}): Verdict {
  const started = now();
  const maxStates = options.maxStates ?? 2_000_000;
  let graph: StateGraph;
  try {
    graph = exploreGraph(room, from, maxStates);
  } catch (e) {
    const message = (e as Error).message;
    if (message.startsWith('more than')) {
      return { status: 'aborted', statesExplored: maxStates, elapsedMs: now() - started, reason: message };
    }
    throw e;
  }
  const statesExplored = graph.states.length;
  const elapsedMs = () => now() - started;

  if (!graph.canWin[0]) {
    return { status: 'unsolvable', statesExplored, elapsedMs: elapsedMs() };
  }

  // BFS discovers states in order of distance, so the first dead end in index
  // order is the one with the shortest trace.
  let firstStuck = -1;
  let stuckCount = 0;
  for (let i = 0; i < statesExplored; i++) {
    if (!graph.canWin[i]) {
      stuckCount++;
      if (firstStuck === -1) firstStuck = i;
    }
  }
  if (firstStuck !== -1) {
    return {
      status: 'softlock',
      statesExplored,
      elapsedMs: elapsedMs(),
      trace: pathTo(graph, firstStuck),
      stuckState: graph.states[firstStuck]!,
      stuckStates: stuckCount,
    };
  }
  return { status: 'ok', statesExplored, elapsedMs: elapsedMs(), shortestWin: pathTo(graph, graph.goals[0]!) };
}

/**
 * The next move on a shortest path to the goal, or null if the room can no
 * longer be won from this state. Used for in-game hints.
 */
export function nextStep(room: RoomFile, state: GameState): Action | null {
  // Not solve(): that reports "softlock" whenever any dead end is reachable,
  // which says nothing about whether *this* state can still win.
  const graph = exploreGraph(room, state);
  if (graph.goals.length === 0) return null;
  return pathTo(graph, graph.goals[0]!)[0] ?? null;
}

function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}
