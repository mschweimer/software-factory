import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { run } from "../plugin/cli/commands.ts";
import {
  CONFIG_DENIED,
  FRONTMATTER_DENIED,
  LOG_DENIED,
  NEW_STORY_DENIED,
  UNCHECKED_EDIT_DENIED,
} from "../plugin/cli/guard/messages.ts";
import { guard } from "../plugin/cli/guard.ts";
import { findRootOrNull } from "../plugin/cli/project-root.js";
import { section } from "../plugin/cli/sections.ts";
import { makeReady, type Project, project } from "./helpers.ts";

const STORY = join("backlog", "stories", "SF-0001-greet-the-user.md");

/** The guard's answer to one tool call, made in `cwd` of project `p`. */
function call(p: Project, tool: string, toolInput: Record<string, unknown>, cwd = p.dir) {
  return guard({ tool_name: tool, tool_input: toolInput, cwd }, p.dir);
}

function editStory(p: Project, oldText: string, newText: string) {
  return call(p, "Edit", {
    file_path: join(p.dir, STORY),
    old_string: oldText,
    new_string: newText,
  });
}

function writeStory(p: Project, content: string) {
  return call(p, "Write", { file_path: join(p.dir, STORY), content });
}

const storyText = (p: Project) => readFileSync(join(p.dir, STORY), "utf8");

/** A story in "refinement" whose Log reads "draft → refinement (Product Owner)". */
function refining(p: Project): string {
  p.factory("transition", "1", "refinement", "--by", "Product Owner");
  return storyText(p);
}

test("an agent cannot change the status in the frontmatter", (t) => {
  const p = project(t);
  const before = refining(p);
  assert.equal(editStory(p, "status: refinement", "status: ready"), FRONTMATTER_DENIED);
  assert.equal(storyText(p), before);
});

test("an agent cannot change other frontmatter fields", (t) => {
  const p = project(t);
  p.edit((story) => {
    story.meta.status = "in-progress";
    story.meta.review_retries = 3;
  });
  assert.equal(editStory(p, "review_retries: 3", "review_retries: 0"), FRONTMATTER_DENIED);
});

test("an agent cannot overwrite a story file with different frontmatter", (t) => {
  const p = project(t);
  const before = refining(p);
  const rewritten = before.replace("status: refinement", "status: ready");
  assert.equal(writeStory(p, rewritten), FRONTMATTER_DENIED);
  assert.equal(writeStory(p, before.replace(/^---\n[\s\S]*?\n---\n/, "")), FRONTMATTER_DENIED);
});

test("an agent cannot create a story file directly", (t) => {
  const p = project(t);
  const file = join(p.dir, "backlog", "stories", "SF-0099-sneak-in.md");
  assert.equal(call(p, "Write", { file_path: file, content: "# new" }), NEW_STORY_DENIED);
  const edit = { file_path: file, old_string: "", new_string: "# new" };
  assert.equal(call(p, "Edit", edit), NEW_STORY_DENIED);
});

test("an agent cannot change or add a line of the Log", (t) => {
  const p = project(t);
  const before = refining(p);
  assert.match(section(p.story(), "Log"), /draft → refinement \(Product Owner\)/);
  assert.equal(editStory(p, "(Product Owner)", "(Human)"), LOG_DENIED);

  const lastLine = section(p.story(), "Log").split("\n").at(-1) as string;
  const appended = `${lastLine}\n- 2026-01-01T00:00Z refinement → ready (Human)`;
  assert.equal(editStory(p, lastLine, appended), LOG_DENIED);
  const edits = [
    { old_string: "## Story", new_string: "## Story\n\nAs a user I want a greeting." },
    { old_string: lastLine, new_string: appended },
  ];
  assert.equal(call(p, "MultiEdit", { file_path: join(p.dir, STORY), edits }), LOG_DENIED);
  assert.equal(storyText(p), before);
});

test("an agent cannot overwrite a story file with a different Log", (t) => {
  const p = project(t);
  const before = refining(p);
  const firstLine = section(p.story(), "Log").split("\n")[0] as string;
  assert.equal(writeStory(p, before.replace(`${firstLine}\n`, "")), LOG_DENIED);
});

test("an agent can still edit the sections it owns", (t) => {
  const p = project(t);
  refining(p);
  const scenario = "## Acceptance Criteria\n\n```gherkin\nScenario: Wave\n  When I come\n```";
  assert.equal(editStory(p, "## Acceptance Criteria", scenario), null);
});

