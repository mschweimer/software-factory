import { execFileSync } from "node:child_process";
import { Refusal } from "./model.ts";

export function git(cwd: string, ...args: string[]): string {
  try {
    return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  } catch (error) {
    const stderr = (error as { stderr?: string }).stderr?.trim();
    throw new Refusal(`git ${args[0]} failed: ${stderr || (error as Error).message}`);
  }
}

function tryGit(cwd: string, ...args: string[]): string | null {
  try {
    return git(cwd, ...args);
  } catch {
    return null;
  }
}

export function currentBranch(cwd: string): string {
  return git(cwd, "branch", "--show-current").trim();
}

/**
 * The remote branch that a plain "git push" of `branch` updates, as push.default and the
 * upstream decide, or null when git does not know one.
 */
export function pushTarget(cwd: string, branch: string): string | null {
  const format = "--format=%(push:remotename) %(push)";
  const [remote, ref = ""] = git(cwd, "for-each-ref", format, `refs/heads/${branch}`)
    .trim()
    .split(" ");
  const prefix = `refs/remotes/${remote}/`;
  return remote && ref.startsWith(prefix) ? ref.slice(prefix.length) : null;
}

/**
 * The refspecs that "git push" or "git push <remote>" sends from `branch` instead of that
 * branch alone: the remote's configured push refspecs, or ":" (every branch of the same
 * name) under push.default=matching. Empty when git pushes only the branch.
 */
export function implicitPushRefspecs(cwd: string, branch: string, remote: string | null): string[] {
  const name = remote ?? pushRemote(cwd, branch);
  const configured = tryGit(cwd, "config", "--get-all", `remote.${name}.push`);
  if (configured !== null) return configured.split("\n").filter(Boolean);
  return tryGit(cwd, "config", "push.default")?.trim() === "matching" ? [":"] : [];
}

/** Git falls back to "origin" when no configuration names the remote to push to. */
function pushRemote(cwd: string, branch: string): string {
  const format = "--format=%(push:remotename)";
  const [remote] = git(cwd, "for-each-ref", format, `refs/heads/${branch}`).split("\n");
  return remote?.trim() || "origin";
}

export function branchExists(cwd: string, branch: string): boolean {
  return tryGit(cwd, "rev-parse", "--verify", "--quiet", `refs/heads/${branch}`) !== null;
}

export function branchesWithPrefix(cwd: string, prefix: string): string[] {
  const out = tryGit(cwd, "for-each-ref", "--format=%(refname:short)", `refs/heads/${prefix}`);
  return out?.split("\n").filter(Boolean) ?? [];
}

/** File content on another branch; `path` is relative to `cwd`. */
export function showFile(cwd: string, branch: string, path: string): string | null {
  return tryGit(cwd, "show", `${branch}:./${path.replaceAll("\\", "/")}`);
}

/** Uncommitted changes outside backlog/, as git status lines. */
export function changesOutsideBacklog(cwd: string): string[] {
  return git(cwd, "status", "--porcelain", "--untracked-files=all", "--", ".", ":(exclude)backlog")
    .split("\n")
    .filter(Boolean);
}

export function isModified(cwd: string, file: string): boolean {
  return git(cwd, "status", "--porcelain", "--", file).trim() !== "";
}

/** Commits this one file and nothing else that is staged. */
export function commitFile(cwd: string, file: string, message: string): void {
  git(cwd, "add", "--", file);
  git(cwd, "commit", "--quiet", "-m", message, "--", file);
}

/** Commits on `branch` that are not on its remote counterpart; null without a remote branch. */
export function unpushedCommits(cwd: string, branch: string): number | null {
  const count = tryGit(cwd, "rev-list", "--count", `refs/remotes/origin/${branch}..${branch}`);
  return count === null ? null : Number(count);
}
