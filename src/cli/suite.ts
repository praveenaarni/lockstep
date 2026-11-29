/**
 * Usage: npm run suite
 * Runs the solver on every room in the softlock suite, compares the verdicts
 * with rooms/tests/expected.json, and replays every softlock trace through the
 * engine. This is the same check the tests run, in table form.
 */
import { describeAction } from '../rules';
import { isStuck, replay } from '../harness';
import { solve } from '../solver';
import { loadExpected, loadSuiteRooms } from './load';

const expected = loadExpected();
let failures = 0;
const pad = (s: string, n: number) => s.padEnd(n);
console.log(pad('room', 42) + pad('expected', 12) + pad('got', 12) + pad('states', 8) + pad('ms', 7) + 'trace');
for (const { id, room } of loadSuiteRooms()) {
  const want = expected[id];
  const verdict = solve(room);
  let detail = '';
  let ok = want !== undefined && verdict.status === want.verdict;
  if (verdict.status === 'softlock') {
    detail = `${verdict.trace.length} steps, ends: ${describeAction(room, verdict.trace.at(-1)!)}`;
    if (want?.traceLength !== undefined && want.traceLength !== verdict.trace.length) ok = false;
    try {
      const { final } = replay(room, verdict.trace);
      if (!isStuck(room, final)) {
        ok = false;
        detail += ' [REPLAY: not actually stuck]';
      }
    } catch (e) {
      ok = false;
      detail += ` [REPLAY FAILED: ${(e as Error).message}]`;
    }
  } else if (verdict.status === 'ok') {
    detail = `wins in ${verdict.shortestWin.length} steps`;
  }
  if (!ok) failures++;
  console.log(
    `${ok ? '✓' : '✗'} ${pad(id, 40)}${pad(want?.verdict ?? '(none)', 12)}${pad(verdict.status, 12)}${pad(String(verdict.statesExplored), 8)}${pad(verdict.elapsedMs.toFixed(0), 7)}${detail}`,
  );
}
console.log(failures === 0 ? '\nAll verdicts match the answer key.' : `\n${failures} room(s) disagree with the answer key.`);
process.exit(failures === 0 ? 0 : 1);
