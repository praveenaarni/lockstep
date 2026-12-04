# Lockstep: presentation script

Twenty minutes: nine slides with a nine-minute live demo after slide 1.
Timings are in the headings and add up to twenty. Everything said here is on
the slides or in the repository; nothing is claimed that the repository does
not show. Spoken text is in quote blocks; actions are in bold.

## Before you start

- Open <https://praveenaarni.github.io/lockstep/> in a tab. Hard-refresh so
  the title screen shows (it appears once per browser session). Sound on;
  the first click starts the rain.
- In the room picker, make sure **The Locked Study** has no save: press
  **Restart** if the notes say "Resumed".
- Open <https://github.com/praveenaarni/lockstep/blob/main/docs/agent-log.md>
  in a second tab, scrolled to the top of the table.
- A terminal in the repository, with `npm run suite` and `npm test` ready.
- A Finder window on `rooms/tests/broken/` for the Load room… step.
- The deck in Keynote. Slide 1 stays up during the opening; the demo runs in
  the browser.

---

## Slide 1: Lockstep, an escape room that can't trap you (2 min)

> Lockstep is two things. The first is a point-and-click escape room in the
> browser: you turn between four walls, click on objects, pick things up,
> combine clues, and open locks until the final door opens. The second is a
> solver that proves the room can always be finished. It explores every game
> state you can reach, and if any of those states is a dead end, a state from
> which the door can never open, it prints the shortest sequence of moves
> that gets you there. Game designers call that a softlock: you used the only
> key on the wrong cabinet, and the game lets you keep playing a room you can
> no longer win.
>
> Rooms are data files, not code. We have two: The Locked Study, which is the
> six-puzzle room from our proposal, and The Shuttered Workshop, which we
> added later to prove that a new room needs no code changes. The solver is
> not only a check that runs in CI. It is part of play: it powers the hint
> button, a warning before any move that would trap you, a dead-end banner,
> par on the win screen, and a drawing of the whole state graph.
>
> Who it is for: the game is for anyone who wants a fifteen-minute puzzle
> break. The solver is for whoever designs rooms.
>
> Why we made it: escape rooms are fun, but the problem underneath them,
> making sure a player can never get stuck, is a real search problem, and
> designers usually only catch softlocks by play-testing. We wanted a game
> whose correctness we can prove rather than hope for. And we wanted to see
> how far an agent could carry a project whose acceptance tests it is not
> allowed to edit. That second question runs through every slide.
>
> Let me show you the game first, then the solver catching a planted bug.

**Switch to the browser.**

## The demo (9 min)

### Part 1: escape the study (4 min)

**Click Enter the house.** Let the match strike and the camera pan finish.

> Everything you see is drawn in code. There are no image files in the
> repository: the room is CSS and SVG in a perspective box, the sound is
> synthesized, and the creatures are a small simulation. Move the mouse and
> the room turns. None of this touches the rules or the solver; I will come
> back to that.

**Point at the notes on the right.**

> Each room states its objective here, and the dots under the wall tabs show
> which walls you have seen. The notes nudge you toward walls you have not
> looked at. New players also get a How to play guide on first visit.

**Desk wall.** Look at the sticky note ("The code starts with 4 7").
**Door wall.** Look under the rug ("ends with 1 9").
**Desk wall.** Lockbox, Enter a code, type `0000`.

> First rejection: a wrong code. The notes record it in red and the state is
> unchanged. The engine returned a rejection message instead of a new state,
> and the interface showed it. There is no separate code in the interface
> that decides what is allowed.

**Enter `4719` and press the tick.**

> The lockbox springs open and the brass token goes straight into your
> pockets. There is nothing to pick up; the keypad's reward is immediate.

**Bookshelf wall.** Take the cipher card. **Desk wall.** Select the card in
the satchel, click the scratches: "THE FUSE IS BEHIND THE CLOCK". Click the
clock, take the fuse. **Select the fuse, click the lockbox.**

> Second rejection: an item on the wrong lock. The fuse stays in the satchel.
> Items can also be dragged onto objects; clicking does the same thing.

**Utility corner.** Select the fuse, click the fuse box, then Flip the breaker.
The scene brightens.

> This is the fuse puzzle. Until the breaker is on, the room is dark and the
> painting on the bookshelf wall is unreadable, so the fuse gates the book
> puzzle. That dependency is exactly the kind of thing the solver has to
> reason about.

**Click Save, then reload the browser tab.**

> Save, reload, resume. The notes say "Resumed your saved game", the lights
> are still on, the fuse is still gone, the satchel is the same. Progress is
> saved to localStorage after every action, so you can close the tab and come
> back tomorrow. The explicit Save button is there for the demo; the game
> saves anyway.

**Bookshelf wall.** Look at the painting (readable now: blue, yellow, red,
green). Books, Arrange, pick blue, yellow, red, green, Set the books. Take
the silver token and the small key from the hidden drawer.

