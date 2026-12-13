import { existsSync, readdirSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { STORIES_DIR } from "../backlog.ts";
import { CONFIG_FILE } from "../config.ts";

/** What a protected path belongs to: the project's configuration or a story file. */
export type Protection = "config" | "story";

const WINDOWS = process.platform === "win32";

/** Resolves a path as a tool or shell gives it, including Git Bash drives such as /f/repos. */
export function resolvePath(cwd: string, path: string): string {
  return resolve(cwd, WINDOWS ? path.replace(/^\/([a-zA-Z])(?=\/|$)/, "$1:") : path);
}

/** Whether `path` is the project's factory.config.json or lies in its story folder. */
export function protectionOf(path: string, root: string): Protection | null {
  if (comparable(path) === comparable(join(root, CONFIG_FILE))) return "config";
  if (isWithin(path, join(root, STORIES_DIR))) return "story";
  return null;
}

/**
 * The protection of what a shell command touches when it writes to `path`, which may hold
 * wildcards. Removing or moving (`withContents`) also touches everything below a folder.
 */
export function protectionTouched(
  path: string,
  root: string,
  withContents: boolean,
): Protection | null {
  const direct = protectionOf(path, root) ?? (withContents ? protectionInside(path, root) : null);
  if (direct !== null || !/[*?[]/.test(path)) return direct;
  return protectionMatched(path, root, withContents);
}

function protectionInside(dir: string, root: string): Protection | null {
  if (isWithin(join(root, CONFIG_FILE), dir)) return "config";
  if (isWithin(join(root, STORIES_DIR), dir)) return "story";
  return null;
}

/** The protection of an existing protected file that the wildcard pattern matches. */
function protectionMatched(
  pattern: string,
  root: string,
  withContents: boolean,
): Protection | null {
  const matches = wildcardMatcher(pattern);
  for (const file of protectedFiles(root)) {
    const candidates = withContents ? [file, ...ancestorsOf(file)] : [file];
    if (candidates.some(matches)) return protectionOf(file, root);
  }
  return null;
}

function protectedFiles(root: string): string[] {
  const stories = join(root, STORIES_DIR);
  const names = existsSync(stories) ? readdirSync(stories) : [];
  return [join(root, CONFIG_FILE), ...names.map((name) => join(stories, name))];
}

function ancestorsOf(path: string): string[] {
  const ancestors: string[] = [];
  for (let dir = dirname(path); ; dir = dirname(dir)) {
    ancestors.push(dir);
    if (dirname(dir) === dir) return ancestors;
  }
}

/** Shell wildcards: "*" and "?" within one path segment, "[...]" for one character. */
function wildcardMatcher(pattern: string): (path: string) => boolean {
  const source = comparable(pattern)
    .split(/(\*|\?|\[[^\]]*\])/)
    .map((part, at) => {
      if (at % 2 === 0) return part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return part === "*" ? "[^\\\\/]*" : "[^\\\\/]";
    })
    .join("");
  const expression = new RegExp(`^${source}$`);
  return (path) => expression.test(comparable(path));
}

/** True when `path` is `dir` itself or lies below it. */
function isWithin(path: string, dir: string): boolean {
  const way = relative(comparable(dir), comparable(path));
  return way === "" || !(way === ".." || way.startsWith(`..${sep}`) || isAbsolute(way));
}

/** Windows paths differ in case and separators but name the same file. */
function comparable(path: string): string {
  const full = resolve(path);
  return WINDOWS ? full.toLowerCase() : full;
}
