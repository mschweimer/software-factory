# Software Factory — Concept

> Status: draft · Last updated: 2026-12-07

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
5. **Manual first, automated second.** The orchestrator only chains skills that also work on their own.
6. **Framework, not project.** Nothing project-specific is hard-coded. Test commands, quality gates, budgets and limits come from a configuration file in the target project.
7. **English artifacts.** Stories, documentation, code, comments and commits are written in English.

## 4. Process overview

### 4.1 Workflow states

```mermaid
stateDiagram-v2
    [*] --> draft: /story (dialog with PO)
    draft --> refinement: /refine
    refinement --> awaiting_approval: DoR met, forecast set
    awaiting_approval --> refinement: human answers questions / requests changes
    awaiting_approval --> ready: human approves (GATE 1)
    ready --> planning: /factory-run picks story
    planning --> in_progress
    in_progress --> review
    review --> in_progress: changes requested
    review --> qa: approved
    qa --> in_progress: QA failed
    qa --> awaiting_merge: DoD met, PR opened
    awaiting_merge --> done: human merges PR (GATE 2)
    planning --> blocked
    in_progress --> blocked
    review --> blocked
    qa --> blocked
    blocked --> refinement: human resolves
    blocked --> ready: human resolves
    done --> [*]
```

| State | Meaning | Acting role |
|---|---|---|
| `draft` | Story captured in dialog, not yet refined | PO |
| `refinement` | Technical analysis, open questions, acceptance criteria, forecast | PO, Architect |
| `awaiting-approval` | Waiting for the human to answer questions and approve | **Human** |
| `ready` | Approved, Definition of Ready met, queued by priority | — |
| `planning` | Technical approach and task breakdown | Architect |
| `in-progress` | Implementation on the story branch | Developer |
| `review` | Code review against plan, conventions and acceptance criteria | Reviewer |
| `qa` | Tests, Gherkin verification, static analysis | QA |
| `awaiting-merge` | Pull request open, Definition of Done met | **Human** |
| `done` | Pull request merged | Retro (afterwards) |
| `blocked` | A limit was hit or a decision is needed | **Human** |

### 4.2 Mapping to agile ceremonies

| Agile practice | Factory equivalent |
|---|---|
| Writing user stories | `/story` — interactive dialog with the PO agent |
| Backlog refinement | `/refine` — PO and Architect clarify, write Gherkin criteria, raise questions, forecast tokens |
| Estimation | Token forecast (see §8) instead of story points |
| Sprint planning | Per-story planning (Kanban), `/plan` |
| Implementation | `/implement` |
| Code review | `/review` by an independent Reviewer agent |
| QA / testing | `/qa` by an independent QA agent |
| Retrospective | `/retro` — improvement proposals, decided by the human |

## 5. Backlog model

### 5.1 Layout in the target project

```
backlog/
  stories/
    SF-0001-backlog-file-format.md
    SF-0002-refine-skill.md
  retro/
    2026-12-15-SF-0002.md
factory.config.yaml
```

The ID prefix (`SF`) is configurable per project. Priority is an explicit field, not the file order.

### 5.2 Story file format

````markdown
---
id: SF-0002
title: Refine skill
type: user-story          # user-story | tech-story | bug
status: awaiting-approval
priority: 2               # lower = more important
forecast_tokens: 400000
actual_tokens: 0
branch: null
pr: null
retries: { review: 0, qa: 0 }
created: 2026-12-08
updated: 2026-12-08
---

## Story
As a factory user I want to run `/refine` on a draft story
so that open questions and acceptance criteria are worked out before planning.

## Acceptance Criteria
```gherkin
Scenario: Draft story gets refined
  Given a story with status "draft"
  When I run /refine SF-0002
  Then the story contains Gherkin acceptance criteria
  And open questions are listed under "Open Questions"
  And the status is "awaiting-approval"
```

## Open Questions
- [ ] Q1: …  → Answer: …

## Technical Notes
(Architect, during refinement)

## Plan
(Architect, during planning — approach and task checklist)
- [ ] T1: …

## Review
(Reviewer — findings per round)

## QA Report
(QA — per acceptance criterion: passed/failed + evidence)

## Log
- 2026-12-08 draft → refinement (PO)
````

Bugs additionally carry `## Steps to Reproduce`, `## Expected` and `## Actual`.

### 5.3 Definition of Ready and Definition of Done

Both are configured per project in `factory.config.yaml` and checked by agents before the corresponding transition.

Default **Definition of Ready**:
- Story text follows the type template
- At least one Gherkin scenario per acceptance criterion
- No unanswered open questions
- Token forecast set and below the split threshold
- Approved by the human

Default **Definition of Done**:
- All plan tasks checked
- Reviewer approved
- Every Gherkin scenario verified with evidence
- Configured test, lint and type-check commands pass
- Pull request opened, story file updated

## 6. Roles (agents)

Each role is a Claude Code subagent defined in the plugin, with its own system prompt and a minimal tool set.

