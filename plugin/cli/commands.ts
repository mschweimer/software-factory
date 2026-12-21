import type { Handler } from "./commands/context.ts";
import { basePushed, check, expect } from "./commands/guards.ts";
import { init } from "./commands/setup.ts";
import { create, list, save, set, show } from "./commands/stories.ts";
import { approve, start, sync, transition } from "./commands/workflow.ts";
import { findRoot, loadConfig } from "./config.ts";
import { Refusal, TYPES } from "./model.ts";

const USAGE = `Usage: factory <command>

  init [--prefix SF]                  Set up backlog and config in the current directory
  new --type <type> --title <title>   Create a draft story (${TYPES.join(", ")})
  list [--status <status>]... [--type <type>]... [--json]
                                      Show the backlog, filtered by status and type
  show <id>                           Story details as JSON
  expect <id> <state>...              Fail unless the story is in one of the states
  set <id> <field> <value>            Set forecast_tokens, priority or pr
  check <id> dor|dod                  Check Definition of Ready or Definition of Done
  transition <id> <state> --by <role> [--note <text>]
                                      Move the story and commit its file
  approve <id>                        Human approval; only through /factory:approve
  start <id>                          Create the story branch, begin planning and commit
                                      the story file there
  base-pushed                         Fail when the base branch has unpushed commits
  save <id> [--message <text>]        Commit the story file
  sync                                Mark merged stories as done
`;

/** The commands that work inside a project, which `init` sets up. */
const HANDLERS: Record<string, Handler> = {
  new: create,
  list,
  show,
  expect,
  set,
  check,
  transition,
  approve,
  start,
  "base-pushed": basePushed,
  save,
  sync,
};

/** Runs one command and returns what to print. Throws Refusal when it is not allowed. */
export function run(argv: string[], cwd: string): string {
  const [command, ...rest] = argv;
  if (!command || command === "help" || command === "--help") return USAGE;
  if (command === "init") return init(rest, cwd);

  const handler = HANDLERS[command];
  if (!handler) throw new Refusal(`Unknown command "${command}"\n\n${USAGE}`);
  const root = findRoot(cwd);
  return handler(rest, { root, config: loadConfig(root) });
}
