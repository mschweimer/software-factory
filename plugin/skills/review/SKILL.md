---
name: review
description: "Software Factory process step: independent review of an implemented backlog story. Use when the user runs /factory:review with a story id. Not for reviewing other code or pull requests."
argument-hint: "<story id>"
allowed-tools:
  - Bash(node "${CLAUDE_PLUGIN_ROOT}/cli/factory.js" *)
  - PowerShell(node "${CLAUDE_PLUGIN_ROOT}/cli/factory.js" *)
---

# Review a story

`factory` below stands for `node "${CLAUDE_PLUGIN_ROOT}/cli/factory.js"`. Write that command out in full every time: permission checks reject shell variables, functions and aliases. Run it in the project root. When it refuses something, it says why: fix the cause or tell the user, but never edit the status, the Log or other frontmatter by hand: the factory rejects that. Talk to the user in their language.

Story: $0

1. Run `factory expect $0 review`.
2. Start the agent `factory:reviewer` in the foreground with exactly this prompt: "Review story $0." Add nothing else, neither what you know about the implementation nor what you expect. The review has to be independent.
3. Read the latest round in the story file.
   - `approved`: `factory transition $0 qa --by Reviewer`
   - `changes-requested`: `factory transition $0 in-progress --by Reviewer`
   - If the factory cannot read the verdict, or refuses `approved` because a principle is not ticked, have the Reviewer correct its round. Never write a verdict or tick a principle yourself.
   - If all retries are used, explain what keeps failing. If the user agrees, run `factory transition $0 blocked --by Reviewer --note "<what happened, what was tried, what to decide>"`.
4. Run `factory save $0`.

Tell the user the verdict and the findings. Next is `/factory:qa $0`, or `/factory:implement $0` after changes were requested.
