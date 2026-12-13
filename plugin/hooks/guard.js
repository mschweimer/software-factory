// Plain JavaScript like cli/factory.js, so that even a Node without TypeScript support gets here.
import { readFileSync } from "node:fs";
import { nodeProblem } from "../cli/node-version.js";
import { findRootOrNull } from "../cli/project-root.js";

const stdin = readFileSync(0, "utf8");
const root = findRootOrNull(process.env.CLAUDE_PROJECT_DIR || sessionDirectory(stdin));
if (root !== null) {
  const reason = await reasonToDeny(stdin, root);
  if (reason !== null) deny(reason);
}

/**
 * Fails closed: inside a factory project, a guard that cannot decide stops the call,
 * because an open gate would go unnoticed in an unattended run.
 * @param {string} stdin
 * @param {string} root
 * @returns {Promise<string | null>}
 */
async function reasonToDeny(stdin, root) {
  try {
    const problem = nodeProblem(process.versions.node);
    if (problem) return problem;
    const { guard, readHookInput } = await import("../cli/guard.ts");
    return guard(readHookInput(stdin), root);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return `The factory guard could not check this call and stops it: ${message}`;
  }
}

/**
 * Only where to look for the project; reasonToDeny rejects input it cannot read.
 * @param {string} stdin
 * @returns {string}
 */
function sessionDirectory(stdin) {
  try {
    return JSON.parse(stdin).cwd ?? process.cwd();
  } catch {
    return process.cwd();
  }
}

/** @param {string} reason */
function deny(reason) {
  const decision = {
    hookEventName: "PreToolUse",
    permissionDecision: "deny",
    permissionDecisionReason: reason,
  };
  console.log(JSON.stringify({ hookSpecificOutput: decision }));
}
