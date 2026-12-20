# Software Factory — Concept

> Status: Phase 1 implemented · Last updated: 2026-12-11

## 1. Vision

Software Factory is a **reusable blueprint for developing software with AI agents**. It maps a complete agile development process — backlog, refinement, planning, implementation, review and QA — onto a team of specialised Claude Code agents.

Two goals drive the design:

1. **Autonomous flow.** The human writes stories together with an agent. Once a story is approved, the remaining steps run on their own until the result is ready to merge.
2. **Visibility.** A local web dashboard shows in real time which agent is working on which story, what it is doing and what it costs.

Every process step also exists as a **skill that can be triggered manually**, so the process can be run, debugged and improved step by step.

## 2. Scope

### In scope (v1)

- Backlog stored as files in the target repository
- Story types: User Story, Tech Story, Bug
- Fixed role agents: Product Owner, Architect, Developer, Reviewer, QA, Retro
- Manual skills for each process step plus one orchestrating run command
- Sequential processing (one story at a time)
- Token forecast per story and a hard budget derived from it
- Git branch and GitHub pull request per story
- Local, read-only real-time dashboard
- Distribution as a Claude Code plugin

### Out of scope (v1, possibly later)

- Parallel processing of several stories (architecture must not prevent it)
- Interaction in the dashboard (approvals, answering questions, starting/stopping agents)
- Cloud execution
- Browser-based end-to-end tests
- Multi-user / team usage
- Sprints (the process is Kanban-style flow)

## 3. Design principles

1. **Files are the source of truth.** Stories, plans, review results and QA reports live as Markdown files in the repository. Everything is versioned, diffable and readable by humans and agents alike.
2. **Humans decide at two gates — and only there.** Story approval after refinement, and merging the pull request. Everything between runs unattended.
3. **Separated roles, separated context.** Each role is its own agent with its own instructions, tool permissions and fresh context. The Reviewer and QA never share context with the Developer, which keeps their judgement independent.
4. **Bounded autonomy.** Every loop has a retry limit and every story a token budget. When a limit is hit, the story is blocked and escalated — the factory never loops silently.
5. **Rules in code, content from agents.** A small CLI owns status, log and gates. Agents write the content. Otherwise the gates would be no more than a request in a prompt.
6. **Manual first, automated second.** The orchestrator only chains skills that also work on their own.
7. **Framework, not project.** Nothing project-specific is hard-coded. Test commands, quality gates, budgets and limits come from a configuration file in the target project.
8. **English artifacts.** Stories, documentation, code, comments and commits are written in English by default (`language` in the configuration).
9. **Clean code by rule.** The Architect designs, the Developer writes and the Reviewer judges code against the project's `principles`: by default SOLID, Clean Code and, as a counterweight against over-engineering, KISS/YAGNI. The Developer checks its change against the principles before it reports. The Reviewer's round stays the enforced check: the Reviewer judges every principle in it, and the CLI approves a review only when each one is ticked. The factory's own CLI follows the same principles.

## 4. Process overview

### 4.1 Workflow states

```mermaid
stateDiagram-v2
    [*] --> draft: /factory:story
    draft --> refinement: /factory:refine
    refinement --> awaiting_approval: Definition of Ready met
    awaiting_approval --> refinement: human requests changes
    awaiting_approval --> ready: /factory:approve (GATE 1)
    ready --> refinement: human requests changes
    ready --> planning: /factory:plan, creates the branch
    planning --> in_progress: tasks written
    in_progress --> review: tasks done, committed, checks pass
    review --> in_progress: changes requested
    review --> qa: approved
    qa --> in_progress: QA failed
    qa --> awaiting_merge: Definition of Done met, PR opened
    awaiting_merge --> in_progress: human requests changes
    awaiting_merge --> done: human merges PR (GATE 2)
    planning --> blocked
    in_progress --> blocked
    review --> blocked
    qa --> blocked
    blocked --> refinement: human resolves
    blocked --> ready: /factory:approve
    done --> [*]
```

