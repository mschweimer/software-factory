---
id: SF-0014
title: "Keep the safe Node versions up to date"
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

`SAFE_NODE` in `plugin/cli/node-version.js` goes out of date with every Node security release,
roughly once a month. An automatic check should compare it with the official release list
(<https://nodejs.org/dist/index.json>) and report when it has to be raised.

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

- 2026-12-10T21:33Z created (Product Owner)
