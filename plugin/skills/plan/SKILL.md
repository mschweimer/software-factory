---
name: plan
description: "Software Factory process step: plan an approved backlog story on its own branch. Use when the user runs /factory:plan or asks to plan a story by its id."
argument-hint: "<story id>"
allowed-tools:
  - Bash(node "${CLAUDE_PLUGIN_ROOT}/cli/factory.js" *)
  - PowerShell(node "${CLAUDE_PLUGIN_ROOT}/cli/factory.js" *)
---

# Plan a story

`factory` below stands for `node "${CLAUDE_PLUGIN_ROOT}/cli/factory.js"`. Write that command out in full every time: permission checks reject shell variables, functions and aliases. Run it in the project root. When it refuses something, it says why: fix the cause or tell the user, but never edit the status, the Log or other frontmatter by hand: the factory rejects that. Talk to the user in their language.

Story: $0

1. Run `factory expect $0 ready planning`. If it is `ready`, run `factory start $0`, which creates the story branch and commits the story there.
2. Start the agent `factory:architect` in the foreground: story $0, mode planning.
3. If the Architect reports that the plan contradicts the story, ask the user how to go on.
4. Run `factory transition $0 in-progress --by Architect`.

Give the user the approach and the tasks in a few lines. Next is `/factory:implement $0`.
