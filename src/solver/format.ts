import { describeAction, inventory, type Action, type GameState, type RoomFile } from '../rules';
import type { Verdict } from './solver';

export function formatTrace(room: RoomFile, trace: Action[]): string {
  if (trace.length === 0) return '  (no actions)';
  return trace.map((a, i) => `  ${String(i + 1).padStart(2)}. ${describeAction(room, a)}`).join('\n');
}

export function formatState(room: RoomFile, state: GameState): string {
  const name = (id: string) => room.items.find((i) => i.id === id)?.name ?? id;
  const gone = Object.keys(state.items).filter((id) => state.items[id] === 'gone');
  const lines = [
    `  flags:     ${state.flags.length ? state.flags.join(', ') : '(none)'}`,
    `  inventory: ${inventory(state).map(name).join(', ') || '(empty)'}`,
    `  gone:      ${gone.map(name).join(', ') || '(nothing)'}`,
  ];
  return lines.join('\n');
}

export function formatVerdict(room: RoomFile, verdict: Verdict): string {
  const head = `${room.title} (${room.id}): ${verdict.statesExplored} states in ${verdict.elapsedMs.toFixed(0)} ms`;
  switch (verdict.status) {
    case 'ok':
      return [`${head}\nOK: every reachable state can still win.`, `Shortest win (${verdict.shortestWin.length} actions):`, formatTrace(room, verdict.shortestWin)].join('\n');
    case 'softlock':
      return [
        `${head}\nSOFTLOCK: ${verdict.stuckStates} reachable state${verdict.stuckStates === 1 ? '' : 's'} can never win.`,
        `Shortest path to a stuck state (${verdict.trace.length} actions):`,
        formatTrace(room, verdict.trace),
        'Stuck state:',
        formatState(room, verdict.stuckState),
      ].join('\n');
    case 'unsolvable':
      return `${head}\nUNSOLVABLE: the goal cannot be reached from the start at all.`;
    case 'aborted':
      return `${head}\nABORTED: ${verdict.reason}.`;
  }
}
