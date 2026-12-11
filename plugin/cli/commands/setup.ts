import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { STORIES_DIR } from "../backlog.ts";
import { CONFIG_FILE } from "../config.ts";
import { isIdPrefix, Refusal } from "../model.ts";
import { parseOptions } from "./args.ts";
import { readTemplate } from "./templates.ts";

/** `factory init`: creates what is missing and leaves everything that exists alone. */
export function init(args: string[], cwd: string): string {
  const { values } = parseOptions(args, { prefix: { type: "string" } });
  const prefix = values.prefix ?? "SF";
  if (!isIdPrefix(prefix)) {
    throw new Refusal("--prefix must be upper-case letters and digits, e.g. SF");
  }
  return [createConfig(cwd, prefix), createBacklog(cwd)].filter(Boolean).join("\n");
}

function createConfig(cwd: string, prefix: string): string {
  const file = join(cwd, CONFIG_FILE);
  if (existsSync(file)) return `${CONFIG_FILE} already exists, left unchanged`;
  const config = { ...JSON.parse(readTemplate(CONFIG_FILE)), idPrefix: prefix };
  writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`);
  return `Created ${CONFIG_FILE}: set the test, lint and typecheck commands there`;
}

function createBacklog(cwd: string): string {
  if (existsSync(join(cwd, STORIES_DIR))) return "";
  mkdirSync(join(cwd, STORIES_DIR), { recursive: true });
  writeFileSync(join(cwd, "backlog", "README.md"), readTemplate("backlog-readme.md"));
  return "Created backlog/";
}
