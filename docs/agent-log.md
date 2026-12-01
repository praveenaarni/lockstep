# Agent prompt log

The proposal commits us to keeping a log of the prompts we give agents and
linking each to the commits it produced. One entry per prompt; newest at the
bottom.

| Date | Who | Prompt (summary) | Agent | Commits |
| --- | --- | --- | --- | --- |
| 2026-11-28 | Praveena | "Build this out", with `Lockstep_Project_Proposal.pdf` attached. The agent produced the first version of everything: room format, validator, rules engine, solver, replay harness, save module, browser UI, the study room and its broken copy, the 15 test rooms and answer key, tests, CLI tools, CI, and these docs. | Claude Code (Claude Fable 5.1) | initial commit |

Decisions the agent made that the team should confirm or overturn:

- Flags must be declared in the room file. This costs a few lines per room but
  lets the validator catch typos in flag names.
- `use` and `interact` must have effects; a no-op interaction is rejected
  rather than silently consuming an item.
- Codes are "fair play": the solver only tries a code after the clues are seen.
- The test rooms were written by the same agent that wrote the solver, which
  breaks the independence the proposal relies on. See README, "A note on
  independence".

| 2026-12-01 | Praveena | "make the repo public and set up github pages", then "do the final project write up" with the course template attached. The agent added the Pages workflow, filled the six-slide template from the repository state, and verified each claim (for example, re-running the solver on broken-07 with clues ignored to confirm the free-guessing false negative). | Claude Code (Claude Fable 5.1) | c170daa, 9ee86f1, and the docs commit that adds this row |

| 2026-12-01 | Praveena | "add more unique features to the game ... update the write up based on what you build out". The agent added solver-powered hints, the dead-end banner and guard, par on the win screen, saved stats, loading room files through the validator, the state-graph drawing (in the solver panel and as `npm run graph`), a second room (The Shuttered Workshop), and a DOM test that drives the real interface against the engine. Two bugs found while doing it are recorded below. | Claude Code (Claude Fable 5.1) | the feature commit after f6f29ce |

| 2026-12-01 | Praveena | "make the game more realistic, add more realistic game UI and physics". The agent added per-room palettes and drawn scene layers, hotspot surfaces, a pointer-following torch in the dark, parallax, dust particles in a wind field, wall-slide, pickup-arc, shake, pulse and door-swing animations, drag-and-drop of items, and synthesized sound. Rules and solver untouched; all 78 tests still pass. | Claude Code (Claude Fable 5.1) | the "drawn scenes" commit |

| 2026-12-01 | Praveena | "make the UI look more realistic and use more realistic physics components". The agent replaced the key props with drawn objects (clock, lockbox, cabinets, door, fuse box, vent, drawer, books) that have hinged or sliding parts, added a small physics module (springs, pendulums, one shared stepper) that drives them, gave the torch and camera inertia, made dust react to the pointer, and cast shadows away from the room light. Added `stateFlag` to the room format. Rules and solver untouched; 78/78 tests pass. | Claude Code (Claude Fable 5.1) | the "simulated motion" commit |

| 2026-12-01 | Praveena | "make the background of this game more unique ... add flying things/more background features, make it creative fun and stick to the theme". The agent added per-wall scenery to the room format (window with rain and lightning, candelabra, fireplace, cobwebs, portrait, hanging bulb, pipes with steam, fan, crates, stains, shelf clutter), wallpaper patterns, and a critter simulation (moths and a spider for the study, flies for the workshop) that steers toward the current light. Presentation only; 78/78 tests pass. | Claude Code (Claude Fable 5.1) | the "themed scenery" commit |

| 2026-12-01 | Praveena | "make the overall background more creative as well / make the log more creative too". The agent added a themed page backdrop (texture, accent glow, drifting embers or wisps, lightning spill), a leather satchel for the inventory, and in-world log styles: a spiral journal (study) and a clipboard work order (workshop) with time stamps, action numbers, glyphs, red-ink refusals and an ink-in animation. One UI test assertion was loosened to allow the extra `fresh` class. | Claude Code (Claude Fable 5.1) | the "page and journal" commit |

