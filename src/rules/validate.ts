/**
 * Room file validator. Rejects malformed rooms with messages that say exactly
 * where the problem is, e.g. `hotspots[3] (keypad).interactions[0].answer: ...`.
 */
import type { RoomFile } from './types';

export interface ValidationResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
}

const KINDS = new Set(['inspect', 'take', 'use', 'enter', 'interact']);
const DECOR = new Set(['window', 'candelabra', 'fireplace', 'cobweb', 'portrait', 'bulb', 'pipes', 'fan', 'crates', 'stain', 'shelf-clutter']);
const SURFACES = new Set(['none', 'frame', 'shelf', 'cabinet', 'door', 'panel', 'floor', 'table', 'clock', 'keypad', 'fusebox', 'vent', 'drawer', 'books']);
const ID_PATTERN = /^[a-z0-9][a-z0-9_-]*$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === 'string');
}

export function validateRoom(input: unknown): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const err = (path: string, message: string) => errors.push(`${path}: ${message}`);

  if (!isRecord(input)) {
    return { ok: false, errors: ['room: expected a JSON object'], warnings };
  }
  const room = input;

  if (room.version !== 1) err('version', `expected 1, got ${JSON.stringify(room.version)}`);
  if (typeof room.id !== 'string' || !ID_PATTERN.test(room.id)) {
    err('id', 'expected a lowercase identifier such as "study"');
  }
  if (typeof room.title !== 'string' || room.title.trim() === '') err('title', 'expected a non-empty string');
  if (room.intro !== undefined && typeof room.intro !== 'string') err('intro', 'expected a string');
  if (room.objective !== undefined && typeof room.objective !== 'string') err('objective', 'expected a string');
  if (room.credits !== undefined && typeof room.credits !== 'string') err('credits', 'expected a string');

  // Views
  const viewIds = new Set<string>();
  if (!Array.isArray(room.views) || room.views.length === 0) {
    err('views', 'expected a non-empty array');
  } else {
    room.views.forEach((view, i) => {
      const path = `views[${i}]`;
      if (!isRecord(view)) return err(path, 'expected an object');
      if (typeof view.id !== 'string' || !ID_PATTERN.test(view.id)) return err(`${path}.id`, 'expected an identifier');
      if (viewIds.has(view.id)) err(`${path}.id`, `duplicate view id "${view.id}"`);
      viewIds.add(view.id);
      if (typeof view.name !== 'string' || view.name === '') err(`${path}.name`, 'expected a non-empty string');
      if (view.decor !== undefined) {
        if (!Array.isArray(view.decor)) err(`${path}.decor`, 'expected an array of { kind, box }');
        else view.decor.forEach((d, di) => {
          const dp = `${path}.decor[${di}]`;
          if (!isRecord(d)) return err(dp, 'expected an object');
          if (typeof d.kind !== 'string' || !DECOR.has(d.kind)) err(`${dp}.kind`, `expected one of ${[...DECOR].join(', ')}, got ${JSON.stringify(d.kind)}`);
          if (!isRecord(d.box)) err(`${dp}.box`, 'expected { x, y, w, h } in percent');
          else for (const k of ['x', 'y', 'w', 'h'] as const) {
            const val = d.box[k];
            if (typeof val !== 'number' || val < -20 || val > 120) err(`${dp}.box.${k}`, `expected a number, got ${JSON.stringify(val)}`);
          }
        });
      }
    });
  }

  if (!isRecord(room.start) || typeof room.start.view !== 'string') {
    err('start.view', 'expected the id of the view the player starts in');
  } else if (viewIds.size > 0 && !viewIds.has(room.start.view)) {
    err('start.view', `unknown view "${room.start.view}"`);
  }

  // Items
  const itemIds = new Set<string>();
  if (!Array.isArray(room.items)) {
    err('items', 'expected an array');
  } else {
    room.items.forEach((item, i) => {
      const path = `items[${i}]`;
      if (!isRecord(item)) return err(path, 'expected an object');
      if (typeof item.id !== 'string' || !ID_PATTERN.test(item.id)) return err(`${path}.id`, 'expected an identifier');
      if (itemIds.has(item.id)) err(`${path}.id`, `duplicate item id "${item.id}"`);
      itemIds.add(item.id);
      if (typeof item.name !== 'string' || item.name === '') err(`${path}.name`, 'expected a non-empty string');
    });
  }

  // Flags
  const flagIds = new Set<string>();
  if (!Array.isArray(room.flags)) {
    err('flags', 'expected an array of flag ids (strings or { id, description })');
  } else {
    room.flags.forEach((flag, i) => {
      const path = `flags[${i}]`;
      const id = typeof flag === 'string' ? flag : isRecord(flag) ? flag.id : undefined;
      if (typeof id !== 'string' || !ID_PATTERN.test(id)) return err(path, 'expected an identifier');
      if (flagIds.has(id)) err(path, `duplicate flag id "${id}"`);
      flagIds.add(id);
    });
  }

  const checkFlags = (path: string, value: unknown) => {
    if (value === undefined) return;
    if (!isStringArray(value)) return err(path, 'expected an array of flag ids');
    for (const f of value) if (!flagIds.has(f)) err(path, `unknown flag "${f}" (declare it in "flags")`);
  };
  const checkItems = (path: string, value: unknown) => {
    if (value === undefined) return;
    if (!isStringArray(value)) return err(path, 'expected an array of item ids');
    for (const i of value) if (!itemIds.has(i)) err(path, `unknown item "${i}"`);
  };
  const checkCondition = (path: string, value: unknown) => {
    if (value === undefined) return;
    if (!isRecord(value)) return err(path, 'expected an object with flags/notFlags/items');
    for (const key of Object.keys(value)) {
      if (!['flags', 'notFlags', 'items'].includes(key)) err(`${path}.${key}`, 'unknown condition field');
    }
    checkFlags(`${path}.flags`, value.flags);
    checkFlags(`${path}.notFlags`, value.notFlags);
    checkItems(`${path}.items`, value.items);
  };
  const setByEffects = new Set<string>();
  const givenByEffects = new Set<string>();
  const checkEffects = (path: string, value: unknown) => {
    if (value === undefined) return;
    if (!isRecord(value)) return err(path, 'expected an object with setFlags/clearFlags/giveItems/removeItems');
    for (const key of Object.keys(value)) {
      if (!['setFlags', 'clearFlags', 'giveItems', 'removeItems'].includes(key)) {
        err(`${path}.${key}`, 'unknown effect field');
      }
    }
    checkFlags(`${path}.setFlags`, value.setFlags);
    checkFlags(`${path}.clearFlags`, value.clearFlags);
    checkItems(`${path}.giveItems`, value.giveItems);
    checkItems(`${path}.removeItems`, value.removeItems);
    if (isStringArray(value.setFlags)) value.setFlags.forEach((f) => setByEffects.add(f));
    if (isStringArray(value.giveItems)) value.giveItems.forEach((i) => givenByEffects.add(i));
  };

  // Goal
  if (!isRecord(room.goal) || typeof room.goal.flag !== 'string') {
    err('goal.flag', 'expected the flag that means the player has escaped');
  } else if (!flagIds.has(room.goal.flag)) {
    err('goal.flag', `unknown flag "${room.goal.flag}"`);
  }

  if (room.presentation !== undefined) {
    if (!isRecord(room.presentation)) err('presentation', 'expected an object');
    else {
      if (room.presentation.darkUnlessFlag !== undefined) {
        const f = room.presentation.darkUnlessFlag;
        if (typeof f !== 'string' || !flagIds.has(f)) err('presentation.darkUnlessFlag', `unknown flag ${JSON.stringify(f)}`);
      }
      if (room.presentation.wallpaper !== undefined && !['panels', 'damask', 'concrete', 'brick'].includes(room.presentation.wallpaper as string)) {
        err('presentation.wallpaper', `expected panels, damask, concrete or brick, got ${JSON.stringify(room.presentation.wallpaper)}`);
      }
      if (room.presentation.critters !== undefined && !['none', 'moths', 'flies'].includes(room.presentation.critters as string)) {
        err('presentation.critters', `expected none, moths or flies, got ${JSON.stringify(room.presentation.critters)}`);
      }
      if (room.presentation.logStyle !== undefined && !['journal', 'clipboard'].includes(room.presentation.logStyle as string)) {
        err('presentation.logStyle', `expected journal or clipboard, got ${JSON.stringify(room.presentation.logStyle)}`);
      }
      if (room.presentation.palette !== undefined) {
        const pal = room.presentation.palette;
        if (!isRecord(pal)) err('presentation.palette', 'expected an object of CSS colors');
        else {
          for (const [k, val] of Object.entries(pal)) {
            if (!['wall', 'floor', 'trim', 'accent'].includes(k)) err(`presentation.palette.${k}`, 'unknown palette field');
            else if (typeof val !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(val)) err(`presentation.palette.${k}`, `expected a hex color like "#4a3523", got ${JSON.stringify(val)}`);
          }
        }
      }
    }
  }

  // Hotspots
  const hotspotIds = new Set<string>();
  const takeable = new Set<string>();
  if (!Array.isArray(room.hotspots) || room.hotspots.length === 0) {
    err('hotspots', 'expected a non-empty array');
  } else {
    room.hotspots.forEach((hotspot, hi) => {
      if (!isRecord(hotspot)) return err(`hotspots[${hi}]`, 'expected an object');
      const label = typeof hotspot.id === 'string' ? ` (${hotspot.id})` : '';
      const path = `hotspots[${hi}]${label}`;
      if (typeof hotspot.id !== 'string' || !ID_PATTERN.test(hotspot.id)) err(`${path}.id`, 'expected an identifier');
      else {
        if (hotspotIds.has(hotspot.id)) err(`${path}.id`, `duplicate hotspot id "${hotspot.id}"`);
        hotspotIds.add(hotspot.id);
      }
      if (typeof hotspot.name !== 'string' || hotspot.name === '') err(`${path}.name`, 'expected a non-empty string');
      if (typeof hotspot.view !== 'string' || !viewIds.has(hotspot.view)) {
        err(`${path}.view`, `unknown view ${JSON.stringify(hotspot.view)}`);
      }
      if (!isRecord(hotspot.box)) err(`${path}.box`, 'expected { x, y, w, h } in percent');
      else {
        for (const k of ['x', 'y', 'w', 'h'] as const) {
          const v = hotspot.box[k];
          if (typeof v !== 'number' || v < 0 || v > 100) err(`${path}.box.${k}`, `expected a number from 0 to 100, got ${JSON.stringify(v)}`);
        }
        const { x, y, w, h } = hotspot.box as Record<string, number>;
        if ([x, y, w, h].every((v) => typeof v === 'number') && (x! + w! > 100 || y! + h! > 100)) {
          err(`${path}.box`, 'box extends past the edge of the scene');
        }
      }
      if (hotspot.icon !== undefined && typeof hotspot.icon !== 'string') err(`${path}.icon`, 'expected a string');
      if (hotspot.surface !== undefined && !SURFACES.has(hotspot.surface as string)) {
        err(`${path}.surface`, `expected one of ${[...SURFACES].join(', ')}, got ${JSON.stringify(hotspot.surface)}`);
      }
      if (hotspot.description !== undefined && typeof hotspot.description !== 'string') {
        err(`${path}.description`, 'expected a string');
      }
      checkCondition(`${path}.visible`, hotspot.visible);
      if (hotspot.label !== undefined && (typeof hotspot.label !== 'string' || hotspot.label.length > 4)) {
        err(`${path}.label`, 'expected a string of at most 4 characters');
      }
      if (hotspot.stateFlag !== undefined && (typeof hotspot.stateFlag !== 'string' || !flagIds.has(hotspot.stateFlag))) {
        err(`${path}.stateFlag`, `unknown flag ${JSON.stringify(hotspot.stateFlag)}`);
      }

      if (!Array.isArray(hotspot.interactions)) return err(`${path}.interactions`, 'expected an array');
      const interactIds = new Set<string>();
      let enterCount = 0;
      hotspot.interactions.forEach((x, xi) => {
        const xpath = `${path}.interactions[${xi}]`;
        if (!isRecord(x)) return err(xpath, 'expected an object');
        if (typeof x.kind !== 'string' || !KINDS.has(x.kind)) {
          return err(`${xpath}.kind`, `expected one of ${[...KINDS].join(', ')}, got ${JSON.stringify(x.kind)}`);
        }
        if (x.id !== undefined && (typeof x.id !== 'string' || !ID_PATTERN.test(x.id))) err(`${xpath}.id`, 'expected an identifier');
        if (x.text !== undefined && typeof x.text !== 'string') err(`${xpath}.text`, 'expected a string');
        if (x.rejectText !== undefined && typeof x.rejectText !== 'string') err(`${xpath}.rejectText`, 'expected a string');
        checkCondition(`${xpath}.requires`, x.requires);
        checkEffects(`${xpath}.effects`, x.effects);

        const allowed: Record<string, string[]> = {
          inspect: ['kind', 'id', 'requires', 'text', 'rejectText', 'effects'],
          take: ['kind', 'id', 'requires', 'text', 'rejectText', 'effects', 'item'],
          use: ['kind', 'id', 'requires', 'text', 'rejectText', 'effects', 'item', 'consume'],
          enter: ['kind', 'id', 'requires', 'text', 'rejectText', 'effects', 'input', 'answer', 'clues'],
          interact: ['kind', 'id', 'requires', 'text', 'rejectText', 'effects', 'label'],
        };
        for (const key of Object.keys(x)) {
          if (!allowed[x.kind]!.includes(key)) err(`${xpath}.${key}`, `not a field of a "${x.kind}" interaction`);
        }

        switch (x.kind) {
          case 'take':
            if (typeof x.item !== 'string' || !itemIds.has(x.item)) err(`${xpath}.item`, `unknown item ${JSON.stringify(x.item)}`);
            else takeable.add(x.item);
            break;
          case 'use':
            if (typeof x.item !== 'string' || !itemIds.has(x.item)) err(`${xpath}.item`, `unknown item ${JSON.stringify(x.item)}`);
            if (x.consume !== undefined && typeof x.consume !== 'boolean') err(`${xpath}.consume`, 'expected true or false');
            if (x.effects === undefined || Object.keys(x.effects as object).length === 0) {
              err(`${xpath}.effects`, '"use" needs at least one effect (to destroy an item with no other effect, use effects.removeItems)');
            }
            break;
          case 'enter': {
            enterCount++;
            if (enterCount > 1) err(xpath, 'a hotspot may have at most one "enter" interaction');
            checkFlags(`${xpath}.clues`, x.clues);
            if (typeof x.answer !== 'string' || x.answer === '') err(`${xpath}.answer`, 'expected a non-empty string');
            if (!isRecord(x.input)) err(`${xpath}.input`, 'expected { kind: "digits", length } or { kind: "order", options }');
            else if (x.input.kind === 'digits') {
              const len = x.input.length;
              if (typeof len !== 'number' || !Number.isInteger(len) || len < 1 || len > 12) {
                err(`${xpath}.input.length`, 'expected an integer from 1 to 12');
              } else if (typeof x.answer === 'string' && !new RegExp(`^\\d{${len}}$`).test(x.answer)) {
                err(`${xpath}.answer`, `expected ${len} digits, got ${JSON.stringify(x.answer)}`);
              }
            } else if (x.input.kind === 'order') {
              const options = x.input.options;
              if (!isStringArray(options) || options.length < 2) {
                err(`${xpath}.input.options`, 'expected at least two option strings');
              } else if (typeof x.answer === 'string') {
                const parts = x.answer.split(',').map((p) => p.trim());
                const seen = new Set<string>();
                for (const part of parts) {
                  if (!options.includes(part)) err(`${xpath}.answer`, `"${part}" is not one of the options`);
                  if (seen.has(part)) err(`${xpath}.answer`, `"${part}" appears twice`);
                  seen.add(part);
                }
                if (new Set(options).size !== options.length) err(`${xpath}.input.options`, 'options must be distinct');
              }
            } else {
              err(`${xpath}.input.kind`, `expected "digits" or "order", got ${JSON.stringify(x.input.kind)}`);
            }
            break;
          }
          case 'interact':
            if (typeof x.id !== 'string') err(`${xpath}.id`, '"interact" interactions need an id');
            else {
              if (interactIds.has(x.id)) err(`${xpath}.id`, `duplicate interaction id "${x.id}" on this hotspot`);
              interactIds.add(x.id);
            }
            if (typeof x.label !== 'string' || x.label === '') err(`${xpath}.label`, 'expected a non-empty button label');
            if (x.effects === undefined || Object.keys(x.effects as object).length === 0) {
              err(`${xpath}.effects`, '"interact" needs at least one effect (use "inspect" for text that changes nothing)');
            }
            break;
          case 'inspect':
            break;
        }
      });
    });
  }

  // Semantic warnings: things that are legal but almost certainly mistakes.
  if (errors.length === 0) {
    const goal = (room.goal as { flag: string }).flag;
    for (const f of flagIds) {
      if (!setByEffects.has(f)) warnings.push(`flag "${f}" is declared but nothing ever sets it${f === goal ? ' (the room can never be won)' : ''}`);
    }
    for (const i of itemIds) {
      if (!takeable.has(i) && !givenByEffects.has(i)) warnings.push(`item "${i}" can never be obtained`);
    }
  }

  return { ok: errors.length === 0, errors, warnings };
}

/** Validate and return the typed room, or throw with every error listed. */
export function parseRoom(input: unknown, source = 'room'): RoomFile {
  const result = validateRoom(input);
  if (!result.ok) {
    throw new Error(`${source} is not a valid room:\n  ${result.errors.join('\n  ')}`);
  }
  return input as RoomFile;
}
