---
id: SF-0017
title: "Commit the story file with every transition"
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

As the human, I want each move of a story to need one call instead of two, so that the
orchestrating session uses fewer tokens.

Measured on SF-0002: the main sessions that run the skills used about 23 % of the story's tokens.
Their context starts at about 73k tokens, and every call reads it again. Today every skill runs
`factory save` right after `factory transition`. From now on `transition` commits the story file
itself, as `approve` already does. `save` stays for content changes without a move.

## Acceptance Criteria

```gherkin
Scenario: A transition commits the story file
  Given story SF-0001 in "in-progress" on its branch
  When the Developer moves it to "review"
  Then the story file is committed with the message "chore(backlog): SF-0001 review"

Scenario: A refused transition commits nothing
  Given a story whose gate is not met
  When an agent tries to move it
  Then no commit is made

Scenario: Only the story file is committed
  Given another file in the project is changed but not committed
  When a story is moved
  Then the commit contains only the story file

Scenario: save still commits content changes
  Given an agent changed the Plan of a story without moving it
  When it runs "factory save"
  Then the story file is committed

Scenario: Skills no longer save after a transition
  Given the skills of the plugin
  When they move a story
  Then none of them runs "factory save" directly after "factory transition"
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
