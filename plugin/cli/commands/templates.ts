import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** A file from the plugin's templates/ folder, with Unix line endings. */
export function readTemplate(name: string): string {
  const path = fileURLToPath(new URL(`../../templates/${name}`, import.meta.url));
  return readFileSync(path, "utf8").replaceAll("\r\n", "\n");
}
