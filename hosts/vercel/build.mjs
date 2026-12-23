// Writes .vercel/output, the folder Vercel deploys as it is:
// https://vercel.com/docs/build-output-api

import { mkdir, rm, writeFile } from "node:fs/promises";

import { bundle } from "../bundle.mjs";

const output = new URL("../../.vercel/output/", import.meta.url);
const folder = new URL("functions/index.func/", output);

await rm(output, { recursive: true, force: true });
await bundle("vercel/function.ts", "../.vercel/output/functions/index.func/index.mjs");
await mkdir(new URL("static/", output), { recursive: true });
const settings = {
  runtime: "nodejs22.x",
  handler: "index.mjs",
  launcherType: "Nodejs",
  shouldAddHelpers: false,
  supportsResponseStreaming: true,
};
await writeFile(new URL(".vc-config.json", folder), JSON.stringify(settings));
await writeFile(
  new URL("config.json", output),
  JSON.stringify({ version: 3, routes: [{ src: "/.*", dest: "/index" }] }),
);
