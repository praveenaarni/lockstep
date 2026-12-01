/**
 * The explored state graph, and a picture of it.
 *
 * `exploreGraph` is the breadth-first search the solver runs, exposed so the
 * game can draw it: every reachable state as a node, every action as an edge,
 * with dead ends, the goal and the player's current state marked.
 */
import { apply, availableActions, createInitialState, isWon, stateKey, type Action, type GameState, type RoomFile } from '../rules';

export interface StateGraph {
  states: GameState[];
  keys: string[];
  depth: number[];
  parent: number[];
  parentAction: (Action | null)[];
  edges: Array<{ from: number; to: number; action: Action }>;
  canWin: boolean[];
  goals: number[];
}

export function exploreGraph(room: RoomFile, from?: GameState, maxStates = 2_000_000): StateGraph {
  const start = from ?? createInitialState(room);
  const index = new Map<string, number>();
  const states: GameState[] = [];
  const keys: string[] = [];
  const depth: number[] = [];
  const parent: number[] = [];
  const parentAction: (Action | null)[] = [];
  const edges: StateGraph['edges'] = [];
  const goals: number[] = [];

  const visit = (state: GameState, fromIndex: number, via: Action | null): number => {
    const key = stateKey(state);
    let i = index.get(key);
    if (i === undefined) {
      i = states.length;
      index.set(key, i);
      states.push(state);
      keys.push(key);
      depth.push(fromIndex === -1 ? 0 : depth[fromIndex]! + 1);
      parent.push(fromIndex);
      parentAction.push(via);
      if (isWon(room, state)) goals.push(i);
    }
    return i;
  };

  visit(start, -1, null);
  for (let i = 0; i < states.length; i++) {
    if (states.length > maxStates) throw new Error(`more than ${maxStates} states`);
    const state = states[i]!;
    if (isWon(room, state)) continue;
    for (const action of availableActions(room, state)) {
      const result = apply(room, state, action);
      if (!result.ok) {
        throw new Error(`rules disagree: availableActions offered an action apply rejected: ${JSON.stringify(action)} (${result.text})`);
      }
      edges.push({ from: i, to: visit(result.state, i, action), action });
    }
  }

  const predecessors: number[][] = states.map(() => []);
  for (const e of edges) predecessors[e.to]!.push(e.from);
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
  return { states, keys, depth, parent, parentAction, edges, canWin, goals };
}

export function pathTo(graph: StateGraph, i: number): Action[] {
  const actions: Action[] = [];
  for (let cur = i; graph.parent[cur] !== -1; cur = graph.parent[cur]!) actions.push(graph.parentAction[cur]!);
  return actions.reverse();
}

export interface GraphSvgOptions {
  /** Index of the state to highlight as "you are here". */
  current?: number;
  width?: number;
  height?: number;
  title?: string;
}

/**
 * Draw the graph as an SVG string. States are laid out in columns by distance
 * from the start, so time runs left to right. Dead ends are red, the goal is
 * green, the current state is amber, the rest are grey.
 */
export function graphToSvg(room: RoomFile, graph: StateGraph, options: GraphSvgOptions = {}): string {
  const width = options.width ?? 900;
  const height = options.height ?? 360;
  const pad = 28;
  const maxDepth = Math.max(0, ...graph.depth);
  const byDepth: number[][] = Array.from({ length: maxDepth + 1 }, () => []);
  graph.depth.forEach((d, i) => byDepth[d]!.push(i));
  const colW = maxDepth === 0 ? 0 : (width - 2 * pad) / maxDepth;
  const tallest = Math.max(1, ...byDepth.map((c) => c.length));
  const r = Math.max(2.5, Math.min(7, (height - 2 * pad) / tallest / 2.6));

  const pos: Array<[number, number]> = [];
  byDepth.forEach((column, d) => {
    const step = column.length === 1 ? 0 : (height - 2 * pad) / (column.length - 1);
    column.forEach((i, k) => {
      const y = column.length === 1 ? height / 2 : pad + k * step;
      pos[i] = [pad + d * colW, y];
    });
  });

  const color = (i: number) => {
    if (i === options.current) return '#e0a458';
    if (graph.goals.includes(i)) return '#5cb85c';
    if (!graph.canWin[i]) return '#d9534f';
    return '#8a8f98';
  };
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  const label = (i: number) => {
    const s = graph.states[i]!;
    const inv = Object.keys(s.items).filter((id) => s.items[id] === 'inventory').map((id) => room.items.find((x) => x.id === id)?.name ?? id);
    return `#${i} depth ${graph.depth[i]}${graph.canWin[i] ? '' : ' (dead end)'}\nflags: ${s.flags.join(', ') || 'none'}\ninventory: ${inv.join(', ') || 'empty'}`;
  };

  const lines = graph.edges
    .map((e) => {
      const [x1, y1] = pos[e.from]!;
      const [x2, y2] = pos[e.to]!;
      const bad = !graph.canWin[e.to] && graph.canWin[e.from];
      return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${bad ? '#d9534f' : '#4a4f58'}" stroke-opacity="${bad ? 0.9 : 0.45}" stroke-width="${bad ? 1.6 : 0.8}"/>`;
    })
    .join('');
  const dots = graph.states
    .map((_, i) => {
      const [x, y] = pos[i]!;
      const rr = i === options.current ? r * 1.8 : graph.goals.includes(i) ? r * 1.5 : r;
      return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${rr.toFixed(1)}" fill="${color(i)}"><title>${esc(label(i))}</title></circle>`;
    })
    .join('');
  const dead = graph.canWin.filter((w) => !w).length;
  const caption = options.title ?? `${room.title}: ${graph.states.length} states, ${graph.edges.length} actions, ${dead} dead end${dead === 1 ? '' : 's'}`;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height + 24}" width="${width}" height="${height + 24}" role="img" aria-label="${esc(caption)}">` +
    `<rect width="100%" height="100%" fill="#15120f"/>` +
    `<g>${lines}</g><g>${dots}</g>` +
    `<text x="${pad}" y="${height + 14}" fill="#a89a88" font-family="system-ui, sans-serif" font-size="12">${esc(caption)}  ·  grey: can still win, red: dead end, green: escaped, amber: you</text>` +
    `</svg>`
  );
}
