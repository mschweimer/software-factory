import { APPROVAL_DENIED, baseBranchDenied, MERGE_DENIED } from "./messages.ts";
import { programName, type ShellCommand } from "./shell-commands.ts";

/** The git queries the gates need, so that the rules themselves do not run git. */
export interface Repository {
  currentBranch(cwd: string): string;
  /** The remote branch a plain "git push" of `branch` updates, or null when unknown. */
  pushTarget(cwd: string, branch: string): string | null;
  /** What a plain "git push" sends from `branch` instead of it alone; empty for just it. */
  implicitPushRefspecs(cwd: string, branch: string, remote: string | null): string[];
}

/** What the gates know while they go through the commands of one line. */
export class CommandLineState {
  readonly baseBranch: string;
  private readonly repository: Repository;
  private switchedTo: string | null = null;

  constructor(baseBranch: string, repository: Repository) {
    this.baseBranch = baseBranch;
    this.repository = repository;
  }

  /** The checked-out branch, or the one an earlier command of the line switches to. */
  branch(cwd: string): string {
    return this.switchedTo ?? this.repository.currentBranch(cwd);
  }

  /** Without a known push target, git pushes a branch to the one of the same name. */
  pushTarget(cwd: string, branch: string): string {
    return this.repository.pushTarget(cwd, branch) ?? branch;
  }

  implicitPushRefspecs(cwd: string, remote: string | null): string[] {
    return this.repository.implicitPushRefspecs(cwd, this.branch(cwd), remote);
  }

  follow(command: ShellCommand): void {
    this.switchedTo = branchSwitchedTo(command) ?? this.switchedTo;
  }
}

type GitGate = (args: string[], cwd: string, line: CommandLineState) => boolean;

const GIT_GATES = new Map<string, GitGate>([
  ["push", pushesBaseBranch],
  ["merge", mergesIntoBaseBranch],
  ["pull", pullsIntoBaseBranch],
]);

const PUSH_EVERYTHING = new Set(["--all", "--mirror", "--branches"]);
const PUSH_OPTIONS_WITH_VALUE = new Set(["-o", "--push-option", "--repo", "--receive-pack"]);
const MERGE_CONTROLS = new Set(["--abort", "--continue", "--quit"]);
const BRANCH_CREATION = new Set(["-b", "-B", "-c", "-C", "--create", "--force-create", "--orphan"]);

/** The human gates: approving a story, merging a pull request, changing the base branch. */
export function checkGates(command: ShellCommand, line: CommandLineState): string | null {
  if (isApproval(command)) return APPROVAL_DENIED;
  if (command.name === "gh" && isPullRequestMerge(command.args)) return MERGE_DENIED;
  if (command.name === "git" && changesBaseBranch(command, line)) {
    return baseBranchDenied(line.baseBranch);
  }
  return null;
}

function isApproval(command: ShellCommand): boolean {
  return factoryArguments(command)?.find((arg) => !arg.startsWith("-")) === "approve";
}

/** The arguments of a call of the factory CLI, or null for any other command. */
function factoryArguments({ name, args }: ShellCommand): string[] | null {
  if (name === "factory.js") return args;
  if (name !== "node") return null;
  const script = args.findIndex((arg) => !arg.startsWith("-"));
  if (script === -1 || programName(args[script] as string) !== "factory.js") return null;
  return args.slice(script + 1);
}

function isPullRequestMerge(args: string[]): boolean {
  return args.some((arg, at) => arg === "pr" && args[at + 1] === "merge");
}

function changesBaseBranch({ args, cwd }: ShellCommand, line: CommandLineState): boolean {
  const [subcommand = "", ...rest] = args;
  return GIT_GATES.get(subcommand)?.(rest, cwd, line) ?? false;
}

function pushesBaseBranch(args: string[], cwd: string, line: CommandLineState): boolean {
  if (args.some((arg) => PUSH_EVERYTHING.has(arg))) return true;
  const [remote = null, ...named] = positionals(args, PUSH_OPTIONS_WITH_VALUE);
  const refspecs = named.length > 0 ? named : line.implicitPushRefspecs(cwd, remote);
  if (refspecs.length === 0) return line.pushTarget(cwd, line.branch(cwd)) === line.baseBranch;
  return refspecs.some((refspec) => updatesBaseBranch(refspec, cwd, line));
}

/** ":" pushes every branch that has one of the same name on the remote, the base branch too. */
function updatesBaseBranch(refspec: string, cwd: string, line: CommandLineState): boolean {
  if (/^\+?:$/.test(refspec)) return true;
  return matchesBranch(
    destinationOf(refspec, () => line.branch(cwd)),
    line.baseBranch,
  );
}

/** A refspec destination names one branch or, with one "*", a pattern of branches. */
function matchesBranch(destination: string, branch: string): boolean {
  const [prefix = "", suffix] = destination.split("*");
  if (suffix === undefined) return destination === branch;
  const fits = branch.length >= prefix.length + suffix.length;
  return fits && branch.startsWith(prefix) && branch.endsWith(suffix);
}

function mergesIntoBaseBranch(args: string[], cwd: string, line: CommandLineState): boolean {
  if (args.some((arg) => MERGE_CONTROLS.has(arg))) return false;
  return line.branch(cwd) === line.baseBranch;
}

/** Pulling the base branch into itself only updates it; pulling another branch merges. */
function pullsIntoBaseBranch(args: string[], cwd: string, line: CommandLineState): boolean {
  const [, ...refspecs] = positionals(args, new Set());
  const merged = refspecs.map((refspec) => branchName(refspec.split(":")[0] as string));
  return (
    merged.some((branch) => branch !== line.baseBranch) && line.branch(cwd) === line.baseBranch
  );
}

/** The branch a push refspec such as "+HEAD:refs/heads/main" updates on the remote. */
function destinationOf(refspec: string, currentBranch: () => string): string {
  const colon = refspec.indexOf(":");
  const destination = branchName(colon === -1 ? refspec : refspec.slice(colon + 1));
  return destination === "HEAD" || destination === "@" ? currentBranch() : destination;
}

function branchName(ref: string): string {
  return ref.replace(/^\+/, "").replace(/^refs\/heads\//, "");
}

function positionals(args: string[], optionsWithValue: Set<string>): string[] {
  const found: string[] = [];
  for (let at = 0; at < args.length; at++) {
    const arg = args[at] as string;
    if (optionsWithValue.has(arg)) at++;
    else if (!arg.startsWith("-")) found.push(arg);
  }
  return found;
}

/** The branch that "git checkout" or "git switch" moves to, or null when it moves nowhere. */
function branchSwitchedTo({ name, args }: ShellCommand): string | null {
  const [subcommand, ...rest] = args;
  if (name !== "git" || (subcommand !== "checkout" && subcommand !== "switch")) return null;
  if (rest.includes("--")) return null;
  const creation = rest.findIndex((arg) => BRANCH_CREATION.has(arg));
  if (creation !== -1) return rest[creation + 1] ?? null;
  return rest.find((arg) => !arg.startsWith("-")) ?? null;
}
