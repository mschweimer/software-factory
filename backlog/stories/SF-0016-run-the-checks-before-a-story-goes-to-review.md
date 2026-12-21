---
id: SF-0016
title: "Run the checks before a story goes to review"
type: tech-story
status: done
priority: 1
forecast_tokens: 350000
actual_tokens: 0
branch: story/SF-0016-run-the-checks-before-a-story-goes-to-review
pr: https://github.com/mschweimer/software-factory/pull/8
review_retries: 0
qa_retries: 0
created: 2026-12-15
updated: 2026-12-21
---

## Story

As the human, I want the Developer to hand over only work that passes the project's checks and
that the Developer has checked against the principles, so that review rounds find fewer avoidable
problems.

Measured on SF-0002: fixing the findings of review round 1 and the second review used about 20 %
of the story's tokens. Today the check commands (test, lint, typecheck) run only at
`qa → awaiting-merge`. They should also run at `in-progress → review`. In addition, the Developer
checks its own change against the project's `principles` before it reports back, for example for
duplicated code, which caused a blocking finding in SF-0002.

Green checks alone would not have prevented the findings of SF-0002 (a gap in the guard's logic
and duplicated test helpers); the self-check is meant for the second kind.

Defaults this story assumes:

- The checks at `in-progress → review` behave exactly as they already do at
  `qa → awaiting-merge`: the same configured commands, a command set to `null` is skipped, and a
  project with no `commands` at all is refused with the same message. This applies to every move
  to review, including the one after fixing findings from review or QA.
- When the move to review is refused because a check fails, `/factory:implement` sends the
  Developer back to fix it, as it already does for open tasks and uncommitted changes.
- The self-check is an instruction to the Developer, not a CLI gate, and adds no checklist to the
  story file (Q1). The enforced check of the principles stays the Reviewer's round, which the CLI
  accepts only with every principle ticked.
- The self-check applies both after finishing the tasks and after fixing the findings of a review
  or QA round. The Developer's report names only the principles for which it found and fixed
  something, with what it fixed, plus one line saying that it found nothing for the others (Q2).
  This keeps the report short, in the same spirit as SF-0018 for review rounds.
- Slow checks must not make a move look failed. `/factory:implement` and `/factory:qa` tell the
  caller to give `factory transition` the time the checks need instead of the Bash tool's default
  of 2 minutes. This covers the move to review and the move to awaiting-merge (Q3).

## Acceptance Criteria

```gherkin
Scenario: Work with passing checks goes to review
  Given a story in "in-progress" with all tasks done, its code committed and all checks passing
  When the Developer moves it to "review"
  Then the story is in "review"

Scenario: A failing check keeps the story in progress
  Given a story in "in-progress" with all tasks done and its code committed
  And its test command fails
  When the Developer moves it to "review"
  Then the move is refused and the story stays in "in-progress"
  And the message names the failed command and the end of its output

Scenario: A switched-off check is skipped
  Given a story in "in-progress" with all tasks done and its code committed
  And the lint command is set to null in factory.config.json and would fail if it ran
  And all other checks pass
  When the Developer moves it to "review"
  Then the story is in "review"

Scenario: A project without check commands cannot move to review
  Given factory.config.json has no "commands"
  And a story in "in-progress" with all tasks done and its code committed
  When the Developer moves it to "review"
  Then the move is refused and the story stays in "in-progress"
  And the message says that no commands are configured and how to switch one off

Scenario: The Developer is sent back when a check fails
  Given "/factory:implement" runs for a story
  And the move to "review" is refused because a check fails
  When the skill handles the refusal
  Then it starts the Developer again with the failed command and its output to fix

Scenario: The Developer reports the principles it fixed something for
  Given the Developer has finished the tasks of a story or fixed the findings of a round
  And its self-check found duplicated code, which it removed
  When it reports back
  Then the report names "No duplication" and what it fixed for it
  And one line says that it found nothing for the other principles
  And the report does not list the other principles one by one

Scenario: The Developer reports a self-check without findings
  Given the Developer has finished the tasks of a story or fixed the findings of a round
  And its self-check against the principles found nothing
  When it reports back
  Then the report says in one line that it found nothing for any principle

Scenario: Slow checks do not make the move to review look failed
  Given the project's checks take longer than 2 minutes and pass
  And "/factory:implement" runs for a story with all tasks done and its code committed
  When the skill moves the story to "review"
  Then it gives "factory transition" the time the checks need
  And the story is in "review"

Scenario: Slow checks do not make the move to awaiting-merge look failed
  Given the project's checks take longer than 2 minutes and pass
  And "/factory:qa" runs for a story that has passed QA
  When the skill moves the story to "awaiting-merge"
  Then it gives "factory transition" the time the checks need
  And the story is in "awaiting-merge"
```

