---
id: SF-0015
title: "Reject stories with too many scenarios in the Definition of Ready"
type: tech-story
status: done
priority: 1
forecast_tokens: 250000
actual_tokens: 0
branch: story/SF-0015-reject-stories-with-too-many-scenarios-in-the-defi
pr: https://github.com/mschweimer/software-factory/pull/7
review_retries: 0
qa_retries: 0
created: 2026-12-15
updated: 2026-12-20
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

**Approach.** The limit is one more problem function in the Definition of Ready, next to `forecastFits` in `plugin/cli/gates.ts`. `definitionOfReady` is the single check behind the gate `"refinement awaiting-approval"`, `approve` (from `awaiting-approval` and `blocked`) and `check <id> dor`, so all three get the limit without changing a caller. The number comes from `config.limits.maxScenarios` (`plugin/cli/config.ts`), where the existing merge with `DEFAULTS` supplies 16 and the existing loop in `invalidValues` already rejects anything that is not a whole number of 0 or more. `factory show` passes the one limit the Product Owner needs on to the agents; the Product Owner prompt tells it what to do with it.

**Responsibilities and dependencies.**

- `gates.ts`: a new `scenarioCountFits(story, config): Problems` decides whether the count fits. It counts with the existing `scenarios(story)` from `sections.ts` (an outline is one scenario, `Examples` rows are not counted), so there is still only one way to count. Message in the style of `forecastFits`: `17 scenarios are more than the limit of 16: split the story`. Domain logic only; no I/O.
- `config.ts`: owns the name, the type and the default of the limit (`maxScenarios: number` in `Config.limits`, `maxScenarios: 16` in `DEFAULTS.limits`). No new validation code.
- `commands/stories.ts`, `describe`: adds one top-level field `maxScenarios: config.limits.maxScenarios`, not the whole `limits` object, because no agent uses the other limits (interface segregation). `expect` reuses `describe` and gets the field too.
- No refactoring is needed first: the touched code follows the principles. The duplicated limit names in the `Config` type and `DEFAULTS` stay, as noted in the Technical Notes.
- `plugin/skills/story/SKILL.md` stays unchanged: the story says the Product Owner learns the limit during refinement, and the `refine` skill starts the Product Owner agent, which runs `show`.

**Tasks.**

