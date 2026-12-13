---
name: refine
description: "Software Factory process step: refine a backlog story until it is ready for approval. Use when the user runs /factory:refine or asks to refine a story by its id."
argument-hint: "<story id>"
allowed-tools:
  - Bash(node "${CLAUDE_PLUGIN_ROOT}/cli/factory.js" *)
  - PowerShell(node "${CLAUDE_PLUGIN_ROOT}/cli/factory.js" *)
---

# Refine a story

`factory` below stands for `node "${CLAUDE_PLUGIN_ROOT}/cli/factory.js"`. Write that command out in full every time: permission checks reject shell variables, functions and aliases. Run it in the project root. When it refuses something, it says why: fix the cause or tell the user, but never edit the status, the Log or other frontmatter by hand: the factory rejects that. Talk to the user in their language.

Story: $0

1. Run `factory expect $0 draft refinement awaiting-approval blocked`. Unless it is already in `refinement`, run `factory transition $0 refinement --by "Product Owner"`. If the user gave a reason for refining it again, pass it as `--note`.
2. Start the agent `factory:product-owner` in the foreground: refine story $0.
3. Start the agent `factory:architect` in the foreground: story $0, mode refinement.
4. If one of them proposes a split, discuss it with the user first. To split, narrow this story down and create the others with `factory new`, which works only on the base branch.
5. Ask the user every open question with AskUserQuestion, up to four at a time, the recommendation first. Give enough context that they can answer without opening the file. Record each answer in the story file: `- [x] Q1: <question> → Answer: <answer>`.
6. If answers change the story, start the Product Owner again to work them in, and the Architect again if they change the technical picture. Repeat from 5 until nothing is open. If the user does not want to answer yet, save the story and stop: it stays in `refinement`.
7. Run `factory transition $0 awaiting-approval --by Architect`. If the Definition of Ready is not met, have the responsible agent fix it.
8. Run `factory save $0`.

Then show the user what they are approving: the story, the scenarios, the decisions made, the main risk and the forecast. They approve it with `/factory:approve $0`, or say what to change. Approving is their decision alone: do not approve on their behalf.
