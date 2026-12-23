/** The page and the guides name tools, fields and services that have to exist. */

import { env } from "cloudflare:workers";
import { expect, test } from "vitest";

import app from ".";
import { rpc } from "../../test/mcp";

const named = (text: string) => new Set(text.match(/\b(health|diet)_[a-z]\w+/g));

test("the page and the guides only name tools the connector has", async () => {
  const person = env.PERSON.get(env.PERSON.idFromName("names"));
  await person.pick(Object.keys(app.services!));
  const { tools } = await rpc((request) => person.fetch(request), "tools/list", {});
  const names = tools.map(({ name }: { name: string }) => name);
  for (const text of [app.page, app.guide, app.ask, app.create]) {
    expect(names).toEqual(expect.arrayContaining([...named(text)]));
  }
});

test("the page knows both services by their ids", () => {
  for (const id of Object.keys(app.services!)) {
    expect(app.page).toContain(`id: "${id}"`);
    expect(app.guide).toContain(`${id}: `);
  }
});

test("the page declares every tool it calls on Claude's own scheduler", () => {
  const [{ server, tools }] = app.about.otherConnectors!;
  expect(app.page).toContain(`const SCHEDULE = "${server}"`);
  const used = [...app.page.matchAll(/SCHEDULE, "(\w+)"/g)].map(([, tool]) => tool);
  expect([...tools].sort()).toEqual([...new Set(used)].sort());
});
