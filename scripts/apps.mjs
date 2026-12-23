/** Which app is deployed: the one that #app in package.json points to. */

import { readFile } from "node:fs/promises";

export const root = new URL("../", import.meta.url);
export const manifest = new URL("package.json", root);

export async function deployed() {
  const { imports } = JSON.parse(await readFile(manifest, "utf8"));
  return imports["#app"].match(/^\.\/apps\/([^/]+)\//)[1];
}
