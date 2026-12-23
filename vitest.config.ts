import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

const project = (name: string, folder: string, include: string[]) => ({
  resolve: { alias: { "#app": fileURLToPath(new URL(`${folder}/index.ts`, import.meta.url)) } },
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

const apps = readdirSync(new URL("./apps", import.meta.url), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map(({ name }) => name);

// The kit is tested with an app of its own, so changing yours can't break those
// tests. Every app gets the checks in test/app.test.ts and its own tests.
export default defineConfig({
  test: {
    projects: [
      project("sdk", "./test/fixture-app", ["test/sdk/*.test.ts"]),
      ...apps.map((name) =>
        project(name, `./apps/${name}`, ["test/app.test.ts", `apps/${name}/**/*.test.ts`]),
      ),
    ],
  },
});
