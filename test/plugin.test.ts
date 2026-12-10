import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

test("the plugin folder runs on its own, without npm packages", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "factory-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const plugin = join(dir, "plugin");
  cpSync(fileURLToPath(new URL("../plugin", import.meta.url)), plugin, { recursive: true });
  const main = join(plugin, "cli", "main.ts");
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