## Open Questions

<!-- "- [ ] Q1: ..." while open, "- [x] Q1: ... → Answer: ..." once answered. -->

- [x] Q1: Should the Developer's self-check against the principles be enforced by the CLI, or stay
  an instruction in the prompt? → Answer: Prompt only. The Reviewer's round stays the enforced
  check; no extra checklist in the story file.
- [x] Q2: Should the Developer's report list all configured principles one by one, or only those
  with findings? → Answer: Only the principles where it found and fixed something, plus one line
  that it found nothing for the others (in line with SF-0018).
- [x] Q3: How should the story handle the 2-minute default timeout of the Bash tool when
  `factory transition` runs slow checks? → Answer: The implement and qa skills tell the caller to
  give `factory transition` the time the checks need. This covers both the move to review and the
  move to awaiting-merge.

## Technical Notes

<!-- Architect, during refinement -->

**Affected files**

- `plugin/cli/gates.ts`: `GATES["in-progress review"]` is `tasksDone` today. The `Gate` type
  already receives a lazy `checkCommands: () => Problems`, used only by `"qa awaiting-merge"`.
  The new gate is `tasksDone(story)` plus `checkCommands()`, so every move to review runs the
  checks, including the one after `review → in-progress`, `qa → in-progress` and
  `awaiting-merge → in-progress` (all keyed on the same transition).
- `plugin/cli/checks.ts`: `runCheckCommands` is reused unchanged. It already skips `null`
  commands, refuses an empty `commands` object with the "set one to null to switch it off"
  message, and reports the command name, the command and the last 20 lines of output. That
  covers scenarios 2 to 4 without new logic.
- `plugin/cli/commands/workflow.ts`: `transition` already passes
  `() => runCheckCommands(config, root)` to every gate and runs `requireCommittedCode` before the
  gate, so uncommitted code is refused before any check runs. No change expected.
- `plugin/skills/implement/SKILL.md` step 4: today it sends the Developer back only for open
  tasks and uncommitted changes. It must also send it back with the failed command and its
  output (scenario 5), then try the move again. The same step must tell the caller to give
  `factory transition $0 review` the time the checks need (scenario 8).
- `plugin/skills/qa/SKILL.md` step 7: runs `factory set`, `factory transition $0 awaiting-merge`
  and `factory save` in one sentence. The `transition` call there needs the same timeout hint
  (scenario 9). The other `transition` calls in both skills (`blocked`, `in-progress`) run no
  checks and need no hint.
- `plugin/agents/developer.md`: the steps are written "For each task"; fixing findings from a
  rejected round has no explicit steps. The self-check against the configured principles must
  apply to both paths: after the last task and after fixing the findings of a round. The
  closing "Finish with a short report" paragraph must ask for the self-check result in the form
  of scenarios 6 and 7: name only the principles it found and fixed something for, with what it
  fixed, plus one line that it found nothing for the others; or a single line that it found
  nothing for any principle. It must not list the principles one by one. Step 3 (run the checks)
  already exists and stays. Step 2 already says every line follows the principles; the
  self-check is a separate review of the finished change, so it belongs after the task loop, not
  inside step 2.
- Documentation: `docs/concept.md` §5.3 lists check commands only under the Definition of Done;
  the `in-progress → review` gate (tasks ticked, code committed, checks pass) needs its own entry.
  `README.md` describes `commands` as "Checks that must pass before a story is done"; it must say
  they also run before review. Principle 9 in `docs/concept.md` §3 may mention the Developer's
  self-check next to the Reviewer's.

**Tests**

- `test/workflow.test.ts` "Definition of Done checks scenarios, criteria, commands and the pull
  request" (line ~310) configures a failing `test` command and then calls `reachQa`, which moves
  through review. With this story that move is refused, so the test must reach QA with passing
  commands first and only then make a command fail. `factory.config.json` lies outside
  `backlog/`, so the changed config must be committed before `qa → awaiting-merge`
  (`requireCommittedCode`). The `{ ...NODE, lint: null }` style of config used there can be reused
  for scenario 3.
