// npm run new -- "Plant Pal"
// Starts an app from apps/starter, and makes it the one that is deployed.

import { cp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";

import { manifest, root } from "./apps.mjs";

const name = process.argv.slice(2).join(" ").trim();
const folder = name
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, "-")
  .replace(/^-|-$/g, "");
if (!/^[\p{L}\d][\p{L}\d '-]{0,39}$/u.test(name) || !folder) {
  console.error('Give it a name of letters, digits and spaces: npm run new -- "Plant Pal"');
  process.exit(1);
}
const app = new URL(`apps/${folder}/`, root);
try {
  await cp(new URL("apps/starter/", root), app, {
    recursive: true,
    errorOnExist: true,
    force: false,
  });
} catch {
  console.error(`apps/${folder} is already there.`);
  process.exit(1);
}
await rm(new URL("release.json", app));
for (const file of await readdir(app)) {
  const text = await readFile(new URL(file, app), "utf8");
  await writeFile(
    new URL(file, app),
    text.replaceAll("Starter", () => name),
  );
}
const settings = await readFile(manifest, "utf8");
await writeFile(manifest, settings.replace(/("#app": ")[^"]+/, `$1./apps/${folder}/index.ts`));
execFileSync("node", ["scripts/release.mjs"], { cwd: root, stdio: "inherit" });
console.log(`${name} is in apps/${folder}. Start with page.html and app.json.`);