**Door wall.** Insert the tokens with only two.

> Third rejection: the door before all three tokens. "You don't have three
> tokens yet." Nothing moves. Those were the three rejections the proposal
> promised: wrong code, wrong lock, door too early.

**Press Hint.**

> The hint is the solver's next move on a shortest path from where I am now.
> It counts against you on the win screen. If no move can help, it says so.

**Utility corner.** Key on the **left** cabinet, take the gold token.

> Two cabinets, one key, and in this room the key stays with you, so the
> order does not matter. Hold that thought.

**Door wall.** Insert the tokens. Win screen.

> Par is the shortest possible number of actions for this room, computed by
> the same solver: fifteen. Your count and your hints are next to it, so the
> score means something.

### Part 2: the planted softlock (3 min)

**Room picker: The Locked Study (broken: key is consumed).**

> Same room, one change in the data file: the key snaps off in whichever
> cabinet it opens. Open the wrong one first and the gold token is locked
> away for good. This is the main planted softlock from our proposal.

**Press Run solver.**

> A few milliseconds. Verdict: softlock. Twenty reachable states can never
> win. The shortest path to one of them is nine actions and ends with "Use
> Small key on Right cabinet". It also prints the stuck state: the key is
> gone, the gold token is still in the world.
>
> Under the text is the state graph. Ninety-six dots, one per reachable
> state, time running left to right by distance from the start. Grey can
> still win, red is a dead end, green is escaped. Every red dot is downstream
> of that one move. The real study has a hundred and thirty-eight states and
> no red at all; I will show that in a moment, and it is slide 8.

**Play the trace:** take the cipher card, decode the scratches, take the fuse,
install it, flip the breaker, read the painting, set the books, take the key,
and use it on the **right** cabinet. The red **Dead end** banner appears.

> The game knows the moment you are stuck, because it asks the same solver.
> The banner's button shows the trace that got you here.

**Restart, tick Warn before dead ends, repeat the key on the right cabinet.**

> Now the game stops you first: "This would trap you", and offers to do it
> anyway. This runs the solver on every move before it happens. It is off by
> default so the demo can show the banner, and because a designer testing a
> room wants to be able to walk into the trap.

**Switch back to The Locked Study, Run solver.**

> OK: every reachable state can still win. The shortest win, fifteen actions,
> and a graph with no red.

### Part 3: new rooms and the checks (2 min)

**Room picker: The Shuttered Workshop.** Turn through a wall or two.

> A second room, different puzzles, different look: concrete, a bare bulb, a
> clipboard instead of a journal. No code was added for it. The room file
> lists the walls, the objects, the items, and what each action does; the
> scenery is listed per wall in the same file.

**Load room…, pick `rooms/tests/broken/broken-07-clue-locked-away.json`, Run
solver.**

> Load room takes any room file, runs it through the validator, and either
> lists every problem by path or adds the room to the picker. This is one of
> our ten broken test rooms. Two steps to a softlock: take the key, use it on
> cabinet B. I will come back to this room on slide 4, because it is the one
> that justified a design decision.

**Terminal: `npm run suite`.**

> All eighteen rooms: the three real ones and the fifteen test rooms. For
> each, the expected verdict, the verdict we got, the state count, the time,
> and the trace. Ten broken rooms flagged, five good rooms pass, and every
> trace is replayed through the real engine to make sure it really ends
> stuck.

**Terminal: `npm test`.**

> Seventy-eight tests in well under a second. The suite you just saw, trace
> replay, save and reload at random points, the speed budget, and a test that
> boots the real page in a DOM and clicks through both rooms against the
> engine.

**Back to the deck.**

## Slide 2: What we contributed (2 min)

> The starting point was small: standard tools only. Node and TypeScript
> for the code, Vite to build and serve the game, Vitest to run the tests,
> each pinned to an exact version. In the browser, plain HTML, CSS and SVG,
> with saves in localStorage. No game engine, no third-party art, because
> every prop is drawn in code, and no course material.
>
> Everything else was generated by Claude Code from prompts. That is the
> honest statement of how this was built, and the agent log is the record.

**Switch to the agent-log tab, scroll slowly.**

> One row per prompt. The first was the proposal PDF with three words: "Build
> this out". From that single prompt the agent produced the room format, the
> validator, the rules engine, the solver, the replay harness, saves, the
> interface, the study and its broken copy, the fifteen test rooms and their
> answer key, the tests, CI, and the docs. Eleven more prompts asked for
> features and fixes: the solver in play, the second room, the drawn scenes,
> the sound, the title screen. Under the first row the agent listed decisions
> it had made that we should confirm or overturn. One of those is slide 4.
>
> My part: I ran every session, reviewed each result in the browser, decided
> what to keep, and wrote no code by hand.

