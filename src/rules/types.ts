/**
 * Lockstep room file format and game state types.
 *
 * A room is pure data. The engine (engine.ts) is the single place that says what
 * an action does; both the browser game and the solver import it, so the two
 * can never disagree.
 */

/** All listed flags must be set, none of notFlags may be set, all items must be in the inventory. */
export interface Condition {
  flags?: string[];
  notFlags?: string[];
  items?: string[];
}

/** State changes an interaction makes when it succeeds. */
export interface Effects {
  setFlags?: string[];
  clearFlags?: string[];
  /** Items move from the world into the inventory (only if they are still in the world). */
  giveItems?: string[];
  /** Items are destroyed: they leave the inventory (or the world) for good. */
  removeItems?: string[];
}

export type EnterInput =
  | { kind: 'digits'; length: number }
  | { kind: 'order'; options: string[] };

interface InteractionBase {
  /** Optional for most kinds; required (and unique within the hotspot) for `interact`. */
  id?: string;
  /** The interaction only succeeds while this holds. If it fails, rejectText is shown. */
  requires?: Condition;
  /** Shown when the interaction succeeds. */
  text?: string;
  /** Shown when `requires` fails or the entered answer is wrong. */
  rejectText?: string;
  effects?: Effects;
}

export type Interaction =
  /** Look at the hotspot. The first `inspect` whose `requires` holds is the one shown. */
  | (InteractionBase & { kind: 'inspect' })
  /** Pick up an item that is still in the world. */
  | (InteractionBase & { kind: 'take'; item: string })
  /** Use an inventory item on the hotspot. `consume` destroys the item on success. */
  | (InteractionBase & { kind: 'use'; item: string; consume?: boolean })
  /**
   * Enter a code or arrangement. `clues` are the knowledge flags a fair player
   * needs before they could know the answer; the solver only tries the answer
   * once they are all set. The game itself accepts a correct guess at any time.
   */
  | (InteractionBase & { kind: 'enter'; input: EnterInput; answer: string; clues?: string[] })
  /** A labelled button, like "Flip the breaker". */
  | (InteractionBase & { kind: 'interact'; label: string });

export type InteractionKind = Interaction['kind'];

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** How the interface draws the object behind a hotspot's icon. Presentation only. */
export type Surface =
  | 'none' | 'frame' | 'shelf' | 'cabinet' | 'door' | 'panel' | 'floor' | 'table'
  | 'clock' | 'keypad' | 'fusebox' | 'vent' | 'drawer' | 'books';

export interface Hotspot {
  id: string;
  name: string;
  /** Drawn object behind the icon. Presentation only; defaults to "none". */
  surface?: Surface;
  /** When this flag is set the object is drawn in its "open" or "on" state (door ajar, lid up, lever down). Presentation only. */
  stateFlag?: string;
  /** Short text painted on the drawn object, such as the letter on a cabinet. Presentation only. */
  label?: string;
  /** Which wall of the room the hotspot is drawn on. Presentation only. */
  view: string;
  /** Position in percent of the scene. Presentation only. */
  box: Box;
  /** Emoji or short glyph drawn on the hotspot. Presentation only. */
  icon?: string;
  /** Hotspot can only be seen (and used) while this holds. */
  visible?: Condition;
  /** Fallback text when the hotspot has no matching `inspect` interaction. */
  description?: string;
  interactions: Interaction[];
}

/** Scenery drawn on a wall. Presentation only; nothing here can be clicked. */
export type DecorKind =
  | 'window' | 'candelabra' | 'fireplace' | 'cobweb' | 'portrait' | 'bulb' | 'pipes' | 'fan' | 'crates' | 'stain' | 'shelf-clutter';

export interface Decor {
  kind: DecorKind;
  box: Box;
}

export interface View {
  id: string;
  name: string;
  /** Scenery behind the hotspots on this wall. */
  decor?: Decor[];
}

export interface Item {
  id: string;
  name: string;
  description?: string;
  icon?: string;
}

export interface FlagDecl {
  id: string;
  description?: string;
}

export interface RoomFile {
  version: 1;
  id: string;
  title: string;
  intro?: string;
  /** One line telling the player what they are trying to do. Shown above the log. */
  objective?: string;
  /** Credits for art or text reused from elsewhere. */
  credits?: string;
  start: { view: string };
  views: View[];
  items: Item[];
  /** Every flag used anywhere in the room must be declared here. Strings are shorthand for { id }. */
  flags: Array<string | FlagDecl>;
  hotspots: Hotspot[];
  goal: { flag: string };
  presentation?: {
    /** Dim the scene until this flag is set. */
    darkUnlessFlag?: string;
    /** Colors for the drawn walls and floor. Presentation only. */
    palette?: { wall?: string; floor?: string; trim?: string; accent?: string };
    /** Wall finish. Presentation only; defaults to "panels". */
    wallpaper?: 'panels' | 'damask' | 'concrete' | 'brick';
    /** Small living things that fly about the room. Presentation only. */
    critters?: 'none' | 'moths' | 'flies';
    /** How the log is drawn: a handwritten journal or a clipboard on grid paper. Presentation only. */
    logStyle?: 'journal' | 'clipboard';
  };
}

export type ItemStatus = 'world' | 'inventory' | 'gone';

/**
 * The complete game state as far as the rules are concerned.
 *
 * `flags` is kept sorted so two equal states serialize identically. The order
 * in which items were collected, the wall the player is looking at, and the
 * message log are deliberately not part of the state: none of them can change
 * what is reachable, so the solver can ignore them.
 */
export interface GameState {
  flags: string[];
  items: Record<string, ItemStatus>;
}

export type Action =
  | { type: 'inspect'; hotspot: string }
  | { type: 'take'; hotspot: string; item: string }
  | { type: 'use'; hotspot: string; item: string }
  | { type: 'enter'; hotspot: string; answer: string }
  | { type: 'interact'; hotspot: string; interaction: string };

export type ApplyResult =
  | { ok: true; state: GameState; text: string; won: boolean }
  | { ok: false; state: GameState; text: string };
