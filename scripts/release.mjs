// npm run release -- "What changed, in one line"
// Records the page in app/ as a new version, so everyone is offered it once it's
// deployed. Does nothing if the page is the same as the last release.

import { readFile, writeFile } from "node:fs/promises";

import { fingerprint } from "../src/setup/assemble.ts";

const folder = new URL(process.env.APP_FOLDER ?? "../app/", import.meta.url);
const read = (name, base = folder) => readFile(new URL(name, base), "utf8");

const about = JSON.parse(await read("app.json"));
const last = await read("release.json").then(JSON.parse, () => ({ version: 0, access: 0 }));
const now = await fingerprint(
  about,
  await read("page.html"),
  await read("../src/setup/one-link.html", import.meta.url),
);

if (now.page === last.page && now.declares === last.declares) {
  console.log(`Nothing changed since version ${last.version}.`);
  process.exit();
}
const notes = process.argv.slice(2).join(" ").trim() || (last.version ? "" : "First version.");
if (!notes) {
  console.error('Say what changed, because people see it: npm run release -- "Bigger buttons"');
  process.exit(1);
}
const release = {
  version: last.version + 1,
  access: last.access + (now.declares === last.declares ? 0 : 1),
  notes: /[.!?]$/.test(notes) ? notes : `${notes}.`,
  ...now,
};
await writeFile(new URL("release.json", folder), `${JSON.stringify(release, null, 2)}\n`);
console.log(`Version ${release.version}: ${release.notes}`);
if (release.access !== last.access && last.version) {
  console.log("It needs new access, so people update by asking Claude, not with the button.");
}
