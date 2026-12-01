# Demo script

Target: about eight minutes. Start with `npm run dev` open on **The Locked
Study**, with no save (click **Restart** if there is one).

## 1. Escape the room (about 4 minutes)

Desk wall: **Look** at the sticky note ("The code starts with 4 7"). Door wall:
**Look** under the rug ("...ends with 1 9"). Desk wall: lockbox → **Enter a
code** → `4719` → brass token.

Show a rejection first: type `0000`. "The keypad buzzes. Wrong code." The log
shows the rejection in red and the state is unchanged.

Bookshelf wall: **Take cipher card** from the top shelf. Desk wall: select the
card in the inventory, click the scratches → "THE FUSE IS BEHIND THE CLOCK".
Click the clock → **Take fuse**.

Show a rejection: select the fuse, click the lockbox. "You can't use the fuse
there." The fuse is still in the inventory.

Utility corner: select the fuse, click the fuse box. Then **Flip the breaker**.
The scene brightens.

**Save, reload, resume.** Click **Save**, then reload the browser tab. The log
says "Resumed your saved game", the lights are still on, the inventory is the
same, and the fuse is still gone.

Bookshelf wall: **Look** at the painting (now readable: blue, yellow, red,
green). Books → **Arrange** → blue, yellow, red, green → **Set the books**. The
hidden drawer appears: take the silver token and the small key.

Door wall: **Insert the tokens** with only two tokens. "You don't have three
tokens yet." Nothing moves.

Utility corner: use the key on the **left** cabinet, take the gold token. (Use
it on the right cabinet too if you like: the key stays with you.) Door wall:
**Insert the tokens**. Done.

Stuck at any point? Press **Hint**: it is the solver's next move on a shortest
path, and it counts against you on the win screen next to **par**.

## 2. Catch the planted softlock (about 3 minutes)

Switch the room picker to **The Locked Study (broken: key is consumed)**. The
only difference is that the key snaps off in whichever cabinet it opens.

Click **Run solver**. In a few milliseconds it reports a softlock and prints the
shortest path to it, ending with "Use Small key on Right cabinet", and the
stuck state: the key is gone and the gold token is still in the world.

Under the text is the state graph: 96 dots, time running left to right, the
20 red ones are the dead ends, all of them downstream of the key.

Now play it: in the broken copy, follow the trace to the hidden drawer, take
the key, and use it on the **right** cabinet. The red **Dead end** banner
appears at once. Restart, tick **Warn before dead ends**, do it again: this
time the game stops you with "This would trap you" and offers to do it anyway.

Switch back to **The Locked Study** and run the solver again: "OK: every
reachable state can still win", with the shortest winning sequence and a graph
with no red.

Optionally, **Load room…** with `rooms/workshop.json` to show a second room
that needed no code, or with a deliberately broken file to show the validator
listing every problem by path.

Optionally, from a terminal:

```bash
npm run suite
```

shows all 17 rooms, their verdicts, the time each took, and that every trace
replays to a genuinely stuck state.

## 3. Checks (about 1 minute)

```bash
npm test
```

Points to make: the softlock suite is 10 broken and 5 good rooms with an answer
key agents cannot edit; every trace is replayed through the real engine;
save/reload is tested by stopping random play at random points; the speed
check prints the time for the full room.
