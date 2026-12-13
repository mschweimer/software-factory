# Software Factory — Roadmap

> Status: Phase 1 in acceptance · Last updated: 2026-12-10 · See [concept.md](concept.md) for the design.

Each phase ends with explicit exit criteria. A phase is complete only when all of them are met.

## Phase 1 — Backlog and manual skills

**Goal:** Every process step works as a manually triggered skill and produces the right artifacts.

Deliverables:
- Plugin skeleton (`.claude-plugin/marketplace.json`, `plugin/.claude-plugin/plugin.json`), installable locally
- Story templates (User Story, Tech Story, Bug) and the story file format
- `factory.config.json` schema with defaults (commands, limits, DoR, DoD)
- Role agents: PO, Architect, Developer, Reviewer, QA
- CLI that enforces the workflow: states, DoR, DoD, retry limits
- Skills: `/factory:story`, `refine`, `approve`, `plan`, `implement`, `review`, `qa`, `backlog`
- Git workflow: story branch, commits per task, PR via `gh`
- The factory's own backlog in `backlog/`, with the remaining roadmap items as stories

Exit criteria:
- [ ] The plugin installs into a project via the local marketplace
- [ ] One story can be taken from `draft` to `awaiting-merge` by running each skill by hand
- [ ] Every transition updates status, sections and log in the story file
- [ ] DoR and DoD are checked and block the transition when not met

## Phase 2 — Automated single-story run

**Goal:** One approved story runs to a green pull request without intervention.

Deliverables:
- `/factory:run` orchestrator
- Hook that guards the human gates (delivered with SF-0002)
- Token tracking: hooks write events, actuals are written to the story
- Hard token budget
- Automatic `blocked` state with escalation notes

Exit criteria (= the agreed success criterion):
- [ ] A real story from the factory's own backlog runs from `ready` to an open, green PR with no human input
- [ ] Exceeding a retry limit or the budget reliably leads to `blocked` with a useful escalation note
- [ ] Forecast and actual tokens are recorded for every finished story

## Phase 3 — Dashboard

**Goal:** Real-time visibility of agents, stories and costs. Built through the factory itself.

Deliverables:
- Event log (`.factory/events/*.jsonl`) fed by hooks
- Node/TypeScript server: file watcher + event log + Server-Sent Events, localhost only
- Web UI: Board, Live activity, Tokens, History and metrics, "Waiting for you"

Exit criteria:
- [ ] While `/factory:run` is active, the board shows the active agent and story within ~1 second
- [ ] Stories waiting for the human are clearly highlighted
- [ ] Token actual vs. forecast is visible per story and role
- [ ] At least half of the dashboard stories were implemented by the factory itself

## Phase 4 — Learning, scale and portability

**Goal:** The factory improves itself under human control and works beyond this repository.

Candidates (each becomes a story in the backlog first):
- Retro agent and `/factory:retro`: reports and draft Tech Stories after each done story
- Forecast calibration from historical actuals
- Validation on a separate sample project
- Parallel processing of several stories (worktrees, WIP limit, dependencies)
- Dashboard interaction (approvals, answering questions)
- Cloud or scheduled execution (headless runs)
- Browser-based end-to-end tests in QA
