# Room file format

A room is one JSON file. `npm run validate -- path/to/room.json` lists every
problem with exact paths. The TypeScript types in `src/rules/types.ts` are the
reference; this page explains how to think about them.

## Top level

```jsonc
{
  "version": 1,
  "id": "study",                      // lowercase identifier
  "title": "The Locked Study",
  "intro": "Shown in the log when a new game starts.",
  "objective": "One line telling the player what to achieve; shown above the log and in the guide.",
  "credits": "Optional credit line for reused art or text.",
  "start": { "view": "desk" },
  "presentation": {
    "darkUnlessFlag": "lights_on",                      // optional: torch-beam darkness until a flag is set
    "palette": { "wall": "#4a3523", "floor": "#2a1d12", "trim": "#6b4e31", "accent": "#e0a458" },  // optional hex colors
    "wallpaper": "damask",                              // optional: panels (default), damask, concrete, brick
    "critters": "moths",                                // optional: none (default), moths, flies
    "logStyle": "journal"                               // optional: journal (default) or clipboard
  },
  "views": [ { "id": "desk", "name": "Desk wall",
               "decor": [ { "kind": "window", "box": { "x": 5, "y": 5, "w": 26, "h": 50 } } ] } ],   // scenery kinds: window, candelabra, fireplace, cobweb, portrait, bulb, pipes, fan, crates, stain, shelf-clutter
  "items": [ { "id": "fuse", "name": "Fuse", "icon": "🔌", "description": "..." } ],
  "flags": [ "lights_on", { "id": "escaped", "description": "..." } ],
  "goal": { "flag": "escaped" },
  "hotspots": [ ... ]
}
```

- **views** are the walls of the room. They are presentation only: the player
  can always switch between them, so the current view is not part of the game
  state and the solver ignores it.
- **items** can be in the world, in the inventory, or gone.
- **flags** are boolean facts about the room: a cabinet is open, the lights are
  on, the player has read a clue. Every flag used anywhere must be declared.
- **goal** is the flag that means the player escaped.

## Hotspots

A hotspot is something the player can click on.

```jsonc
{
  "id": "fuse_box",
  "name": "Fuse box",
  "view": "utility",
  "box": { "x": 8, "y": 14, "w": 22, "h": 30 },   // percent of the scene
  "icon": "⚡",
  "surface": "fusebox",                           // optional drawing: frame, shelf, panel, floor, table (CSS) or clock, keypad, cabinet, door, fusebox, vent, drawer, books (drawn objects with moving parts)
  "stateFlag": "lights_on",                       // optional: the object is drawn open / on while this flag is set
  "label": "A",                                   // optional: short text painted on a drawn object (a cabinet's letter)
  "visible": { "flags": ["drawer_open"] },        // optional: hidden (and unusable) until this holds
  "description": "Fallback text for Look when no inspect matches.",
  "interactions": [ ... ]
}
```

## Interactions

Every interaction may have `requires` (a condition), `text` (shown on success),
`rejectText` (shown when `requires` fails or the answer is wrong), and
`effects`.

| kind | extra fields | what it does |
| --- | --- | --- |
| `inspect` | | Look at the hotspot. The **first** inspect whose `requires` holds is the one shown. Put the most specific one first. |
| `take` | `item` | Pick up an item that is still in the world. Only offered when `requires` holds. |
| `use` | `item`, `consume?` | Use an inventory item here. `consume: true` destroys it. Must have effects. |
| `enter` | `input`, `answer`, `clues?` | Enter a code (`{ "kind": "digits", "length": 4 }`) or an order (`{ "kind": "order", "options": [...] }`, answer `"blue,yellow,red,green"`). One per hotspot. |
| `interact` | `id`, `label` | A button such as "Flip the breaker". Must have an `id` and effects. |

**Conditions** (`requires`, `visible`):

```jsonc
{ "flags": ["a", "b"], "notFlags": ["alarm"], "items": ["gold_token"] }
```

**Effects**:

```jsonc
{ "setFlags": ["lights_on"], "clearFlags": ["steam_on"], "giveItems": ["brass_token"], "removeItems": ["brass_token"] }
```

## Rules the engine enforces

- An interaction whose effects are already fully applied is not offered, and
  if attempted it is rejected. In particular a `use` with `consume: true` never
  eats an item on something that is already done.
- `enter` is only offered to the solver once every flag in `clues` is set. The
  game accepts the correct answer at any time, so a lucky guess works for a
  human; the solver proves the room is finishable without one.
- When `requires` fails, the hotspot's `rejectText` is shown and nothing
  changes. Using an item on a hotspot with no matching `use` is rejected with
  "You can't use the … there."
- Once the goal flag is set no further actions are accepted.

## Writing a broken room

A softlock is any reachable state from which the goal can no longer be reached.
The four ways to make one in this format:

1. **Consume** the only copy of a needed item on the wrong thing (`consume: true`, or `removeItems`).
2. **Clear** a flag the goal depends on with no way to set it again (`clearFlags`).
3. **Set** a flag that a needed interaction lists in `notFlags`.
4. **Hide** a hotspot forever (`visible: { notFlags: [...] }`) before the player has used it.

A room that cannot be finished even from the start gets the verdict
`unsolvable` rather than `softlock`.

## Game state

```json
{ "flags": ["knows_code_a", "lights_on"], "items": { "fuse": "gone", "brass_token": "inventory", "gold_token": "world" } }
```

That is the whole state. Two states with the same flags and item statuses are
the same state, however the player got there.
