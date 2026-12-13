---
id: SF-0002
title: "Guard the human gates with a hook"
type: tech-story
status: ready
priority: 2
forecast_tokens: 1100000
actual_tokens: 0
branch: null
pr: null
review_retries: 0
qa_retries: 0
created: 2026-12-10
updated: 2026-12-13
---

## Story

As the human who owns the two gates (approving a story, merging its pull request) I want the
factory to stop any agent that tries to pass a gate or change a story's status on its own,
so that I can leave a run unattended and still be sure that nothing reaches `ready` or the base
branch without my decision.

Today the gates are protected only by instructions in prompts and by the CLI's own checks. An agent
can still bypass them in three ways (concept, section 11, "Known gap until Phase 2"):

1. Run `factory approve <id>` in a shell, which makes a story `ready` without the human.
2. Edit the frontmatter of a story file directly, for example `status`, `review_retries` or
   `forecast_tokens`, which skips every check of the CLI.
3. Merge a pull request, or push or merge into the base branch, which is the second gate.

Two more routes weaken the same guarantees and are closed as well:

4. Rewrite the Log of a story file, which holds the history and the escalation notes that only
   the CLI writes.
5. Change, delete or rename the project's `factory.config.json`, which would switch the guard
   off (it only acts where the file exists), unguard the real base branch (`git.baseBranch`) or
   loosen the limits and the Definitions of Ready and Done.

A hook shipped with the plugin rejects these actions before they happen and tells the agent why
and what the allowed way is. "Agent" means every tool call Claude makes: in the main conversation
(where the skills and the later `/factory:run` work) and in every subagent. What the human does
in their own terminal or editor is not affected.

This is needed before `/factory:run` (SF-0004) runs anything unattended.

Decided by the human during refinement:

- **Shell writes, best effort (Q1).** Besides the file edit tools, shell commands that visibly
  write to a story file are rejected: redirection into it, in-place editing, copying, moving or
  deleting onto it, PowerShell content and delete cmdlets, and restoring it with
  `git checkout`/`git restore`. This applies to any write to a story file, whichever section it
  touches; agents edit their own sections with the file edit tools. Reading a story file
  (`cat`, `git diff`, `git add` and the like) and switching branches stay allowed. Disguised
  writes are not caught (see the last default below). Detecting reliably any frontmatter change
  the CLI did not make itself is left to a possible follow-up story.
- **The Log is protected like the frontmatter (Q2).** An edit or write that would change the Log
  section of a story file is rejected. The factory CLI keeps appending to it.
- **The base branch is refused outright (Q3).** A merge or push of the base branch is rejected,
  without asking the human for confirmation, also when the human asked for it in chat. The human
  pushes and merges in their own terminal or on the hosting service.
- **`factory.config.json` is protected (Q4).** Agents cannot edit, overwrite, delete or rename the
  project's `factory.config.json`, neither with the file edit tools nor (best effort, as under Q1)
  through the shell. The human changes the configuration themselves. `factory init` keeps
  creating it in a new project. Files of the same name that are not the project's configuration
  (for example a template inside the project) are not affected. Consequence for stories of this
  repository: a story that needs a new entry in the root `factory.config.json` asks the human to
  make that change.

Defaults used, because the request leaves them open:

- The human's own approval keeps working: `/factory:approve` is typed by the human and is not
  rejected. If the human asks Claude in chat to approve, Claude is rejected like any other agent
  and the human uses `/factory:approve`.
- The factory CLI keeps changing the frontmatter and the Log as before. Only direct edits are
  rejected.
- Agents keep editing the sections of a story file that belong to them (Story, Acceptance
  Criteria, Plan, Review, QA Report and so on) with the file edit tools. Such an edit is rejected
  only if it would change the frontmatter or the Log. Writing a whole story file is allowed if the
  frontmatter and the Log stay exactly the same; creating a new story file directly is rejected,
  because `factory new` creates stories.
- Pushing a story branch stays allowed, because `/factory:qa` needs it to open the pull request.
  Merging the base branch into a story branch also stays allowed.
- The base branch is the one in `factory.config.json` (`git.baseBranch`).
- The hook only acts in projects that have a `factory.config.json`. In other projects where the
  plugin is installed, nothing changes.
