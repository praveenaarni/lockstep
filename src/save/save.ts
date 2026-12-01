/**
 * Saving and resuming. A save is the full rules state plus the wall the player
 * was looking at. The format is plain JSON so a save can be inspected, diffed,
 * and fed back to the solver.
 */
import type { GameState, ItemStatus } from '../rules';

export interface SaveFile {
  version: 1;
  roomId: string;
  state: GameState;
  view: string;
  savedAt: string;
  /** Presentation-only counters shown on the win screen. Never part of the rules state. */
  stats?: SaveStats;
}

export interface SaveStats {
  actions: number;
  hints: number;
  /** Walls the player has looked at, for the progress dots and nudges. */
  visited?: string[];
  /** Hotspots the player has examined or used, for the "looked at n of m" count. */
  seen?: string[];
}

const STATUSES: ItemStatus[] = ['world', 'inventory', 'gone'];

export function encodeSave(save: SaveFile): string {
  const state: GameState = {
    flags: [...save.state.flags].sort(),
    items: Object.fromEntries(Object.keys(save.state.items).sort().map((k) => [k, save.state.items[k]!])),
  };
  return JSON.stringify({ ...save, state });
}

export function decodeSave(text: string): SaveFile {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('save file is not valid JSON');
  }
  if (typeof raw !== 'object' || raw === null) throw new Error('save file must be an object');
  const s = raw as Record<string, unknown>;
  if (s.version !== 1) throw new Error(`unsupported save version ${JSON.stringify(s.version)}`);
  if (typeof s.roomId !== 'string') throw new Error('save file has no roomId');
  if (typeof s.view !== 'string') throw new Error('save file has no view');
  if (typeof s.savedAt !== 'string') throw new Error('save file has no savedAt');
  const state = s.state as Record<string, unknown> | undefined;
  if (!state || !Array.isArray(state.flags) || !state.flags.every((f) => typeof f === 'string')) {
    throw new Error('save file state.flags must be an array of strings');
  }
  if (typeof state.items !== 'object' || state.items === null) throw new Error('save file state.items must be an object');
  for (const [id, status] of Object.entries(state.items as Record<string, unknown>)) {
    if (!STATUSES.includes(status as ItemStatus)) throw new Error(`save file item "${id}" has bad status ${JSON.stringify(status)}`);
  }
  let stats: SaveStats | undefined;
  if (s.stats !== undefined) {
    const raw = s.stats as Record<string, unknown>;
    if (typeof raw !== 'object' || raw === null || typeof raw.actions !== 'number' || typeof raw.hints !== 'number') {
      throw new Error('save file stats must have numeric actions and hints');
    }
    stats = { actions: raw.actions, hints: raw.hints };
    for (const key of ['visited', 'seen'] as const) {
      if (raw[key] !== undefined) {
        if (!Array.isArray(raw[key]) || !(raw[key] as unknown[]).every((v) => typeof v === 'string')) throw new Error(`save file stats.${key} must be an array of strings`);
        stats[key] = [...(raw[key] as string[])];
      }
    }
  }
  return {
    version: 1,
    roomId: s.roomId,
    view: s.view,
    savedAt: s.savedAt,
    state: { flags: [...(state.flags as string[])].sort(), items: { ...(state.items as Record<string, ItemStatus>) } },
    ...(stats ? { stats } : {}),
  };
}

export function saveKey(roomId: string): string {
  return `lockstep:save:${roomId}`;
}

/** A tiny storage abstraction so tests can run without a browser. */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function memoryStore(): KeyValueStore {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  };
}

export function writeSave(store: KeyValueStore, save: SaveFile): void {
  store.setItem(saveKey(save.roomId), encodeSave(save));
}

export function readSave(store: KeyValueStore, roomId: string): SaveFile | null {
  const text = store.getItem(saveKey(roomId));
  if (text === null) return null;
  const save = decodeSave(text);
  if (save.roomId !== roomId) throw new Error(`save belongs to room "${save.roomId}", not "${roomId}"`);
  return save;
}

export function clearSave(store: KeyValueStore, roomId: string): void {
  store.removeItem(saveKey(roomId));
}
