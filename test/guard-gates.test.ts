import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type TestContext, test } from "node:test";
import { APPROVAL_DENIED, baseBranchDenied, MERGE_DENIED } from "../plugin/cli/guard/messages.ts";
import { guardShell, makeReady, NODE, type Project, project, startStory } from "./helpers.ts";

const BASE_DENIED = baseBranchDenied("main");
const CLI = "C:/Users/me/.claude/plugins/cache/factory/cli/factory.js";

/** Adds a bare repository as "origin". */
function withRemote(t: TestContext, p: Project): void {
  const remote = mkdtempSync(join(tmpdir(), "remote-"));
  t.after(() => rmSync(remote, { recursive: true, force: true }));
  execFileSync("git", ["init", "--bare", "--quiet", remote]);
  p.git("remote", "add", "origin", remote);
}

test("an agent cannot approve a story through the shell", (t) => {
  const p = project(t);
  makeReady(p);
  p.force("awaiting-approval");
  assert.equal(guardShell(p, `node "${CLI}" approve SF-0001`), APPROVAL_DENIED);
  assert.equal(
    guardShell(p, `cd /tmp && node --no-warnings ${CLI} approve 1 2>&1`),
    APPROVAL_DENIED,
  );
  const windowsCli = CLI.replaceAll("/", "\\");
  assert.equal(
    guardShell(p, `& node "${windowsCli}" approve SF-0001`, "PowerShell"),
    APPROVAL_DENIED,
  );
  assert.equal(guardShell(p, `echo ok; ${CLI} approve 1`), APPROVAL_DENIED);
  assert.equal(p.story().meta.status, "awaiting-approval");
  assert.match(APPROVAL_DENIED, /only the human approves.*\/factory:approve/i);
});

test("other factory commands and text that mentions approve are allowed", (t) => {
  const p = project(t);
  assert.equal(
    guardShell(p, `node "${CLI}" transition 1 refinement --by PO --note "approve"`),
    null,
  );
  assert.equal(guardShell(p, `node "${CLI}" start 1`), null);
  assert.equal(guardShell(p, 'echo "factory.js approve"'), null);
  assert.equal(guardShell(p, "node -e \"console.log('approve')\""), null);
});

test("the human still approves through the CLI that /factory:approve runs", (t) => {
  const p = project(t);
  makeReady(p);
  p.force("awaiting-approval");
  p.factory("approve", "SF-0001");
  assert.equal(p.story().meta.status, "ready");
});