- All other tests that reach review use `NODE` (`node -v`) from `test/helpers.ts`, so they keep
  passing. A failing command for the new tests: `node -e "process.exit(3)"`, as in the existing
  test.
- Scenarios 1 to 4 are CLI behaviour and get tests in `test/workflow.test.ts`. Scenarios 5 to 9
  are prompt behaviour in skill and agent files; no test reads those files today
  (`test/plugin.test.ts` covers only the plugin folder, the hooks and Node versions). QA checks
  them by reading the files and, where useful, by a run with `claude --plugin-dir` in a
  temporary project, as `CLAUDE.md` describes.

**Decisions taken**

- The checks run whenever the move to review is attempted, even if tasks are still open, so the
  refusal lists every problem at once. This matches `qa → awaiting-merge`, which also runs them
  next to its other problems.
- No new `factory check review` subcommand: nothing would use it.
- The skills cannot know how long a project's checks take, so the hint asks for the longest
  timeout the shell tool allows for that one call (10 minutes for the Bash tool), worded for
  both the Bash and the PowerShell tool that the skills' `allowed-tools` permit. No new config
  field for the expected duration: nothing else would use it.
- No timeout inside `runCheckCommands`: a CLI-side limit would refuse slow but passing suites,
  which contradicts scenarios 8 and 9.

**Risks**

- The checks now run twice per round: once by the Developer (step 3) and once by `transition`.
  For a slow test suite that costs wall time, not tokens.
- `spawnSync` in `runCheckCommands` has no timeout, and both skills run `factory transition`
  through the shell tool, whose default timeout is 2 minutes. Today a suite slower than that
  makes `qa → awaiting-merge` (`plugin/skills/qa/SKILL.md` step 7) look failed; with this story
  the same holds for `in-progress → review` (`plugin/skills/implement/SKILL.md` step 4). The
  hint in both skills covers suites up to the tool's maximum of 10 minutes. A suite slower than
  that still times out in the foreground; running the call in the background would cover it,
  but nothing in this project needs that today.
- A timed-out call gives no refusal message, so the skill cannot tell a slow suite from a
  failing one. The hint is what prevents that case; the plan should not add retry logic for it.
- The timeout hint is the same knowledge in two skills. Each skill is a self-contained prompt
  with its own copy of the shared preamble already, so a short sentence in each is consistent
  with the existing files; a shared include does not exist for skills.
- The self-check is a prompt instruction only (as the story decides); the CLI cannot enforce it.

**Principles in the affected code**

- No violations found in `gates.ts`, `checks.ts` or `workflow.ts` that this change would have to
  work around. `"qa awaiting-merge"` is an inline lambda in `GATES`; the new gate should be a
  named function (for example `readyForReview`) so that the table stays readable, rather than a
  second inline lambda.

## Readiness

<!-- Ticked copy of each "definitionOfReady" entry from factory.config.json -->

## Plan

<!-- Architect, during planning: approach, then tasks as "- [ ] T1: ..." -->

**Approach.** The CLI already has everything for the checks: `runCheckCommands` in
`plugin/cli/checks.ts` and the lazy `checkCommands` that `transition` hands to every gate. The
`in-progress review` entry in `GATES` gets a named gate `readyForReview` that returns the problems
of `tasksDone(story)` followed by `checkCommands()`, the same composition `qa awaiting-merge` uses.
Everything else is prompt text: `/factory:implement` sends the Developer back on any refusal of
the move to review, both skills give the calls that run the checks the longest shell timeout, and
the Developer agent gets a self-check against the principles before it reports, for both paths
(tasks finished, findings fixed).

**Responsibilities and dependencies.** `gates.ts` stays domain logic: the gate knows only that
checks must pass, not how they run; `checks.ts` keeps the I/O and `workflow.ts` keeps wiring them
together, so no dependency changes direction. `checks.ts` is not touched. In the tests, the three
steps "start, tick the plan, move to in-progress" exist inline in several tests and in `reachQa`;
the new tests need them too, so T1 extracts them into a `reachInProgress` helper that `reachQa`
calls, instead of adding more copies. No further refactoring is needed.

