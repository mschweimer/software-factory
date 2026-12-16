---
id: SF-0015
title: "Reject stories with too many scenarios in the Definition of Ready"
type: tech-story
status: ready
priority: 1
forecast_tokens: 250000
actual_tokens: 0
branch: null
pr: null
review_retries: 0
qa_retries: 0
created: 2026-12-15
updated: 2026-12-16
---

## Story

As the human who approves stories, I want the factory to refuse a story with more acceptance
scenarios than the project allows, so that stories stay small enough to read and cheap to run.

Measured on SF-0002 (31 scenarios by the factory's count): its first Developer run made 70 calls
with a context of up to 191k tokens and used about 30 % of the story's tokens. Every call reads the
whole context again, so the cost of a run grows faster than its length. The forecast limit
(`splitThresholdTokens`) did not catch it: the forecast was 1.1 million tokens.

A new limit `limits.maxScenarios` in `factory.config.json`, default 16, is part of the Definition
of Ready. The factory counts the scenarios; nothing is estimated. The forecast limit stays as it
is. The default is the largest story measured to go through without rework: SF-0001 had 16
scenarios by the factory's count (12 `Scenario:` and 4 `Scenario Outline:`). The limit refuses the
size that was measured to be expensive, not one that was measured to work.

The Product Owner learns the limit during refinement, so a story is split before the Architect
spends tokens on analysis and forecast: `factory show` prints `limits.maxScenarios`, and the
Product Owner proposes a split when the acceptance criteria exceed it.

Rules:

- The limit is checked wherever the Definition of Ready is checked: on the move to
  `awaiting-approval`, on every approval and by `factory check <id> dor`. This includes a
  re-approval of a story from `blocked`, the same way the forecast limit already behaves: a
  stuck story above the limit goes back to `refinement` and is split. Stories past approval are
  only affected when they are approved again.
- A `Scenario Outline:` counts as one scenario, the same way the factory counts scenarios today.
  Its `Examples` rows are not counted.
- `limits.maxScenarios` is validated like the other limits: a whole number of 0 or more. There is
  no way to switch the limit off; a project that wants none sets a high number.

## Acceptance Criteria

```gherkin
Scenario: A story within the scenario limit is ready
  Given limits.maxScenarios is 16 and a story has 16 scenarios
  When the story is moved to "awaiting-approval"
  Then the Definition of Ready does not complain about the number of scenarios

Scenario: A story above the scenario limit is refused
  Given limits.maxScenarios is 16 and a story has 17 scenarios
  When the story is moved to "awaiting-approval"
  Then the move is refused
  And the message names 17 scenarios, the limit 16 and asks to split the story

Scenario: The default limit applies without a config entry
  Given factory.config.json has no limits.maxScenarios and a story has 17 scenarios
  When the story is moved to "awaiting-approval"
  Then the move is refused with the limit 16

Scenario: A project sets its own limit
  Given limits.maxScenarios is 20 and a story has 17 scenarios
  When the story is moved to "awaiting-approval"
  Then the Definition of Ready does not complain about the number of scenarios

Scenario: A blocked story above the limit cannot be approved again
  Given limits.maxScenarios is 16 and a story in "blocked" has 17 scenarios
  When the human approves the story
  Then the approval is refused
  And the message names 17 scenarios, the limit 16 and asks to split the story

Scenario: The Product Owner sees the scenario limit
  Given limits.maxScenarios is 20
  When "factory show" is run for a story
  Then its output contains maxScenarios with the value 20

Scenario: An invalid limit is reported
  Given limits.maxScenarios is "many"
  When a factory command reads factory.config.json
  Then it reports that "limits.maxScenarios" must be a whole number
```

## Open Questions

<!-- "- [ ] Q1: ..." while open, "- [x] Q1: ... → Answer: ..." once answered. -->
- [x] Q1: Should the Product Owner learn the limit during refinement, so a story is split before the Architect spends tokens on analysis and forecast? Options: (a) no, the refusal on the move to "awaiting-approval" is enough; (b) `factory show` prints `limits.maxScenarios` and the Product Owner proposes a split when the criteria exceed it, which adds one scenario. Recommended: (b), because the refusal otherwise only comes after the Architect's work is done. → Answer: (b), `factory show` prints `limits.maxScenarios` and the Product Owner proposes a split when the criteria exceed it.
- [x] Q2: The factory's own count gives SF-0001 16 scenarios, not 12, and SF-0002 31, not 29: SF-0001 has 12 `Scenario:` and 4 `Scenario Outline:`, and the story counts an outline as one scenario. With the default 12, SF-0001, which went through without rework, would have been refused. Which default? Options: (a) keep 12 and correct the reasoning in the story text; (b) 16, the largest story measured to go through without rework; the scenarios then use 16 and 17 instead of 12 and 13. Recommended: (b), because the limit should refuse the size that was measured to be expensive, not one that was measured to work. If you want stories smaller on purpose, (a). → Answer: (b), default 16; the scenarios use 16 and 17.
- [x] Q3: `factory approve` also accepts a story in `blocked`, and checks the whole Definition of Ready again (`plugin/cli/commands/workflow.ts`, `approve`). A story blocked during implementation that has more scenarios than the limit could then not be approved again, although the story says stories past approval are not affected. Options: (a) the limit applies on every approval, including a re-approval from `blocked`; the human sends the story back to `refinement` and splits it. The forecast limit already behaves this way; (b) skip the scenario limit when approving from `blocked`, which needs a second variant of the Definition of Ready. Recommended: (a): one Definition of Ready, a re-approval is an approval, and a story that got stuck is the case where splitting pays off most. The sentence in the story then reads "only stories that are approved again are affected". → Answer: (a), the limit applies on every approval, including a re-approval from `blocked`.

## Technical Notes

<!-- Architect, during refinement -->

**Where the Definition of Ready lives.** `definitionOfReady(story, config)` in `plugin/cli/gates.ts` is the single check behind all three places the story names: the gate `"refinement awaiting-approval"` in `GATES`, `approve` in `plugin/cli/commands/workflow.ts` (which accepts `awaiting-approval` and `blocked`) and `check <id> dor` in `plugin/cli/commands/guards.ts`. A new problem function next to `forecastFits`, e.g. `scenarioCountFits(story, config)`, added to the list in `definitionOfReady`, covers all three without touching the callers, including the re-approval from `blocked` (Q3 (a)). No second variant of the Definition of Ready is needed.

**Counting.** `scenarios(story)` in `plugin/cli/sections.ts` already counts `Scenario:` and `Scenario Outline:` once each and ignores `Examples` rows, as the story asks. Reuse it; do not count a second way. Gherkin synonyms such as `Example:` or `Scenario Template:` are not counted, but they also fail the existing "at least one scenario" check, so nothing slips through that is accepted today.

**Configuration.** `plugin/cli/config.ts`: add `maxScenarios: number` to `Config.limits` and `maxScenarios: 16` to `DEFAULTS.limits`. `withDefaults` merges the defaults into a partial `limits` object, so the default applies without an entry ("The default limit applies without a config entry"). `invalidValues` already checks every key of `config.limits` as a whole number of 0 or more and names it as `"limits.<name>" must be a whole number`, so "An invalid limit is reported" needs no new validation code, only a test case in the existing table in `test/story.test.ts` ("configuration mistakes are named"). With 0 every story is refused, with a clear message; that follows from the story's rule "0 or more, like the other limits" and needs no special case.

**Refusal message.** `demand` in `gates.ts` prints `<gate>: not met` and one line per problem; `approve` reports through the same function. The new problem must name the count, the limit and the split, e.g. `17 scenarios are more than the limit of 16: split the story`, in the style of `forecastFits`.

**`show` prints the limit (Q1 (b)).** `describe` in `plugin/cli/commands/stories.ts` builds the JSON of `show` (and of `expect`, which reuses it). Add one top-level field `maxScenarios: config.limits.maxScenarios` next to `principles` and `commands`; only this limit, because no agent uses the others (interface segregation). One sentence in `plugin/agents/product-owner.md`, section "How you decide": if the acceptance criteria have more scenarios than `maxScenarios` from `show`, propose a split in the report. The `story` skill (`plugin/skills/story/SKILL.md`) follows that same section when the main conversation takes the Product Owner role, so new stories are covered without a change there; `plugin/skills/refine/SKILL.md` already discusses a proposed split with the user. `test/workflow.test.ts` has a `show` test to extend ("show lists the principles and init writes the standard ones").

**Tests.** `test/workflow.test.ts` drives the real CLI through `project(t, config)` from `test/helpers.ts`, which takes a config object, so a project with `limits: { maxScenarios: 20 }` is one line. The test needs a Gherkin block with n scenarios; `GHERKIN` in `helpers.ts` has two fixed ones, so a small generator for n scenarios belongs in the test (or helpers, if more than one test uses it). For the blocked scenario, `p.force("blocked")` exists and is already used in `workflow.test.ts`; `approve` must then refuse with the message. `makeReady` stays as it is; two scenarios are below every sensible limit.

**Documentation that must change (Definition of Done).** The limits are written down in three places, all of which need the new entry: `README.md` (configuration table, next to `limits.splitThresholdTokens`), `docs/concept.md` section 5.3 (Definition of Ready list; say that a re-approval from `blocked` is checked too) and section 14 (example config), and `plugin/templates/factory.config.json` (what `factory init` writes). The repository's own `factory.config.json` has no `limits` block and gets the default.

**Principles in the affected code.** Nothing in `gates.ts` or `describe` stands in the way. In `config.ts` the limit names exist twice, in the `Config.limits` type and in `DEFAULTS.limits` (no duplication); the type could be derived from the defaults, but that is unrelated to this story and not needed for it. The triple documentation of the configuration (README, concept, template) is a duplication of knowledge the Definition of Done makes us pay for in every config story; not worth fixing here.

**Risks.** Low. In this backlog SF-0001 (16) sits exactly at the default and SF-0002 (31) above it; both are `done` and never approved again. All stories in `draft` have 0 to 5 scenarios, this one has 7. A story in `blocked` above 16 would have to go back to `refinement` before it can be approved again; there is none today.

## Readiness

<!-- Ticked copy of each "definitionOfReady" entry from factory.config.json -->

## Plan

<!-- Architect, during planning: approach, then tasks as "- [ ] T1: ..." -->

## Review

## QA Report

## Log

- 2026-12-15T22:20Z created (Product Owner)
- 2026-12-16T21:00Z draft → refinement (Product Owner)
- 2026-12-16T21:06Z refinement → awaiting-approval (Architect)
- 2026-12-16T21:07Z awaiting-approval → ready (Human)
