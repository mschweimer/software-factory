/** What Claude Code passes to a PreToolUse hook, as far as the guard reads it. */
export interface HookInput {
  tool_name: string;
  tool_input: Record<string, unknown>;
  /** The directory the tool works in. */
  cwd: string;
}

export function readHookInput(json: string): HookInput {
  const input: unknown = JSON.parse(json);
  if (
    !isRecord(input) ||
    typeof input.tool_name !== "string" ||
    !isRecord(input.tool_input) ||
    typeof input.cwd !== "string"
  ) {
    throw new Error("the hook input lacks tool_name, tool_input or cwd");
  }
  return { tool_name: input.tool_name, tool_input: input.tool_input, cwd: input.cwd };
}

export function textField(fields: Record<string, unknown>, name: string): string {
  const value = fields[name];
  if (typeof value !== "string") throw new Error(`the tool input has no text "${name}"`);
  return value;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
