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
