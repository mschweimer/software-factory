---
name: implement
description: "Software Factory process step: implement a planned backlog story, or fix findings from its review or QA. Use when the user runs /factory:implement or asks to implement a story by its id."
argument-hint: "<story id>"
allowed-tools:
  - Bash(node "${CLAUDE_PLUGIN_ROOT}/cli/factory.js" *)
  - PowerShell(node "${CLAUDE_PLUGIN_ROOT}/cli/factory.js" *)
---

# Implement a story

`factory` below stands for `node "${CLAUDE_PLUGIN_ROOT}/cli/factory.js"`. Write that command out in full every time: permission checks reject shell variables, functions and aliases. Run it in the project root. When it refuses something, it says why: fix the cause or tell the user, but never edit the status, the Log or other frontmatter by hand: the factory rejects that. Talk to the user in their language.

Story: $0

1. Run `factory expect $0 in-progress`, then `factory base-pushed`. If the base branch is not pushed, ask the user to push it and stop. Never push it yourself: the factory rejects it.
2. Start the agent `factory:developer` in the foreground: implement story $0. Say whether it starts fresh or has findings to fix.
3. If the report starts with `BLOCKED:`, explain the problem to the user. If they decide to block the story, run `factory transition $0 blocked --by Developer --note "<what happened, what was tried, what to decide>"` and `factory save $0`.
4. Otherwise run `factory transition $0 review --by Developer` with the longest timeout the shell tool allows (600000 ms), because it runs the project's checks. If it is refused for open tasks, uncommitted changes or a failed command, start `factory:developer` again with the refusal message to fix, then try the move again. If that report starts with `BLOCKED:`, go to step 3.
5. Run `factory save $0`.

Tell the user what was built and any deviation from the plan. Next is `/factory:review $0`.
