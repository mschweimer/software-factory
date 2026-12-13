import { checkFileChange } from "./guard/file-changes.ts";
import type { HookInput } from "./guard/input.ts";
import { checkShellCommand } from "./guard/shell.ts";

export { readHookInput } from "./guard/input.ts";

type Check = (input: HookInput, root: string) => string | null;

/** The tools that can pass a human gate or change what only the CLI or the human may change. */
const CHECKS = new Map<string, Check>([
  ["Edit", checkFileChange],
  ["MultiEdit", checkFileChange],
  ["Write", checkFileChange],
  ["Bash", checkShellCommand],
  ["PowerShell", checkShellCommand],
]);

/**
 * Decides on one tool call in the factory project at `root`.
 * @returns why the call is denied, or null to let it through
 */
export function guard(input: HookInput, root: string): string | null {
  return CHECKS.get(input.tool_name)?.(input, root) ?? null;
}
