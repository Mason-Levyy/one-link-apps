/** Checks the storage that hosts/ makes from a database. Add yours to the list. */

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { sqliteStorage } from "../../hosts/node/sqlite";
import { redisStorage } from "../../hosts/vercel/redis";
import { fakeRedis } from "./fake-redis";

const DAY_MS = 86_400_000;
const later = (ms: number) => vi.setSystemTime(Date.now() + ms);

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: Date.UTC(2026, 0, 1) }));
afterEach(() => void vi.useRealTimers());

describe.each([
  ["SQLite", () => sqliteStorage(":memory:")],
  ["Redis", () => redisStorage(fakeRedis())],
])("%s", (_, make) => {
  test("a box keeps values apart from other boxes", async () => {
    const { box } = make();
    await box("a").put("x", { deep: [1, null, "é"] });
    expect(await box("a").get("x")).toEqual({ deep: [1, null, "é"] });
    expect(await box("b").get("x")).toBeUndefined();
    await box("a").delete("x");
    expect(await box("a").get("x")).toBeUndefined();
  });

  test("a list has what starts with the prefix, in order, taken literally", async () => {
    const box = make().box("a");
    for (const key of ["p%/2", "p%/1", "px/3", "P%/4"]) await box.put(key, key);
    expect([...(await box.list("p%/")).keys()]).toEqual(["p%/1", "p%/2"]);
  });

  test("only one of two can claim a key", async () => {
    const box = make().box("a");
    const claims = await Promise.all([box.putNew("x", 1), box.putNew("x", 2)]);
    expect(claims.sort()).toEqual([false, true]);
    await box.clear();
    expect(await box.putNew("x", 3)).toBe(true);
  });

  test("a box is deleted when nobody has used it for long enough", async () => {
    const { box } = make();
    await box("old").put("x", 1);
    await box("old").keepFor(2);
    await box("used").put("x", 1);
    await box("used").keepFor(2);
    later(DAY_MS);
    await box("used").keepFor(2);
    later(1.5 * DAY_MS);
    expect(await box("old").get("x")).toBeUndefined();
    expect(await box("used").get("x")).toBe(1);
    await box("old").put("y", 2);
    expect(await box("old").list("")).toEqual(new Map([["y", 2]]));
  });

  test("keys expire, and are listed by prefix", async () => {
    const { keys } = make();
    await keys.put("t:*:1", '{"a":1}', { expirationTtl: 60 });
    await keys.put("t:*:2", "text", { expiration: Date.now() / 1000 + 120 });
    await keys.put("t:x:3", "text");
    expect(await keys.get("t:*:1", "json")).toEqual({ a: 1 });
    expect(await keys.get("t:*:1")).toBe('{"a":1}');
    expect(await keys.get("none", { type: "json" })).toBeNull();
    const found = (await keys.list({ prefix: "t:*:" })).keys.map(({ name }) => name);
    expect(found.sort()).toEqual(["t:*:1", "t:*:2"]);
    later(61_000);
    expect(await keys.get("t:*:1")).toBeNull();
    expect((await keys.list({ prefix: "t:*:" })).keys).toEqual([{ name: "t:*:2" }]);
    await keys.delete("t:*:2");
    expect(await keys.get("t:*:2")).toBeNull();
  });

  test("a count starts again after a minute", async () => {
    const { count } = make();
    expect([await count("a"), await count("a"), await count("b")]).toEqual([1, 2, 1]);
    later(60_000);
    expect(await count("a")).toBe(1);
  });
});
