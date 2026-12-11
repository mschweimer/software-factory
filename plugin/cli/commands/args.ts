import { parseArgs } from "node:util";
import { Refusal } from "../model.ts";

type OptionSpec = Record<
  string,
  { type: "string" | "boolean"; short?: string; multiple?: boolean }
>;

/** Parses `--name value` options and positionals; unknown options are refused. */
export function parseOptions<T extends OptionSpec>(args: string[], spec: T) {
  try {
    return parseArgs({ args, options: spec, allowPositionals: true });
  } catch (error) {
    throw new Refusal((error as Error).message);
  }
}

export function required(value: string | undefined, name: string): string {
  if (!value) throw new Refusal(`Missing ${name}`);
  return value;
}

/** Checks every value of an option, also an empty one. Undefined when the option is not given. */
export function oneOf<T extends string>(
  option: string,
  values: string[] | undefined,
  allowed: readonly T[],
): readonly string[] | undefined {
  for (const value of values ?? []) {
    if (!allowed.includes(value as T)) {
      throw new Refusal(`${option} must be one of ${allowed.join(", ")}, not "${value}"`);
    }
  }
  return values;
}
