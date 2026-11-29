/**
 * Every room file in rooms/ is bundled into the game so the demo can switch
 * between the real room, the broken copy, and the test rooms without a server.
 */
import { validateRoom, type RoomFile } from '../rules';

export interface RoomEntry {
  room: RoomFile;
  path: string;
  group: 'Rooms' | 'Known-good test rooms' | 'Broken test rooms';
}

const modules = import.meta.glob('../../rooms/**/*.json', { eager: true, import: 'default' }) as Record<string, unknown>;

export function loadRoomEntries(): { entries: RoomEntry[]; problems: string[] } {
  const entries: RoomEntry[] = [];
  const problems: string[] = [];
  for (const [path, data] of Object.entries(modules)) {
    if (path.endsWith('expected.json')) continue;
    const result = validateRoom(data);
    if (!result.ok) {
      problems.push(`${path}: ${result.errors.join('; ')}`);
      continue;
    }
    const group = path.includes('/tests/good/') ? 'Known-good test rooms' : path.includes('/tests/broken/') ? 'Broken test rooms' : 'Rooms';
    entries.push({ room: data as RoomFile, path, group });
  }
  const order = { Rooms: 0, 'Known-good test rooms': 1, 'Broken test rooms': 2 };
  entries.sort((a, b) => order[a.group] - order[b.group] || a.path.localeCompare(b.path));
  return { entries, problems };
}
