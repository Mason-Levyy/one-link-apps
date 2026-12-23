/** Puts the page people get together, and works out what it declares. Plain
 * functions, because `npm run release` runs them in Node as well. */

import type { About, Release } from "../app";

/** Where the template's own part of the page goes. */
export const MARKER = "<!-- one-link -->";

/** This connector's tools that every page needs to update itself. */
const UPDATE_TOOLS = ["app_status", "app_page"];

type Released = Pick<Release, "version" | "access">;

/** `</` would end the script that the value is written in. */
const literal = (value: unknown) => JSON.stringify(value).replaceAll("<", "\\u003c");

/** `part` is one-link.html. */
export function assemblePage(page: string, part: string, name: string, release: Released): string {
  const filled = part
    .replace('"CONNECTOR_NAME"', () => literal(name))
    .replace('"PAGE_VERSION"', String(release.version))
    .replace('"PAGE_ACCESS"', String(release.access));
  return page.replace(MARKER, () => filled);
}

export function declarationFor(about: About): Record<string, unknown> {
  return {
    db: {},
    artifact: {},
    ui: { claims: "all" },
    ...about.capabilities,
    mcp: {
      servers: [
        { server: about.name, tools: [...UPDATE_TOOLS, ...(about.pageTools ?? [])] },
        ...(about.otherConnectors ?? []),
      ],
    },
  };
}

export async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** What a release is recognised by. The version isn't part of it. */
export async function fingerprint(about: About, page: string, part: string) {
  return {
    page: await sha256(assemblePage(page, part, about.name, { version: 0, access: 0 })),
    declares: await sha256(JSON.stringify(declarationFor(about))),
  };
}
