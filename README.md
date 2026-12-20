# Software Factory

A reusable blueprint for developing software with AI agents.

Software Factory maps a complete agile development process — backlog, refinement, planning, implementation, review and QA — onto a team of specialised Claude Code agents. You write stories together with a Product Owner agent and approve them. The rest runs on its own until a pull request is ready for you to merge. A local dashboard shows which agent is working on which story in real time.

## Status

Phase 1 of the [roadmap](docs/roadmap.md): every process step works as a skill you start yourself. The automatic run and the dashboard follow.

## Installation

You need [Claude Code](https://claude.com/claude-code), Git, Node 22.24, 24.24 or 26.15 (or a later release of one of these lines; the factory refuses versions with known vulnerabilities), and the [GitHub CLI](https://cli.github.com/) (signed in, to open pull requests). In the project you want to develop:

```
claude plugin marketplace add mschweimer/software-factory
claude plugin install factory@software-factory --scope project
```

Start a new Claude Code session and run `/factory:story`. It sets up the project on first use.

To update later, run these commands and start a new session. The plugin has no version number, so every commit on `main` counts as a new version.

```
claude plugin marketplace update software-factory
claude plugin update factory@software-factory
```

## Usage

| Step | Command | What happens |
|---|---|---|
| 1 | `/factory:story <idea>` | You work out a story in dialog |
| 2 | `/factory:refine <id>` | Agents add criteria, questions and a forecast; you answer the questions |
| 3 | `/factory:approve <id>` | **You approve the story** |
| 4 | `/factory:plan <id>` | The Architect plans on a new branch |
| 5 | `/factory:implement <id>` | The Developer implements it with tests |
| 6 | `/factory:review <id>` | The Reviewer approves or requests changes |
| 7 | `/factory:qa <id>` | QA verifies every criterion and opens a pull request |
| 8 | | **You merge the pull request** |

`/factory:backlog` shows all stories and what is waiting for you. Name statuses or types to see only those, for example `/factory:backlog draft bug` for the bugs in `draft`. After refining, push `main` yourself: the factory never does.

## Configuration

`factory.config.json` in your project. All fields are optional, apart from `commands`. You edit it yourself: the factory rejects changes to it by Claude, so that no agent can loosen the rules or unguard the base branch.

| Field | Meaning | Default |
|---|---|---|
| `idPrefix` | Prefix of story ids. Do not change it once stories exist. | `"SF"` |
| `language` | Language of stories, documentation, code and commits | `"en"` |
| `commands` | Checks that must pass before a story goes to review and before it is done, as name and command. `null` switches one off. | |
| `limits.reviewRetries`, `limits.qaRetries` | How often review or QA may send a story back | `3` |
| `limits.splitThresholdTokens` | A story with a higher forecast must be split | `1500000` |
| `limits.maxScenarios` | A story with more acceptance scenarios must be split; a Scenario Outline counts once | `16` |
| `git.branchPrefix` | Prefix of story branches | `"story/"` |
| `git.baseBranch` | Branch that stories start from and are merged into | `"main"` |
| `definitionOfReady`, `definitionOfDone` | Extra criteria in plain text, judged by agents | `[]` |
| `principles` | Design rules for the code in plain text. The Architect plans and the Developer writes along them; the Reviewer must tick each one before the factory accepts an approval. `factory init` writes rules for SOLID, Clean Code and KISS/YAGNI; shorten or rewrite them to fit your project. | `[]` |

## Development

```
npm install
npm test
npm run typecheck
npm run lint
claude --plugin-dir ./plugin
```

## Documentation

- [Concept](docs/concept.md): vision, process, roles, backlog model, architecture
- [Roadmap](docs/roadmap.md): phases and exit criteria

## Key ideas

- **Backlog as files.** Stories are Markdown files with YAML frontmatter in the repository.
- **Two human gates.** You approve a story after refinement and merge its pull request. Everything in between runs unattended.
- **Guarded gates.** A hook stops Claude and every agent from approving a story, merging a pull request, pushing or merging into the base branch, changing a story's frontmatter or Log, creating story files outside the factory, and changing `factory.config.json`. It tells the agent the allowed way instead. You approve with `/factory:approve`, and push and merge in your own terminal or on GitHub. The guard catches shortcuts, not deliberately disguised commands; see the [concept](docs/concept.md#11-escalation-and-failure-handling).
- **Independent roles.** Product Owner, Architect, Developer, Reviewer, QA and Retro run as separate agents with separate context.
- **Clean code by rule.** The Reviewer judges every change against your `principles`, by default SOLID, Clean Code and KISS/YAGNI. The factory accepts an approval only when each one is met.
- **Bounded autonomy.** Retry limits and a token budget per story; when a limit is hit, the story is escalated to you.
- **Manual or automatic.** Every step is a skill you can run yourself. `/factory:run` will chain them together (Phase 2).
- **Distributed as a Claude Code plugin** and configured per project.

## License

See [LICENSE](LICENSE).
