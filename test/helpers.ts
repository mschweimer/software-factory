import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TestContext } from "node:test";
import { saveStory } from "../plugin/cli/backlog.ts";
import { run } from "../plugin/cli/commands.ts";
import { guard } from "../plugin/cli/guard.ts";
import type { State } from "../plugin/cli/model.ts";
import { appendToSection } from "../plugin/cli/sections.ts";
import { parseStory, type Story } from "../plugin/cli/story.ts";

export interface Project {
  dir: string;
  factory: (...args: string[]) => string;
  git: (...args: string[]) => string;
  write: (file: string, text: string) => void;
  /** The story file as it is on disk right now. */
  story: (id?: string) => Story;
  edit: (change: (story: Story) => void, id?: string) => void;
  /** Writes text under a section heading. */
  fill: (section: string, text: string) => void;
  /** Forces a state without passing any gate. */
  force: (state: State, id?: string) => void;
}

/** A check command that always passes. */
export const NODE = { commands: { test: "node -v" } };

/** A git project with one draft user story, SF-0001. */
export function project(t: TestContext, config: Record<string, unknown> = NODE): Project {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "factory-")));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const git = (...args: string[]) => execFileSync("git", args, { cwd: dir, encoding: "utf8" });
  const factory = (...args: string[]) => run(args, dir);
  const write = (file: string, text: string) => writeFileSync(join(dir, file), text);
  const file = (id: string) => {
    const stories = join(dir, "backlog", "stories");
    const name = readdirSync(stories).find((entry) => entry.startsWith(`${id}-`));
    if (!name) throw new Error(`No file for ${id}`);
    return join(stories, name);
  };
  const story = (id = "SF-0001") => parseStory(readFileSync(file(id), "utf8"), file(id));
  const edit = (change: (story: Story) => void, id?: string) => {
    const current = story(id);
    change(current);
    saveStory(current);
  };

  git("init", "--quiet", "--initial-branch=main");
  git("config", "user.name", "Test");
  git("config", "user.email", "test@example.com");
  git("config", "core.autocrlf", "false");
  factory("init");
  write("factory.config.json", JSON.stringify(config));
  factory("new", "--type", "user-story", "--title", "Greet the user");
  git("add", "-A");
  git("commit", "--quiet", "-m", "init");

  return {
    dir,
    factory,
    git,
    write,
    story,
    edit,
    fill: (name, text) => edit((current) => appendToSection(current, name, text)),
    force: (state, id) =>
      edit((current) => {
        current.meta.status = state;
      }, id),
  };
}

/** The guard's answer to a command line that an agent runs in the root of project `p`. */
export function guardShell(p: Project, command: string, tool = "Bash"): string | null {
  return guard({ tool_name: tool, tool_input: { command }, cwd: p.dir }, p.dir);
}

/** A Windows folder as Git Bash writes it: "F:\repos" becomes "/f/repos". */
export function gitBashPath(dir: string): string {
  return `/${dir[0]?.toLowerCase()}${dir.slice(2).replaceAll("\\", "/")}`;
}

export const GHERKIN = `\`\`\`gherkin
Scenario: Say hello
  Given a user
  When the app starts
  Then it says hello

Scenario: Say goodbye
  When the app stops
  Then it says goodbye
\`\`\``;

/** Fills everything the Definition of Ready asks for. */
export function makeReady(p: Project): void {
  p.fill("Story", "As a user I want a greeting so that I feel welcome.");
  p.fill("Acceptance Criteria", GHERKIN);
  p.factory("set", "1", "forecast_tokens", "200000");
}

/** Brings SF-0001 to planning on its branch. */
export function startStory(p: Project): void {
  makeReady(p);
  p.force("awaiting-approval");
  p.factory("approve", "1");
  p.factory("start", "1");
}

/** Makes git refuse every commit in `p` with `reason`; returns the function that undoes it. */
export function refuseCommits(p: Project, reason: string): () => void {
  const hooks = join(p.dir, ".git", "hooks");
  const hook = join(hooks, "pre-commit");
  // A template without hooks leaves the folder out of a new repository.
  mkdirSync(hooks, { recursive: true });
  writeFileSync(hook, `#!/bin/sh\necho "${reason}" >&2\nexit 1\n`, { mode: 0o755 });
  return () => rmSync(hook);
}

/** Brings SF-0001 to in-progress with its only task ticked. */
export function reachInProgress(p: Project): void {
  startStory(p);
  p.fill("Plan", "- [x] T1: Greet");
  p.factory("transition", "1", "in-progress", "--by", "Architect");
}

/** Brings SF-0001 into QA. */
export function reachQa(p: Project): void {
  reachInProgress(p);
  p.factory("transition", "1", "review", "--by", "Developer");
  p.fill("Review", "**Verdict:** approved");
  p.factory("transition", "1", "qa", "--by", "Reviewer");
}