| State | Meaning | Acting role |
|---|---|---|
| `draft` | Story captured in dialog, not yet refined | PO |
| `refinement` | Technical analysis, open questions (answered by the human), acceptance criteria, forecast | PO, Architect |
| `awaiting-approval` | Definition of Ready met, waiting for the human to approve | **Human** |
| `ready` | Approved, Definition of Ready met, queued by priority | — |
| `planning` | Technical approach and task breakdown | Architect |
| `in-progress` | Implementation on the story branch | Developer |
| `review` | Code review against plan, conventions and acceptance criteria | Reviewer |
| `qa` | Tests, Gherkin verification, static analysis | QA |
| `awaiting-merge` | Definition of Done met, pull request open | **Human** |
| `done` | Pull request merged | Retro (afterwards) |
| `blocked` | A limit was hit or a decision is needed | **Human** |

### 4.2 Mapping to agile ceremonies

| Agile practice | Factory equivalent |
|---|---|
| Writing user stories | `/factory:story` — interactive dialog in the PO role |
| Backlog refinement | `/factory:refine` — PO and Architect write Gherkin criteria, raise questions, forecast tokens |
| Estimation | Token forecast (see §8) instead of story points |
| Sprint planning | `/factory:plan` — per story (Kanban) |
| Implementation | `/factory:implement` |
| Code review | `/factory:review` by an independent Reviewer agent |
| QA / testing | `/factory:qa` by an independent QA agent |
| Retrospective | `/factory:retro` (Phase 4) — improvement proposals, decided by the human |

## 5. Backlog model

### 5.1 Layout in the target project

```
backlog/
  stories/
    SF-0001-greet-the-user.md
    SF-0002-remember-the-name.md
  retro/
    2026-12-15-SF-0002.md
factory.config.json
```

The ID prefix (`SF`) is configurable per project. Priority is an explicit field, not the file order.

### 5.2 Story file format

````markdown
---
id: SF-0001
title: "Greet the user"
type: user-story
status: qa
priority: 2
forecast_tokens: 200000
actual_tokens: 0
branch: story/SF-0001-greet-the-user
pr: null
review_retries: 1
qa_retries: 0
created: 2026-12-08
updated: 2026-12-09
---

## Story
As a user I want to be greeted by name
so that I know the app recognised me.

## Acceptance Criteria
```gherkin
Scenario: Known user is greeted
  Given a user named "Ada"
  When the app starts
  Then it shows "Hello Ada"
```

## Open Questions
- [x] Q1: What about users without a name? → Answer: show "Hello"

## Technical Notes
(Architect, during refinement)

## Readiness
- [x] (each `definitionOfReady` entry from the configuration)

## Plan
(Architect: approach and tasks)
- [x] T1: …

## Review
### Round 1
- **Blocking** `src/app.ts:42` — …
- [x] (each configured principle) — how the change meets it
- [ ] (a principle the change breaks) — where and why

**Verdict:** changes-requested

### Round 2
**Verdict:** approved

## QA Report
### Round 1
- [x] Known user is greeted — ran the app as Ada, saw "Hello Ada"

**Verdict:** passed

## Log
- 2026-12-08T09:14Z draft → refinement (Product Owner)
````

`type` is `user-story`, `tech-story` or `bug`. `priority` 1 is the most important. The frontmatter is a flat subset of YAML with one field per line, so the CLI can read it without a library.

Bugs additionally carry `## Steps to Reproduce`, `## Expected` and `## Actual`.

A new round is opened by the CLI whenever a story enters review or QA. An old verdict can therefore never pass a later gate.

### 5.3 Definition of Ready and Definition of Done

The CLI checks them and blocks the transition when they are not met. A project can add its own criteria to the Definition of Ready and the Definition of Done in `factory.config.json`; agents judge those and tick them in the story file.

**Definition of Ready** (`refinement` → `awaiting-approval`, and again on every approval, including a re-approval from `blocked`):
- Story text present; for bugs also reproduction steps, expected and actual behaviour
- At least one Gherkin scenario, each with a unique name, a When and a Then
- No more scenarios than `limits.maxScenarios`; a Scenario Outline counts once
- No open questions
- Token forecast set and not above the split threshold

**Ready for review** (`in-progress` → `review`, also after review, QA or the human sent the story back):
- All plan tasks ticked, everything committed
- Configured check commands pass

**Definition of Done** (`qa` → `awaiting-merge`):
- All plan tasks ticked, everything committed
- Latest review round approved, with every configured principle ticked
- Latest QA round passed, with every scenario verified
- Configured check commands pass
- Pull request opened

