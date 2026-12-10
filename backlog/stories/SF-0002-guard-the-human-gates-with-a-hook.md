---
id: SF-0002
title: "Guard the human gates with a hook"
type: tech-story
status: draft
priority: 2
forecast_tokens: null
actual_tokens: 0
branch: null
pr: null
review_retries: 0
qa_retries: 0
created: 2026-12-10
updated: 2026-12-10
---

## Story

Agents must not be able to bypass the approval or the status rules, neither by running
`factory approve` in a shell nor by editing the frontmatter of a story file. A plugin hook
rejects both, and also merging and pushing to the base branch.

Needed before any run is unattended (see concept, section 11).

## Acceptance Criteria

<!-- One ```gherkin block. Every scenario needs a unique name, a When and a Then. -->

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

- 2026-12-10T21:03Z created (Product Owner)
