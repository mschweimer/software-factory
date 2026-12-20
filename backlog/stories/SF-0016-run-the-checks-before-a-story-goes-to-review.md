---
id: SF-0016
title: "Run the checks before a story goes to review"
type: tech-story
status: ready
priority: 1
forecast_tokens: 350000
actual_tokens: 0
branch: null
pr: null
review_retries: 0
qa_retries: 0
created: 2026-12-15
updated: 2026-12-20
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

## Review

## QA Report

## Log

- 2026-12-15T22:20Z created (Product Owner)
- 2026-12-20T21:57Z draft → refinement (Product Owner)
- 2026-12-20T22:04Z refinement → awaiting-approval (Architect)
- 2026-12-20T22:06Z awaiting-approval → ready (Human)