- [x] T1: Check the scenario limit in the Definition of Ready. `plugin/cli/config.ts`: add `maxScenarios` to `Config.limits` and `DEFAULTS.limits` (16). `plugin/cli/gates.ts`: add `scenarioCountFits` and call it in `definitionOfReady` next to `forecastFits`. Tests in `test/workflow.test.ts`, with a small generator for n uniquely named, complete scenarios in the test file (`fill` appends to the section, so `makeReady`'s two scenarios plus 14 generated ones give 16, one more gives 17): (a) with the default config, i.e. no `limits` entry, 16 scenarios pass the move to `awaiting-approval` and 17 are refused with a message matching 17, 16 and "split the story" (scenarios "within the limit", "above the limit", "default limit"); (b) with `limits: { maxScenarios: 20 }`, 17 scenarios pass the move (scenario "own limit"); (c) a story forced to `blocked` with 17 scenarios is refused by `factory approve` with the same message and stays `blocked` (scenario "blocked story"). In `test/story.test.ts`, extend the table in "configuration mistakes are named" with `[{ limits: { maxScenarios: "many" } }, /"limits.maxScenarios" must be a whole number/]` (scenario "invalid limit").
- [x] T2: Show the limit to the Product Owner. `plugin/cli/commands/stories.ts`, `describe`: add `maxScenarios`. `plugin/agents/product-owner.md`, section "How you decide": one rule that the Product Owner proposes a split in its report when the acceptance criteria have more scenarios than `maxScenarios` from `show`, because the factory refuses such a story. Test in `test/workflow.test.ts`: a project with `limits: { maxScenarios: 20 }` prints `"maxScenarios": 20` in `factory show` (scenario "The Product Owner sees the scenario limit"); extending the existing test "show lists the principles and init writes the standard ones" with its own project is fine, a separate small test is clearer.
- [x] T3: Document the limit (Definition of Done). `README.md`, configuration table: a row `limits.maxScenarios` ("A story with more acceptance scenarios must be split; a Scenario Outline counts once", default `16`) next to `limits.splitThresholdTokens`. `docs/concept.md` section 5.3: a Definition of Ready line "No more scenarios than `limits.maxScenarios`", and make clear that "again on approval" includes a re-approval from `blocked`; section 14: `"maxScenarios": 16` in the example `limits`. `plugin/templates/factory.config.json`: `"maxScenarios": 16` in `limits`, so `factory init` writes it. Check: `npm test`, `npm run typecheck`, `npm run lint`.

## Review

### Round 1

- **Note** `plugin/skills/story/SKILL.md:16` — the `story` skill follows the Product Owner's "How you decide", whose new rule refers to `maxScenarios` from `show`, but the skill never runs `show` (only `list`, `new`, `set`, `save`). A new story with too many scenarios is therefore only caught in refinement, which is what the story asks for; telling the skill to read the limit would catch it one step earlier.
- **Note** `test/workflow.test.ts:119` — `check <id> dor` is not tested with the scenario limit. It calls the same `definitionOfReady`, so the behaviour is covered by construction, and the story has no scenario for it.

Verified: `npm test` (98 pass), `npm run typecheck` and `npm run lint` are clean. Every scenario has a test that fails when the behaviour breaks: `>` changed to `>=` fails the 16-scenario move, a different default fails the 17-scenario refusal with the default config, dropping `scenarioCountFits` fails the refusal and the blocked re-approval, dropping the `show` field fails the `show` test, and the config table case fails without the limit in `DEFAULTS.limits` (it would then be reported as an unknown key). README, concept 5.3 and 14 and the `init` template are updated as the Definition of Done asks.

- [x] Single responsibility: every module, class and function has one reason to change — `scenarioCountFits` only decides whether the count fits; counting stays in `scenarios`, the default in `config.ts`
- [x] Open/closed: new behaviour is added next to existing code, without rewriting unrelated parts of it — one new problem function added to the list in `definitionOfReady`, one field in `describe`, no caller changed
- [x] Liskov substitution: every implementation can replace what it implements without surprising the caller — no subtypes or implementations of an interface in this change
- [x] Interface segregation: no caller depends on functions, methods or fields it does not use — `show` gets only `maxScenarios`, not the whole `limits` object
- [x] Dependency inversion: domain logic does not depend on details such as I/O, frameworks or the command line — `scenarioCountFits` works on `Story` and `Config` only, without I/O
- [x] Meaningful names: names say what things are and do, without abbreviations or a comment to explain them — `scenarioCountFits`, `maxScenarios`, `scenarioBlock`, `TOO_MANY_SCENARIOS` follow the naming of `forecastFits` and the existing limits
- [x] Small functions: every function does one thing on one level of abstraction — `scenarioCountFits` and `scenarioBlock` are a few lines each, each test checks one scenario group
- [x] No duplication: every piece of logic and knowledge exists once — counting reuses `scenarios(story)`, validation reuses the loop in `invalidValues`, the refusal message is shared in the tests through `TOO_MANY_SCENARIOS`
- [x] No dead code: no unused code, commented-out code or leftover debug output — every added function, constant and field is used
- [x] Comments explain why, not what — the only new comment is the helper's doc comment, in the style of the existing helpers in `test/helpers.ts`; nothing else needs explaining
- [x] Explicit errors: nothing fails silently, and errors say what went wrong — the refusal names the count, the limit and the split; an invalid limit is named as `"limits.maxScenarios" must be a whole number`
- [x] Keep it simple: no abstraction, option or generality without a current use — no switch-off option, no second Definition of Ready variant, no new validation code

**Verdict:** approved

## QA Report

### Round 1

- [x] A story within the scenario limit is ready — temporary project, default config, 16 scenarios: `check 1 dor` printed "Definition of Ready: met", `transition 1 awaiting-approval` succeeded; also 15 scenarios plus one `Scenario Outline` with 50 `Examples` rows passed (counted as 16)
- [x] A story above the scenario limit is refused — 17 scenarios: `transition 1 awaiting-approval` exited 1 with "17 scenarios are more than the limit of 16: split the story", status stayed `refinement`; 16 scenarios plus an outline (17) refused the same way
- [x] The default limit applies without a config entry — refused with limit 16 both with no `limits` block and with an empty `"limits": {}`
- [x] A project sets its own limit — `"maxScenarios": 20` with 17 scenarios: move to `awaiting-approval` succeeded
- [x] A blocked story above the limit cannot be approved again — story in `blocked` with 17 scenarios: `approve 1` exited 1 with the same message, status stayed `blocked`; `approve` from `awaiting-approval` refused too
- [x] The Product Owner sees the scenario limit — `show 1` printed `"maxScenarios": 20` with the limit set, `16` without it; `factory init` writes `"maxScenarios": 16` into the template config
- [x] An invalid limit is reported — `"many"`, `-1`, `1.5`, `null`, `"16"`, `true` and `[]` each made `check` and `list` exit 1 with `"limits.maxScenarios" must be a whole number`; `0` refuses every story with a clear message, `1e9` accepts
- [x] Skills, agents and documentation match the new behaviour — README configuration table, `docs/concept.md` 5.3 (including re-approval from `blocked`) and 14, `plugin/templates/factory.config.json` and the split rule in `plugin/agents/product-owner.md` are updated

Checks: test passed (98 of 98), lint passed, typecheck passed

**Verdict:** passed

## Log

- 2026-12-15T22:20Z created (Product Owner)
- 2026-12-16T21:00Z draft → refinement (Product Owner)
- 2026-12-16T21:06Z refinement → awaiting-approval (Architect)
- 2026-12-16T21:07Z awaiting-approval → ready (Human)
- 2026-12-16T21:08Z ready → planning (Architect)
- 2026-12-16T21:09Z planning → in-progress (Architect)
- 2026-12-16T21:17Z in-progress → review (Developer)
- 2026-12-16T21:20Z review → qa (Reviewer)
- 2026-12-16T21:22Z qa → awaiting-merge (QA)
- 2026-12-20T21:57Z awaiting-merge → done (Factory)
