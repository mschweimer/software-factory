import { DEFAULTS, loadConfig } from "../config.ts";
import { currentBranch, implicitPushRefspecs, pushTarget } from "../git.ts";
import { CommandLineState, checkGates } from "./human-gates.ts";
import { type HookInput, textField } from "./input.ts";
import { shellCommands } from "./shell-commands.ts";
import { checkShellWrites } from "./shell-writes.ts";

/** Bash and PowerShell: the reason to deny the command line, or null to allow it. */
export function checkShellCommand(input: HookInput, root: string): string | null {
  const shell = input.tool_name === "PowerShell" ? "powershell" : "bash";
  const commands = shellCommands(textField(input.tool_input, "command"), shell, input.cwd);
  const repository = { currentBranch, pushTarget, implicitPushRefspecs };
  const line = new CommandLineState(baseBranchOf(root), repository);
  for (const command of commands) {
    const reason = checkGates(command, line) ?? checkShellWrites(command, root);
    if (reason !== null) return reason;
    line.follow(command);
  }
  return null;
}

/**
 * A broken configuration must not open the gates, so the guard then protects the
 * default base branch. The factory CLI itself reports the broken file.
 */
function baseBranchOf(root: string): string {
  try {
    return loadConfig(root).git.baseBranch;
  } catch {
    return DEFAULTS.git.baseBranch;
  }
}
