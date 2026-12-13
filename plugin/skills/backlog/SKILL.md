---
name: backlog
description: "Software Factory: show the project's factory backlog and what is waiting for the user, optionally filtered by status and type. Use when the user runs /factory:backlog or asks about the state of the factory backlog."
argument-hint: "[<status>|<type>]..."
allowed-tools:
  - Bash(node "${CLAUDE_PLUGIN_ROOT}/cli/factory.js" *)
  - PowerShell(node "${CLAUDE_PLUGIN_ROOT}/cli/factory.js" *)
---

# Show the backlog

`factory` below stands for `node "${CLAUDE_PLUGIN_ROOT}/cli/factory.js"`. Write that command out in full every time: permission checks reject shell variables, functions and aliases. Run it in the project root. When it refuses something, it says why: fix the cause or tell the user, but never edit the status, the Log or other frontmatter by hand: the factory rejects that. Talk to the user in their language.

Filter: $ARGUMENTS

The filter is a list of names, each a status or a type. An empty filter means the whole backlog.

1. Run `factory sync`, which marks merged stories as done. If it did, mention that this commit on the base branch still needs to be pushed by the user.
2. Run `factory list` with one option for each name in the filter, spelled exactly as the user typed it: `user-story`, `tech-story` and `bug` become `--type <name>`, every other name becomes `--status <name>`. Example: `draft bug` → `factory list --status draft --type bug`. Without a filter, run plain `factory list`.

If `factory list` refuses a name, tell the user that it is neither a status nor a type, and name the statuses from the message and the types `user-story`, `tech-story` and `bug`. Show no stories and stop. Do not correct the name, and do not run `factory list` again without it.

Show the list. With a filter, show and mention only the stories in the output, also when you say what is waiting for the user. If no story matches, say so. Put first what is waiting for the user, with the next step:

| State | Next step |
|---|---|
| `awaiting-merge` | merge the pull request |
| `blocked` | read the last Log entry, then `/factory:refine`, or `/factory:approve` to try again unchanged |
| `awaiting-approval` | `/factory:approve` |

For the others: `draft` and `refinement` → `/factory:refine`, `ready` and `planning` → `/factory:plan`, `in-progress` → `/factory:implement`, `review` → `/factory:review`, `qa` → `/factory:qa`.
