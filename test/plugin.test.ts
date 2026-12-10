import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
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
