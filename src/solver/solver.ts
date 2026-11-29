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
import {
  apply,
  availableActions,
  createInitialState,
  isWon,
  stateKey,
  type Action,
  type GameState,
  type RoomFile,
} from '../rules';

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
  const start = from ?? createInitialState(room);

  // Forward breadth-first search. Node i is the i-th state discovered; because
  // BFS discovers states in order of distance, index order is depth order.
  const index = new Map<string, number>();
  const states: GameState[] = [];
  const parent: number[] = [];
  const parentAction: (Action | null)[] = [];
  const successors: number[][] = [];
  const goals: number[] = [];

  const visit = (state: GameState, from: number, via: Action | null): number => {
    const key = stateKey(state);
    let i = index.get(key);
    if (i === undefined) {
      i = states.length;
      index.set(key, i);
      states.push(state);
      parent.push(from);
      parentAction.push(via);
      successors.push([]);
      if (isWon(room, state)) goals.push(i);
    }
    return i;
  };

  visit(start, -1, null);
  for (let i = 0; i < states.length; i++) {
    if (states.length > maxStates) {
      return { status: 'aborted', statesExplored: states.length, elapsedMs: now() - started, reason: `more than ${maxStates} states` };
    }
    const state = states[i]!;
    if (isWon(room, state)) continue; // Winning is terminal.
    for (const action of availableActions(room, state)) {
      const result = apply(room, state, action);
      if (!result.ok) {
        // availableActions only lists actions apply accepts; anything else is a rules bug.
        throw new Error(`rules disagree: availableActions offered an action apply rejected: ${JSON.stringify(action)} (${result.text})`);
      }
      successors[i]!.push(visit(result.state, i, action));
    }
  }

  // Backward reachability from every goal state over reversed edges.
  const predecessors: number[][] = states.map(() => []);
  successors.forEach((list, from) => list.forEach((to) => predecessors[to]!.push(from)));
  const canWin = new Array<boolean>(states.length).fill(false);
  const queue = [...goals];
  for (const g of goals) canWin[g] = true;
  while (queue.length > 0) {
    const i = queue.shift()!;
    for (const p of predecessors[i]!) {
      if (!canWin[p]) {
        canWin[p] = true;
        queue.push(p);
      }
    }
  }

  const elapsedMs = () => now() - started;
  if (!canWin[0]) {
    return { status: 'unsolvable', statesExplored: states.length, elapsedMs: elapsedMs() };
  }

  const pathTo = (i: number): Action[] => {
    const actions: Action[] = [];
    for (let cur = i; parent[cur] !== -1; cur = parent[cur]!) actions.push(parentAction[cur]!);
    return actions.reverse();
  };

  let firstStuck = -1;
  let stuckCount = 0;
  for (let i = 0; i < states.length; i++) {
    if (!canWin[i]) {
      stuckCount++;
      if (firstStuck === -1) firstStuck = i;
    }
  }
  if (firstStuck !== -1) {
    return {
      status: 'softlock',
      statesExplored: states.length,
      elapsedMs: elapsedMs(),
      trace: pathTo(firstStuck),
      stuckState: states[firstStuck]!,
      stuckStates: stuckCount,
    };
  }

  return { status: 'ok', statesExplored: states.length, elapsedMs: elapsedMs(), shortestWin: pathTo(goals[0]!) };
}

function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}
