---
id: SF-0001
title: "Filter the backlog list by status and type"
type: user-story
status: done
priority: 1
forecast_tokens: 500000
actual_tokens: 0
branch: story/SF-0001-filter-the-backlog-list-by-status-and-type
pr: https://github.com/mschweimer/software-factory/pull/4
review_retries: 0
qa_retries: 0
created: 2026-12-10
updated: 2026-12-13
---

## Story

As a factory user I want to filter `factory list` and `/factory:backlog` by status and by type
so that I find the stories I need when the backlog grows.

This is the pilot story: it is the first one taken through all skills by hand.

Decided (see Open Questions):

- Each filter can be repeated. A story matches if it has any of the values given, so
  `--status blocked --status awaiting-merge` shows both.
- `/factory:backlog` takes the same filters as plain names, for example `/factory:backlog bug`.
  Without a name it works as today.
- A value without an option, as in `factory list bug`, is an error instead of being ignored.

Defaults used, because the request leaves them open:

- The filters are the options `--status` and `--type`. They take the names that the list already
  shows, spelled exactly like that (`in-progress`, `bug`).
- With both options, a story must match both.
- A filter only decides which stories are shown. Order and layout stay the same, and the number
  behind a status counts the stories shown. `--json` is filtered in the same way.
- The status is the one the list shows. A started story therefore counts as `planning` even where
  its file on the base branch still says `ready`.
- A value that does not exist is an error, even next to valid ones. A filter that matches nothing
  is not.
- `/factory:backlog` takes several names too, combined like the options: `draft bug` shows the bugs
  in `draft`. If a name is neither a status nor a type, it says so and shows no list.

For QA: the installed plugin does not contain this change. Test as described in the Technical Notes
under "Testing from the story branch".

## Acceptance Criteria

<!-- One ```gherkin block. Every scenario needs a unique name, a When and a Then. -->

```gherkin
Background:
  Given a backlog with exactly these stories
    | id      | type       | status  |
    | SF-0001 | user-story | draft   |
    | SF-0002 | bug        | draft   |
    | SF-0003 | bug        | ready   |
    | SF-0004 | tech-story | blocked |

Scenario: Filter by status
  When I run "factory list --status draft"
  Then only SF-0001 and SF-0002 are listed, under "draft (2)"

Scenario: Filter by type
  When I run "factory list --type bug"
  Then SF-0002 is listed under "draft (1)"
  And SF-0003 is listed under "ready (1)"
  And SF-0001 and SF-0004 are not listed

Scenario: Filter by status and type together
  When I run "factory list --status draft --type bug"
  Then only SF-0002 is listed

Scenario Outline: Filter by several values
  When I run "factory list <filters>"
  Then only <stories> are listed

  Examples:
    | filters                                  | stories                      |
    | --status draft --status blocked          | SF-0001, SF-0002 and SF-0004 |
    | --type user-story --type tech-story      | SF-0001 and SF-0004          |
    | --status draft --status ready --type bug | SF-0002 and SF-0003          |

Scenario: No filter shows the whole backlog
  When I run "factory list"
  Then SF-0001, SF-0002, SF-0003 and SF-0004 are listed

Scenario: Filtered JSON output
  When I run "factory list --status draft --type bug --json"
  Then the output is a JSON array that contains only SF-0002

Scenario: Filter a started story by its real status
  Given SF-0003 was started and its branch has it in "planning"
  And the base branch is checked out, where its file still says "ready"
  When I run "factory list --status planning"
  Then only SF-0003 is listed
  And "factory list --status ready" does not list it

Scenario: No story matches
  When I run "factory list --status done"
  Then the command succeeds
  And a message says that no story matches, not that the backlog is empty

Scenario: No story matches in JSON output
  When I run "factory list --status done --json"
  Then the command succeeds
  And the output is an empty JSON array

Scenario Outline: Invalid filter value is refused
  When I run "factory list <option> <value>"
  Then the command fails and lists no stories
  And the message names <option> and all values it allows

  Examples:
    | option   | value   |
    | --status | drafts  |
    | --status | Draft   |
    | --status | ""      |
    | --type   | epic    |

Scenario: One invalid value among valid ones is refused
  When I run "factory list --status draft --status drafts"
  Then the command fails and lists no stories
  And the message names --status and all values it allows

Scenario Outline: Value without an option is refused
  When I run "factory list <arguments>"
  Then the command fails and lists no stories
  And the message points to --status and --type

  Examples:
    | arguments                       |
    | bug                             |
    | draft --json                    |
    | --status blocked awaiting-merge |

Scenario: Help mentions the filters
  When I run "factory help"
  Then the line for "list" shows --status and --type

