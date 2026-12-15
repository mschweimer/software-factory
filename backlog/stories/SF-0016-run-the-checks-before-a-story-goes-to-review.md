---
id: SF-0016
title: "Run the checks before a story goes to review"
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

## Acceptance Criteria

```gherkin
Scenario: Work with passing checks goes to review
  Given a story in "in-progress" with all tasks done, its code committed and all checks passing
  When the Developer moves it to "review"
  Then the story is in "review"

Scenario: A failing check keeps the story in progress
  Given a story in "in-progress" whose test command fails
  When the Developer moves it to "review"
  Then the move is refused and the story stays in "in-progress"
  And the message names the failed command and the end of its output

Scenario: A switched-off check is skipped
  Given the lint command is set to null in factory.config.json
  When the Developer moves the story to "review"
  Then the lint command does not run

Scenario: The Developer checks the change against the principles
  Given the Developer has finished the tasks of a story
  When it reports back
  Then the report says which principles it checked the change against and what it fixed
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