## 6. Roles (agents)

Each role is a Claude Code subagent defined in the plugin, with its own system prompt and tool set.

| Role | Responsibility | Writes | Tools |
|---|---|---|---|
| **Product Owner** | User value, acceptance criteria, readiness | Story, Acceptance Criteria, Open Questions | Read, Edit, Bash |
| **Architect** | Technical analysis, forecast, approach, task breakdown | Technical Notes, Plan, `forecast_tokens` | Read, Edit, Bash |
| **Developer** | Implements tasks and tests on the story branch | Code, tests, task checkboxes | Read, Edit, Write, Bash |
| **Reviewer** | Reviews the diff against plan, conventions, criteria and principles | Review | Read, Edit, Bash |
| **QA** | Runs the checks, verifies each scenario | QA Report | Read, Edit, Bash |
| **Retro** (Phase 4) | Analyses finished stories, proposes improvements | `backlog/retro/*`, draft Tech Stories | Read, Edit, Write, Bash |

Two limits of Claude Code shape this:

- **Subagents cannot ask the user questions.** The story dialog and the questions from refinement therefore run in the main conversation.
- **An agent's write access cannot be limited to a folder.** Instead, from `planning` on, the CLI refuses to move a story while there are uncommitted changes outside `backlog/`. Within a story file, a hook protects what no agent may write: it rejects every change to the frontmatter or the Log, every new story file outside `factory new`, and every change to the project's `factory.config.json`, which only the human edits (section 11).

The **orchestrator** is not an agent with its own judgement. It is a skill that moves stories through the states, invokes the right role and enforces limits.

## 7. Skills

All skills are part of the plugin `factory`, so Claude Code prefixes them with `/factory:`.

| Skill | Purpose | State transition |
|---|---|---|
| `/factory:story` | Create a story in dialog | → `draft` |
| `/factory:refine <id>` | Refinement by PO and Architect, questions to the human | → `refinement` → `awaiting-approval` |
| `/factory:approve <id>` | Human approval; Claude cannot start this skill itself | `awaiting-approval` → `ready` |
| `/factory:plan <id>` | Story branch, approach and tasks | `ready` → `planning` → `in-progress` |
| `/factory:implement <id>` | Implement the plan or fix findings | `in-progress` → `review` |
| `/factory:review <id>` | Independent code review | `review` → `qa` or back to `in-progress` |
| `/factory:qa <id>` | Tests, Gherkin check, static analysis, open PR | `qa` → `awaiting-merge` or back to `in-progress` |
| `/factory:backlog [<status>\|<type>]...` | Show the backlog, filtered by the statuses and types named; mark merged stories as done | `awaiting-merge` → `done` |
| `/factory:run` (Phase 2) | Orchestrate the next `ready` story end to end | `ready` → `awaiting-merge` or `blocked` |
| `/factory:retro` (Phase 4) | Retrospective proposals | — |

Every process skill follows the same pattern: the CLI checks the starting state, a role agent works with fresh context, and the CLI checks the result, moves the story on and commits the story file.

## 8. Token forecast and budget

- **Forecast.** During refinement the Architect forecasts the total tokens for planning, implementation, review and QA. Stories above a configurable split threshold must be split before they are ready.
- **Actuals.** Claude Code records token usage per session and subagent in its local transcripts. The factory collects these via hooks (e.g. on subagent stop) and writes `actual_tokens` to the story.
- **Hard budget.** If actual usage exceeds a configurable factor of the forecast (default **200 %**), the story is stopped and set to `blocked`.
- **Calibration.** Forecast and actual values of finished stories are kept. The Architect uses this history as a reference, so forecasts improve over time. Early forecasts are expected to be inaccurate.
- **Subscription limits.** The factory runs on a Claude subscription. Autonomous runs consume the same usage quota as interactive work; the budget also protects that quota.

## 9. Orchestration

`/factory:run` (Phase 2) performs one pass:

1. Check `awaiting-merge` stories; mark merged PRs as `done`.
2. Pick the highest-priority `ready` story. Stop if there is none.
3. Create branch `story/<id>-<slug>`.
4. Run `plan` → `implement` → `review` → `qa`, each as a separate subagent with fresh context.
5. On review or QA failure, go back to `implement` with the findings, up to the retry limit (default **3** per loop).
6. Check the token budget after every step.
7. On success: open the pull request and set `awaiting-merge`. On a hit limit: set `blocked` with an escalation note.

