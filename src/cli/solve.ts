/**
 * Usage: npm run solve -- rooms/study-broken.json [--json]
 * Runs the solver on one room file and prints the verdict and trace.
 */
import { formatVerdict, solve } from '../solver';
import { loadRoom } from './load';

const args = process.argv.slice(2);
const json = args.includes('--json');
const file = args.find((a) => !a.startsWith('--'));
if (!file) {
  console.error('usage: npm run solve -- <room.json> [--json]');
  process.exit(2);
}
const room = loadRoom(file);
const verdict = solve(room);
if (json) {
  console.log(JSON.stringify(verdict, null, 2));
} else {
  console.log(formatVerdict(room, verdict));
}
process.exit(verdict.status === 'ok' ? 0 : 1);
