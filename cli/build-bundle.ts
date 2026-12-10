import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { BUNDLE, bundle } from "./build.ts";

mkdirSync(dirname(BUNDLE), { recursive: true });
writeFileSync(BUNDLE, await bundle());
