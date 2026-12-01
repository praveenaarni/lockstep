# Lockstep

A single-player escape room that runs in the browser, plus a solver that proves
the room can always be finished.

Rooms are data files. The player clicks on objects, collects items, and
combines clues to open locks. Alongside the game, the solver explores every
reachable game state and checks that the final door can still be opened from
each one. If the player can get stuck for good (a *softlock*, for example by
using the only key on the wrong cabinet), the solver prints the shortest
sequence of actions that gets there.

**Play it:** <https://praveenaarni.github.io/lockstep/> (rebuilt from `main` on every push).

## Quick start

```bash
npm install
```

```bash
npm run dev
```

Open the printed URL. The room picker in the top bar switches between the two
real rooms (**The Locked Study**, **The Shuttered Workshop**), the deliberately
broken copy of the study, the test rooms, and any room file you load. Progress
is saved to `localStorage` after every action; close the tab and come back.

New players get a **How to play** guide on first visit (and from the toolbar
any time) that explains turning between walls, clicking objects, using items,
reading clues, hints and the solver. Each room states its objective above the
log, a row of dots under the wall tabs shows which walls you have seen and how
much you have examined, and every few moves the notes nudge you toward a wall
you have not looked at yet.

The solver is part of play, not just a check:

- **Hint** asks the solver for the next move on a shortest path from where you
  are, and says so honestly when no move can help.
- **Warn before dead ends** runs the solver on every move before it happens and
  asks first if the move would make the room unwinnable. Off by default so the
  demo can show a softlock being found.
- **Dead-end banner** appears the moment you enter a state from which the door
  can no longer open, with a button that shows the trace that got you there.
- **Run solver** prints the verdict and draws the whole reachable state graph:
  grey states can still win, red ones are dead ends, green is the goal, amber is
  you.
- **Par** on the win screen is the shortest possible number of actions, so a
  score means something.
- **Load room…** takes a `.json` room file, runs it through the validator, and
  either lists every problem or adds it to the picker. New puzzles need no code.

The scene is drawn, not photographed. Each room sets a palette for its walls,
trim and floor, and each hotspot names a `surface`. Simple surfaces (frame,
shelf, panel, floor, table) are CSS behind the icon; the important props are
drawn objects with moving parts: a pendulum clock, a lockbox whose lid lifts, cabinets
and doors on hinges, a fuse box with a breaker lever and pilot lamp, a vent
grille, a sliding drawer, a row of books. A hotspot's `stateFlag` says which
flag means "open" or "on", and the object animates between the two.

Each room is also dressed in its theme. The study has damask wallpaper, a
rain-streaked window with the odd lightning flash and roll of thunder, a lit
fireplace, candelabra, a portrait, cobwebs, and moths that fly toward whatever
light there is (the torch in the dark, a candle or the fire otherwise), plus a
spider that lowers itself from the ceiling now and then. The workshop has
concrete walls, a bare bulb swinging on its cord, steaming pipes, a wall fan,
crates, oil stains, and flies that circle the bulb. Scenery is listed per wall
in the room file (`views[].decor`), with `presentation.wallpaper` and
`presentation.critters`.

The game opens on a title screen, the manor at night with a door that swings
open when you enter, and a new game begins in the dark: a match strikes, the
torch comes up, and the camera looks around the wall before handing over. The
room is a box in real perspective, with side walls, a ceiling and a floor that
turn a few degrees toward the pointer. Moonlight falls through the window in a
dusty shaft and keeps a soft pool of light around the window even when the
room is dark; rain beads and runs on the glass; the moon crosses the window
over a few minutes. A pocket watch in the top bar keeps real time and swings
when you turn. The notes open with a hand-drawn floor plan that inks in as you
visit walls and a sketch of the house.

Background sound is synthesized too: rain, wind, a crackling fire and the
watch ticking in the study; a mains hum, a dripping pipe and a low rumble in
the workshop, plus thunder and the match. It starts on the first click, as
browsers require, and the speaker button silences all of it.

The page is the grounds of a haunted house: a silhouette skyline along the
bottom with a crooked manor, turret, chimneys, dead trees, an iron fence and
gravestones, its windows flickering and blazing white when lightning strikes;
wall sconces either side of the room casting flickering candlelight (a buzzing
bulb in the workshop); a lantern glow that follows your pointer across the
page; a ghost that drifts past now and then; and pairs of eyes that open and
blink in the dark corners. Around the scene, the page itself is part of the set: a textured backdrop
tinted with the room's accent, slow embers (study) or wisps (workshop) drifting
up through fog, and lightning that spills off the window onto the page. The
study's page has a star field, butterflies and moths that flutter around the
room's glow, blinking fireflies, the odd bat crossing the top, and cobwebs in
the corners; the workshop's has flies, showers of sparks from a grinder
off-screen, and hazard tape with rivets in the corners. Your
items sit in a leather satchel, and the log is an in-world document: a
spiral-bound journal of case notes in the study, a clipboard work order on grid
paper in the workshop (`presentation.logStyle`). Each line carries the time, a
running action number and a glyph for what happened; refusals are red ink with
a wavy underline, hints are highlighted in pencil, and new lines ink themselves
in.

The motion is simulated, not keyframed (`src/web/physics.ts`): damped springs
drive every hinge, lid, lever and drawer, with overshoot; the clock pendulum and
hanging frames are pendulums you can set swinging by clicking them; the torch
beam in the dark follows the pointer with inertia and a hand-held waver, and
lights each object by its distance; the camera has inertia; dragged items lag
the hand and tilt against their motion; dust drifts in a wind field and is
stirred by a moving pointer. Shadows are cast away from the room's light.
Sounds are synthesized oscillators (speaker button). All of this lives in
`src/web/fx.ts`, `src/web/art.ts`, `src/web/physics.ts` and the stylesheet;
none of it touches the rules or the solver.

