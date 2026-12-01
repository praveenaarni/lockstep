import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseRoom, validateRoom, type RoomFile } from '../rules';

export const ROOMS_DIR = resolve(import.meta.dirname, '../../rooms');

export function readJson(file: string): unknown {
  return JSON.parse(readFileSync(file, 'utf8'));
}

export function loadRoom(file: string): RoomFile {
  return parseRoom(readJson(file), file);
}

export function validateFile(file: string) {
  return validateRoom(readJson(file));
}

export interface SuiteRoom {
  id: string;
  file: string;
  room: RoomFile;
  group: 'good' | 'broken' | 'main';
}

/** Every room the softlock suite runs on: the two main rooms plus rooms/tests/{good,broken}. */
export function loadSuiteRooms(): SuiteRoom[] {
  const rooms: SuiteRoom[] = [];
  for (const name of ['study.json', 'study-broken.json', 'workshop.json']) {
    const file = join(ROOMS_DIR, name);
    const room = loadRoom(file);
    rooms.push({ id: room.id, file, room, group: 'main' });
  }
  for (const group of ['good', 'broken'] as const) {
    const dir = join(ROOMS_DIR, 'tests', group);
    for (const name of readdirSync(dir).filter((n) => n.endsWith('.json')).sort()) {
      const file = join(dir, name);
      const room = loadRoom(file);
      rooms.push({ id: room.id, file, room, group });
    }
  }
  return rooms;
}

export interface Expectation {
  verdict: 'ok' | 'softlock' | 'unsolvable';
  traceLength?: number;
  note?: string;
}

export function loadExpected(): Record<string, Expectation> {
  const raw = readJson(join(ROOMS_DIR, 'tests', 'expected.json')) as Record<string, unknown>;
  const out: Record<string, Expectation> = {};
  for (const [k, v] of Object.entries(raw)) if (!k.startsWith('_')) out[k] = v as Expectation;
  return out;
}
