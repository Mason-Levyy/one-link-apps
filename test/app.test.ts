/** Checks one app in apps/. When a check fails, its message says what to do. */

import app from "#app";
import { env } from "cloudflare:workers";
import { expect, test } from "vitest";

import { MARKER, declarationFor, fingerprint } from "../sdk/setup/assemble";
import { joinPage } from "../sdk/setup/invite";
import part from "../sdk/setup/one-link.html";
import { guide, setupSteps } from "../sdk/setup/steps";
import { rpc } from "./mcp";

const { about, page, release } = app;
const invite = { inviteUrl: "https://app.test/join/x", connectorUrl: "https://app.test/mcp/x" };

async function toolNames(): Promise<string[]> {
  const person = env.PERSON.get(env.PERSON.idFromName("tester"));
  await person.pick(Object.keys(app.services ?? {}));
  const { tools } = await rpc((request) => person.fetch(request), "tools/list", {});
  return tools.map((tool: { name: string }) => tool.name);
}

test("the page was released", async () => {
  const { page: page_, declares } = release;
  expect(
    { page: page_, declares },
    'The page changed. Run: npm run release -- "What changed, in one line"',
  ).toEqual(await fingerprint(about, page, part));
});

test("the name works everywhere it is used", () => {
  expect(about.name, "Use 1 to 40 letters, digits, spaces, dashes and apostrophes").toMatch(
    /^[\p{L}\d][\p{L}\d '-]{0,39}$/u,
  );
});

test("the page has one place for the update button, before its own scripts", () => {
  expect(page.split(MARKER), `Put ${MARKER} in page.html once`).toHaveLength(2);
  const script = page.search(/<script(?![^>]*\bsrc=)/);
  if (script >= 0) expect(page.indexOf(MARKER)).toBeLessThan(script);
  expect(page).toMatch(/^<!doctype html>/i);
});

test("the standing instruction fits in a channel's purpose, and Claude is given it", async () => {
  if (!about.home) return;
  expect(about.home.length, "home can be 500 characters at most").toBeLessThanOrEqual(500);
  expect(setupSteps()).toContain(about.home.trim());
  const html = await joinPage(invite).text();
  expect(html.replaceAll("&#34;", '"').replaceAll("&#39;", "'")).toContain(about.home.trim());
});

test("the page declares the connector tools it calls, and they exist", async () => {
  const names = await toolNames();
  const declared = about.pageTools ?? [];
  expect(names).toEqual(expect.arrayContaining(declared));
  // The kit declares these two for every page.
  const own = names.filter((name) => !["app_status", "app_page"].includes(name));
  const called = own.filter((name) => new RegExp(`\\b${name}\\b`).test(page));
  expect([...declared].sort(), "pageTools in app.json must match the page").toEqual(called.sort());
});

test("the page declares the capabilities it uses", () => {
  const used = [...page.matchAll(/\buse\("(\w+)"\)/g)].map(([, name]) => name);
  expect(Object.keys(declarationFor(about))).toEqual(expect.arrayContaining(used));
});

test("setup and the guide are complete", () => {
  for (const text of [app.ask, app.create, app.guide]) expect(text.trim()).not.toBe("");
  expect(setupSteps()).toContain(app.create.trim());
  expect(guide()).toContain(app.guide.trim());
});
