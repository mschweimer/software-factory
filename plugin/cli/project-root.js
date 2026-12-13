// Plain JavaScript, so that the hook can find a factory project even on a Node it refuses.
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";

export const CONFIG_FILE = "factory.config.json";

/**
 * Walks up from `start` to the directory holding factory.config.json.
 * @param {string} start
 * @returns {string | null} the project root, or null outside a factory project
 */
export function findRootOrNull(start) {
  for (let dir = start; ; dir = dirname(dir)) {
    if (existsSync(join(dir, CONFIG_FILE))) return dir;
    if (dirname(dir) === dir) return null;
  }
}
