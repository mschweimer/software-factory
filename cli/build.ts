import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));

/** Bundles the CLI into one file, so target projects need Node but no npm install. */
export async function bundle(): Promise<string> {
  const result = await build({
    entryPoints: [path("src/main.ts")],
    absWorkingDir: path("."),
    outfile: path("../plugin/dist/factory.mjs"),
    bundle: true,
    platform: "node",
    target: "node20",
    format: "esm",
    // yaml's CommonJS build calls require(); ESM output has none unless we add it.
    banner: {
      js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);',
    },
    write: false,
  });
  return (result.outputFiles[0]?.text ?? "").replaceAll("\r\n", "\n");
}

export const BUNDLE = path("../plugin/dist/factory.mjs");
