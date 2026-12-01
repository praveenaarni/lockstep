/**
 * Usage: npm run graph -- rooms/study-broken.json > graph.svg
 * Draws the room's reachable state graph as SVG (dead ends in red).
 */
import { exploreGraph, graphToSvg } from '../solver';
import { loadRoom } from './load';

const file = process.argv.slice(2).find((a) => !a.startsWith('--'));
if (!file) {
  console.error('usage: npm run graph -- <room.json> > graph.svg');
  process.exit(2);
}
const room = loadRoom(file);
process.stdout.write(graphToSvg(room, exploreGraph(room)));