**Decisions taken in planning.**

- `readyForReview(story: Story, _config: Config, checkCommands: () => Problems)` has the `Gate`
  signature so that it goes into the table by name, like `definitionOfReady` and `planWritten`.
  It calls `checkCommands()` even when tasks are open, so one refusal lists every problem.
- `/factory:qa` step 4 (`factory check $0 dod`) runs the same checks as step 7. Without the
  timeout hint there, a slow suite would make step 4 look failed and scenario 9 could never reach
  step 7, so step 4 gets the hint too.
- The timeout hint names the value: "the longest timeout the shell tool allows (600000 ms)",
  because it runs the project's checks. One sentence per call, no shared include (see Risks).
- The skill sends the Developer back with the refusal message as it is; the Developer's own
  rule "stop after three failed attempts at the same problem" limits the loop, so the skill adds
  no counter of its own.

- [x] T1: Run the check commands at `in-progress → review`. In `plugin/cli/gates.ts` add
  `readyForReview` and use it for `"in-progress review"`. In `test/helpers.ts` add
  `reachInProgress(p)` (start the story, tick `T1`, move to `in-progress`) and let `reachQa` use it.
  In `test/workflow.test.ts`:
  - New test "the move to review runs the check commands" with
    `{ commands: { test: 'node -e "console.log(\'boom\'); process.exit(3)"', lint: null } }`:
    `reachInProgress`, the move to review throws with `Command "test" failed`, the command and
    `boom`, and does not mention `lint`; the status stays `in-progress`. Then write a config with
    `test: "node -v"` and `lint: null`, commit it, and the move succeeds to `review`
    (scenarios 1, 2, 3).
  - New test "a project without check commands cannot move to review": `project(t, {})`,
    `reachInProgress`, the move throws `No "commands" configured` and `set one to null to switch
    it off`; the status stays `in-progress` (scenario 4).
  - Adapt "Definition of Done checks scenarios, criteria, commands and the pull request": start
    with `NODE` plus `definitionOfDone`, `reachQa`, then write the config with the failing `test`
    command and `lint: null` and commit it before `finish`, so the existing assertions hold.
  - "missing commands do not pass silently" stays as it is.
  Docs of the gate: `docs/concept.md` §4.1 label `in_progress --> review` becomes "tasks done,
  committed, checks pass"; §5.3 gets a third block "**Ready for review** (`in-progress` →
  `review`, also after review, QA or the human sent the story back)" with "All plan tasks ticked,
  everything committed" and "Configured check commands pass". `README.md`: the `commands` row
  says the checks must pass before a story goes to review and before it is done.
  Proof: `npm test`, `npm run typecheck`, `npm run lint`.
- [x] T2: Make the skills handle the checks at the move. `plugin/skills/implement/SKILL.md`
  step 4: run `factory transition $0 review --by Developer` with the longest timeout the shell
  tool allows (600000 ms), because it runs the project's checks; if it is refused for open tasks,
  uncommitted changes or a failed command, start `factory:developer` again with the refusal
  message to fix, then try the move again; a `BLOCKED:` report goes to step 3 (scenarios 5, 8).
  `plugin/skills/qa/SKILL.md`: step 4 (`factory check $0 dod`) and the `factory transition $0
  awaiting-merge` call in step 7 get the same timeout sentence; step 7 is split so that the
  transition is its own sentence (scenario 9). The `blocked` and `in-progress` transitions get
  no hint. Proof: QA reads both files and runs `/factory:implement` with a failing and with a slow
  (over 2 minutes, passing) check in a temporary project with `claude --plugin-dir`.
- [x] T3: Add the Developer's self-check. `plugin/agents/developer.md`: the intro says that fixing
  findings also follows steps 1 to 4 for each finding (code, tests, checks, commit). A new section
  "Before you report" applies after the last task and after the last finding: read the whole
  change of this run and check it against every principle from `show`, for example for
  duplicated code; fix what breaks one, run the checks and commit as in steps 3 and 4. The
  closing report paragraph adds the self-check result: for each principle it fixed something
  for, the principle's name and what it fixed, then one line that it found nothing for the
  others; if it found nothing at all, one line saying so; never the principles one by one
  (scenarios 6, 7). `docs/concept.md` principle 9 says the Developer checks its change against
  the principles before it reports, and that the Reviewer's round stays the enforced check.
  Proof: QA reads the file and checks a Developer report from a run in a temporary project.