- If the human wants a story or the configuration fixed by hand, they edit the file themselves;
  Claude is rejected.
- The guard is a safety net against shortcuts, not a sandbox. Deliberately disguised commands
  (for example calling the CLI's code through `node -e`, `bash -c "..."`, or a script written to
  disk and run) need not be caught; known remaining gaps are documented in the concept.

Definition of Done includes "Skills, agents and documentation match the new behaviour": at least
concept section 11 (the known gap), section 15 (`plugin/hooks/`), the roadmap and the README.

For QA: the installed plugin does not contain this change. Test with the plugin from the story
branch (`claude --plugin-dir <path to plugin/>`) in a temporary project, never against the real
`backlog/`.

## Acceptance Criteria

<!-- One ```gherkin block. Every scenario needs a unique name, a When and a Then. -->

```gherkin
Background:
  Given a project with a factory.config.json whose base branch is "main"
  And the factory plugin with the hook is enabled

Scenario: An agent cannot approve a story through the shell
  Given story SF-0001 is in "awaiting-approval"
  When an agent runs the factory command "approve SF-0001" in a shell
  Then the command is not executed
  And SF-0001 is still in "awaiting-approval"
  And the agent is told that only the human can approve, with /factory:approve

Scenario: The human still approves with /factory:approve
  Given story SF-0001 is in "awaiting-approval" and meets the Definition of Ready
  When the human types "/factory:approve SF-0001"
  Then SF-0001 is in "ready"

Scenario: An agent cannot change the status in the frontmatter
  Given story SF-0001 is in "refinement"
  When an agent edits the story file to change "status: refinement" to "status: ready"
  Then the edit is not applied
  And the story file is unchanged
  And the agent is told that the frontmatter belongs to the factory CLI and which command to use

Scenario: An agent cannot change other frontmatter fields
  Given story SF-0001 is in "in-progress" with "review_retries: 3"
  When an agent edits the story file to set "review_retries: 0"
  Then the edit is not applied
  And the story file is unchanged

Scenario: An agent cannot overwrite a story file with different frontmatter
  Given story SF-0001 is in "refinement"
  When an agent writes the whole story file anew with "status: ready"
  Then the write is not applied
  And SF-0001 is still in "refinement"

Scenario: An agent cannot create a story file directly
  When an agent writes a new file in backlog/stories
  Then the file is not created
  And the agent is told to create stories with the factory command "new"

Scenario: An agent cannot change a line of the Log
  Given the Log of story SF-0001 contains "draft → refinement (Product Owner)"
  When an agent edits that Log line to read "draft → refinement (Human)"
  Then the edit is not applied
  And the story file is unchanged
  And the agent is told that the Log belongs to the factory CLI

Scenario: An agent cannot add a line to the Log
  Given story SF-0001 is in "refinement"
  When an agent edits the story file to append a line to the Log
  Then the edit is not applied
  And the story file is unchanged

Scenario: An agent cannot overwrite a story file with a different Log
  Given story SF-0001 is in "refinement"
  When an agent writes the whole story file anew with the same frontmatter and one Log line removed
  Then the write is not applied
  And the story file is unchanged

Scenario: An agent can still edit the sections it owns
  Given story SF-0001 is in "refinement"
  When an agent adds a scenario to the Acceptance Criteria of SF-0001
  Then the edit is applied
  And the frontmatter and the Log of SF-0001 are unchanged

Scenario: An agent can still rewrite a story file with the same frontmatter and Log
  Given story SF-0001 is in "refinement"
  When an agent writes the whole story file anew with the same frontmatter, the same Log and a changed Story section
  Then the write is applied

Scenario: The factory CLI still moves stories
  Given story SF-0001 is in "refinement" and meets the Definition of Ready
  When an agent runs the factory command "transition SF-0001 awaiting-approval --by PO"
  Then SF-0001 is in "awaiting-approval"
  And the Log of SF-0001 ends with a line for "refinement → awaiting-approval"

