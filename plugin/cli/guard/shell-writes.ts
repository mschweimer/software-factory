import { existsSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import { CONFIG_DENIED, STORY_SHELL_DENIED } from "./messages.ts";
import { type Protection, protectionTouched, resolvePath } from "./paths.ts";
import type { ShellCommand } from "./shell-commands.ts";

/** The paths a command writes to; removals and moves also write everything below them. */
interface Written {
  paths: string[];
  withContents: boolean;
}

type Writer = (args: string[], cwd: string) => Written;

const NOTHING: Written = { paths: [], withContents: false };

const DENIALS: Record<Protection, string> = { config: CONFIG_DENIED, story: STORY_SHELL_DENIED };

const filesWritten: Writer = (args) => ({ paths: operands(args), withContents: false });
const pathsRemoved: Writer = (args) => ({ paths: operands(args), withContents: true });
const editedInPlace: Writer = (args, cwd) =>
  args.some((arg) => /^(-[a-zA-Z]*i|--in-place)/.test(arg)) ? filesWritten(args, cwd) : NOTHING;
const pathsRestored: Writer = (args, cwd) => {
  const stagedOnly =
    args.some((arg) => arg === "--staged" || arg === "-S") &&
    !args.some((arg) => arg === "--worktree" || arg === "-W");
  return stagedOnly ? NOTHING : pathsRemoved(args, cwd);
};
const copyTargets: Writer = (args, cwd) => ({ paths: copiedTo(args, cwd), withContents: false });

/** Programs and PowerShell cmdlets with their usual aliases, in lower case. */
const WRITERS = new Map<string, Writer>([
  ...named(filesWritten, "tee", "truncate", "touch", "set-content", "sc", "add-content", "ac"),
  ...named(filesWritten, "clear-content", "clc", "out-file", "tee-object", "new-item", "ni"),
  ...named(editedInPlace, "sed", "perl"),
  ...named(pathsRemoved, "rm", "rmdir", "unlink", "remove-item", "ri", "del", "erase", "rd"),
  ...named(pathsRemoved, "mv", "move", "move-item", "mi", "rename-item", "rni", "ren"),
  ...named(copyTargets, "cp", "install", "copy", "copy-item", "cpi"),
]);

const GIT_WRITERS = new Map<string, Writer>([
  ["rm", pathsRemoved],
  ["mv", pathsRemoved],
  ["checkout", pathsRemoved],
  ["restore", pathsRestored],
]);

/** Shell writes on story files and factory.config.json: the reason to deny, or null. */
export function checkShellWrites(command: ShellCommand, root: string): string | null {
  const writes = [{ paths: command.outputs, withContents: false }, writtenBy(command)];
  for (const { paths, withContents } of writes) {
    for (const path of paths) {
      const protection = protectionTouched(resolvePath(command.cwd, path), root, withContents);
      if (protection !== null) return DENIALS[protection];
    }
  }
  return null;
}

function writtenBy({ name, args, cwd }: ShellCommand): Written {
  if (name === "git") {
    const [subcommand = "", ...rest] = args;
    return GIT_WRITERS.get(subcommand)?.(rest, cwd) ?? NOTHING;
  }
  return WRITERS.get(name)?.(args, cwd) ?? NOTHING;
}

function named(writer: Writer, ...names: string[]): [string, Writer][] {
  return names.map((name) => [name, writer]);
}

/** Arguments that are no options; option values among them do no harm as paths. */
function operands(args: string[]): string[] {
  return args.filter((arg) => !arg.startsWith("-"));
}

/** The files a copy creates: in a target folder, one per source, named like the source. */
function copiedTo(args: string[], cwd: string): string[] {
  const option = args.findIndex((arg) => /^(-t|-destination)$/i.test(arg));
  const target = option === -1 ? operands(args).at(-1) : args[option + 1];
  if (target === undefined) return [];
  const sources = operands(args).filter((arg) => arg !== target);
  if (option === -1 && !isFolder(resolvePath(cwd, target))) return [target];
  return [target, ...sources.map((source) => join(target, basename(source)))];
}

function isFolder(path: string): boolean {
  return existsSync(path) && statSync(path).isDirectory();
}
