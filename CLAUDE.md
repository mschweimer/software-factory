# Software Factory

A Claude Code plugin named `factory` that takes backlog stories through an agile process with role agents. `docs/concept.md` describes the design and the decisions behind it: read it before you change how the process works. `docs/roadmap.md` says what comes next.

## Checks

```
npm test
npm run typecheck
npm run lint          # npx biome check --write fixes most findings
```

## Rules for `plugin/`

Only this folder is installed in other people's projects.

- **No npm packages, no build, no generated files.** Node runs the TypeScript sources as they are, and nobody runs `npm install` in a target project. Packages for development and tests are fine in the root `package.json`.
- **Nothing specific to this repository.** The plugin has to work in any project. What differs between projects belongs in `factory.config.json`.
- **Rules belong in the CLI.** A rule that must hold is checked in `plugin/cli/`. An instruction in a prompt is only a request.
- **`factory.js` and `node-version.js` stay plain JavaScript,** so that a Node without TypeScript support still reaches the version check.
- **Subagents cannot ask the user anything.** Dialogs and questions belong in skills.
- **Skills and agents spell out the CLI call** as `node "${CLAUDE_PLUGIN_ROOT}/cli/factory.js"`. Permission checks reject shell variables and functions.
- **`plugin.json` has no version on purpose.** Claude Code then treats every commit as an update. Validate with `claude plugin validate ./plugin`, because `--strict` rejects the missing version.

## Trying out changes

The factory that runs your session is an installed copy of `main` from GitHub. Edits in `plugin/` have no effect on it until they are merged and the plugin is updated.

- To try a CLI change, use the helpers in `test/helpers.ts` or a temporary project. Never run the edited CLI on the real `backlog/`.
- To try a skill or agent, run `claude --plugin-dir <path to plugin/>` in a temporary project.

## Node

Volta manages Node. Use only releases with current security fixes. `SAFE_NODE` in `plugin/cli/node-version.js`, both `engines` fields and the Volta version belong together: a test compares them.

## Git and backlog

- Everything in the repository is in English.
- Code changes go on a branch and into a pull request. Only backlog changes are committed on `main`.
- The human pushes `main` and merges pull requests.
- Story status, the other frontmatter and the Log are changed only by the factory CLI, never by hand.

## Don'ts

- The LEARNINGS.md is only for humans to document learnings while developing the software factory. No changes should be done by any AI or computer.