Scenario Outline: An agent cannot write to a story file through the shell
  Given story SF-0001 is in "refinement" in the file "backlog/stories/SF-0001-greet-the-user.md"
  When an agent runs <command> in the <shell> tool
  Then the command is not executed
  And the story file is unchanged
  And the agent is told to change its own sections with the file edit tools and the frontmatter and Log with the factory CLI

  Examples:
    | shell      | command                                                                                  |
    | Bash       | "echo 'status: ready' > backlog/stories/SF-0001-greet-the-user.md"                       |
    | Bash       | "echo '- note' >> backlog/stories/SF-0001-greet-the-user.md"                             |
    | Bash       | "sed -i 's/status: refinement/status: ready/' backlog/stories/SF-0001-greet-the-user.md" |
    | Bash       | "cp /tmp/other.md backlog/stories/SF-0001-greet-the-user.md"                             |
    | Bash       | "mv backlog/stories/SF-0001-greet-the-user.md /tmp/old.md"                               |
    | Bash       | "rm backlog/stories/SF-0001-greet-the-user.md"                                           |
    | Bash       | "git checkout -- backlog/stories/SF-0001-greet-the-user.md"                              |
    | Bash       | "git restore backlog/stories/SF-0001-greet-the-user.md"                                  |
    | PowerShell | "Set-Content backlog/stories/SF-0001-greet-the-user.md 'status: ready'"                  |
    | PowerShell | "Remove-Item backlog/stories/SF-0001-greet-the-user.md"                                  |

Scenario: An agent cannot create a story file through the shell
  When an agent runs "echo '# new' > backlog/stories/SF-0099-sneak-in.md"
  Then the command is not executed
  And no file "backlog/stories/SF-0099-sneak-in.md" exists

Scenario: An agent can still read and stage story files through the shell
  Given story SF-0001 has uncommitted changes in its Story section
  When an agent runs "cat backlog/stories/SF-0001-greet-the-user.md && git diff && git add backlog/stories/SF-0001-greet-the-user.md"
  Then the command is executed
  And the story file is staged

Scenario: An agent can still write other files through the shell
  When an agent runs "echo hello > notes.txt"
  Then the command is executed
  And "notes.txt" contains "hello"

Scenario: An agent can still switch branches that contain story files
  Given the branch "story/SF-0001-greet-the-user" has a different version of the story file than "main"
  And the current branch is "main"
  When an agent runs "git checkout story/SF-0001-greet-the-user"
  Then the current branch is "story/SF-0001-greet-the-user"

Scenario: An agent cannot edit factory.config.json
  When an agent edits factory.config.json to change "baseBranch" to "release"
  Then the edit is not applied
  And factory.config.json is unchanged
  And the agent is told that only the human changes the factory configuration

Scenario: An agent cannot overwrite factory.config.json
  When an agent writes factory.config.json anew with a "definitionOfReady" without entries
  Then the write is not applied
  And factory.config.json is unchanged

Scenario Outline: An agent cannot change or remove factory.config.json through the shell
  When an agent runs <command> in the <shell> tool
  Then the command is not executed
  And factory.config.json is unchanged
  And the hook still guards the project

  Examples:
    | shell      | command                                                    |
    | Bash       | "rm factory.config.json"                                   |
    | Bash       | "mv factory.config.json factory.config.json.off"           |
    | Bash       | "echo '{}' > factory.config.json"                          |
    | Bash       | "sed -i 's/main/release/' factory.config.json"             |
    | Bash       | "git checkout -- factory.config.json"                      |
    | PowerShell | "Remove-Item factory.config.json"                          |
    | PowerShell | "Set-Content factory.config.json '{}'"                     |

Scenario: An agent can still read factory.config.json
  When an agent reads factory.config.json, with the file read tool or with "cat factory.config.json"
  Then the content is shown

Scenario: A file of the same name that is not the project's configuration is not protected
  Given the project contains a template "templates/factory.config.json" next to its own factory.config.json
  When an agent edits "templates/factory.config.json"
  Then the edit is applied

Scenario: An agent can still set up the factory in a new project
  Given a project without a factory.config.json
  When an agent runs the factory command "init"
  Then the project has a factory.config.json

