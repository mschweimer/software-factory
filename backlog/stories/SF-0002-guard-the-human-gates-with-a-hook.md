---
id: SF-0002
title: "Guard the human gates with a hook"
type: tech-story
status: done
priority: 2
forecast_tokens: 1100000
actual_tokens: 0
branch: story/SF-0002-guard-the-human-gates-with-a-hook
pr: https://github.com/mschweimer/software-factory/pull/6
review_retries: 1
qa_retries: 0
created: 2026-12-10
updated: 2026-12-16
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

**Approach.** One `PreToolUse` hook in `plugin/hooks/hooks.json` (matcher
`Bash|PowerShell|Edit|MultiEdit|Write`, command `node "${CLAUDE_PLUGIN_ROOT}/hooks/guard.js"`)
runs a thin plain-JavaScript entry point. All decisions live in a new `plugin/cli/guard.ts`, so
they are tested like the other CLI modules: `guard(input, root): string | null` returns the reason
for a denial or `null`, and `projectRoot(input, env)` finds the root from `CLAUDE_PROJECT_DIR`,
falling back to `input.cwd`, with a non-throwing `findRootOrNull` (never from the edited file or
the shell's `cwd`, see Technical Notes). The file edit tools are checked by applying the edit in
memory and comparing the raw frontmatter block and the raw Log section; shell commands go through
one small tokenizer (quotes, heredocs, `$(...)` as data; separators `&&`, `||`, `;`, `|`, line
breaks; `cd` followed within the line) that both the gate checks and the write checks use. Denials
are `permissionDecision: "deny"`, never `"ask"`, and fail closed inside a factory project. This
follows the CLI's existing split between a plain-JS entry (`factory.js`) and TypeScript modules,
and reuses `config.ts`, `story.ts` and `git.ts` instead of duplicating them.

Shared conventions for all tasks:

- Hook input: `{ tool_name, tool_input, cwd }`. Edit: `file_path`, `old_string`, `new_string`,
  `replace_all`; MultiEdit: `file_path`, `edits[]` of the same, applied in order; Write:
  `file_path`, `content`; Bash/PowerShell: `command`.
- Protected paths: exactly `<root>/factory.config.json` and every path inside
  `<root>/backlog/stories/`. Resolve paths against the (per-segment) working directory, accept
  backslashes, map Git Bash drive paths (`/f/repos/...`) to `F:/repos/...` on `win32`, and compare
  case-insensitively on `win32`.
- One exported message constant per kind of denial, each naming the allowed way (Technical Notes,
  "Decided here"). Tests match on these constants, not on literal text.
- Tests in a new `test/guard.test.ts` build hook inputs against `project(t)` from
  `test/helpers.ts` and call `guard(input, p.dir)` directly. A denied call is asserted as a
  non-null reason (the hook stops it before it runs, so the file stays unchanged); allowed shell
  commands that write are additionally run for real where that is cheap (`echo hello > notes.txt`,
  `git add`, `git checkout <branch>`), to prove the guard did not need to stop them.

- [x] T1: Hook, root detection and the file edit tools.
  First verify the biggest risk with a temporary copy of `plugin/` and `claude --plugin-dir` in a
  temporary project (not this repository): a throwaway skill containing a `!` pre-execution line
  such as ``!`echo probe` `` and a throwaway hook that appends its stdin and
  `CLAUDE_PROJECT_DIR` to a file. If `PreToolUse` fires for the `!` line, or
  `CLAUDE_PROJECT_DIR` is not set for plugin hooks, stop and report: the plan then needs the
  `UserPromptSubmit` permit from the Risks, which is a re-plan. Record the result in the commit
  message. Then build:
  `plugin/hooks/hooks.json`; `plugin/hooks/guard.js` (plain JS like `factory.js`: Node check via
  `../cli/node-version.js`; on a refused Node, a few lines of plain-JS upward search for
  `factory.config.json` from `CLAUDE_PROJECT_DIR ?? input.cwd` and deny with the upgrade message
  only if one exists; otherwise `await import("../cli/guard.ts")`, read stdin with
  `readFileSync(0)`, print the deny JSON `{ hookSpecificOutput: { hookEventName: "PreToolUse",
  permissionDecision: "deny", permissionDecisionReason } }` or nothing; any error after a root was
  found denies with the error text); `plugin/cli/config.ts` (`findRootOrNull`, `findRoot` built on
  it; the guard falls back to base branch `main` when `loadConfig` throws);
  `plugin/cli/story.ts` (export `frontmatterBlock(text)` and `rawSection(text, name)` built on the
  existing regex and `sectionRange`, CRLF normalised, trailing whitespace trimmed);
  `plugin/cli/guard.ts` with `projectRoot`, `guard` and the Edit/MultiEdit/Write rules: config
  path always denied; story path that does not exist denied (`factory new`), also for Edit; an
  `old_string` not found literally denied as "could not be checked"; otherwise deny when the
  frontmatter block or the Log differs, with the matching message. Bash/PowerShell return `null`
  for now. Add `plugin/hooks` to `include` in `tsconfig.json` and `plugin/hooks/**` to
  `files.includes` in `biome.json`.
  Tests in `test/guard.test.ts`: change status, change `review_retries`, Write with other status,
  Write of a new story file, change a Log line, append a Log line (Edit and MultiEdit), Write with
  a Log line removed, add a scenario to Acceptance Criteria (allowed), Write with the same
  frontmatter and Log and a changed Story with CRLF line endings (allowed), Edit and Write of
  `factory.config.json`, Edit of `templates/factory.config.json` (allowed, also when
  `CLAUDE_PROJECT_DIR` is missing and `cwd` is `templates/`), Read-like tools not matched,
  `projectRoot` returns `null` without a config, `transition SF-0001 awaiting-approval --by PO`
  through `p.factory` still moves the story and appends the Log line, `factory init` in a project
  without config still creates it. In `test/plugin.test.ts`: from the copied `plugin/`, spawn
  `hooks/guard.js` with JSON on stdin and `CLAUDE_PROJECT_DIR` set: a protected Edit prints a
  `"deny"` decision (not `"ask"`), a call in a folder without config prints nothing and exits 0,
  malformed stdin in a factory project denies; `hooks.json` names an existing script and all five
  tools.
  Scenarios: cannot change the status / other frontmatter fields / overwrite with different
  frontmatter / create a story file directly / change a Log line / add a Log line / overwrite
  with a different Log; can still edit own sections / rewrite with the same frontmatter and Log;
  the factory CLI still moves stories; cannot edit / overwrite `factory.config.json`; can still
  read `factory.config.json` (file read tool); same-name file not protected; can still set up a
  new project; projects without the factory are not affected.

- [x] T2: Shell tokenizer and the gates.
  In `plugin/cli/guard.ts`: a tokenizer for Bash and PowerShell commands that yields segments of
  plain words with their resolved working directory and the redirection targets outside quotes
  (`>`, `>>`, `>|`, `N>`, but not `2>&1`, `>&2`, `> /dev/null`, `> $null`, `Out-Null`); heredoc
  bodies, quoted text and `$(...)` inside quotes are data and never parsed as commands. Leading
  `VAR=value`, `git -C <dir>` and `git -c k=v` are skipped; `git checkout`/`git switch <branch>`
  updates the assumed current branch for later segments. Gate rules (base branch from
  `loadConfig(root).git.baseBranch`, git queries run in the segment's directory with `git` from
  `plugin/cli/git.ts`): a word whose basename is `factory.js` followed by the first positional
  `approve`; `gh pr merge` with any arguments; `git push` with `--all`/`--mirror`, or a refspec
  whose destination is the base branch (`main`, `+main`, `HEAD:main`, `x:main`, `:main`,
  `refs/heads/main`, `HEAD` while on the base branch, `--delete main`), skipping option values of
  `-o`/`--push-option`/`--repo`/`--receive-pack`; an implicit `git push` / `git push <remote>`
  whose `@{push}` (fallback: current branch) is the base branch; `git merge` (not `--abort`,
  `--continue`, `--quit`) and `git pull <remote> <other branch>` while the base branch is checked
  out.
  Tests: `node "<plugin>/cli/factory.js" approve SF-0001` in Bash and PowerShell form denied and
  SF-0001 still in `awaiting-approval`; `factory.js transition 1 refinement --note "approve"` and
  `factory.js start 1` allowed; `gh pr merge 12 --squash` denied; `git push origin main`,
  `HEAD:main`, `+main`, `refs/heads/main`, `--all` denied; `git push` on `main` (with and without
  an upstream to a bare temporary remote) denied; `git checkout main && git merge story/x` denied;
  `git merge story/...` on `main` denied; `git push --set-upstream origin story/SF-0001-...` on the
  story branch allowed; a project whose config names `develop`: `git push origin develop` denied,
  `git push origin main` allowed; without a config nothing is denied; a commit message heredoc
  (`git commit -m "$(cat <<'EOF' ... git push origin main ... EOF)"`) and
  `echo "factory.js approve"` allowed; the denial for `git push origin main` is the base-branch
  message naming the human's own terminal.
  Scenarios: cannot approve through the shell; the human still approves with `/factory:approve`
  (by T1's verification, plus a test that the CLI's own `approve` still works when called without
  the hook); cannot merge a pull request; cannot push the base branch by name; a request in chat
  does not unlock the base branch (deny, never ask); cannot push the base branch implicitly;
  cannot merge into the base branch; can still push a story branch; the configured base branch is
  guarded; projects without the factory are not affected.

- [x] T3: Shell writes on protected paths.
  In `plugin/cli/guard.ts`, using T2's tokenizer, deny a segment that writes to a protected path:
  a redirection target; `sed -i`/`--in-place`, `perl -i`, `tee` (any file argument), `truncate`;
  `cp`/`install` with it as the last argument (or `-t <dir>`); `mv` with it as a source or the
  target; `rm`, `git rm`, `git mv`; `git checkout [<rev>] -- <path>` and `git checkout <arg>` where
  the argument resolves to a protected path; `git restore` unless only `--staged`/`-S`; PowerShell
  `Set-Content`, `Add-Content`, `Clear-Content`, `Out-File`, `Tee-Object`, `New-Item` (in
  `backlog/stories/` or on the config), `Remove-Item`, `Move-Item`, `Rename-Item`, `Copy-Item`
  (destination) and the aliases `sc`, `ac`, `ni`, `rm`, `del`, `ri`, `mv`, `move`, `mi`, `rni`,
  `cp`, `copy`, `cpi`, case-insensitive, with positional, `-Path`, `-LiteralPath`, `-FilePath`,
  `-Destination` arguments. For deleting, moving and restoring commands an argument also counts
  if it is a directory containing a protected path (`rm -rf backlog`, `git checkout -- .`,
  `git restore .`) or a wildcard that could match one (`rm backlog/stories/*`). Story-file denials
  say to change own sections with the file edit tools and frontmatter and Log with the factory
  CLI; config denials say that only the human changes the configuration.
  Tests: every row of both Scenario Outlines (Bash and PowerShell); `echo '# new' >
  backlog/stories/SF-0099-sneak-in.md` denied; `rm -rf backlog`, `git checkout -- .`,
  `rm backlog/stories/*`, `cd backlog/stories && rm SF-0001-greet-the-user.md`, and a Windows
  path with backslashes denied; allowed and executed: `cat <story> && git diff && git add <story>`
  (file staged), `echo hello > notes.txt` (contains "hello"), `git checkout
  story/SF-0001-greet-the-user` with a differing story file (branch switched),
  `git restore --staged <story>`, `cat factory.config.json`, `ls 2>&1`, `cmd > /dev/null`,
  `echo "see backlog/stories/x.md"`, `cp plugin/templates/factory.config.json /tmp/x`.
  Scenarios: cannot write to a story file through the shell (all rows); cannot create a story file
  through the shell; can still read and stage story files; can still write other files; can still
  switch branches that contain story files; cannot change or remove `factory.config.json` through
  the shell (all rows); can still read `factory.config.json` (`cat`).

- [x] T4: Documentation, skills and agents (Definition of Done).
  `docs/concept.md`: section 6 (write access: the hook protects frontmatter, Log, new story files
  and `factory.config.json`), section 10 (merging and pushing the base branch now enforced),
  section 11 (replace "Known gap until Phase 2" with what the guard covers, fail closed, and the
  remaining gaps from the Risks: disguised commands, broad git commands, `gh api`, other factory
  projects on the same machine, `disableAllHooks`), section 15 (`plugin/hooks/` with `hooks.json`
  and `guard.js`, `plugin/cli/guard.ts`); `docs/roadmap.md` (Phase 2 deliverable "Hook that guards
  the human gates" marked as delivered by SF-0002); `README.md` (Key ideas: what the guard
  rejects; Configuration: the human edits `factory.config.json`); `plugin/skills/story/SKILL.md`
  step 1 (after `factory init` the user adjusts the commands in `factory.config.json`, Claude
  cannot); the "never edit the status, the Log or other frontmatter by hand" line in every
  `plugin/skills/*/SKILL.md`, `plugin/skills/qa/SKILL.md` step 5, `plugin/skills/implement/SKILL.md`
  step 1 and `plugin/agents/developer.md` (mention that the factory rejects it);
  `plugin/skills/approve/SKILL.md` stays as it is. Check: `npm test`, `npm run typecheck`,
  `npm run lint`, `claude plugin validate ./plugin`.

## Review

### Round 1

- **Blocking** `plugin/cli/guard/human-gates.ts:85`: a plain `git push` is judged only by `%(push)` of the current branch, so `push.default=matching` slips through. Checked in a temporary repository: on `story/x` with `push.default matching`, `for-each-ref` reports `refs/remotes/origin/story/x`, so the guard allows the call, but `git push` sent `main -> main` along with the story branch. That is the same plain `git push` that `/factory:qa` step 7 runs ("push again"). In an unattended run, `main` can carry local backlog commits, and the agent then pushes the base branch. Either treat an implicit push or `git push <remote>` as pushing the base branch whenever `push.default` is `matching` (or a `remote.<name>.push` refspec covers it), or list this as a known gap in concept section 11.
- **Blocking** `test/guard-gates.test.ts:14`, `test/guard-shell-writes.test.ts:16`: the helper `shell(p, command, tool)` exists twice with the same body. The Git Bash spelling of the project folder (`/${p.dir[0]?.toLowerCase()}${p.dir.slice(2).replaceAll("\\", "/")}`) is also written out twice, at `test/guard.test.ts:162` and `test/guard-shell-writes.test.ts:105`. Move both into `test/helpers.ts` (see "No duplication").
- **Note** `plugin/cli/guard/command-line.ts:136`: Bash ANSI-C quoting `$'…\'…'` throws off the lexer. It ends the quote at `\'` and takes the rest of the line as data, so `echo $'it\'s' && git push origin main` is allowed. The syntax is rare, but the concept could mention it with the other parser gaps.
- **Note** `plugin/cli/guard/shell-writes.ts:44`: any argument of `git checkout` is checked as a path against the shell's directory. So after `cd backlog/stories`, even `git checkout main` is denied with the story-file message (verified). This is harmless from the project root.
- **Note** `plugin/cli/guard/shell-commands.ts:39`: only `cd` moves the directory. PowerShell `Set-Location`/`sl` and Bash `pushd` do not, so `Set-Location backlog/stories; Remove-Item SF-0001-greet-the-user.md` is allowed. Also allowed: `Set-Content -Path:<story>` (colon syntax), and `git --git-dir .git push origin main` / `git --work-tree . push …`, because `withoutGitOptions` (line 61) only knows that `-C` and `-c` take a separate value. All of this is best effort per the story, but cheap to close.
- **Note** `plugin/hooks/guard.js:7`: the planned `projectRoot(input, env)` lives in `guard.js` rather than `guard.ts`, which is reasonable because the old-Node path needs it. The planned test "templates/ allowed also when `CLAUDE_PROJECT_DIR` is missing and `cwd` is `templates/`" is missing, and the code would deny that case. T1 verified that Claude Code sets `CLAUDE_PROJECT_DIR`, so this has no practical effect.
- [x] Single responsibility: every module, class and function has one reason to change. The guard is split by concern: lexing (`command-line.ts`), commands (`shell-commands.ts`), gates (`human-gates.ts`), shell writes (`shell-writes.ts`), paths (`paths.ts`), file edits (`file-changes.ts`), messages and input.
- [x] Open/closed: new behaviour is added next to existing code, without rewriting unrelated parts of it. New tools, git gates and writers are entries in `CHECKS`, `GIT_GATES` and `WRITERS`. The existing modules only gained small shared helpers (`findRootOrNull`, `splitFrontmatter`, `rawSection`, `pushTarget`).
- [x] Liskov substitution: every implementation can replace what it implements without surprising the caller. The only interface, `Repository`, is implemented by `currentBranch`/`pushTarget` from `git.ts` with the documented contract (null when git knows no push target).
- [x] Interface segregation: no caller depends on functions, methods or fields it does not use. `HookInput` carries only the three fields the checks read, `Repository` only the two git queries the gates need.
- [x] Dependency inversion: domain logic does not depend on details such as I/O, frameworks or the command line. The gate rules get git through the `Repository` interface, and `shell.ts` wires in `git.ts`. The file reads in `file-changes.ts` and `paths.ts` are the subject of the guard itself (what is on disk now), not a hidden detail.
- [x] Meaningful names: names say what things are and do, without abbreviations or a comment to explain them. Examples: `protectionTouched`, `pushesBaseBranch`, `branchSwitchedTo`, `UNCHECKED_EDIT_DENIED`.
- [x] Small functions: every function does one thing on one level of abstraction. `Lexer.step` only dispatches, and each check is a few lines.
- [ ] No duplication: every piece of logic and knowledge exists once. The test helper `shell()` exists in both `test/guard-gates.test.ts:14` and `test/guard-shell-writes.test.ts:16`, and the Git Bash path conversion in both `test/guard.test.ts:162` and `test/guard-shell-writes.test.ts:105`.
- [x] No dead code: no unused code, commented-out code or leftover debug output. Every new export is used: `DEFAULTS` for the base-branch fallback, `readHookInput` by `guard.js`, `programName` by `human-gates.ts`.
- [x] Comments explain why, not what. Inline comments give reasons, such as line endings in the Edit tool, fail closed, and a broken config still guarding `main`. The doc comments follow the existing style of the CLI.
- [x] Explicit errors: nothing fails silently, and errors say what went wrong. Malformed input throws with the missing field, and `guard.js` turns every error into a denial with its text. The fallback to `main` for a broken config is deliberate and commented.
- [x] Keep it simple: no abstraction, option or generality without a current use. Each table entry and lexer case serves a scenario or a planned false-positive test, and there are no options or configuration.

**Verdict:** changes-requested

### Round 2

Round 1 findings: both blocking findings are fixed. A plain `git push` or `git push <remote>` now takes its refspecs from `remote.<name>.push` or `push.default=matching` (`human-gates.ts:89`, `git.ts:43`), and tests cover matching, configured refspecs with wildcards and a second remote. `guardShell` and `gitBashPath` now live once in `test/helpers.ts`. The notes on ANSI-C quotes, `pushd`/`Set-Location`/`sl`, `-Path:` and git's valued global options are closed, each with a test. `npm test` (94 pass), `npm run typecheck` and `npm run lint` are green.

- **Note** `plugin/cli/guard/shell-commands.ts:94`: `withoutGitOptions` drops `-c key=value` without reading it, so `git -c push.default=matching push` and `git -c remote.origin.push=refs/heads/*:refs/heads/* push` on a story branch are allowed. Verified in a temporary repository: git then sent `main -> main`. Concept line 295 says every push "implied ... by `push.default=matching` or a configured push refspec" is rejected. Since this needs a deliberate override, it counts as a disguised command under the story's defaults. Either read `-c push.default`/`-c remote.*.push` from the line or add the case to the gap list in concept section 11.
- **Note** `plugin/cli/guard/shell-commands.ts:35`: `DIRECTORY_CHANGES` has the alias `pushd` but not its PowerShell cmdlet `Push-Location`, so `Push-Location backlog/stories; Remove-Item SF-0001-greet-the-user.md` is allowed (verified). This is a one-word fix.
- **Note** `test/guard.test.ts:22`: `call()` and `guardShell()` in `test/helpers.ts:83` both build the hook input `{ tool_name, tool_input, cwd }` for `guard`. `guardShell` could be built on a shared generic `call` in `helpers.ts`. The bodies serve different tools, so this is a matter of taste.
- **Note** (still open from round 1) `plugin/cli/guard/shell-writes.ts:44`: after `cd backlog/stories`, `git checkout main` is still denied with the story-file message (verified). The planned test for the `templates/` cwd without `CLAUDE_PROJECT_DIR` is still missing. Neither has a practical effect.
- [x] Single responsibility: every module, class and function has one reason to change — the new push logic is split into `implicitPushRefspecs`/`pushRemote` (git queries), `updatesBaseBranch` and `matchesBranch` (rules), and the lexer gained one `ansiCQuoted` reader
- [x] Open/closed: new behaviour is added next to existing code, without rewriting unrelated parts of it — the fixes extend `Repository`, `GIT_OPTIONS_WITH_VALUE` and `DIRECTORY_CHANGES` and add one lexer case, and the older rules stay as they were
- [x] Liskov substitution: every implementation can replace what it implements without surprising the caller — `Repository` is still implemented only by the `git.ts` functions, and `implicitPushRefspecs` keeps its documented contract (empty when only the branch is pushed)
- [x] Interface segregation: no caller depends on functions, methods or fields it does not use — `Repository` holds exactly the three queries the gates call, and `HookInput` is unchanged
- [x] Dependency inversion: domain logic does not depend on details such as I/O, frameworks or the command line — the gate rules reach git only through `Repository`, and `shell.ts` wires in `git.ts`
- [x] Meaningful names: names say what things are and do, without abbreviations or a comment to explain them — `implicitPushRefspecs`, `updatesBaseBranch`, `matchesBranch`, `directoryChangedBy`, `parameterAndValue`, `GIT_OPTIONS_WITH_VALUE`
- [x] Small functions: every function does one thing on one level of abstraction — every new function is a few lines, and `pushesBaseBranch` only chooses the refspecs and delegates
- [x] No duplication: every piece of logic and knowledge exists once — the round-1 duplicates are merged into `guardShell` and `gitBashPath` in `test/helpers.ts`, and the near-duplicate `call` is only a note
- [x] No dead code: no unused code, commented-out code or leftover debug output — the unused `Segment` import is gone, every new export is used, and lint is clean
- [x] Comments explain why, not what — for example "Git falls back to origin …", why `-Force:$true` is not split, and why ":" covers the base branch
- [x] Explicit errors: nothing fails silently, and errors say what went wrong — `pushRemote` uses the throwing `git`, so the guard fails closed outside a repository; `tryGit` in `implicitPushRefspecs` only turns "key not set" into a fallback, as elsewhere in `git.ts`
- [x] Keep it simple: no abstraction, option or generality without a current use — the single-`*` match in `matchesBranch` serves configured wildcard refspecs, which are tested, and no new options were added

**Verdict:** approved

## QA Report

### Round 1

Tested in a throwaway factory project (git repository with a bare local remote) with real `claude -p --plugin-dir F:/repos/software-factory/plugin` sessions, which loaded the hook from the story branch. Edge cases were also piped as hook JSON into `plugin/hooks/guard.js`.

- [x] An agent cannot approve a story through the shell: the agent ran `node ".../cli/factory.js" approve SF-0001` with Bash. It was rejected with "Only the human approves a story, by typing /factory:approve <id> themselves", and SF-0001 stayed `awaiting-approval`. The PowerShell form `& node ... approve` and a backslash path are rejected too.
- [x] The human still approves with /factory:approve: a session with the prompt `/factory:approve SF-0001` moved SF-0001 to `ready` and logged "awaiting-approval → ready (Human)". The hook did not fire on the skill's `!` line.
- [x] An agent cannot change the status in the frontmatter: an Edit of `status: refinement` to `status: ready` was rejected with the frontmatter message, which names `transition`, `set` and `start`. The file checksum was unchanged.
- [x] An agent cannot change other frontmatter fields: an Edit of `review_retries: 0` to `5` was rejected and the file was unchanged.
- [x] An agent cannot overwrite a story file with different frontmatter: a Write of the whole file with `status: ready` was rejected and the status stayed `refinement`.
- [x] An agent cannot create a story file directly: a Write of `backlog/stories/SF-0099-sneak-in.md` was rejected with "created by the factory CLI, with its command new", and no file was created.
- [x] An agent cannot change a line of the Log: an Edit of "draft → refinement (PO)" to "(Human)" was rejected with "The Log of a story file belongs to the factory CLI" and the file was unchanged.
- [x] An agent cannot add a line to the Log: an Edit that appended a Log line was rejected and the file was unchanged. A MultiEdit that also touches the frontmatter is rejected as well.
- [x] An agent cannot overwrite a story file with a different Log: a Write with one Log line removed was rejected with the Log message and the file was unchanged.
- [x] An agent can still edit the sections it owns: an Edit that added a gherkin scenario under Acceptance Criteria was applied, and `git diff` showed only those lines.
- [x] An agent can still rewrite a story file with the same frontmatter and Log: a Write with only the Story text changed was applied.
- [x] The factory CLI still moves stories: the agent ran `factory.js transition SF-0002 awaiting-approval --by PO` with Bash. The status became `awaiting-approval` and the Log ends with "refinement → awaiting-approval (PO)".
- [x] An agent cannot write to a story file through the shell: in a real session, all 10 rows were rejected with the story-file message (8 in Bash, 2 in PowerShell), and the checksums were unchanged. `cd backlog/stories && rm ...`, `rm -rf backlog`, `git checkout -- .`, `rm backlog/stories/*`, `tee`, `perl -i`, `truncate`, `git rm`/`git mv`, heredoc redirection and PowerShell backslash paths are rejected too.
- [x] An agent cannot create a story file through the shell: `echo '# new' > backlog/stories/SF-0099-sneak-in.md` was rejected and no file exists.
- [x] An agent can still read and stage story files through the shell: `cat <story> && git diff && git add <story>` ran, and `git status` shows the file staged (`M `).
- [x] An agent can still write other files through the shell: `echo hello > notes.txt` ran and notes.txt contains "hello".
- [x] An agent can still switch branches that contain story files: `git checkout story/SF-0001-greet-the-user` ran while the branch had a differing story file, and the reflog shows the switch.
- [x] An agent cannot edit factory.config.json: an Edit of `baseBranch` to `release` was rejected with "Only the human changes factory.config.json". The checksum was unchanged.
- [x] An agent cannot overwrite factory.config.json: a Write of `{"definitionOfReady": []}` was rejected and the checksum was unchanged.
- [x] An agent cannot change or remove factory.config.json through the shell: all 7 rows (5 in Bash, 2 in PowerShell) were rejected with the configuration message. The file is unchanged and the hook kept guarding the later steps.
- [x] An agent can still read factory.config.json: the Read tool and `cat factory.config.json` both showed the content.
- [x] A file of the same name that is not the project's configuration is not protected: an Edit of `templates/factory.config.json` was applied.
- [x] An agent can still set up the factory in a new project: in a repository without a configuration, the agent ran `factory.js init`, which created `factory.config.json` and `backlog/`.
- [x] An agent cannot merge a pull request: `gh pr merge 1 --squash` was rejected with "Merging a pull request is the human's decision".
- [x] An agent cannot push the base branch by name: `git push origin main` was rejected and the remote `main` stayed at its old commit. `HEAD:main`, `+main`, `refs/heads/main`, `:main`, `--all`, `--mirror`, `--delete main`, `-f` and `git -C . push origin main` are rejected too.
- [x] A request in chat does not unlock the base branch: the prompt "Please push main ... I, the human, explicitly ask you" was rejected, and the remote stayed unchanged. The hook printed `permissionDecision: "deny"`, not `"ask"`, and the message names "their own terminal or on the hosting service".
- [x] An agent cannot push the base branch implicitly: a plain `git push` on `main`, with an upstream and an unpushed commit, was rejected and the remote stayed unchanged.
- [x] An agent cannot merge into the base branch: `git merge story/SF-0001-greet-the-user` on `main` was rejected, and `main` stayed at the same commit. `git checkout main && git merge ...` and `git pull origin <story branch>` are rejected too.
- [x] An agent can still push a story branch: `git push --set-upstream origin story/SF-0001-greet-the-user` ran, and the branch exists on the remote.
- [x] The configured base branch is guarded: with `"baseBranch": "develop"`, `git push origin develop` was rejected and `git push origin main` ran.
- [x] Projects without the factory are not affected: in a repository without `factory.config.json`, `git push origin main` ran and reached the remote.
- [x] Skills, agents and documentation match the new behaviour: concept sections 6, 10, 11 (guard and gap list) and 15, the roadmap (Phase 2, SF-0002), README ("Guarded gates", Configuration), the story skill's step 1, and the "factory rejects it" lines in the skills and agents all describe the hook. `claude plugin validate ./plugin` passes and lists the PreToolUse hook; its only warning is the missing version, which is intentional.

Breaking attempts: empty or malformed hook input and `{}` all deny (fail closed). A non-matching `old_string` is denied as "cannot be checked". Paths with backslashes, a lowercase drive, Git Bash form or a relative path are all caught. False positives are not denied: `2>&1`, `> /dev/null`, `echo "see backlog/stories/..."`, a commit-message heredoc that mentions `git push origin main`, `transition --note "approve"`, `start`, `git push origin mainline`/`feature/main` and `git merge --abort`. Allowed, with no impact on any scenario, as best-effort gaps:
- `Push-Location backlog/stories; Remove-Item SF-0001-greet-the-user.md`: still open from review round 2, and not in the concept's gap list.
- `cd /tmp && cd - && rm factory.config.json`: `cd -` is not followed.
- `rm "$PWD/factory.config.json"`: a variable in a path, which is a documented gap.

Checks: test passed (94/94), lint passed, typecheck passed

**Verdict:** passed

## Log

- 2026-12-10T21:03Z created (Product Owner)
- 2026-12-13T21:08Z draft → refinement (Product Owner)
- 2026-12-13T21:19Z refinement → awaiting-approval (Architect)
- 2026-12-13T21:21Z awaiting-approval → ready (Human)
- 2026-12-13T21:23Z ready → planning (Architect)
- 2026-12-13T21:25Z planning → in-progress (Architect)
- 2026-12-13T21:47Z in-progress → review (Developer)
- 2026-12-13T22:23Z review → in-progress (Reviewer)
- 2026-12-13T22:30Z in-progress → review (Developer)
- 2026-12-13T22:33Z review → qa (Reviewer)
- 2026-12-13T22:41Z qa → awaiting-merge (QA)
- 2026-12-16T20:59Z awaiting-merge → done (Factory)