| Role | Responsibility | Writes | Tools (indicative) |
|---|---|---|---|
| **Product Owner** | Story dialog, user value, acceptance criteria, DoR check | Story, Acceptance Criteria, Open Questions | Read, Write (backlog only) |
| **Architect** | Technical analysis, forecast, approach, task breakdown | Technical Notes, Plan, `forecast_tokens` | Read, Grep, Glob, Write (backlog only) |
| **Developer** | Implements tasks and tests on the story branch | Code, tests, task checkboxes | Read, Write, Edit, Bash |
| **Reviewer** | Reviews diff against plan, conventions and criteria | Review section | Read, Grep, Bash (read-only git) |
| **QA** | Runs tests and static analysis, verifies each scenario | QA Report | Read, Bash |
| **Retro** | Analyses finished stories, proposes improvements | `backlog/retro/*`, draft Tech Stories | Read, Write (backlog only) |

The **orchestrator** is not an agent with its own judgement. It is a skill that moves stories through the states, invokes the right role and enforces limits.

## 7. Skills

All skills are part of the plugin and can be triggered manually. Plugin skills are namespaced in Claude Code (e.g. `/software-factory:refine`). The short names are used below.

| Skill | Purpose | State transition |
|---|---|---|
| `/story` | Create a story in dialog with the PO | → `draft` |
| `/refine <id>` | Refinement by PO + Architect | `draft` → `refinement` → `awaiting-approval` |
| `/approve <id>` | Human approval (after answering questions) | `awaiting-approval` → `ready` |
| `/plan <id>` | Approach and task breakdown | `ready` → `planning` → `in-progress` |
| `/implement <id>` | Implement the plan on the story branch | `in-progress` → `review` |
| `/review <id>` | Independent code review | `review` → `qa` or back to `in-progress` |
| `/qa <id>` | Tests, Gherkin check, static analysis, open PR | `qa` → `awaiting-merge` or back to `in-progress` |
| `/retro [<id>]` | Retrospective proposals | — |
| `/backlog` | Show the backlog by status and priority | — |
| `/factory-run` | Orchestrate the next `ready` story end to end | `ready` → `awaiting-merge` or `blocked` |

## 8. Token forecast and budget

- **Forecast.** During refinement the Architect forecasts the total tokens for planning, implementation, review and QA. Stories above a configurable split threshold must be split before they are ready.
- **Actuals.** Claude Code records token usage per session and subagent in its local transcripts. The factory collects these via hooks (e.g. on subagent stop) and writes `actual_tokens` to the story.
- **Hard budget.** If actual usage exceeds a configurable factor of the forecast (default **200 %**), the story is stopped and set to `blocked`.
- **Calibration.** Forecast and actual values of finished stories are kept. The Architect uses this history as a reference, so forecasts improve over time. Early forecasts are expected to be inaccurate.
- **Subscription limits.** The factory runs on a Claude subscription. Autonomous runs consume the same usage quota as interactive work; the budget also protects that quota.

## 9. Orchestration

`/factory-run` performs one pass:

1. Check `awaiting-merge` stories; mark merged PRs as `done` and trigger `/retro`.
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
- **Merging is always done by the human.** Agents never merge and never push to `main`.
- Story file updates made during a run are committed on the story branch and reach `main` with the PR.

## 11. Escalation and failure handling

A story becomes `blocked` when:
- a review or QA loop exceeds its retry limit,
- the token budget is exceeded,
- an agent hits a question only the human can answer,
- a command fails in a way the agent cannot fix (e.g. missing tooling).

The blocking agent writes an **escalation note** into the story's Log: what happened, what was tried, and the decision needed. The human resolves it and moves the story back to `refinement` or `ready`.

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

Example `factory.config.yaml` in a target project:

```yaml
idPrefix: SF
language: en
commands:
  test: npm test
  lint: npm run lint
  typecheck: npx tsc --noEmit
limits:
  reviewRetries: 3
  qaRetries: 3
  budgetFactor: 2.0          # stop at 200 % of forecast
  splitThresholdTokens: 1500000
git:
  branchPrefix: story/
  baseBranch: main
definitionOfReady: [ ... ]
definitionOfDone: [ ... ]
```

## 15. Repository layout (this repository)

```
.claude-plugin/
  marketplace.json         # makes the plugin installable from this repo
plugin/
  .claude-plugin/plugin.json
  agents/                  # role agents
  skills/                  # one folder per skill
  hooks/                   # event hooks for metrics and dashboard
  templates/               # story templates, default config
dashboard/                 # Node server + web UI
backlog/                   # the factory's own backlog (dogfooding)
docs/
  concept.md
  roadmap.md
factory.config.yaml        # config for developing the factory itself
```

The exact plugin structure is verified against the current Claude Code plugin documentation in Phase 1.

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
- Whether `/factory-run` processes one story per call or continues until the queue is empty.
- Plugin name and the resulting skill namespace.
- Dashboard UI framework (e.g. React + Vite, or lighter).