| Command | What it does |
| --- | --- |
| `npm test` | Unit tests, the softlock suite, trace replay, save/reload, and the speed check |
| `npm run suite` | Solver verdict for every room as a table, compared with the answer key |
| `npm run solve -- rooms/study-broken.json` | Solve one room and print the trace |
| `npm run validate -- rooms/study.json` | Check a room file and list every problem |
| `npm run bench` | Time the solver on the full room (budget: 10 s) |
| `npm run graph -- rooms/study-broken.json > graph.svg` | Draw a room's reachable state graph |
| `npm run build` | Typecheck and produce a static site in `dist/` |

**Where to clone it.** Keep the checkout outside any iCloud-synced folder
(`~/Desktop` and `~/Documents` on a Mac with Desktop & Documents sync on).
iCloud uploads `node_modules` and re-downloads Vitest's cache mid-run, which
turned a 1-second test suite into a 65-minute one; see `docs/agent-log.md`.

## Layout

```
rooms/
  study.json                the six-puzzle room the demo plays
  study-broken.json         same room, but the cabinet key snaps off: the planted softlock
  workshop.json             a second room written as data only: item combination, a padlock, levers
  tests/good/*.json         5 rooms the solver must pass          }  the answer key:
  tests/broken/*.json       10 rooms with one known softlock each }  agents may not edit
  tests/expected.json       the verdict (and trace length) each room must get
src/
  rules/     the shared rules module: room types, validator, and the engine
             (availableActions + apply). The game and the solver both import it.
  solver/    breadth-first search over game states + backward reachability from the goal;
             exposes the graph (for the picture and for hints)
  harness/   trace replay and an independent "is this state stuck?" search
  save/      save-file format and storage adapter
  web/       the point-and-click interface (plain HTML, CSS, TypeScript via Vite)
  cli/       solve, validate, suite, bench
test/        Vitest suites; CI runs them on every commit
docs/        room file format, demo script, agent prompt log
```

## How the pieces fit

**One rules module.** `src/rules/engine.ts` is the only code that knows what an
action does. `availableActions(room, state)` lists every state-changing move,
and `apply(room, state, action)` performs one, returning the new state or a
rejection message. The browser sends player clicks through `apply`; the solver
expands states with `availableActions` and `apply`. There is no second copy of
the rules anywhere, so the two cannot disagree. Changes to `src/rules/` need
review from both team members before they merge.

**What counts as a state.** Flags (sorted) plus, for every item, whether it is
still in the world, in the inventory, or gone. The wall the player is looking
at, the message log, and the order items were collected are not part of the
state: none of them change what is reachable, so the solver ignores them. That
keeps the search small; the full room has 138 reachable states.

**Fair play.** A lock that takes a code lists which knowledge flags a player
needs before they could know the answer. The solver only tries the answer once
those flags are set, so it proves the room is finishable by a player who finds
the clues, not one who guesses. The game itself still accepts a correct guess
at any time.

**Softlock verdicts.** `solve(room)` does a breadth-first search from the start
and then walks backwards from every winning state. A reachable state the
backward walk never touches is a softlock, and because BFS discovers states in
order of distance, the first such state has the shortest trace. Verdicts are
`ok`, `softlock` (with trace and stuck state), or `unsolvable` (stuck from the
first move).

## The checks

Everything below runs on every commit (`.github/workflows/ci.yml`).

- **Softlock suite.** 10 broken rooms, each with one known softlock, and 5
  known-good rooms. The solver must flag all 10 and pass all 5, and where the
  answer key gives a trace length, the trace must be that short.
- **Trace replay.** Every softlock trace is replayed step by step through the
  real engine. Every step must be accepted and the final state must be stuck
  according to `src/harness`, an exhaustive search written separately from the
  solver. Every state before the last must still have been winnable, which
  confirms the trace is shortest.
- **Save and reload.** Random action sequences are stopped at random points,
  saved, and reloaded. The reloaded state must be identical and the solver
  must give the same verdict on both.
- **Solver speed.** The full room must solve in under 10 seconds. It currently
  takes a few milliseconds; `npm run bench` prints the number.
- **The interface matches the engine.** `test/ui.test.ts` boots the real page
  in a DOM, clicks through the shortest win of both rooms, and, for every
  reachable state of the study, checks that each hotspot's menu offers exactly
  the actions `availableActions` allows and the inventory shows exactly the
  items held. It also fires the dead-end banner and guard on the real softlock,
  checks hints against the solver, and feeds a bad room file through the
  validator.
- **Answer key lock.** A pull request that touches `rooms/tests/` fails CI.
  Changing the answer key is a deliberate act done directly on `main`.

## A note on independence

The proposal has Shreya write the test rooms without looking at the solver and
Praveena write the solver without seeing the rooms. In this first build, one
author (an agent) wrote both, so the suite currently checks that the solver
and the rooms agree with each other, not that an independent party agrees with
the solver. Replacing `rooms/tests/` with independently written rooms is the
next step; the format is documented in `docs/room-format.md`.

## Credits

Puzzle text and room design by the Lockstep team. Icons are standard emoji;
no third-party art is bundled yet. If Kenney assets are added later, credit
them here as their licence asks.
