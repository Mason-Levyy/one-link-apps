import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { type Plugin, defineConfig } from "vitest/config";

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const KIT_TESTS = "test/sdk/*.test.ts";

const cloudflare = (name: string, app: string, include: string[]) => ({
  resolve: { alias: { "#app": at(`${app}/index.ts`), "#host": at("./test/hosts/cloudflare.ts") } },
  plugins: [
    cloudflareTest({
      remoteBindings: false,
      wrangler: { configPath: "./wrangler.jsonc" },
      miniflare: {
        bindings: {
          OWNER_EMAIL: "Owner@example.com",
          GOOGLE_CLIENT_ID: "google-client",
          GOOGLE_CLIENT_SECRET: "google-secret",
        },
      },
    }),
  ],
  test: { name, include },
});

/** Imports .txt and .html files as their text, like the other builds do. */
const asText: Plugin = {
  name: "as-text",
  enforce: "pre",
  load(id) {
    if (!/\.(txt|html)$/.test(id)) return null;
    return `export default ${JSON.stringify(readFileSync(id, "utf8"))}`;
  },
};

const node = (name: string, include: string[]) => ({
  resolve: {
    alias: {
      "#app": at("./test/fixture-app/index.ts"),
      "#host": at(`./test/hosts/${name}.ts`),
      "cloudflare:workers": at("./hosts/node/workers-stub.ts"),
    },
  },
  plugins: [asText],
  test: { name, include, server: { deps: { inline: ["@cloudflare/workers-oauth-provider"] } } },
});

const apps = readdirSync(new URL("./apps", import.meta.url), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map(({ name }) => name);

// The kit is tested on every host, with an app of its own, so changing yours can't
// break those tests. Every app gets the checks in test/app.test.ts and its own tests.
export default defineConfig({
  test: {
    projects: [
      cloudflare("cloudflare", "./test/fixture-app", [KIT_TESTS]),
      node("node", [KIT_TESTS, "test/hosts/*.test.ts"]),
      node("vercel", [KIT_TESTS]),
      ...apps.map((name) =>
        cloudflare(name, `./apps/${name}`, ["test/app.test.ts", `apps/${name}/**/*.test.ts`]),
      ),
    ],
  },
});
