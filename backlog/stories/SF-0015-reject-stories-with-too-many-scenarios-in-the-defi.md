---
id: SF-0015
title: "Reject stories with too many scenarios in the Definition of Ready"
type: tech-story
status: draft
priority: 1
forecast_tokens: null
actual_tokens: 0
branch: null
pr: null
review_retries: 0
qa_retries: 0
created: 2026-12-15
updated: 2026-12-15
---

## Story

As the human who approves stories, I want the factory to refuse a story with more acceptance
scenarios than the project allows, so that stories stay small enough to read and cheap to run.

Measured on SF-0002 (29 scenarios): its first Developer run made 70 calls with a context of up to
191k tokens and used about 30 % of the story's tokens. Every call reads the whole context again,
so the cost of a run grows faster than its length. The forecast limit (`splitThresholdTokens`)
did not catch it: the forecast was 1.1 million tokens.

A new limit `limits.maxScenarios` in `factory.config.json`, default 12, is part of the Definition
of Ready. The factory counts the scenarios; nothing is estimated. The forecast limit stays as it
is. SF-0001 had 12 scenarios and went through without rework.

## Acceptance Criteria

```gherkin
Scenario: A story within the scenario limit is ready
  Given limits.maxScenarios is 12 and a story has 12 scenarios
  When the Architect moves it to "awaiting-approval"
  Then the Definition of Ready does not complain about the number of scenarios

Scenario: A story above the scenario limit is refused
  Given limits.maxScenarios is 12 and a story has 13 scenarios
  When the Architect moves it to "awaiting-approval"
  Then the move is refused
  And the message names 13 scenarios, the limit 12 and asks to split the story

Scenario: The default limit applies without a config entry
  Given factory.config.json has no limits.maxScenarios and a story has 13 scenarios
  When the Architect moves it to "awaiting-approval"
  Then the move is refused with the limit 12

Scenario: A project sets its own limit
  Given limits.maxScenarios is 20 and a story has 13 scenarios
  When the Architect moves it to "awaiting-approval"
  Then the Definition of Ready does not complain about the number of scenarios

Scenario: An invalid limit is reported
  Given limits.maxScenarios is "many"
  When any factory command runs
  Then it reports that "limits.maxScenarios" must be a whole number
```

## Open Questions

<!-- "- [ ] Q1: ..." while open, "- [x] Q1: ... → Answer: ..." once answered. -->

## Technical Notes

<!-- Architect, during refinement -->

## Readiness

<!-- Ticked copy of each "definitionOfReady" entry from factory.config.json -->

## Plan

<!-- Architect, during planning: approach, then tasks as "- [ ] T1: ..." -->

## Review

## QA Report

## Log

- 2026-12-15T22:20Z created (Product Owner)