v1 runs interactively in a Claude Code session started by the human. Running headless (`claude -p`) is possible, so a move to cloud or scheduled execution needs no redesign.

## 10. Git workflow

- One branch per story: `story/<id>-<slug>`.
- The Developer commits per task with conventional, English commit messages that reference the story ID.
- QA opens the GitHub pull request with `gh`. The PR body links the story file and summarises the review and QA results.
- **Merging is always done by the human.** Agents never merge and never push to `main`. The hook enforces this: it rejects `gh pr merge` and every push or merge that would change the base branch, also when the human asks for it in chat. The human pushes and merges in their own terminal or on the hosting service.
- New and refined stories have no branch yet. They are committed locally on `main`, and the human pushes them. `/factory:implement` stops while `main` has unpushed commits, because these would end up in the pull request.
- From planning on, the story file is committed on the story branch and reaches `main` with the PR. `awaiting-merge` on `main` therefore proves that the PR was merged.

## 11. Escalation and failure handling

A story becomes `blocked` when:
- a review or QA loop exceeds its retry limit,
- the token budget is exceeded,
- an agent hits a question only the human can answer,
- a command fails in a way the agent cannot fix (e.g. missing tooling).

The blocking agent writes an **escalation note** into the story's Log: what happened, what was tried, and the decision needed. The human resolves it and moves the story back to `refinement` or `ready`.

**The gate guard.** A `PreToolUse` hook of the plugin checks every Bash, PowerShell, Edit, MultiEdit and Write call that Claude makes, in the main conversation and in every subagent, before it runs. In a project with a `factory.config.json` it rejects:

- the factory CLI's `approve`: only the human approves, by typing `/factory:approve`, whose `!` line runs without a tool call and is therefore not checked;
- `gh pr merge`, and every `git push`, `git merge` or `git pull` that would change the base branch (`git.baseBranch`), whether named, implied by the upstream, by `push.default=matching` or a configured push refspec, or by `--all`/`--mirror`;
- file edits that change the frontmatter or the Log of a story file, and new story files; agents keep editing their own sections;
- every change to the project's own `factory.config.json`;
- shell commands that visibly write to a story file or to `factory.config.json`: redirections, `sed -i`, `tee`, `cp`, `mv`, `rm`, `git checkout`/`git restore`/`git rm`, the PowerShell content and item cmdlets and the like, also through a folder above them or a wildcard.

Each rejection says what the allowed way is. The guard fails closed: inside a factory project, an error in the guard or a Node version the factory refuses stops the call instead of letting it through. An unreadable `factory.config.json` keeps `main` guarded. What the human runs in their own terminal or editor never reaches the hook.

The guard is a safety net against shortcuts, not a sandbox. Known gaps: disguised commands (`node -e`, `bash -c "..."`, `eval`, `xargs`, `find -delete`, scripts written to disk and run, variables in paths); broad git commands that also restore or remove story files, such as `git stash`, `git reset --hard` and `git clean`, which stay allowed because ordinary work needs them; `gh api` calls to the merge endpoint and `git update-ref`; story files and configurations of other factory projects on the same machine, which are guarded only in sessions of those projects; and switching hooks off with `disableAllHooks` or by uninstalling the plugin.

Notifications appear only in the dashboard ("waiting for you"). Until the dashboard exists (Phase 3), escalations are visible in the Claude Code session that started the run.

## 12. Retrospective

After a story is done, the Retro agent analyses its log, retry counts, review findings and forecast accuracy. It writes a short report to `backlog/retro/` and turns concrete improvement ideas — for skills, prompts, DoR/DoD or config — into **draft Tech Stories**. These pass through the normal process, including human approval. The factory never changes its own skills or prompts unreviewed.

## 13. Dashboard

### 13.1 Views

- **Board** — Kanban columns by state; each card shows the story and the active role agent.
- **Live activity** — streaming feed of the active agent's actions (tool calls, files touched, test runs).
- **Tokens** — actual vs. forecast per story and role; budget warnings.
- **History and metrics** — cycle time per state, review/QA rounds, escalations, forecast accuracy, retro proposals.
- **Waiting for you** — prominent list of stories in `awaiting-approval`, `awaiting-merge` and `blocked`.

