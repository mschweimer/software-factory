---
id: SF-0017
title: "Commit the story file with every transition"
type: tech-story
status: awaiting-merge
priority: 1
forecast_tokens: 350000
actual_tokens: 0
branch: story/SF-0017-commit-the-story-file-with-every-transition
pr: https://github.com/mschweimer/software-factory/pull/9
review_retries: 0
qa_retries: 0
created: 2026-12-15
updated: 2026-12-21
---

## Story

As the human, I want each move of a story to need one call instead of two, so that the
orchestrating session uses fewer tokens.

Measured on SF-0002: the main sessions that run the skills used about 23 % of the story's tokens.
Their context starts at about 73k tokens, and every call reads it again. Today every skill runs
`factory save` right after `factory transition` or `factory start`. From now on `transition` and
`start` commit the story file themselves, as `approve` and `sync` already do. `save` stays for
content changes without a move.

What this means in detail:

- Every successful `transition` commits the story file on the branch the story lives on: the
  base branch before planning, the story branch from planning on. This includes moves to
  `refinement` and `blocked`, so refining a story now leaves one more commit on the base branch.
- `factory start` (ready → planning) commits the story file as well, on the story branch it
  creates or switches to, with the message `chore(backlog): <id> planning`. The base branch gets
  no commit from it. This way every move is in the history: `factory list` on the base branch
  shows the started story as `planning`, and switching back to the base branch before
  `in-progress` does not carry a modified story file along.
- The commit contains the story file as it is after the move, including what the agents wrote
  into it before (for example a Review round, a QA report or the `pr` field). Nothing else is
  committed, not even other story files.
- The message follows the existing convention `chore(backlog): <id> <new status>`, and the
  output of `transition` and `start` names the commit, as `approve` does today.
- Default taken from `approve`: if git refuses the commit (for example a failing commit hook),
  `transition` or `start` fails with git's reason, the story keeps its new state in the working
  tree, and `factory save` commits it once the cause is fixed. For `start` the story branch
  stays created and checked out.
- The skills drop every `factory save` that only followed a move. A `save` stays where content
  changed without a move, for example before pushing in `/factory:qa` or when refinement stops
  with open questions.

## Acceptance Criteria

```gherkin
Scenario: A transition commits the story file
  Given story SF-0001 in "in-progress" on its branch
  When the Developer moves it to "review"
  Then the story file is committed on that branch with the message "chore(backlog): SF-0001 review"
  And the output of the transition names this commit

Scenario: A move before planning is committed on the base branch
  Given story SF-0001 in "draft" on the base branch
  When the Product Owner moves it to "refinement"
  Then the story file is committed on the base branch with the message "chore(backlog): SF-0001 refinement"

Scenario: Starting a story commits it on the new story branch
  Given story SF-0001 in "ready" on the base branch without a story branch
  When the Architect runs "factory start SF-0001"
  Then the story branch is created and checked out
  And the story file is committed on the story branch with the message "chore(backlog): SF-0001 planning"
  And the output of start names this commit
  And the base branch has no new commit

Scenario: A started story shows as planning on the base branch
  Given story SF-0001 was started with "factory start"
  When the human switches back to the base branch
  Then the story file on the base branch has no uncommitted changes
  And "factory list" shows SF-0001 in "planning"

Scenario: Starting a story that already has its branch commits on that branch
  Given story SF-0001 in "ready" that already names its story branch, checked out
  When the Architect runs "factory start SF-0001"
  Then the story file is committed on that branch with the message "chore(backlog): SF-0001 planning"

Scenario: A move to blocked is committed
  Given story SF-0001 in "in-progress" on its branch
  When the Developer moves it to "blocked" with a note
  Then the story file is committed with the message "chore(backlog): SF-0001 blocked"

Scenario: The commit includes what the agents wrote into the story
  Given the Reviewer wrote a review round into story SF-0001 without committing it
  When the story is moved from "review" to "qa"
  Then the commit contains the review round and the new state

Scenario: A refused transition commits nothing
  Given a story whose gate is not met
  When an agent tries to move it
  Then the transition is refused
  And no commit is made
  And the story file keeps its previous state

Scenario: Only the story file is committed
  Given another file in the project and another story file are changed but not committed
  When a story is moved
  Then the commit contains only the story file of the moved story
  And the other changes are still uncommitted

Scenario: A failed commit is reported
  Given git refuses to commit, for example because a commit hook fails
  When a story is moved
  Then the transition fails with the reason git gave
  And the story file keeps its new state uncommitted
  And "factory save" commits it once the cause is fixed

Scenario: A failed commit on start is reported
  Given git refuses to commit, for example because a commit hook fails
  When the Architect runs "factory start" for a story in "ready"
  Then start fails with the reason git gave
  And the story branch exists and is checked out
  And the story file is in "planning" and uncommitted
  And "factory save" commits it once the cause is fixed

Scenario: save still commits content changes
  Given an agent changed the Plan of a story without moving it
  When it runs "factory save"
  Then the story file is committed

Scenario: Skills no longer save after a transition
  Given the skills of the plugin
  When a skill moves a story with "factory transition" or "factory start"
  Then its instructions do not run "factory save" for that move
  And they still run "factory save" where the story content changed without a move
```