| 2026-12-01 | Praveena | "make the overall background more unique too ... add the butterflies on the overall background too and more". The agent extended the page canvas with stars, butterflies and moths that steer around the scene's perimeter, fireflies, a passing bat, flies, grinder sparks, and themed page corners. Presentation only; 78/78 tests pass. | Claude Code (Claude Fable 5.1) | the "page creatures" commit |

| 2026-12-01 | Praveena | "give the user more instruction like go through all the rooms". The agent added a first-run How to play guide (also a toolbar button), a per-room objective line, a walls-seen and things-examined tracker under the wall tabs, and log nudges toward unvisited walls every five actions; visited walls and examined objects are kept in the save. | Claude Code (Claude Fable 5.1) | the "guidance" commit |

| 2026-12-01 | Praveena | "make the background UI more attractive outside the wall. add lighting there as well, make it a haunted house theme". The agent added a haunted skyline (manor, trees, fence, graves, flickering windows lit by lightning), wall sconces with animated flames and glow, a pointer-following lantern light, a drifting ghost and blinking eyes on the page canvas. Presentation only; 78/78 tests pass. | Claude Code (Claude Fable 5.1) | the "haunted grounds" commit |

| 2026-12-01 | Praveena | "implement all of these / make it very 3D and make it look very realistic". The agent rebuilt the scene as a perspective box (side walls, ceiling, floor planes, camera rotation, ambient occlusion, film grain), added a title screen with an opening door, a match-strike entry with a camera pan, a moonlight shaft and rain beading on the window with a moonlit cutout in the dark, a drifting moon, synthesized ambient sound per room, a ticking pocket watch, a floor-plan map and an ink sketch in the notes. Two geometry mistakes were caught in the browser: the ceiling hinged mid-wall and the side walls hinged inside the room; both fixed. Presentation only; 78/78 tests pass. | Claude Code (Claude Fable 5.1) | the "3D room and title" commit |

## Debugging record: "no hint can help" at the start of a winnable room (2026-12-01)

- **Symptom.** In the broken study, pressing Hint on move one said the room
  could no longer be won. It plainly could.
- **Cause.** The first version of `nextStep` and of the dead-end check reused
  `solve()`'s verdict and treated anything other than `ok` as "lost". But the
  verdict is `softlock` whenever *any* dead end is reachable from the state,
  which says nothing about whether the current state itself can still win.
- **Fix.** `nextStep` now explores from the current state and takes the first
  move toward the first goal it finds; the banner and guard use the harness's
  `canReachGoal`. Both are covered by tests (`test/ui.test.ts`, the
  `nextStep` case in `test/softlock-suite.test.ts`), which failed before the
  fix and pass after.

## Debugging record: the 65-minute test run (2026-11-29)

- **Symptom.** `npm test` took 92 s, then 65 min with one `TestTimeoutError` in
  `test/validate.test.ts > accepts every room in the repository`, a test that only
  reads 17 small JSON files. The identical commit ran in under a minute on CI and
  in 0.9 s before the folder was moved to `~/Desktop`.
- **Narrowing it down.** File mtimes were unchanged and `git status` was clean. Vite
  had logged phantom "tsconfig changed" restarts minutes earlier. `brctl status`
  showed iCloud Drive uploading `node_modules/.vite-temp` and re-downloading
  `node_modules/.vitest-cache` during the run. The first hypothesis (a one-time
  initial sync) was wrong: the second run was slower than the first.
- **Fix.** Moved the repository to `~/code/lockstep`, which iCloud does not sync,
  and reinstalled `node_modules`. No code changed.
- **Check.** 66/66 tests in 333 ms, `npm run bench` 1.7 ms, and `brctl status`
  lists nothing under the new path.
