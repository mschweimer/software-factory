# Software Factory

A reusable blueprint for developing software with AI agents.

Software Factory maps a complete agile development process — backlog, refinement, planning, implementation, review and QA — onto a team of specialised Claude Code agents. You write stories together with a Product Owner agent and approve them. The rest runs on its own until a pull request is ready for you to merge. A local dashboard shows which agent is working on which story in real time.

## Status

Early concept phase. Nothing is usable yet.

## Documentation

- [Concept](docs/concept.md): vision, process, roles, backlog model, architecture
- [Roadmap](docs/roadmap.md): phases and exit criteria

## Key ideas

- **Backlog as files.** Stories are Markdown files with YAML frontmatter in the repository.
- **Two human gates.** You approve a story after refinement and merge its pull request. Everything in between runs unattended.
- **Independent roles.** Product Owner, Architect, Developer, Reviewer, QA and Retro run as separate agents with separate context.
- **Bounded autonomy.** Retry limits and a token budget per story; when a limit is hit, the story is escalated to you.
- **Manual or automatic.** Every step is a skill you can run yourself. `/factory-run` chains them together.
- **Distributed as a Claude Code plugin** and configured per project.

## License

See [LICENSE](LICENSE).