## Review

### Round 1

- **Note** `test/workflow.test.ts:330` and `test/workflow.test.ts:350` — "write `factory.config.json`, then commit it" now appears twice; a small `p.configure(config)` helper next to `p.write` would keep the sequence in one place if a third test needs it.
- **Note** `test/workflow.test.ts:315` — the plan's decision that the checks run even when tasks are open (`readyForReview` in `plugin/cli/gates.ts:72`) has no test; an open `T1` plus a failing command reaching the refusal with both "Open task" and `Command "test" failed` would pin it.
- **Note** `plugin/skills/implement/SKILL.md:19` — the loop "start `factory:developer` again, then try the move again" has no bound of its own; each restart is a fresh Developer, so its "three failed attempts" rule does not count across restarts. When the Developer's own check run passes but the one in `transition` fails (for example a slow suite that times out in the Developer's shell), the skill can loop. Accepted in planning; worth watching.
- **Note** `plugin/agents/developer.md:16` — step 3 runs the checks with the shell tool's default timeout of 2 minutes, so a slow suite can look failed to the Developer too. Outside the scenarios of this story.
- [x] Single responsibility: every module, class and function has one reason to change — `readyForReview` only composes the gate; running the commands stays in `checks.ts`, wiring in `workflow.ts`
- [x] Open/closed: new behaviour is added next to existing code, without rewriting unrelated parts of it — one new gate function and one table entry; `tasksDone`, `runCheckCommands` and `transition` are unchanged
- [x] Liskov substitution: every implementation can replace what it implements without surprising the caller — `readyForReview` has the `Gate` signature and returns `Problems` like every other gate
- [x] Interface segregation: no caller depends on functions, methods or fields it does not use — `readyForReview` takes only what the positional `Gate` signature forces (`_config` to reach `checkCommands`); `reachInProgress` exposes nothing beyond the project
- [x] Dependency inversion: domain logic does not depend on details such as I/O, frameworks or the command line — `gates.ts` receives the lazy `checkCommands` and never spawns a process itself
- [x] Meaningful names: names say what things are and do, without abbreviations or a comment to explain them — `readyForReview`, `reachInProgress`, `failing`, `review`
- [x] Small functions: every function does one thing on one level of abstraction — `readyForReview` is one line; each new test checks one gate
- [x] No duplication: every piece of logic and knowledge exists once — `runCheckCommands` and `tasksDone` are reused, `reachInProgress` replaces three inline copies and is used by `reachQa`; the repeated timeout sentence in the skills is the accepted per-prompt copy (Risks)
- [x] No dead code: no unused code, commented-out code or leftover debug output — nothing unused left; `startStory` is still imported and used
- [x] Comments explain why, not what — the comment on `readyForReview` says why it runs the checks even with open tasks
- [x] Explicit errors: nothing fails silently, and errors say what went wrong — a failed command is refused with its name, command and output tail; missing `commands` is refused with how to switch one off; both are tested
- [x] Keep it simple: no abstraction, option or generality without a current use — no new config field, subcommand or timeout logic; only one gate function and one test helper with three callers

**Verdict:** approved

## QA Report

### Round 1

