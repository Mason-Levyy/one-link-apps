import { McpServer, createMcpHandler } from "@modelcontextprotocol/server";
import { expect, test } from "vitest";

import { registerSetupTools } from "../../sdk/setup";
import { assemblePage, declarationFor, fingerprint } from "../../sdk/setup/assemble";
import { addLink, joinPage } from "../../sdk/setup/invite";
import { PAGE } from "../../sdk/setup/steps";
import { rpc } from "../mcp";
import app from "../fixture-app";

const INVITE = "https://app.test/join/a-b_c1";
const CONNECTOR = "https://app.test/mcp/a-b_c1";

const handler = createMcpHandler(() => {
  const server = new McpServer({ name: "app", version: "1.0.0" });
  registerSetupTools(server, { services: ["garden"], link: "https://app.test/connect" });
  return server;
});
const read = async (name: string): Promise<string[]> =>
  (
    await rpc((request) => handler.fetch(request), "tools/call", { name, arguments: {} })
  ).content.map((part: any) => part.text);

test("the add link opens Claude's add screen with the connector filled in", () => {
  const { origin, pathname, searchParams } = new URL(addLink(CONNECTOR));
  expect(origin + pathname).toBe("https://claude.ai/customize/connectors");
  expect(Object.fromEntries(searchParams)).toEqual({
    modal: "add-custom-connector",
    connectorName: "Plant Pal",
    connectorUrl: CONNECTOR,
  });
});

test("the invite page gives the message, the add link and the address to add by hand", async () => {
  const html = await joinPage({ inviteUrl: INVITE, connectorUrl: CONNECTOR }).text();
  expect(html).toContain("Help me set up Plant Pal, my plant diary.");
  expect(html).toContain(`href="${INVITE}/add"`);
  expect(html).toContain(`href="${INVITE}/connect"`);
  expect(html).toContain(`<code>${CONNECTOR}</code>`);
  expect(html).toContain("app_setup");
});

test("an address can't add markup to the invite page", async () => {
  const bad = `https://x.test/"><img src=x>`;
  const html = await joinPage({ inviteUrl: bad, connectorUrl: bad }).text();
  expect(html).not.toContain("<img");
});

test("an app without a home can be set up from any chat", async () => {
  const [steps] = await read("app_setup");
  const html = await joinPage({ inviteUrl: INVITE, connectorUrl: CONNECTOR }).text();
  for (const text of [steps, html]) {
    expect(text).toContain("Any other chat works.");
    expect(text).not.toContain("claude.ai/projects");
  }
});

test("the setup steps hold what the maker wrote, in order", async () => {
  const [steps] = await read("app_setup");
  const places = [
    "garden is Garden Shed, calendar is Google Calendar",
    app.ask.trim(),
    JSON.stringify(declarationFor(app.about)),
    app.create.trim(),
    "Add to Home Screen",
  ].map((text) => steps.indexOf(text));
  expect(places).not.toContain(-1);
  expect(places).toEqual([...places].sort((a, b) => a - b));
  expect(steps.match(/^## \d+/gm)).toEqual([1, 2, 3, 4, 5, 6, 7].map((n) => `## ${n}`));
});

test("the page arrives unchanged, with a checksum that matches", async () => {
  const [about, source] = await read("app_page");
  const encoded = new TextEncoder().encode(source);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", encoded));
  const { bytes, sha256 } = JSON.parse(about);
  expect(source).toBe(PAGE);
  expect(bytes).toBe(encoded.length);
  expect(sha256.match(/../g).map((pair: string) => parseInt(pair, 16))).toEqual([...digest]);
});

test("the page knows its version and connector", () => {
  const page = assemblePage(
    "<!-- one-link -->",
    'const CONNECTOR = "CONNECTOR_NAME"; [1, "PAGE_VERSION", "PAGE_ACCESS"]',
    "A $& </script>",
    { version: 7, access: 2 },
  );
  expect(page).toBe('const CONNECTOR = "A $& \\u003c/script>"; [1, 7, 2]');
  expect(PAGE).toContain(`const VERSION = ${app.release.version}, ACCESS = ${app.release.access};`);
  expect(PAGE).toContain('const CONNECTOR = "Plant Pal";');
});

test("a new version by itself doesn't count as a change, and a new name does", async () => {
  const before = await fingerprint(app.about, "a <!-- one-link -->", "CONNECTOR");
  expect(await fingerprint(app.about, "a <!-- one-link -->", "CONNECTOR")).toEqual(before);
  const page = await fingerprint(app.about, "b <!-- one-link -->", "CONNECTOR");
  expect(page.page).not.toBe(before.page);
  expect(page.declares).toBe(before.declares);
  const more = { ...app.about, capabilities: { sample: {} } };
  expect((await fingerprint(more, "a <!-- one-link -->", "CONNECTOR")).declares).not.toBe(
    before.declares,
  );
});

test("the page can ask for the newest version and what is connected", async () => {
  const [status] = await read("app_status");
  expect(JSON.parse(status)).toEqual({
    page_version: app.release.version,
    page_access: app.release.access,
    notes: app.release.notes,
    services: ["garden"],
    change_url: "https://app.test/connect",
  });
});

test("the guide says which page is the newest and what it changes", async () => {
  const [guide] = await read("app_guide");
  expect(guide).toContain(app.guide.trim());
  expect(guide).toContain(`newest version of the page is ${app.release.version}.`);
  expect(guide).toContain(app.release.notes);
});
