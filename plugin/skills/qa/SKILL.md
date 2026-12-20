---
name: qa
description: "Software Factory process step: test a reviewed backlog story and open its pull request. Use when the user runs /factory:qa or asks for QA of a story by its id."
argument-hint: "<story id>"
allowed-tools:
  - Bash(node "${CLAUDE_PLUGIN_ROOT}/cli/factory.js" *)
  - PowerShell(node "${CLAUDE_PLUGIN_ROOT}/cli/factory.js" *)
---

# Test a story

`factory` below stands for `node "${CLAUDE_PLUGIN_ROOT}/cli/factory.js"`. Write that command out in full every time: permission checks reject shell variables, functions and aliases. Run it in the project root. When it refuses something, it says why: fix the cause or tell the user, but never edit the status, the Log or other frontmatter by hand: the factory rejects that. Talk to the user in their language.

Story: $0

1. Run `factory expect $0 qa`.
2. Start the agent `factory:qa` in the foreground with exactly this prompt: "Test story $0." Add nothing else. The test has to be independent.
3. Read the latest round in the story file. If the verdict is `failed`:
   - Run `factory transition $0 in-progress --by QA`, then `factory save $0`.
   - If all retries are used, explain what keeps failing. If the user agrees, run `factory transition $0 blocked --by QA --note "<what happened, what was tried, what to decide>"` and save.
   - Tell the user what failed. Next is `/factory:implement $0`. Stop here.
4. If it `passed`, run `factory check $0 dod` with the longest timeout the shell tool allows (600000 ms), because it runs the project's checks. If that disagrees, have QA look again and correct its round. Never write a verdict yourself.
5. Run `factory save $0` and push the story branch: `git push --set-upstream origin <branch>`. Never push the base branch: the factory rejects it.
6. If the story has no `pr` yet, open one with `gh pr create --base <baseBranch>`. Title: `<title> ($0)`. Body: what changed, the result of review and QA, and the path of the story file. If `gh` is missing or not signed in, tell the user and stop.
7. Run `factory set $0 pr <url>`. Run `factory transition $0 awaiting-merge --by QA` with the longest timeout the shell tool allows (600000 ms), because it runs the project's checks. Then run `factory save $0` and push again.

Give the user the link to the pull request. Merging is their decision: never merge it yourself, the factory rejects it. After the merge they switch to the base branch, pull, and run `/factory:backlog`, which marks the story as done.