test("an agent cannot merge a pull request", (t) => {
  const p = project(t);
  assert.equal(guardShell(p, "gh pr merge 12 --squash"), MERGE_DENIED);
  assert.equal(guardShell(p, "gh pr merge"), MERGE_DENIED);
  assert.match(MERGE_DENIED, /merging a pull request is the human's decision/i);
  assert.equal(guardShell(p, "gh pr view 12 && gh pr create --fill"), null);
});

test("an agent cannot push the base branch by name", (t) => {
  const p = project(t);
  startStory(p);
  for (const push of [
    "git push origin main",
    "git push origin HEAD:main",
    "git push origin +main",
    "git push origin story/x:refs/heads/main",
    "git push origin :main",
    "git push --delete origin main",
    "git push -o ci.skip origin main",
    "git push --all",
    "git push --mirror origin",
    "git -C . -c push.default=simple push origin main",
    "git --git-dir .git --work-tree . push origin main",
    "echo $'it\\'s' && git push origin main",
  ]) {
    assert.equal(guardShell(p, push), BASE_DENIED, push);
  }
  assert.equal(guardShell(p, "git push origin main", "PowerShell"), BASE_DENIED);
  assert.match(BASE_DENIED, /only the human pushes "main".*own terminal/i);
});

test("a push of HEAD is judged by the branch that is checked out", (t) => {
  const p = project(t);
  assert.equal(guardShell(p, "git push origin HEAD"), BASE_DENIED);
  startStory(p);
  assert.equal(guardShell(p, "git push origin HEAD"), null);
  assert.equal(guardShell(p, "git checkout main && git push origin HEAD"), BASE_DENIED);
});

test("an agent cannot push the base branch implicitly", (t) => {
  const p = project(t);
  assert.equal(guardShell(p, "git push"), BASE_DENIED, "without upstream");
  withRemote(t, p);
  p.git("push", "--quiet", "--set-upstream", "origin", "main");
  assert.equal(guardShell(p, "git push"), BASE_DENIED, "with upstream");
  assert.equal(guardShell(p, "git push origin"), BASE_DENIED);
  assert.equal(guardShell(p, "git push --force-with-lease"), BASE_DENIED);
});

test("a story branch whose push goes to the base branch is guarded", (t) => {
  const p = project(t);
  withRemote(t, p);
  p.git("push", "--quiet", "--set-upstream", "origin", "main");
  startStory(p);
  p.git("branch", "--quiet", "--set-upstream-to=origin/main");
  p.git("config", "push.default", "upstream");
  assert.equal(guardShell(p, "git push"), BASE_DENIED);
});

test("a plain push that sends every matching branch is guarded", (t) => {
  const p = project(t);
  withRemote(t, p);
  p.git("push", "--quiet", "origin", "main");
  startStory(p);
  p.git("config", "push.default", "matching");
  assert.equal(guardShell(p, "git push"), BASE_DENIED);
  assert.equal(guardShell(p, "git push origin"), BASE_DENIED);
  assert.equal(guardShell(p, "git push origin :"), BASE_DENIED);
  assert.equal(guardShell(p, "git push origin HEAD"), null, "a named refspec wins");
});

test("a plain push is judged by the push refspecs of its remote", (t) => {
  const p = project(t);
  withRemote(t, p);
  startStory(p);
  p.git("config", "remote.origin.push", "refs/heads/story/*:refs/heads/story/*");
  assert.equal(guardShell(p, "git push"), null);
  p.git("config", "--add", "remote.origin.push", "refs/heads/*:refs/heads/*");
  assert.equal(guardShell(p, "git push"), BASE_DENIED);
  assert.equal(guardShell(p, "git push origin"), BASE_DENIED);
  p.git("remote", "add", "mirror", p.dir);
  assert.equal(guardShell(p, "git push mirror"), null, "the refspecs of another remote");
  assert.equal(guardShell(p, "git push origin 'refs/heads/m*:refs/heads/m*'"), BASE_DENIED);
});

test("an agent cannot merge into the base branch", (t) => {
  const p = project(t);
  startStory(p);
  const branch = "story/SF-0001-greet-the-user";
  assert.equal(guardShell(p, `git checkout main && git merge ${branch}`), BASE_DENIED);
  assert.equal(guardShell(p, `git switch main; git pull origin ${branch}`), BASE_DENIED);
  assert.equal(guardShell(p, "git merge main"), null, "the base branch into a story branch");
  p.git("switch", "--quiet", "main");
  const head = p.git("rev-parse", "HEAD");
  assert.equal(guardShell(p, `git merge --no-ff ${branch}`), BASE_DENIED);
  assert.equal(guardShell(p, "git merge --abort"), null);
  assert.equal(guardShell(p, "git pull && git pull origin main"), null);
  assert.equal(guardShell(p, `git checkout -b feature && git merge ${branch}`), null);
  assert.equal(p.git("rev-parse", "HEAD"), head);
});

test("an agent can still push a story branch", (t) => {
  const p = project(t);
  withRemote(t, p);
  startStory(p);
  const push = "git push --set-upstream origin story/SF-0001-greet-the-user";
  assert.equal(guardShell(p, push), null);
  p.git("push", "--quiet", "--set-upstream", "origin", "story/SF-0001-greet-the-user");
  assert.equal(guardShell(p, "git push"), null);
  assert.match(p.git("ls-remote", "origin"), /refs\/heads\/story\/SF-0001-greet-the-user/);
});

test("the configured base branch is guarded", (t) => {
  const p = project(t);
  p.write("factory.config.json", JSON.stringify({ ...NODE, git: { baseBranch: "develop" } }));
  assert.equal(guardShell(p, "git push origin develop"), baseBranchDenied("develop"));
  assert.equal(guardShell(p, "git push origin main"), null);
});

test("a broken configuration still guards the default base branch", (t) => {
  const p = project(t);
  p.write("factory.config.json", "{ broken");
  assert.equal(guardShell(p, "git push origin main"), BASE_DENIED);
});

test("commit messages that mention a gate are data", (t) => {
  const p = project(t);
  startStory(p);
  const heredoc = [
    "git commit -m \"$(cat <<'EOF'",
    "docs: say why we never run git push origin main",
    "",
    'Also not "gh pr merge" or factory.js approve; nor git merge x.',
    "EOF",
    ')"',
  ].join("\n");
  assert.equal(guardShell(p, heredoc), null);
  const hereString = "git commit -m @'\ngit push origin main\n'@";
  assert.equal(guardShell(p, hereString, "PowerShell"), null);
  assert.equal(guardShell(p, "git log --oneline # then git push origin main"), null);
});
