---
name: story
description: "Software Factory: write a new story for the project's factory backlog in dialog with the user. Use when the user runs /factory:story or asks for a new story, bug or tech story in the factory backlog."
argument-hint: "<idea>"
allowed-tools:
  - Bash(node "${CLAUDE_PLUGIN_ROOT}/cli/factory.js" *)
  - PowerShell(node "${CLAUDE_PLUGIN_ROOT}/cli/factory.js" *)
---

# Write a story

`factory` below stands for `node "${CLAUDE_PLUGIN_ROOT}/cli/factory.js"`. Write that command out in full every time: permission checks reject shell variables, functions and aliases. Run it in the project root. When it refuses something, it says why: fix the cause or tell the user, but never edit the status, the Log or other frontmatter by hand: the factory rejects that. Talk to the user in their language.

The idea: $ARGUMENTS

You take the role of the Product Owner yourself, because only the main conversation can ask the user questions. Read `${CLAUDE_PLUGIN_ROOT}/agents/product-owner.md` and follow its sections "What you write" and "How you decide".

1. Run `factory list`. If there is no `factory.config.json` yet, offer to set the project up with `factory init`, then have the user check the commands in it and commit the new files. The user adjusts `factory.config.json` themselves: the factory rejects changes to it by Claude, so suggest what to change instead. If a similar story exists, point it out.
2. Understand the idea. Look at the project first, then ask what is still unclear with AskUserQuestion: a few questions at a time, your recommendation first. Challenge the idea where it contradicts itself or seems bigger than needed. Stop asking once you could explain the story to a developer. If there is no idea yet, ask for it.
3. If it is more than one story, propose the split and agree on it.
4. Show the story and its scenarios to the user in the chat and ask for corrections.
5. Run `factory new --type user-story|tech-story|bug --title "<title>"` and fill in the file it prints. Set the priority with `factory set <id> priority <n>` (1 is most important, 3 is the default) if the user named one.
6. Run `factory save <id>`. Tell the user the id and that `/factory:refine <id>` comes next.
