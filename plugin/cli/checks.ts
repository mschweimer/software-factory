import { spawnSync } from "node:child_process";
import type { Config } from "./config.ts";
import type { Problems } from "./gates.ts";

/** Runs the configured check commands in the project root; one problem per failure. */
export function runCheckCommands(config: Config, root: string): Problems {
  const entries = Object.entries(config.commands);
  if (entries.length === 0) {
    return ['No "commands" configured in factory.config.json (set one to null to switch it off)'];
  }
  const problems: Problems = [];
  for (const [name, command] of entries) {
    if (command === null) continue;
    const result = spawnSync(command, { cwd: root, shell: true, encoding: "utf8" });
    if (result.status === 0) continue;
    const tail = `${result.stdout ?? ""}${result.stderr ?? ""}`.trim().split("\n").slice(-20);
    problems.push(`Command "${name}" failed (${command}):\n    ${tail.join("\n    ")}`);
  }
  return problems;
}