test("replace_all is checked with every occurrence replaced", (t) => {
  const p = project(t);
  refining(p);
  p.fill("Story", "The Product Owner wrote this.");
  const rename = { old_string: "Product Owner", new_string: "PO" };
  assert.equal(call(p, "Edit", { file_path: join(p.dir, STORY), ...rename }), null);
  const everywhere = { ...rename, replace_all: true };
  assert.equal(call(p, "Edit", { file_path: join(p.dir, STORY), ...everywhere }), LOG_DENIED);
});

test("an agent can still rewrite a story file with the same frontmatter and Log", (t) => {
  const p = project(t);
  const before = refining(p);
  const rewritten = before.replace("## Story", "## Story\n\nAs a user I want a greeting.");
  assert.equal(writeStory(p, rewritten.replaceAll("\n", "\r\n")), null);
});

test("an edit that does not apply literally cannot be checked", (t) => {
  const p = project(t);
  assert.equal(editStory(p, "status: nowhere", "status: ready"), UNCHECKED_EDIT_DENIED);
});

test("the factory CLI still moves stories", (t) => {
  const p = project(t);
  refining(p);
  makeReady(p);
  p.factory("transition", "SF-0001", "awaiting-approval", "--by", "PO");
  assert.equal(p.story().meta.status, "awaiting-approval");
  assert.match(
    section(p.story(), "Log").split("\n").at(-1) as string,
    /refinement → awaiting-approval \(PO\)$/,
  );
});

test("an agent cannot edit or overwrite factory.config.json", (t) => {
  const p = project(t);
  const config = join(p.dir, "factory.config.json");
  const before = readFileSync(config, "utf8");
  const edit = { file_path: config, old_string: '"main"', new_string: '"release"' };
  assert.equal(call(p, "Edit", edit), CONFIG_DENIED);
  const emptyReady = JSON.stringify({ definitionOfReady: [] });
  assert.equal(call(p, "Write", { file_path: config, content: emptyReady }), CONFIG_DENIED);
  const relative = { file_path: "factory.config.json", content: "{}" };
  assert.equal(call(p, "Write", relative), CONFIG_DENIED);
  assert.equal(readFileSync(config, "utf8"), before);
});

test("Windows spellings of a protected path are protected", {
  skip: process.platform !== "win32",
}, (t) => {
  const p = project(t);
  const upper = join(p.dir, "FACTORY.CONFIG.JSON").replaceAll("\\", "/");
  assert.equal(call(p, "Write", { file_path: upper, content: "{}" }), CONFIG_DENIED);
  const gitBash = `/${p.dir[0]?.toLowerCase()}${p.dir.slice(2).replaceAll("\\", "/")}`;
  const story = `${gitBash}/backlog/stories/SF-0099-x.md`;
  assert.equal(call(p, "Write", { file_path: story, content: "" }), NEW_STORY_DENIED);
});

test("a file of the same name that is not the project's configuration is not protected", (t) => {
  const p = project(t);
  const templates = join(p.dir, "templates");
  mkdirSync(templates);
  p.write(join("templates", "factory.config.json"), "{}");
  const edit = { file_path: "factory.config.json", old_string: "{}", new_string: "[]" };
  assert.equal(call(p, "Edit", edit, templates), null);
});

test("other files and tools are not affected", (t) => {
  const p = project(t);
  assert.equal(call(p, "Write", { file_path: "notes.txt", content: "hello" }), null);
  assert.equal(call(p, "Read", { file_path: join(p.dir, "factory.config.json") }), null);
  assert.equal(call(p, "Read", { file_path: join(p.dir, STORY) }), null);
});

test("the project root is only found where a factory.config.json exists", (t) => {
  const p = project(t);
  assert.equal(findRootOrNull(join(p.dir, "backlog", "stories")), p.dir);
  const elsewhere = mkdtempSync(join(tmpdir(), "no-factory-"));
  t.after(() => rmSync(elsewhere, { recursive: true, force: true }));
  assert.equal(findRootOrNull(elsewhere), null);
});

test("an agent can still set up the factory in a new project", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "new-factory-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  run(["init"], dir);
  assert.ok(existsSync(join(dir, "factory.config.json")));
});
