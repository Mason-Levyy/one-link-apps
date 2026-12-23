// Bundles the kit and the deployed app into one file for Node.

import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const here = (path) => fileURLToPath(new URL(path, import.meta.url));

export const bundle = (entry, outfile) =>
  build({
    entryPoints: [here(entry)],
    outfile: here(outfile),
    bundle: true,
    platform: "node",
    target: "node22",
    format: "esm",
    loader: { ".txt": "text", ".html": "text" },
    alias: { "cloudflare:workers": here("node/workers-stub.ts") },
    logLevel: "warning",
  });
