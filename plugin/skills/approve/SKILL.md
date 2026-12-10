---
name: approve
description: "Software Factory: human approval of a refined story."
argument-hint: "<story id>"
disable-model-invocation: true
allowed-tools:
  - Bash(node "${CLAUDE_PLUGIN_ROOT}/dist/factory.mjs" *)
  - PowerShell(node "${CLAUDE_PLUGIN_ROOT}/dist/factory.mjs" *)
---

# Approve a story

The user has typed this command, and that is the approval. The factory has already processed it:

!`node "${CLAUDE_PLUGIN_ROOT}/dist/factory.mjs" approve "$0" 2>&1 || true`

Tell the user the result in their language. If the story is ready, `/factory:plan $0` comes next. Mention that they need to push the base branch before `/factory:implement`: the factory does not push it. If it was refused, explain what is missing and how to fix it. Do not run the approval again yourself.
