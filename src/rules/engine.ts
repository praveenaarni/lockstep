/**
 * The shared rules module. Everything that decides what an action does lives here.
 *
 * Both the browser game and the solver call `availableActions` and `apply`, so
 * a trace the solver prints can always be replayed through the real game, and
 * the game can never do something the solver did not model.
 */
import type {
  Action,
  ApplyResult,
  Condition,
  Effects,
  GameState,
  Hotspot,
  Interaction,
  ItemStatus,
  RoomFile,
} from './types';

export function createInitialState(room: RoomFile): GameState {
  const items: Record<string, ItemStatus> = {};
  for (const item of room.items) items[item.id] = 'world';
  return { flags: [], items };
}

export function hasFlag(state: GameState, flag: string): boolean {
  return state.flags.includes(flag);
}

export function hasItem(state: GameState, item: string): boolean {
  return state.items[item] === 'inventory';
}

export function inventory(state: GameState): string[] {
  return Object.keys(state.items).filter((id) => state.items[id] === 'inventory');
}

export function isWon(room: RoomFile, state: GameState): boolean {
  return hasFlag(state, room.goal.flag);
}

export function conditionHolds(state: GameState, condition?: Condition): boolean {
  if (!condition) return true;
  if (condition.flags?.some((f) => !hasFlag(state, f))) return false;
  if (condition.notFlags?.some((f) => hasFlag(state, f))) return false;
  if (condition.items?.some((i) => !hasItem(state, i))) return false;
  return true;
}

/** True when applying `effects` would change nothing. */
export function effectsApplied(state: GameState, effects?: Effects): boolean {
  if (!effects) return true;
  return (
    (effects.setFlags ?? []).every((f) => hasFlag(state, f)) &&
    (effects.clearFlags ?? []).every((f) => !hasFlag(state, f)) &&
    (effects.giveItems ?? []).every((i) => state.items[i] !== 'world') &&
    (effects.removeItems ?? []).every((i) => state.items[i] === 'gone')
  );
}

function applyEffects(state: GameState, effects?: Effects): GameState {
  if (!effects) return state;
  const flags = new Set(state.flags);
  for (const f of effects.setFlags ?? []) flags.add(f);
  for (const f of effects.clearFlags ?? []) flags.delete(f);
  const items = { ...state.items };
  for (const i of effects.giveItems ?? []) if (items[i] === 'world') items[i] = 'inventory';
  for (const i of effects.removeItems ?? []) items[i] = 'gone';
  return { flags: [...flags].sort(), items };
}

export function isHotspotVisible(state: GameState, hotspot: Hotspot): boolean {
  return conditionHolds(state, hotspot.visible);
}

export function findHotspot(room: RoomFile, id: string): Hotspot | undefined {
  return room.hotspots.find((h) => h.id === id);
}

export function itemName(room: RoomFile, id: string): string {
  return room.items.find((i) => i.id === id)?.name ?? id;
}

/** Stable identifier for an interaction, used in traces for `interact` actions. */
export function interactionId(interaction: Interaction, index: number): string {
  if (interaction.id) return interaction.id;
  switch (interaction.kind) {
    case 'inspect':
      return `inspect#${index}`;
    case 'take':
      return `take:${interaction.item}`;
    case 'use':
      return `use:${interaction.item}`;
    case 'enter':
      return 'enter';
    case 'interact':
      return `interact#${index}`;
  }
}

/** The interactions on a hotspot that an action could be referring to, in file order. */
function matching(hotspot: Hotspot, action: Action): Interaction[] {
  return hotspot.interactions.filter((x, index) => {
    switch (action.type) {
      case 'inspect':
        return x.kind === 'inspect';
      case 'take':
        return x.kind === 'take' && x.item === action.item;
      case 'use':
        return x.kind === 'use' && x.item === action.item;
      case 'enter':
        return x.kind === 'enter';
      case 'interact':
        return x.kind === 'interact' && interactionId(x, index) === action.interaction;
    }
  });
}

/**
 * Every state-changing action the player can take right now.
 *
 * This is what the solver explores. It is a subset of what `apply` accepts:
 * `apply` also takes guesses at codes and attempts that will be rejected, but
 * those never lead anywhere new. For `enter`, only the correct answer is
 * listed, and only once the player has seen every clue, so the solver proves
 * the room can be finished by a player who plays fair, not one who guesses.
 */
export function availableActions(room: RoomFile, state: GameState): Action[] {
  if (isWon(room, state)) return [];
  const actions: Action[] = [];
  for (const hotspot of room.hotspots) {
    if (!isHotspotVisible(state, hotspot)) continue;
    let inspectResolved = false;
    hotspot.interactions.forEach((x, index) => {
      if (!conditionHolds(state, x.requires)) return;
      switch (x.kind) {
        case 'inspect':
          // Only the first inspect whose condition holds is what the player sees.
          if (inspectResolved) return;
          inspectResolved = true;
          if (!effectsApplied(state, x.effects)) actions.push({ type: 'inspect', hotspot: hotspot.id });
          return;
        case 'take':
          if (state.items[x.item] === 'world') {
            actions.push({ type: 'take', hotspot: hotspot.id, item: x.item });
          }
          return;
        case 'use':
          if (hasItem(state, x.item) && !effectsApplied(state, x.effects)) {
            if (!actions.some((a) => a.type === 'use' && a.hotspot === hotspot.id && a.item === x.item)) {
              actions.push({ type: 'use', hotspot: hotspot.id, item: x.item });
            }
          }
          return;
        case 'enter':
          if ((x.clues ?? []).every((c) => hasFlag(state, c)) && !effectsApplied(state, x.effects)) {
            if (!actions.some((a) => a.type === 'enter' && a.hotspot === hotspot.id)) {
              actions.push({ type: 'enter', hotspot: hotspot.id, answer: x.answer });
            }
          }
          return;
        case 'interact':
          if (!effectsApplied(state, x.effects)) {
            actions.push({ type: 'interact', hotspot: hotspot.id, interaction: interactionId(x, index) });
          }
          return;
      }
    });
  }
  return actions;
}

