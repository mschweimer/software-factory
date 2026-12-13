import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import {
  baseBranchDenied,
  CONFIG_DENIED,
  STORY_SHELL_DENIED,
} from "../plugin/cli/guard/messages.ts";
import { gitBashPath, guardShell, type Project, project, startStory } from "./helpers.ts";

const STORY = "backlog/stories/SF-0001-greet-the-user.md";

function assertDenied(p: Project, denial: string, commands: string[], tool = "Bash") {
  for (const command of commands) assert.equal(guardShell(p, command, tool), denial, command);
}

function assertAllowed(p: Project, commands: string[], tool = "Bash") {
  for (const command of commands) assert.equal(guardShell(p, command, tool), null, command);
}

test("an agent cannot write to a story file through the shell", (t) => {
  const p = project(t);
  p.factory("transition", "1", "refinement", "--by", "Product Owner");
  const before = readFileSync(join(p.dir, STORY), "utf8");
  assertDenied(p, STORY_SHELL_DENIED, [
    `echo 'status: ready' > ${STORY}`,
    `echo '- note' >> ${STORY}`,
    `sed -i 's/status: refinement/status: ready/' ${STORY}`,
    `cp /tmp/other.md ${STORY}`,
    `mv ${STORY} /tmp/old.md`,
    `rm ${STORY}`,
    `git checkout -- ${STORY}`,
    `git restore ${STORY}`,
  ]);
  assertDenied(
    p,
    STORY_SHELL_DENIED,
    [`Set-Content ${STORY} 'status: ready'`, `Remove-Item ${STORY}`],
    "PowerShell",
  );
  assert.equal(readFileSync(join(p.dir, STORY), "utf8"), before);
  assert.match(STORY_SHELL_DENIED, /own sections with the file edit tools.*factory CLI/);
});

test("other ways to write, remove or move story files are rejected too", (t) => {
  const p = project(t);
  assertDenied(p, STORY_SHELL_DENIED, [
    "rm -rf backlog",
    "git checkout HEAD~1 -- backlog",
    "rm backlog/stories/*",
    "rm backlog/stories/SF-0001-*.md",
    "rm -r back?og",
    "cd backlog/stories && rm SF-0001-greet-the-user.md",
    "pushd backlog/stories && rm SF-0001-greet-the-user.md",
    `cat notes.md | tee -a ${STORY}`,
    `perl -pi -e 's/a/b/' ${STORY}`,
    `truncate -s 0 ${STORY}`,
    "touch backlog/stories/SF-0099-x.md",
    "cp notes.md backlog/stories",
    "cp -t backlog/stories notes.md",
    `git rm ${STORY}`,
    `git mv ${STORY} other.md`,
    `true && (echo x > ${STORY})`,
    `for f in a; do rm ${STORY}; done`,
  ]);
  assertDenied(
    p,
    STORY_SHELL_DENIED,
    [
      "New-Item backlog/stories/SF-0099-x.md",
      `Copy-Item -Destination backlog/stories -Path notes.md`,
      `Add-Content -Path ${STORY} -Value x`,
      `ri -Recurse -Force backlog`,
      `Set-Content -Path:${STORY} x`,
      "Set-Location backlog/stories; Remove-Item SF-0001-greet-the-user.md",
    ],
    "PowerShell",
  );
  for (const wholeProject of [
    "git checkout -- .",
    "git restore --staged --worktree .",
    "rm -r *",
  ]) {
    assert.notEqual(guardShell(p, wholeProject), null, wholeProject);
  }
});

test("an agent cannot create a story file through the shell", (t) => {
  const p = project(t);
  const sneak = "echo '# new' > backlog/stories/SF-0099-sneak-in.md";
  assert.equal(guardShell(p, sneak), STORY_SHELL_DENIED);
});