**Back to the deck.**

> What kept the agent honest was a set of checks it may not edit: the
> softlock suite, trace replay, save and reload, the speed budget, and the
> DOM test. CI fails any pull request that touches the answer key in
> rooms/tests, so a failing test cannot be fixed by changing the answers.
>
> Three pieces of the code to know. src/rules is the only code that says
> what an action does: availableActions lists the moves, apply performs one.
> The game and the solver both import it, so they cannot disagree.
> src/solver searches the state graph and exposes it, for the verdict, for
> hints and for the picture. src/harness replays traces and decides "stuck"
> with its own search, written apart from the solver. rooms/ are JSON.
>
> One note on who did what. The proposal split the work: I had the solver
> side, Shreya had the interface, the art and the independent test rooms. As
> the repository stands, all of it came from my agent sessions, and the
> independent test rooms are not in it yet. Slide 7 says what that costs us.

## Slide 3: Decision 1, what counts as a game state (1.5 min)

> The solver's whole job is to enumerate states, so the first decision is
> what a state is. Ours: the set of flags that are set, plus each item's
> status, in the world, in the inventory, or gone. Left out: which wall you
> are facing, the message log, and the order you picked things up. None of
> those change what is reachable.
>
> The alternative was to snapshot the whole interface state. It is the
> simplest thing to write, but every turn to another wall becomes a new
> state, and with four walls the search multiplies by four for nothing.
>
> This was decided in the proposal, before any code existed, and the agent
> built it from the proposal alone. The state got a sorted canonical key so
> that two states with the same flags in different order are one state; the
> current wall lives only in the save file, never in the engine; and the
> save-reload test the proposal asked for checks that the solver's verdict is
> identical with or without it. We did not ask for the key or the test by
> name. We checked they were there.
>
> The result: the study has 138 reachable states and solves in about two
> milliseconds against a ten-second budget. The broken copy has 96, twenty of
> them dead ends. The workshop has 111. Two hundred and sixteen random
> mid-game save-reload round trips, twelve per room across eighteen rooms,
> gave identical states and identical verdicts every time.
>
> We kept it. The proposal's main risk was state explosion, and it planned
> symmetry reductions to control it. They were never needed. The state space
> stayed small enough to draw.

## Slide 4: Decision 2, codes need their clues first (1.5 min)

> A code lock, like the keypad, lists the clue flags a fair player needs
> before they could know the answer. The solver only tries the answer once
> those flags are set. The game itself still accepts a correct guess at any
> time; there is a test that confirms 4719 works before either note is read.
>
> The alternative is to let the solver guess freely. That matches the game
> exactly, but it only proves that a lucky guesser can escape. It says
> nothing about a player who plays fair.
>
> This one was the agent's decision, not ours. It made it in the first build
> and listed it in the agent log as something for us to confirm or overturn.
> We kept it, and the test room you saw me load is the reason. In broken-07
> the code is painted inside cabinet A, and the single key snaps off in
> whichever cabinet it opens first. Open B first and you can never learn the
> code. We re-ran the solver on that room this week with the clue lists
> stripped out: it passes the room as fine, twelve states, no softlock. A
> false negative. With fair play it reports the two-step softlock, take key,
> use key on cabinet B.
>
> Under the hood this splits availableActions, which is what the solver
> explores, from apply, which is what the game accepts. It is documented in
> the room format as a rule every room author must know: if your lock has a
> code, list its clues, or the solver cannot protect you.

## Slide 5: Debugging story 1, the hint that gave up early (1.5 min)

> When the solver-in-play features landed, the agent did its own check in the
> browser, and within minutes found this. In the broken study, pressing Hint
> on move one said "No hint can help: the room can no longer be won from
> here." The room is winnable in fifteen moves from there. Two of the new DOM
> tests had failed the same way: the Dead end banner was showing at the start
> of the broken room.
>
> Finding the cause: all three code paths, the hint, the banner and the
> guard, called solve() and treated any verdict other than OK as "lost". But
> solve() answers a different question. It says softlock when any dead end is
> reachable from the state, not whether this state can still win. The broken
> start is winnable and has twenty reachable dead ends, so it was labelled
> lost. The solver was right; the callers were asking it the wrong question.
>
> The fix: the hint now explores from the current state and takes the first
> move toward the first goal it finds. The banner and the guard call the
> harness's canReachGoal, which answers "can this state still win". The agent
> wrote the fix and two regression tests: Hint at the start of the broken
> room must begin with "Hint:", and the next step at the stuck state must be
> null.
>
> The check: 78 of 78 tests pass. The two DOM tests and the new test fail on
> the old code and pass on the new. In the browser, Hint on move one in the
> study says "Inspect Sticky note". The lesson for us was about reading a
> verdict carefully: "softlock somewhere ahead" and "lost now" are different
> facts, and the interface had conflated them.