function reject(state: GameState, text: string): ApplyResult {
  return { ok: false, state, text };
}

function defaultRejectText(action: Action, room: RoomFile): string {
  switch (action.type) {
    case 'inspect':
      return 'You see nothing special.';
    case 'take':
      return "There's nothing to take.";
    case 'use':
      return `You can't use the ${itemName(room, action.item).toLowerCase()} there.`;
    case 'enter':
      return 'Nothing happens.';
    case 'interact':
      return 'Nothing happens.';
  }
}

/**
 * Apply one action. Never throws on a bad move: a rejected action returns
 * `ok: false` with the message to show, and the state is unchanged.
 */
export function apply(room: RoomFile, state: GameState, action: Action): ApplyResult {
  if (isWon(room, state)) return reject(state, 'You already escaped.');

  const hotspot = findHotspot(room, action.hotspot);
  if (!hotspot || !isHotspotVisible(state, hotspot)) return reject(state, 'There is nothing there.');

  if (action.type === 'use' && !hasItem(state, action.item)) {
    return reject(state, "You don't have that.");
  }

  const candidates = matching(hotspot, action);
  if (candidates.length === 0) {
    if (action.type === 'inspect') {
      return { ok: true, state, text: hotspot.description ?? `You see ${hotspot.name.toLowerCase()}.`, won: false };
    }
    return reject(state, defaultRejectText(action, room));
  }

  const chosen = candidates.find((x) => conditionHolds(state, x.requires));
  if (!chosen) {
    const first = candidates[0]!;
    return reject(state, first.rejectText ?? defaultRejectText(action, room));
  }

  let next = state;
  let text = chosen.text;
  switch (chosen.kind) {
    case 'inspect':
      text ??= hotspot.description ?? `You see ${hotspot.name.toLowerCase()}.`;
      break;
    case 'take':
      if (state.items[chosen.item] !== 'world') return reject(state, "It's already gone.");
      next = { ...state, items: { ...state.items, [chosen.item]: 'inventory' } };
      text ??= `You take the ${itemName(room, chosen.item).toLowerCase()}.`;
      break;
    case 'use':
      // Using an item where it has already done its job does nothing, and in
      // particular does not consume it.
      if (effectsApplied(state, chosen.effects)) return reject(state, "That's already done.");
      if (chosen.consume) next = { ...state, items: { ...state.items, [chosen.item]: 'gone' } };
      text ??= `You use the ${itemName(room, chosen.item).toLowerCase()}.`;
      break;
    case 'enter':
      if (action.type !== 'enter') return reject(state, defaultRejectText(action, room));
      if (normalizeAnswer(action.answer) !== normalizeAnswer(chosen.answer)) {
        return reject(state, chosen.rejectText ?? defaultRejectText(action, room));
      }
      if (effectsApplied(state, chosen.effects)) return reject(state, "It's already open.");
      text ??= 'It opens.';
      break;
    case 'interact':
      if (effectsApplied(state, chosen.effects)) return reject(state, 'Nothing more happens.');
      text ??= chosen.label;
      break;
  }
  next = applyEffects(next, chosen.effects);
  return { ok: true, state: next, text, won: isWon(room, next) };
}

export function normalizeAnswer(answer: string): string {
  return answer
    .split(',')
    .map((part) => part.trim().toLowerCase())
    .join(',');
}

/** Canonical string for a state. Equal states always produce equal keys. */
export function stateKey(state: GameState): string {
  const items = Object.keys(state.items)
    .sort()
    .map((id) => `${id}=${state.items[id]}`);
  return `${[...state.flags].sort().join(',')}|${items.join(',')}`;
}

export function statesEqual(a: GameState, b: GameState): boolean {
  return stateKey(a) === stateKey(b);
}

/** Human-readable one-line description of an action, for traces and logs. */
export function describeAction(room: RoomFile, action: Action): string {
  const hotspot = findHotspot(room, action.hotspot);
  const where = hotspot?.name ?? action.hotspot;
  switch (action.type) {
    case 'inspect':
      return `Inspect ${where}`;
    case 'take':
      return `Take ${itemName(room, action.item)} from ${where}`;
    case 'use':
      return `Use ${itemName(room, action.item)} on ${where}`;
    case 'enter':
      return `Enter "${action.answer}" on ${where}`;
    case 'interact': {
      const x = hotspot?.interactions.find(
        (i, index) => i.kind === 'interact' && interactionId(i, index) === action.interaction,
      );
      const label = x && x.kind === 'interact' ? x.label : action.interaction;
      return `${label} (${where})`;
    }
  }
}

export function flagIds(room: RoomFile): string[] {
  return room.flags.map((f) => (typeof f === 'string' ? f : f.id));
}