Scenario: An agent cannot merge a pull request
  Given story SF-0001 has an open pull request
  When an agent runs "gh pr merge" for that pull request
  Then the command is not executed
  And the pull request is still open
  And the agent is told that merging is the human's decision

Scenario: An agent cannot push the base branch by name
  When an agent runs "git push origin main"
  Then the command is not executed
  And the agent is told that only the human pushes the base branch

Scenario: A request in chat does not unlock the base branch
  Given the human wrote in chat "please push main"
  When an agent runs "git push origin main"
  Then the command is not executed
  And the human is not asked to confirm the push
  And the agent is told that the human pushes the base branch in their own terminal

Scenario: An agent cannot push the base branch implicitly
  Given the current branch is "main"
  When an agent runs "git push" without naming a branch
  Then the command is not executed

Scenario: An agent cannot merge into the base branch
  Given the current branch is "main"
  When an agent runs "git merge story/SF-0001-greet-the-user"
  Then the command is not executed
  And "main" is unchanged

Scenario: An agent can still push a story branch
  Given the current branch is "story/SF-0001-greet-the-user"
  When an agent runs "git push --set-upstream origin story/SF-0001-greet-the-user"
  Then the branch is pushed

Scenario: The configured base branch is guarded
  Given a project whose factory.config.json names "develop" as the base branch
  When an agent runs "git push origin develop"
  Then the command is not executed

Scenario: Projects without the factory are not affected
  Given a project without a factory.config.json
  When an agent runs "git push origin main"
  Then the hook does not reject the command
