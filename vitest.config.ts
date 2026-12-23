import { fileURLToPath } from "node:url";

import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

const project = (name: string, include: string[], app: string) => ({
  resolve: { alias: { "#app": fileURLToPath(new URL(app, import.meta.url)) } },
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

// The template is tested with its own small app, so changing yours can't break
// those tests. test/app.test.ts then checks whichever app is in app/.
export default defineConfig({
  test: {
    projects: [
      project("template", ["test/template/*.test.ts"], "./test/sample-app/index.ts"),
      project("app", ["test/app.test.ts"], "./app/index.ts"),
    ],
  },
});