- [x] Work with passing checks goes to review — ran the branch CLI (`node plugin/cli/factory.js`) in a scratch git project: with all tasks ticked, everything committed and passing commands, `transition 1 review --by Developer` printed "SF-0001: in-progress → review" and the status became `review`; `test/workflow.test.ts` "the move to review runs the check commands" covers the same and passes
- [x] A failing check keeps the story in progress — failing `test` (exit 3) and `lint` (exit 9): the refusal listed `Command "test" failed (<command>):` and `Command "lint" failed (...)`, each with its output; with 30 lines of stdout plus one stderr line, only the last 20 lines were shown (line12 to line30 and ERR-last); a missing program was reported with the shell's message; the status stayed `in-progress` each time. With an open task as well, one refusal listed "Open task: T1" and both failed commands; uncommitted code was refused with "Commit or undo these changes first" before any check ran
- [x] A switched-off check is skipped — `{"test":"node -v","lint":null,...}` committed: the move to review passed and the status became `review`; the automated test also asserts that the refusal does not mention `lint`
- [x] A project without check commands cannot move to review — after `review → in-progress` (changes requested), configs with no `commands` key and with `"commands": {}` were both refused with `No "commands" configured in factory.config.json (set one to null to switch it off)`, and the status stayed `in-progress`. This means the checks also run on a later move to review
- [x] The Developer is sent back when a check fails — real run of `/factory:implement SF-0001` with `claude -p --plugin-dir F:/repos/software-factory/plugin` (the transcript shows the plugin loaded from that path) in a scratch project. The test command was made to fail only when the factory CLI ran it. The skill ran `factory transition SF-0001 review` and got "Command "test" failed ... FAIL hello.js --loud shouts ...". It then started `factory:developer` again with a prompt that contained the full refusal message, meaning the failed command and its output. The new failure was outside the story's scope, so the Developer replied `BLOCKED:` and the skill explained the problem to the user, as step 3 says
- [x] The Developer reports the principles it fixed something for — in the same run the plan said "create bye.js by copying hello.js". The Developer's report said: "**Self-check:** For "No duplication", I fixed the copy that T2 planned by sharing one module, and the tests share one helper (`test/run-script.js`) to start the scripts. I found nothing for the other principles." It did not list the other principles
- [x] The Developer reports a self-check without findings — the second Developer of the first run and the Developer of the second run each reported one line: "I changed no code in this run, so I found nothing against any principle" and "I read the whole change on the branch against the principles and found nothing to fix for any of them"
- [x] Slow checks do not make the move to review look failed — second real `/factory:implement` run, where the test command takes 130 s when the factory runs it and passes: the skill called `factory transition SF-0001 review --by Developer` with `"timeout":600000`, the check ran from 22:34:04 to 22:36:14, the call printed "SF-0001: in-progress → review", and the story was saved in `review`
- [x] Slow checks do not make the move to awaiting-merge look failed — real `/factory:qa SF-0001` run (`gh` replaced by a stub that prints a PR URL, branch pushed to a local bare remote): the skill gave both `factory check SF-0001 dod` and `factory transition SF-0001 awaiting-merge --by QA` `"timeout":600000`, the 130 s check ran from 22:38:35 to 22:40:45 and passed, and the story ended in `awaiting-merge` with its `pr` set. The CLI on its own also waited 130 s at `qa → awaiting-merge` and passed
- [x] Skills, agents and documentation match the new behaviour — `plugin/skills/implement/SKILL.md` step 4 and `plugin/skills/qa/SKILL.md` steps 4 and 7 have the timeout hint and the sending back. `plugin/agents/developer.md` has "Before you report" and the report format. `docs/concept.md` covers it in §3 principle 9, the §4.1 diagram and §5.3 "Ready for review". In `README.md` the `commands` row says the checks run before review. No other skill, agent or doc says that the checks run only at the Definition of Done

Checks: test passed (100 of 100), lint passed, typecheck passed

Notes (no failure):
- In Claude Code 2.1.332 a foreground shell call is moved to the background after 180 s, even with `timeout: 600000` (seen twice in this QA session). Checks that run between 2 and 3 minutes now pass, as the runs above show. With slower checks the skill gets a "moved to the background" notice rather than a refusal, so it has to wait for the result. The skill text does not cover that case.
- If every command is `null`, the move to review passes. `qa → awaiting-merge` behaves the same way, as the story requires.
- The "No commands configured" refusal also starts the Developer again in `/factory:implement` step 4. The Developer cannot change `factory.config.json`, so it can only answer `BLOCKED:`.

**Verdict:** passed

## Log

- 2026-12-15T22:20Z created (Product Owner)
- 2026-12-20T21:57Z draft → refinement (Product Owner)
- 2026-12-20T22:04Z refinement → awaiting-approval (Architect)
- 2026-12-20T22:06Z awaiting-approval → ready (Human)
- 2026-12-20T22:06Z ready → planning (Architect)
- 2026-12-20T22:08Z planning → in-progress (Architect)
- 2026-12-20T22:19Z in-progress → review (Developer)
- 2026-12-20T22:22Z review → qa (Reviewer)
- 2026-12-20T22:43Z qa → awaiting-merge (QA)
- 2026-12-21T21:21Z awaiting-merge → done (Factory)