## Slide 6: Debugging story 2, the 65-minute test run (1.5 min)

> This one was not in the code at all. npm test took 92 seconds one run, then
> 65 minutes the next, ending in a timeout, and the test that timed out only
> reads seventeen small JSON files. The same commit ran in under a minute on
> GitHub CI, and in under a second on the same laptop before the folder was
> moved. To reproduce: clone into the Desktop on a Mac with iCloud Desktop
> sync on, and run the tests twice.
>
> Finding the cause: nothing was editing files. Modification times were
> unchanged and git was clean. But Vite had already logged phantom "tsconfig
> changed" restarts, which means something was touching files underneath it.
> brctl status, the iCloud command-line tool, showed iCloud uploading Vite's
> temp folder inside node_modules mid-run and re-downloading the Vitest cache,
> so a synchronous file read blocked on a file that had been evicted to the
> cloud. Our first hypothesis was wrong: we assumed a one-time initial sync
> and expected the second run to be fast. It was slower than the first.
>
> The fix was no code change: move the repository to a folder iCloud does not
> sync, then delete and reinstall node_modules. The agent ran the diagnosis
> and the move. Afterwards the tests ran in a third of a second, the bench in
> under two milliseconds, and brctl reported zero synced items under the new
> path. The README now warns against iCloud-synced folders, so the next person
> loses five minutes instead of an afternoon.

## Slide 7: What remains (1.5 min)

> First, a case we cannot handle. Any puzzle whose outcome depends on
> something that is not a flag or an item: a timer, randomness, a counter
> like a candle with three uses, or two cooperating players. The room format
> cannot express these, so the solver never sees them, and a room that uses
> them is outside what we can prove. Separately, a room with N independent
> consumables grows roughly as three to the N states, because each one is in
> the world, held, or gone. We have not measured where the ten-second budget
> breaks.
>
> Second, what our checks do not establish, and this is the important one:
> independence of the answer key. The same agent wrote the solver and all
> fifteen test rooms. A passing suite therefore shows that the solver and the
> rooms agree with each other, not that the solver is right. A solver that was
> wrong in a consistent way, and rooms written by the same mind, would pass.
> The hint, the guard and the DOM test all use the solver as their oracle, so
> they inherit the same blind spot. Only the harness's separate search stands
> outside that loop. And the DOM test runs in happy-dom, not a real browser.
>
> Next: someone who has not read the solver rewrites the test rooms. The
> proposal assigns that to Shreya. If all ten broken rooms are still caught
> and all five good ones still pass, the pass means something. Then the same
> click-through in a real browser with Playwright, and a generated family of
> rooms with one to twelve consumables, to plot states and solve time against
> N and find where the budget breaks.

## Slide 8: Figure, every reachable state (30 s)

> This is the picture from the demo, side by side. Left, the broken study:
> 96 states, 211 actions between them, time running left to right. Grey can
> still win, red is a dead end, green is escaped. All twenty red states sit
> downstream of using the key on the right cabinet. Right, the real study:
> 138 states and no red. Both come from the same search the solver runs; the
> game draws the live version in its solver panel with your own state in
> amber, and npm run graph writes the SVG.

## Slide 9: Figure, the front door and the room behind it (30 s)

> Left is the title screen, the manor at night. Right is the study as a box
> in perspective, with the pocket watch keeping real time, the moonlit window,
> and the notes opening on a floor plan that inks in as you visit walls. All
> of this is presentation. The rules and the solver have not changed since
> the first build, and all 78 tests still pass. The repository, the agent log
> and the live build are on slide 1. Questions?

---

## If asked

- **How big is the code?** About 5,400 lines of TypeScript in 66 files.
- **How does the solver work?** Breadth-first search from the start state
  over availableActions and apply, then a backward walk from every winning
  state. Any reachable state the backward walk never touches is a softlock,
  and because BFS discovers states in order of distance, the first such state
  has the shortest trace.
- **How fast?** The study, 138 states, in about 2 ms. The budget is 10 s.
- **Why does the game accept a guessed code if the solver won't?** The game
  models a player; the solver models a fair player. Proving that a lucky
  guesser can escape proves nothing about the room.
- **What did you write by hand?** The proposal and the prompts. The agent
  wrote the code, the rooms, the tests and the docs; the checks it cannot
  edit decide whether its work is accepted, and I reviewed every result in
  the browser.
- **What would a wrong solver look like?** Consistently wrong in a way the
  rooms it also wrote agree with. That is the gap slide 7 names, and
  independently written test rooms are the fix.
- **Why is the dead-end warning off by default?** So the demo can show the
  banner, and so a designer can walk into a trap on purpose to see it.
- **Did the 3D and sound work change anything the solver sees?** No. Those
  commits touch only the web folder and the presentation fields of the room
  files; the test count and every verdict are unchanged.
