import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { BUNDLE, bundle } from "../build.ts";

test("plugin/dist is up to date (npm run build)", async () => {
  const committed = readFileSync(BUNDLE, "utf8").replaceAll("\r\n", "\n");
  assert.ok(committed === (await bundle()), "plugin/dist/factory.mjs is stale: npm run build");
});

test("the bundle runs on its own with the plugin's templates", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "factory-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  execFileSync("git", ["init", "--quiet", "--initial-branch=main"], { cwd: dir });
  const factory = (...args: string[]) =>
    execFileSync(process.execPath, [BUNDLE, ...args], { cwd: dir, encoding: "utf8" });
  assert.match(factory("init", "--prefix", "ABC"), /Created factory\.config\.yaml/);
  for (const type of ["user-story", "tech-story", "bug"]) {
    assert.match(factory("new", "--type", type, "--title", `My ${type}`), /^ABC-000\d /);
  }

  const refused = spawnSync(process.execPath, [BUNDLE, "show", "9"], {
    cwd: dir,
    encoding: "utf8",
  });
  assert.equal(refused.status, 1);
  assert.equal(refused.stderr.trim(), `Story ABC-0009 not found in ${join("backlog", "stories")}`);
});
