import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isIdPrefix, Refusal } from "./model.ts";
import { CONFIG_FILE, findRootOrNull } from "./project-root.js";

export { CONFIG_FILE };

export interface Config {
  idPrefix: string;
  language: string;
  /** Command per check name. `null` switches a check off on purpose. */
  commands: Record<string, string | null>;
  limits: {
    reviewRetries: number;
    qaRetries: number;
    splitThresholdTokens: number;
    maxScenarios: number;
  };
  git: { branchPrefix: string; baseBranch: string };
  /** Extra criteria, judged by an agent and ticked in the story file. */
  definitionOfReady: string[];
  definitionOfDone: string[];
  /** Design rules for the code, each judged by the Reviewer in every review round. */
  principles: string[];
}

export const DEFAULTS: Config = {
  idPrefix: "SF",
  language: "en",
  commands: {},
  limits: { reviewRetries: 3, qaRetries: 3, splitThresholdTokens: 1_500_000, maxScenarios: 16 },
  git: { branchPrefix: "story/", baseBranch: "main" },
  definitionOfReady: [],
  definitionOfDone: [],
  principles: [],
};

/** Walks up from `cwd` to the directory holding factory.config.json. */
export function findRoot(cwd: string): string {
  const root = findRootOrNull(cwd);
  if (root === null) {
    throw new Refusal(`No ${CONFIG_FILE} found. Run "factory init" in the project root first.`);
  }
  return root;
}

export function loadConfig(root: string): Config {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(join(root, CONFIG_FILE), "utf8").replace(/^\uFEFF/, ""));
  } catch (error) {
    throw new Refusal(`${CONFIG_FILE} is not valid JSON: ${(error as Error).message}`);
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new Refusal(`${CONFIG_FILE} must contain a JSON object`);
  }
  return parseConfig(raw as Record<string, unknown>);
}

export function parseConfig(raw: Record<string, unknown>): Config {
  const problems = Object.keys(raw)
    .filter((key) => !(key in DEFAULTS))
    .map((key) => `unknown key "${key}"`);
  const config = withDefaults(raw, problems);
  problems.push(...invalidValues(config));
  if (problems.length > 0) throw new Refusal(`${CONFIG_FILE}: ${problems.join("; ")}`);
  return config;
}

/** Fills in the defaults; values of the wrong shape are reported and replaced by them. */
function withDefaults(raw: Record<string, unknown>, problems: string[]): Config {
  const section = <K extends "limits" | "git" | "commands">(key: K): Config[K] => {
    const value = raw[key] ?? {};
    if (typeof value !== "object" || Array.isArray(value)) {
      problems.push(`"${key}" must be an object`);
      return DEFAULTS[key];
    }
    return { ...DEFAULTS[key], ...value } as Config[K];
  };
  const list = (key: "definitionOfReady" | "definitionOfDone" | "principles"): string[] => {
    const value = raw[key] ?? [];
    if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
      problems.push(`"${key}" must be a list of strings`);
      return [];
    }
    return value;
  };
  const text = (key: "idPrefix" | "language"): string => String(raw[key] ?? DEFAULTS[key]);

  return {
    idPrefix: text("idPrefix"),
    language: text("language"),
    commands: section("commands"),
    limits: section("limits"),
    git: section("git"),
    definitionOfReady: list("definitionOfReady"),
    definitionOfDone: list("definitionOfDone"),
    principles: list("principles"),
  };
}

function invalidValues(config: Config): string[] {
  const problems: string[] = [];
  if (!isIdPrefix(config.idPrefix)) {
    problems.push(`"idPrefix" must be upper-case letters and digits, e.g. SF`);
  }
  for (const [name, value] of Object.entries(config.limits)) {
    if (!(name in DEFAULTS.limits)) problems.push(`unknown key "limits.${name}"`);
    else if (!Number.isInteger(value) || value < 0) {
      problems.push(`"limits.${name}" must be a whole number`);
    }
  }
  for (const [name, value] of Object.entries(config.git)) {
    if (!(name in DEFAULTS.git)) problems.push(`unknown key "git.${name}"`);
    else if (typeof value !== "string" || value === "") {
      problems.push(`"git.${name}" must be a string`);
    }
  }
  for (const [name, value] of Object.entries(config.commands)) {
    if (value !== null && (typeof value !== "string" || value === "")) {
      problems.push(`"commands.${name}" must be a command, or null to switch it off`);
    }
  }
  return problems;
}
