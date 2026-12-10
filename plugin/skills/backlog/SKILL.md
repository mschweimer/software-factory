---
name: backlog
description: "Software Factory: show the project's factory backlog and what is waiting for the user. Use when the user runs /factory:backlog or asks about the state of the factory backlog."
allowed-tools:
  - Bash(node "${CLAUDE_PLUGIN_ROOT}/dist/factory.mjs" *)
  - PowerShell(node "${CLAUDE_PLUGIN_ROOT}/dist/factory.mjs" *)
---

# Show the backlog

`factory` below stands for `node "${CLAUDE_PLUGIN_ROOT}/dist/factory.mjs"`. Write that command out in full every time: permission checks reject shell variables, functions and aliases. Run it in the project root. When it refuses something, it says why: fix the cause or tell the user, but never edit the status, the Log or other frontmatter by hand. Talk to the user in their language.

1. Run `factory sync`, which marks merged stories as done. If it did, mention that this commit on the base branch still needs to be pushed by the user.
2. Run `factory list`.

Show the list. Put first what is waiting for the user, with the next step:

| State | Next step |
|---|---|
| `awaiting-merge` | merge the pull request |
| `blocked` | read the last Log entry, then `/factory:refine`, or `/factory:approve` to try again unchanged |
| `awaiting-approval` | `/factory:approve` |

For the others: `draft` and `refinement` → `/factory:refine`, `ready` and `planning` → `/factory:plan`, `in-progress` → `/factory:implement`, `review` → `/factory:review`, `qa` → `/factory:qa`.
