import { type Shell, splitCommandLine } from "./command-line.ts";
import { resolvePath } from "./paths.ts";

/** A simple command as the guard judges it. */
export interface ShellCommand {
  /** The program in lower case, without folder and ".exe": "git", "remove-item". */
  name: string;
  /** For git, the arguments start with the subcommand; its global options are gone. */
  args: string[];
  outputs: string[];
  /** The directory the command runs in, after any "cd" or "git -C" before it. */
  cwd: string;
}

/** Words in front of the program that only change how it runs. */
const PREFIXES = new Set([
  "!",
  "{",
  "if",
  "then",
  "elif",
  "else",
  "while",
  "until",
  "do",
  "time",
  "command",
  "exec",
  "sudo",
  "nohup",
  "env",
]);

/** Bash, PowerShell and their aliases for changing the working directory, in lower case. */
const DIRECTORY_CHANGES = new Set(["cd", "chdir", "pushd", "set-location", "sl"]);

/** Git's global options that take their value as the next word. */
const GIT_OPTIONS_WITH_VALUE = new Set([
  "-C",
  "-c",
  "--git-dir",
  "--work-tree",
  "--namespace",
  "--config-env",
  "--attr-source",
]);

export function shellCommands(line: string, shell: Shell, cwd: string): ShellCommand[] {
  let directory = cwd;
  return splitCommandLine(line, shell).map((segment) => {
    const words = shell === "powershell" ? segment.words.flatMap(parameterAndValue) : segment.words;
    const command = commandOf(words, segment.outputs, directory);
    directory = directoryChangedBy(command) ?? directory;
    return command;
  });
}

/**
 * PowerShell also takes "-Path:file"; the guard reads it like "-Path file". Only the path
 * parameters are split, so that a switch such as "-Force:$true" never counts as a path.
 */
function parameterAndValue(word: string): string[] {
  const joined = /^(-(?:Path|LiteralPath|FilePath|Destination)):(.+)$/i.exec(word);
  return joined ? [joined[1] as string, joined[2] as string] : [word];
}

function commandOf(words: string[], outputs: string[], cwd: string): ShellCommand {
  const start = words.findIndex((word) => !isPrefix(word));
  const [program = "", ...args] = start === -1 ? [] : words.slice(start);
  const command = { name: programName(program), args, outputs, cwd };
  return command.name === "git" ? withoutGitOptions(command) : command;
}

/** The directory a "cd" or the like moves the rest of the line to; "git -C" moves only git. */
function directoryChangedBy({ name, args, cwd }: ShellCommand): string | null {
  const target = args.find((arg) => !arg.startsWith("-"));
  return DIRECTORY_CHANGES.has(name) && target !== undefined ? resolvePath(cwd, target) : null;
}

function isPrefix(word: string): boolean {
  return PREFIXES.has(word) || /^[A-Za-z_][A-Za-z0-9_]*=/.test(word);
}

export function programName(program: string): string {
  const file = program.split(/[\\/]/).at(-1) ?? "";
  return file.toLowerCase().replace(/\.exe$/, "");
}

/** Takes "-C <dir>" into the directory and drops git's other global options. */
function withoutGitOptions(command: ShellCommand): ShellCommand {
  let { cwd } = command;
  let at = 0;
  while (at < command.args.length && command.args[at]?.startsWith("-")) {
    const option = command.args[at] as string;
    if (option === "-C") cwd = resolvePath(cwd, command.args[at + 1] ?? "");
    at += GIT_OPTIONS_WITH_VALUE.has(option) ? 2 : 1;
  }
  return { ...command, args: command.args.slice(at), cwd };
}
