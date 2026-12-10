// Plain JavaScript, so that even a Node without TypeScript support gets to the version check.
import { nodeProblem } from "./node-version.js";

const problem = nodeProblem(process.versions.node);
if (problem) {
  console.error(problem);
  process.exit(1);
}

const { run } = await import("./commands.ts");
const { Refusal } = await import("./model.ts");

try {
  console.log(run(process.argv.slice(2), process.cwd()));
} catch (error) {
  if (!(error instanceof Refusal)) throw error;
  console.error(error.message);
  process.exitCode = 1;
}
