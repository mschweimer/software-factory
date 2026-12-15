---
id: SF-0018
title: "Tick met principles by name in review rounds"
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

As the human who reads the story, I want review rounds to explain only what is wrong, so that
they are short to read and cheap to re-read.

Measured on SF-0002: each review round spent about 800 words on reasons for principles that were
met, and the story file made up about 17 % of the context that the agents read again and again.
Met principles are ticked with their short name, the part before the colon. Reasons are written
only for broken principles. The factory accepts the short name as well as the full text.

QA does not change: it keeps one line of evidence per scenario, because that is the proof for the
human that the story works.

## Acceptance Criteria

```gherkin
Scenario: A principle ticked by its short name counts
  Given the principle "Single responsibility: every module, class and function has one reason to change"
  And the latest review round contains "- [x] Single responsibility"
  When the Reviewer moves the story to "qa"
  Then the principle counts as ticked

Scenario: A principle ticked with its full text still counts
  Given the latest review round contains the principle word for word and ticked
  When the Reviewer moves the story to "qa"
  Then the principle counts as ticked

Scenario: A principle without a colon is matched as a whole
  Given the principle "Keep it simple" and the round contains "- [x] Keep it simple"
  When the Reviewer moves the story to "qa"
  Then the principle counts as ticked

Scenario: A missing principle is still refused
  Given the latest review round does not mention "Small functions"
  When the Reviewer moves the story to "qa"
  Then the move is refused and the message names "Small functions"

Scenario: The Reviewer explains only broken principles
  Given the Reviewer finds that the change breaks "No duplication"
  When it writes its round
  Then met principles are ticked by name without a reason
  And "No duplication" is unticked with where the change breaks it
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