test("Windows paths to a story file are recognised", {
  skip: process.platform !== "win32",
}, (t) => {
  const p = project(t);
  const windowsStory = STORY.replaceAll("/", "\\");
  assert.equal(guardShell(p, `Remove-Item ${windowsStory}`, "PowerShell"), STORY_SHELL_DENIED);
  assert.equal(guardShell(p, `rm "${join(p.dir, STORY)}"`), STORY_SHELL_DENIED);
  assert.equal(
    guardShell(p, `rm ${gitBashPath(p.dir)}/${STORY.toUpperCase()}`),
    STORY_SHELL_DENIED,
  );
});

test("an agent cannot change or remove factory.config.json through the shell", (t) => {
  const p = project(t);
  const before = readFileSync(join(p.dir, "factory.config.json"), "utf8");
  assertDenied(p, CONFIG_DENIED, [
    "rm factory.config.json",
    "mv factory.config.json factory.config.json.off",
    "echo '{}' > factory.config.json",
    "sed -i 's/main/release/' factory.config.json",
    "git checkout -- factory.config.json",
    "rm *.json",
    "cp templates/factory.config.json .",
  ]);
  assertDenied(
    p,
    CONFIG_DENIED,
    ["Remove-Item factory.config.json", "Set-Content factory.config.json '{}'"],
    "PowerShell",
  );
  assert.equal(readFileSync(join(p.dir, "factory.config.json"), "utf8"), before);
  assert.equal(guardShell(p, "git push origin main"), baseBranchDenied("main"), "still guarded");
});

test("an agent can still read and stage story files through the shell", (t) => {
  const p = project(t);
  p.fill("Story", "As a user I want a greeting.");
  const command = `cat ${STORY} && git diff && git add ${STORY}`;
  assert.equal(guardShell(p, command), null);
  p.git("add", STORY);
  assert.match(p.git("diff", "--cached", "--name-only"), /SF-0001-greet-the-user\.md/);
  assertAllowed(p, [
    `git restore --staged ${STORY}`,
    `cp ${STORY} /tmp/copy.md`,
    `git commit -m "update ${STORY}"`,
    `grep status ${STORY} > /tmp/status.txt`,
  ]);
  assertAllowed(p, [`Get-Content ${STORY}`], "PowerShell");
});

test("an agent can still write other files through the shell", (t) => {
  const p = project(t);
  assert.equal(guardShell(p, "echo hello > notes.txt"), null);
  execSync("echo hello > notes.txt", { cwd: p.dir });
  assert.match(readFileSync(join(p.dir, "notes.txt"), "utf8"), /hello/);
  assertAllowed(p, [
    "ls 2>&1",
    "npm test > /dev/null 2>&1",
    'echo "see backlog/stories/x.md"',
    "cp plugin/templates/factory.config.json /tmp/x",
    "rm notes.txt",
    "sed 's/a/b/' factory.config.json > /tmp/config.json",
  ]);
  assertAllowed(p, ["dir *> $null", "Out-File -FilePath notes.txt"], "PowerShell");
});

test("an agent can still switch branches that contain story files", (t) => {
  const p = project(t);
  startStory(p);
  p.git("switch", "--quiet", "main");
  const branch = "story/SF-0001-greet-the-user";
  assert.notEqual(p.git("show", `${branch}:${STORY}`), readFileSync(join(p.dir, STORY), "utf8"));
  assert.equal(guardShell(p, `git checkout ${branch}`), null);
  assertAllowed(p, [`git switch ${branch}`, "git checkout -b story/x", "git checkout -"]);
  p.git("checkout", "--quiet", branch);
  assert.equal(p.git("branch", "--show-current").trim(), branch);
});

test("an agent can still read factory.config.json through the shell", (t) => {
  const p = project(t);
  assert.equal(guardShell(p, "cat factory.config.json"), null);
  assert.equal(guardShell(p, "Get-Content factory.config.json", "PowerShell"), null);
});

test("a configuration of the same name elsewhere can be changed through the shell", (t) => {
  const p = project(t);
  mkdirSync(join(p.dir, "templates"));
  p.write(join("templates", "factory.config.json"), "{}");
  assertAllowed(p, [
    "echo '[]' > templates/factory.config.json",
    "rm -rf templates",
    "cd templates && rm factory.config.json",
  ]);
});