## Open Questions

<!-- "- [ ] Q1: ..." while open, "- [x] Q1: ... → Answer: ..." once answered. -->

- [x] Q1: Should `factory start` (ready → planning, creates the story branch) also commit the story file? Options: (a) yes, commit "chore(backlog): <id> planning" on the new branch, so every move is in the history and `factory list` on the base branch sees "planning" through the branch; (b) no, keep `start` as it is, its change is committed with the next transition to `in-progress`. Recommended: (a), because the story promises a commit with every move and `start` is the only move left without one. → Answer: (a) yes, `factory start` commits "chore(backlog): <id> planning" on the new story branch, through the same helper as `transition` and `approve`.

## Technical Notes

<!-- Architect, during refinement -->

**Affected code**

- `plugin/cli/commands/workflow.ts`: `transition()` ends with `saveStory(story)` and returns
  `"<id>: <from> → <to>"`. It already calls `requireStoryBranch` before the gate, so the branch
  rule ("base branch before planning, story branch from planning on") is checked before anything
  is written. `approve()` shows the target pattern: `saveStory` then `commitStory`, and the
  output appends what `commitStory` returns (`Committed on <branch>: <message>`).
  `start()` checks `ready`, the base branch (or the branch the story already names) and a clean
  tree, runs `git switch --create <branch>` and sets `branch` only for a story without one, then
  `recordMove` and `saveStory`, and returns `"<id>: planning on branch <branch>"` without a
  commit. The commit goes after `saveStory`, so it lands on the story branch: before the switch
  the story file is unchanged, so the base branch gets nothing ("the base branch has no new
  commit" needs no extra code). A story that already names its branch passed
  `requireStoryBranch` on that branch, so its commit lands there too.
  `sync()` commits with `commitFile` directly.
- `plugin/cli/commands/branches.ts`: `commitStory()` checks the branch, returns
  `"Nothing to commit."` for an unchanged file, builds the default message
  `chore(backlog): <id> <status>` and calls `commitFile`. It can be reused as is for
  `transition` and `start`; after a move the file always differs (Log entry, `updated`), so the
  output always names a commit. For `start` its `requireStoryBranch` passes because
  `story.meta.branch` is set before the commit.
- `plugin/cli/git.ts`: `commitFile()` runs `git add -- <file>` and
  `git commit -m <message> -- <file>`. The pathspec commit takes only that file, even when other
  files are staged, so "Only the story file is committed" holds without new code (the existing
  test "save commits nothing but the story file" proves it for `save`). `git()` turns a failed
  call into `Refusal("git commit failed: <stderr>")`; git sends hook output to stderr, so the
  hook's reason reaches the message.
- Skills that run `factory save` only after a move, to be removed:
  `plugin/skills/implement/SKILL.md` steps 3 and 5, `plugin/skills/plan/SKILL.md` step 4,
  `plugin/skills/qa/SKILL.md` step 3 (both bullets) and the `save` in step 7 (the push after it
  stays), `plugin/skills/refine/SKILL.md` step 8, `plugin/skills/review/SKILL.md` step 4.
  Saves that stay because content changed without a move: `qa` step 5 (QA round before the
  push), `refine` step 6 (stop with open questions), `story` step 6 (after `factory new`).
  `plugin/skills/plan/SKILL.md` step 1 runs `factory start` without a `save` today; its text
  ("which creates the story branch") can add that it commits the story there.
- `plugin/cli/commands.ts` USAGE: the `transition` and `start` lines can say that they commit
  the story file.
- `docs/concept.md` section 7 already says that the CLI "moves the story on and commits the
  story file", and section 10 says that "from planning on, the story file is committed on the
  story branch", which covers the commit of `start`; no change is needed there.
  `README.md` does not mention `save`, `start` or `transition`.
- Tests in `test/workflow.test.ts` that call `factory save` right after a move or `start` stay
  valid, but the saves become redundant and should be dropped so the tests show the new
  behaviour: after `transition` in "a story runs from draft to done" (after
  `awaiting-approval` and `awaiting-merge`), and after `start` in "the list shows started
  stories with their real state" and "the list filters a started story by its real status".
  Without their `save`, the last two prove "A started story shows as planning on the base
  branch"; they only need an assertion that `git status --porcelain` is empty after the switch
  to `main`. `startStory()` in `test/helpers.ts` then leaves a committed story, so the tests
  built on it start from a clean tree.

**Principles in the affected code**

- No duplication: the commit message convention `chore(backlog): <id> <status>` exists twice,
  in `commitStory()` (`branches.ts`) and in `sync()` (`workflow.ts`). `sync` cannot use
  `commitStory` because it runs on the base branch while the merged story still names its story
  branch, so `requireStoryBranch` would refuse. Adding a third caller (`transition`) is the
  moment to keep the message in one place.
- No duplication: "save, then commit, then report the commit" will be written in `approve`,
  `transition` and `start`. One helper for it keeps the three moves alike (decided in Q1).
- Explicit errors: when the commit fails after `saveStory`, the move has happened but the raw
  message "git commit failed: ..." reads like a refused move. A caller that retries the
  transition then gets "cannot go from X to X". Decision taken: the failure message says that
  the story is now in the new state, gives git's reason and names `factory save <id>` as the
  next step. `approve` gets the same message through the shared helper.

**Constraints and risks**

- The commit happens after the gate and after the check commands, so a refused transition
  still writes and commits nothing ("A refused transition commits nothing" needs no new code,
  only a test that HEAD did not move).
- A failing commit leaves the story file staged with the new state. That is "uncommitted", and
  `factory save` commits it later because `isModified` also sees staged changes.
- Testing the failed commit: a `pre-commit` hook in the temporary repository that prints a
  reason to stderr and exits 1 (`core.hooksPath` or `.git/hooks/pre-commit` with mode 0755).
  Git for Windows runs it through its own `sh`, so the test works on Windows and Linux.
- The scenario "Skills no longer save after a transition" is about prompt text. It can be
  proven by a test in `test/plugin.test.ts` that reads every `SKILL.md` and fails when a step
  that runs `factory transition` also runs `factory save` or says "and save", or by QA reading
  the skills. The test is cheap and guards against regressions.
- More commits on the base branch (one per move to `refinement`, `awaiting-approval`,
  `blocked` before planning). `/factory:implement` already stops while the base branch has
  unpushed commits, so the human pushes them as before.
- `list` on the base branch reads the committed file on the story branch (`activeVersion` uses
  `git show`), so the commit of `start` is what makes it show `planning` there.
- A failed commit on `start` happens after `git switch --create`: the branch stays created and
  checked out, and the story file is in `planning` with `branch` set, staged but uncommitted,
  as the scenario wants. Running `start` again is then refused (`expectState` wants `ready`),
  so the failure message must name `factory save <id>`; `save` works because the saved
  `branch` matches the checked-out branch. Switching to the base branch at this point would
  carry the modified file along, so the message should say to fix the cause on the story
  branch. In the test, the failing hook must be installed after `approve` (which commits on
  the base branch) and before `start`.

## Readiness

<!-- Ticked copy of each "definitionOfReady" entry from factory.config.json -->

## Plan

<!-- Architect, during planning: approach, then tasks as "- [ ] T1: ..." -->

**Approach**

The three moves in `plugin/cli/commands/workflow.ts` (`approve`, `transition`, `start`) end
through one private helper `commitMove(story, context): string` that saves the story, commits it
with `commitStory` and returns what `commitStory` reports. `transition` returns
`"<id>: <from> → <to>. <committed>"`, `start` returns `"<id>: planning on branch <branch>. <committed>"`,
`approve` keeps its text. When git refuses the commit, `commitMove` catches the `Refusal` and
throws a new one that says the story is now in its new state, quotes git's reason (the original
message, which carries the hook's stderr), names the branch to fix it on and `factory save <id>`
as the next step. Nothing else changes in the order of checks: the gate, the check commands and
`requireStoryBranch` still run before anything is written, so a refused move writes and commits
nothing, and the pathspec commit in `commitFile` already keeps other files out.

Responsibilities and dependencies:

- `branches.ts` owns the knowledge about where a story lives and how its commit is named.
  New exports: `homeBranch(story, config)` (`story.meta.branch ?? config.git.baseBranch`, used by
  `requireStoryBranch` and by the failure message of `commitMove`) and
  `backlogCommitMessage(story)` (`chore(backlog): <id> <status>`, used by the default of
  `commitStory` and by `sync`, which removes the duplicated template literal). `sync` keeps
  `commitFile`, because `requireStoryBranch` would refuse on the base branch.
- `workflow.ts` owns the moves; `commitMove` stays private there because its three callers live
  there. It depends on `backlog.ts` (`saveStory`) and `branches.ts` (`commitStory`, `homeBranch`),
  as the commands do today. `git.ts` and `backlog.ts` do not change.
- Skills only lose the `factory save` calls that followed a move; the CLI holds the rule.

**Tasks**

- [x] T1: The CLI commits the story file with every move.
  Files: `plugin/cli/commands/branches.ts` (`homeBranch`, `backlogCommitMessage`, both used in
  `requireStoryBranch` and `commitStory`), `plugin/cli/commands/workflow.ts` (`commitMove` with the
  failure message; `approve`, `transition` and `start` end with it; `sync` uses
  `backlogCommitMessage`), `plugin/cli/commands.ts` (USAGE: `transition` and `start` say that they
  commit the story file).
  Test helper in `test/helpers.ts`: `refuseCommits(p, reason)` writes `.git/hooks/pre-commit`
  (`#!/bin/sh`, prints the reason to stderr, `exit 1`, written with `\n` and mode `0o755`) and
  returns a function that removes it.
  Tests in `test/workflow.test.ts`, one per scenario, each asserting the subject of
  `git log -1 --format=%s` and the branch:
  - "A transition commits the story file": `reachInProgress`, move to `review`; the output matches
    `Committed on story/SF-0001-greet-the-user: chore(backlog): SF-0001 review` and the story file
    is clean in `git status --porcelain`.
  - "A move before planning is committed on the base branch": `draft → refinement` on `main`.
  - "Starting a story commits it on the new story branch": `makeReady`, force
    `awaiting-approval`, `approve`; remember `git rev-parse main`; `start` names the commit, the
    story branch is checked out, its last subject is `chore(backlog): SF-0001 planning`, and `main`
    still points to the remembered commit.
  - "A started story shows as planning on the base branch": in "the list shows started stories
    with their real state" and "the list filters a started story by its real status", drop the
    `factory save` after `start` and assert that `git status --porcelain` is empty after the
    switch to `main`.
  - "Starting a story that already has its branch commits on that branch": `startStory`, force
    `ready` on the story branch, `start` again; the last subject on that branch is
    `chore(backlog): SF-0001 planning`.
  - "A move to blocked is committed": `reachInProgress`, move to `blocked` with `--note`.
  - "The commit includes what the agents wrote into the story": move to `review`, fill the Review
    round without saving, move to `qa`; `git show HEAD:backlog/stories/SF-0001-greet-the-user.md`
    contains the verdict and `status: qa`, and the tree is clean.
  - "A refused transition commits nothing": `startStory`, try `in-progress` without tasks; it is
    refused, `HEAD` is unchanged and the file still reads `planning` with the same Log.
  - "Only the story file is committed": on `main`, write `other.txt` and create SF-0002 with
    `factory new`, move SF-0001 to `refinement`; `git show --name-only --format= HEAD` lists only
    the SF-0001 file, and `other.txt` and the SF-0002 file are still in `git status --porcelain`.
  - "A failed commit is reported": `refuseCommits`, move to `refinement`; the refusal contains the
    hook's reason and `factory save SF-0001`, the file reads `refinement` and is uncommitted, `HEAD`
    is unchanged; after removing the hook, `save` commits `chore(backlog): SF-0001 refinement`.
  - "A failed commit on start is reported": `approve` first, then `refuseCommits` and `start`; the
    refusal contains the reason, the story branch exists and is checked out, the file reads
    `planning` and is uncommitted; after removing the hook, `save` commits on the story branch.
  - "save still commits content changes": the existing test "save commits nothing but the story
    file" covers it and stays.
  In "a story runs from draft to done", drop the two `factory save` calls after `transition` and
  assert that `transition` names its commit once. `npm test`, `npm run typecheck` and
  `npm run lint` pass.
- [x] T2: Skills no longer save after a move.
  Files: `plugin/skills/implement/SKILL.md` (step 3 drops "and `factory save $0`", step 5 goes),
  `plugin/skills/plan/SKILL.md` (step 1: `factory start` "creates the story branch and commits the
  story there"; step 4 drops the `save`), `plugin/skills/qa/SKILL.md` (step 3: both bullets drop
  the save; step 7: "Then push again" without `factory save`; step 5 keeps its `save` before the
  push), `plugin/skills/refine/SKILL.md` (step 6 says "run `factory save $0` and stop" instead of
  "save the story and stop"; step 8 goes), `plugin/skills/review/SKILL.md` (step 4 goes).
  `plugin/skills/story/SKILL.md` keeps its `save` after `factory new`. Agents, `README.md` and
  `docs/concept.md` already describe the new behaviour (concept section 7: "moves the story on and
  commits the story file") and stay unchanged.
  Test in `test/plugin.test.ts`, "skills save only content changes, not moves": for every
  `plugin/skills/*/SKILL.md`, no line that runs `factory transition` or `factory start` mentions
  `save`, and the number of `factory save` calls per skill is exactly qa 1, refine 1, story 1 and
  0 for all others, so a dropped content save fails as well as a new save after a move.

## Review

### Round 1

- **Note** `plugin/skills/review/SKILL.md:22` — the removed step 4 also ran on the one path without a move: all retries are used, `transition … in-progress` is refused, and the user does not agree to block. The Reviewer's round then stays uncommitted on the story branch until the next move. `/factory:qa` step 3 has the same gap, and had it before this change. This does no harm, since `requireCommittedCode` ignores `backlog/` and the next move commits the round. The Technical Notes chose to drop step 4, so this is not blocking. A `factory save $0` when the user declines would close it.
- **Note** `test/workflow.test.ts:391` — `STORY_FILE` and `STORY_BRANCH` are new, but the same literals stay in the same file at lines 37, 52, 199 and 386, and `checkedOut` repeats line 37. Using the constants there would make the knowledge live in one place inside the file.
- **Note** `test/helpers.ts:120` — `refuseCommits` writes `.git/hooks/pre-commit`. On a machine with a global `core.hooksPath`, git ignores that folder and both failed-commit tests fail for the wrong reason. Setting `core.hooksPath` locally in the temporary repository would make them independent of the developer's git config.
- Verified: all 13 scenarios have a test or a skill change. `npm test` (111 pass), `npm run typecheck` and `npm run lint` are green. Gate, check commands and `requireStoryBranch` still run before `saveStory`, so a refused move writes nothing. `start` commits only after `git switch --create`, so `main` stays unchanged. On a failed commit, the file stays staged and `save` picks it up, as the tests show. USAGE, the plan skill text and the save counts in `plugin.test.ts` match the new behaviour. Agents, `README.md` and `docs/concept.md` need no change (concept section 7 already says the CLI "moves the story on and commits the story file").
- [x] Single responsibility: every module, class and function has one reason to change — `commitMove` only records a move in git. `homeBranch` and `backlogCommitMessage` hold one piece of branch and commit knowledge each, in `branches.ts`.
- [x] Open/closed: new behaviour is added next to existing code, without rewriting unrelated parts of it — the three moves now end through the new `commitMove`. `git.ts`, `backlog.ts` and the gates are untouched.
- [x] Liskov substitution: every implementation can replace what it implements without surprising the caller — no subtypes or interface implementations are added. `commitMove` keeps throwing `Refusal`, as callers of the commands expect.
- [x] Interface segregation: no caller depends on functions, methods or fields it does not use — `commitMove` destructures only `root` and `config`, `homeBranch` takes story and config, and `backlogCommitMessage` takes only the story.
- [x] Dependency inversion: domain logic does not depend on details such as I/O, frameworks or the command line — `lifecycle.ts`, `gates.ts` and `model.ts` are unchanged. The git work stays in the command layer (`workflow.ts`, `branches.ts`), as before.
- [x] Meaningful names: names say what things are and do, without abbreviations or a comment to explain them — `homeBranch`, `backlogCommitMessage`, `commitMove`, `refuseCommits`, `lastCommitSubject` and `checkedOut` say what they are.
- [x] Small functions: every function does one thing on one level of abstraction — `commitMove` is a save, a commit and one error translation. The new tests and helpers are short.
- [x] No duplication: every piece of logic and knowledge exists once — the message convention now exists only in `backlogCommitMessage`, used by `commitStory` and `sync`. Save-commit-report exists only in `commitMove`. The branch rule exists only in `homeBranch`. The leftover test literals are older code (see Note).
- [x] No dead code: no unused code, commented-out code or leftover debug output — every new export has two users. The removed `saveStory`/`commitStory` calls leave no orphaned imports (`commitFile` is still used by `sync`).
- [x] Comments explain why, not what — the `commitMove` JSDoc explains why the refusal names `factory save`. The hook comment explains why `mkdirSync` is needed. The plugin test comment explains why the save counts are low.
- [x] Explicit errors: nothing fails silently, and errors say what went wrong — a refused commit becomes a refusal that says the story is already in its new state, quotes git's reason and names the branch and `factory save <id>`. Errors that are not refusals are rethrown unchanged.
- [x] Keep it simple: no abstraction, option or generality without a current use — `commitMove` has three callers, `homeBranch` two and `backlogCommitMessage` two. There is no new option or parameter.

**Verdict:** approved

## QA Report

### Round 1

All scenarios were run with the branch's `plugin/cli/factory.js` in temporary git projects, then the matching tests in `test/workflow.test.ts` and `test/plugin.test.ts` were run.

- [x] A transition commits the story file — `transition 1 review --by Developer` on the story branch printed `SF-0001: in-progress → review. Committed on story/SF-0001-greet-the-user: chore(backlog): SF-0001 review`, and `git log -1` has that subject
- [x] A move before planning is committed on the base branch — `draft → refinement` and `refinement → awaiting-approval` on `main` each made one commit, `chore(backlog): SF-0001 refinement` and `... awaiting-approval`
- [x] Starting a story commits it on the new story branch — `start 1` after `approve` printed `Committed on story/SF-0001-greet-the-user: chore(backlog): SF-0001 planning`, the story branch is checked out, and `git rev-parse main` did not change
- [x] A started story shows as planning on the base branch — after `git switch main`, `git status --porcelain` was empty and `factory list` showed `planning (1)  SF-0001`
- [x] Starting a story that already has its branch commits on that branch — with the status set back to `ready` on the story branch, `start 1` committed `chore(backlog): SF-0001 planning` on that branch
- [x] A move to blocked is committed — `transition 1 blocked --by QA --note ...` was committed as `chore(backlog): SF-0001 blocked` (through `save` after the failed-hook case below). The test "a move to blocked is committed" passes
- [x] The commit includes what the agents wrote into the story — a Review round written without committing, then `review → qa`: `git show HEAD:<file>` has the verdict, the text of the round and `status: qa`, and the tree is clean
- [x] A refused transition commits nothing — `refinement → awaiting-approval` without content and `planning → in-progress` without tasks were refused with the unmet gate. HEAD did not move and the file stayed byte-identical. Unknown state, unknown id, missing state and a move to the same state are refused without a commit
- [x] Only the story file is committed — with a staged change to a tracked file, a modified other story, a staged new story and untracked files, `git show --name-only HEAD` listed only the moved story's file, and all other changes stayed as they were
- [x] A failed commit is reported — with a `pre-commit` hook that exits 1, `transition 1 blocked` failed with `SF-0001 is now in "blocked", but its story file is not committed: git commit failed: hook says no: lint broke` plus `Fix the cause on branch "story/SF-0001-greet-the-user", then run "factory save SF-0001".` HEAD did not move and the file was `blocked` and staged. `save` still failed while the hook was there and committed `chore(backlog): SF-0001 blocked` once it was removed
- [x] A failed commit on start is reported — with the failing hook, `start 1` failed with the hook's reason and the `factory save SF-0001` hint. The story branch exists and is checked out, the file has `status: planning` and the branch set, and it is staged but not committed. `main` did not change. A second `start` is refused (`expected "ready"`), and `save` committed `chore(backlog): SF-0001 planning` on the story branch after the hook was removed
- [x] save still commits content changes — after a Plan edit without a move, `save 1` committed the file. Without a change, it printed `Nothing to commit.`
- [x] Skills no longer save after a transition — no skill line that runs `factory transition` or `factory start` also saves. `factory save` is left only in qa step 5 (before the push), refine step 6 (stop with open questions) and story step 6 (after `factory new`). The test "skills save only content changes, not moves" passes
- [x] Skills, agents and documentation match the new behaviour — USAGE says `transition` and `start` commit the story file, and the plan skill says `start` commits the story. `docs/concept.md` section 7 ("moves the story on and commits the story file") and the Developer agent ("Do not commit the story file") agree. No skill, agent or doc still asks for a save after a move

Checks: test passed (111/111), lint passed, typecheck passed

**Verdict:** passed

## Log

- 2026-12-15T22:20Z created (Product Owner)
- 2026-12-21T21:22Z draft → refinement (Product Owner)
- 2026-12-21T21:31Z refinement → awaiting-approval (Architect)
- 2026-12-21T21:33Z awaiting-approval → ready (Human)
- 2026-12-21T21:34Z ready → planning (Architect)
- 2026-12-21T21:36Z planning → in-progress (Architect)
- 2026-12-21T21:44Z in-progress → review (Developer)
- 2026-12-21T21:47Z review → qa (Reviewer)
- 2026-12-21T21:53Z qa → awaiting-merge (QA)
