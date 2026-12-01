/**
 * Every room file in rooms/ is bundled into the game so the demo can switch
 * between the real rooms, the broken copy, and the test rooms without a server.
 * Rooms the player loads from a file are kept in localStorage.
 */
import { validateRoom, type RoomFile } from '../rules';
import type { KeyValueStore } from '../save';

export type RoomGroup = 'Rooms' | 'Known-good test rooms' | 'Broken test rooms' | 'Loaded from file';

export interface RoomEntry {
  room: RoomFile;
  path: string;
  group: RoomGroup;
}

const modules = import.meta.glob('../../rooms/**/*.json', { eager: true, import: 'default' }) as Record<string, unknown>;

export const CUSTOM_ROOMS_KEY = 'lockstep:custom-rooms';

export function loadRoomEntries(store?: KeyValueStore): { entries: RoomEntry[]; problems: string[] } {
  const entries: RoomEntry[] = [];
  const problems: string[] = [];
  for (const [path, data] of Object.entries(modules)) {
    if (path.endsWith('expected.json')) continue;
    const result = validateRoom(data);
    if (!result.ok) {
      problems.push(`${path}: ${result.errors.join('; ')}`);
      continue;
    }
    const group: RoomGroup = path.includes('/tests/good/') ? 'Known-good test rooms' : path.includes('/tests/broken/') ? 'Broken test rooms' : 'Rooms';
    entries.push({ room: data as RoomFile, path, group });
  }
  const order: Record<RoomGroup, number> = { Rooms: 0, 'Loaded from file': 1, 'Known-good test rooms': 2, 'Broken test rooms': 3 };
  entries.sort((a, b) => order[a.group] - order[b.group] || a.path.localeCompare(b.path));
  for (const room of readCustomRooms(store)) entries.push({ room, path: `custom:${room.id}`, group: 'Loaded from file' });
  entries.sort((a, b) => order[a.group] - order[b.group]);
  return { entries, problems };
}

export function readCustomRooms(store?: KeyValueStore): RoomFile[] {
  if (!store) return [];
  try {
    const raw = store.getItem(CUSTOM_ROOMS_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw) as unknown[];
    return list.filter((r) => validateRoom(r).ok) as RoomFile[];
  } catch {
    return [];
  }
}

export function writeCustomRooms(store: KeyValueStore, rooms: RoomFile[]): void {
  store.setItem(CUSTOM_ROOMS_KEY, JSON.stringify(rooms));
}
