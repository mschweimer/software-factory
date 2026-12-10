import { run } from "./commands.ts";
import { Refusal } from "./model.ts";

try {
  console.log(run(process.argv.slice(2), process.cwd()));
} catch (error) {
  if (!(error instanceof Refusal)) throw error;
  console.error(error.message);
  process.exitCode = 1;
}