### 13.2 Architecture

```
Claude Code hooks ──► event log (.factory/events/*.jsonl, gitignored)
                               │
backlog/*.md ── file watcher ──┤
                               ▼
                  Node server (TypeScript) ──SSE──► Web UI (TypeScript)
                  localhost only, read-only
```

- **Hooks** (session start, tool use, subagent start/stop) append structured events. This works even when the dashboard is not running.
- **The server** combines the event log with the backlog files and pushes updates to the browser via Server-Sent Events.
- **Read-only.** v1 never writes to the backlog. Interaction comes later.

## 14. Configuration

`factory.config.json` in the target project. The [README](../README.md#configuration) explains every option.

```json
{
  "idPrefix": "SF",
  "language": "en",
  "commands": {
    "test": "npm test",
    "lint": "npm run lint",
    "typecheck": "npx tsc --noEmit"
  },
  "limits": {
    "reviewRetries": 3,
    "qaRetries": 3,
    "splitThresholdTokens": 1500000,
    "maxScenarios": 16
  },
  "git": {
    "branchPrefix": "story/",
    "baseBranch": "main"
  },
  "definitionOfReady": [],
  "definitionOfDone": [],
  "principles": [
    "Single responsibility: every module, class and function has one reason to change",
    "…"
  ]
}
```

`principles` defaults to an empty list, so existing projects keep working unchanged. `factory init` writes the standard list of SOLID, Clean Code and KISS/YAGNI rules, one checkable rule per entry. A project shortens or rewrites the list: SOLID fits object-oriented code better than a small script.

The budget factor follows with the token budget in Phase 2.

## 15. Repository layout (this repository)

```
.claude-plugin/
  marketplace.json         # makes the plugin installable from this repo
plugin/
  .claude-plugin/plugin.json
  agents/                  # role agents
  skills/                  # one folder per skill
  templates/               # story templates, default config
  cli/                     # TypeScript CLI, run by Node directly: no build, no npm packages
    commands.ts            #   dispatches a command line to its handler
    commands/              #   the commands: arguments, branches, files, output
    story.ts, sections.ts, #   the domain: story format, states, gates, moves;
    gates.ts, lifecycle.ts #   no file system, git or processes
    backlog.ts, git.ts,    #   the details: story files, git, check commands
    checks.ts
    guard.ts, guard/       #   the gate guard's decisions on one tool call
    project-root.js        #   finds the project, also for the hook on an old Node
  hooks/                   # hooks.json and guard.js, the gate guard; later metrics, dashboard events
test/                      # tests of the CLI
dashboard/                 # Phase 3: Node server + web UI
backlog/                   # the factory's own backlog (dogfooding)
docs/
factory.config.json        # config for developing the factory itself
```

## 16. Bootstrapping

The factory is its own pilot project, which creates a chicken-and-egg problem: it cannot work on itself before its skills and orchestrator exist.

- **Phase 1** (backlog format, skills) is built conventionally, with stories already recorded in `backlog/` by hand.
- From **Phase 2** onwards, each new skill is tried on the factory's own backlog.
- From **Phase 3** onwards, the dashboard is built through the factory itself.
- Before Phase 4, a small separate sample project is used to check that the framework works outside this repository.

## 17. Risks

| Risk | Mitigation |
|---|---|
| Agents misjudge requirements | Gherkin criteria, open questions and human approval before implementation |
| AI reviewing AI code misses issues | Separate context and instructions for Reviewer/QA; mandatory tests and static analysis; human merge |
| Endless loops burn quota | Retry limits, token budget, escalation |
| Forecasts are inaccurate | Calibration with historical actuals; budget factor as a buffer |
| Framework only works in this repo | Config-driven design; separate sample project before Phase 4 |
| Status drift once parallel work arrives | Sequential v1; runtime state in the event log; revisit before introducing parallelism |
| Claude Code features change | Keep the orchestration thin; isolate hook and transcript parsing |

## 18. Open questions

- Exact source and format of token usage data (transcripts vs. hook payloads). To be verified in Phase 2.
- Whether `/factory:run` processes one story per call or continues until the queue is empty.
- Dashboard UI framework (e.g. React + Vite, or lighter).
