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
