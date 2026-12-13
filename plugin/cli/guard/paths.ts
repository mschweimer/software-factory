import { isAbsolute, join, relative, resolve, sep } from "node:path";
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

/** True when `path` is `dir` itself or lies below it. */
export function isWithin(path: string, dir: string): boolean {
  const way = relative(comparable(dir), comparable(path));
  return way === "" || !(way === ".." || way.startsWith(`..${sep}`) || isAbsolute(way));
}

/** Windows paths differ in case and separators but name the same file. */
function comparable(path: string): string {
  const full = resolve(path);
  return WINDOWS ? full.toLowerCase() : full;
}
