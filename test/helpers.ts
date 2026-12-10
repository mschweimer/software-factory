import { execFileSync } from "node:child_process";
import {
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
import { run } from "../plugin/cli/commands.ts";
import type { State } from "../plugin/cli/model.ts";
import { appendToSection, parseStory, type Story, saveStory } from "../plugin/cli/story.ts";

export interface Project {
  dir: string;
  factory: (...args: string[]) => string;
  git: (...args: string[]) => string;
  write: (file: string, text: string) => void;
  /** The story file as it is on disk right now. */
  story: () => Story;
  edit: (change: (story: Story) => void) => void;
  /** Writes text under a section heading. */
  fill: (section: string, text: string) => void;
  /** Forces a state without passing any gate. */
  force: (state: State) => void;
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
  const file = () => {
    const stories = join(dir, "backlog", "stories");
    return join(stories, readdirSync(stories).sort()[0] as string);
  };
  const story = () => parseStory(readFileSync(file(), "utf8"), file());
  const edit = (change: (story: Story) => void) => {
    const current = story();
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
    force: (state) =>
      edit((current) => {
        current.meta.status = state;
      }),
  };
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

/** Brings SF-0001 into QA. */
export function reachQa(p: Project): void {
  startStory(p);
  p.fill("Plan", "- [x] T1: Greet");
  p.factory("transition", "1", "in-progress", "--by", "Architect");
  p.factory("transition", "1", "review", "--by", "Developer");
  p.fill("Review", "**Verdict:** approved");
  p.factory("transition", "1", "qa", "--by", "Reviewer");
}
