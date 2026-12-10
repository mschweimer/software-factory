/**
 * Oldest release without known vulnerabilities, per Node line that still gets fixes.
 * Raise these after a security release: https://nodejs.org/en/blog/vulnerability
 */
export const SAFE_NODE = ["22.24.0", "24.24.0", "26.15.0"];

/**
 * @param {string} version e.g. "26.15.0"
 * @returns {string | null} why this version must not be used, or null when it is fine
 */
export function nodeProblem(version) {
  const [major, minor, patch] = parse(version);
  const lines = SAFE_NODE.map(parse);
  const line = lines.find((safe) => safe[0] === major);
  const isSafe = line
    ? minor > line[1] || (minor === line[1] && patch >= line[2])
    : major > Math.max(...lines.map((safe) => safe[0]));
  if (isSafe) return null;
  return (
    `Node ${version} has known security vulnerabilities. ` +
    `Use ${SAFE_NODE.join(", ")} or a later release of one of these lines.`
  );
}

/**
 * @param {string} version
 * @returns {[number, number, number]}
 */
function parse(version) {
  const [major = 0, minor = 0, patch = 0] = version
    .split(".")
    .map((part) => Number.parseInt(part, 10));
  return [major, minor, patch];
}
