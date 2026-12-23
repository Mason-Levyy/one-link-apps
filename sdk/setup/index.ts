/** The four tools that hand Claude the rest of the setup once the person has
 * signed in, and the page's updates after that. */

import app from "#app";
import type { McpServer } from "@modelcontextprotocol/server";

import { SERVICE_IDS } from "../services";
import { sha256 } from "./assemble";
import { NAME, PAGE, guide, setupSteps } from "./steps";

export interface SetupOptions {
  /** What the person picked, and where they change that. */
  services: string[];
  link: string;
}

export function registerSetupTools(server: McpServer, { services, link }: SetupOptions): void {
  const { version, access, notes } = app.release;
  const annotations = { readOnlyHint: true, openWorldHint: false };
  server.registerTool(
    "app_setup",
    {
      title: `Set up ${NAME}`,
      description: `The steps for setting up ${NAME}, the person's ${app.about.kind}. Call it when they ask to set up, or finish setting up, ${NAME}.`,
      annotations,
    },
    () => text(setupSteps()),
  );
  server.registerTool(
    "app_guide",
    {
      title: `${NAME} guide`,
      description: `How ${NAME} stores its data and how to look after it. Call it before you read, discuss or change what is in ${NAME}, and when they ask to update its page.`,
      annotations,
    },
    () => text(guide()),
  );
  server.registerTool(
    "app_status",
    {
      title: `${NAME} status`,
      description: `The newest version of the ${NAME} page${SERVICE_IDS.length ? ", what the person connected, and the link where they change that" : ""}. The page reads it to offer an update.`,
      annotations,
    },
    () =>
      text(
        JSON.stringify({
          page_version: version,
          page_access: access,
          notes,
          ...(SERVICE_IDS.length ? { services, change_url: link } : {}),
        }),
      ),
  );
  server.registerTool(
    "app_page",
    {
      title: `${NAME} page source`,
      description: `The HTML source of the ${NAME} page, with its version, size and SHA-256. Only needed during setup, to restore a damaged page, or for an update, which app_guide has the steps for.`,
      annotations,
    },
    async () =>
      text(
        JSON.stringify({
          version,
          access,
          bytes: new TextEncoder().encode(PAGE).length,
          sha256: await sha256(PAGE),
        }),
        PAGE,
      ),
  );
}

const text = (...parts: string[]) => ({
  content: parts.map((part) => ({ type: "text" as const, text: part })),
});
