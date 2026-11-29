import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseRoom, type RoomFile } from '../src/rules';

export const ROOMS = join(import.meta.dirname, '..', 'rooms');

export function room(relative: string): RoomFile {
  const file = join(ROOMS, relative);
  return parseRoom(JSON.parse(readFileSync(file, 'utf8')), relative);
}

export function study(): RoomFile {
  return room('study.json');
}

/** Small deterministic PRNG (mulberry32) so random-walk tests are reproducible. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
