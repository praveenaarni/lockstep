/**
 * Usage: npm run bench [-- rooms/study.json] [--runs 5]
 * Times the solver on the full room. The proposal's budget is 10 seconds on a laptop.
 */
import { join } from 'node:path';
import { solve } from '../solver';
import { ROOMS_DIR, loadRoom } from './load';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--')) ?? join(ROOMS_DIR, 'study.json');
const runsIdx = args.indexOf('--runs');
const runs = runsIdx >= 0 ? Number(args[runsIdx + 1]) : 5;
const room = loadRoom(file);
const times: number[] = [];
let states = 0;
for (let i = 0; i < runs; i++) {
  const v = solve(room);
  times.push(v.elapsedMs);
  states = v.statesExplored;
}
const best = Math.min(...times);
const mean = times.reduce((a, b) => a + b, 0) / times.length;
console.log(`${room.title}: ${states} states; best ${best.toFixed(1)} ms, mean ${mean.toFixed(1)} ms over ${runs} runs (budget 10000 ms)`);
process.exit(best < 10_000 ? 0 : 1);
