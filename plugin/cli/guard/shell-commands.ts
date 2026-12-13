import { type Segment, type Shell, splitCommandLine } from "./command-line.ts";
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

export function shellCommands(line: string, shell: Shell, cwd: string): ShellCommand[] {
  let directory = cwd;
  return splitCommandLine(line, shell).map((segment) => {
    const command = commandOf(segment, directory);
    const target = command.args[0];
    if (command.name === "cd" && target !== undefined) directory = resolvePath(directory, target);
    return command;
  });
}

function commandOf(segment: Segment, cwd: string): ShellCommand {
  const start = segment.words.findIndex((word) => !isPrefix(word));
  const [program = "", ...args] = start === -1 ? [] : segment.words.slice(start);
  const command = { name: programName(program), args, outputs: segment.outputs, cwd };
  return command.name === "git" ? withoutGitOptions(command) : command;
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
    const option = command.args[at];
    const value = command.args[at + 1] ?? "";
    if (option === "-C") cwd = resolvePath(cwd, value);
    at += option === "-C" || option === "-c" ? 2 : 1;
  }
  return { ...command, args: command.args.slice(at), cwd };
}
