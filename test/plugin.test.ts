import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { nodeProblem, SAFE_NODE } from "../plugin/cli/node-version.js";

test("the plugin folder runs on its own, without npm packages", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "factory-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const plugin = join(dir, "plugin");
  cpSync(fileURLToPath(new URL("../plugin", import.meta.url)), plugin, { recursive: true });
  const main = join(plugin, "cli", "factory.js");
  const call = (...args: string[]) =>
    spawnSync(process.execPath, [main, ...args], { cwd: dir, encoding: "utf8" });

  execFileSync("git", ["init", "--quiet", "--initial-branch=main"], { cwd: dir });
  assert.match(call("init", "--prefix", "ABC").stdout, /Created factory\.config\.json/);
  assert.equal(JSON.parse(readFileSync(join(dir, "factory.config.json"), "utf8")).idPrefix, "ABC");
  for (const type of ["user-story", "tech-story", "bug"]) {
    const created = call("new", "--type", type, "--title", `My ${type}`);
    assert.match(created.stdout, /^ABC-000\d /, created.stderr);
  }

  const refused = call("show", "9");
  assert.equal(refused.status, 1);
  assert.equal(refused.stderr.trim(), `Story ABC-0009 not found in ${join("backlog", "stories")}`);
});

test("the hook denies protected changes from the plugin folder on its own", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "factory-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const plugin = join(dir, "plugin");
  cpSync(fileURLToPath(new URL("../plugin", import.meta.url)), plugin, { recursive: true });
  const project = join(dir, "project");
  const elsewhere = join(dir, "elsewhere");
  mkdirSync(elsewhere);
  mkdirSync(project);
  writeFileSync(join(project, "factory.config.json"), "{}");
  const config = join(project, "factory.config.json");
  const editConfig = JSON.stringify({
    tool_name: "Edit",
    tool_input: { file_path: config, old_string: "{}", new_string: "[]" },
    cwd: project,
  });
  const hook = (stdin: string, projectDir?: string) => {
    const env: NodeJS.ProcessEnv = { ...process.env, CLAUDE_PROJECT_DIR: projectDir };
    if (projectDir === undefined) delete env.CLAUDE_PROJECT_DIR;
    return spawnSync(process.execPath, [join(plugin, "hooks", "guard.js")], {
      cwd: elsewhere,
      env,
      input: stdin,
      encoding: "utf8",
    });
  };
  const decision = (stdin: string, projectDir?: string) => {
    const result = hook(stdin, projectDir);
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout).hookSpecificOutput;
  };

  const denied = decision(editConfig, project);
  assert.equal(denied.hookEventName, "PreToolUse");
  assert.equal(denied.permissionDecision, "deny");
  assert.match(denied.permissionDecisionReason, /Only the human changes factory\.config\.json/);
  assert.equal(decision(editConfig).permissionDecision, "deny", "found from cwd without env");
  assert.match(decision("not json", project).permissionDecisionReason, /could not check/);

  const pushBase = (cwd: string) =>
    JSON.stringify({ tool_name: "Bash", tool_input: { command: "git push origin main" }, cwd });
  assert.match(decision(pushBase(project), project).permissionDecisionReason, /pushes "main"/);
  for (const stdin of [editConfig, pushBase(elsewhere)]) {
    const outside = hook(stdin, elsewhere);
    assert.equal(outside.status, 0, outside.stderr);
    assert.equal(outside.stdout, "");
  }
});

test("hooks.json runs the guard for every tool that changes files", () => {
  const hooks = JSON.parse(
    readFileSync(new URL("../plugin/hooks/hooks.json", import.meta.url), "utf8"),
  );
  const [entry] = hooks.hooks.PreToolUse;
  assert.deepEqual(entry.matcher.split("|").sort(), [
    "Bash",
    "Edit",
    "MultiEdit",
    "PowerShell",
    "Write",
  ]);
  const command: string = entry.hooks[0].command;
  const script = /"\$\{CLAUDE_PLUGIN_ROOT\}\/(.+)"$/.exec(command)?.[1] ?? "";
  assert.ok(existsSync(new URL(`../plugin/${script}`, import.meta.url)), command);
});

test("skills save only content changes, not moves", () => {
  // transition and start commit the story file themselves.
  const contentSaves: Record<string, number> = { qa: 1, refine: 1, story: 1 };
  const skills = new URL("../plugin/skills/", import.meta.url);
  for (const skill of readdirSync(skills)) {
    const text = readFileSync(new URL(`${skill}/SKILL.md`, skills), "utf8");
    for (const line of text
      .split("\n")
      .filter((line) => /factory (transition|start) /.test(line))) {
      assert.doesNotMatch(line, /save/, `${skill}: ${line}`);
    }
    assert.equal(text.match(/factory save /g)?.length ?? 0, contentSaves[skill] ?? 0, skill);
  }
});

test("Node versions with known vulnerabilities are refused", () => {
  for (const safe of [...SAFE_NODE, "22.24.1", "24.100.0", "26.15.1", "27.0.0"]) {
    assert.equal(nodeProblem(safe), null, safe);
  }
  // 23 and 25 no longer get fixes, whatever the release.
  for (const unsafe of [
    "20.20.2",
    "22.18.0",
    "22.23.9",
    "23.99.0",
    "24.23.0",
    "25.9.0",
    "26.14.9",
  ]) {
    assert.match(nodeProblem(unsafe) ?? "", /known security vulnerabilities/, unsafe);
  }
});

test("package.json and Volta agree with the safe Node versions", () => {
  const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
  const range = `^${SAFE_NODE.slice(0, -1).join(" || ^")} || >=${SAFE_NODE.at(-1)}`;
  assert.equal(read("../package.json").engines.node, range);
  assert.equal(read("../plugin/package.json").engines.node, range);
  assert.equal(nodeProblem(read("../package.json").volta.node), null);
});