Scenario Outline: Backlog skill filters by the names given
  When I run "/factory:backlog <names>"
  Then only <stories> are shown

  Examples:
    | names     | stories             |
    | bug       | SF-0002 and SF-0003 |
    | draft     | SF-0001 and SF-0002 |
    | draft bug | SF-0002             |

Scenario: Backlog skill without a name works as today
  When I run "/factory:backlog"
  Then SF-0001, SF-0002, SF-0003 and SF-0004 are shown
  And SF-0004, which waits for me, comes first with its next step

Scenario: Backlog skill refuses an unknown name
  When I run "/factory:backlog epic"
  Then I am told that "epic" is neither a status nor a type, and which names exist
  And no stories are shown
```

## Open Questions

<!-- "- [ ] Q1: ..." while open, "- [x] Q1: ... → Answer: ..." once answered. -->

- [x] Q1: Can a filter take several values at once, for example everything that waits for you (`awaiting-approval`, `awaiting-merge` and `blocked`)? → Answer: Yes, by repeating the option, as in `--status blocked --status awaiting-merge`. Stories that match any of the values are shown.
- [x] Q2: Should `/factory:backlog` filter too, for example `/factory:backlog bug`? → Answer: Yes, it passes the status or type you name on to the list, and without one works as today.
- [x] Q3: Should `factory list bug` (a value without an option), which today silently shows the whole backlog, be refused? → Answer: Yes, as an error whose message points to `--status` and `--type`.

## Technical Notes

<!-- Architect, during refinement -->

**Affected files**

- `plugin/cli/commands.ts`: `list()` (line 154), the `list` line in `USAGE` (line 46) and the type
  `OptionSpec` (line 454).
- `plugin/skills/backlog/SKILL.md`: has no `argument-hint` and no `$ARGUMENTS` yet.
  `plugin/skills/story/SKILL.md` shows the pattern.
- `test/workflow.test.ts`: the list tests, next to "the list shows started stories with their real
  state" (line 254). The refused values and arguments fit the table in "bad input is refused"
  (line 287).
- `test/helpers.ts`: `story`, `edit`, `fill` and `force` only reach the first story file. A backlog
  with stories in different states needs a small extension or its own setup.
- `README.md` (line 42) and the skill table in `docs/concept.md` (line 242) describe
  `/factory:backlog`. No other documentation mentions the options of `factory list`.

**Reuse**

- `STATES`, `TYPES`, `isState`, `isType` and `Refusal` in `plugin/cli/model.ts`. `create()` already
  refuses a bad `--type` with a message that lists `TYPES`.
- `options()` in `plugin/cli/commands.ts` wraps `parseArgs` and turns its errors into a `Refusal`.
  A `Refusal` goes to stderr with exit code 1, so nothing is listed.
- The text output already skips empty states and counts what it prints, and JSON prints `[]` for no
  stories. Both stay correct once the stories are filtered.

**Constraints**

- Filter after `activeVersion()`. Before it, a started story still has the status `ready`.
- "The backlog is empty." currently depends on the number of stories to print. It must depend on
  the unfiltered backlog.
- Repeated options need `multiple: true`, which `OptionSpec` does not allow yet. Without it,
  `parseArgs` silently keeps only the last value.
- Check every value, and do not skip empty ones: `--status ""` arrives as `[""]` and must be
  refused.
- Values without an option arrive in `positionals`, which `list()` ignores today. Any entry there
  must be refused, also after a valid option (`--status blocked awaiting-merge`). `list()` has to do
  this itself: `options()` allows positionals because `transition` and `save` need them, and the
  error `parseArgs` gives without them does not name `--status` and `--type`. Nothing in the plugin
  calls `factory list` with a positional, so nothing breaks.
- The skill therefore has to turn each name into its own option: `draft bug` becomes
  `--status draft --type bug`. No name is both a status and a type.

**Risks**

- The skill already seems to filter today, because Claude improvises with the name. Tried on the
  unchanged plugin: `/factory:backlog bug` ran plain `factory list`, then picked out the bugs but
  still mentioned the blocked tech story. `/factory:backlog epic` showed the whole backlog. The
  answer alone is no proof, the `factory list` call behind it has to be checked too.
- Windows PowerShell 5.1 drops an empty argument, so `--status ""` arrives as `--status` without a
  value. `parseArgs` refuses that too, but without naming the allowed values. Verify the scenario
  in Git Bash or with `--status=`.

**Testing from the story branch**

The installed plugin is a cached copy without the change, so `/factory:backlog` in the running
session and the CLI path in the agents' instructions test the old version. `<repo>` below is this
repository with the story branch checked out.

1. Create a throwaway Git project on branch `main` outside the repository. There, run
   `node "<repo>/plugin/cli/factory.js" init` and `new` for the four stories of the Background, set
   `status` in their files by hand and commit. Never test in this repository: the skill runs
   `factory sync`, which can commit on `main`.
2. CLI scenarios: run `node "<repo>/plugin/cli/factory.js" list ...` in that project. For the
   started story, run `start 3` and `save 3`, then switch back to `main`.
3. Skill scenarios: run a headless session in that project, once per example. `--plugin-dir` loads
   the plugin from the branch for this session only, the other options keep it small (about 20,000
   tokens) and free of personal settings:

   ```
   claude -p "/factory:backlog draft bug" --plugin-dir "<repo>/plugin" --strict-mcp-config --setting-sources project --tools Bash --no-session-persistence --max-budget-usd 0.50 --output-format stream-json --verbose < /dev/null
   ```

4. Evidence in the output: the `init` line lists the plugin `factory` with a path in `<repo>`, the
   Bash calls show which `factory list` ran, and the `result` line is what the user sees.
5. Delete the throwaway project.

Steps 1 to 3 were tried on the unchanged plugin and work, without permission prompts inside the
headless session. If it cannot run, the human can start `claude --plugin-dir "<repo>/plugin"` in
the throwaway project and type the commands.

## Readiness

<!-- Ticked copy of each "definitionOfReady" entry from factory.config.json -->

## Plan

<!-- Architect, during planning: approach, then tasks as "- [ ] T1: ..." -->

The CLI does the filtering and checks every value; the skill only turns names into options. So the
rules hold no matter how the list is called, and the skill does not need its own list of statuses.

In `list()`, refuse bad input before any story is loaded, then filter after `activeVersion()`.
Sorting, grouping, counting and the JSON output stay as they are and work on the filtered stories.
`plugin/cli/model.ts`, `gates.ts` and the other commands do not change.

- [x] T1: `factory list` filters by `--status` and `--type`
- [x] T2: `/factory:backlog` passes names on as filters, and the documentation says so

**T1: CLI, help and tests** (`plugin/cli/commands.ts`, `test/helpers.ts`, `test/workflow.test.ts`)

- `OptionSpec` gets `multiple?: boolean`. `status` and `type` are string options with
  `multiple: true`; `parseArgs` then types them as `string[] | undefined` (tried with `tsc`).
- Any entry in `positionals` is refused with a message that names the argument and points to
  `--status <status>` and `--type <type>`, and says that both can be repeated.
- Every value is checked against `STATES` or `TYPES`, also the empty one. One small helper for both
  options, worded like the message in `create()`:
  `--status must be one of draft, refinement, ..., not "drafts"`.
- A story is shown if each option is either not given or contains the story's value.
- Text output: "The backlog is empty." only if there are no stories at all, "No story matches." if
  the filter leaves none. `--json` keeps printing `[]` in both cases.
- `USAGE`: `list [--status <status>]... [--type <type>]... [--json]` on one line, because the test
  scenario looks at that line. It is too long for a description beside it, so the description goes
  on the next line, indented to the column of the others.
- `test/helpers.ts`: `story`, `edit` and `force` take an optional story id, with `SF-0001` as the
  default, so existing tests stay as they are.
- `test/workflow.test.ts`: a setup with the four stories of the Background, and tests for all CLI
  scenarios ("Filter by status" to "Help mentions the filters"), with every row of the example
  tables. The refused calls go into the table in "bad input is refused". Started story: commit the
  Background, `start 3`, `save 3`, switch to `main`, as in "the list shows started stories with
  their real state".

**T2: skill and documentation** (`plugin/skills/backlog/SKILL.md`, `README.md`, `docs/concept.md`)

- `argument-hint: "[<status>|<type>]..."` and a line `Filter: $ARGUMENTS` before the steps, like
  "The idea: $ARGUMENTS" in `plugin/skills/story/SKILL.md`. An empty filter means the whole list.
- Step 1 (`factory sync`) stays first. Step 2 becomes: run `factory list`, with one option for each
  name in the filter. `user-story`, `tech-story` and `bug` become `--type <name>`, every other name
  becomes `--status <name>`, spelled as the user typed it. Example: `draft bug` →
  `factory list --status draft --type bug`.
- If `factory list` refuses a name: tell the user that it is neither a status nor a type, name the
  statuses from the message and the three types, show no stories and stop. Say explicitly not to
  correct the name or to try again without it. Otherwise the general "fix the cause" in the
  skill's introduction invites exactly that.
- With a filter, show and mention only the stories in the output, also in the part about what is
  waiting for the user. If none matches, say so.
- `README.md` (line 42) and the table in `docs/concept.md` (line 242) mention the filter in a few
  words, with an example in the README.
- `npm test` cannot run a skill. Before committing, try the three skill scenarios (no name, `draft
  bug`, `epic`) as in "Testing from the story branch", and check the `factory list` call as well as
  the answer.

## Review

### Round 1

- **Note** `plugin/skills/backlog/SKILL.md:19` — the skill repeats the three types from `TYPES` in `plugin/cli/model.ts`, which decide whether a name becomes `--type` or `--status`. If a type is ever added, the skill sends it as `--status` and reports it as unknown until someone updates the line. A hint in `model.ts` next to `TYPES`, or a test that checks the skill mentions every type, would keep them in step.
- **Note** `test/workflow.test.ts:391` — the refused calls only check the message. "Lists no stories" follows from the refusal coming before `loadStories`, which is fine today. An assertion on stdout would keep that true if the check moves later.

**Verdict:** approved

## QA Report

### Round 1

Tested in a throwaway Git project with the four Background stories, running `node "<repo>/plugin/cli/factory.js"` from the story branch in Git Bash, and the skill in headless sessions with `--plugin-dir "<repo>/plugin"` (the `init` line showed the plugin `factory` loaded from the repository).

- [x] Filter by status — `list --status draft` printed only SF-0001 and SF-0002 under "draft (2)"
- [x] Filter by type — `list --type bug` printed SF-0002 under "draft (1)" and SF-0003 under "ready (1)", no SF-0001 or SF-0004
- [x] Filter by status and type together — `list --status draft --type bug` printed only SF-0002
- [x] Filter by several values — all three rows: SF-0001, SF-0002, SF-0004 / SF-0001, SF-0004 / SF-0002, SF-0003; also `--status=draft --type=bug` works
- [x] No filter shows the whole backlog — `list` printed all four stories
- [x] Filtered JSON output — `list --status draft --type bug --json` printed an array with only SF-0002
- [x] Filter a started story by its real status — after `start 3`, `save 3` and switching back to `main` (file says `ready`), `--status planning` listed only SF-0003 (also in `--json`), `--status ready` printed "No story matches."
- [x] No story matches — `list --status done` exited 0 with "No story matches."; on an empty backlog a filter still says "The backlog is empty."
- [x] No story matches in JSON output — `list --status done --json` exited 0 with `[]`
- [x] Invalid filter value is refused — `--status drafts`, `--status Draft`, `--status ""`, `--status=` and `--type epic` (also `--type ""`) each exited 1, printed nothing on stdout, and named the option with all allowed values
- [x] One invalid value among valid ones is refused — `--status draft --status drafts` exited 1, nothing on stdout, message names --status and all statuses
- [x] Value without an option is refused — `bug`, `draft --json` and `--status blocked awaiting-merge` each exited 1, nothing on stdout, message points to --status and --type; `-- --status draft` is refused the same way
- [x] Help mentions the filters — `help` shows `list [--status <status>]... [--type <type>]... [--json]`
- [x] Backlog skill filters by the names given — `bug` ran `list --type bug` and showed SF-0002 and SF-0003; `draft` ran `list --status draft` and showed SF-0001 and SF-0002; `draft bug` ran `list --status draft --type bug` and showed only SF-0002
- [x] Backlog skill without a name works as today — ran plain `list`, showed all four, SF-0004 first under "Waiting for you" with its next step
- [x] Backlog skill refuses an unknown name — `epic` ran `list --status epic`, was refused, the answer says `epic` is neither a status nor a type, lists statuses and types and shows no stories; `bug Draft` was refused the same way without correcting the case
- [x] Skills, agents and documentation match the new behaviour — `plugin/skills/backlog/SKILL.md` has the argument hint and mapping, README.md line 42 and docs/concept.md line 242 describe the filter; the other `factory list` calls (story skill, architect agent) need no filter and still work

Noted, not a failure: `--status` with no value at all is refused by `parseArgs` ("argument missing") without listing the allowed values, as the Technical Notes expect.

Checks: test passed (39/39), lint passed, typecheck passed

**Verdict:** passed

## Log

- 2026-12-10T21:03Z created (Product Owner)
- 2026-12-10T21:48Z draft → refinement (Product Owner)
- 2026-12-10T21:55Z refinement → awaiting-approval (Architect)
- 2026-12-10T21:59Z awaiting-approval → ready (Human)
- 2026-12-10T22:00Z ready → planning (Architect)
- 2026-12-10T22:02Z planning → in-progress (Architect)
- 2026-12-11T22:14Z in-progress → review (Developer)
- 2026-12-11T22:16Z review → qa (Reviewer)
- 2026-12-11T22:23Z qa → awaiting-merge (QA)
- 2026-12-13T21:21Z awaiting-merge → done (Factory)