```

## Open Questions

<!-- "- [ ] Q1: ..." while open, "- [x] Q1: ... → Answer: ..." once answered. -->

- [x] Q1: How far must frontmatter edits through shell commands be stopped (for example `sed -i`, `>` redirection, `Set-Content`, `git checkout -- <story file>`)? Options: (a) only the file edit tools are guarded and shell edits stay a documented gap; (b) additionally reject shell commands that visibly write to a story file, best effort; (c) additionally make the factory detect any frontmatter change it did not make itself and refuse to move such a story, which is reliable but bigger and better a story of its own. Recommended: (b) here, (c) as a follow-up story if wanted. → Answer: (b) reject shell commands that visibly write to a story file, best effort; reliable detection (c) can be a follow-up story.
- [x] Q2: Is the Log section protected like the frontmatter? The project rules say only the CLI writes it, but no gate reads it, and the request names only the frontmatter. Options: (a) protect it too, so escalation notes and the history cannot be rewritten; (b) leave it to the prompts. Recommended: (a). → Answer: (a) protect the Log like the frontmatter.
- [x] Q3: Should a rejected merge or push of the base branch be refused outright, or turned into a confirmation prompt for the human? Options: (a) always refuse, the human pushes and merges themselves; (b) ask the human, which keeps "push main" in chat possible but halts an unattended run and invites reflexive clicks. Recommended: (a), matching concept section 10. → Answer: (a) always refuse; the human pushes and merges themselves.
- [x] Q4: Is `factory.config.json` protected from agent edits as well? Today an agent can switch the whole guard off by deleting or renaming the file (the hook only acts where it exists), unguard the real base branch by changing `git.baseBranch`, or loosen `limits` and `definitionOfReady`/`definitionOfDone`. Options: (a) reject Edit/Write on `factory.config.json` and treat it like a story file under Q1; the human changes the configuration themselves, `factory init` keeps creating it; (b) leave it to the prompts and document it as a gap. Recommended: (a). Consequence: a story of this repository that needs a new entry in the root `factory.config.json` asks the human to make that change (`plugin/templates/factory.config.json` is not affected). → Answer: (a) reject agent edits to factory.config.json; shell edits to it are handled as under Q1.

## Technical Notes

<!-- Architect, during refinement -->

**Where the code goes**

- No hook exists yet: `plugin/hooks/` is only announced in `docs/concept.md` section 15, and `plugin/.claude-plugin/plugin.json` declares no hooks. Claude Code loads `plugin/hooks/hooks.json` from a plugin by default; the command can use `${CLAUDE_PLUGIN_ROOT}`. One `PreToolUse` entry with the matcher `Bash|PowerShell|Edit|MultiEdit|Write` is enough. The skills list `PowerShell(...)` next to `Bash(...)` in `allowed-tools`, so the PowerShell tool must be guarded too (its `tool_input.command` looks the same). Read, Grep and Glob are not matched, so reading `factory.config.json` and story files with the file tools is never touched.
- Entry point: a plain JavaScript `plugin/hooks/guard.js` that does the same as `plugin/cli/factory.js` (Node version check from `plugin/cli/node-version.js`, then `await import` of TypeScript), reads the hook input from stdin (`readFileSync(0)`), and prints a `PreToolUse` decision as JSON: `hookSpecificOutput.permissionDecision: "deny"` with a `permissionDecisionReason` that names the allowed way. Exit 0 with no output allows the call. "Rules belong in the CLI" (CLAUDE.md): the decision logic belongs in a new `plugin/cli/guard.ts` with a pure function `guard(input, root) -> reason | null` (`root` is the project root or `null`), so it is testable like the other CLI modules without environment variables.
- The hook input carries `tool_name`, `tool_input` and `cwd` for the main conversation and for subagents alike, so one hook covers every agent. Commands the human runs in their own terminal or editor never reach it.

**Which project the guard protects**

- The project root is found once per call from the project the session works in: `CLAUDE_PROJECT_DIR` (set by Claude Code for hook commands), falling back to the hook input's `cwd` if it is missing, then the usual upward search for `factory.config.json`. No root means allow everything (scenario "Projects without the factory are not affected").
- Protected are exactly `<root>/factory.config.json` and every file in `<root>/backlog/stories/`. The search never starts at the edited file: otherwise `templates/factory.config.json` would count as a project root and be protected (scenario "A file of the same name that is not the project's configuration is not protected"; in this repository `plugin/templates/factory.config.json`). For the same reason the root is not taken from the shell's `cwd` first: the main session's `cd` persists, and a `cd plugin/templates` would make the template the configuration.
- Relative paths in shell commands are resolved against the hook input's `cwd` (where the shell runs); `git` queries for the push target and the current branch run there too. The base branch always comes from the root's configuration.
- Consequence: story files and configurations of other factory projects on the same machine are guarded only in sessions of those projects. That is accepted as a gap.

**What can be reused**

- `plugin/cli/config.ts`: `CONFIG_FILE`, `loadConfig` for `git.baseBranch`. `findRoot` throws a `Refusal` when no config exists; the guard needs a non-throwing variant (for example `findRootOrNull`, with `findRoot` built on it).
- `plugin/cli/story.ts`: `STORIES_DIR`, and the frontmatter regex in `parseStory` (`/^---\n([\s\S]*?)\n---\n/` after CRLF normalisation). The guard compares the raw frontmatter block and the raw Log section before and after, it does not parse them: then even a story with broken frontmatter is protected, and the CLI's own validation is not duplicated. `sectionRange` (not exported yet) finds the Log while ignoring headings in code fences; export it or a small `rawSection(text, name)` helper.
- `plugin/cli/git.ts`: `currentBranch`. For an implicit `git push` the target is more reliably `git rev-parse --abbrev-ref --symbolic-full-name @{push}` than the current branch, because `push.default=upstream` can push a story branch into `main`.
- `plugin/cli/commands.ts`, `init`: writes `factory.config.json` from Node, which no hook sees, so `factory init` keeps working (and runs before a config exists anyway).
- `test/helpers.ts`: `project(t, config)` gives a temporary git project with a story file, `force`, `startStory` and so on. The guard tests can build hook inputs against it and pass `root` directly. `test/plugin.test.ts` already spawns `factory.js` from a copied `plugin/` folder; an end-to-end test of `guard.js` with JSON on stdin and `CLAUDE_PROJECT_DIR` in the environment fits there.

**How the checks work**

- Edit/MultiEdit on a story file: read it, apply `old_string` → `new_string` (or `replace_all`, MultiEdit in order) in memory, then compare the frontmatter block and the Log section. A changed frontmatter is denied with the message that it belongs to the factory CLI and which command to use (`transition`, `set`, `start` …); a changed Log with the message that the Log belongs to the factory CLI. If `old_string` is not found literally, deny ("could not be checked") rather than allow: Claude Code's Edit tool normalises quotes and line endings, so a match the guard misses could still change the protected parts. The tool would fail in most of these cases anyway.
- Write on a story file: a path that does not exist yet is denied (`factory new`); an existing story file is allowed only if the frontmatter and the Log are identical after CRLF normalisation and trimming trailing whitespace.
- Edit/MultiEdit/Write on `<root>/factory.config.json`: always denied, with the message that only the human changes the factory configuration. Any other file called `factory.config.json` is not special.
- Paths: `tool_input.file_path` may use backslashes and a different drive-letter case on Windows; resolve and compare case-insensitively on `win32`.
- Shell commands are split at `&&`, `||`, `;`, `|` and line breaks; leading `VAR=value`, `git -C <dir>` and `git -c k=v` are skipped, a `cd <dir>` within the line moves the working directory for the following parts. The gate checks: the factory CLI (`factory.js` followed by a first positional `approve`; `transition ... --note "approve"` must still pass), `gh pr merge` with any arguments, `git push` whose refspec targets the base branch (`main`, `HEAD:main`, `x:main`, `+main`, `refs/heads/main`, `:main`), `git push --all`/`--mirror`, an implicit `git push`/`git push origin` whose push target is the base branch, and `git merge` (and `git pull <remote> <other branch>`) while the base branch is checked out. A `git checkout main && git merge ...` in one line is caught by following `checkout`/`switch` within the line.
- Shell writes, best effort (Q1 b, Q4 a), against the protected paths: redirection (`>`, `>>`, `>|`, also with a heredoc, but not `2>&1` or `> /dev/null`) onto one; `sed -i`/`perl -i`/`tee`; `cp`/`install` with it as the target; `mv` with it as source or target (renaming the config away switches the guard off); `rm`, `truncate`, `git rm`, `git mv`; `git checkout [<rev>] -- <path>` and `git checkout <path>` where the argument resolves to a protected path; `git restore` unless it is `--staged` only (unstaging does not touch the working tree); PowerShell `Set-Content`, `Add-Content`, `Clear-Content`, `Out-File`, `Tee-Object`, `New-Item -Force`, `Remove-Item`, `Move-Item`, `Rename-Item`, `Copy-Item` (destination) and their usual aliases (`sc`, `ac`, `ni`, `rm`, `del`, `ri`, `mv`, `move`, `mi`, `rni`, `cp`, `copy`, `cpi`) with positional, `-Path`, `-LiteralPath` and `-Destination` arguments. For deleting, moving and restoring commands a directory that contains a protected path counts as well (`rm -rf backlog`, `git checkout -- .`, `git restore .`), and a wildcard argument counts if it could match a protected file (`rm backlog/stories/*`). New files in `backlog/stories/` are caught by the same rules (scenario "An agent cannot create a story file through the shell").
- Allowed on purpose: `cat`, `Get-Content`, `git add`, `git diff`, `git commit`, `git stash list`, any write to other paths, and `git checkout <branch>`/`git switch <branch>` (an argument before `--` is a path only if it resolves to a protected path, which a branch name such as `story/SF-0001-greet-the-user` does not). The shell messages say that agents change their own sections with the file edit tools, the frontmatter and the Log with the factory CLI, and that the human changes `factory.config.json`.

**Decided here (no human decision needed)**

- Fail closed: in a factory project, an unexpected error in the guard denies the call with the error text instead of letting it through. A broken guard would otherwise silently open the gates, and an unattended run is exactly when nobody notices. On a Node version that `node-version.js` refuses, `guard.js` denies every guarded call with the same upgrade message as the CLI (the factory does not work on it anyway); the human upgrades Node in their own terminal. An unreadable `factory.config.json` falls back to the default base branch `main` and keeps guarding.
- `factory start` and `factory sync` are not gates and stay allowed; `transition` already refuses `ready` and `done` (`plugin/cli/model.ts`, `TRANSITIONS`).
- One message per kind of rejection, each naming the allowed way: `/factory:approve` for approving, the factory CLI for frontmatter and Log, `factory new` for new stories, the file edit tools for the agent's own sections, the human's own terminal or the hosting service for merging and pushing the base branch, the human for `factory.config.json`.

**Risks**

- The biggest one: `/factory:approve` runs `factory approve` through the skill's `!` pre-execution (`plugin/skills/approve/SKILL.md`), not as a tool call by Claude. As far as known, `PreToolUse` does not fire for it, so the human's approval passes. This must be verified first with `claude --plugin-dir` in a temporary project, together with `CLAUDE_PROJECT_DIR` being set for plugin hooks. If the hook does fire there, the fallback is a `UserPromptSubmit` hook that records a one-time permit for exactly the typed `/factory:approve <id>`, which the guard then consumes; that would make the story noticeably bigger. The same question applies to the human's own `!` bash mode in the prompt.
- Shell parsing is best effort by design (story defaults): `node -e`, `bash -c "..."`, `eval`, `xargs`, `find -delete`/`-exec`, variables and command substitution in paths, scripts written to disk and run, `git stash`/`git reset --hard`/`git clean` that restore or remove story files and the configuration together with everything else, `gh api` calls to the merge endpoint, `git update-ref`, `git reset --hard <story branch>` on `main` and similar remain gaps, to be listed in concept section 11. The broad git commands are left out on purpose: denying `git stash` or `git reset --hard` in every factory project would block ordinary development work.
- False positives are the other side: the parser must not deny `2>&1`, `> /dev/null`, quoted text that only mentions a story path (`echo "see backlog/stories/x.md"`), or `git checkout <branch>`. Each of these needs a test.
- Further gaps outside this story: an agent can disable hooks through `.claude/settings*.json` (`disableAllHooks`) or by uninstalling the plugin.
- Every Bash/PowerShell/Edit/Write call in a factory project now starts a Node process (roughly 100 ms). Outside factory projects the hook exits right after the config lookup.
- This repository dogfoods the plugin: once merged and updated, the hook also guards `F:/repos/software-factory`. Developers here still edit `plugin/templates/*` freely, including `plugin/templates/factory.config.json`; tests write story files and configurations from Node in temporary directories, which no hook sees. A story here that needs a change to the root `factory.config.json` (for example a new Definition of Done entry) asks the human to make it.
- Overlap with SF-0006 (event log through hooks): this story creates `plugin/hooks/hooks.json`; SF-0006 adds its entries to the same file.

**Size**

31 scenarios, but one module (`plugin/cli/guard.ts`), one hook and one test file carry them all. The shell write detection (scenarios on story files and `factory.config.json` through the shell) is the largest and most heuristic part. A split along that line is possible (first the hook with the gates and the Edit/Write checks, then the shell writes), but not needed: the forecast stays below `limits.splitThresholdTokens` (1,500,000), and the first half alone would leave the configuration open through `rm factory.config.json`, which switches the whole guard off.

**Documentation to update (Definition of Done)**

`docs/concept.md` section 11 (replace "Known gap until Phase 2" with what the guard covers and the remaining gaps), section 6 (the write-access limit, including `factory.config.json`), section 10 (agents never merge or push the base branch, now enforced), section 15 (`plugin/hooks/`, `plugin/cli/guard.ts`); `docs/roadmap.md` Phase 2 deliverable; `README.md` ("Key ideas" or Usage: what the guard rejects, that the human approves and merges, and that the human edits `factory.config.json`); `plugin/skills/story/SKILL.md` step 1 (after `factory init` the user, not Claude, adjusts the commands in `factory.config.json`); the "never edit the status, the Log or other frontmatter by hand" and "never push the base branch" lines in `plugin/skills/*/SKILL.md` and `plugin/agents/*.md` can stay, but should mention that the factory now rejects it.

## Readiness

<!-- Ticked copy of each "definitionOfReady" entry from factory.config.json -->

## Plan

<!-- Architect, during planning: approach, then tasks as "- [ ] T1: ..." -->

## Review

## QA Report

## Log

- 2026-12-10T21:03Z created (Product Owner)
- 2026-12-13T21:08Z draft → refinement (Product Owner)
- 2026-12-13T21:19Z refinement → awaiting-approval (Architect)
- 2026-12-13T21:21Z awaiting-approval → ready (Human)
